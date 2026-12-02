const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_ACT_AccountGroup' });

/**
 * @swagger
 * components:
 *   schemas:
 *     AccountGroup:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         accountHeadId:
 *           type: string
 *         groupCode:
 *           type: string
 *         groupName:
 *           type: string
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
 *         id: "b2c3d4e5-6789-01ab-cdef-2345678901bc"
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         groupCode: "GRP-001"
 *         groupName: "Current Assets"
 *         isActive: true
 *         clientId: 100
 *         createdByRole: "admin"
 *         createdById: "user-123"
 *         createdBy: "System Admin"
 *         createdAt: "2025-09-01T10:00:00Z"
 *         updateBy: "user-456"
 *         updateAt: "2025-09-05T14:30:00Z"
 *     AccountGroupCreate:
 *       type: object
 *       required:
 *         - accountHeadId
 *         - groupCode
 *         - groupName
 *       properties:
 *         accountHeadId:
 *           type: string
 *         groupCode:
 *           type: string
 *         groupName:
 *           type: string
 *       example:
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         groupCode: "GRP-002"
 *         groupName: "Fixed Assets"
 *     AccountGroupUpdate:
 *       type: object
 *       properties:
 *         groupCode:
 *           type: string
 *         groupName:
 *           type: string
 *         isActive:
 *           type: boolean
 *       example:
 *         groupCode: "GRP-003"
 *         groupName: "Updated Group"
 *         isActive: false
 */

/**
 * @swagger
 * tags:
 *   - name: AccountGroup
 *     description: Account Group management APIs
 */

/**
 * @swagger
 * /accountGroup/search-account-group:
 *   post:
 *     summary: Get all account groups
 *     tags: [AccountGroup]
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
 *                   groupName: "Current Assets"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   clientId: 101
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *     responses:
 *       200:
 *         description: List of account groups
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
 *                     $ref: '#/components/schemas/AccountGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountGroup/details-account-group/{id}:
 *   post:
 *     summary: Get account group by ID
 *     tags: [AccountGroup]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Group ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Account group details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountGroup/add-account-group:
 *   post:
 *     summary: Add a new account group
 *     tags: [AccountGroup]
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
 *             $ref: '#/components/schemas/AccountGroupCreate'
 *     responses:
 *       201:
 *         description: Account group created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountGroup/update-account-group/{id}:
 *   put:
 *     summary: Update account group by ID
 *     tags: [AccountGroup]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Account Group ID
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AccountGroupUpdate'
 *     responses:
 *       200:
 *         description: Account group updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/AccountGroup'
 *       401:
 *         description: Unauthorized
 *
 * /accountGroup/delete-account-group/{id}:
 *   delete:
 *     summary: Soft delete account group by ID
 *     tags: [AccountGroup]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: false
 *         description: Account Group ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *         description: Account group deleted successfully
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
 *                   example: Account group deleted
 *       401:
 *         description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-account-group', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-account-group/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-account-group', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});

router.put('/update-account-group/:id', requestHandler(updateData));

router.delete('/delete-account-group/:id?', requestHandler(softDeleteData));

module.exports = router;
