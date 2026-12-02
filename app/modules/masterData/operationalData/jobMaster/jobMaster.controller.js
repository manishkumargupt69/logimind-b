const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const jobMasterService = require("./jobMaster.service");
const AppError = require("../../../../shared/errors/AppError");
const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_OPS_Job_Master' });

/**
 * @swagger
 * components:
 *   schemas:
 *     JobMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         jobCode:
 *           type: string
 *           description: Auto-generated job master code
 *         jobLocation:
 *           type: string
 *           enum: [Delivery, Serving]
 *         jobNameId:
 *           type: string
 *           format: uuid
 *         purposeId:
 *           type: string
 *           format: uuid
 *         nameCode:
 *           type: string
 *         timeDuration:
 *           type: integer
 *         descriptions:
 *           type: string
 *         sequence:
 *           type: integer
 *         mandatory:
 *           type: boolean
 *         jobType:
 *           type: string
 *           description: transport, non transport, etc.
 *         isActive:
 *           type: boolean
 *         resources:
 *           type: boolean
 *         materials:
 *           type: boolean
 *         equipments:
 *           type: boolean
 *         instructions:
 *           type: boolean
 *         clientId:
 *           type: integer
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         updateBy:
 *           type: string
 *         deletedBy:
 *           type: string
 *         deletedAt:
 *           type: string
 *           format: date-time
 *         deleted:
 *           type: boolean
 *         jobEquipment:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               equipmentId:
 *                 type: string
 *                 format: uuid
 *               locationId:
 *                 type: string
 *                 format: uuid
 *               quantity:
 *                 type: integer
 *               remark:
 *                 type: string
 *         jobResources:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               resourceType:
 *                 type: string
 *                 enum: [BASE, INCREMENTAL]
 *               baseUom:
 *                 type: string
 *               baseQty:
 *                 type: integer
 *               roleId:
 *                 type: string
 *                 format: uuid
 *               qty:
 *                 type: integer
 *               remark:
 *                 type: string
 *         materialIssues:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               itemId:
 *                 type: string
 *                 format: uuid
 *               buildingConfigurationId:
 *                 type: string
 *                 format: uuid
 *               articleId:
 *                 type: string
 *                 format: uuid
 *               uom:
 *                 type: string
 *               quantity:
 *                 type: integer
 *         jobInstruction:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               instructionId:
 *                 type: string
 *                 format: uuid
 *               description:
 *                 type: string
 *
 *     JobMasterCreate:
 *       type: object
 *       required:
 *         - jobNameId
 *         - purposeId
 *         - jobType
 *         - timeDuration
 *       properties:
 *         jobLocation:
 *           type: string
 *           enum: [Delivery, Serving]
 *         jobNameId:
 *           type: string
 *           format: uuid
 *         purposeId:
 *           type: string
 *           format: uuid
 *         nameCode:
 *           type: string
 *           description: Auto-generated from job name and job code
 *         timeDuration:
 *           type: integer
 *         descriptions:
 *           type: string
 *         sequence:
 *           type: integer
 *         mandatory:
 *           type: boolean
 *         jobType:
 *           type: string
 *           enum: [TRANSPORT, NON_TRANSPORT]
 *         isActive:
 *           type: boolean
 *         resources:
 *           type: boolean
 *         materials:
 *           type: boolean
 *         equipments:
 *           type: boolean
 *         instructions:
 *           type: boolean
 *         jobEquipment:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               equipmentId:
 *                 type: string
 *                 format: uuid
 *               locationId:
 *                 type: string
 *                 format: uuid
 *               quantity:
 *                 type: integer
 *               remark:
 *                 type: string
 *         jobResources:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               resourceType:
 *                 type: string
 *                 enum: [BASE, INCREMENTAL]
 *               baseUom:
 *                 type: string
 *               baseQty:
 *                 type: integer
 *               roleId:
 *                 type: string
 *                 format: uuid
 *               qty:
 *                 type: integer
 *               remark:
 *                 type: string
 *         materialIssues:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               itemId:
 *                 type: string
 *                 format: uuid
 *               buildingConfigurationId:
 *                 type: string
 *                 format: uuid
 *               articleId:
 *                 type: string
 *                 format: uuid
 *               uom:
 *                 type: string
 *               quantity:
 *                 type: integer
 *         jobInstruction:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               instructionId:
 *                 type: string
 *                 format: uuid
 *               description:
 *                 type: string
 *       example:
 *         jobLocation: "Delivery"
 *         jobNameId: "123e4567-e89b-12d3-a456-426614174000"
 *         purposeId: "123e4567-e89b-12d3-a456-426614174001"
 *         timeDuration: 60
 *         descriptions: "Packing activity"
 *         sequence: 1
 *         mandatory: true
 *         jobType: "NON_TRANSPORT"
 *         isActive: true
 *         resources: true
 *         materials: true
 *         equipments: true
 *         instructions: true
 *         jobEquipment:
 *           - equipmentId: "123e4567-e89b-12d3-a456-426614174010"
 *             locationId: "123e4567-e89b-12d3-a456-426614174011"
 *             quantity: 2
 *             remark: "Trolley required"
 *         jobResources:
 *           - resourceType: "BASE"
 *             baseUom: "Hour"
 *             baseQty: 8
 *             roleId: "123e4567-e89b-12d3-a456-426614174012"
 *             qty: 4
 *             remark: "Loading team"
 *         materialIssues:
 *           - itemId: "123e4567-e89b-12d3-a456-426614174013"
 *             uom: "Nos"
 *             quantity: 10
 *         jobInstruction:
 *           - instructionId: "123e4567-e89b-12d3-a456-426614174014"
 *             description: "Handle fragile material carefully"
 *
 *     JobMasterUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/JobMasterCreate'
 *
 * tags:
 *   - name: Job Master
 *     description: Job Master management APIs
 *
 * paths:
 *   /jobMaster/search-jobMaster:
 *     post:
 *       summary: Get all job masters
 *       tags: [Job Master]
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
 *                     jobCode: "JOB001"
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
 *                     jobName: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     jobCode: true
 *       responses:
 *         200:
 *           description: List of job masters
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
 *                       $ref: '#/components/schemas/JobMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /jobMaster/details-jobMaster/{id}:
 *     post:
 *       summary: Get job master by ID
 *       tags: [Job Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Job Master ID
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
 *                     jobName: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     jobCode: true
 *       responses:
 *         200:
 *           description: Job Master details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /jobMaster/add-jobMaster:
 *     post:
 *       summary: Add a new job master
 *       tags: [Job Master]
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
 *               $ref: '#/components/schemas/JobMasterCreate'
 *       responses:
 *         201:
 *           description: Job master created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /jobMaster/update-jobMaster/{id}:
 *     put:
 *       summary: Update job master by ID
 *       tags: [Job Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Job Master ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/JobMasterUpdate'
 *       responses:
 *         200:
 *           description: Job master updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /jobMaster/delete-jobMaster/{id}:
 *     delete:
 *       summary: Soft delete job master by ID
 *       tags: [Job Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Job Master ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Job master deleted successfully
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
 *                     example: Job master deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-jobMaster', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
        if(req.headers && req.headers['role']){
            req.body.roleId = req.headers['role'];
        }
    } else {
        req.body.clientId = 1000;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-jobMaster/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-jobMaster', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can perform this action");
    }
    const { body } = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return jobMasterService.addJobMaster(body);
}));

router.put('/update-jobMaster/:id', requestHandler(async (req) => {
    const { id } = req.params;  

    if (req.user.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can perform this action");
    }
    const { body } = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return jobMasterService.updateJobMaster(body, id);
}));

router.delete('/delete-jobMaster/:id?', requestHandler(softDeleteData));

module.exports = router;
