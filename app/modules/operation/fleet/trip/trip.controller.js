const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const { printTrip } = require('./trip.print');
const AppError = require("../../../../shared/errors/AppError");
const { uploadImage, uploadDocument } = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const tripService = require("./trip.service");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const { mapTripResponsePayload } = require("./trip.mapper");
const {
    validateAllocateTripPayload,
    validateFetchTripJobsPayload,
    validateUpdateTripPayload,
    validateAllocateResourcesPayload,
    validateAddTripEventPayload,
    validateStartDatePayload,
    validateEndDatePayload,
    validateCancelTripPayload,
    validateRouteSegmentEventPayload,
    validateTranshipmentPayload,
    validateUploadTripDocumentsPayload,
} = require("./trip.validator");
const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: "OPS_PE_TRIP_HEADER" });

const isPlainObject = (value) => value && typeof value === "object" && !Array.isArray(value);

const withTripResponseMapping = (handler) => async (req, res, next) => (
    mapTripResponsePayload(await handler(req, res, next), { tripId: req?.params?.id })
);

const parseJsonField = (value, fieldName) => {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value !== "string") return value;

    try {
        return JSON.parse(value);
    } catch (error) {
        throw AppError.badRequest(`${fieldName} must be valid JSON`);
    }
};

const normalizeRouteSegmentEventInput = async (req) => {
    const rawBody = req.body || {};

    // Client may send all fields inside a "data" JSON string (multipart/form-data pattern)
    let topLevel = { ...rawBody };
    if (typeof rawBody.data === 'string') {
        try {
            const parsed = JSON.parse(rawBody.data);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                topLevel = { ...parsed, ...rawBody, data: parsed.data ?? rawBody.data };
            }
        } catch { /* not a JSON object, keep as-is */ }
    }

    const payload = { ...topLevel };

    const parsedData = parseJsonField(payload.data, "data");
    if (parsedData !== undefined) payload.data = parsedData;

    const parsedCnNumbers = parseJsonField(payload.cnNumbers, "cnNumbers");
    if (parsedCnNumbers !== undefined) payload.cnNumbers = parsedCnNumbers;

    const parsedFilesMeta = parseJsonField(payload.filesMeta, "filesMeta");
    const filesMeta = await commonUtility.normalizeFilesMeta(parsedFilesMeta ?? payload.filesMeta);

    return {
        payload,
        filesMeta,
    };
};

const mergeIncludeWithDefaults = (defaults, requested) => {
    const requestedSafe = isPlainObject(requested) ? requested : {};
    const merged = { ...defaults };

    for (const key of Object.keys(requestedSafe)) {
        const defaultValue = defaults ? defaults[key] : undefined;
        const requestedValue = requestedSafe[key];

        if (isPlainObject(defaultValue) && isPlainObject(requestedValue)) {
            const childMerged = mergeIncludeWithDefaults(defaultValue, requestedValue);
            if (childMerged.select && childMerged.include && isPlainObject(childMerged.select) && isPlainObject(childMerged.include)) {
                childMerged.select = {
                    ...childMerged.select,
                    ...childMerged.include
                };
                delete childMerged.include;
            }
            merged[key] = childMerged;
            continue;
        }

        if (defaultValue === undefined) {
            merged[key] = requestedValue;
        } else if (requestedValue === true && isPlainObject(defaultValue)) {
            merged[key] = defaultValue;
        } else {
            merged[key] = requestedValue;
        }
    }

    if (merged.select && merged.include && isPlainObject(merged.select) && isPlainObject(merged.include)) {
        merged.select = {
            ...merged.select,
            ...merged.include
        };
        delete merged.include;
    }

    if (defaults?.tripEvents && (merged.tripEvents === true || isPlainObject(merged.tripEvents))) {
        merged.tripEvents = defaults.tripEvents;
    }

    if (defaults?.tripSubEvents && (merged.tripSubEvents === true || isPlainObject(merged.tripSubEvents) || !merged.tripSubEvents)) {
        merged.tripSubEvents = defaults.tripSubEvents;
    }

    return merged;
};

const branchLocationSelect = {
    id: true,
    nameCode: true,
    branchName: true,
    branchCode: true,
    branchAddress1: true,
    branchAddress2: true,
    latitude: true,
    longitude: true,
    city: { select: { name: true } },
    state: { select: { name: true } },
    postalCode: { select: { code: true, name: true } },
};

const shipPointLocationSelect = {
    id: true,
    nameCode: true,
    name: true,
    code: true,
    locationName: true,
    address1: true,
    address2: true,
    latitude: true,
    longitude: true,
    city: { select: { name: true } },
    state: { select: { name: true } },
    postalCode: { select: { code: true, name: true } },
};

const tripVendorDetailInclude = {
    select: {
        id: true,
        code: true,
        name: true,
        nameCode: true,
        panNo: true,
        documents: true,
        tdsPercentage: true,
        bankDetails: {
            include: {
                bankName: {
                    select: {
                        codeValue: true,
                    },
                },
            },
        },
    },
};

const bidSupplierDefaultInclude = {
    include: {
        vendor: { select: { id: true, name: true, code: true, nameCode: true } },
        status: { select: { id: true, codeValue: true } },
        bidSupplierResponses: {
            orderBy: { responseDate: "desc" },
        },
    },
};

