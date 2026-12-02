const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const prService = require("./pr.service");
const {
    validatePrPayload,
    validateApprovedPrPayload,
} = require("./pr.validator");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     PurchaseRequisitionMaster:
 *       type: object
 *       required:
 *         - prDate
 *         - departmentId
 *         - needDate
 *         - priorityId
 *         - requiredBranchId
 *         - itemId
 *         - itemCode
 *         - qty
 *         - uom
 *         - specifications
 *         - preferredVendorId
 *         - estimatedCost
 *         - justification
 *         - remarks
 *       properties:
 *         departmentId:
 *           type: string
 *         prDate:
 *           type: string
 *         needDate:
 *           type: string
 *         priorityId:
 *           type: string
 *         remarks:
 *           type: string
 *         requiredBranchId:
 *           type: string
 *         itemId:
 *           type: string
 *         itemCode:
 *           type: string
 *         qty:
 *           type: integer
 *         uom:
 *           type: string
 *         specifications:
 *           type: string
 *         preferredVendorId:
 *           type: string
 *         estimatedCost:
 *           type: number
 *         justification:
 *           type: string
 *
 *     prDetails:
 *       type: object
 *       required:
 *         - itemGroupId
 *         - itemId
 *         - itemCode
 *         - qty
 *         - uom
 *         - specifications
 *         - preferredVendorId
 *         - estimatedCost
 *         - justification
 *         - remarks
 *       properties:
 *         itemGroupId:
 *           type: string
 *         itemListId:
 *           type: string
 *         itemCode:
 *           type: string
 *         qty:
 *           type: integer
 *         uom:
 *           type: string
 *         specifications:
 *           type: string
 *         preferredVendorId:
 *           type: string
 *         estimatedCost:
 *           type: number
 *         justification:
 *           type: string
 *         remarks:
 *           type: string
 *
 *     PurchaseRequisitionMasterCreate:
 *       type: object
 *       required:
 *         - prDate
 *         - departmentId
 *         - needDate
 *         - priorityId
 *         - requiredBranchId
 *         - itemGroupId
 *         - itemId
 *         - itemCode
 *         - qty
 *         - uom
 *         - specifications
 *         - preferredVendorId
 *         - estimatedCost
 *         - justification
 *         - remarks
 *       properties:
 *         prDate:
 *           type: string
 *         departmentId:
 *           type: string
 *         needDate:
 *           type: string
 *         priorityId:
 *           type: string
 *         remarks:
 *           type: string
 *         requiredBranchId:
 *           type: string
 *         prDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/prDetails'
 *       example:
 *         prDate: "2025-09-01T15:30:00.000Z"
 *         departmentId: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         needDate: "2025-09-01T15:30:00.000Z"
 *         priorityId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         remarks: "John Doe"
 *         requiredBranchId: "962bf5dd-2b43-413e-9dc6-641e29ea1ac2"
 *         prDetails:
 *           - itemId: "414b97e7-8d0e-432d-bf97-c2c4ab3b3d78"
 *             itemGroupId: "414b97e7-8d0e-432d-bf97-c2c4ab3b3d78"
 *             itemCode: "ITEM0023"
 *             qty: 10
 *             uom: "AC"
 *             specifications: "John Doe"
 *             preferredVendorId: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *             estimatedCost: 100
 *             justification: "John Doe"
 *             remarks: "John Doe"
 *
 *     PurchaseRequisitionMasterUpdate:
 *       type: object
 *       required:
 *         - prDate
 *         - departmentId
 *         - needDate
 *         - priorityId
 *         - requiredBranchId
 *         - itemGroupId
 *         - itemId
 *         - itemCode
 *         - qty
 *         - uom
 *         - specifications
 *         - preferredVendorId
 *         - estimatedCost
 *         - justification
 *         - remarks
 *       properties:
 *         prDate:
 *           type: string
 *         departmentId:
 *           type: string
 *         needDate:
 *           type: string
 *         priorityId:
 *           type: string
 *         remarks:
 *           type: string
 *         requiredBranchId:
 *           type: string
 *         prDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/prDetails'
 *       example:
 *         prDate: "2025-09-01T15:30:00.000Z"
 *         departmentId: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         needDate: "2025-09-01T15:30:00.000Z"
 *         priorityId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         remarks: "John Doe"
 *         requiredBranchId: "962bf5dd-2b43-413e-9dc6-641e29ea1ac2"
 *         prDetails:
 *           - itemId: "414b97e7-8d0e-432d-bf97-c2c4ab3b3d78"
 *             itemGroupId: "414b97e7-8d0e-432d-bf97-c2c4ab3b3d78"
 *             itemCode: "ITEM0023"
 *             qty: 10
 *             uom: "AC"
 *             specifications: "John Doe"
 *             preferredVendorId: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *             estimatedCost: 100
 *             justification: "John Doe"
 *             remarks: "John Doe"
 */

