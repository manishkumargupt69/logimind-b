const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_INV_Item_Sub_Group'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ItemSubGroupBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of the item sub group
 *         itemSubGroupName:
 *           type: string
 *           description: Unique name of the item sub group
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to ItemGroup
 *         itemGroupName:
 *           type: string
 *           description: Display name of linked ItemGroup
 *         department:
 *           type: string
 *           description: Department inherited from ItemGroup
 *         ledgerAccount:
 *           type: string
 *           description: Selected ledger account
 *         isActive:
 *           type: boolean
 *           description: Active / Inactive status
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
 *         id: "6f1a67d0-40b5-4f98-9d63-91b4a7f788b0"
 *         itemSubGroupCode: "ISG-001"
 *         itemSubGroupName: "Mobile Phones"
 *         itemGroupId: "3c5c8a08-77a2-4bdf-b8e0-6f3e92f94f45"
 *         itemGroupName: "Electronics"
 *         department: "Inventory"
 *         ledgerAccount: "Ledger-101"
 *         isActive: true
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "Super Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-01-05T12:00:00Z"
 *
 *     ItemSubGroupCreate:
 *       type: object
 *       required:
 *         - itemSubGroupName
 *         - itemGroupId
 *       properties:
 *         itemSubGroupCode:
 *           type: string
 *         itemSubGroupName:
 *           type: string
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *         ledgerAccount:
 *           type: string
 *         clientId:
 *           type: integer
 *       example:
 *         itemSubGroupName: "Mobile Phones"
 *         itemGroupId: "3c5c8a08-77a2-4bdf-b8e0-6f3e92f94f45"
 *
 *     ItemSubGroupUpdate:
 *       type: object
 *       properties:
 *         itemSubGroupName:
 *           type: string
 *         ledgerAccount:
 *           type: string
 *         isActive:
 *           type: boolean
 *       example:
 *         itemSubGroupName: "Smartphones"
 *         ledgerAccount: "Ledger-202"
 *         isActive: true
 */

/**
 * @swagger
 * tags:
 *   name: ItemSubGroup
 *   description: Item Sub Group Master management
 */

/**
 * @swagger
 * paths:
 *   /itemSubGroup/search-itemSubGroup:
 *     post:
 *       summary: Get all item sub groups with pagination, filter and search
 *       tags: [ItemSubGroup]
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
 *                     itemSubGroupName: "Mobile Phones"
 *                 filters:
 *                   type: object
 *                   example:
 *                     isActive: true
 *       responses:
 *         200:
 *           description: List of item sub groups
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
 *                       $ref: '#/components/schemas/ItemSubGroupBase'
 *
 *   /itemSubGroup/details-itemSubGroup/{id}:
 *     post:
 *       summary: Get item sub group by ID
 *       tags: [ItemSubGroup]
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
 *           description: ItemSubGroup ID
 *       responses:
 *         200:
 *           description: ItemSubGroup details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemSubGroupBase'
 *
 *   /itemSubGroup/add-itemSubGroup:
 *     post:
 *       summary: Add a new item sub group
 *       tags: [ItemSubGroup]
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
 *               $ref: '#/components/schemas/ItemSubGroupCreate'
 *       responses:
 *         201:
 *           description: ItemSubGroup created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemSubGroupBase'
 *
 *   /itemSubGroup/update-itemSubGroup/{id}:
 *     put:
 *       summary: Update item sub group by ID
 *       tags: [ItemSubGroup]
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
 *           description: ItemSubGroup ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ItemSubGroupUpdate'
 *       responses:
 *         200:
 *           description: ItemSubGroup updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemSubGroupBase'
 *
 *   /itemSubGroup/delete-itemSubGroup/{id}:
 *     delete:
 *       summary: Soft delete item sub group by ID
 *       tags: [ItemSubGroup]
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
 *           description: ItemSubGroup ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: ItemSubGroup deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 */

router.all('*',authService.validate);

router.post('/search-itemSubGroup' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-itemSubGroup/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-itemSubGroup', (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can create Item Sub Groups");
    }
    req.body.clientId = 1000;
    req.body.companyId = null;
    return requestHandler(addData)(req, res, next);
});

router.put('/update-itemSubGroup/:id', (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can update Item Sub Groups");
    }
    req.body.clientId = 1000;
    req.body.companyId = null;
    return requestHandler(updateData)(req, res, next);
});

router.delete('/delete-itemSubGroup/:id?', (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can delete Item Sub Groups");
    }
    return requestHandler(softDeleteData)(req, res, next);
});

module.exports = router;

