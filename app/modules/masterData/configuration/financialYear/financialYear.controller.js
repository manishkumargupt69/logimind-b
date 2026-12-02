const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CFG_FinancialYear'});

/**
 * @swagger
 * components:
 *   schemas:
 *     FinancialYear:
 *       type: object
 *       required:
 *         - code
 *         - label
 *         - startDate
 *         - endDate
 *         - isActive
 *       properties:
 *         id:
 *           type: string
 *           description: Unique identifier (UUID)
 *         code:
 *           type: string
 *           description: Unique code for the financial year (e.g., "2024-25")
 *         label:
 *           type: string
 *           description: Display label (e.g., "FY 2024-25")
 *         startDate:
 *           type: string
 *           format: date
 *           description: Start date of the financial year
 *         endDate:
 *           type: string
 *           format: date
 *           description: End date of the financial year
 *         isActive:
 *           type: boolean
 *       example:
 *         id: "uuid-123"
 *         code: "2024-25"
 *         label: "FY 2024-25"
 *         startDate: "2024-04-01"
 *         endDate: "2025-03-31"
 *         isActive: true
 *     FinancialYearCreate:
 *       type: object
 *       required:
 *         - code
 *         - label
 *         - startDate
 *         - endDate
 *         - isActive
 *       properties:
 *         code:
 *           type: string
 *         label:
 *           type: string
 *         startDate:
 *           type: string
 *           format: date
 *         endDate:
 *           type: string
 *           format: date
 *         isActive:
 *           type: boolean
 *     FinancialYearUpdate:
 *       type: object
 *       required:
 *         - code
 *         - label
 *         - startDate
 *         - endDate
 *         - isActive
 *       properties:
 *         code:
 *           type: string
 *         label:
 *           type: string
 *         startDate:
 *           type: string
 *           format: date
 *         endDate:
 *           type: string
 *           format: date
 *         isActive:
 *           type: boolean
 */

/**
 * @swagger
 * tags:
 *   name: FinancialYear
 *   description: Financial Year management APIs
 */

/**
 * @swagger
 * paths:
 *   /financialYear/search-financialYear:
 *     post:
 *       summary: Get all financial years
 *       tags: [FinancialYear]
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
 *                     name: "Karnataka"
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
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of financial years
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/FinancialYear'

 *   /financialYear/details-financialYear/{id}:
 *     get:
 *       summary: Get financial year by code
 *       tags: [FinancialYear]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: code
 *           in: path
 *           required: true
 *           description: Financial year code (e.g., "2024-25")
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Financial year details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/FinancialYear'

 *   /financialYear/add-financialYear:
 *     post:
 *       summary: Add a new financial year
 *       tags: [FinancialYear]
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
 *               $ref: '#/components/schemas/FinancialYearCreate'
 *       responses:
 *         201:
 *           description: Financial year created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/FinancialYear'

 *   /financialYear/update-financialYear/{id}:
 *     put:
 *       summary: Update financial year by code
 *       tags: [FinancialYear]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: code
 *           in: path
 *           required: true
 *           description: Financial year code to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FinancialYearUpdate'
 *       responses:
 *         200:
 *           description: Financial year updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/FinancialYear'

 *   /financialYear/delete-financialYear/{id}:
 *     delete:
 *       summary: Soft delete financial year by code
 *       tags: [FinancialYear]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: code
 *           in: path
 *           required: false
 *           description: Financial year code to delete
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
 *           description: Financial year deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FinancialYear'
 */


router.all('*',authService.validate);

router.post('/search-financialYear' ,   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-financialYear/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-financialYear', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(addData)(req, res, next);
});

router.put('/update-financialYear/:id',requestHandler(updateData));

router.delete('/delete-financialYear/:id?',requestHandler(softDeleteData));


module.exports = router;

