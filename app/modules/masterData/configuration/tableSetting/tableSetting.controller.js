const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const tableSettingService = require("./tableSetting.service");
const {resolveLang} = require("../../../../../labels/label");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     TableSettingBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         tableName:
 *           type: string
 *         roleId:
 *           type: string
 *           format: uuid
 *           description: Role to which this table setting is assigned
 *         settings:
 *           type: object
 *           description: Role-level table columns/settings payload
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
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
 *         id: "uuid-value"
 *         tableName: "STATE"
 *         roleId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 *         settings:
 *           - field: "name"
 *             headerName: "Name"
 *             hide: false
 *             isNested: false
 *           - field: "status"
 *             headerName: "Status"
 *             hide: false
 *             isNested: false
 *         clientId: 1000
 *         createdBy: "Super Admin"
 *         createdById: "admin-uuid"
 *         createdByRole: "Super Admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updateBy: "Admin User"
 *         updateAt: "2025-04-17T12:00:00Z"
 *
 *     TableSettingCreate:
 *       type: object
 *       required:
 *         - tableName
 *         - settings
 *       properties:
 *         tableName:
 *           type: string
 *           description: Table code whose settings are being managed
 *         settings:
 *           type: object
 *           description: Full role-level table setting payload
 *         targetRoleId:
 *           type: string
 *           format: uuid
 *           description: Optional target role. Super Admin can seed and assign to Client Admin or other roles. Client Admin can assign within its own client.
 *       example:
 *         tableName: "STATE"
 *         settings:
 *           - field: "name"
 *             headerName: "Name"
 *             hide: false
 *             isNested: false
 *           - field: "status"
 *             headerName: "Status"
 *             hide: false
 *             isNested: false
 *         targetRoleId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 */

/**
 * @swagger
 * tags:
 *   - name: TableSetting
 *     description: TableSetting management and permissions
 */

/**
 * @swagger
 * paths:
 *   /tableSetting/search-tableSetting:
 *     post:
 *       summary: Get table settings visible to the logged-in user's accessible roles
 *       tags: [TableSetting]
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
 *                     tableName: "STATE"
 *       responses:
 *         200:
 *           description: List of visible table settings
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
 *                       $ref: '#/components/schemas/TableSettingBase'
 *         401:
 *           description: Unauthorized
 *
 *   /tableSetting/get-effective-setting:
 *     post:
 *       summary: Get effective table setting by role fallback
 *       tags: [TableSetting]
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
 *               required:
 *                 - tableName
 *               properties:
 *                 tableName:
 *                   type: string
 *                   description: Table code
 *       responses:
 *         200:
 *           description: Effective table setting found using fallback order current role -> inherited senior role -> Client Admin -> Super Admin -> any existing table setting
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/TableSettingBase'
 *         401:
 *           description: Unauthorized
 *
 *   /tableSetting/save-tableSetting:
 *     post:
 *       summary: Save a role-level table setting with delegation and cascade rules
 *       tags: [TableSetting]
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
 *               $ref: '#/components/schemas/TableSettingCreate'
 *       responses:
 *         200:
 *           description: Table setting created or updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TableSettingBase'
 *         403:
 *           description: Forbidden. First setting must be created by Super Admin. Client Admin can save settings for its own role or client roles even when a Client Admin-level setting does not exist. Removing fields from admin-level settings cascades to descendant team roles.
 *         404:
 *           description: Target role not found
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-tableSetting', requestHandler(async (req) => {
    return tableSettingService.searchTableSettings(req.body, req.user);
}));

router.post('/get-effective-setting', requestHandler(async (req) => {
    const lang = resolveLang(req);
    const { tableName, targetRoleId } = req.body;
    const userId = req.user.id;
    const headerRoleId = req.headers['role'] || null;
    const headerCompanyId = req.headers['company'] || null;
    const effectiveTableSetting = await tableSettingService.getEffectiveTableSetting(
        tableName,
        userId,
        lang,
        targetRoleId,
        headerRoleId,
        headerCompanyId,
    );
    return {
        message: 'Table Setting get Successfully',
        data: effectiveTableSetting
    };
}));

router.post('/save-tableSetting', requestHandler(async (req) => {
    const { tableName, settings, targetRoleId } = req.body;
    const userId = req.user.id;
    const headerRoleId = req.headers['role'] || null;
    const headerCompanyId = req.headers['company'] || null;
    const savedTableSetting = await tableSettingService.saveTableSetting(
        tableName,
        userId,
        settings,
        targetRoleId,
        true,
        headerRoleId,
        headerCompanyId,
    );
    return {
        message: 'Table Setting save successfully',
        data: savedTableSetting
    };
}));

module.exports = router;
