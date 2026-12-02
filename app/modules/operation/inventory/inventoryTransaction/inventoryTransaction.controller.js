const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'INV_TRX_Header' });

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
 *     InventoryTransaction:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         trxNumber:
 *           type: string
 *         trxType:
 *           type: string
 *         locationId:
 *           type: string
 *         trxDate:
 *           type: string
 *           format: date-time
 *       example:
 *         trxNumber: "TRX-001"
 *         trxType: "TRANSFER_OUT"
 *         locationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *         trxDate: "2025-09-14T10:00:00Z"
 *
 *     InventoryTransactionCreate:
 *       type: object
 *       required:
 *         - trxNumber
 *         - trxType
 *         - locationId
 *         - trxDate
 *         - refDocNo
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         trxNumber:
 *           type: string
 *         trxType:
 *           type: string
 *         locationId:
 *           type: string
 *         trxDate:
 *           type: string
 *           format: date-time
 *       example:
 *         trxType: "TRANSFER_OUT"
 *         stnNo: "ff6048fb-ed4a-4a28-bfaf-e8f8a209328e"
 *         locationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *         TransactionDetail: 
 *              - itemId: "c50aef32-fec5-40e7-a095-581601b8d38a"
 *                itemCode: "code123"
 *                itemGroupName: "Electronics"
 *                itemSubGroupName: "Mobile Phones"
 *                qty: 100
 *                stockStatusId: "02f926ef-a2c7-492b-936d-123eab958225"
 *                inventoryStatusId: "02f926ef-a2c7-492b-936d-123eab958225"
 *                uomId: "01a707d9-60fc-4c5b-9d6e-4fbb5c826425"
 * 
 *     InventoryTransactionUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/InventoryTransactionCreate'
 */

/***
 * @swagger
 * tags:
 *   name: Inventory Transaction
 *   description: Manage Inventory Transactions
 */

/**
 * @swagger
 * paths:
 *   /inventoryTransaction/search-inventoryTransaction:
 *     post:
 *       summary: Get all Inventory Transactions
 *       tags: [Inventory Transaction]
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
 *                    trxNumber: "TRX-001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     status: "Created"
 *                     locationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *                     trxType: "TRANSFER_OUT"
 *                     trxDate: ["2024-01-01", "2025-01-01"]
 *       responses:
 *         200:
 *           description: List of Inventory Transactions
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
 *                       $ref: '#/components/schemas/InventoryTransaction'
 *
 *   /inventoryTransaction/details-inventoryTransaction/{id}:
 *     post:
 *       summary: Get Inventory Transaction by ID
 *       tags: [Inventory Transaction]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Inventory Transaction ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Inventory Transaction details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/InventoryTransaction'
 */

router.all('*', authService.validate);

router.post('/search-inventoryTransaction',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.locationId = req.headers['branch'] ;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-inventoryTransaction/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.locationId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});


module.exports = router;
