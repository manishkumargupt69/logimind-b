const router = require("express").Router();
const { requestHandler, sendErrorResponse } = require("../shared/http/reqHandler");
const authService = require("../auth/auth.service");
const commonUtil = require("../shared/helpers/commonUtil");
const commonUtility = require("../shared/helpers/commonUtility");
const prisma = require("../shared/prisma/prisma");
const commonErrorHandler = require("../shared/errors/commonErrorHandler");
const AppError = require("../shared/errors/AppError");
const { uploadImage, uploadDocument } = require("../shared/files/multerUploader");
const { normalizeFilesMeta } = require("../shared/files/fileAttachmentService");
const standardService = require("./standardApi.service");
const { stageAndProcessStandardApi, resubmitStandardApiTemp } = require("./standardApiQueue.service");
const {
    fetchAllData: fetchAllStandardApiTempData,
    fetchById: fetchStandardApiTempById,
} = require("../shared/helpers/masterCreator")({ table: "STD_API_Temp" });
const logger = require("../shared/logging/winstonLogger")("[StandardApi]");
const { findActiveAssignmentByApiAccess } = require("../thirdParty/ai/ai.repository");

/** * @swagger
 * tags:
 *   name: Standard API
 *   description: API for standard operations like trip allocation, etc.
 */

/**
 * @swagger
 * /standardApi/allocateTrip:
 *   post:
 *     summary: Allocate selected Booking Jobs to create a Trip
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleTypeName
 *               - source
 *               - destination
 *               - startDate
 *               - routeName
 *               - routeKm
 *               - loadStatus
 *             properties:
 *               vehicleTypeName:
 *                 type: string
 *                 description: Required. Name of the vehicle type.
 *                 example: "14T Container"
 *               jobNames:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Required when loadStatus is LOADED.
 *                 example: ["JOB-001", "JOB-002"]
 *               source:
 *                 type: string
 *                 description: Required. Trip origin location.
 *                 example: "Delhi"
 *               via:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Optional. Intermediate stops (only captured when loadStatus is LOADED).
 *                 example: ["Jaipur"]
 *               destination:
 *                 type: string
 *                 description: Required. Trip destination location.
 *                 example: "Mumbai"
 *               transportMode:
 *                 type: string
 *                 description: Optional. Defaults to 'Road'.
 *                 example: "Road"
 *               ownershipType:
 *                 type: string
 *                 description: >
 *                   Ownership type of the vehicle.
 *                   When set to 'Own', vehicleNumber and driverMobile become required,
 *                   and a TripSheet will be auto-created or reused based on the vehicle's active TripSheet.
 *                 example: "Own"
 *               loadStatus:
 *                 type: string
 *                 enum: [EMPTY, LOADED]
 *                 description: Required. LOADED requires jobNames and legBehavior.
 *                 example: "LOADED"
 *               vehicleNumber:
 *                 type: string
 *                 description: >
 *                   Required when ownershipType is 'Own'.
 *                   Vehicle registration number used to resolve the vehicle internally.
 *                 example: "MH-01-AB-1234"
 *               driverMobile:
 *                 type: string
 *                 description: >
 *                   Required when ownershipType is 'Own'.
 *                   Driver's mobile number used to resolve the driver internally.
 *                 example: "9876543210"
 *               legBehavior:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Required when loadStatus is LOADED.
 *                 example: ["Pickup", "Delivery"]
 *               startDate:
 *                 type: string
 *                 format: date-time
 *                 description: Required. Trip start date and time.
 *                 example: "2025-04-20T08:00:00Z"
 *               endDate:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *                 description: >
 *                   Optional for LOADED (auto-calculated from job transit times if not provided).
 *                   Optional for EMPTY (can be set manually).
 *                 example: "2025-04-22T08:00:00Z"
 *               routeName:
 *                 type: string
 *                 description: Required. Must match an existing route name.
 *                 example: "Delhi-Mumbai Express"
 *               routeKm:
 *                 type: number
 *                 description: Required. Total route distance in kilometers.
 *                 example: 1400
 *     responses:
 *       200:
 *         description: Trip allocated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Trip allocated successfully"
 *                 trip:
 *                   type: object
 *                 tripSheet:
 *                   type: object
 *                   nullable: true
 *                   description: >
 *                     TripSheet linked to this trip.
 *                     null if ownershipType is not 'Own'.
 *                     Can be a newly created or existing TripSheet.
 *                 isNewTripSheet:
 *                   type: boolean
 *                   description: true if a new TripSheet was created, false if an existing one was reused.
 *                   example: true
 *                 assignedJobs:
 *                   type: integer
 *                   example: 2
 *       400:
 *         description: Missing or invalid data
 *       404:
 *         description: Vehicle type / Route / Jobs / Vehicle / Driver not found
 */

/**
 * @swagger
 * /standardApi/addBooking:
 *   post:
 *     summary: Create a new Booking Request via Standard API
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
  *             type: object
 *             required:
 *               - billingPartyCode
 *               - rdd
 *               - pickupDateTime
 *             properties:
 *               gboNo:
 *                 type: string
 *                 example: "EXT-ORD-2026-00891"
 *                 description: "External Booking Order Number from client ERP. Mapped directly as bookingNo."
 *               billingPartyCode:
 *                 type: string
 *                 example: "BP-001"
 *                 description: "Billing Party Code — Customer is automatically resolved internally."
 *               transportServiceName:
 *                 type: string
 *                 example: "Transportation"
 *                 description: "Transport Service Name (defaults to 'Transportation' if omitted)."
 *               subServiceNames:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["FTL Transportation"]
 *                 description: "Transport Sub Service Names (defaults to ['FTL Transportation'] if omitted). Can also pass a single subServiceName string."
 *               consignorCode:
 *                 type: string
 *                 example: "SHIP-001"
 *                 description: "consignorCode OR consignorName — at least one required"
 *               consignorName:
 *                 type: string
 *                 example: "Delhi Warehouse"
 *               consigneeCode:
 *                 type: string
 *                 example: "SHIP-002"
 *                 description: "consigneeCode OR consigneeName — at least one required"
 *               consigneeName:
 *                 type: string
 *                 example: "Mumbai Hub"
 *               riskCoverName:
 *                 type: string
 *                 example: "C"
 *                 description: "Risk Cover: 'O' for Carrier, 'C' for Customer (defaults to 'Customer' if omitted)."
 *               rdd:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-05-01T00:00:00Z"
 *               edd:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-05-03T00:00:00Z"
 *               pickupDateTime:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-04-20T08:00:00Z"
 *               customerPRRef:
 *                 type: string
 *                 example: "RFP-001"
 *               remarks:
 *                 type: string
 *                 example: "Handle with care"
 *               isHazordous:
 *                 type: boolean
 *                 example: false
 *               dropByConsignor:
 *                 type: boolean
 *                 example: false
 *               pickupByConsignee:
 *                 type: boolean
 *                 example: false
 *               submit:
 *                 type: boolean
 *                 example: true
 *                 description: "Standard API bookings are automatically confirmed on creation."
 *               loadWeight:
 *                 type: number
 *                 example: 12500.0
 *               loadWeightUom:
 *                 type: string
 *                 example: "KG"
 *               riskCoverAmount:
 *                 type: number
 *                 example: 100000
 *               bookingBranchName:
 *                 type: string
 *                 example: "Gurgaon"
 *               bookingBranchCode:
 *                 type: string
 *                 example: "BR-001"
 *               servingBranchName:
 *                 type: string
 *                 example: "Gurgaon"
 *               servingBranchCode:
 *                 type: string
 *                 example: "BR-002"
 *               deliveryBranchName:
 *                 type: string
 *                 example: "Delhi - Delhi - New Delhi - 110001"
 *               deliveryBranchCode:
 *                 type: string
 *                 example: "BR-003"
 *               vehicleTypeName:
 *                 type: string
 *                 example: "14T Container"
 *               vehicleType:
 *                 type: string
 *                 example: "14T Container"
 *               serviceNetworkName:
 *                 type: string
 *                 example: "Delhi-Mumbai Express"
 *     responses:
 *       200:
 *         description: Booking created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Booking created successfully"
 *                 data:
 *                   type: object
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: Customer / Consignor / Consignee / Service / RiskCover not found
 */

