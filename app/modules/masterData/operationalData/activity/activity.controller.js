const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const taskService = require("./activity.service");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Activity'})

function enforceNotDeleted(body = {}) {
    body.includeDeleted = false;
    const filters = body.filters || {};
    body.filters = { ...filters, deleted: false };

    body._rawWhere = {
        ...(body._rawWhere || {}),
        ...(filters.jobMasterId !== undefined && { jobMasterId: filters.jobMasterId }),
        ...(filters.jobMasterDataId !== undefined && { jobMasterDataId: filters.jobMasterDataId }),
        deleted: false,
    };
}

/**
 * @swagger
 * components:
 *   schemas:
 *     TaskBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         title:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         sequence:
 *           type: integer
 *         madatory:
 *           type: boolean
 *         jobMasterId:
 *           type: string
 *         isActive:
 *           type: boolean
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
 *         id: "550e8400-e29b-41d4-a716-446655440000"
 *         name: "Quality Check"
 *         title: "Product Quality Check"
 *         description: "Verify product quality standards"
 *         sequence: 1
 *         madatory: true
 *         jobMasterId: "123e4567-e89b-12d3-a456-426614174000"
 *         isActive: true
 *         clientId: 1000
 *         createdAt: "2024-01-01T00:00:00Z"
 *         updateAt: null
 *         createdBy: "John Doe"
 *         createdById: "user123"
 *         createdByRole: "admin"
 *         updateBy: null
 *
 *     TaskCreate:
 *       type: object
 *       required:
 *         - name
 *         - title
 *         - sequence
 *         - jobMasterId
 *       properties:
 *         name:
 *           type: string
 *         title:
 *           type: string
 *         description:
 *           type: string
 *         sequence:
 *           type: integer
 *         madatory:
 *           type: boolean
 *         jobMasterId:
 *           type: string
 *       example:
 *         name: "Quality Check"
 *         title: "Product Quality Check"
 *         description: "Verify product quality standards"
 *         sequence: 1
 *         madatory: true
 *         jobMasterId: "123e4567-e89b-12d3-a456-426614174000"
 *
 *     TaskUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         title:
 *           type: string
 *         description:
 *           type: string
 *         sequence:
 *           type: integer
 *         madatory:
 *           type: boolean
 *         jobMasterId:
 *           type: string
 *       example:
 *         name: "Quality Check Updated"
 *         title: "Updated Product Quality Check"
 *         description: "Updated quality standards verification"
 *         sequence: 2
 *         madatory: true
 *         jobMasterId: "123e4567-e89b-12d3-a456-426614174000"
 *
 * paths:
 *   /task/search-task:
 *     post:
 *       summary: Get all tasks
 *       tags: [TaskMaster]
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
 *                   example: sequence
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: asc
 *                 search:
 *                   type: object
 *                   example:
 *                     name: "Quality"
 *                 filters:
 *                   type: object
 *                   example:
 *                     isActive: true
 *                     madatory: true
 *                 include:
 *                   type: object
 *                   example:
 *                     jobMaster: true
 *       responses:
 *         200:
 *           description: List of tasks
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
 *                       $ref: '#/components/schemas/TaskBase'
 *
 *   /task/details-task/{id}:
 *     post:
 *       summary: Get task by ID
 *       tags: [TaskMaster]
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
 *           description: Task details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TaskBase'
 *
 *   /task/add-task:
 *     post:
 *       summary: Create a new task
 *       tags: [TaskMaster]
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
 *               $ref: '#/components/schemas/TaskCreate'
 *       responses:
 *         201:
 *           description: Task created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TaskBase'
 *
 *   /task/update-task/{id}:
 *     put:
 *       summary: Update a task
 *       tags: [TaskMaster]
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
 *               $ref: '#/components/schemas/TaskUpdate'
 *       responses:
 *         200:
 *           description: Task updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TaskBase'
 *
 *   /task/delete-task/{id}:
 *     delete:
 *       summary: Soft delete a task
 *       tags: [TaskMaster]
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
 *           description: Task deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TaskBase'
 */

router.all('*',authService.validate);

router.post('/search-task' ,(req, res, next) => {
    enforceNotDeleted(req.body);
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-task/:id' , (req, res, next) => {
    enforceNotDeleted(req.body);
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-task', requestHandler(async (req) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.user.role === "Super Admin" ? (body.companyId || null) : req.headers['company'];
    return taskService.addTask(body, req.user.role);
}));

router.put('/update-task/:id',requestHandler(async (req, res) => {
    const {id} = req.params;

    const {body} = req;
    body.updateAt = new Date();
    body.companyId = req.user.role === "Super Admin" ? (body.companyId || null) : req.headers['company'];
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return taskService.updateTask(body, id, req.user.role);
}));

router.delete('/delete-task/:id?',requestHandler(async (req) => {
    return taskService.deleteTask(req);
}));

module.exports = router;

