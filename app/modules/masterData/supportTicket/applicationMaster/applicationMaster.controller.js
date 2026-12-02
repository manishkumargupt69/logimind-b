const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ST_Application' });

/**
 * @swagger
 * components:
 *   schemas:
 *     MS_ST_ApplicationMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         applicationName:
 *           type: string
 *         applicationDevURL:
 *           type: string
 *         applicationStagingURL:
 *           type: string
 *         applicationProdURL:
 *           type: string
 *         technologyFrontEnd:
 *           type: string
 *         technologyBackEnd:
 *           type: string
 *         technologyDatabase:
 *           type: string
 *         contactPerson:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         updateBy:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         applicationName: "TMS Portal"
 *         applicationDevURL: "https://dev.tms.com"
 *         applicationStagingURL: "https://staging.tms.com"
 *         applicationProdURL: "https://tms.com"
 *         technologyFrontEnd: "React"
 *         technologyBackEnd: "Node.js"
 *         technologyDatabase: "PostgreSQL"
 *         contactPerson: "Ashish Kumar"
 *         clientId: 1
 *         createdAt: "2026-01-13T10:00:00.000Z"
 *         updateAt: null
 *         createdBy: "admin"
 *         createdById: "user-uuid"
 *         createdByRole: "Super Admin"
 *         updateBy: null
 *
 *     MS_ST_ApplicationMasterCreate:
 *       type: object
 *       properties:
 *         applicationName:
 *           type: string
 *         applicationDevURL:
 *           type: string
 *         applicationStagingURL:
 *           type: string
 *         applicationProdURL:
 *           type: string
 *         technologyFrontEnd:
 *           type: string
 *         technologyBackEnd:
 *           type: string
 *         technologyDatabase:
 *           type: string
 *         contactPerson:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *       example:
 *         applicationName: "TMS Portal"
 *         applicationDevURL: "https://dev.tms.com"
 *         applicationStagingURL: "https://staging.tms.com"
 *         applicationProdURL: "https://tms.com"
 *         technologyFrontEnd: "React"
 *         technologyBackEnd: "Node.js"
 *         technologyDatabase: "PostgreSQL"
 *         contactPerson: "Ashish Kumar"
 *
 *     MS_ST_ApplicationMasterUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/MS_ST_ApplicationMasterCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Application Master
 *     description: Application Master management APIs
 */

/**
 * @swagger
 * paths:
 *   /applicationMaster/search-applicationMaster:
 *     post:
 *       summary: Get all application masters
 *       tags: [Application Master]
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
 *                     applicationName: "TMS Portal"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     applicationName: true
 *       responses:
 *         200:
 *           description: List of application masters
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
 *                       $ref: '#/components/schemas/MS_ST_ApplicationMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /applicationMaster/details-applicationMaster/{id}:
 *     post:
 *       summary: Get application master by ID
 *       tags: [Application Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Application Master ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     applicationName: true
 *       responses:
 *         200:
 *           description: Application Master details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MS_ST_ApplicationMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /applicationMaster/add-applicationMaster:
 *     post:
 *       summary: Add a new application master
 *       tags: [Application Master]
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
 *               $ref: '#/components/schemas/MS_ST_ApplicationMasterCreate'
 *       responses:
 *         201:
 *           description: Application master created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MS_ST_ApplicationMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /applicationMaster/update-applicationMaster/{id}:
 *     put:
 *       summary: Update application master by ID
 *       tags: [Application Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Application Master ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MS_ST_ApplicationMasterUpdate'
 *       responses:
 *         200:
 *           description: Application master updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MS_ST_ApplicationMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /applicationMaster/delete-applicationMaster/{id}:
 *     delete:
 *       summary: Soft delete application master by ID
 *       tags: [Application Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Application Master ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Application master deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Application master deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-applicationMaster', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-applicationMaster/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-applicationMaster', (req, res) => {
    return requestHandler(addData)(req, res);
});

router.put('/update-applicationMaster/:id', requestHandler(updateData));

router.delete('/delete-applicationMaster/:id?', requestHandler(softDeleteData));

module.exports = router;
