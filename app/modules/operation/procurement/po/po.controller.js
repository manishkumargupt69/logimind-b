const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const poService = require("./po.service");
const { validatePoPayload } = require("./po.validator");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     PurchaseOrder:
 *       type: object
 *       required:
 *         - poNumber
 *         - poDate
 *         - branchId
 *         - deliveryStoreId
 *         - vendorId
 *         - vendorCode
 *         - vendoraddress
 *         - itemNatureId
 *         - itemGroupId
 *         - itemSubGroupId
 *         - expectedDeliveryDate
 *         - actualDeliveryDate
 *         - paymentTermId
 *         - poAmount
 *         - paymentModeId
 *         - deliveryModeId
 *         - poStatusId
 *         - poPaymentStatusId
 *       properties:
 *         poNumber:
 *           type: string
 *           example: "PO-2025-00123"
 *         poDate:
 *           type: string
 *           format: date-time
 *           example: "2025-10-29T00:00:00.000Z"
 *         branchId:
 *           type: string
 *           format: uuid
 *           example: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         deliveryStoreId:
 *           type: string
 *           format: uuid
 *           example: "25ef4547-277a-4ca6-9483-9b4a290aff5b"
 *         vendorId:
 *           type: string
 *           format: uuid
 *           example: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         vendorCode:
 *           type: string
 *           example: "VEND-001"
 *         vendoraddress:
 *           type: string
 *           example: "S-3/09 ashok vihar"
 *         itemNatureId:
 *           type: string
 *           format: uuid
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *         actualDeliveryDate:
 *           type: string
 *           format: date-time
 *         paymentTermId:
 *           type: string
 *           format: uuid
 *         poAmount:
 *           type: number
 *           format: float
 *         paymentModeId:
 *           type: string
 *           format: uuid
 *         deliveryModeId:
 *           type: string
 *           format: uuid
 *         poStatusId:
 *           type: string
 *           format: uuid
 *         poPaymentStatusId:
 *           type: string
 *           format: uuid
 *         remarks:
 *           type: string
 *         PODetails:
 *           type: array
 *           description: Line items of the purchase order
 *           items:
 *             $ref: '#/components/schemas/PurchaseOrderLineItem'
 *       example:
 *         poNumber: "PO-2025-00123"
 *         poDate: "2025-10-29T00:00:00.000Z"
 *         branchId: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         deliveryStoreId: "25ef4547-277a-4ca6-9483-9b4a290aff5b"
 *         vendorId: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         vendorCode: "VEND-001"
 *         vendoraddress: "S-3/09 ashok vihar"
 *         itemNatureId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         itemGroupId: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *         itemSubGroupId: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *         expectedDeliveryDate: "2025-11-15T00:00:00.000Z"
 *         actualDeliveryDate: "2025-11-18T00:00:00.000Z"
 *         paymentTermId: "bfc0ea19-4dcc-488c-a27a-3d92f307aa47"
 *         poAmount: 25000.75
 *         paymentModeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         deliveryModeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         poStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         poPaymentStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         remarks: "Urgent order for warehouse restocking."
 *         PODetails:
 *           - srNumber: 1
 *             itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemCode: "AC001"
 *             itemName: "IFB Air Conditionars"
 *             hsnCode: "74081900"
 *             orderedQuantity: 100
 *             make: "Finolex"
 *             Uom: "Meter"
 *             unitRate: 100.5
 *             amountWithoutTax: 10050.0
 *             igst: 0.0
 *             cgst: 9.0
 *             sgst: 9.0
 *             totalAmount: 11859.0
 *             lineStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *             receivedQuantity: 100
 *           - srNumber: 2
 *             itemId: "c293b1d7-0e10-4dad-9542-b3dcfba52940"
 *             itemCode: "ITEM002"
 *             itemName: "PVC Insulation Tape"
 *             hsnCode: "39191010"
 *             orderedQuantity: 200
 *             make: "3M"
 *             Uom: "Roll"
 *             unitRate: 25.0
 *             amountWithoutTax: 5000.0
 *             igst: 0.0
 *             cgst: 9.0
 *             sgst: 9.0
 *             totalAmount: 5900.0
 *             lineStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *             receivedQuantity: 0
 *
 *     PurchaseOrderLineItem:
 *       type: object
 *       required:
 *         - srNumber
 *         - itemId
 *         - itemCode
 *         - itemName
 *         - hsnCode
 *         - orderedQuantity
 *         - make
 *         - Uom
 *         - unitRate
 *         - amountWithoutTax
 *         - cgst
 *         - sgst
 *         - totalAmount
 *         - lineStatusId
 *         - receivedQuantity
 *       properties:
 *         srNumber:
 *           type: integer
 *         itemId:
 *           type: string
 *           format: uuid
 *         itemCode:
 *           type: string
 *         itemName:
 *           type: string
 *         hsnCode:
 *           type: string
 *         orderedQuantity:
 *           type: number
 *         make:
 *           type: string
 *         Uom:
 *           type: string
 *         unitRate:
 *           type: number
 *           format: float
 *         amountWithoutTax:
 *           type: number
 *           format: float
 *         igst:
 *           type: number
 *           format: float
 *         cgst:
 *           type: number
 *           format: float
 *         sgst:
 *           type: number
 *           format: float
 *         totalAmount:
 *           type: number
 *           format: float
 *         lineStatusId:
 *           type: string
 *           format: uuid
 *         receivedQuantity:
 *           type: number
 *
 *     PurchaseOrderCreate:
 *       allOf:
 *         - $ref: '#/components/schemas/PurchaseOrder'
 *
 *     PurchaseOrderUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/PurchaseOrder'
 */