/**
 * @swagger
 * /standardApi/addGC:
 *   post:
 *     summary: Create a new GC (Goods Consignment) via Standard API
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - gcTypeName
 *               - bookingBranchCode
 *               - servingBranchCode
 *               - deliveryBranchCode
 *               - rdd
 *               - pickupDateTime
 *             properties:
 *               customerCode:
 *                 type: string
 *                 example: "CUST-001"
 *                 description: "customerCode OR customerName — at least one required"
 *               customerName:
 *                 type: string
 *                 example: "Reliance Ltd"
 *               consignorCode:
 *                 type: string
 *                 example: "SHIP-001"
 *                 description: "consignorCode OR consignorName — at least one required"
 *               consignorName:
 *                 type: string
 *                 example: "Delhi Warehouse"
 *               consigneeCode:
 *                 type: string
 *                 example: "SHIP-002"
 *                 description: "consigneeCode OR consigneeName — at least one required"
 *               consigneeName:
 *                 type: string
 *                 example: "Mumbai Hub"
 *               transportServiceName:
 *                 type: string
 *                 example: "Express Road"
 *                 description: "Optional"
 *               subServiceNames:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["FTL Transportation (ITEM007)"]
 *                 description: "Optional"
 *               riskCoverName:
 *                 type: string
 *                 example: "Full Cover"
 *                 description: "Optional"
 *               gcTypeName:
 *                 type: string
 *                 example: "Standard"
 *               bookingBranchCode:
 *                 type: string
 *                 example: "BR-001"
 *               servingBranchCode:
 *                 type: string
 *                 example: "BR-002"
 *               deliveryBranchCode:
 *                 type: string
 *                 example: "BR-003"
 *               rdd:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-05-01T00:00:00Z"
 *               edd:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-05-03T00:00:00Z"
 *               pickupDateTime:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-04-20T08:00:00Z"
 *               bookingId:
 *                 type: string
 *                 example: "uuid-of-existing-booking"
 *                 description: "Optional — if not provided, booking will be auto-created"
 *               customerPRRef:
 *                 type: string
 *                 example: "RFP-001"
 *               remarks:
 *                 type: string
 *                 example: "Handle with care"
 *               isHazordous:
 *                 type: boolean
 *                 example: false
 *               dropByConsignor:
 *                 type: boolean
 *                 example: false
 *               pickupByConsignee:
 *                 type: boolean
 *                 example: false
 *               submit:
 *                 type: boolean
 *                 example: true
 *                 description: "true = SUBMITTED, false = DRAFT"
 *               totalPackages:
 *                 type: integer
 *                 example: 10
 *               totalWeight:
 *                 type: number
 *                 example: 500.5
 *               totalVolume:
 *                 type: number
 *                 example: 20.0
 *               riskCoverAmount:
 *                 type: number
 *                 example: 100000
 *     responses:
 *       200:
 *         description: GC created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "GC created successfully"
 *                 data:
 *                   type: object
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: Customer / Consignor / Consignee / Service / Branch / GC Type not found
 */


const isSuperAdmin = (user) => user?.role === "Super Admin" || user?.isSuperAdmin === true;

const extractApiKey = (req) => req.headers?.apikey || req.headers?.["x-api-key"] || null;

const sanitizeLogData = (data) => {
    if (!data || typeof data !== "object") return data || {};
    try {
        return JSON.parse(JSON.stringify(data));
    } catch {
        return { info: "Unserializable data" };
    }
};

const logStandardApi = async ({
    clientId,
    apiName,
    apiKey,
    contextType = "STANDARD_API",
    requestBody,
    responseBody = null,
    status,
    errorMessage = null,
}) => {
    try {
        await prisma.SU_ApiLog.create({
            data: {
                clientId: clientId ? Number(clientId) : null,
                apiName,
                apiKey: apiKey || null,
                contextType,
                requestBody: sanitizeLogData(requestBody),
                responseBody: sanitizeLogData(responseBody),
                status,
                errorMessage: errorMessage || null,
            },
        });
    } catch (err) {
        logger.error(`Failed to log standard API request: ${err.message}`);
    }
};

const createStandardApiAccessMiddleware = ({ handlerKey, routePath, apiName }) => async (req, res, next) => {
    try {
        if (isSuperAdmin(req.user)) {
            return next();
        }

        const assignment = await findActiveAssignmentByApiAccess({
            clientId: req.user?.clientId,
            handlerKey,
            routePaths: [routePath, `/standardApi${routePath}`],
        });

        if (!assignment) {
            const apiKey = extractApiKey(req);
            await logStandardApi({
                clientId: req.user?.clientId,
                apiName: apiName || handlerKey,
                apiKey,
                contextType: "STANDARD_API",
                requestBody: req.body,
                responseBody: null,
                status: "ERROR",
                errorMessage: "Access denied. Standard API is not assigned to this client.",
            });
            return sendErrorResponse(req, res, AppError.forbidden("Access denied."));
        }

        req.apiAssignment = assignment;
        return next();
    } catch (error) {
        return sendErrorResponse(req, res, error);
    }
};

router.all("*", authService.attachDefaultCompanyHeader, authService.attachDefaultRoleHeader, authService.validate);

router.post("/search-standardApiTemp", requestHandler(async (req) => {
    req.body = { ...(req.body || {}) };
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return fetchAllStandardApiTempData(req);
}));

/**
 * @swagger
 * /standardApi/details-standardApiTemp/{id}:
 *   post:
 *     summary: Fetch single staged Standard API request by ID
 *     tags: [Standard API]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Staged record retrieved successfully
 */
router.post("/details-standardApiTemp/:id", requestHandler(async (req) => {
    req.body = { ...(req.body || {}) };
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return fetchStandardApiTempById(req);
}));

