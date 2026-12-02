const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_ACT_AccountSubGroup' });

/**
 * @swagger
 * components:
 *   schemas:
 *     AccountSubGroup:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         accountHeadId:
 *           type: string
 *         accountGroupId:
 *           type: string
 *         subGroupName:
 *           type: string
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
 *         id: "c3d4e5f6-7890-12ab-cdef-3456789012cd"
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         accountGroupId: "b2c3d4e5-6789-01ab-cdef-2345678901bc"
 *         subGroupName: "Short Term Loans"
 *         clientId: 100
 *         createdByRole: "admin"
 *         createdById: "user-123"
 *         createdBy: "System Admin"
 *         createdAt: "2025-09-01T10:00:00Z"
 *         updateBy: "user-456"
 *         updateAt: "2025-09-05T14:30:00Z"
 *     AccountSubGroupCreate:
 *       type: object
 *       required:
 *         - accountHeadId
 *         - accountGroupId
 *         - subGroupName
 *       properties:
 *         accountHeadId:
 *           type: string
 *         accountGroupId:
 *           type: string
 *         subGroupName:
 *           type: string
 *       example:
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         accountGroupId: "b2c3d4e5-6789-01ab-cdef-2345678901bc"
 *         subGroupName: "Long Term Loans"
 *     AccountSubGroupUpdate:
 *       type: object
 *       properties:
 *         subGroupName:
 *           type: string
 *       example:
 *         subGroupName: "Updated Sub Group"
 */

/**
 * @swagger
 * tags:
 *   - name: AccountSubGroup
 *     description: Account Sub Group management APIs
 */

/**
 * @swagger
 * /accountSubGroup/search-account-sub-group:
 *   post:
 *     summary: Get all account sub groups
 *     tags: [AccountSubGroup]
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
 *                   subGroupName: "Short Term Loans"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   clientId: 101
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *     responses:
 *       200:
 *         description: List of account sub groups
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
 *                     $ref: '#/components/schemas/AccountSubGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountSubGroup/details-account-sub-group/{id}:
 *   post:
 *     summary: Get account sub group by ID
 *     tags: [AccountSubGroup]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Sub Group ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Account sub group details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountSubGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountSubGroup/add-account-sub-group:
 *   post:
 *     summary: Add a new account sub group
 *     tags: [AccountSubGroup]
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
 *             $ref: '#/components/schemas/AccountSubGroupCreate'
 *     responses:
 *       201:
 *         description: Account sub group created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountSubGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountSubGroup/update-account-sub-group/{id}:
 *   put:
 *     summary: Update account sub group by ID
 *     tags: [AccountSubGroup]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Sub Group ID
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AccountSubGroupUpdate'
 *     responses:
 *       200:
 *         description: Account sub group updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountSubGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountSubGroup/delete-account-sub-group/{id}:
 *   delete:
 *     summary: Soft delete account sub group by ID
 *     tags: [AccountSubGroup]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: false
 *         description: Account Sub Group ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *         description: Account sub group deleted successfully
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
 *                   example: Account sub group deleted
 *       401:
 *         description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-account-sub-group', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-account-sub-group/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-account-sub-group', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});


router.put('/update-account-sub-group/:id', requestHandler(updateData));
router.delete('/delete-account-sub-group/:id?', requestHandler(softDeleteData));

module.exports = router;