/**
 * @swagger
 * tags:
 *   name: Purchase Requisition
 *   description: Purchase Requisition Master management APIs
 */

/**
 * @swagger
 * paths:
 *   /pr/search-pr:
 *     post:
 *       summary: Get all purchase requisition
 *       tags: [Purchase Requisition]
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
 *                     createdAt: ["2025-09-01T15:30:00.000Z", "2025-09-01T15:30:00.000Z"]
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
 *           description: List of all purchase requisition
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/PurchaseRequisitionMaster'
 *
 *   /pr/details-pr/{id}:
 *     post:
 *       summary: Get purchase requisition by code
 *       tags: [Purchase Requisition]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: purchase requisition id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: purchase requisition details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/PurchaseRequisitionMaster'
 *
 *   /pr/add-pr:
 *     post:
 *       summary: Add a new purchase requisition
 *       tags: [Purchase Requisition]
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
 *               $ref: '#/components/schemas/PurchaseRequisitionMasterCreate'
 *       responses:
 *         201:
 *           description: purchase requisition created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/PurchaseRequisitionMaster'
 *
 *   /pr/update-pr/{id}:
 *     put:
 *       summary: Update an existing purchase requisition by code
 *       tags: [Purchase Requisition]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: purchase requisition id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PurchaseRequisitionMasterUpdate'
 *       responses:
 *         200:
 *           description: purchase requisition updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/PurchaseRequisitionMaster'
 *
 *   /pr/delete-pr/{id}:
 *     delete:
 *       summary: Delete a purchase requisition by code
 *       tags: [Purchase Requisition]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: purchase requisition id to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: purchase requisition deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PurchaseRequisitionMaster'
 */

/**
 * @swagger
 * /pr/approved-pr:
 *   post:
 *     summary: Get all approved purchase requisitions
 *     tags: [Purchase Requisition]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *        required: true
 *        content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 itemGroupIds:
 *                  type: array
 *                 items:
 *                   type: string
 *                   example: ["414b97e7-8d0e-432d-bf97-c2c4ab3b3d78","b44f9b7a-d106-48c7-a909-a760f4cc83ba"]
 *     responses:
 *       200:
 *         description: List of approved purchase requisitions
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/PurchaseRequisitionMaster'
 */

/**
 * @swagger
 * /pr/uniqueItemGroup:
 *   get:
 *     summary: Get all approved purchase requisitions with unique item group
 *     tags: [Purchase Requisition]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     responses:
 *       200:
 *         description: List of approved PRs with unique item group
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       itemGroupId:
 *                         type: string
 *                       prNumbers:
 *                         type: array
 *                         items:
 *                           type: string
 *                       prIds:
 *                         type: array
 *                         items:
 *                           type: string
 */

const {fetchAllData,deleteData , fetchById} = require("../../../../shared/helpers/masterCreator")({table: 'PRC_PR_Header'})

router.all("*" , authService.validate);

router.post("/add-pr" , requestHandler(async (req) => {
    const {body} = req;
    validatePrPayload(body);
    req.body.companyId = req.headers['company'];
    req.body.branchId = req.headers['branch'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return prService.addPR(body)
}));

router.post('/search-pr' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.put('/update-pr/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    validatePrPayload(body);
    body.clientId = req.user.clientId;
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    return prService.updatePR(body,id)
}));

router.post('/details-pr/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-pr/:id?', requestHandler(deleteData));

router.post('/approved-pr', requestHandler(async (req) => {
    validateApprovedPrPayload(req.body || {});
    const filters = {
         clientId: req.user.clientId,
        companyId: req.headers['company']
    };
    req.body.items ? (filters.itemGroupId = {in:req.body.items})  :[];
    return prService.fetchApprovedPRs(filters);
}));

router.get('/uniqueItemGroup', requestHandler(async (req) => {
    const filters = {
        clientId: req.user.clientId,
        companyId: req.headers['company']
    };
    return prService.UniqueItemGroup(filters);
}));

router.post('/procurement-flow-count', requestHandler(async (req) => {
    const filters = { ...(req.body || {}) };

    if (req.user.role !== 'Super Admin') {
        filters.clientId = req.user.clientId;
        filters.companyId = req.headers['company'];
    } else {
        if (!filters.companyId && req.headers['company']) {
            filters.companyId = req.headers['company'];
        }
    }

    if (!filters.branchId && req.headers['branch']) {
        filters.branchId = req.headers['branch'];
    }

    const data = await prService.getProcurementFlowCount(filters);
    return {
        message: "Procurement flow count retrieved successfully",
        data,
    };
}));

module.exports = router;