/**
 * @swagger
 * /standardApi/resubmit-standardApiTemp/{id}:
 *   put:
 *     summary: Edit and re-submit a staged Standard API request
 *     tags: [Standard API]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       description: Updated payload to replace stored payload (optional)
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Request accepted and re-queued
 */
router.put("/resubmit-standardApiTemp/:id", requestHandler(async (req) => {
    const { id } = req.params;
    const body = req.body || {};
    const updatedPayload = body.payload !== undefined ? body.payload : body;
    const apiKey = extractApiKey(req);

    return resubmitStandardApiTemp({
        id,
        updatedPayload,
        reqUser: req.user,
        headers: req.headers,
        apiKey,
        logFn: logStandardApi,
    });
}));

router.post("/allocateTrip",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.allocateTrip",
        routePath: "/allocateTrip",
        apiName: "STANDARD_ALLOCATE_TRIP",
    }),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);
        body.clientId      = clientId;
        body.companyId     = req.headers["company"];
        body.createdBy     = req.user.name;
        body.createdById   = req.user.id;
        body.createdByRole = req.user.role;
        body.branchId      = req.user.branchId || body.branchId || req.headers["branch"];

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ALLOCATE_TRIP",
            endpoint: "/allocateTrip",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                if (!body.vehicleTypeName || !body.source || !body.destination || 
                    !body.startDate || !body.routeName || !body.routeKm || !body.loadStatus) {
                    throw AppError.badRequest("Missing required fields.");
                }
                return standardService.allocateTrip(body);
            },
            logFn: logStandardApi,
        });
    })
);

router.post("/addBooking",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addBooking",
        routePath: "/addBooking",
        apiName: "STANDARD_ADD_BOOKING",
    }),
    uploadImage.array("files"),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);
        const documents = await commonUtility.normalizeFilesMeta(
            req.body?.filesMeta || body?.filesMeta
        );

        const files = req.files || [];

        const bookingRequests = Array.isArray(body) ? body : [body];

        for (const booking of bookingRequests) {
            booking.createdBy = req.user.name;
            booking.createdByRole = req.user.role;
            booking.clientId = clientId;
            booking.createdById = req.user.id;
            booking.companyId = req.headers["company"];
            booking.branchId = req.user.branchId || req.headers["branch"];
        }

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_BOOKING",
            endpoint: "/addBooking",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => standardService.addBooking(bookingRequests, documents, files),
            logFn: logStandardApi,
        });
    })
);

router.post("/addGC",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addGC",
        routePath: "/addGC",
        apiName: "STANDARD_ADD_GC",
    }),
    uploadImage.array("files"),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        if (body.subServiceNames && typeof body.subServiceNames === "string") {
            body.subServiceNames = body.subServiceNames.split(",").map((s) => s.trim());
        }
        const documents = await commonUtility.normalizeFilesMeta(req.body?.filesMeta || body?.filesMeta);
        const files = req.files || [];
        body.createdBy = req.user.name;
        body.createdByRole = req.user.role;
        body.clientId = clientId;
        body.createdById = req.user.id;
        body.companyId = req.headers["company"];
        body.branchId = req.user.branchId || body.branchId || req.headers["branch"];

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_GC",
            endpoint: "/addGC",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => standardService.addGC(body, documents, files),
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addShipPoint:
 *   post:
 *     summary: Create a new Ship Point (Branch or Consignor-Consignee)
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - code
 *               - state
 *               - city
 *               - postalCode
 *               - customer
 *             properties:
 *               type:
 *                 type: string
 *                 description: "ShipPoint type name. Standard API only supports Consignor-Consignee (defaults to Consignor-Consignee)."
 *                 example: "Consignor-Consignee"
 *               code:
 *                 type: string
 *                 description: "Manual code for ShipPoint. Always required (autoCodeGenerated is always false)."
 *                 example: "CNS-CUSTOM-001"
 *               name:
 *                 type: string
 *                 description: "ShipPoint name. If not provided, it is auto-generated."
 *                 example: "OWN - Aditya Birla Chemicals Ltd - Delhi GPO - 110006"
 *               consigneeType:
 *                 type: string
 *                 enum: [OWN, DEALER]
 *                 description: "Optional. Defaults to OWN (Customer) or DEALER (if dealerName is provided)."
 *                 example: "OWN"
 *               customer:
 *                 type: string
 *                 description: "Billing Party code, nameCode, or name (used to resolve its linked Customer). Required for Consignor-Consignee."
 *                 example: "CUST003"
 *               dealerName:
 *                 type: string
 *                 description: "Applicable only if consigneeType is DEALER."
 *                 example: "Apex Motors Dealership"
 *               address1:
 *                 type: string
 *                 example: "Plot 45, Industrial Area"
 *               address2:
 *                 type: string
 *                 example: "Phase 2"
 *               locationName:
 *                 type: string
 *                 example: "North Delhi"
 *               state:
 *                 type: string
 *                 description: "State name"
 *                 example: "Delhi"
 *               city:
 *                 type: string
 *                 description: "City name"
 *                 example: "Delhi GPO"
 *               postalCode:
 *                 type: string
 *                 description: "Postal code (pincode)"
 *                 example: "110006"
 *               geofencingStatus:
 *                 type: string
 *                 enum: [YES, NO, NOT_REQUIRED]
 *                 example: "YES"
 *               latitude:
 *                 type: number
 *                 example: 28.6139
 *               longitude:
 *                 type: number
 *                 example: 77.2090
 *               googleLocation:
 *                 type: string
 *                 example: "https://maps.google.com/?q=28.6139,77.2090"
 *               contactPerson:
 *                 type: string
 *                 example: "Ramesh Kumar"
 *               contactPhone:
 *                 type: string
 *                 example: "9876543210"
 *               contactEmail:
 *                 type: string
 *                 example: "ramesh@example.com"
 *     responses:
 *       200:
 *         description: ShipPoint added successfully
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: Type / City / State / PostalCode / Billing Party / Customer not found
 */
