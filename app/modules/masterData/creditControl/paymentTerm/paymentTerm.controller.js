const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table: 'MST_CC_PaymentTerm'});


/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     PaymentTermBase:
 *       type: object
 *       required:
 *         - name
 *         - description
 *         - days
 *         - isActive
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         days:
 *           type: integer
 *         isActive:
 *           type: boolean
 *       example:
 *         id: 1
 *         name: "Net 30"
 *         description: "Payment due within 30 days of invoice date"
 *         days: 30
 *         isActive: true
 *
 *     PaymentTermCreate:
 *       type: object
 *       required:
 *         - name
 *         - description
 *         - days
 *         - isActive
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         days:
 *           type: integer
 *         isActive:
 *           type: boolean
 *       example:
 *         name: "Net 45"
 *         description: "Payment due within 45 days of invoice date"
 *         days: 45
 *         isActive: true
 *
 *     PaymentTermUpdate:
 *       type: object
 *       required:
 *         - name
 *         - description
 *         - days
 *         - isActive
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         days:
 *           type: integer
 *         isActive:
 *           type: boolean
 *       example:
 *         name: "Net 60"
 *         description: "Payment due within 60 days of invoice date"
 *         days: 60
 *         isActive: false
 */

/**
 * @swagger
 * tags:
 *   name: PaymentTerm
 *   description: PaymentTerm management
 */

/**
 * @swagger
 * paths:
 *   /paymentTerm/search-paymentTerm:
 *     post:
 *       summary: Get all payment terms
 *       tags: [PaymentTerm]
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
 *                     name: "Net 30"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     paymentTerm: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of payment terms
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
 *                       $ref: '#/components/schemas/PaymentTermBase'
 *         401:
 *           description: Unauthorized
 *
 *   /paymentTerm/details-paymentTerm/{id}:
 *     post:
 *       summary: Get payment term by ID
 *       tags: [PaymentTerm]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: PaymentTerm ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Payment term details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PaymentTermBase'
 *         401:
 *           description: Unauthorized
 *
 *   /paymentTerm/add-paymentTerm:
 *     post:
 *       summary: Add a new payment term
 *       tags: [PaymentTerm]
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
 *               $ref: '#/components/schemas/PaymentTermCreate'
 *       responses:
 *         201:
 *           description: Payment term created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PaymentTermBase'
 *         401:
 *           description: Unauthorized
 *
 *   /paymentTerm/update-paymentTerm/{id}:
 *     put:
 *       summary: Update payment term by ID
 *       tags: [PaymentTerm]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: PaymentTerm ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaymentTermUpdate'
 *       responses:
 *         200:
 *           description: Payment term updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PaymentTermBase'
 *         401:
 *           description: Unauthorized
 *
 *   /paymentTerm/delete-paymentTerm/{id}:
 *     delete:
 *       summary: Soft delete payment term by ID
 *       tags: [PaymentTerm]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: PaymentTerm ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Payment term deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *         401:
 *           description: Unauthorized
 */


router.all('*', authService.validate);

router.post('/search-paymentTerm',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-paymentTerm/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-paymentTerm', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});

router.put('/update-paymentTerm/:id', requestHandler(updateData));

router.delete('/delete-paymentTerm/:id?', requestHandler(softDeleteData));

module.exports = router;
