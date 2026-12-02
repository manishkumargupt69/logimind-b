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
} = require("../../../../shared/helpers/masterCreator")({table:'MST_INV_Item_Group'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ItemGroupBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of the item group
 *         itemGroupName:
 *           type: string
 *           description: Unique name of the item group
 *         description:
 *           type: string
 *           description: Optional description of the item group
 *         department:
 *           type: string
 *           description: Department name
 *         isActive:
 *           type: boolean
 *           description: Active / Inactive status
 *         clientId:
 *           type: integer
 *           description: Client ID
 *         createdByRole:
 *           type: string
 *           description: Role of creator
 *         createdById:
 *           type: string
 *           description: User ID of creator
 *         createdBy:
 *           type: string
 *           description: Name of creator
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
 *         itemGroupName: "Electronics"
 *         description: "Electronic items group"
 *         department: "Inventory"
 *         isActive: true
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "Super Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-01-05T12:00:00Z"
 *
 *     ItemGroupCreate:
 *       type: object
 *       required:
 *         - itemGroupName
 *         - department
 *       properties:
 *         itemGroupCode:
 *           type: string
 *         itemGroupName:
 *           type: string
 *         description:
 *           type: string
 *         department:
 *           type: string
 *         clientId:
 *           type: integer
 *       example:
 *         itemGroupName: "Electronics"
 *         description: "Electronic items group"
 *         department: "Inventory"
 *     ItemGroupUpdate:
 *       type: object
 *       properties:
 *         itemGroupName:
 *           type: string
 *         description:
 *           type: string
 *         department:
 *           type: string
 *         isActive:
 *           type: boolean
 *       example:
 *         itemGroupName: "Electronics Updated"
 *         description: "Updated description"
 *         department: "Warehouse"
 *         isActive: false
 */

/**
 * @swagger
 * tags:
 *   name: ItemGroup
 *   description: Item Group Master management
 */

/**
 * @swagger
 * paths:
 *   /itemGroup/search-itemGroup:
 *     post:
 *       summary: Get all item groups with pagination, filter and search
 *       tags: [ItemGroup]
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
 *                     itemGroupName: "Electronics"
 *                 filters:
 *                   type: object
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *       responses:
 *         200:
 *           description: List of item groups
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
 *                       $ref: '#/components/schemas/ItemGroupBase'
 *
 *   /itemGroup/details-itemGroup/{id}:
 *     post:
 *       summary: Get item group by ID
 *       tags: [ItemGroup]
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
 *           description: ItemGroup ID
 *       responses:
 *         200:
 *           description: ItemGroup details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemGroupBase'
 *
 *   /itemGroup/add-itemGroup:
 *     post:
 *       summary: Add a new item group
 *       tags: [ItemGroup]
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
 *               $ref: '#/components/schemas/ItemGroupCreate'
 *       responses:
 *         201:
 *           description: ItemGroup created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemGroupBase'
 *
 *   /itemGroup/update-itemGroup/{id}:
 *     put:
 *       summary: Update item group by ID
 *       tags: [ItemGroup]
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
 *           description: ItemGroup ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ItemGroupUpdate'
 *       responses:
 *         200:
 *           description: ItemGroup updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemGroupBase'
 *
 *   /itemGroup/delete-itemGroup/{id}:
 *     delete:
 *       summary: Soft delete item group by ID
 *       tags: [ItemGroup]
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
 *           description: ItemGroup ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: ItemGroup deleted successfully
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

router.post('/search-itemGroup' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-itemGroup/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-itemGroup', (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can create Item Groups");
    }
    req.body.clientId = 1000;
    req.body.companyId = null;
    return requestHandler(addData)(req, res, next);
});

router.put('/update-itemGroup/:id', (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can update Item Groups");
    }
    req.body.clientId = 1000;
    req.body.companyId = null;
    return requestHandler(updateData)(req, res, next);
});

router.delete('/delete-itemGroup/:id?', (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can delete Item Groups");
    }
    return requestHandler(softDeleteData)(req, res, next);
});

module.exports = router;