router.post("/addShipPoint",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addShipPoint",
        routePath: "/addShipPoint",
        apiName: "STANDARD_ADD_SHIP_POINT",
    }),
    requestHandler(async (req) => {
        const body = req.body;
        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        body.branchId = req.user.branchId || body.branchId || req.headers["branch"];

        const codeVal = body.code || body.shipPointCode;
        if (!codeVal ||
            (!body.state && !body.stateName) ||
            (!body.city && !body.cityName) ||
            (!body.postalCode && !body.pincode)) {
            const err = AppError.badRequest("Missing required fields (code, state, city, postalCode).");
            await logStandardApi({
                clientId,
                apiName: "STANDARD_ADD_SHIP_POINT",
                apiKey,
                contextType: "STANDARD_API",
                requestBody: body,
                responseBody: null,
                status: "ERROR",
                errorMessage: err.message,
            });
            throw err;
        }

        const rawType = String(body.type || body.typeName || "Consignor-Consignee").trim();
        const isAllowedType = ["consignor-consignee", "consignor consignee", "customer", "dealer", "own"].includes(rawType.toLowerCase());
        if (!isAllowedType) {
            const err = AppError.badRequest("Only 'Consignor-Consignee' type is supported in Standard API.");
            await logStandardApi({
                clientId,
                apiName: "STANDARD_ADD_SHIP_POINT",
                apiKey,
                contextType: "STANDARD_API",
                requestBody: body,
                responseBody: null,
                status: "ERROR",
                errorMessage: err.message,
            });
            throw err;
        }

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_SHIP_POINT",
            endpoint: "/addShipPoint",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => standardService.addShipPoint(body),
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addVehicle:
 *   post:
 *     summary: Add a new Vehicle via Standard API using human-readable values
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleNumber
 *               - ownershipType
 *               - vehicleType
 *               - fleetTraffic
 *               - controllingLocation
 *             properties:
 *               vehicleNumber:
 *                 type: string
 *                 example: "HR55AB8230"
 *               ownershipType:
 *                 type: string
 *                 enum: [Own, Market, Dedicated, Associate, Contracted]
 *                 example: "Own"
 *               vehicleType:
 *                 type: string
 *                 example: "10T Container"
 *               fleetTraffic:
 *                 type: string
 *                 example: "North Zone Traffic"
 *               controllingLocation:
 *                 type: string
 *                 example: "Delhi Fleet Hub"
 *               make:
 *                 type: string
 *                 example: "Tata"
 *               model:
 *                 type: string
 *                 example: "Prima 5530"
 *               segment:
 *                 type: string
 *                 example: "HCV"
 *               emissionStandard:
 *                 type: string
 *                 example: "BS6"
 *               dealerType:
 *                 type: string
 *                 example: "Authorized"
 *               vendor:
 *                 type: string
 *                 example: "VEN001"
 *               dealerName:
 *                 type: string
 *                 example: "ABC Motors"
 *               vehicleStatus:
 *                 type: string
 *                 example: "Active"
 *               registrationDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2024-01-15T00:00:00.000Z"
 *               ownerName:
 *                 type: string
 *                 example: "Apex Logistics Ltd"
 *               hypothecated:
 *                 type: boolean
 *                 example: false
 *               isAC:
 *                 type: boolean
 *                 example: true
 *               capacityRcTon:
 *                 type: number
 *                 example: 35
 *               tareWeightTon:
 *                 type: number
 *                 example: 12.5
 *               goodsWeightAllowedTon:
 *                 type: number
 *                 example: 22.5
 *               grossWeightAllowedTon:
 *                 type: number
 *                 example: 35
 *               dimensions:
 *                 type: number
 *                 example: 32
 *               totalTyres:
 *                 type: integer
 *                 example: 10
 *               yearOfManufacturing:
 *                 type: integer
 *                 example: 2023
 *               chassisNumber:
 *                 type: string
 *                 example: "MAT12345678ABCD"
 *               engineNumber:
 *                 type: string
 *                 example: "ENG98765432"
 *               purchaseDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2024-01-20T00:00:00.000Z"
 *               amcUpto:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-01-20T00:00:00.000Z"
 *               initialKm:
 *                 type: number
 *                 example: 1500
 *               gpsDevices:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     deviceType:
 *                       type: string
 *                       example: "AIS140"
 *                     vendor:
 *                       type: string
 *                       example: "TrackMate"
 *                     imeiNumber:
 *                       type: string
 *                       example: "867543210987654"
 *               insurances:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     insuranceVendor:
 *                       type: string
 *                       example: "Bajaj Allianz"
 *                     insuranceCompany:
 *                       type: string
 *                       example: "Bajaj Allianz GIC"
 *                     policyNumber:
 *                       type: string
 *                       example: "POL-2024-001"
 *                     validFrom:
 *                       type: string
 *                       format: date-time
 *                       example: "2024-01-01T00:00:00.000Z"
 *                     validUpto:
 *                       type: string
 *                       format: date-time
 *                       example: "2025-01-01T00:00:00.000Z"
 *                     agentCode:
 *                       type: string
 *                       example: "AGT-101"
 *                     agentName:
 *                       type: string
 *                       example: "Suresh Sharma"
 *     responses:
 *       200:
 *         description: Vehicle created successfully
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: Vehicle type / Fleet traffic / Branch / Make / Model not found
 */
router.post("/addVehicle",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addVehicle",
        routePath: "/addVehicle",
        apiName: "STANDARD_ADD_VEHICLE",
    }),
    uploadDocument.array("files"),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        let documentsMeta = [];
        if (req.body?.filesMeta) {
            documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
        } else if (Array.isArray(body.documentsMeta)) {
            documentsMeta = body.documentsMeta;
        }

        const files = req.files || [];
        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        body.branchId = req.user.branchId || body.branchId || req.headers["branch"];

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_VEHICLE",
            endpoint: "/addVehicle",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                if (!body.vehicleNumber || !body.ownershipType || (!body.vehicleType && !body.vehicleTypeName)) {
                    throw AppError.badRequest("Missing required fields (vehicleNumber, ownershipType, vehicleType).");
                }
                return standardService.addVehicle(body, documentsMeta, files);
            },
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addDriver:
 *   post:
 *     summary: Add a new Driver via Standard API using human-readable values
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     consumes:
 *       - multipart/form-data
 *       - application/json
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - licenseNumber
 *               - mobile
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Ramesh Sharma"
 *               licenseNumber:
 *                 type: string
 *                 example: "DL0420230012345"
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               email:
 *                 type: string
 *                 example: "ramesh.sharma@example.com"
 *               licenseType:
 *                 type: string
 *                 example: "HTV"
 *               licenseIssueDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2020-01-15T00:00:00.000Z"
 *               licenseValidTill:
 *                 type: string
 *                 format: date-time
 *                 example: "2030-01-15T00:00:00.000Z"
 *               licenseAuthority:
 *                 type: string
 *                 example: "RTO Delhi"
 *               licenseAddress:
 *                 type: string
 *                 example: "Janakpuri, New Delhi"
 *               licenseVerified:
 *                 type: boolean
 *                 example: true
 *               dateOfBirth:
 *                 type: string
 *                 format: date-time
 *                 example: "1990-05-12T00:00:00.000Z"
 *               dateOfJoining:
 *                 type: string
 *                 format: date-time
 *                 example: "2024-01-01T00:00:00.000Z"
 *               fatherName:
 *                 type: string
 *                 example: "Suresh Sharma"
 *               motherName:
 *                 type: string
 *                 example: "Geeta Sharma"
 *               employmentType:
 *                 type: string
 *                 example: "Permanent"
 *               maritalStatus:
 *                 type: string
 *                 enum: [Single, Married, Divorced, Widowed]
 *                 example: "Married"
 *               religion:
 *                 type: string
 *                 example: "Hindu"
 *               assignedVehicleNumber:
 *                 type: string
 *                 example: "DL01AB1234"
 *               passportNumber:
 *                 type: string
 *                 example: "Z1234567"
 *               payCardNumber:
 *                 type: string
 *                 example: "PAY98765"
 *               alternateContact1:
 *                 type: string
 *                 example: "9876543211"
 *               alternateContact2:
 *                 type: string
 *                 example: "9876543212"
 *               permAddressLine1:
 *                 type: string
 *                 example: "H.No 123, Street 4"
 *               permAddressLine2:
 *                 type: string
 *                 example: "Block C"
 *               permCity:
 *                 type: string
 *                 example: "Delhi"
 *               permState:
 *                 type: string
 *                 example: "Delhi"
 *               permCountry:
 *                 type: string
 *                 example: "India"
 *               permPincode:
 *                 type: string
 *                 example: "110001"
 *               tempAddressLine1:
 *                 type: string
 *                 example: "H.No 456, Street 8"
 *               tempAddressLine2:
 *                 type: string
 *                 example: "Block D"
 *               tempCity:
 *                 type: string
 *                 example: "Delhi"
 *               tempState:
 *                 type: string
 *                 example: "Delhi"
 *               tempCountry:
 *                 type: string
 *                 example: "India"
 *               tempPincode:
 *                 type: string
 *                 example: "110001"
 *               branch:
 *                 type: string
 *                 example: "Delhi Hub"
 *               openingBalance:
 *                 type: number
 *                 example: 0
 *               remarks:
 *                 type: string
 *                 example: "Experienced heavy vehicle driver"
 *     responses:
 *       200:
 *         description: Driver created successfully
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: License Type / Employment Type / Vehicle / City / State / Branch not found
 */
