const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const gcService = require("./gc.service");
const {uploadImage} = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const logger = require('../../../../shared/logging/winstonLogger')('[GCController]');
const { printGc } = require('./gc.print');
const {
    parseGcBody,
    validateGcMutationPayload,
} = require("./gc.validator");


const {fetchById , fetchAllData} = require("../../../../shared/helpers/masterCreator")({table:'OM_CN_Header'});

/**
 * @swagger
 * components:
 *   schemas:
 *     GoodsConsignment:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: "a1b2c3d4-5678-9101-1121-314151617181"
 *         gcDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-02T10:00:00.000Z"
 *         vehicleTypeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vehicleType:
 *           type: string
 *           nullable: true
 *         gcType:
 *           type: string
 *           example: "GENERATED"
 *         transportMode:
 *           type: string
 *           example: "Road"
 *         customerName:
 *           type: string
 *           example: "ABC Manufacturing Pvt Ltd"
 *         customerCode:
 *           type: string
 *           example: "CUST-001"
 *         customerId:
 *           type: string
 *           format: uuid
 *           example: "037b87d9-05ea-412e-ab0c-beb19ffff8d6"
 *         customerMobile:
 *           type: string
 *           example: "+91-9876543210"
 *         customerEmail:
 *           type: string
 *           format: email
 *           example: "contact@abc.com"
 *         customerAddress:
 *           type: string
 *           example: "Plot 12, Industrial Estate, Gurgaon"
 *         customerPRNo:
 *           type: string
 *           example: "PR-2025-001"
 *         consignorId:
 *           type: string
 *           format: uuid
 *           example: "899022f3-d35e-4a7e-ac4a-89573764907b"
 *         consignorName:
 *           type: string
 *           example: "XYZ Distributors"
 *         consignorCode:
 *           type: string
 *           example: "CONS-001"
 *         consignorMobile:
 *           type: string
 *           example: "+91-9999999999"
 *         consignorEmail:
 *           type: string
 *           example: "xyz@distributors.com"
 *         consignorAddress:
 *           type: string
 *           example: "Warehouse 2, Mumbai"
 *         consigneeId:
 *           type: string
 *           format: uuid
 *           example: "834797a5-ff5e-4cbe-8fe6-5f4dcf925977"
 *         consigneeName:
 *           type: string
 *           example: "LMN Retailers"
 *         consigneeCode:
 *           type: string
 *           example: "CNE-001"
 *         consigneeMobile:
 *           type: string
 *           example: "+91-9888888888"
 *         consigneeEmail:
 *           type: string
 *           example: "lmn@retailers.com"
 *         consigneeAddress:
 *           type: string
 *           example: "Warehouse 5, Delhi"
 *         rdd:
 *           type: string
 *           format: date-time
 *           example: "2025-09-05T18:00:00.000Z"
 *         riskCoverId:
 *           type: string
 *           format: uuid
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         riskCoverAmount:
 *           type: number
 *           example: 250000
 *         dispatchDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-03T09:00:00.000Z"
 *         deliveryDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-06T15:00:00.000Z"
 *         remarks:
 *           type: string
 *           example: "Deliver before 5 PM"
 *         status:
 *           type: string
 *           description: Runtime status values are driven by CN status master data and tracking side effects. Common observed values include Draft, Submit, and Confirmed.
 *           example: "Draft"
 *         origin:
 *           type: string
 *           example: "Gurgaon"
 *         destination:
 *           type: string
 *           example: "Mumbai"
 *         shipmentDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ShipmentDetail'
 *         Charge:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ChargeDetail'
 *         instructions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InstructionDetail'
 *         invoice:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InvoiceDetail'
 *
 *     AttachmentDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         moduleName:
 *           type: string
 *           example: "Booking"
 *         documentType:
 *           type: string
 *           example: "Invoice"
 *         documentNumber:
 *           type: string
 *           example: "8765"
 *         description:
 *           type: string
 *           example: "Supporting invoice"
 *         attachmentUrl:
 *           type: string
 *           example: "Test/1001/Bookings/8765_document_0_20250918_121320"
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *           example: "APML"
 *         createdByRole:
 *           type: string
 *           example: "ADMIN"
 *         createdById:
 *           type: string
 *           format: uuid
 *         createdAt:
 *           type: string
 *           format: date-time
 *
 *     ShipmentDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         ghuid:
 *           type: string
 *           format: uuid
 *         ghuName:
 *           type: string
 *         ghuCode:
 *           type: string
 *         ghuDescription:
 *           type: string
 *         ghuSrNo:
 *           type: string
 *         quantity:
 *           type: integer
 *         weight:
 *           type: number
 *         volume:
 *           type: number
 *         goodsValue:
 *           type: number
 *         hsnCode:
 *           type: string
 *         isHazardous:
 *           type: boolean
 *         materialId:
 *           type: string
 *           format: uuid
 *         serialNo:
 *           type: array
 *           items:
 *             type: string
 *         labelSerialNo:
 *           type: array
 *           items:
 *             type: string
 *
 *     ChargeDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         chargeTypeId:
 *           type: string
 *           format: uuid
 *         chargeRate:
 *           type: number
 *         chargeable:
 *           type: boolean
 *         UOMId:
 *           type: string
 *           format: uuid
 *         chargeValue:
 *           type: number
 *         taxRate:
 *           type: integer
 *         taxValue:
 *           type: number
 *         totalAmount:
 *           type: number
 *
 *     InstructionDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         instructionName:
 *           type: string
 *         instructionType:
 *           type: string
 *         description:
 *           type: string
 *
 *     InvoiceDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         invoiceNumber:
 *           type: string
 *         invoiceDate:
 *           type: string
 *           format: date-time
 *         value:
 *           type: number
 *         eWaybill:
 *           type: string
 *         expiryDate:
 *           type: string
 *           format: date-time
 *
 *     GCCreate:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing CN data. Actual validation rules are enforced by CN validators and services.
 *           example: '{ "gcDate": "2025-09-02T10:00:00.000Z", "gcType": "GENERATED", "transportMode": "Road", "customerName": "ABC Manufacturing Pvt Ltd", "customerCode": "CUST-001", "customerId": "037b87d9-05ea-412e-ab0c-beb19ffff8d6", "customerMobile": "+91-9876543210", "customerEmail": "" }'
 *         filesMeta:
 *           type: array
 *           description: JSON string array for each uploaded file's metadata
 *           items:
 *             type: string
 *             example: '{"documentNumber":"8765","documentType":"Invoice","description":"Supporting invoice","uniqueId":"8765"}'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 *
 * tags:
 *   - name: GoodsConsignment
 *     description: Consignment Note (CN) APIs
 *
 * /gc/add-gc:
 *   post:
 *     summary: Create a new Consignment Note (CN)
 *     tags: [GoodsConsignment]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/GCCreate'
 *     responses:
 *       201:
 *         description: CN created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GoodsConsignment'
 *
 * /gc/search-gc:
 *   post:
 *     summary: Search Consignment Notes (CN)
 *     description: Supports paginated list retrieval. Non-Super Admin users are automatically scoped by client, company, and booking branch context.
 *     tags: [GoodsConsignment]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 20
 *               status:
 *                 type: string
 *                 example: "DISPATCHED"
 *     responses:
 *       200:
 *         description: List of Consignment Notes (CN)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "CN list retrieved successfully"
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/GoodsConsignment'
 *
 * /gc/details-gc/{id}:
 *   post:
 *     summary: Get Consignment Note (CN) details by ID
 *     description: This endpoint uses POST in the current API design. Attachment rows are enriched with signed URLs before the response is returned.
 *     tags: [GoodsConsignment]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: CN ID
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: CN details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GoodsConsignment'
 *       404:
 *         description: CN not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "error"
 *                 message:
 *                   type: string
 *                   example: "CN not found"
 *
 * /gc/update-gc/{id}:
 *   put:
 *     summary: Update a CN by ID
 *     tags: [GoodsConsignment]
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
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/GCCreate'
 *     responses:
 *       200:
 *         description: CN updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GoodsConsignment'
 *       404:
 *         description: CN not found
 *
 * /gc/confirm/{id}:
 *   put:
 *     summary: Confirm a CN by ID
 *     description: Confirms the CN, writes CN tracking, and creates a downstream CN inventory header with package rows for hub operations.
 *     tags: [GoodsConsignment]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Booking Request ID
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: CN confirmed successfully and CN inventory created
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: CN confirmed and CNInv entry created successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     updatedGC:
 *                       $ref: '#/components/schemas/GoodsConsignment'
 *                     cnInv:
 *                       type: object
 * /gc/status-count:
 *   get:
 *     summary: Get count of Consignment Notes (CN) grouped by status
 *     tags: [GoodsConsignment]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: query
 *         name: clientId
 *         schema:
 *           type: integer
 *         description: Filter by clientId (optional)
 *       - in: query
 *         name: companyId
 *         schema:
 *           type: string
 *         description: Filter by companyId (optional)
 *       - in: query
 *         name: branchId
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Filter by booking branch (optional)
 *     responses:
 *       200:
 *         description: CN count grouped by status
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: CN count by status fetched successfully
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       statusId:
 *                         type: string
 *                         format: uuid
 *                       statusName:
 *                         type: string
 *                         example: Draft
 *                       count:
 *                         type: integer
 *                         example: 15
 *
 * /gc/pod-status/{id}:
 *   put:
 *     summary: Update GC / CN POD Status and upload POD documents
 *     tags:
 *       - Consignment Note (CN)
 *       - GoodsConsignment
 *     security:
 *       - TokenAuth: []
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: GC / CN ID
 *       - in: header
 *         name: company
 *         schema:
 *           type: string
 *         description: Active Company ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               data:
 *                 type: string
 *                 description: Stringified JSON object containing podStatus, remarks
 *                 example: '{"podStatus":"OK","remarks":"Delivered safely"}'
 *               filesMeta:
 *                 type: string
 *                 description: Stringified JSON array of document metadata
 *                 example: '[{"documentType":"POD","documentNumber":"POD123","description":"POD Copy"}]'
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *                 description: Uploaded POD document files
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               podStatus:
 *                 type: string
 *                 example: "OK"
 *                 enum: ["OK", "NOT OK"]
 *               remarks:
 *                 type: string
 *                 example: "Delivered safely"
 *     responses:
 *       200:
 *         description: POD status updated successfully
 *
 * /cn/save-pod:
 *   post:
 *     summary: Save CN POD Status (OK / NOT OK) and upload POD documents
 *     tags:
 *       - Consignment Note (CN)
 *       - GoodsConsignment
 *     security:
 *       - TokenAuth: []
 *       - bearerAuth: []
 *     parameters:
 *       - in: header
 *         name: company
 *         schema:
 *           type: string
 *         description: Active Company ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               data:
 *                 type: string
 *                 description: Stringified JSON object containing cnId, cnNumber, podStatus, remarks
 *                 example: '{"cnId":"e7e01412-926e-47c3-8b3a-c2af01383c22","cnNumber":"CN8","podStatus":"OK","remarks":"okkkkkk"}'
 *               filesMeta:
 *                 type: string
 *                 description: Stringified JSON array of document metadata
 *                 example: '[{"uniqueId":"277b2cfd-9e75-4472-a623-1a029b81ea13","cnId":"e7e01412-926e-47c3-8b3a-c2af01383c22","cnNumber":"CN8","documentType":"POD","documentNumber":"Parking Receipt with Magenta Bank Stamp","description":"d1"}]'
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *                 description: Uploaded POD document files
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cnId:
 *                 type: string
 *                 format: uuid
 *                 example: "e7e01412-926e-47c3-8b3a-c2af01383c22"
 *               cnNumber:
 *                 type: string
 *                 example: "CN8"
 *               podStatus:
 *                 type: string
 *                 example: "OK"
 *                 enum: ["OK", "NOT OK"]
 *               remarks:
 *                 type: string
 *                 example: "okkkkkk"
 *               filesMeta:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     uniqueId:
 *                       type: string
 *                     cnId:
 *                       type: string
 *                     cnNumber:
 *                       type: string
 *                     documentType:
 *                       type: string
 *                       example: "POD"
 *                     documentNumber:
 *                       type: string
 *                     description:
 *                       type: string
 *     responses:
 *       200:
 *         description: CN POD status and documents saved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "CN POD status updated successfully"
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                       format: uuid
 *                     gcNumber:
 *                       type: string
 *                       example: "CN8"
 *                     podStatus:
 *                       type: string
 *                       example: "OK"
 *                     podCount:
 *                       type: integer
 *                       example: 2
 *                     remarks:
 *                       type: string
 *                       example: "okkkkkk"
 *                     uploadedDocuments:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/AttachmentDetail'
 *                     attachments:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/AttachmentDetail'
 *       400:
 *         description: Bad request / validation error
 *       404:
 *         description: CN record not found
 */

