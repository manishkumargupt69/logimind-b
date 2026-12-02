const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_OPS_SubProcess' });

/**
 * @swagger
 * components:
 *   schemas:
 *     SubProcess:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         nameCode:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         processId:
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
 *         companyId:
 *           type: string
 *         process:
 *           type: object
 *           nullable: true
 *         company:
 *           type: object
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         name: "SubProcess Name"
 *         code: "SUBPROC001"
 *         nameCode: "SubProcess Name - SUBPROC001"
 *         description: "Description of the subprocess"
 *         processId: "process-uuid"
 *         clientId: 1
 *         createdAt: "2026-01-14T10:00:00.000Z"
 *         updateAt: null
 *         createdBy: "admin"
 *         createdById: "user-uuid"
 *         createdByRole: "ADMIN"
 *         updateBy: null
 *         companyId: "company-uuid"
 *         process: {}
 *         company: {}
 *
 *     SubProcessCreate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         nameCode:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         processId:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         companyId:
 *           type: string
 *       example:
 *         name: "SubProcess Name"
 *         description: "Description of the subprocess"
 *         processId: "process-uuid"
 *
 *     SubProcessUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/SubProcessCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: SubProcess
 *     description: SubProcess management APIs
 */

/**
 * @swagger
 * paths:
 *   /sub-Process/search-sub-Process:
 *     post:
 *       summary: Get all subprocesses
 *       tags: [SubProcess]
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
 *                     name: "SubProcess Name"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     process: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of subprocesses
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
 *                       $ref: '#/components/schemas/SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /sub-Process/details-sub-Process/{id}:
 *     post:
 *       summary: Get subprocess by ID
 *       tags: [SubProcess]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: SubProcess ID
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
 *                   example:
 *                     process: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: SubProcess details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /sub-Process/add-sub-Process:
 *     post:
 *       summary: Add a new subprocess
 *       tags: [SubProcess]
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
 *               $ref: '#/components/schemas/SubProcessCreate'
 *       responses:
 *         201:
 *           description: SubProcess created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /sub-Process/update-sub-Process/{id}:
 *     put:
 *       summary: Update subprocess by ID
 *       tags: [SubProcess]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: SubProcess ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubProcessUpdate'
 *       responses:
 *         200:
 *           description: SubProcess updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /sub-Process/delete-sub-Process/{id}:
 *     delete:
 *       summary: Soft delete subprocess by ID
 *       tags: [SubProcess]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: SubProcess ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: SubProcess deleted successfully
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
 *                     example: SubProcess deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-sub-Process', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-sub-Process/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-sub-Process', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-sub-Process/:id', requestHandler(updateData));

router.delete('/delete-sub-Process/:id?', requestHandler(softDeleteData));

module.exports = router;
