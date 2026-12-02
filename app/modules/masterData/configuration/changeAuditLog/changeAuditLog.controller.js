const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({table:'SU_Audit_Log'});


/**
 * @swagger
 * components:
 *   schemas:
 *     ChangeAuditLogBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         moduleName:
 *           type: string
 *         screenName:
 *           type: string
 *         fieldName:
 *           type: string
 *         oldValue:
 *           type: object
 *           nullable: true
 *         newValue:
 *           type: object
 *         changeSource:
 *           type: string
 *         changedBy:
 *           type: string
 *         changedAt:
 *           type: string
 *           format: date-time
 *         recordId:
 *           type: string
 *         clientId:
 *           type: integer
 *           nullable: true
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *       example:
 *         id: "uuid-string"
 *         moduleName: "UserManagement"
 *         screenName: "UserProfile"
 *         fieldName: "email"
 *         oldValue: { "email": "old@example.com" }
 *         newValue: { "email": "new@example.com" }
 *         changeSource: "Web"
 *         changedBy: "adminUser"
 *         changedAt: "2025-07-29T12:00:00Z"
 *         recordId: "user123"
 *         clientId: 101
 *         createdByRole: "Admin"
 *         createdById: "adminUserId"
 *
 * tags:
 *   name: ChangeAuditLog
 *   description: Change Audit Logs
 *
 * paths:
 *   /changeAudit/search-changeAudit:
 *     post:
 *       summary: Get all change audit logs
 *       tags: [ChangeAuditLog]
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
 *                   example: changedAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     moduleName: "UserManagement"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     changedAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example: {}
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     moduleName: true
 *       responses:
 *         200:
 *           description: List of audit logs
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
 *                       $ref: '#/components/schemas/ChangeAuditLogBase'
 *
 *   /changeAudit/details-changeAudit/{id}:
 *     post:
 *       summary: Get audit log by ID
 *       tags: [ChangeAuditLog]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Audit log ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Audit log details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ChangeAuditLogBase'
 */


router.all('*',authService.validate);

router.post('/search-changeAudit' , requestHandler(fetchAllData));
router.post('/details-changeAudit/:id' , requestHandler(fetchById));

module.exports = router;