router.post("/addDriver",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addDriver",
        routePath: "/addDriver",
        apiName: "STANDARD_ADD_DRIVER",
    }),
    uploadDocument.array("files"),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        let documentsMeta = [];
        if (req.body?.filesMeta) {
            documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
        } else if (Array.isArray(body.documentsMeta)) {
            documentsMeta = body.documentsMeta;
        }

        const files = req.files || [];
        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        body.branchId = req.user.branchId || body.branchId || req.headers["branch"];

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_DRIVER",
            endpoint: "/addDriver",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                if (!body.name || !body.licenseNumber || !body.mobile) {
                    throw AppError.badRequest("Missing required fields (name, licenseNumber, mobile).");
                }
                return standardService.addDriver(body, documentsMeta, files);
            },
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addCustomer:
 *   post:
 *     summary: Add a new Customer via Standard API using human-readable values
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *     consumes:
 *       - application/json
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - address1
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Hindustan Unilever Ltd"
 *               address1:
 *                 type: string
 *                 example: "Unilever House, B. D. Sawant Marg"
 *               address2:
 *                 type: string
 *                 example: "Chakala, Andheri East"
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               email:
 *                 type: string
 *                 example: "logistics.admin@hul.com"
 *               website:
 *                 type: string
 *                 example: "https://www.hul.co.in"
 *               companyType:
 *                 type: string
 *                 example: "Corporate"
 *               category:
 *                 type: string
 *                 example: "Paid"
 *               customerGroup:
 *                 type: string
 *                 example: "Key Account"
 *               LOB:
 *                 type: string
 *                 example: "Logistics"
 *               salesPerson:
 *                 type: string
 *                 example: "Uday Puri (U034)"
 *               accountManager:
 *                 type: string
 *                 example: "Akshit Chauhan (EMP002)"
 *               country:
 *                 type: string
 *                 example: "India (IN)"
 *               state:
 *                 type: string
 *                 example: "Maharashtra"
 *               city:
 *                 type: string
 *                 example: "Mumbai"
 *               postalCode:
 *                 type: string
 *                 example: "400099"
 *               panNo:
 *                 type: string
 *                 example: "AAACH1234H"
 *               tanNo:
 *                 type: string
 *                 example: "MUMH12345U"
 *               cin:
 *                 type: string
 *                 example: "L15140MH1933PLC002030"
 *               creditLimit:
 *                 type: number
 *                 example: 1500000
 *               clientVendorCode:
 *                 type: string
 *                 example: "HUL-CUST-300"
 *               clientVendorRating:
 *                 type: integer
 *                 example: 5
 *               grRequired:
 *                 type: boolean
 *                 example: true
 *               rateOnFirstGr:
 *                 type: boolean
 *                 example: true
 *               billingDateManual:
 *                 type: boolean
 *                 example: false
 *               contacts:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     name:
 *                       type: string
 *                       example: "Rajesh Kumar"
 *                     role:
 *                       type: string
 *                       example: "Logistics Head"
 *                     email:
 *                       type: string
 *                       example: "rajesh.k@hul.com"
 *                     phone:
 *                       type: string
 *                       example: "9876543211"
 *     responses:
 *       200:
 *         description: Customer created successfully
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: Company Type / Category / State / City not found
 */
