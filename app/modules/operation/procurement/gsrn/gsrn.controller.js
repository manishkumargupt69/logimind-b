const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const gsrnService = require("./gsrn.service");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const {
    validateGsrnPayload,
    validateIssueItemPayload,
} = require("./gsrn.validator");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     GSRN:
 *       type: object
 *       required:
 *         - vendorId
 *         - itemNatureId
 *         - branchId
 *         - storeId
 *       properties:
 *         vendorId:
 *           type: string
 *           example: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         itemNatureId:
 *           type: string
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         branchId:
 *           type: string
 *           example: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         storeId:
 *           type: string
 *           example: "f619b5e5-d672-42bc-8037-b0a77bb583b6"
 *         gsrnDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         gsrnBasisId:
 *           type: string
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         deliveryChallan:
 *           type: string
 *           example: "CH0098"
 *         deliveryChallanDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         invoice:
 *           type: string
 *           example: "INV0098"
 *         invoiceDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         description:
 *           type: string
 *           example: "John Doe"
 *         gsrnDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/GSRNDetails'
 *
 *     GSRNDetails:
 *       type: object
 *       required:
 *         - srNo
 *         - itemId
 *         - itemCode
 *         - itemDescription
 *         - poQuantity
 *         - receivedQty
 *         - balanceQty
 *         - poUom
 *         - gsrnQty
 *         - gsrnUom
 *         - gsrnRate
 *         - amount
 *         - itemStatusId
 *         - remarks
 *       properties:
 *         srNo:
 *           type: string
 *           example: "1"
 *         itemId:
 *           type: string
 *           example: "03cdfe57-e016-499f-83ea-d82040341077"
 *         itemCode:
 *           type: string
 *           example: "AC001"
 *         itemDescription:
 *           type: string
 *           example: "TrackMate"
 *         poQuantity:
 *           type: number
 *           example: 100
 *         receivedQty:
 *           type: number
 *           example: 50
 *         balanceQty:
 *           type: number
 *           example: 40
 *         poUom:
 *           type: string
 *           example: "AC"
 *         gsrnQty:
 *           type: number
 *           example: 1
 *         gsrnUom:
 *           type: string
 *           example: "AC"
 *         gsrnRate:
 *           type: number
 *           example: 1
 *         amount:
 *           type: number
 *           example: 1
 *         itemStatusId:
 *           type: string
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         remarks:
 *           type: string
 *           example: "TrackMate"
 *         make:
 *           type: string
 *           example: "Hitachi"
 *
 *     GSRNCreate:
 *       allOf:
 *         - $ref: '#/components/schemas/GSRN'
 *       example:
 *         vendorId: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         itemNatureId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         branchId: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         storeId: "f619b5e5-d672-42bc-8037-b0a77bb583b6"
 *         gsrnDate: "2025-09-01T15:30:00.000Z"
 *         gsrnBasisId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         deliveryChallan: "CH0098"
 *         deliveryChallanDate: "2025-09-01T15:30:00.000Z"
 *         invoice: "INV0098"
 *         invoiceDate: "2025-09-01T15:30:00.000Z"
 *         description: "John Doe"
 *         gsrnDetails:
 *           - srNo: "1"
 *             itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemCode: "AC001"
 *             itemDescription: "TrackMate"
 *             poQuantity: 100
 *             receivedQty: 50
 *             balanceQty: 40
 *             poUom: "AC"
 *             gsrnQty: 1
 *             gsrnUom: "AC"
 *             gsrnRate: 1
 *             amount: 1
 *             itemStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *             remarks: "TrackMate"
 *             make: "Hitachi"
 *
 *     GSRNUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/GSRN'
 *       example:
 *         vendorId: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         itemNatureId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         branchId: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         storeId: "f619b5e5-d672-42bc-8037-b0a77bb583b6"
 *         gsrnDate: "2025-09-01T15:30:00.000Z"
 *         gsrnBasisId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         deliveryChallan: "CH0098"
 *         deliveryChallanDate: "2025-09-01T15:30:00.000Z"
 *         invoice: "INV0098"
 *         invoiceDate: "2025-09-01T15:30:00.000Z"
 *         description: "John Doe"
 *         gsrnDetails:
 *           - srNo: "1"
 *             itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemCode: "AC001"
 *             itemDescription: "TrackMate"
 *             poQuantity: 100
 *             receivedQty: 50
 *             balanceQty: 40
 *             poUom: "AC"
 *             gsrnQty: 1
 *             gsrnUom: "AC"
 *             gsrnRate: 1
 *             amount: 1
 *             itemStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *             remarks: "TrackMate"
 *             make: "Hitachi"
 */

/**
 * @swagger
 * tags:
 *   name: GSRN
 *   description: GSRN management APIs
 */

