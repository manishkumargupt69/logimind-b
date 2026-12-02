const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CC_Customer_Group'})

/**
 * @swagger
 * components:
 *   schemas:
 *     CustomerGroupBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         customerGroup:
 *           type: string
 *         description:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "3c5c8a08-77a2-4bdf-b8e0-6f3e92f94f45"
 *         customerGroup: "Premium"
 *         description: "Premium tier customers"
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "Super Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: null
 *         updateAt: null
 *
 *     CustomerGroupCreate:
 *       type: object
 *       required:
 *         - customerGroup
 *       properties:
 *         customerGroup:
 *           type: string
 *         description:
 *           type: string
 *       example:
 *         customerGroup: "Premium"
 *         description: "Premium tier customers"
 *
 *     CustomerGroupUpdate:
 *       type: object
 *       properties:
 *         customerGroup:
 *           type: string
 *         description:
 *           type: string
 *       example:
 *         customerGroup: "Premium Updated"
 *         description: "Updated description"
 */

/**
 * @swagger
 * tags:
 *   name: CustomerGroup
 *   description: Customer Group Master management
 */

/**
 * @swagger
 * paths:
 *   /customerGroup/search-customerGroup:
 *     post:
 *       summary: Get all customer groups with pagination, filter and search
 *       tags: [CustomerGroup]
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
 *                   example:
 *                     customerGroup: "Premium"
 *                 filters:
 *                   type: object
 *                   example:
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *       responses:
 *         200:
 *           description: List of customer groups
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
 *                       $ref: '#/components/schemas/CustomerGroupBase'
 *
 *   /customerGroup/details-customerGroup/{id}:
 *     post:
 *       summary: Get customer group by ID
 *       tags: [CustomerGroup]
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
 *       responses:
 *         200:
 *           description: CustomerGroup details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CustomerGroupBase'
 *
 *   /customerGroup/add-customerGroup:
 *     post:
 *       summary: Add a new customer group
 *       tags: [CustomerGroup]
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
 *               $ref: '#/components/schemas/CustomerGroupCreate'
 *       responses:
 *         201:
 *           description: CustomerGroup created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CustomerGroupBase'
 *
 *   /customerGroup/update-customerGroup/{id}:
 *     put:
 *       summary: Update customer group by ID
 *       tags: [CustomerGroup]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CustomerGroupUpdate'
 *       responses:
 *         200:
 *           description: CustomerGroup updated successfully
 *
 *   /customerGroup/delete-customerGroup/{id}:
 *     delete:
 *       summary: Soft delete customer group by ID
 *       tags: [CustomerGroup]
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
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: CustomerGroup deleted successfully
 */

router.all('*', authService.validate);

router.post('/search-customerGroup', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    if (req.body?.search?.group && !req.body.search.customerGroup) {
        req.body.search.customerGroup = req.body.search.group;
        delete req.body.search.group;
    }
    if (req.body?.filters?.group && !req.body.filters.customerGroup) {
        req.body.filters.customerGroup = req.body.filters.group;
        delete req.body.filters.group;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-customerGroup/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-customerGroup', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    if (!req.body.customerGroup && req.body.group) {
        req.body.customerGroup = req.body.group;
    }
    delete req.body.group;
    return requestHandler(addData)(req, res, next);
});

router.put('/update-customerGroup/:id', (req, res, next) => {
    if (!req.body.customerGroup && req.body.group) {
        req.body.customerGroup = req.body.group;
    }
    delete req.body.group;
    return requestHandler(updateData)(req, res, next);
});

router.delete('/delete-customerGroup/:id?', requestHandler(softDeleteData));

module.exports = router;