router.all("*", authService.validate);

router.post('/details-gc/:id', requestHandler(async (req, res) => {
    const { id } = req.params;
      if (req.user.role !== "Super Admin") {
      req.body.clientId = req.user.clientId;
      req.body.companyId = req.headers["company"];
      req.body.bookingBranchId = req.headers["branch"];
    }

    // ── Print mode: return rendered HTML instead of JSON ──────────────────
    if (req.body.print === true) return printGc(req);

    const GC = await fetchById(req, id);

    if (!GC) {
        throw AppError.notFound('CN not found');
    }

    try {
        if (GC.data.data.attachments && Array.isArray(GC.data.data.attachments)) {
            GC.data.data.attachments = await mapAttachmentsWithSignedUrl(GC.data.data.attachments);
        }

        return GC;
    } catch (error) {
        logger.error(`Error processing attachments: ${error.message}`);
        throw AppError.internal('Error processing CN attachments', { cause: error });
    }
}));

router.post("/add-gc", uploadImage.array("files"), requestHandler(async (req) => {
    const body = parseGcBody(req.body.data);
    validateGcMutationPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId   = req.headers['company'];
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return gcService.addGC(body, documents ,files);
}));

const buildGcSummaryWhere = (req) => {
    const where = {};
    if (req.user.role !== "Super Admin") {
        where.clientId = req.user.clientId;
    } else if (req.body?.clientId !== undefined && req.body?.clientId !== null) {
        where.clientId = Array.isArray(req.body.clientId) ? { in: req.body.clientId } : req.body.clientId;
    }

    const companyId = req.user.role !== "Super Admin" ? req.headers?.company : req.body?.companyId;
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

    const branchId = req.user.role !== "Super Admin" ? req.headers?.branch : req.body?.bookingBranchId;
    if (branchId) {
        if (!where.AND) where.AND = [];
        where.AND.push({
            OR: [
                { bookingBranchId: branchId },
                { servingBranchId: branchId },
                { deliveryBranchId: branchId },
            ],
        });
    }

    const customerId = req.body?.customerId || req.body?.filters?.customerId || req.user?.customerId;
    if (customerId !== undefined && customerId !== null && customerId !== '') {
        if (typeof customerId === 'object' && !Array.isArray(customerId)) {
            where.customerId = customerId;
        } else {
            where.customerId = Array.isArray(customerId) ? { in: customerId } : customerId;
        }
    }

    return where;
};