router.post("/addCustomer",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addCustomer",
        routePath: "/addCustomer",
        apiName: "STANDARD_ADD_CUSTOMER",
    }),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        body.branchId = req.user.branchId || body.branchId || req.headers["branch"];

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_CUSTOMER",
            endpoint: "/addCustomer",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                if (!body.name || !body.address1) {
                    throw AppError.badRequest("Missing required fields (name, address1).");
                }
                return standardService.addCustomer(body);
            },
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addItem:
 *   post:
 *     summary: Add a new Item Master via Standard API using human-readable values
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - itemName
 *               - itemCode
 *               - itemType
 *             properties:
 *               itemName:
 *                 type: string
 *                 example: "Corrugated Box 7 Ply"
 *               itemCode:
 *                 type: string
 *                 example: "CB-7PLY-001"
 *               goodsService:
 *                 type: string
 *                 description: "Goods / Service (Item Nature) - Hardcoded/defaults to Goods"
 *                 example: "Goods"
 *               itemType:
 *                 type: string
 *                 description: "Item Type - e.g. Packing Material, Consumable, Asset"
 *                 example: "Packing Material"
 *               purpose:
 *                 type: string
 *                 description: "Item Purpose - Hardcoded/defaults to Maintenance"
 *                 example: "Maintenance"
 *               itemGroup:
 *                 type: string
 *                 description: "Item Group Name or Code"
 *                 example: "Packaging Materials"
 *               itemSubGroup:
 *                 type: string
 *                 description: "Item Sub Group Name or Code"
 *                 example: "Boxes"
 *               make:
 *                 type: string
 *                 description: "OEM / Make Name or Code"
 *                 example: "Tata"
 *               model:
 *                 type: string
 *                 description: "Model Name"
 *                 example: "Standard Box Model"
 *               account:
 *                 type: string
 *                 description: "Ledger Account Name"
 *                 example: "Packing Material Expense"
 *               hsnSacCode:
 *                 type: string
 *                 description: "HSN / SAC Code"
 *                 example: "48191010"
 *               invTrackingMethod:
 *                 type: string
 *                 description: "Tracking Method - e.g. FIFO, LIFO, Weighted Average"
 *                 example: "FIFO"
 *               preferredVendor:
 *                 type: string
 *                 description: "Vendor Name or Code"
 *                 example: "VEND001"
 *               workGroup:
 *                 type: string
 *                 description: "Work Group Name"
 *                 example: "Body Work"
 *               workSubGroup:
 *                 type: string
 *                 description: "Work Sub Group Name"
 *                 example: "Box Repair"
 *               afterUse:
 *                 type: string
 *                 description: "After Use Value"
 *                 example: "Scrap"
 *               metalType:
 *                 type: string
 *                 description: "Metal Type Value"
 *                 example: "Steel"
 *               assetType:
 *                 type: string
 *                 description: "Asset Type Value"
 *                 example: "Current Asset"
 *               depreciationMethod:
 *                 type: string
 *                 description: "Depreciation Method Value"
 *                 example: "SLM"
 *               usedInItemCode:
 *                 type: string
 *                 description: "Parent / Used In Item Code"
 *                 example: "BOX-MASTER-01"
 *               weightKg:
 *                 type: number
 *                 example: 0.75
 *               volume:
 *                 type: number
 *                 example: 1.2
 *               minStockLevel:
 *                 type: integer
 *                 example: 100
 *               maxStockLevel:
 *                 type: integer
 *                 example: 1000
 *               reorderLevel:
 *                 type: integer
 *                 example: 200
 *               reorderQty:
 *                 type: integer
 *                 example: 500
 *               leadTime:
 *                 type: integer
 *                 example: 7
 *               safetyStock:
 *                 type: integer
 *                 example: 50
 *               purchasePrice:
 *                 type: number
 *                 example: 45.50
 *               vendorLeadTime:
 *                 type: integer
 *                 example: 5
 *               moq:
 *                 type: integer
 *                 example: 100
 *               warrantyPeriod:
 *                 type: integer
 *                 example: 12
 *               expectedLife:
 *                 type: integer
 *                 example: 24
 *               deadStockDays:
 *                 type: integer
 *                 example: 90
 *               MRP:
 *                 type: number
 *                 example: 60.00
 *               openingRate:
 *                 type: number
 *                 example: 40.00
 *               discount:
 *                 type: number
 *                 example: 5.0
 *               expectedLifeKms:
 *                 type: number
 *                 example: 50000
 *               expectedLifeMonths:
 *                 type: integer
 *                 example: 36
 *               ghu:
 *                 type: boolean
 *                 example: false
 *               serialNumber:
 *                 type: boolean
 *                 example: false
 *               invTracking:
 *                 type: boolean
 *                 example: true
 *               isFixedAsset:
 *                 type: boolean
 *                 example: false
 *               used:
 *                 type: boolean
 *                 example: false
 *               isActive:
 *                 type: boolean
 *                 example: true
 *               description:
 *                 type: string
 *                 example: "Primary packaging box"
 *               remarks:
 *                 type: string
 *                 description: "Optional remarks (mapped to description)"
 *                 example: "Primary packaging box"
 *     responses:
 *       200:
 *         description: Item created successfully
 *       400:
 *         description: Missing or invalid fields
 *       404:
 *         description: Master values not found
 */
router.post("/addItem",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addItem",
        routePath: "/addItem",
        apiName: "STANDARD_ADD_ITEM",
    }),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        body.branchId = req.user.branchId || body.branchId || req.headers["branch"];

        // Hard rule: goodsService = "Goods", purpose = "Maintenance"
        body.goodsService = "Goods";
        body.purpose = "Maintenance";

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_ITEM",
            endpoint: "/addItem",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                const hasItemType = body.itemType || body.itemTypeName || body.itemTypeId;

                if (!body.itemName || !body.itemCode || !hasItemType || !body.uom) {
                    throw AppError.badRequest("Missing required fields (itemName, itemCode, itemType, uom).");
                }
                return standardService.addItem(body);
            },
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addGSRN:
 *   post:
 *     summary: Create a Manual GSRN (Goods and Services Received Note) via Standard API
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vendorCode
 *               - storeName
 *               - gsrnDetails
 *             properties:
 *               GRNNO:
 *                 type: string
 *                 example: "GPOPUN262700081"
 *                 description: "Custom GRN / GSRN Number (optional). If provided, this will be saved as the GSRN document number."
 *               vendorCode:
 *                 type: string
 *                 example: "VEND-001"
 *                 description: "Vendor Code, Vendor Name, or vendorId (required)"
 *               branchCode:
 *                 type: string
 *                 example: "BR-001"
 *               storeName:
 *                 type: string
 *                 example: "Main Store"
 *                 description: "Store Name, Store Code, or storeId (required)"
 *               itemGroupName:
 *                 type: string
 *                 example: "Spare Parts"
 *                 description: "Item Group Name or Code (auto-fetched from items in item master)"
 *               gsrnBasis:
 *                 type: string
 *                 example: "Invoice or Delivery Challan"
 *                 description: "GSRN Basis (required)"
 *               gsrnDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-09-01T10:30:00.000Z"
 *               deliveryChallan:
 *                 type: string
 *                 example: "DC-98765"
 *               deliveryChallanDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-09-01T00:00:00.000Z"
 *               invoice:
 *                 type: string
 *                 example: "INV-54321"
 *               invoiceDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-09-01T00:00:00.000Z"
 *               description:
 *                 type: string
 *                 example: "Direct receipt of inventory spares"
 *               submit:
 *                 type: boolean
 *                 example: true
 *                 description: "true = SUBMITTED (with approval flow & inventory receipt), false = DRAFT"
 *               gsrnDetails:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - itemCode
 *                     - gsrnQty
 *                   properties:
 *                     itemCode:
 *                       type: string
 *                       example: "SP-001"
 *                       description: "Item Code (strictly matched with MST_INV_Item; itemGroup and itemSubGroup are fetched directly from the matched item)"
 *                     gsrnQty:
 *                       type: number
 *                       example: 10
 *                     gsrnUom:
 *                       type: string
 *                       example: "NOS"
 *                       description: "Optional (UOM is strictly resolved from Item Master 'uom' field; payload value is ignored)"
 *                     gsrnRate:
 *                       type: number
 *                       example: 450.0
 *                     amountWithoutTax:
 *                       type: number
 *                       example: 4500.0
 *                     igst:
 *                       type: number
 *                       example: 0.0
 *                     cgst:
 *                       type: number
 *                       example: 405.0
 *                     sgst:
 *                       type: number
 *                       example: 405.0
 *                     amount:
 *                       type: number
 *                       example: 5310.0
 *                     itemStatus:
 *                       type: string
 *                       example: "Available"
 *                       description: "Stock Status (defaults to 'Available')"
 *                     invStatus:
 *                       type: string
 *                       example: "New"
 *                       description: "Inventory Status (code, status, or nameCode - defaults to 'New')"
 *                     serialNo:
 *                       type: array
 *                       items:
 *                         type: string
 *                       example: ["SN001", "SN002"]
 *                       description: "Required for serialized items"
 *                     make:
 *                       type: string
 *                       example: "Bosch"
 *                     remarks:
 *                       type: string
 *                       example: "Fresh stock"
 *     responses:
 *       200:
 *         description: GSRN created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "GSRN created and approved successfully"
 *                 data:
 *                   type: object
 *       400:
 *         description: Missing or invalid required fields
 *       404:
 *         description: Vendor / Store / Branch / Item master not found
 */