/**
 * @swagger
 * paths:
 *   /gsrn/search-gsrn:
 *     post:
 *       summary: Get all GSRN
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2025-09-01T15:30:00.000Z","2025-09-01T15:30:00.000Z"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of all GSRN
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/GSRN'
 *
 *   /gsrn/details-gsrn/{id}:
 *     post:
 *       summary: Get GSRN by ID
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: GSRN ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: GSRN details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/GSRN'
 *
 *   /gsrn/add-gsrn:
 *     post:
 *       summary: Add a new GSRN (draft or final submit)
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/GSRNCreate'
 *                 - type: object
 *                   properties:
 *                     submit:
 *                       type: boolean
 *                       description: Set to true to final submit, false or absent for draft
 *                       example: false
 *       responses:
 *         201:
 *           description: GSRN created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/GSRN'
 *
 *   /gsrn/update-gsrn/{id}:
 *     put:
 *       summary: Update an existing GSRN by ID
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: GSRN ID to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GSRNUpdate'
 *       responses:
 *         200:
 *           description: GSRN updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/GSRN'
 *
 *   /gsrn/reverse-gsrn/{id}:
 *     post:
 *       summary: Reverse a submitted GSRN
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: GSRN ID to reverse
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: GSRN reversed successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/GSRN'
 *
 *   /gsrn/cancel-gsrn/{id}:
 *     post:
 *       summary: Cancel a draft GSRN
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: GSRN ID to cancel
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: GSRN canceled successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/GSRN'
 *
 *   /gsrn/issue-item:
 *     post:
 *       summary: Issue items from inventory
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - itemId
 *                 - qtyToIssue
 *                 - locationId
 *               properties:
 *                 itemId:
 *                   type: string
 *                   example: "03cdfe57-e016-499f-83ea-d82040341077"
 *                 qtyToIssue:
 *                   type: number
 *                   example: 10
 *                 locationId:
 *                   type: string
 *                   example: "f619b5e5-d672-42bc-8037-b0a77bb583b6"
 *       responses:
 *         200:
 *           description: Item issued successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: object
 *
 *   /gsrn/delete-gsrn/{id}:
 *     delete:
 *       summary: Delete a GSRN by ID
 *       tags: [GSRN]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: GSRN ID to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: GSRN deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/GSRN'
 */

const {fetchAllData,fetchById,deleteData} = require("../../../../shared/helpers/masterCreator")({table: 'PRC_GSRN_Header'})

router.all("*" , authService.validate);

const withGsrnSearchSummary = (result, where, req) => {
    return statusSummaryHelper.attachSearchStatusSummary(
        result,
        where,
        req,
        () => gsrnService.buildGsrnStatusSummary(where)
    );
};

router.post('/search-gsrn', requestHandler(async (req) => {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    req.body.branchId = req.headers['branch'];

    const directItemName = req.body.itemName || req.body.item || req.body.filters?.itemName || req.body.filters?.item;
    if (directItemName) {
        delete req.body.itemName;
        delete req.body.item;
        if (req.body.filters) {
            delete req.body.filters.itemName;
            delete req.body.filters.item;
        }
        if (!req.body.filters) req.body.filters = {};
        if (!req.body.filters.gsrnDetails) {
            const cond = typeof directItemName === 'object'
                ? directItemName
                : { contains: String(directItemName), mode: 'insensitive' };
            req.body.filters.gsrnDetails = {
                some: {
                    item: {
                        is: {
                            OR: [
                                { itemName: cond },
                                { nameCode: cond },
                                { itemId: cond }
                            ]
                        }
                    }
                }
            };
        }
    }

    const result = await fetchAllData(req);
    return withGsrnSearchSummary(result, req._masterCreatorWhere, req);
}));

router.post("/add-gsrn", requestHandler(async (req) => {
    const { body } = req;
    validateGsrnPayload(body);
    body.companyId = req.headers['company'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return gsrnService.addAndSubmitGsrn(body, req.user);
}));

router.put("/update-gsrn/:id", requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    validateGsrnPayload(body);
    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    return gsrnService.updateGsrn(body, req.user ,id);
}));

router.post('/reverse-gsrn/:id', requestHandler(async (req) => {
    const gsrnId = req.params.id;
    return gsrnService.reverseGsrn(gsrnId);
}));

router.post('/cancel-gsrn/:id', requestHandler(async (req) => {
    const gsrnId = req.params.id;
    return gsrnService.cancelGsrn(gsrnId);
}));

router.post('/issue-item', requestHandler(async (req) => {
    validateIssueItemPayload(req.body);
    const { itemId, qtyToIssue, locationId } = req.body;
    return gsrnService.issueItem(itemId, qtyToIssue, locationId);
}));

router.post('/details-gsrn/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-gsrn/:id?', requestHandler(deleteData));

module.exports = router;
