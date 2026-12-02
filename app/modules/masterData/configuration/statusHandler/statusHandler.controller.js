const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const statusHandlerService = require("./statusHandler.service");

const {fetchAllData,fetchById,softDeleteData} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_Status_Handler' })


/**
 * @swagger
 * components:
 *   schemas:
 *     StatusHandlerLink:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         statusHandlerId:
 *           type: string
 *         nextStatusId:
 *           type: string
 *       example:
 *         nextStatusId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *
 *     StatusHandler:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         docTypeId:
 *           type: string
 *         currentStatusId:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *         nextStatus:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/StatusHandlerLink'
 *       example:
 *         docTypeId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         currentStatusId: "b1c2d3e4-f5g6-8901-abcd-ef1234567890"
 *         clientId: 1
 *         nextStatus:
 *           - nextStatusId: "c1d2e3f4-g5h6-9012-abcd-ef1234567890"
 *           - nextStatusId: "d1e2f3g4-h5i6-0123-abcd-ef1234567890"
 *
 *     StatusHandlerCreate:
 *       type: object
 *       required:
 *         - docTypeId
 *         - currentStatusId
 *         - nextStatusIds
 *       properties:
 *         docTypeId:
 *           type: string
 *           description: Document type ID from GeneralCode
 *         currentStatusId:
 *           type: string
 *           description: Current status ID from GeneralCode
 *         nextStatusIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of next possible status IDs
 *       example:
 *         docTypeId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         currentStatusId: "b1c2d3e4-f5g6-8901-abcd-ef1234567890"
 *         nextStatusIds: ["c1d2e3f4-g5h6-9012-abcd-ef1234567890", "d1e2f3g4-h5i6-0123-abcd-ef1234567890"]
 *
 *     StatusHandlerUpdate:
 *       type: object
 *       properties:
 *         nextStatusIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of next possible status IDs
 *       example:
 *         nextStatusIds: ["c1d2e3f4-g5h6-9012-abcd-ef1234567890", "d1e2f3g4-h5i6-0123-abcd-ef1234567890"]
 */

/**
 * @swagger
 * tags:
 *   name: StatusHandler
 *   description: Status flow configuration management
 */

/**
 * @swagger
 * paths:
 *   /statusHandler/search-status-handler:
 *     post:
 *       summary: Get all status handlers with pagination and filters
 *       tags: [StatusHandler]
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
 *                 filters:
 *                   type: object
 *                   properties:
 *                     docTypeId:
 *                       type: string
 *                     currentStatusId:
 *                       type: string
 *       responses:
 *         200:
 *           description: List of status handlers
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
 *                       $ref: '#/components/schemas/StatusHandler'
 *
 *   /statusHandler/details-status-handler/{id}:
 *     get:
 *       summary: Get status handler by ID
 *       tags: [StatusHandler]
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
 *       responses:
 *         200:
 *           description: Status handler details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StatusHandler'
 *
 *   /statusHandler/add-status-handler:
 *     post:
 *       summary: Add a new status handler configuration
 *       tags: [StatusHandler]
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
 *               $ref: '#/components/schemas/StatusHandlerCreate'
 *       responses:
 *         201:
 *           description: Status handler created successfully
 *
 *   /statusHandler/update-status-handler/{id}:
 *     put:
 *       summary: Update status handler configuration
 *       tags: [StatusHandler]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StatusHandlerUpdate'
 *       responses:
 *         200:
 *           description: Status handler updated successfully
 *
 *   /statusHandler/delete-status-handler/{id}:
 *     delete:
 *       summary: Soft delete a status handler configuration
 *       tags: [StatusHandler]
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
 *           description: Status handler deleted successfully
 *
 */

router.all('*', authService.validate);

router.post('/search-status-handler',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.get('/details-status-handler/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-status-handler', requestHandler(async (req, res) => {
    const { body } = req;
    body.createdBy = req.user.name;
    body.createdById = req.user.id;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    return statusHandlerService.addStatusHandler(body);
}));

router.put('/update-status-handler/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    body.updateBy = req.user.id;
    body.updateAt = new Date();
    body.clientId = req.user.clientId;
    return statusHandlerService.updateStatusHandler(body, id);
}));

router.delete('/delete-status-handler/:id', requestHandler(softDeleteData));

module.exports = router;