const withGcSearchSummary = async (result, where, req) => {
    if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
        return result;
    }

    if (req?.body?.includeStatusSummary === false) {
        return result;
    }

    const [summary, statusSummary] = where
        ? await Promise.all([
            gcService.buildGcSearchSummary(where),
            gcService.buildGcStatusSummary(where),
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

router.post("/search-gc", requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        const branchId = req.headers['branch'];
        if (branchId) {
            const existingRawAnd = req.body._rawWhere?.AND || [];
            req.body._rawWhere = {
                ...(req.body._rawWhere || {}),
                AND: [
                    ...(Array.isArray(existingRawAnd) ? existingRawAnd : [existingRawAnd]),
                    {
                        OR: [
                            { bookingBranchId: branchId },
                            { servingBranchId: branchId },
                            { deliveryBranchId: branchId },
                        ],
                    },
                ],
            };
        }
    }

    const customerId = req.body?.customerId || req.body?.filters?.customerId || (req.user?.customerId ? req.user.customerId : undefined);
    if (customerId) {
        if (!req.body.filters) req.body.filters = {};
        if (!req.body.filters.customerId) {
            req.body.filters.customerId = customerId;
        }
        req.body.customerId = customerId;
    }

    const result = await fetchAllData(req);
    const summaryWhere = req._masterCreatorWhere || buildGcSummaryWhere(req);
    return withGcSearchSummary(result, summaryWhere, req);
}));

