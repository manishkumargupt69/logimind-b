const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const bayMasterService = require("./bayMaster.service");

const { fetchAllData, fetchById, softDeleteData } = require("../../../../shared/helpers/masterCreator")({ table: 'MST_HUB_BayMaster_Header' });

const defaultInclude = {
    branch: true,
    type: true,
    restriction: true,
    tempRange: true,
    BayMasterDetail: true,
};

/**
 * @swagger
 * components:
 *   schemas:
 *     BayMasterDetailCreate:
 *       type: object
 *       required:
 *         - bayCode
 *         - rowFrom
 *         - rowTo
 *         - columnFrom
 *         - columnTo
 *         - heightFrom
 *         - heightTo
 *       properties:
 *         bayCode:
 *           type: string
 *           description: Unique code for the bay
 *         rowFrom:
 *           type: string
 *           description: Starting row
 *         rowTo:
 *           type: string
 *           description: Ending row
 *         columnFrom:
 *           type: string
 *           description: Starting column
 *         columnTo:
 *           type: string
 *           description: Ending column
 *         heightFrom:
 *           type: string
 *           description: Starting height/level
 *         heightTo:
 *           type: string
 *           description: Ending height/level
 *         totalSlots:
 *           type: string
 *           description: Total slots (optional, auto-calculated if omitted)
 *       example:
 *         bayCode: "BAY-A1"
 *         rowFrom: "A"
 *         rowTo: "A"
 *         columnFrom: "1"
 *         columnTo: "10"
 *         heightFrom: "1"
 *         heightTo: "5"
 *         totalSlots: "50"
 *
 *     BayMasterCreate:
 *       type: object
 *       required:
 *         - branchId
 *         - typeId
 *         - restrictionId
 *         - tempRangeId
 *       properties:
 *         bayNumber:
 *           type: string
 *           description: Bay Number (auto-generated via Prefix Master if omitted)
 *           example: "BAY-DEL-2026-0001"
 *         branchId:
 *           type: string
 *           format: uuid
 *           description: Branch ID this bay belongs to
 *         typeId:
 *           type: string
 *           format: uuid
 *           description: General Code ID for Bay Type (e.g. Short, Access, Regular)
 *         restrictionId:
 *           type: string
 *           format: uuid
 *           description: General Code ID for Restriction
 *         tempRangeId:
 *           type: string
 *           format: uuid
 *           description: General Code ID for Temperature Range
 *         status:
 *           type: string
 *           description: Status of bay master
 *           example: Active
 *         BayMasterDetail:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/BayMasterDetailCreate'
 *       example:
 *         branchId: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         typeId: "9feaab9a-ddf3-46f9-babe-9aced3a32296"
 *         restrictionId: "1a7b79db-989b-4ba6-bc31-b855d9a1ae2a"
 *         tempRangeId: "2b8c80ec-090c-4cb7-cd42-c966ea2bf33b"
 *         status: "Active"
 *         BayMasterDetail:
 *           - bayCode: "BAY-A1"
 *             rowFrom: "A"
 *             rowTo: "A"
 *             columnFrom: "1"
 *             columnTo: "10"
 *             heightFrom: "1"
 *             heightTo: "5"
 *             totalSlots: "50"
 *
 *     BayMasterUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/BayMasterCreate'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *               description: BayMaster ID
 *
 * tags:
 *   - name: BayMaster
 *     description: BayMaster management APIs
 *
 * paths:
 *   /bayMaster/search-bayMaster:
 *     post:
 *       summary: Get all BayMaster records
 *       tags: [BayMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: false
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
 *                   additionalProperties: true
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     branchId: "f1e3a1c4-2d6a-48c3-9c8a-25f0bcb7a9e2"
 *                     typeId: "9feaab9a-ddf3-46f9-babe-9aced3a32296"
 *                     status: "Active"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *       responses:
 *         200:
 *           description: List of BayMaster records
 *
 *   /bayMaster/details-bayMaster/{id}:
 *     post:
 *       summary: Get BayMaster by ID
 *       tags: [BayMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: BayMaster ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: BayMaster details
 *
 *   /bayMaster/add-bayMaster:
 *     post:
 *       summary: Create a new BayMaster
 *       tags: [BayMaster]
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
 *               $ref: '#/components/schemas/BayMasterCreate'
 *       responses:
 *         201:
 *           description: BayMaster created successfully
 *
 *   /bayMaster/update-bayMaster/{id}:
 *     put:
 *       summary: Update an existing BayMaster
 *       tags: [BayMaster]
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
 *           description: BayMaster ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BayMasterUpdate'
 *       responses:
 *         200:
 *           description: BayMaster updated successfully
 *
 *   /bayMaster/delete-bayMaster/{id}:
 *     delete:
 *       summary: Soft delete BayMaster
 *       tags: [BayMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: BayMaster deleted successfully
 *
 *   /bayMaster/bay-to-bay-transfer:
 *     post:
 *       summary: Transfer selected GHUs from their current bay to a destination bay
 *       tags: [BayMaster]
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
 *                 - toBayId
 *                 - ghuLabelSerial
 *               properties:
 *                 toBayId:
 *                   type: string
 *                   format: uuid
 *                   description: Destination Bay ID
 *                 ghuLabelSerial:
 *                   type: array
 *                   items:
 *                     type: string
 *                   description: List of GHU label serials to transfer
 *                   example: ["GHUN200", "GHUN201"]
 *                 cnNumber:
 *                   type: string
 *                   description: Optional CN / Bilty document number
 *                   example: "CN-2026-0001"
 *                 remarks:
 *                   type: string
 *                   description: Optional transfer remarks
 *                   example: "Shifted to Staging Bay"
 *       responses:
 *         200:
 *           description: GHUs transferred successfully
 */

router.all('*', authService.validate);

router.post('/search-bayMaster', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    if (!req.body.include && !req.body.select) {
        req.body.include = defaultInclude;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-bayMaster/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    if (!req.body.include && !req.body.select) {
        req.body.include = defaultInclude;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-bayMaster', requestHandler(async (req) => {
    const { body } = req;
    body.createdBy = req.user.name || req.user.id;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.user.companyId || req.companyId || req.headers['companyid'] || req.headers['company'];
    return bayMasterService.addBayMaster(body);
}));

router.put('/update-bayMaster/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    body.updateAt = new Date();
    body.updateBy = req.user.name || req.user.id;
    body.updatedById = req.user.id;
    body.updatedByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.role = req.user.role;
    body.companyId = req.user.companyId || req.companyId || req.headers['companyid'] || req.headers['company'];
    return bayMasterService.updateBayMaster(body, id);
}));

router.delete('/delete-bayMaster/:id?', requestHandler(softDeleteData));

router.post('/bay-to-bay-transfer', requestHandler(async (req) => {
    return bayMasterService.transferBayInventory(req.body, req.user);
}));

module.exports = router;