/**
 * @swagger
 * tags:
 *   name: Purchase Order
 *   description: Purchase Order management APIs
 */

/**
 * @swagger
 * paths:
 *   /po/search-po:
 *     post:
 *       summary: Get all Purchase Order
 *       tags: [Purchase Order]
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
 *                     createdAt: ["2025-09-01T15:30:00.000Z", "2025-09-01T15:30:00.000Z"]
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
 *           description: List of all Purchase Order
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/PurchaseOrder'
 *
 *   /po/details-po/{id}:
 *     post:
 *       summary: Get Purchase Order by code
 *       tags: [Purchase Order]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Purchase Order details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/PurchaseOrder'
 *
 *   /po/add-po:
 *     post:
 *       summary: Add a new Purchase Order
 *       tags: [Purchase Order]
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
 *               $ref: '#/components/schemas/PurchaseOrderCreate'
 *       responses:
 *         201:
 *           description: Purchase Order created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/PurchaseOrder'
 *
 *   /po/update-po/{id}:
 *     put:
 *       summary: Update an existing Purchase Order by code
 *       tags: [Purchase Order]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PurchaseOrderUpdate'
 *       responses:
 *         200:
 *           description: Purchase Order updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/PurchaseOrder'
 *
 *   /po/delete-po/{id}:
 *     delete:
 *       summary: Delete a Purchase Order by code
 *       tags: [Purchase Order]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Purchase Order id to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Purchase Order deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PurchaseOrder'    
 */

const {deleteData , fetchAllData , fetchById} = require("../../../../shared/helpers/masterCreator")({table: 'PRC_PO_Header'})
const { printPo } = require('./po.print');

router.all("*" , authService.validate);

router.post("/add-po" , requestHandler(async (req) => {
    const {body} = req;
    validatePoPayload(body);
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return poService.addPo(body)
}));

router.post('/search-po',  (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    req.body.branchId = req.headers['branch'];
    return requestHandler(fetchAllData)(req, res, next);
});

router.put('/update-po/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    validatePoPayload(body);
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.clientId = req.user.clientId;
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    return poService.updatePo(body,id)
}));

router.post('/details-po/:id', (req, res, next) => {
    if (req.body.print === true) return requestHandler(printPo)(req, res, next);
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
        req.body.clientId = req.user.clientId;
        req.body.branchId = req.headers['branch'];
        return requestHandler(fetchById)(req, res, next);
    }
        return requestHandler(fetchById)(req, res, next);

});

router.delete('/delete-po/:id?', requestHandler(deleteData));

module.exports = router;
