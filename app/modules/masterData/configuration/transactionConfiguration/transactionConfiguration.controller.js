const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_CFG_Trx_Configuration' });

/**
 * @swagger
 * components:
 *   schemas:
 *     TransactionConfiguration:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         processId:
 *           type: string
 *         process:
 *           type: object
 *           nullable: true
 *         subProcessId:
 *           type: string
 *         subProcess:
 *           type: object
 *           nullable: true
 *         transaction:
 *           type: string
 *         trxAction:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         creditAccountName:
 *           type: string
 *           nullable: true
 *         creditAccountId:
 *           type: string
 *           nullable: true
 *         creditAccount:
 *           type: object
 *           nullable: true
 *         creditAccountDescription:
 *           type: string
 *           nullable: true
 *         debitAccountName:
 *           type: string
 *           nullable: true
 *         debitAccountId:
 *           type: string
 *           nullable: true
 *         debitAccount:
 *           type: object
 *           nullable: true
 *         debitAccountDescription:
 *           type: string
 *           nullable: true
 *         narration:
 *           type: string
 *           nullable: true
 *         validation:
 *           type: string
 *           nullable: true
 *         valuationrule:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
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
 *         id: "b1a2c3d4-e5f6-7890-abcd-1234567890ef"
 *         processId: "proc-uuid"
 *         process: { id: "proc-uuid", name: "Sales" }
 *         subProcessId: "subproc-uuid"
 *         subProcess: { id: "subproc-uuid", name: "Retail" }
 *         transaction: "SALE"
 *         trxAction: "CREDIT"
 *         description: "Sales transaction"
 *         creditAccountName: "Sales Account"
 *         creditAccountId: "acc-uuid"
 *         creditAccount: { id: "acc-uuid", name: "Sales Account" }
 *         creditAccountDescription: "Account for sales"
 *         debitAccountName: "Cash Account"
 *         debitAccountId: "acc-uuid-2"
 *         debitAccount: { id: "acc-uuid-2", name: "Cash Account" }
 *         debitAccountDescription: "Account for cash"
 *         narration: "Sale of goods"
 *         validation: "amount > 0"
 *         valuationrule: "FIFO"
 *         remarks: "First sale of the year"
 *         clientId: 101
 *         createdByRole: "ADMIN"
 *         createdById: "user-123"
 *         createdBy: "John Doe"
 *         createdAt: "2024-01-01T10:00:00Z"
 *         updateBy: "Jane Doe"
 *         updateAt: "2024-01-02T12:00:00Z"
 *
 *     TransactionConfigurationCreate:
 *       type: object
 *       properties:
 *         processId:
 *           type: string
 *           example: "proc-uuid"
 *         subProcessId:
 *           type: string
 *           example: "subproc-uuid"
 *         transaction:
 *           type: string
 *           example: "SALE"
 *         trxAction:
 *           type: string
 *           example: "CREDIT"
 *         description:
 *           type: string
 *           nullable: true
 *           example: "Sales transaction"
 *         creditAccountName:
 *           type: string
 *           nullable: true
 *           example: "Sales Account"
 *         creditAccountId:
 *           type: string
 *           nullable: true
 *           example: "acc-uuid"
 *         creditAccountDescription:
 *           type: string
 *           nullable: true
 *           example: "Account for sales"
 *         debitAccountName:
 *           type: string
 *           nullable: true
 *           example: "Cash Account"
 *         debitAccountId:
 *           type: string
 *           nullable: true
 *           example: "acc-uuid-2"
 *         debitAccountDescription:
 *           type: string
 *           nullable: true
 *           example: "Account for cash"
 *         narration:
 *           type: string
 *           nullable: true
 *           example: "Sale of goods"
 *         validation:
 *           type: string
 *           nullable: true
 *           example: "amount > 0"
 *         valuationrule:
 *           type: string
 *           nullable: true
 *           example: "FIFO"
 *         remarks:
 *           type: string
 *           nullable: true
 *           example: "First sale of the year"
 *
 *     TransactionConfigurationUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/TransactionConfigurationCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Transaction Configuration
 *     description: Transaction Configuration management APIs
 */

/**
 * @swagger
 * paths:
 *   /transactionConfiguration/search-transactionConfiguration:
 *     post:
 *       summary: Get all transaction configurations
 *       tags: [Transaction Configuration]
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
 *                     clientId: "101"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     createdByRole: "ADMIN"
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     client: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     clientId: true
 *       responses:
 *         200:
 *           description: List of transaction configurations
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
 *                       $ref: '#/components/schemas/TransactionConfiguration'
 *         401:
 *           description: Unauthorized
 *
 *   /transactionConfiguration/details-transactionConfiguration/{id}:
 *     post:
 *       summary: Get transaction configuration by ID
 *       tags: [Transaction Configuration]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Transaction Configuration ID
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
 *                     client: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     clientId: true
 *       responses:
 *         200:
 *           description: Transaction Configuration details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TransactionConfiguration'
 *         401:
 *           description: Unauthorized
 *
 *   /transactionConfiguration/add-transactionConfiguration:
 *     post:
 *       summary: Add a new transaction configuration
 *       tags: [Transaction Configuration]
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
 *               $ref: '#/components/schemas/TransactionConfigurationCreate'
 *       responses:
 *         201:
 *           description: Transaction configuration created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TransactionConfiguration'
 *         401:
 *           description: Unauthorized
 *
 *   /transactionConfiguration/update-transactionConfiguration/{id}:
 *     put:
 *       summary: Update transaction configuration by ID
 *       tags: [Transaction Configuration]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Transaction Configuration ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransactionConfigurationUpdate'
 *       responses:
 *         200:
 *           description: Transaction configuration updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TransactionConfiguration'
 *         401:
 *           description: Unauthorized
 *
 *   /transactionConfiguration/delete-transactionConfiguration/{id}:
 *     delete:
 *       summary: Soft delete transaction configuration by ID
 *       tags: [Transaction Configuration]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Transaction Configuration ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Transaction configuration deleted successfully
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
 *                     example: Transaction configuration deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-transactionConfiguration', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-transactionConfiguration/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-transactionConfiguration', (req, res) => {
    return requestHandler(addData)(req, res);
});

router.put('/update-transactionConfiguration/:id', requestHandler(updateData));

router.delete('/delete-transactionConfiguration/:id?', requestHandler(softDeleteData));

module.exports = router;