router.post("/addGSRN",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addGSRN",
        routePath: "/addGSRN",
        apiName: "STANDARD_ADD_GSRN",
    }),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        if (!body.branchId && (req.user.branchId || req.headers["branch"])) {
            body.branchId = req.user.branchId || req.headers["branch"];
        }

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_GSRN",
            endpoint: "/addGSRN",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => standardService.addGSRN(body, req.user),
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addISTN:
 *   post:
 *     summary: Create an Internal Stock Transfer Note (ISTN) via Standard API
 *     description: |
 *       Creates an internal stock transfer between branches and stores using human-readable names or codes.
 *       - Resolves fromBranch/toBranch, fromStore/toStore, itemGroup, items, subGroups, stockStatus, and invStatus.
 *       - By default (`submit: true`), allocates stock from Available and transitions status to `Submitted`.
 *       - Set `autoDispatchReceive: true` to perform full end-to-end transfer (Submit -> Dispatch -> Receive) directly into destination Available stock.
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fromBranch
 *               - toBranch
 *               - fromStore
 *               - lines
 *             properties:
 *               fromBranch:
 *                 type: string
 *                 example: "GGN"
 *                 description: "Source Branch Code or Name"
 *               toBranch:
 *                 type: string
 *                 example: "BOM"
 *                 description: "Destination Branch Code or Name"
 *               fromStore:
 *                 type: string
 *                 example: "Main Store"
 *                 description: "Source Store Code or Name"
 *               toStore:
 *                 type: string
 *                 example: "Transit Store"
 *                 description: "Destination Store Code or Name (optional)"
 *               itemGroup:
 *                 type: string
 *                 example: "Tyres & Tubes"
 *                 description: "Item Group Code or Name (optional - auto-inferred from lines if omitted)"
 *               stockTransferDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-09-22T10:00:00.000Z"
 *               reason:
 *                 type: string
 *                 example: "Branch stock replenishment"
 *               remarks:
 *                 type: string
 *                 example: "High priority stock transfer"
 *               submit:
 *                 type: boolean
 *                 example: true
 *                 description: "true = SUBMITTED (allocates stock), false = DRAFT"
 *               autoDispatchReceive:
 *                 type: boolean
 *                 example: false
 *                 description: "true = Complete end-to-end transfer (Submit -> Dispatch -> Receive)"
 *               lines:
 *                 type: array
 *                 required: true
 *                 items:
 *                   type: object
 *                   required:
 *                     - item
 *                     - requestedQty
 *                   properties:
 *                     item:
 *                       type: string
 *                       example: "TYRE-RAD-001"
 *                       description: "Item Code or Item Name"
 *                     itemSubGroup:
 *                       type: string
 *                       example: "Radial Tyres"
 *                       description: "Item SubGroup Code or Name (optional - auto-inferred from item)"
 *                     requestedQty:
 *                       type: number
 *                       example: 5
 *                       description: "Requested transfer quantity"
 *                     uom:
 *                       type: string
 *                       example: "NOS"
 *                       description: "Unit of measure (optional - defaults to Item UOM)"
 *                     stockStatus:
 *                       type: string
 *                       example: "Available"
 *                       description: "Stock Status (defaults to 'Available')"
 *                     invStatus:
 *                       type: string
 *                       example: "New"
 *                       description: "Inventory Status (defaults to 'New')"
 *                     serialNo:
 *                       type: array
 *                       items:
 *                         type: string
 *                       example: ["SN101", "SN102", "SN103", "SN104", "SN105"]
 *                       description: "Serial numbers (required if item is serialized - must match requestedQty)"
 *                     remarks:
 *                       type: string
 *                       example: "Line remarks"
 *     responses:
 *       200:
 *         description: ISTN created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "ISTN submitted successfully"
 *                 data:
 *                   type: object
 *       400:
 *         description: Missing or invalid required fields / serial mismatch
 *       404:
 *         description: Branch / Store / Item / Status master not found
 *       422:
 *         description: Insufficient on-hand stock for transfer
 */
router.post("/addISTN",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addISTN",
        routePath: "/addISTN",
        apiName: "STANDARD_ADD_ISTN",
    }),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        if (!body.branchId && (req.user.branchId || req.headers["branch"])) {
            body.branchId = req.user.branchId || req.headers["branch"];
        }

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_ISTN",
            endpoint: "/addISTN",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => standardService.addISTN(body, req.user),
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addVendor:
 *   post:
 *     summary: Add a new Vendor via Standard API using human-readable values
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     consumes:
 *       - application/json
 *       - multipart/form-data
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - panNo
 *             properties:
 *               name:
 *                 type: string
 *                 example: "ABC Logistics Ltd"
 *               panNo:
 *                 type: string
 *                 example: "ABCDE1234F"
 *               code:
 *                 type: string
 *                 example: "VEND-101"
 *               vendorCode:
 *                 type: string
 *                 example: "VEND-101"
 *               contactPerson:
 *                 type: string
 *                 example: "Ramesh Kumar"
 *               email:
 *                 type: string
 *                 example: "vendor@abclogistics.com"
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               address1:
 *                 type: string
 *                 example: "Plot 42, Transport Nagar"
 *               address2:
 *                 type: string
 *                 example: "Sector 5"
 *               country:
 *                 type: string
 *                 example: "India (IN)"
 *               state:
 *                 type: string
 *                 example: "Haryana"
 *               city:
 *                 type: string
 *                 example: "Gurugram"
 *               postalCode:
 *                 type: string
 *                 example: "122001"
 *               vendorRating:
 *                 type: string
 *                 example: "5 Star"
 *               paymentTerm:
 *                 type: string
 *                 example: "Net 30"
 *               accountLedger:
 *                 type: string
 *                 example: "Purchase Ledger"
 *               branch:
 *                 type: string
 *                 example: "Delhi Branch"
 *               panHolderName:
 *                 type: string
 *                 example: "Ramesh Kumar"
 *               panVerified:
 *                 type: boolean
 *                 example: true
 *               tanNo:
 *                 type: string
 *                 example: "DELH12345F"
 *               aadharPanLinked:
 *                 type: boolean
 *                 example: true
 *               tdsApplicable:
 *                 type: boolean
 *                 example: true
 *               tdsCategory:
 *                 type: string
 *                 example: "194C"
 *               tdsRate:
 *                 type: number
 *                 example: 2.0
 *               tdsPercentage:
 *                 type: number
 *                 example: 2.0
 *               tdsStatus:
 *                 type: boolean
 *                 example: true
 *               tdsExempted:
 *                 type: boolean
 *                 example: false
 *               numberOfVehicles:
 *                 type: integer
 *                 example: 10
 *               teamPassword:
 *                 type: string
 *                 example: "Vendor@123"
 *               role:
 *                 type: string
 *                 example: "Vendor Admin"
 *               submit:
 *                 type: boolean
 *                 example: false
 *               vendorTypes:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["Transporter", "Broker"]
 *               associatedBranches:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["Delhi Branch", "Gurgaon Hub"]
 *               bankDetails:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     bankName:
 *                       type: string
 *                       example: "State Bank of India"
 *                     accountNumber:
 *                       type: string
 *                       example: "12345678901"
 *                     ifscCode:
 *                       type: string
 *                       example: "SBIN0001234"
 *                     branchName:
 *                       type: string
 *                       example: "Connaught Place"
 *               vendorBranches:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     branchName:
 *                       type: string
 *                       example: "Mumbai Branch"
 *                     address:
 *                       type: string
 *                       example: "Andheri East"
 *                     contactPerson:
 *                       type: string
 *                       example: "Suresh Sharma"
 *                     mobile:
 *                       type: string
 *                       example: "9876543211"
 *                     email:
 *                       type: string
 *                       example: "mumbai@abclogistics.com"
 *                     country:
 *                       type: string
 *                       example: "India (IN)"
 *                     state:
 *                       type: string
 *                       example: "Maharashtra"
 *                     gstNo:
 *                       type: string
 *                       example: "27ABCDE1234F1Z5"
 *                     gstVerified:
 *                       type: boolean
 *                       example: true
 *     responses:
 *       200:
 *         description: Vendor created successfully
 *       400:
 *         description: Missing or invalid fields / Vendor already exists
 *       404:
 *         description: Country / State / City / Vendor Type / Branch / Payment Term not found
 */