router.put("/update-gc/:id", uploadImage.array("files"), requestHandler(async (req) => {
    const {id} = req.params;
    const body = parseGcBody(req.body.data);
    validateGcMutationPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    return gcService.updateGC(body, id ,  documents , files);
}));

router.put('/confirm/:id', requestHandler(async (req) => {
    const {id} = req.params;
    req.body.confirmById = req.user.id;
    req.body.confirmBy = req.user.name;
    req.body.confirmAt = new Date();
    return gcService.confirmGC(req.body,id);
}))

router.get("/status-count", requestHandler(async (req) => {

    if (req.user.role !== "Super Admin") {
        req.query.clientId = req.user.clientId;
        req.query.companyId = req.headers['company'];
    }

    return gcService.getGCCountByStatus(req.query);
}));

const handleSavePod = async (req) => {
    let bodyData = {};
    if (req.body.data) {
        if (typeof req.body.data === 'string') {
            try { bodyData = JSON.parse(req.body.data); } catch (e) { bodyData = {}; }
        } else if (typeof req.body.data === 'object' && req.body.data !== null) {
            bodyData = req.body.data;
        }
    }

    let filesMeta = req.body.filesMeta || bodyData.filesMeta;
    if (typeof filesMeta === 'string') {
        try { filesMeta = JSON.parse(filesMeta); } catch (e) { }
    }

    const payload = {
        ...req.body,
        ...(typeof bodyData === 'object' && bodyData !== null ? bodyData : {}),
        ...(filesMeta ? { filesMeta } : {}),
    };

    const cnId = req.params?.cnId || req.params?.id || payload.cnId || payload.gcId || payload.id || payload.cnNumber || payload.gcNumber || (Array.isArray(filesMeta) ? filesMeta[0]?.cnId || filesMeta[0]?.cnNumber : undefined);

    const files = req.files || [];
    return gcService.updateCNPodStatus(cnId, payload, files, req.user, req.headers);
};

