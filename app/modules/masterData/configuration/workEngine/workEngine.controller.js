const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const WorkEngineService = require("./workEngine.service");

const {
    fetchById,
    fetchAllData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CFG_Work_Engine'});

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
 *     WorkEngine:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - fromDate
 *         - toDate
 *       properties:
 *         documentTypeId:
 *           type: string
 *         fromDate:
 *           type: string
 *         toDate:
 *           type: string
 *       example:
 *         documentTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         fromDate: "2024-01-01"
 *         toDate: "2024-12-31"
 *     WorkEngineCreate:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - fromDate
 *         - toDate
 *         - fromValue
 *         - toValue
 *         - departmentId
 *         - roleId
 *       properties:
 *         documentTypeId:
 *           type: string
 *         levelId:
 *           type: string
 *         fromDate:
 *           type: string
 *         toDate:
 *           type: string
 *         fromValue:
 *           type: string
 *         toValue:
 *           type: string
 *         departmentId:
 *           type: string
 *         roleId:
 *           type: string
 *       example:
 *         documentTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         fromDate: "2024-01-01"
 *         toDate: "2024-12-31"
 *         levels: [
 *              {
 *              "levelId": "24469629-76b8-4461-a9ca-08fd3ac7abf3",
 *              "departmentId": "f7c9a2de-c67a-416c-8264-7bf68cbc5da9",
 *              "fromValue": 1200,
 *              "toValue": 1300,
 *              "roles": [
 *              "7d63f29f-32bc-4198-938b-a9708f800100"
 *              ]
 *              }
 *          ]
 *     WorkEngineUpdate:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - fromDate
 *         - toDate
 *       properties:
 *         documentTypeId:
 *           type: string
 *         fromDate:
 *           type: string
 *         toDate:
 *           type: string
 *         fromValue:
 *           type: string
 *         toValue:
 *           type: string
 *         departmentId:
 *           type: string
 *         roleId:
 *           type: string
 *       example:
 *         documentTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         levelId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         fromDate: "2024-01-01"
 *         toDate: "2024-12-31"
 *         levels: [
 *              {
 *              "levelId": "24469629-76b8-4461-a9ca-08fd3ac7abf3",
 *              "departmentId": "f7c9a2de-c67a-416c-8264-7bf68cbc5da9",
 *              "fromValue": 1200,
 *              "toValue": 1300,
 *              "roles": [
 *              "7d63f29f-32bc-4198-938b-a9708f800100"
 *              ]
 *              }
 *          ]
 */

/**
 * @swagger
 * tags:
 *   name: WorkEngine
 *   description: WorkEngine management APIs
 */

/**
 * @swagger
 * paths:
 *   /WorkEngine/search-WorkEngine:
 *     post:
 *       summary: Get all languages
 *       tags: [WorkEngine]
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
 *                     createdAt: ["2024-01-01", "2025-01-01"]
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
 *           description: List of all store
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/WorkEngine'
 *
 *   /WorkEngine/details-WorkEngine/{id}:
 *     post:
 *       summary: Get WorkEngine by code
 *       tags: [WorkEngine]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: store id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: store details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/WorkEngine'
 *
 *   /WorkEngine/add-WorkEngine:
 *     post:
 *       summary: Add a new WorkEngine
 *       tags: [WorkEngine]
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
 *               $ref: '#/components/schemas/WorkEngineCreate'
 *       responses:
 *         201:
 *           description: WorkEngine created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/WorkEngine'
 *
 *   /WorkEngine/update-WorkEngine/{id}:
 *     put:
 *       summary: Update an existing WorkEngine by code
 *       tags: [WorkEngine]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: store id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/WorkEngineUpdate'
 *       responses:
 *         200:
 *           description: WorkEngine updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/WorkEngine'
 *
 *   /WorkEngine/delete-WorkEngine/{id}:
 *     delete:
 *       summary: Soft delete a WorkEngine by code
 *       tags: [WorkEngine]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: store id to delete
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: store deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/WorkEngine'
 *   /WorkEngine/history-WorkEngine/{id}:
 *     get:
 *       summary: Get WorkEngine history by code
 *       tags: [WorkEngine]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: store id to get history
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: store history loaded successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/WorkEngine'
 */

router.all('*',authService.validate);

router.post('/search-WorkEngine', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-WorkEngine/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-WorkEngine', requestHandler(async (req, res) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.headers['company'];
    return WorkEngineService.addData(body);
}));

router.put('/update-WorkEngine/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    return WorkEngineService.updateData(body, id);
}));

router.delete('/delete-WorkEngine/:id?', requestHandler(softDeleteData));



module.exports = router;