const TRIP_DETAILS_DEFAULT_INCLUDE = {
    status: { select: { id: true, codeValue: true } },
    vehicleType: { select: { id: true, vehicleType: true } },
    route: { select: { id: true, name: true, routeKm: true } },
    customer: { select: { id: true, name: true, code: true, nameCode: true } },
    driver: { select: { id: true, name: true, nameCode: true, mobile: true, licenseNumber: true } },
    vehicle: {
        select: {
            id: true,
            vehicleNumber: true,
            gpsLastLocation: true,
            gpsLastLocationTime: true,
            currentGPSStatus: {
                select: {
                    lat: true,
                    lng: true,
                    address: true,
                },
                take: 1,
                orderBy: { updatedAt: "desc" },
            },
        },
    },
    tripSheet: { select: { id: true, tripSheetNumber: true } },
    company: { select: { id: true, name: true, code: true, nameCode: true } },
    vendor: tripVendorDetailInclude,
    selectedBidSupplier: bidSupplierDefaultInclude,
    bid: {
        include: {
            status: { select: { id: true, codeValue: true } },
            bidSuppliers: bidSupplierDefaultInclude,
        },
    },
    bookingJobs: {
        include: {
            branch: { select: branchLocationSelect },
            bookingRequest: {
                include: {
                    brStatus: { select: { id: true, codeValue: true } },
                    bookingBranch: { select: branchLocationSelect },
                    servingBranch: { select: branchLocationSelect },
                    deliveryBranch: { select: branchLocationSelect },
                    consignor: { select: shipPointLocationSelect },
                    consignee: { select: shipPointLocationSelect },
                    customerContract: { select: { id: true, nameCode: true } },
                    customer: { select: { id: true, nameCode: true } },
                    gc: {
                        include: {
                            gcType: { select: { id: true, codeValue: true } },
                            gcStatus: { select: { id: true, codeValue: true } },
                            bookingBranch: { select: branchLocationSelect },
                            servingBranch: { select: branchLocationSelect },
                            deliveryBranch: { select: branchLocationSelect },
                            consignor: { select: shipPointLocationSelect },
                            consignee: { select: shipPointLocationSelect },
                            customerContract: { select: { id: true, nameCode: true } },
                            customer: { select: { id: true, nameCode: true } },
                        },
                    },
                },
            },
            goodsConsignment: {
                include: {
                    gcType: { select: { id: true, codeValue: true } },
                    gcStatus: { select: { id: true, codeValue: true } },
                    bookingBranch: { select: branchLocationSelect },
                    servingBranch: { select: branchLocationSelect },
                    deliveryBranch: { select: branchLocationSelect },
                    consignor: { select: shipPointLocationSelect },
                    consignee: { select: shipPointLocationSelect },
                    customerContract: { select: { id: true, nameCode: true } },
                    customer: { select: { id: true, nameCode: true } },
                },
            },
        },
    },
    tripHandlers: {
        include: {
            vendor: { select: { id: true, name: true, code: true, nameCode: true } },
            details: {
                include: {
                    role: { select: { id: true, roleName: true, code: true } },
                    selectedBidSupplier: bidSupplierDefaultInclude,
                },
            },
            bid: {
                include: {
                    status: { select: { id: true, codeValue: true } },
                    bidSuppliers: bidSupplierDefaultInclude,
                },
            },
        },
    },
    tripEquipments: {
        include: {
            vendor: { select: { id: true, name: true, code: true, nameCode: true } },
            details: {
                include: {
                    equipment: { select: { id: true, itemName: true, itemCode: true, nameCode: true } },
                    selectedBidSupplier: bidSupplierDefaultInclude,
                },
            },
            bid: {
                include: {
                    status: { select: { id: true, codeValue: true } },
                    bidSuppliers: bidSupplierDefaultInclude,
                },
            },
        },
    },
    vehicleInfos: {
        include: {
            bidSupplier: bidSupplierDefaultInclude,
        },
    },
    routeSegment: {
        orderBy: { sequence: "asc" },
        include: {
            operationEvents: { orderBy: { eventDateTime: "desc" } },
        },
    },
    routeSegmentEvents: { orderBy: { eventDateTime: "desc" } },
    advanceBudgetMatrix: true,
    tripEvents: {
        include: {
            event: { select: { id: true, eventCode: true, nameCode: true } },
        },
    },
    tripSubEvents: {
        orderBy: { eventDate: "desc" },
        include: {
            sbEvent: {
                select: {
                    id: true,
                    subEventCode: true,
                    nameCode: true,
                    eventId: true,
                    event: {
                        select: {
                            id: true,
                            eventCode: true,
                            nameCode: true,
                            eventName: { select: { id: true, codeValue: true } },
                        },
                    },
                    subEventName: { select: { id: true, codeValue: true } },
                },
            },
        },
    },
    VB_Trip_Track: {
        where: { recordType: "STATUS" },
        include: {
            status: { select: { id: true, codeValue: true } },
        },
        orderBy: { createdAt: "asc" },
    },
    depsIncidents: {
        include: {
            depsIncidentStatus: { select: { id: true, codeValue: true } },
            depsReason: { select: { id: true, codeValue: true } },
        },
    },
    tripDeals: {
        where: { deleted: false },
        orderBy: { createdAt: "desc" },
        include: {
            status: { select: { id: true, codeValue: true, description: true } },
            charges: {
                include: {
                    item: { select: { id: true, itemCode: true, itemName: true, nameCode: true } },
                },
            },
            deductions: {
                include: {
                    slaMaster: {
                        include: {
                            slaCategory: { select: { id: true, codeValue: true } },
                            serviceLevel: { select: { id: true, codeValue: true } },
                            KPI: { select: { id: true, codeValue: true } },
                        },
                    },
                },
            },
            bankAccount: {
                include: {
                    bankName: { select: { id: true, codeValue: true } },
                },
            },
            payments: {
                where: { deleted: false },
                orderBy: { createdAt: "desc" },
                include: {
                    payments: {
                        include: {
                            bankAccount: {
                                include: {
                                    bankName: { select: { id: true, codeValue: true } },
                                },
                            },
                        },
                    },
                },
            },
            approvals: {
                orderBy: { level: "asc" },
                include: {
                    role: {
                        select: {
                            id: true,
                            roleId: true,
                            role: { select: { id: true, roleName: true, code: true } },
                        },
                    },
                },
            },
        },
    },
};


