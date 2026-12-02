const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_INV_HsnCode'})

const normalizeHsnCodeSearchFilters = (body = {}) => {
    const filters = body.filters;
    const hsnSacCodeFilter = filters?.hsnSacCode;

    if (!hsnSacCodeFilter || typeof hsnSacCodeFilter !== 'object' || Array.isArray(hsnSacCodeFilter)) {
        return;
    }

    const keyword = hsnSacCodeFilter.contains;
    if (keyword === undefined || keyword === null || String(keyword).trim() === '') {
        return;
    }

    const { contains, ...remainingHsnSacCodeFilter } = hsnSacCodeFilter;

    body.filters = { ...filters };
    if (Object.keys(remainingHsnSacCodeFilter).length) {
        body.filters.hsnSacCode = remainingHsnSacCodeFilter;
    } else {
        delete body.filters.hsnSacCode;
    }

    body._rawWhere = {
        ...(body._rawWhere || {}),
        OR: [
            ...((body._rawWhere && Array.isArray(body._rawWhere.OR)) ? body._rawWhere.OR : []),
            { hsnSacCode: { contains: String(contains).trim(), mode: 'insensitive' } },
            { description: { contains: String(contains).trim(), mode: 'insensitive' } }
        ]
    };
};

/**
 * @swagger
 * components:
 *   schemas:
 *     HSNCodeBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           description: Unique identifier (UUID)
 *         hsnSacCode:
 *           type: string
 *           description: HSN or SAC Code
 *         description:
 *           type: string
 *           description: Description of the code
 *         gstRate:
 *           type: integer
 *           description: GST rate (5, 12, 18, 28)
 *         isActive:
 *           type: boolean
 *           description: Status of the record
 *         clientId:
 *           type: integer
 *           description: Client ID
 *         createdBy:
 *           type: string
 *           description: User who created the record
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Creation timestamp
 *         updatedBy:
 *           type: string
 *           description: User who updated the record
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Last update timestamp
 *       example:
 *         id: "c10af3c4-3b22-4b98-8b28-0afcc11f82b9"
 *         hsnSacCode: "85044030"
 *         description: "Power supply units"
 *         gstRate: 18
 *         isActive: true
 *         clientId: 1000
 *         createdBy: "Admin"
 *         createdAt: "2024-01-01T00:00:00Z"
 *         updatedBy: "Admin"
 *         updatedAt: "2024-01-02T12:00:00Z"
 *
 *
 *     HSNCodeCreate:
 *       type: object
 *       required:
 *         - hsnSacCode
 *         - gstRate
 *       properties:
 *         hsnSacCode:
 *           type: string
 *           description: HSN or SAC code
 *         description:
 *           type: string
 *           description: Description
 *         gstRate:
 *           type: integer
 *           description: GST rate
 *       example:
 *         hsnSacCode: "85044030"
 *         description: "Power supply units"
 *         gstRate: 18
 *
 *     HSNCodeUpdate:
 *       type: object
 *       properties:
 *         hsnSacCode:
 *           type: string
 *         description:
 *           type: string
 *         gstRate:
 *           type: integer
 *         isActive:
 *           type: boolean
 *       example:
 *         hsnSacCode: "85044030"
 *         description: "Updated description"
 *         gstRate: 18
 *         isActive: true
 */

/**
 * @swagger
 * tags:
 *   name: HSNCode
 *   description: HSN / SAC Code Management
 */

/**
 * @swagger
 * paths:
 *   /hsnCode/search-hsnCode:
 *     post:
 *       summary: Get all HSN / SAC codes
 *       tags: [HSNCode]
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
 *       responses:
 *         200:
 *           description: List of HSN codes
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
 *                       $ref: '#/components/schemas/HSNCodeBase'
 *
 *
 *   /hsnCode/details-hsnCode/{id}:
 *     post:
 *       summary: Get HSN Code details by ID
 *       tags: [HSNCode]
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
 *       responses:
 *         200:
 *           description: HSN Code details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/HSNCodeBase'
 *
 *
 *   /hsnCode/add-hsnCode:
 *     post:
 *       summary: Add a new HSN Code
 *       tags: [HSNCode]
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
 *               $ref: '#/components/schemas/HSNCodeCreate'
 *       responses:
 *         201:
 *           description: HSN Code created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/HSNCodeBase'
 *
 *
 *   /hsnCode/update-hsnCode/{id}:
 *     put:
 *       summary: Update HSN Code by ID
 *       tags: [HSNCode]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HSNCodeUpdate'
 *       responses:
 *         200:
 *           description: HSN Code updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/HSNCodeBase'
 *
 *
 *   /hsnCode/delete-hsnCode/{id}:
 *     delete:
 *       summary: Soft delete HSN Code by ID
 *       tags: [HSNCode]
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
 *           description: HSN Code deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/HSNCodeBase'
 */


router.all('*',authService.validate);

router.post('/search-hsnCode' ,   (req, res, next) => {
    normalizeHsnCodeSearchFilters(req.body);
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-hsnCode/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-hsnCode', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(addData)(req, res, next);
});

router.put('/update-hsnCode/:id',requestHandler(updateData));

router.delete('/delete-hsnCode/:id?',requestHandler(softDeleteData));

module.exports = router;

