const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const systemLevelService = require("./systemLevel.service");

/**
 * @swagger
 * components:
 *   schemas:
 *     SystemLevelBase:
 *       type: object
 *       properties:
 *         id:
 *           type: String
 *           description: The unique identifier for the systemLevel
 *         level:
 *           type: string
 *           description: The level of the systemLevel
 *         parameterName:
 *           type: string
 *           description: The name of the parameter
 *         parameterValue:
 *            type: string
 *            description: The value of the parameter
 *         impact:
 *            type: string
 *            description: The impact of the systemLevel
 *         remark:
 *            type: string
 *            description: Additional remarks about the systemLevel
 *         clientId:
 *           type: integer
 *           description: The client ID
 *         createdBy:
 *           type: string
 *           description: Who created the district
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the district was created
 *         updateBy:
 *           type: string
 *           description: Who updated the district
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the district was last updated
 *       example:
 *         id: 1
 *         level: "High"
 *         parameterName: "System Load"
 *         parameterValue: "80%"
 *         impact: "Critical"
 *         remark: "Requires immediate attention"
 *         clientId: 1000
 *         createdBy: Super Admin
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updateBy: Admin
 *         updateAt: "2023-01-01T12:00:00Z"
 *
 *     SystemLevelCreate:
 *       type: object
 *       required:
 *         - level
 *         - parameterName
 *         - parameterValue
 *         - impact
 *         - remark
 *       properties:
 *         level:
 *           type: string
 *           description: The level of the systemLevel
 *         parameterName:
 *            type: string
 *            description: The name of the parameter
 *         parameterValue:
 *            type: string
 *            description: The value of the parameter
 *         impact:
 *            type: string
 *            description: The impact of the systemLevel
 *         remark:
 *            type: string
 *            description: Additional remarks about the systemLevel
 *       example:
 *         level: "High"
 *         parameterName: "System Load"
 *         parameterValue: "80%"
 *         impact: "Critical"
 *         remark: "Requires immediate attention"
 *     SystemLevelUpdate:
 *       type: object
 *       required:
 *         - level
 *         - parameterName
 *         - parameterValue
 *         - impact
 *         - remark
 *       properties:
 *          level:
 *             type: string
 *             description: The level of the systemLevel
 *          parameterName:
 *             type: string
 *             description: The name of the parameter
 *          parameterValue:
 *             type: string
 *             description: The value of the parameter
 *          impact:
 *             type: string
 *             description: The impact of the systemLevel
 *          remark:
 *             type: string
 *             description: Additional remarks about the systemLevel
 *       example:
 *         level: "High"
 *         parameterName: "System Load"
 *         parameterValue: "80%"
 *         impact: "Critical"
 *         remark: "Requires immediate attention"
 */

/**
 * @swagger
 * tags:
 *   name: SystemLevel
 *   description: SystemLevel management
 */

/**
 * @swagger
 * paths:
 *   /systemLevel/search-systemLevel:
 *     post:
 *       summary: Get all system levels
 *       tags: [SystemLevel]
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
 *           description: List of system levels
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
 *                       $ref: '#/components/schemas/SystemLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /systemLevel/details-systemLevel/{id}:
 *     post:
 *       summary: Get system level by ID
 *       tags: [SystemLevel]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: system level ID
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
 *           description: SystemLevel details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SystemLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /systemLevel/add-systemLevel:
 *     post:
 *       summary: Add a new SystemLevel
 *       tags: [SystemLevel]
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
 *               $ref: '#/components/schemas/SystemLevelCreate'
 *       responses:
 *         201:
 *           description: SystemLevel created successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SystemLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /systemLevel/update-systemLevel/{id}:
 *     put:
 *       summary: Update SystemLevel by ID
 *       tags: [SystemLevel]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: SystemLevel ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SystemLevelUpdate'
 *       responses:
 *         200:
 *           description: SystemLevel updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SystemLevelBase'
 *         401:
 *           description: Unauthorized
 *
 *   /systemLevel/delete-systemLevel/{id}:
 *     delete:
 *       summary: Soft delete SystemLevel by ID
 *       tags: [SystemLevel]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: SystemLevel ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: SystemLevel deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SystemLevelBase'
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-systemLevel', requestHandler(async (req) => {
    return systemLevelService.searchSystemLevels(req.body, req.user, req.headers['company'], req);
}));

router.post('/details-systemLevel/:id', requestHandler(async (req) => {
    return systemLevelService.detailsSystemLevel(req.params.id, req.user, req.headers['company']);
}));

router.post('/add-systemLevel', requestHandler(async (req) => {
    return systemLevelService.addSystemLevel(req.body, req.user, req.headers['company']);
}));

router.put('/update-systemLevel/:id', requestHandler(async (req) => {
    return systemLevelService.updateSystemLevel(req.params.id, req.body, req.user, req.headers['company']);
}));

router.delete('/delete-systemLevel/:id?', requestHandler(async (req) => {
    return systemLevelService.deleteSystemLevel(req.params.id, req.user);
}));

module.exports = router;