/**
 * @swagger
 * tags:
 *   - name: Operation Trip
 *     description: Operational trip allocation and lifecycle APIs
 *
 * components:
 *   schemas:
 *     OperationTripAllocate:
 *       type: object
 *       required: [source, destination, routeName, loadStatus]
 *       properties:
 *         vehicleTypeId:
 *           type: string
 *         vehicleTypeName:
 *           type: string
 *         jobIds:
 *           type: array
 *           items:
 *             type: string
 *         jobNames:
 *           type: array
 *           items:
 *             type: string
 *         source:
 *           type: string
 *         via:
 *           type: array
 *           items:
 *             type: string
 *         destination:
 *           type: string
 *         transportMode:
 *           type: string
 *           example: Road
 *         ownershipType:
 *           type: string
 *           enum: [Own, Market, Dedicated, Associate]
 *         loadStatus:
 *           type: string
 *           enum: [EMPTY, LOADED]
 *         tripSheetId:
 *           type: string
 *         vehicleId:
 *           type: string
 *         driverId:
 *           type: string
 *         legBehavior:
 *           type: array
 *           items:
 *             type: string
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Optional. If not provided, system current datetime is used.
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: Optional for both EMPTY and LOADED. If not provided in LOADED, it is auto-calculated.
 *         routeName:
 *           type: string
 *         routeId:
 *           type: string
 *         branchId:
 *           type: string
 *           description: Optional branch/location id for trip master
 *         routeKm:
 *           type: number
 *         routeEta:
 *           type: string
 *         routeEtaSeconds:
 *           type: integer
 *         routeSegment:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               sequence:
 *                 type: number
 *                 example: 1
 *               location:
 *                 type: string
 *                 example: New Delhi
 *               lat:
 *                 type: number
 *                 example: 28.6139298
 *               lng:
 *                 type: number
 *                 example: 77.2088282
 *               pickupWeight:
 *                 type: number
 *                 example: 223
 *               distance:
 *                 type: number
 *                 example: 0
 *               duration:
 *                 type: number
 *                 example: 0
 *               deliveryWeight:
 *                 type: number
 *                 example: 0
 *               loadCns:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["CN300206T", "CN300207T"]
 *               unloadCns:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: []
 *               balanceWeight:
 *                 type: number
 *                 example: 223
 *             required:
 *               - sequence
 *               - location
 *               - lat
 *               - lng
 *               - pickupWeight
 *               - distance
 *               - duration
 *               - deliveryWeight
 *               - loadCns
 *               - unloadCns
 *               - balanceWeight
 *           example:
 *             - sequence: 1
 *               location: New Delhi
 *               lat: 28.6139298
 *               lng: 77.2088282
 *               pickupWeight: 223
 *               distance: 0
 *               duration: 0
 *               deliveryWeight: 0
 *               loadCns: ["CN300206T", "CN300207T"]
 *               unloadCns: []
 *               balanceWeight: 223
 *     OperationTripUpdate:
 *       type: object
 *       properties:
 *         remark:
 *           type: string
 *           description: Optional note stored in trip update history.
 *         source:
 *           type: string
 *         via:
 *           type: array
 *           items:
 *             type: string
 *         destination:
 *           type: string
 *         transportMode:
 *           type: string
 *         ownershipType:
 *           type: string
 *           enum: [Own, Market, Dedicated, Associate]
 *         loadStatus:
 *           type: string
 *           enum: [EMPTY, LOADED]
 *         vehicleTypeId:
 *           type: string
 *         tripSheetId:
 *           type: string
 *         vehicleId:
 *           type: string
 *         driverId:
 *           type: string
 *         legBehavior:
 *           type: array
 *           items:
 *             type: string
 *         routeName:
 *           type: string
 *         routeId:
 *           type: string
 *         branchId:
 *           type: string
 *           description: Optional branch/location id for trip master
 *         routeKm:
 *           type: number
 *         routeEta:
 *           type: string
 *         routeEtaSeconds:
 *           type: integer
 *         routeSegment:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               sequence:
 *                 type: number
 *                 example: 1
 *               location:
 *                 type: string
 *                 example: New Delhi
 *               lat:
 *                 type: number
 *                 example: 28.6139298
 *               lng:
 *                 type: number
 *                 example: 77.2088282
 *               pickupWeight:
 *                 type: number
 *                 example: 223
 *               distance:
 *                 type: number
 *                 example: 0
 *               duration:
 *                 type: number
 *                 example: 0
 *               deliveryWeight:
 *                 type: number
 *                 example: 0
 *               loadCns:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["CN300206T", "CN300207T"]
 *               unloadCns:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: []
 *               balanceWeight:
 *                 type: number
 *                 example: 223
 *             required:
 *               - sequence
 *               - location
 *               - lat
 *               - lng
 *               - pickupWeight
 *               - distance
 *               - duration
 *               - deliveryWeight
 *               - loadCns
 *               - unloadCns
 *               - balanceWeight
 *           example:
 *             - sequence: 1
 *               location: New Delhi
 *               lat: 28.6139298
 *               lng: 77.2088282
 *               pickupWeight: 223
 *               distance: 0
 *               duration: 0
 *               deliveryWeight: 0
 *               loadCns: ["CN300206T", "CN300207T"]
 *               unloadCns: []
 *               balanceWeight: 223
 *     OperationTripCancel:
 *       type: object
 *       properties:
 *         reason:
 *           type: string
 *         nextStatusId:
 *           type: string
 *           description: Optional cancel status override. Must point to Cancelled/Canceled status.
 *     OperationTripRouteSegmentEvent:
 *       type: object
 *       required:
 *         - tripId
 *         - routeSegmentId
 *         - eventType
 *       properties:
 *         tripId:
 *           type: string
 *         routeSegmentId:
 *           type: string
 *         eventType:
 *           type: string
 *           enum: [ARRIVE, LOAD, UNLOAD, DEPARTURE, LOAD_START, LOAD_END, UNLOAD_START, UNLOAD_END, VEHICLE_ARRIVED, VEHICLE_DEPARTED, RESCHEDULE]
 *         data:
 *           oneOf:
 *             - type: object
 *               properties:
 *                 eventDateTime:
 *                   type: string
 *                   format: date-time
 *                 remarks:
 *                   type: string
 *             - type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   cnNumber:
 *                     type: string
 *                   loadDateTime:
 *                     type: string
 *                     format: date-time
 *                   loadQty:
 *                     type: number
 *                   unloadDateTime:
 *                     type: string
 *                     format: date-time
 *                   unloadQty:
 *                     type: number
 *                   podStatus:
 *                     type: string
 *                   podDocuments:
 *                     type: array
 *                     items:
 *                       type: object
 *                   remarks:
 *                     type: string
 *                   bayId:
 *                     type: string
 *                     description: Optional bay ID for this CN unload
 *                   ghus:
 *                     type: array
 *                     items:
 *                       type: string
 *                     description: Optional list of GHU serial numbers for this CN
 *         bayId:
 *           type: string
 *           description: Optional root bay ID for UNLOAD events
 *         eventDate:
 *           type: string
 *           format: date-time
 *           description: Optional. Defaults to current datetime.
 *         cnNumbers:
 *           type: array
 *           items:
 *             type: string
 *           description: Optional. If omitted for load/unload events, segment loadCns/unloadCns are used.
 *         remarks:
 *           type: string
 *       example:
 *         tripId: "06bf8d76-f584-4560-ae50-56d805a33e75"
 *         routeSegmentId: "dabf6d34-0705-4ef2-abbe-f7938a933512"
 *         eventType: LOAD
 *         data:
 *           - cnNumber: "CN300206T"
 *             loadDateTime: "2026-06-06T09:38:03.000Z"
 *             loadQty: 33
 *             remarks: "okk"
 *     OperationTripTranshipment:
 *       type: object
 *       required: [tripId, fromCity, toCity, km, vehicleId, shiftedGhus]
 *       properties:
 *         tripId:
 *           type: string
 *           description: Source trip ID that experienced breakdown/transhipment
 *           example: "436bf930-87ac-4f1b-844c-a21c2397c762"
 *         fromCity:
 *           type: string
 *           description: Origin location / city of transhipment
 *           example: "Delhi"
 *         toCity:
 *           type: string
 *           description: Destination city for the transhipped goods
 *           example: "Najagarh"
 *         km:
 *           type: number
 *           description: Route distance in KM for the new trip
 *           example: 100
 *         vehicleId:
 *           type: string
 *           description: New vehicle ID to load goods onto
 *           example: "fbc7e474-c53c-4028-a845-71f29bcc912b"
 *         driverId:
 *           type: string
 *           description: Driver ID for the new vehicle
 *           example: "bc98d205-4feb-405c-b0f0-03260ecea675"
 *         reason:
 *           type: string
 *           description: Reason for transhipment (e.g. Breakdown)
 *           example: "Breakdown"
 *         transhipmentDateTime:
 *           type: string
 *           format: date-time
 *           description: Date and time when transhipment occurred
 *           example: "2026-10-19T09:50:00.000Z"
 *         remarks:
 *           type: string
 *           description: Remarks / notes
 *           example: "Transhipment due to engine breakdown"
 *         remainingKm:
 *           type: number
 *           description: Remaining distance on original trip
 *           example: 36.68
 *         shiftedGhus:
 *           type: array
 *           description: List of GHUs / packages shifted to the new vehicle
 *           items:
 *             type: object
 *             required: [cnNumber, ghuSl]
 *             properties:
 *               cnNumber:
 *                 type: string
 *                 example: "CN15100002T"
 *               ghuSl:
 *                 type: string
 *                 example: "1210"
 *               ghuName:
 *                 type: string
 *                 example: "Cartoon Box (GHU002)"
 *     OperationTripAddEvent:
 *       type: object
 *       required: [tripId, eventDate]
 *       properties:
 *         tripId:
 *           type: string
 *           description: Trip ID
 *         eventId:
 *           type: string
 *           description: Main Event ID (provide eventId or sbEventId)
 *         sbEventId:
 *           type: string
 *           description: Sub Event ID (provide eventId or sbEventId)
 *         eventDate:
 *           type: string
 *           format: date-time
 *           description: Date & time of event
 *         remark:
 *           type: string
 *           description: Optional remark
 */

