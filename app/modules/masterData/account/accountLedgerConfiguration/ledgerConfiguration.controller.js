const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ACT_Ledger_Configuration' });

/**
 * @swagger
 * components:
 *   schemas:
 *     LedgerConfigurationBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         documentTypeId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_GBL_GeneralCode
 *         documentType:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         accountHeadId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_ACT_AccountHead
 *         accountHead:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         accountGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_ACT_AccountGroup
 *         accountGroup:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         accountSubGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_ACT_AccountSubGroup
 *         accountSubGroup:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         companyId:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *           nullable: true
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
 *         deleted:
 *           type: boolean
 *       example:
 *         id: "3c5c8a08-77a2-4bdf-b8e0-6f3e92f94f45"
 *         documentTypeId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *         accountHeadId: "b2c3d4e5-2345-6789-bcde-f01234567891"
 *         accountGroupId: "c3d4e5f6-3456-789a-cdef-012345678902"
 *         accountSubGroupId: "d4e5f6a7-4567-89ab-def0-123456789013"
 *         companyId: "26f49457-2878-4b5f-8437-9e7a61098340"
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "Super Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: null
 *         updateAt: null
 *         deleted: false
 *
 *     LedgerConfigurationCreate:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - accountHeadId
 *         - accountGroupId
 *         - accountSubGroupId
 *       properties:
 *         documentTypeId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_GBL_GeneralCode
 *         accountHeadId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_ACT_AccountHead
 *         accountGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_ACT_AccountGroup
 *         accountSubGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_ACT_AccountSubGroup
 *       example:
 *         documentTypeId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *         accountHeadId: "b2c3d4e5-2345-6789-bcde-f01234567891"
 *         accountGroupId: "c3d4e5f6-3456-789a-cdef-012345678902"
 *         accountSubGroupId: "d4e5f6a7-4567-89ab-def0-123456789013"
 *
 *     LedgerConfigurationUpdate:
 *       type: object
 *       properties:
 *         documentTypeId:
 *           type: string
 *           format: uuid
 *         accountHeadId:
 *           type: string
 *           format: uuid
 *         accountGroupId:
 *           type: string
 *           format: uuid
 *         accountSubGroupId:
 *           type: string
 *           format: uuid
 *         isActive:
 *           type: boolean
 *       example:
 *         accountHeadId: "b2c3d4e5-2345-6789-bcde-f01234567891"
 *         accountGroupId: "c3d4e5f6-3456-789a-cdef-012345678902"
 *         accountSubGroupId: "d4e5f6a7-4567-89ab-def0-123456789013"
 */

/**
 * @swagger
 * tags:
 *   name: Ledger Configuration
 *   description: Ledger Configuration Master management
 */

/**
 * @swagger
 * paths:
 *   /ledgerConfiguration/search-ledgerConfiguration:
 *     post:
 *       summary: Get all ledger configurations with pagination, filter and search
 *       tags: [Ledger Configuration]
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
 *                   example: {}
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     documentTypeId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *                     accountGroupId: "c3d4e5f6-3456-789a-cdef-012345678902"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     documentType: true
 *                     accountHead: true
 *                     accountGroup: true
 *                     accountSubGroup: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of ledger configurations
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
 *                       $ref: '#/components/schemas/LedgerConfigurationBase'
 *
 *   /ledgerConfiguration/details-ledgerConfiguration/{id}:
 *     post:
 *       summary: Get ledger configuration by ID
 *       tags: [Ledger Configuration]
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
 *             format: uuid
 *           description: Ledger Configuration ID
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
 *                     documentType: true
 *                     accountHead: true
 *                     accountGroup: true
 *                     accountSubGroup: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Ledger configuration details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/LedgerConfigurationBase'
 *
 *   /ledgerConfiguration/add-ledgerConfiguration:
 *     post:
 *       summary: Add a new ledger configuration
 *       tags: [Ledger Configuration]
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
 *               $ref: '#/components/schemas/LedgerConfigurationCreate'
 *       responses:
 *         201:
 *           description: Ledger configuration created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/LedgerConfigurationBase'
 *
 *   /ledgerConfiguration/update-ledgerConfiguration/{id}:
 *     put:
 *       summary: Update ledger configuration by ID
 *       tags: [Ledger Configuration]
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
 *             format: uuid
 *           description: Ledger Configuration ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LedgerConfigurationUpdate'
 *       responses:
 *         200:
 *           description: Ledger configuration updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/LedgerConfigurationBase'
 *
 *   /ledgerConfiguration/delete-ledgerConfiguration/{id}:
 *     delete:
 *       summary: Soft delete ledger configuration by ID
 *       tags: [Ledger Configuration]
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
 *             format: uuid
 *           description: Ledger Configuration ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Ledger configuration deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 */

router.all('*', authService.validate);

router.post('/search-ledgerConfiguration', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-ledgerConfiguration/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-ledgerConfiguration', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-ledgerConfiguration/:id', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(updateData)(req, res);
});
router.delete('/delete-ledgerConfiguration/:id?', requestHandler(softDeleteData));

module.exports = router;