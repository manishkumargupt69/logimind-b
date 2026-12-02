const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const jobService = require("./job.service");
const AppError = require("../../../../shared/errors/AppError");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Job'})

/**
 * @swagger
 * components:
 *   schemas:
 *     JobBase:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: The unique identifier for the Job Master
 *         quickCodeId:
 *           type: string
 *           format: uuid
 *           description: The id of the Quick code
 *         instructions:
 *           type: string
 *           description: Instructions for the job
 *         subServiceId:
 *           type: string
 *           format: uuid
 *           description: Sub-service ID associated with the job
 *         clientId:
 *           type: integer
 *           description: The client ID
 *         createdBy:
 *           type: string
 *           description: Who created the Job
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the Job was created
 *         updateBy:
 *           type: string
 *           description: Who updated the job
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the Job was last updated
 *       example:
 *         id: 1
 *         quickCodeId: "ebc61681-d2a4-4e5c-9b03-29e5af7c5edf"
 *         instructions: "Process the data as per the guidelines"
 *         subServiceId: "70c7a9fd-1a2f-4ff4-9d7c-2480e5a7d941"
 *         clientId: 1000
 *         createdBy: Super Admin
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updateBy: Admin
 *         updateAt: "2023-01-01T12:00:00Z"
 *
 *     JobCreate:
 *       type: object
 *       required:
 *         - quickCodeId
 *         - subServiceId
 *       properties:
 *         quickCodeId:
 *           type: string
 *           format: uuid
 *           description: The id of quick code
 *         instructions:
 *           type: string
 *           description: Instructions for the job
 *         subServiceId:
 *           type: string
 *           format: uuid
 *           description: Sub-service ID associated with the job
 *       example:
 *         jobType: "TRANSPORT"
 *         quickCodeId: "dcda1bc9-7d8f-44b0-b5ff-c2948e982608"
 *         instructions: "Process the data as per the guidelines"
 *         subServiceId: "70c7a9fd-1a2f-4ff4-9d7c-2480e5a7d941"
 *         jobEquipment: 
 *             - equipmentId: "e1f2g3h4-5678-1234-5678-abcdefabcdef"
 *             - remark: "Equipment remark"
 *         jobResources:
 *            - resourceType: "BASE"
 *            - baseUomId: "12f9057b-0523-4fba-b888-a556bcc15711"
 *            - baseQty: 5
 *            - roleId: "2d19a630-3081-4a2a-aa38-034da46368aa"
 *            - qty: 10
 *            - timeDuration: 8
 *            - remark: "Resource remark"
 *         materialIssues:
 *            - itemId: "a1b2c3d4-5678-1234-5678-abcdefabcdef"
 *            - condition: "NEW"
 *            - newPercent: 100
 *            - oldPercent: 0
 *            - serialNumbers: true
 *
 *     JobUpdate:
 *       type: object
 *       required:
 *         - quickCodeId
 *         - instructions
 *         - subServiceId
 *       properties:
 *         quickCodeId:
 *           type: string
 *           format: uuid
 *           description: The id of quick code
 *         instructions:
 *           type: string
 *           description: Instructions for the job
 *         subServiceId:
 *           type: string
 *           format: uuid
 *           description: Sub-service ID associated with the job
 *       example:
 *         jobType: "TRANSPORT"
 *         quickCodeId: "dcda1bc9-7d8f-44b0-b5ff-c2948e982608"
 *         instructions: "Process the data as per the guidelines"
 *         subServiceId: "70c7a9fd-1a2f-4ff4-9d7c-2480e5a7d941"
 *         jobEquipment: 
 *             - equipmentId: "e1f2g3h4-5678-1234-5678-abcdefabcdef"
 *             - remark: "Equipment remark"
 *         jobResources:
 *            - resourceType: "BASE"
 *            - baseUomId: "12f9057b-0523-4fba-b888-a556bcc15711"
 *            - baseQty: 5
 *            - roleId: "2d19a630-3081-4a2a-aa38-034da46368aa"
 *            - qty: 10
 *            - timeDuration: 8
 *            - remark: "Resource remark"
 *         materialIssues:
 *            - itemId: "a1b2c3d4-5678-1234-5678-abcdefabcdef"
 *            - condition: "NEW"
 *            - newPercent: 100
 *            - oldPercent: 0
 *            - serialNumbers: true
 */

/**
 * @swagger
 * tags:
 *   name: Job
 *   description: Job management
 */

/**
 * @swagger
 * paths:
 *   /job/search-job:
 *     post:
 *       summary: Get all Jobs
 *       tags: [Job]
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
 *           description: List of jobs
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
 *                       $ref: '#/components/schemas/JobBase'
 *         401:
 *           description: Unauthorized
 *
 *   /job/details-job/{id}:
 *     post:
 *       summary: Get job by ID
 *       tags: [Job]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Job ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Job details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DistrictBase'
 *         401:
 *           description: Unauthorized
 *
 *   /job/add-job:
 *     post:
 *       summary: Add a new job
 *       tags: [Job]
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
 *               $ref: '#/components/schemas/JobCreate'
 *       responses:
 *         201:
 *           description: Jobs created successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobBase'
 *         401:
 *           description: Unauthorized
 *
 *   /job/update-job/{id}:
 *     put:
 *       summary: Update jobs by ID
 *       tags: [Job]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Job ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/JobUpdate'
 *       responses:
 *         200:
 *           description: Job updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobBase'
 *         401:
 *           description: Unauthorized
 *
 *   /job/delete-job/{id}:
 *     delete:
 *       summary: Soft delete jobs by ID
 *       tags: [Job]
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
 *           description: Job deleted successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobBase'
 *         401:
 *           description: Unauthorized
 */

router.all('*',authService.validate);

router.post('/search-job' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-job/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-job',requestHandler(async (req) => {
    if (req.user.role === "Super Admin") {
        throw AppError.forbidden("Only client can perform this action");
    }
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    req.body.companyId = req.headers['company'];
    return jobService.addJob(body);
}));

router.put('/update-job/:id',requestHandler(async (req, res) => {
    const {id} = req.params;
    if (req.user.role === "Super Admin") {
        throw AppError.forbidden("Only client can perform this action");
    }
    const {body} = req;
    body.updateAt = new Date();
    req.body.companyId = req.headers['company'];
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return jobService.updateJob( body, id);
}));

router.delete('/delete-job/:id?', requestHandler(async (req) => {
    return jobService.deleteJob(req);
}));

module.exports = router;