/**
 * @swagger
 * /trip/search-trip:
 *   post:
 *     summary: Search trips
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *               limit:
 *                 type: integer
 *               search:
 *                 type: string
 *               statusId:
 *                 type: string
 *               vehicleId:
 *                 type: string
 *               driverId:
 *                 type: string
 *               routeId:
 *                 type: string
 *               loadStatus:
 *                 type: string
 *                 enum: [EMPTY, LOADED]
 *               startDateFrom:
 *                 type: string
 *                 format: date-time
 *               startDateTo:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       200:
 *         description: Trips loaded
 */

/**
 * @swagger
 * /trip:
 *   get:
 *     summary: Get trips
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: statusId
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Trips loaded
 */

/**
 * @swagger
 * /trip/details-trip/{id}:
 *   post:
 *     summary: Get trip details by ID
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Trip details loaded
 *       404:
 *         description: Trip not found
 */

/**
 * @swagger
 * /trip/details-empty-trip/{id}:
 *   post:
 *     summary: Get empty trip details by ID
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Empty trip details loaded
 *       404:
 *         description: Empty trip not found
 */

/**
 * @swagger
 * /trip/{id}:
 *   get:
 *     summary: Get trip by ID
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Trip details loaded
 */

/**
 * @swagger
 * /trip/fetch-jobs:
 *   post:
 *     summary: Fetch jobs available for trip route
 *     description: Resolves source/via/destination as branch or city and returns unassigned Due transport jobs matching Pickup, Linehaul, Delivery, or Pickup and Delivery leg behavior. Can also fetch pending transport jobs for specific CNs by passing cnIds.
 *     tags: [Operation Trip]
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
 *             properties:
 *               cnIds:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: List of CN IDs to fetch pending transport jobs for. If provided, source and destination are optional.
 *               source:
 *                 type: string
 *                 description: Branch id/code/name or city id/name. Pickup and linehaul jobs are matched from this location.
 *               via:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Branch/city route stops used as next locations.
 *               destination:
 *                 type: string
 *                 description: Branch id/code/name or city id/name used as final next location.
 *               legBehavior:
 *                 type: array
 *                 items:
 *                   type: string
 *                   enum: [Pickup, Linehaul, Delivery, Pickup and Delivery]
 *     responses:
 *       200:
 *         description: Jobs loaded
 */