router.post("/save-pod", uploadImage.any(), requestHandler(handleSavePod));
router.put("/pod-status/:id", uploadImage.any(), requestHandler(handleSavePod));
router.post("/pod-status/:id", uploadImage.any(), requestHandler(handleSavePod));
router.put("/pod-status", uploadImage.any(), requestHandler(handleSavePod));
router.post("/pod-status", uploadImage.any(), requestHandler(handleSavePod));

/**
 * @swagger
 * /gc/check-pre-printed:
 *   post:
 *     summary: Check whether pre-printed stationary is configured for customer and date
 *     tags:
 *       - GoodsConsignment
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - customerId
 *               - date
 *             properties:
 *               customerId:
 *                 type: string
 *                 format: uuid
 *                 description: Customer ID
 *               date:
 *                 type: string
 *                 format: date-time
 *                 description: Date
 *               branchId:
 *                 type: string
 *                 format: uuid
 *                 description: Branch ID
 *     responses:
 *       200:
 *         description: Pre-printed status check result for CN and GHU
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: object
 *                   properties:
 *                     cn:
 *                       type: boolean
 *                       example: true
 *                     ghu:
 *                       type: boolean
 *                       example: false
 */
router.post("/check-pre-printed", requestHandler(async (req) => {
    const customerId = req.body?.customerId || req.query?.customerId;
    const date = req.body?.date || req.query?.date;

    if (!customerId || !String(customerId).trim()) {
        throw AppError.badRequest("customerId is required");
    }
    if (!date) {
        throw AppError.badRequest("date is required");
    }

    const branchId = req.body?.branchId || req.body?.servingBranchId || req.query?.branchId || req.query?.servingBranchId;
    const servingBranchId = req.body?.servingBranchId || req.body?.branchId || req.query?.servingBranchId || req.query?.branchId;
    const clientId = req.user?.role !== "Super Admin" ? req.user?.clientId : (req.body?.clientId || req.query?.clientId);
    const companyId = req.headers['company'] || req.body?.companyId || req.query?.companyId;

    const result = await gcService.checkCustomerPrePrinted({
        customerId: String(customerId).trim(),
        date,
        branchId,
        servingBranchId,
        clientId,
        companyId,
    });

    return result;
}));

module.exports = router;

