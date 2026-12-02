const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_INV_Store'});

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
 *     Store:
 *       type: object
 *       required:
 *         - storeName
 *         - locationId
 *         - contactPersonId
 *         - purpose
 *         - statusId
 *       properties:
 *         storeName:
 *           type: string
 *         locationId:
 *           type: string
 *         contactPersonId:
 *           type: string
 *         purpose:
 *           type: string
 *         statusId:
 *           type: string
 *       example:
 *         storeName: "TEST"
 *         locationId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         contactPersonId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         purpose: "TEST"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *     StoreCreate:
 *       type: object
 *       required:
 *         - storeName
 *         - locationId
 *         - contactPersonId
 *         - purpose
 *         - statusId
 *       properties:
 *         storeName:
 *           type: string
 *         locationId:
 *           type: string
 *         contactPersonId:
 *           type: string
 *         purpose:
 *           type: string
 *         statusId:
 *           type: string
 *       example:
 *         storeName: "TEST"
 *         locationId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         contactPersonId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         purpose: "TEST"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *     StoreUpdate:
 *       type: object
 *       required:
 *         - storeName
 *         - locationId
 *         - contactPersonId
 *         - purpose
 *         - statusId
 *       properties:
 *         storeName:
 *           type: string
 *         locationId:
 *           type: string
 *         contactPersonId:
 *           type: string
 *         purpose:
 *           type: string
 *         statusId:
 *           type: object
 *           properties:
 *             connect:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *       example:
 *         storeName: "TEST"
 *         locationId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         contactPersonId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         purpose: "TEST"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 */

/**
 * @swagger
 * tags:
 *   name: Store
 *   description: Store management APIs
 */

/**
 * @swagger
 * paths:
 *   /store/search-store:
 *     post:
 *       summary: Get all languages
 *       tags: [Store]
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
 *           description: List of all store
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/Store'
 *
 *   /store/details-store/{id}:
 *     post:
 *       summary: Get store by code
 *       tags: [Store]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: store id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: store details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Store'
 *
 *   /store/add-store:
 *     post:
 *       summary: Add a new store
 *       tags: [Store]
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
 *               $ref: '#/components/schemas/StoreCreate'
 *       responses:
 *         201:
 *           description: store created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Store'
 *
 *   /store/update-store/{id}:
 *     put:
 *       summary: Update an existing store by code
 *       tags: [Store]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: store id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StoreUpdate'
 *       responses:
 *         200:
 *           description: store updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Store'
 *
 *   /store/delete-store/{id}:
 *     delete:
 *       summary: Soft delete a store by code
 *       tags: [Store]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: store id to delete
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
 *           description: store deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Store'
 */

router.all('*',authService.validate);

router.post('/search-store' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-store/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-store', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-store/:id',requestHandler(updateData));

router.delete('/delete-store/:id?',requestHandler(softDeleteData));


module.exports = router;
