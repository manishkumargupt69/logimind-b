const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const processLevelService = require('./processLevel.service');

/**
 * @swagger
 * components:
 *   schemas:
 *     ProcessLevelBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         parentProcessLevelId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         moduleId:
 *           type: string
 *           format: uuid
 *         subModuleId:
 *           type: string
 *           format: uuid
 *         componentId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         processScope:
 *           type: string
 *           enum: [Company, Module]
 *         moduleName:
 *           type: string
 *         subModuleName:
 *           type: string
 *         componentName:
 *           type: string
 *           nullable: true
 *         parameterName:
 *           type: string
 *         parameterValue:
 *           type: string
 *         impact:
 *           type: string
 *         remark:
 *           type: string
 *         isTemplate:
 *           type: boolean
 *         isActive:
 *           type: boolean
 *         effectiveSource:
 *           type: string
 *           nullable: true
 *           description: Returned in effective search/details responses. TEMPLATE means base value, OVERRIDE means client-specific value.
 *         baseProcessLevelId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "44ff0af8-78c8-44c4-bc3d-2d391f0c97f0"
 *         parentProcessLevelId: null
 *         moduleId: "5f5a226-48e3-4969-989a-90d5b3a93e08"
 *         subModuleId: "7af5a226-48e3-4969-989a-90d5b3a93e10"
 *         componentId: "9cf5a226-48e3-4969-989a-90d5b3a93e12"
 *         processScope: "Module"
 *         moduleName: "Operations"
 *         subModuleName: "Booking"
 *         componentName: "Create Booking"
 *         parameterName: "Data Quality"
 *         parameterValue: "High"
 *         impact: "Critical"
 *         remark: "Requires immediate attention"
 *         isTemplate: true
 *         isActive: true
 *         effectiveSource: "TEMPLATE"
 *         baseProcessLevelId: "44ff0af8-78c8-44c4-bc3d-2d391f0c97f0"
 *         clientId: 1000
 *         createdBy: "Super Admin"
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2023-01-01T12:00:00Z"
 *
 *     ProcessLevelCreate:
 *       type: object
 *       required:
 *         - moduleId
 *         - subModuleId
 *         - processScope
 *         - parameterName
 *         - parameterValue
 *         - impact
 *         - remark
 *       properties:
 *         moduleId:
 *           type: string
 *           format: uuid
 *           description: Parent module menu ID
 *         subModuleId:
 *           type: string
 *           format: uuid
 *           description: Child sub-module menu ID
 *         componentId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Optional child component menu ID
 *         processScope:
 *           type: string
 *           enum: [Company, Module]
 *         parameterName:
 *           type: string
 *         parameterValue:
 *           type: string
 *         impact:
 *           type: string
 *         remark:
 *           type: string
 *         isActive:
 *           type: boolean
 *       example:
 *         moduleId: "5f5a226-48e3-4969-989a-90d5b3a93e08"
 *         subModuleId: "7af5a226-48e3-4969-989a-90d5b3a93e10"
 *         componentId: null
 *         processScope: "Module"
 *         parameterName: "Data Quality"
 *         parameterValue: "High"
 *         impact: "Critical"
 *         remark: "Requires immediate attention"
 *         isActive: true
 *
 *     ProcessLevelClientOverride:
 *       type: object
 *       description: Client users can only override client-specific values, not structure fields.
 *       properties:
 *         parameterValue:
 *           type: string
 *       example:
 *         parameterValue: "Client Specific High"
 *
 *     ProcessLevelUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/ProcessLevelCreate'
 */

/**
 * @swagger
 * tags:
 *   name: ProcessLevel
 *   description: ProcessLevel template and client override management
 */

/**
 * @swagger
 * paths:
 *   /processLevel/search-processLevel:
 *     post:
 *       summary: Get effective process levels
 *       tags: [ProcessLevel]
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
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     moduleId: "5f5a226-48e3-4969-989a-90d5b3a93e08"
 *                     isActive: true
 *       responses:
 *         200:
 *           description: Super Admin sees base templates. Client users see effective records where their override is merged on top of the base template.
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
 *                       $ref: '#/components/schemas/ProcessLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /processLevel/details-processLevel/{id}:
 *     post:
 *       summary: Get effective processLevel by ID
 *       tags: [ProcessLevel]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Base template ID or override ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Super Admin sees template data. Client users get their override if present, otherwise base template.
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ProcessLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /processLevel/add-processLevel:
 *     post:
 *       summary: Add a new ProcessLevel template
 *       tags: [ProcessLevel]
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
 *               $ref: '#/components/schemas/ProcessLevelCreate'
 *       responses:
 *         201:
 *           description: ProcessLevel template created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ProcessLevelBase'
 *         403:
 *           description: Only Super Admin can create base templates
 *         401:
 *           description: Unauthorized
 *
 *   /processLevel/update-processLevel/{id}:
 *     put:
 *       summary: Update ProcessLevel template or create/update a client override
 *       tags: [ProcessLevel]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Base template ID or existing override ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/ProcessLevelUpdate'
 *                 - $ref: '#/components/schemas/ProcessLevelClientOverride'
 *       responses:
 *         200:
 *           description: Super Admin updates the base template. Client users create or update their own override for the same base record.
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ProcessLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /processLevel/delete-processLevel/{id}:
 *     delete:
 *       summary: Delete ProcessLevel template and its client overrides
 *       tags: [ProcessLevel]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Base template ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Base template and all linked client overrides were soft deleted
 *         403:
 *           description: Only Super Admin can delete base templates
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-processLevel', requestHandler(async (req) => {
    return processLevelService.searchProcessLevels(req.body, req.user, req.headers['company'], req);
}));

router.post('/details-processLevel/:id', requestHandler(async (req) => {
    return processLevelService.detailsProcessLevel(req.params.id, req.user, req.headers['company']);
}));

router.post('/add-processLevel', requestHandler(async (req) => {
    return processLevelService.addProcessLevel(req.body, req.user, req.headers['company']);
}));

router.put('/update-processLevel/:id', requestHandler(async (req) => {
    return processLevelService.updateProcessLevel(req.params.id, req.body, req.user, req.headers['company']);
}));

router.delete('/delete-processLevel/:id', requestHandler(async (req) => {
    return processLevelService.deleteProcessLevel(req.params.id, req.user);
}));

module.exports = router;
