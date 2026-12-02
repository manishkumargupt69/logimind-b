const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData,
} = require('../../../../shared/helpers/masterCreator')({ table: 'FLT_Happy_Download_Master' });

/**
 * @swagger
 * components:
 *   schemas:
 *     HappyDownloadMasterCreate:
 *       type: object
 *       properties:
 *         userId:
 *           type: string
 *         firstName:
 *           type: string
 *         middleName:
 *           type: string
 *         lastName:
 *           type: string
 *         emailId:
 *           type: string
 *           format: email
 *         mobileNumber:
 *           type: string
 *         walletId:
 *           type: string
 *         balance:
 *           type: number
 *         walletType:
 *           type: string
 *         ifsc:
 *           type: string
 *         bankAccountNumber:
 *           type: string
 *         userCardKitId:
 *           type: string
 *         vehicleNo:
 *           type: string
 *         phoneNumber:
 *           type: string
 *       example:
 *         userId: "USR-001"
 *         firstName: "Rahul"
 *         middleName: "Kumar"
 *         lastName: "Sharma"
 *         emailId: "rahul.sharma@example.com"
 *         mobileNumber: "9876543210"
 *         walletId: "WLT-12345"
 *         balance: 5000.00
 *         walletType: "Prepaid"
 *         ifsc: "HDFC0001234"
 *         bankAccountNumber: "12345678901234"
 *         userCardKitId: "KIT-98765"
 *         vehicleNo: "MH12AB1234"
 *         phoneNumber: "9876543210"
 *     HappyDownloadMaster:
 *       allOf:
 *         - $ref: '#/components/schemas/HappyDownloadMasterCreate'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             clientId:
 *               type: integer
 *             companyId:
 *               type: string
 *             createdBy:
 *               type: string
 *             createdById:
 *               type: string
 *             createdByRole:
 *               type: string
 *             createdAt:
 *               type: string
 *               format: date-time
 *             updateBy:
 *               type: string
 *             updateAt:
 *               type: string
 *               format: date-time
 *             deleted:
 *               type: boolean
 *
 * tags:
 *   - name: Happy Download Master
 *     description: Happy Download Master CRUD APIs
 *
 * /happyDownloadMaster/search-happyDownloadMaster:
 *   post:
 *     summary: Search happy download master records
 *     tags: [Happy Download Master]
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
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *             example:
 *               page: 1
 *               limit: 50
 *     responses:
 *       200:
 *         description: Happy download master list fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/HappyDownloadMaster'
 *                 total:
 *                   type: integer
 *
 * /happyDownloadMaster/details-happyDownloadMaster/{id}:
 *   post:
 *     summary: Get happy download master record by ID
 *     tags: [Happy Download Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Happy download master record fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HappyDownloadMaster'
 *
 * /happyDownloadMaster/add-happyDownloadMaster:
 *   post:
 *     summary: Create a new happy download master record
 *     tags: [Happy Download Master]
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
 *             $ref: '#/components/schemas/HappyDownloadMasterCreate'
 *     responses:
 *       201:
 *         description: Happy download master record created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HappyDownloadMaster'
 *
 * /happyDownloadMaster/update-happyDownloadMaster/{id}:
 *   put:
 *     summary: Update a happy download master record
 *     tags: [Happy Download Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HappyDownloadMasterCreate'
 *     responses:
 *       200:
 *         description: Happy download master record updated successfully
 *
 * /happyDownloadMaster/delete-happyDownloadMaster/{id}:
 *   delete:
 *     summary: Soft delete a happy download master record
 *     tags: [Happy Download Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: false
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Happy download master record deleted successfully
 */

router.all('*', authService.validate);

router.post('/search-happyDownloadMaster', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-happyDownloadMaster/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-happyDownloadMaster', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});

router.put('/update-happyDownloadMaster/:id', (req, res, next) => {
    if (req.body.id) delete req.body.id;
    req.body.companyId = req.headers['company'];
    return requestHandler(updateData)(req, res, next);
});

router.delete('/delete-happyDownloadMaster/:id?', requestHandler(softDeleteData));

module.exports = router;