/**
 * @swagger
 * /trip/transhipment:
 *   post:
 *     summary: Create a transhipment trip when a vehicle breaks down or goods are shifted
 *     description: Creates a new child trip with the shifted CNs/GHUs, logs transhipment event and tracking on original trip and shifted items, updates vehicle statuses. Multiple transhipment trips can be created against one source trip.
 *     tags: [Operation Trip]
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
 *             $ref: '#/components/schemas/OperationTripTranshipment'
 *     responses:
 *       200:
 *         description: Transhipment trip created successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Trip, vehicle, driver, or consignment not found
 *       422:
 *         description: Unprocessable request
 */

/**
 * @swagger
 * /trip/allocateTrip:
 *   post:
 *     summary: Allocate booking jobs and create a trip
 *     description: Validates vehicle and driver availability so their trip date windows do not overlap.
 *     tags: [Operation Trip]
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
 *             $ref: '#/components/schemas/OperationTripAllocate'
 *     responses:
 *       200:
 *         description: Trip allocated successfully
 *       422:
 *         description: Vehicle or driver overlaps with another trip
 */

/**
 * @swagger
 * /trip/edit-trip/{id}:
 *   put:
 *     summary: Edit a trip
 *     description: If vehicle, driver, startDate, or endDate changes, the API rejects overlapping trip windows.
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/OperationTripUpdate'
 *     responses:
 *       200:
 *         description: Trip updated successfully
 *       422:
 *         description: Vehicle or driver overlaps with another trip
 */

/**
 * @swagger
 * /trip/start-date/{id}:
 *   put:
 *     summary: Update trip start date
 *     description: Updates only startDate, saves update history, and validates overlap for current trip vehicle/driver.
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [startDate]
 *             properties:
 *               startDate:
 *                 type: string
 *                 format: date-time
 *               remark:
 *                 type: string
 *               nextStatusId:
 *                 type: string
 *                 description: Optional status override. Defaults to Started when configured.
 *     responses:
 *       200:
 *         description: Trip start date updated successfully
 *       422:
 *         description: Trip overlaps with another trip
 */

/**
 * @swagger
 * /trip/end-date/{id}:
 *   put:
 *     summary: Update trip end date
 *     description: Updates only endDate, saves update history, and validates overlap for current trip vehicle/driver.
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [endDate]
 *             properties:
 *               endDate:
 *                 type: string
 *                 format: date-time
 *               remark:
 *                 type: string
 *               nextStatusId:
 *                 type: string
 *                 description: Optional status override. Defaults to Ended when configured.
 *     responses:
 *       200:
 *         description: Trip end date updated successfully
 *       422:
 *         description: Trip overlaps with another trip
 */