router.post("/addVendor",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addVendor",
        routePath: "/addVendor",
        apiName: "STANDARD_ADD_VENDOR",
    }),
    uploadDocument.array("files"),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        let documentsMeta = [];
        if (req.body?.filesMeta) {
            documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
        } else if (Array.isArray(body.documentsMeta)) {
            documentsMeta = body.documentsMeta;
        }

        const files = req.files || [];
        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        body.clientId = clientId;
        body.companyId = req.headers["company"];
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;
        if (!body.branchId && (req.user.branchId || req.headers["branch"])) {
            body.branchId = req.user.branchId || req.headers["branch"];
        }

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_VENDOR",
            endpoint: "/addVendor",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                if (!body.name || !body.panNo) {
                    throw AppError.badRequest("Missing required fields (name, panNo).");
                }
                return standardService.addVendor(body, documentsMeta, files);
            },
            logFn: logStandardApi,
        });
    })
);

/**
 * @swagger
 * /standardApi/addTyreInformation:
 *   post:
 *     summary: Add Tyre Information
 *     description: Ingests on-wheel tyre fitment, inspection, replacement, or job sheet actions directly into Standard Temp.
 *     tags: [Standard API]
 *     security:
 *       - TokenAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               vehicleNumber:
 *                 type: string
 *                 example: "DL8CX0598"
 *                 description: Vehicle number
 *               stencilNumber:
 *                 type: string
 *                 example: "H2120664025"
 *                 description: Stencil number
 *               fitmentDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2025-10-28T11:06:14.916Z"
 *                 description: Fitment date
 *               tyreMake:
 *                 type: string
 *                 example: "JK"
 *                 description: Tyre make (e.g. JK, Apollo, Ceat)
 *               tyreModel:
 *                 type: string
 *                 example: "JDE++"
 *                 description: Tyre model
 *               tyreSize:
 *                 type: string
 *                 example: "295/65 R20"
 *                 description: Tyre size
 *               tyrePosition:
 *                 type: string
 *                 example: "FL"
 *                 description: Tyre position (e.g. FL, FR, DLI, DLO)
 *               tyreNsd:
 *                 type: string
 *                 example: "G1"
 *                 description: Tyre NSD (e.g. G1, G2, G3, G4)
 *               psi:
 *                 type: number
 *                 example: 130
 *                 description: Tyre pressure in PSI
 *               location:
 *                 type: string
 *                 example: "Hub name (NCPKM tyres excluded)"
 *                 description: Location / Hub name
 *               jobSheetActions:
 *                 type: string
 *                 example: "Inspection"
 *                 description: Job sheet / Actions (Inspection, Rotation, Replacement, Air top-up, Alignment, Mechanical issue, Excessive heat, pressure leakage)
 *               totalKmTravelled:
 *                 type: string
 *                 example: "3456 KM"
 *                 description: Total KM Travelled by tyre in its lifetime
 *               odometerReading:
 *                 type: string
 *                 example: "45654 KM"
 *                 description: Odometer reading of vehicle
 *               previousTyreDetails:
 *                 type: object
 *                 example:
 *                   stencilNumber: "H2120664020"
 *                   make: "Apollo"
 *                   model: "JDE++"
 *                   size: "295/65 R20"
 *                   nsd: "G2"
 *                   pressure: 125
 *                 description: Previous tyre details in case of replacement
 *     responses:
 *       200:
 *         description: Request accepted and queued in Standard Temp
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 requestId:
 *                   type: string
 *                   format: uuid
 *                 apiName:
 *                   type: string
 *                   example: "STANDARD_ADD_TYRE_INFORMATION"
 *                 status:
 *                   type: string
 *                   example: "PENDING"
 *                 message:
 *                   type: string
 *                   example: "Request accepted and queued for processing"
 */
router.post("/addTyreInformation",
    createStandardApiAccessMiddleware({
        handlerKey: "standardApi.addTyreInformation",
        routePath: "/addTyreInformation",
        apiName: "STANDARD_ADD_TYRE_INFORMATION",
    }),
    requestHandler(async (req) => {
        let body = req.body || {};
        if (typeof req.body?.data === "string") {
            try {
                body = JSON.parse(req.body.data);
            } catch (e) {
                throw AppError.badRequest("Invalid JSON format in 'data' field.");
            }
        } else if (req.body?.data && typeof req.body.data === "object") {
            body = req.body.data;
        }

        const clientId = req.user?.clientId;
        const apiKey = extractApiKey(req);

        if (typeof body === "object" && !Array.isArray(body)) {
            body.clientId = clientId;
            body.companyId = req.headers["company"];
            body.createdBy = req.user.name;
            body.createdById = req.user.id;
            body.createdByRole = req.user.role;
            if (!body.branchId && (req.user.branchId || req.headers["branch"])) {
                body.branchId = req.user.branchId || req.headers["branch"];
            }
        }

        return stageAndProcessStandardApi({
            apiName: "STANDARD_ADD_TYRE_INFORMATION",
            endpoint: "/addTyreInformation",
            payload: body,
            reqUser: req.user,
            headers: req.headers,
            apiKey,
            handlerFn: () => {
                return standardService.addTyreInformation(body);
            },
            logFn: logStandardApi,
        });
    })
);

module.exports = router;


