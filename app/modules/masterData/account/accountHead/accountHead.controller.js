const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_ACT_AccountHead' });

/**
 * @swagger
 * components:
 *   schemas:
 *     AccountHead:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         headName:
 *           type: string
 *         prefix:
 *           type: string
 *         accountStatementId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: General Code reference for account statement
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
 *         id: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         headName: "Assets"
 *         prefix: "AST"
 *         accountStatementId: "f84d3bc3-74bf-4a87-a2ea-4cdad9bd1e90"
 *         isActive: true
 *         clientId: 100
 *         createdByRole: "admin"
 *         createdById: "user-123"
 *         createdBy: "System Admin"
 *         createdAt: "2025-09-01T10:00:00Z"
 *         updateBy: "user-456"
 *         updateAt: "2025-09-05T14:30:00Z"
 *     AccountHeadCreate:
 *       type: object
 *       required:
 *         - headName
 *         - prefix
 *       properties:
 *         headName:
 *           type: string
 *         prefix:
 *           type: string
 *         accountStatementId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: General Code ID for account statement
 *       example:
 *         headName: "Liabilities"
 *         prefix: "LIA"
 *         accountStatementId: "f84d3bc3-74bf-4a87-a2ea-4cdad9bd1e90"
 *     AccountHeadUpdate:
 *       type: object
 *       properties:
 *         headName:
 *           type: string
 *         prefix:
 *           type: string
 *         accountStatementId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: General Code ID for account statement
 *         isActive:
 *           type: boolean
 *       example:
 *         headName: "Updated Head"
 *         prefix: "UPD"
 *         accountStatementId: "f84d3bc3-74bf-4a87-a2ea-4cdad9bd1e90"
 *         isActive: false
 */

/**
 * @swagger
 * tags:
 *   - name: AccountHead
 *     description: Account Head management APIs
 */

/**
 * @swagger
 * /accountHead/search-account-head:
 *   post:
 *     summary: Get all account heads
 *     tags: [AccountHead]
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
 *                   headName: "Assets"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   clientId: 101
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *     responses:
 *       200:
 *         description: List of account heads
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
 *                     $ref: '#/components/schemas/AccountHead'
 *       401:
 *         description: Unauthorized
 *
 * /accountHead/details-account-head/{id}:
 *   post:
 *     summary: Get account head by ID
 *     tags: [AccountHead]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Head ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Account head details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountHead'
 *       401:
 *         description: Unauthorized
 *
 * /accountHead/add-account-head:
 *   post:
 *     summary: Add a new account head
 *     tags: [AccountHead]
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
 *             $ref: '#/components/schemas/AccountHeadCreate'
 *     responses:
 *       201:
 *         description: Account head created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountHead'
 *       401:
 *         description: Unauthorized
 *
 * /accountHead/update-account-head/{id}:
 *   put:
 *     summary: Update account head by ID
 *     tags: [AccountHead]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Head ID
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AccountHeadUpdate'
 *     responses:
 *       200:
 *         description: Account head updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountHead'
 *       401:
 *         description: Unauthorized
 *
 * /accountHead/delete-account-head/{id}:
 *   delete:
 *     summary: Soft delete account head by ID
 *     tags: [AccountHead]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: false
 *         description: Account Head ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *         description: Account head deleted successfully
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
 *                   example: Account head deleted
 *       401:
 *         description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-account-head',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-account-head/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-account-head', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});


router.put('/update-account-head/:id', requestHandler(updateData));
router.delete('/delete-account-head/:id?', requestHandler(softDeleteData));

module.exports = router;