/**
 * @swagger
 * /trip/route-segment/{segmentId}:
 *   put:
 *     summary: Record a route segment operational event
 *     description: Updates route segment event timestamps and writes trip tracking. Supports application/json and multipart/form-data payloads. For UNLOAD events you can send podStatus and podDocuments, and upload POD files using files + filesMeta.
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: segmentId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: tripId
 *         required: false
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/OperationTripRouteSegmentEvent'
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [tripId, eventType, data]
 *             properties:
 *               tripId:
 *                 type: string
 *               eventType:
 *                 type: string
 *                 enum: [ARRIVE, LOAD, UNLOAD, DEPARTURE, LOAD_START, LOAD_END, UNLOAD_START, UNLOAD_END, VEHICLE_ARRIVED, VEHICLE_DEPARTED, RESCHEDULE]
 *               data:
 *                 type: string
 *                 description: JSON string. For UNLOAD, each item can include podStatus and podDocuments.
 *               cnNumbers:
 *                 type: string
 *                 description: Optional JSON array string.
 *               remarks:
 *                 type: string
 *               filesMeta:
 *                 type: string
 *                 description: JSON array string. Each item should include uniqueId and cnNumber.
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       200:
 *         description: Route segment event recorded successfully
 *       400:
 *         description: Invalid event payload or branch resolution failure for CN tracking
 *       404:
 *         description: Route segment or CN not found
 *
 * /trip/route-segment:
 *   post:
 *     summary: Record a route segment operation event
 *     description: Accepts ARRIVE, LOAD, UNLOAD and DEPARTURE payloads. LOAD/UNLOAD writes CN tracking; all events write trip tracking and route segment event rows.
 *     tags: [Operation Trip]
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
 *             $ref: '#/components/schemas/OperationTripRouteSegmentEvent'
 *     responses:
 *       200:
 *         description: Route segment event recorded successfully
 *       400:
 *         description: Invalid event payload
 *       404:
 *         description: Route segment or CN not found
 */

/**
 * @swagger
 * /trip/cancel-trip/{id}:
 *   put:
 *     summary: Cancel a trip
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/OperationTripCancel'
 *     responses:
 *       200:
 *         description: Trip cancelled successfully
 *       404:
 *         description: Trip not found
 */

router.all("*", authService.validate);



const buildTripSummaryWhere = (req) => {
    const where = {};
    if (req.user.role !== "Super Admin") {
        where.clientId = req.user.clientId;
    } else if (req.body?.clientId !== undefined && req.body?.clientId !== null) {
        where.clientId = Array.isArray(req.body.clientId) ? { in: req.body.clientId } : req.body.clientId;
    }

    const companyId = req.user.role !== "Super Admin" ? (req.headers?.company || req.user.companyId) : req.body?.companyId;
    if (companyId !== undefined && companyId !== null) {
        const incoming = Array.isArray(companyId) ? companyId : [companyId];
        const validIds = incoming.map(id => (id ? String(id).trim() : '')).filter(id => id !== '');
        const orConditions = [];
        if (validIds.length > 0) {
            orConditions.push({ companyId: { in: validIds } });
        }
        if (incoming.some(id => !id || String(id).trim() === '')) {
            orConditions.push({ companyId: null });
            orConditions.push({ companyId: '' });
        }
        if (orConditions.length > 0) {
            if (!where.AND) where.AND = [];
            where.AND.push({ OR: orConditions });
        }
    }

    return where;
};

const withTripSearchSummary = async (result, where, req) => {
    if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
        return result;
    }

    if (req?.body?.includeStatusSummary === false) {
        return result;
    }

    const [summary, statusSummary] = where
        ? await Promise.all([
            tripService.buildTripSearchSummary(where),
            tripService.buildTripStatusSummary(where),
        ])
        : [
            {
                count: result.data.totalRecords,
                total: result.data.totalRecords,
                totalCount: result.data.totalRecords,
            },
            {
                total: result.data.totalRecords,
                byStatus: [],
            },
        ];

    return {
        ...result,
        data: {
            ...(result?.data || {}),
            statusSummary,
            summary: {
                ...(result?.data?.summary || {}),
                ...summary,
            },
        },
    };
};

const handleSearchTrip = (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"] || req.user.companyId;
    }

    const filters = isPlainObject(req.body?.filters) ? req.body.filters : null;
    const wantsCancelled = filters && (filters.isCancelled === true || filters.isCancelled === "true");

    if (filters && isPlainObject(filters.status) && isPlainObject(filters.status.codeValue)) {
        filters["status.codeValue"] = {
            ...(isPlainObject(filters["status.codeValue"]) ? filters["status.codeValue"] : {}),
            ...filters.status.codeValue,
        };

        const { codeValue, ...remainingStatus } = filters.status;
        if (Object.keys(remainingStatus).length > 0) {
            filters.status = remainingStatus;
        } else {
            delete filters.status;
        }
    }

    if (wantsCancelled && filters) {
        // When cancelled filter is requested, rely on boolean field only.
        filters.isCancelled = true;
        delete filters.status;
        delete filters["status.codeValue"];
    }

    req.body.include = mergeIncludeWithDefaults(
        TRIP_DETAILS_DEFAULT_INCLUDE,
        req.body.include,
    );

    const summaryWhere = buildTripSummaryWhere(req);

    return requestHandler(async (request) => {
        const rawResult = await fetchAllData(request);
        const mappedResult = await mapTripResponsePayload(rawResult);
        return withTripSearchSummary(mappedResult, summaryWhere, request);
    })(req, res, next);
};

router.post("/search-trip", handleSearchTrip);
router.post("/search", handleSearchTrip);

router.post("/details-trip/:id", (req, res, next) => {
    req.body = req.body || {};

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"] || req.user.companyId;
    }

    if (req.body.print === true) {
        return requestHandler(printTrip)(req, res, next);
    }

    if (req.body.select && typeof req.body.select === "object" && !Array.isArray(req.body.select)) {
        req.body.select.id = true;
    }

    req.body.include = mergeIncludeWithDefaults(
        TRIP_DETAILS_DEFAULT_INCLUDE,
        req.body.include,
    );

    return requestHandler(withTripResponseMapping(fetchById))(req, res, next);
});

