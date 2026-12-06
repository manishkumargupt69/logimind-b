const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_INV_Item'});


/**
 * @swagger
 * components:
 *   schemas:
 *     ItemBase:
 *       type: object
 *       properties:
 *         itemCode:
 *           type: string
 *         itemName:
 *           type: string
 *         goodsServiceId:
 *           type: string
 *         itemTypeId:
 *           type: string
 *         purposeId:
 *           type: string
 *           nullable: true
 *         returnable:
 *           type: boolean
 *           default: false
 *         partModel:
 *           type: string
 *           nullable: true
 *         oemid:
 *           type: string
 *           nullable: true
 *         ghu:
 *           type: boolean
 *         workGroupId:
 *           type: string
 *         workSubGroupId:
 *           type: string
 *         usedInItemCode:
 *           type: string
 *           nullable: true
 *         defaultFitmentPos:
 *           type: string
 *           nullable: true
 *         afterUse:
 *           type: string
 *           nullable: true
 *         itemGroupId:
 *           type: string
 *         itemSubGroupId:
 *           type: string
 *           nullable: true
 *         hsnSacCode:
 *           type: string
 *           nullable: true
 *         invTrackingMethodId:
 *           type: string
 *         minStockLevel:
 *           type: integer
 *           nullable: true
 *         maxStockLevel:
 *           type: integer
 *           nullable: true
 *         reorderLevel:
 *           type: integer
 *           nullable: true
 *         reorderQty:
 *           type: integer
 *           nullable: true
 *         leadTime:
 *           type: integer
 *           nullable: true
 *         defaultLocation:
 *           type: string
 *           nullable: true
 *         safetyStock:
 *           type: integer
 *           nullable: true
 *         purchasePrice:
 *           type: number
 *           format: float
 *           nullable: true
 *         accountId:
 *           type: string
 *           nullable: true
 *           description: Selected account ledger
 *         vendorPartCode:
 *           type: string
 *           nullable: true
 *         vendorLeadTime:
 *           type: integer
 *           nullable: true
 *         moq:
 *           type: integer
 *           nullable: true
 *         warrantyPeriod:
 *           type: integer
 *           nullable: true
 *         uomId:
 *           type: string
 *           nullable: true
 *         assetTypeId:
 *           type: string
 *           nullable: true
 *         assetId:
 *           type: string
 *           nullable: true
 *         serialNumber:
 *           type: string
 *           nullable: true
 *         depreciationMethod:
 *           type: string
 *           nullable: true
 *         expectedLife:
 *           type: integer
 *           nullable: true
 *         fsnCategoryId:
 *           type: string
 *         abcCategoryId:
 *           type: string
 *           nullable: true
 *         fsn_abc:
 *           type: string
 *           nullable: true
 *       example:
 *         itemCode: "BPK001"
 *         itemName: "Brake Pad"
 *         goodsServiceId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         itemTypeId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         purposeId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         partModel: "BP-X200"
 *         oemid: "ea47d7d4-494d-4d95-b63d-1eacfe41e18d"
 *         ghu: true
 *         workGroupId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         workSubGroupId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         usedInItemCode: "VEH123"
 *         defaultFitmentPos: "Front Left"
 *         afterUse: "Scrap"
 *         itemGroupId: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *         itemSubGroupId: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *         hsnSacCode: "HSN1234"
 *         invTrackingMethodId: "24469629-76b8-4461-a9ca-08fd3ac7abf3"
 *         minStockLevel: 10
 *         maxStockLevel: 100
 *         reorderLevel: 20
 *         reorderQty: 50
 *         leadTime: 5
 *         defaultLocation: "Warehouse A"
 *         safetyStock: 15
 *         purchasePrice: 250.75
 *         accountId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         vendorPartCode: "VP123"
 *         vendorLeadTime: 7
 *         moq: 5
 *         warrantyPeriod: 12
 *         uomId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         assetTypeId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *         assetId: "ASSET123"
 *         serialNumber: "SN001"
 *         depreciationMethod: "Straight Line"
 *         expectedLife: 365
 *         fsnCategoryId: "26ce8bfc-b2c9-41dd-ad3f-dd937fe74dcf"
 *
 *     ItemCreate:
 *       type: object
 *       required:
 *         - itemCode
 *         - itemName
 *         - goodsServiceId
 *         - itemTypeId
 *         - workGroupId
 *         - workSubGroupId
 *         - itemGroupId
 *         - itemSubGroupId
 *         - invTrackingMethodId
 *         - fsnCategoryId
 *       allOf:
 *         - $ref: '#/components/schemas/ItemBase'
 *
 *     ItemUpdate:
 *       type: object
 *       allOf:
 *         - $ref: '#/components/schemas/ItemBase'
 */

/**
 * @swagger
 * tags:
 *   - name: ItemList
 *     description: ItemList management
 */

/**
 * @swagger
 * paths:
 *   /item/search-item:
 *     post:
 *       summary: Get all items
 *       tags: [ItemList]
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
 *           description: List of items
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
 *                       $ref: '#/components/schemas/ItemBase'
 *         401:
 *           description: Unauthorized
 *
 *   /item/details-item/{id}:
 *     post:
 *       summary: Get item by ID
 *       tags: [ItemList]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Item ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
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
 *           description: item details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemBase'
 *         401:
 *           description: Unauthorized
 *
 *   /item/add-item:
 *     post:
 *       summary: Add a new item
 *       tags: [ItemList]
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
 *               $ref: '#/components/schemas/ItemCreate'
 *       responses:
 *         201:
 *           description: Item created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemBase'
 *         401:
 *           description: Unauthorized
 *
 *   /item/update-item/{id}:
 *     put:
 *       summary: Update item by ID
 *       tags: [ItemList]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Item ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ItemUpdate'
 *       responses:
 *         200:
 *           description: Item updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemBase'
 *         401:
 *           description: Unauthorized
 *
 *   /item/delete-item/{id}:
 *     delete:
 *       summary: Soft delete item by ID
 *       tags: [ItemList]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Item ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Item deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ItemBase'
 *         401:
 *           description: Unauthorized
 */

router.all('*',authService.validate);

router.post('/search-item' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-item/:id' ,    (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-item', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-item/:id',requestHandler(updateData));

router.delete('/delete-item/:id?',requestHandler(softDeleteData));

module.exports = router;
