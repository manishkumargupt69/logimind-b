const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_ACT_AccountMaster' });

/**
 * @swagger
 * components:
 *   schemas:
 *     AccountMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         accountHeadId:
 *           type: string
 *         accountGroupId:
 *           type: string
 *         accountSubGroupId:
 *           type: string
 *         branchId:
 *           type: string
 *         companyId:
 *           type: string
 *         accountName:
 *           type: string
 *         accountLedger:
 *           type: string
 *           nullable: true
 *         accountLedgerName:
 *           type: string
 *           nullable: true
 *         tallyAccountName:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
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
 *       example:
 *         id: "d4e5f6g7-8901-23ab-cdef-4567890123de"
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         accountGroupId: "b2c3d4e5-6789-01ab-cdef-2345678901bc"
 *         accountSubGroupId: "c3d4e5f6-7890-12ab-cdef-3456789012cd"
 *         branchId: "branch-001"
 *         companyId: "company-001"
 *         accountName: "Cash in Hand"
 *         accountLedger: "LED-001"
 *         accountLedgerName: "Cash Ledger"
 *         tallyAccountName: "Tally Cash"
 *         isActive: true
 *         clientId: 100
 *         createdByRole: "admin"
 *         createdById: "user-123"
 *         createdBy: "System Admin"
 *         createdAt: "2025-09-01T10:00:00Z"
 *         updateBy: "user-456"
 *         updateAt: "2025-09-05T14:30:00Z"
 *     AccountMasterCreate:
 *       type: object
 *       required:
 *         - accountHeadId
 *         - accountGroupId
 *         - accountSubGroupId
 *         - branchId
 *         - accountName
 *       properties:
 *         accountHeadId:
 *           type: string
 *         accountGroupId:
 *           type: string
 *         accountSubGroupId:
 *           type: string
 *         branchId:
 *           type: string
 *         accountName:
 *           type: string
 *         accountLedger:
 *           type: string
 *           nullable: true
 *         accountLedgerName:
 *           type: string
 *           nullable: true
 *         tallyAccountName:
 *           type: string
 *           nullable: true
 *       example:
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         accountGroupId: "b2c3d4e5-6789-01ab-cdef-2345678901bc"
 *         accountSubGroupId: "c3d4e5f6-7890-12ab-cdef-3456789012cd"
 *         branchId: "c3d4e5f6-7890-12ab-cdef-3456789012cd"
 *         accountName: "Bank Account"
 *         accountLedger: "LED-002"
 *         accountLedgerName: "Bank Ledger"
 *         tallyAccountName: "Tally Bank"
 *         isActive: true
 *         clientId: 101
 *     AccountMasterUpdate:
 *       type: object
 *       properties:
 *         accountName:
 *           type: string
 *         accountLedger:
 *           type: string
 *           nullable: true
 *         accountLedgerName:
 *           type: string
 *           nullable: true
 *         tallyAccountName:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *       example:
 *         accountName: "Updated Account"
 *         accountLedger: "LED-003"
 *         accountLedgerName: "Updated Ledger"
 *         tallyAccountName: "Tally Updated"
 *         isActive: false
 */

/**
 * @swagger
 * tags:
 *   - name: AccountMaster
 *     description: Account Master management APIs
 */

/**
 * @swagger
 * /accountMaster/search-account-master:
 *   post:
 *     summary: Get all account masters
 *     tags: [AccountMaster]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 additionalProperties:
 *                   type: string
 *                 example:
 *                   accountName: "Cash in Hand"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   clientId: 101
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *     responses:
 *       200:
 *         description: List of account masters
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/AccountMaster'
 *       401:
 *         description: Unauthorized
 *
 * /accountMaster/details-account-master/{id}:
 *   post:
 *     summary: Get account master by ID
 *     tags: [AccountMaster]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Master ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Account master details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountMaster'
 *       401:
 *         description: Unauthorized
 *
 * /accountMaster/add-account-master:
 *   post:
 *     summary: Add a new account master
 *     tags: [AccountMaster]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AccountMasterCreate'
 *     responses:
 *       201:
 *         description: Account master created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountMaster'
 *       401:
 *         description: Unauthorized
 *
 * /accountMaster/update-account-master/{id}:
 *   put:
 *     summary: Update account master by ID
 *     tags: [AccountMaster]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Master ID
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AccountMasterUpdate'
 *     responses:
 *       200:
 *         description: Account master updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountMaster'
 *       401:
 *         description: Unauthorized
 *
 * /accountMaster/delete-account-master/{id}:
 *   delete:
 *     summary: Soft delete account master by ID
 *     tags: [AccountMaster]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: false
 *         description: Account Master ID. Optional for single delete via path; for bulk delete send ids in request body.
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 description: Single record ID. Optional when id is passed in path.
 *               ids:
 *                 type: array
 *                 description: Multiple record IDs for bulk soft delete.
 *                 items:
 *                   type: string
 *             example:
 *               ids:
 *                 - "uuid-1"
 *                 - "uuid-2"
 *     responses:
 *       200:
 *         description: Account master deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Account master deleted
 *       401:
 *         description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-account-master', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-account-master/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-account-master', (req, res) => {
        req.body.companyId = req.headers['company'];
        return requestHandler(addData)(req, res);
});

router.put('/update-account-master/:id', requestHandler(updateData));

router.delete('/delete-account-master/:id?', requestHandler(softDeleteData));

module.exports = router;