router.post("/details-empty-trip/:id", (req, res, next) => {
    req.body = req.body || {};

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"] || req.user.companyId;
    }

    req.body.include = mergeIncludeWithDefaults(
        TRIP_DETAILS_DEFAULT_INCLUDE,
        req.body.include,
    );

    return requestHandler(withTripResponseMapping(async () => {
        const result = await fetchById(req);
        const trip = result?.data?.data || result?.data;

        if (trip?.loadStatus !== "EMPTY") {
            throw AppError.notFound("Empty trip not found");
        }

        return result;
    }))(req, res, next);
});

router.post("/fetch-jobs", requestHandler(async (req) => {
    validateFetchTripJobsPayload(req.body);
    return tripService.fetchJobsForTrip({
        ...req.body,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
    });
}));

router.post("/allocateTrip", requestHandler(async (req) => {
    validateAllocateTripPayload(req.body);
    return tripService.allocateTrip({
        ...req.body,
        latitude: commonUtility.parseCoordinate(req.headers['latitude'] || req.body.latitude),
        longitude: commonUtility.parseCoordinate(req.headers['longitude'] || req.body.longitude),
        entrySource: req.body.entrySource || req.user?.loginSource || 'WEB',
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        branchId: req.headers["branch"] || req.user.branchId,
        createdBy: req.user.name,
        createdById: req.user.id,
        createdByRole: req.user.role,
    });
}));

router.post("/transhipment", requestHandler(async (req) => {
    validateTranshipmentPayload(req.body);
    return tripService.createTranshipmentTrip({
        tripId: req.body.tripId,
        fromCity: req.body.fromCity,
        toCity: req.body.toCity,
        km: req.body.km,
        vehicleId: req.body.vehicleId,
        driverId: req.body.driverId,
        reason: req.body.reason,
        transhipmentDateTime: req.body.transhipmentDateTime,
        remarks: req.body.remarks,
        remainingKm: req.body.remainingKm,
        shiftedGhus: req.body.shiftedGhus,
        routeSegment: req.body.routeSegment,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        branchId: req.headers["branch"] || req.user.branchId,
        createdBy: req.user.name,
        createdById: req.user.id,
        createdByRole: req.user.role,
    });
}));

router.put("/allocate-resource/:tripId", requestHandler(async (req) => {
    validateAllocateResourcesPayload(req.body);
    return tripService.allocateResources({
        ...req.body,
        tripId: req.params.tripId,
        nextStatusId: req.body?.nextStatusId,
        clientId: req.user.clientId,
        branchId: req.user.branchId,
        allocatedBy: req.user.name,
        allocatedById: req.user.id,
        allocatedByRole: req.user.role,
        allocatedAt: new Date(),
        companyId: req.headers["company"] || req.user.companyId,
    });
}));

router.put("/release-trip/:tripId", requestHandler(async (req) => {
    return tripService.releaseTrip({
        tripId: req.params.tripId,
        nextStatusId: req.body?.nextStatusId,
        clientId: req.user.clientId,
        updateBy: req.user.name,
        updateById: req.user.id,
        updateByRole: req.user.role,
        updateAt: new Date(),
        companyId: req.headers["company"] || req.user.companyId,
    });
}));

/**
 * @swagger
 * /trip/add-tripEvent:
 *   post:
 *     summary: Add an event or sub-event to a trip
 *     tags: [Operation Trip]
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
 *             $ref: '#/components/schemas/OperationTripAddEvent'
 *     responses:
 *       200:
 *         description: Trip event or sub-event added successfully
 *       400:
 *         description: Invalid event payload or missing event ID
 *       404:
 *         description: Trip or event not found
 */
router.post("/add-tripEvent", requestHandler(async (req) => {
    validateAddTripEventPayload(req.body);
    const { tripId, eventId, eventName, eventCode, sbEventId, subEventId, eventDate, remark } = req.body;

    const createdBy = (req.body.createdBy && String(req.body.createdBy).trim())
        || (req.user?.name && String(req.user.name).trim())
        || req.user?.userName
        || req.user?.username
        || req.user?.email
        || "System";
    const createdById = req.body.createdById || req.user?.id || req.user?.userId || "System";
    const createdByRole = req.body.createdByRole || req.user?.role || req.user?.roleName || "System";

    return tripService.addTripEvent({
        tripId,
        eventId,
        eventName,
        eventCode,
        sbEventId,
        subEventId,
        eventDate,
        remark,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        createdBy,
        createdById,
        createdByRole,
    });
}));

router.put("/edit-trip/:id", requestHandler(async (req) => {
    validateUpdateTripPayload(req.body);
    return tripService.updateTrip(req.params.id, {
        ...req.body,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        branchId: req.body.branchId || req.headers["branch"] || req.user.branchId,
        updatedBy: req.user.name,
        updatedById: req.user.id,
        updatedByRole: req.user.role,
    });
}));

