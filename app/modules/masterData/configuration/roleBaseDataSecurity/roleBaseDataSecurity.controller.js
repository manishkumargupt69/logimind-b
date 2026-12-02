const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const roleBaseDataSecurityService = require("./roleBaseDataSecurity.service");

const {fetchAllData, fetchById, softDeleteData} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_CFG_RoleBaseDataSecurity' })

/**
 * @swagger
 * components:
 *   schemas:
 *     RoleBaseDataSecurityRole:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         roleId:
 *           type: string
 *         roleBaseDataSecurityId:
 *           type: integer
 *       example:
 *         roleId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *
 *     RoleBaseDataSecurity:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         processId:
 *           type: string
 *           description: Menu ID reference for the process/module level
 *         subProcessId:
 *           type: string
 *           description: Menu ID reference for the subprocess/submodule level
 *         field:
 *           type: array
 *           items:
 *             type: object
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
 *         role:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RoleBaseDataSecurityRole'
 *       example:
 *         processId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         subProcessId: "b1c2d3e4-f5g6-8901-abcd-ef1234567890"
 *         field: ["status","amount"]
 *         clientId: 1
 *         role:
 *           - roleId: "c1d2e3f4-g5h6-9012-abcd-ef1234567890"
 *           - roleId: "d1e2f3g4-h5i6-0123-abcd-ef1234567890"
 *
 *     RoleBaseDataSecurityCreate:
 *       type: object
 *       required:
 *         - processId
 *         - subProcessId
 *         - roleIds
 *         - field
 *       properties:
 *         processId:
 *           type: string
 *           description: Menu ID reference for the process/module level
 *         subProcessId:
 *           type: string
 *           description: Menu ID reference for the subprocess/submodule level
 *         roleIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of role IDs
 *         field:
 *           type: array
 *           items:
 *             type: object
 *           description: Array of field configurations
 *       example:
 *         processId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         subProcessId: "b1c2d3e4-f5g6-8901-abcd-ef1234567890"
 *         roleIds: ["c1d2e3f4-g5h6-9012-abcd-ef1234567890", "d1e2f3g4-h5i6-0123-abcd-ef1234567890"]
 *         field: ["status","amount"]
 *
 *     RoleBaseDataSecurityUpdate:
 *       type: object
 *       properties:
 *         roleIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of role IDs
 *         field:
 *           type: array
 *           items:
 *             type: object
 *           description: Array of field configurations
 *       example:
 *         roleIds: ["c1d2e3f4-g5h6-9012-abcd-ef1234567890"]
 *         field: ["status","amount"]
 */

/**
 * @swagger
 * tags:
 *   name: RoleBaseDataSecurity
 *   description: Role-based data security configuration management
 */

/**
 * @swagger
 * paths:
 *   /roleBaseDataSecurity/search-role-base-data-security:
 *     post:
 *       summary: Get all role-based data security configurations with pagination and filters
 *       tags: [RoleBaseDataSecurity]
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
 *                     processId:
 *                       type: string
 *                     subProcessId:
 *                       type: string
 *       responses:
 *         200:
 *           description: List of role-based data security configurations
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
 *                       $ref: '#/components/schemas/RoleBaseDataSecurity'
 *
 *   /roleBaseDataSecurity/details-role-base-data-security/{id}:
 *     post:
 *       summary: Get role-based data security configuration by ID
 *       tags: [RoleBaseDataSecurity]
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
 *             type: integer
 *       responses:
 *         200:
 *           description: Role-based data security configuration details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/RoleBaseDataSecurity'
 *
 *   /roleBaseDataSecurity/add-role-base-data-security:
 *     post:
 *       summary: Add a new role-based data security configuration
 *       tags: [RoleBaseDataSecurity]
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
 *               $ref: '#/components/schemas/RoleBaseDataSecurityCreate'
 *       responses:
 *         201:
 *           description: Role-based data security configuration created successfully
 *
 *   /roleBaseDataSecurity/update-role-base-data-security/{id}:
 *     put:
 *       summary: Update role-based data security configuration
 *       tags: [RoleBaseDataSecurity]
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
 *             type: integer
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RoleBaseDataSecurityUpdate'
 *       responses:
 *         200:
 *           description: Role-based data security configuration updated successfully
 *
 *   /roleBaseDataSecurity/delete-role-base-data-security/{id}:
 *     delete:
 *       summary: Soft delete a role-based data security configuration
 *       tags: [RoleBaseDataSecurity]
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
 *             type: integer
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
 *           description: Role-based data security configuration deleted successfully
 *
 */

router.all('*', authService.validate);

router.post('/search-role-base-data-security', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-role-base-data-security/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-role-base-data-security', requestHandler(async (req, res) => {
    const { body } = req;
    body.createdBy = req.user.name;
    body.createdById = req.user.id;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    return roleBaseDataSecurityService.addRoleBaseDataSecurity(body);
}));

router.put('/update-role-base-data-security/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    body.updateBy = req.user.id;
    body.updateAt = new Date();
    body.clientId = req.user.clientId;
    return roleBaseDataSecurityService.updateRoleBaseDataSecurity(body, id);
}));

router.delete('/delete-role-base-data-security/:id', requestHandler(softDeleteData));

module.exports = router;
