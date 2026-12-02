const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const { printGatePass } = require('./printGatePass');
const gatePassService = require("./gatePass.service");

const {
    fetchAllData,
    fetchById
} = require("../../../shared/helpers/masterCreator")({
    table: "MST_Gate_Pass"
});

/**
 * @swagger
 * components:
 *   schemas:
 *     GatePassBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         gpNumber:
 *           type: string
 *         gpDate:
 *           type: string
 *           format: date-time
 *         locationId:
 *           type: string
 *         storeId:
 *           type: string
 *         vendorId:
 *           type: string
 *         vendorName:
 *           type: string
 *         vendorAddress:
 *           type: string
 *         purposeId:
 *           type: string
 *         statusId:
 *           type: string
 *         remarks:
 *           type: string
 *         totalValue:
 *           type: number
 *         isReturnable:
 *           type: boolean
 *         dispatchDate:
 *           type: string
 *           format: date-time
 *         dispatchBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "8b8c40d4-f824-41b0-a38b-a653f6dd2e67"
 *         gpNumber: "GP000001"
 *         gpDate: "2026-08-01T10:30:00.000Z"
 *         locationId: "branch-id"
 *         storeId: "store-id"
 *         vendorId: "vendor-id"
 *         vendorName: "ABC Traders"
 *         vendorAddress: "Delhi"
 *         purposeId: "purpose-id"
 *         statusId: "status-id"
 *         remarks: "Material sent for repair"
 *         totalValue: 25000
 *         isReturnable: true
 *         dispatchDate: "2026-08-01T11:00:00.000Z"
 *         dispatchBy: "Admin"
 *         createdAt: "2026-08-01T10:00:00.000Z"
 */

/**
 * @swagger
 * tags:
 *   name: GatePass
 *   description: Gate Pass Management
 */

/**
 * @swagger
 * paths:
 *   /gatePass/search-gatePass:
 *     post:
 *       summary: Search Gate Passes
 *       tags: [GatePass]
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
 *                   example: 20
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   example:
 *                     gpNumber: "GP000001"
 *                     vendorName: "ABC"
 *                 filters:
 *                   type: object
 *                   example:
 *                     isReturnable: true
 *                     statusId: "status-id"
 *                     gpDate:
 *                       - "2026-08-01"
 *                       - "2026-08-31"
 *       responses:
 *         200:
 *           description: Gate Pass List
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/GatePassBase'
 */

/**
 * @swagger
 * paths:
 *   /gatePass/details-gatePass/{id}:
 *     post:
 *       summary: Get Gate Pass Details
 *       tags: [GatePass]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: Gate Pass ID
 *       responses:
 *         200:
 *           description: Gate Pass Details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/GatePassBase' 
 */

/**
 * @swagger
 * paths:
 *   /gatePass/add-gatePass:
 *     post:
 *       summary: Add Gate Pass
 *       tags: [GatePass]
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
 *                 - gpNumber
 *                 - gpDate
 *                 - vendorId
 *                 - isReturnable
 *                 - purposeId
 *               properties:
 *                 gpNumber:
 *                   type: string
 *                   example: "GP000001"
 *                 gpDate:
 *                   type: string
 *                   format: date
 *                   example: "2026-08-24"
 *                 vendorId:
 *                   type: string
 *                   format: uuid
 *                 purposeId:
 *                   type: string
 *                   format: uuid
 *                 statusId:
 *                   type: string
 *                   format: uuid
 *                 isReturnable:
 *                   type: boolean
 *                   example: true
 *                 remark:
 *                   type: string
 *                   example: "Sent for retreading"
 *       responses:
 *         200:
 *           description: Gate Pass Created
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/GatePassBase'
 */

/**
 * @swagger
 * paths:
 *   /gatePass/update-gatePass/{id}:
 *     put:
 *       summary: Update Gate Pass
 *       tags: [GatePass]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: Gate Pass ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 gpNumber:
 *                   type: string
 *                   example: "GP000001"
 *                 gpDate:
 *                   type: string
 *                   format: date
 *                   example: "2026-08-24"
 *                 vendorId:
 *                   type: string
 *                   format: uuid
 *                 purposeId:
 *                   type: string
 *                   format: uuid
 *                 statusId:
 *                   type: string
 *                   format: uuid
 *                 isReturnable:
 *                   type: boolean
 *                   example: true
 *                 remark:
 *                   type: string
 *                   example: "Sent for retreading"
 *       responses:
 *         200:
 *           description: Gate Pass Updated
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/GatePassBase'
 */

router.all("*", authService.validate);

router.post("/search-gatePass", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-gatePass/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    if (req.body.print === true) return requestHandler(printGatePass)(req, res, next);

    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-gatePass", (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    req.body.createdById = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy = req.user.name;  

    return requestHandler((request) => gatePassService.addGatePass(request.body))(req, res, next);
});

router.put("/update-gatePass/:id", (req, res, next) => {
    req.body.updateBy = req.user.name;
    req.body.updateAt = new Date();

    return requestHandler((request) => gatePassService.updateGatePass(request.params.id, request.body))(req, res, next);
});

module.exports = router;