router.put("/route-segment/:segmentId", uploadImage.any(), requestHandler(async (req) => {
    const { payload, filesMeta } = await normalizeRouteSegmentEventInput(req);
    validateRouteSegmentEventPayload(payload);
    const files = req.files && req.files.length > 0 ? req.files : (req.file ? [req.file] : []);

    const createdBy = (payload.createdBy && String(payload.createdBy).trim())
        || (req.user?.name && String(req.user.name).trim())
        || req.user?.userName
        || req.user?.username
        || req.user?.email
        || "System";
    const createdById = payload.createdById || req.user?.id || req.user?.userId || "System";
    const createdByRole = payload.createdByRole || req.user?.role || req.user?.roleName || "System";

    return tripService.recordRouteSegmentEvent({
        segmentId: req.params.segmentId,
        tripId: payload.tripId,
        eventType: payload.eventType,
        eventDate: payload.eventDate,
        eventId: payload.eventId,
        sbEventId: payload.sbEventId || payload.subEventId,
        subEventId: payload.subEventId || payload.sbEventId,
        cnNumbers: payload.cnNumbers,
        data: payload.data,
        bayId: payload.bayId,
        remarks: payload.remarks,
        files,
        filesMeta,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        createdBy,
        createdById,
        createdByRole,
    });
}));

router.post("/route-segment", uploadImage.any(), requestHandler(async (req) => {
    const { payload, filesMeta } = await normalizeRouteSegmentEventInput(req);
    validateRouteSegmentEventPayload(payload);
    const files = req.files && req.files.length > 0 ? req.files : (req.file ? [req.file] : []);

    const createdBy = (payload.createdBy && String(payload.createdBy).trim())
        || (req.user?.name && String(req.user.name).trim())
        || req.user?.userName
        || req.user?.username
        || req.user?.email
        || "System";
    const createdById = payload.createdById || req.user?.id || req.user?.userId || "System";
    const createdByRole = payload.createdByRole || req.user?.role || req.user?.roleName || "System";

    return tripService.recordRouteSegmentEvent({
        segmentId: payload.routeSegmentId,
        tripId: payload.tripId,
        eventType: payload.eventType,
        eventDate: payload.eventDate,
        eventId: payload.eventId,
        sbEventId: payload.sbEventId || payload.subEventId,
        subEventId: payload.subEventId || payload.sbEventId,
        cnNumbers: payload.cnNumbers,
        data: payload.data,
        bayId: payload.bayId,
        remarks: payload.remarks,
        files,
        filesMeta,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        createdBy,
        createdById,
        createdByRole,
    });
}));

router.put("/start-date/:id", requestHandler(async (req) => {
    validateStartDatePayload(req.body);
    return tripService.updateTripStartDate({
        tripId: req.params.id,
        startDate: req.body.startDate,
        remark: req.body.remark,
        nextStatusId: req.body.nextStatusId,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        updatedBy: req.user.name,
        updatedById: req.user.id,
        updatedByRole: req.user.role,
    });
}));

router.put("/end-date/:id", requestHandler(async (req) => {
    validateEndDatePayload(req.body);
    return tripService.updateTripEndDate({
        tripId: req.params.id,
        endDate: req.body.endDate,
        remark: req.body.remark,
        nextStatusId: req.body.nextStatusId,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        updatedBy: req.user.name,
        updatedById: req.user.id,
        updatedByRole: req.user.role,
    });
}));

router.put("/cancel-trip/:id", requestHandler(async (req) => {
    validateCancelTripPayload(req.body);
    return tripService.cancelTrip({
        tripId: req.params.id,
        clientId: req.user.clientId,
        companyId: req.headers["company"] || req.user.companyId,
        cancelledBy: req.user.name,
        cancelledById: req.user.id,
        cancelledByRole: req.user.role,
        reason: req.body?.reason,
        nextStatusId: req.body?.nextStatusId,
    });
}));

/**
 * @swagger
 * /trip/upload-document:
 *   post:
 *     summary: Upload documents for a trip
 *     tags: [Operation Trip]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - data
 *             properties:
 *               data:
 *                 type: string
 *                 description: JSON string containing tripId, documentType, and documents array
 *                 example: '{"tripId":"fc41d376-5bc8-4608-932f-34ae81725b5f","documentType":"Trip","documents":[{"id":"mwxgpyz98tumrgjkc66","documentType":"Challan","documentNumber":"24424","description":"e4242"}]}'
 *               filesMeta:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Metadata JSON string for each uploaded file matching uniqueId
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *                 description: Document files to upload
 *     responses:
 *       200:
 *         description: Trip documents uploaded successfully
 *       400:
 *         description: Invalid payload or files
 *       404:
 *         description: Trip not found
 */
router.post("/upload-document", uploadDocument.any(), requestHandler(async (req) => {
    let body = {};
    if (typeof req.body?.data === "string") {
        body = parseJsonField(req.body.data, "data") || {};
    } else if (req.body?.data && typeof req.body.data === "object" && !Array.isArray(req.body.data)) {
        body = req.body.data;
    } else {
        body = req.body || {};
    }

    validateUploadTripDocumentsPayload(body);
    const documentsMeta = await commonUtility.normalizeFilesMeta(req.body?.filesMeta);
    const files = req.files || [];

    const clientId = req.user?.role !== "Super Admin" ? req.user?.clientId : (body.clientId ?? req.user?.clientId);
    const createdBy = (req.user?.name && String(req.user.name).trim()) || body.createdBy || "System";
    const createdById = req.user?.id || body.createdById || "System";
    const createdByRole = req.user?.role || body.createdByRole || "System";
    const companyId = req.headers?.company || req.user?.companyId || body.companyId;

    return tripService.uploadTripDocuments({
        tripId: body.tripId,
        documentType: body.documentType,
        documents: body.documents,
        documentsMeta,
        files,
        clientId,
        createdBy,
        createdById,
        createdByRole,
        companyId,
    });
}));

module.exports = router;
