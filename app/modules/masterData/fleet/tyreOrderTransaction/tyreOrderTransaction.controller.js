const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const tyreOrderService = require("./tyreOrderTransaction.service");
const {fetchAllData,fetchById} = require("../../../../shared/helpers/masterCreator")({ table: 'FLT_Tyre_Order_Transaction' })

/**
 * @swagger
 * components:
 *   schemas:
 *     TyreOrderDetail:
 *       type: object
 *       required: [tyreId]
 *       properties:
 *         tyreId:
 *           type: string
 *           format: uuid
 *           description: Tyre Master ID
 *         saleAmount:
 *           type: number
 *           description: Sale amount per tyre (mandatory on submit for Scrap)
 *         remarks:
 *           type: string
 *           description: Per tyre remarks (overrides header saleRemarks if provided)
 *         initialDepth:
 *           type: number
 *           description: Initial tyre tread depth (mm)
 *         currentDepth:
 *           type: number
 *           description: Current tyre tread depth (mm)
 *         initialKm:
 *           type: number
 *           description: Initial tyre kilometer reading
 *         currentKm:
 *           type: number
 *           description: Current tyre kilometer reading (or currentKms)
 *
 *     TyreOrderCreate:
 *       type: object
 *       required: [vendorId, locationId, storeId, orderType, noOfTyres, scrapDate]
 *       properties:
 *         submit:
 *           type: boolean
 *           default: false
 *           description: |
 *             false = Save as Draft (partial tyres allowed, no noOfTyres validation)
 *             true  = Submit order (tyres.length must equal noOfTyres, full transaction executes)
 *         vendorId:
 *           type: string
 *           format: uuid
 *           description: Scrap buyer vendor
 *         locationId:
 *           type: string
 *           format: uuid
 *           description: Branch/Hub location
 *         storeId:
 *           type: string
 *           format: uuid
 *           description: Store where tyres are physically located
 *         orderType:
 *           type: string
 *           enum: [Scrap, Claim, Retread]
 *           description: Type of tyre order
 *         noOfTyres:
 *           type: integer
 *           description: Total number of tyres expected in this order
 *         balanceQty:
 *           type: integer
 *           description: Remaining tyres yet to be added (calculated by frontend). Auto set to 0 on submit.
 *         scrapDate:
 *           type: string
 *           format: date
 *           example: "2026-07-03"
 *         saleRemarks:
 *           type: string
 *           description: Header level remarks (applied to all tyres unless overridden)
 *         tyres:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TyreOrderDetail'
 *           description: Partial array allowed on Save. Must match noOfTyres on Submit.
 *
 *     TyreOrderUpdate:
 *       type: object
 *       properties:
 *         submit:
 *           type: boolean
 *           default: false
 *           description: |
 *             false = Update draft only
 *             true  = Update draft + Submit in same call (full transaction executes)
 *         vendorId:
 *           type: string
 *           format: uuid
 *         locationId:
 *           type: string
 *           format: uuid
 *         storeId:
 *           type: string
 *           format: uuid
 *         noOfTyres:
 *           type: integer
 *         balanceQty:
 *           type: integer
 *           description: Auto set to 0 on submit
 *         scrapDate:
 *           type: string
 *           format: date
 *         saleRemarks:
 *           type: string
 *         tyres:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TyreOrderDetail'
 *           description: Replaces all existing detail rows. Must match noOfTyres on Submit.
 *
 *     TyreOrderResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *         data:
 *           type: object
 *           properties:
 *             orderId:
 *               type: string
 *               format: uuid
 *             billNo:
 *               type: string
 *               nullable: true
 *               description: null on Draft, generated on Submit
 *             totalSaleAmount:
 *               type: number
 *               nullable: true
 *               description: Only present on Submit
 *             inventoryTransactionId:
 *               type: string
 *               format: uuid
 *               nullable: true
 *               description: Only present on Submit
 */

/**
 * @swagger
 * tags:
 *   - name: Tyre Order Transaction
 *     description: Tyre Scrap / Claim / Retread order management
 *
 * /tyreOrderTransaction/create-tyre-order:
 *   post:
 *     summary: Create a new Tyre Order (Save or Submit)
 *     description: |
 *       Single API for both Save and Submit operations controlled by `submit` boolean.
 *
 *       **Save (`submit: false`)**
 *       - Saves order as Draft
 *       - `billNo` will be null
 *       - Partial tyres array allowed — `noOfTyres` count not validated
 *       - No Tyre Master / History / Inventory changes
 *
 *       **Submit (`submit: true`)**
 *       - `tyres.length` must equal `noOfTyres` — error shows balance remaining
 *       - `billNo` auto-generated
 *       - Tyre Master status → Scrapped
 *       - Tyre History record created
 *       - Inventory Transaction created
 *       - Order status → Submitted
 *
 *       > Currently full transaction executes only for `orderType: Scrap`.
 *       > Claim and Retread flows will be added in subsequent releases.
 *     tags: [Tyre Order Transaction]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TyreOrderCreate'
 *           examples:
 *             Save Draft:
 *               summary: Save as Draft (partial tyres)
 *               value:
 *                 submit: false
 *                 vendorId: "uuid-vendor"
 *                 locationId: "uuid-branch"
 *                 storeId: "uuid-store"
 *                 orderType: "Scrap"
 *                 noOfTyres: 10
 *                 balanceQty: 7
 *                 scrapDate: "2026-07-03"
 *                 saleRemarks: "Scrap batch July 2026"
 *                 tyres:
 *                   - tyreId: "uuid-tyre-1"
 *                     saleAmount: 1500
 *                     remarks: ""
 *                   - tyreId: "uuid-tyre-2"
 *                     saleAmount: 1200
 *                     remarks: "Minor damage"
 *                   - tyreId: "uuid-tyre-3"
 *                     saleAmount: 1000
 *                     remarks: ""
 *             Submit Order:
 *               summary: Submit (all tyres filled, noOfTyres must match)
 *               value:
 *                 submit: true
 *                 vendorId: "uuid-vendor"
 *                 locationId: "uuid-branch"
 *                 storeId: "uuid-store"
 *                 orderType: "Scrap"
 *                 noOfTyres: 3
 *                 scrapDate: "2026-07-03"
 *                 saleRemarks: "Scrap batch July 2026"
 *                 tyres:
 *                   - tyreId: "uuid-tyre-1"
 *                     saleAmount: 1500
 *                   - tyreId: "uuid-tyre-2"
 *                     saleAmount: 1200
 *                   - tyreId: "uuid-tyre-3"
 *                     saleAmount: 1000
 *     responses:
 *       200:
 *         description: Order saved or submitted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreOrderResponse'
 *             examples:
 *               Draft Response:
 *                 value:
 *                   status: success
 *                   message: "Tyre order saved as draft successfully"
 *                   data:
 *                     orderId: "uuid-order"
 *                     billNo: null
 *               Submit Response:
 *                 value:
 *                   status: success
 *                   message: "Tyre order submitted successfully"
 *                   data:
 *                     orderId: "uuid-order"
 *                     billNo: "TSB-2026-0001"
 *                     totalSaleAmount: 3700
 *                     inventoryTransactionId: "uuid-inv-txn"
 *       400:
 *         description: |
 *           Validation errors:
 *           - Required fields missing
 *           - Tyre count mismatch on submit (shows balance remaining)
 *           - Tyre not marked Not Useable
 *           - Tyre already scrapped
 *           - Sale amount missing or negative
 *       404:
 *         description: Vendor / Location / Store / Tyre / Quick code not found
 * 
 *
 * /tyreOrderTransaction/update-tyre-order/{id}:
 *   put:
 *     summary: Update a Tyre Order Draft (Edit or Edit + Submit)
 *     description: |
 *       Single API for both Update and Submit operations controlled by `submit` boolean.
 *       Only orders in **Draft** status can be updated.
 *
 *       **Update Only (`submit: false`)**
 *       - Updates header and replaces detail rows
 *       - Status remains Draft
 *       - No Tyre Master / History / Inventory changes
 *
 *       **Update + Submit (`submit: true`)**
 *       - Updates header and detail rows first
 *       - Then executes full submit transaction in same call
 *       - `tyres.length` must equal `noOfTyres`
 *       - `billNo` auto-generated, status → Submitted
 *     tags: [Tyre Order Transaction]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Tyre Order ID (Draft only)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TyreOrderUpdate'
 *           examples:
 *             Update Draft:
 *               summary: Add more tyres to existing draft
 *               value:
 *                 submit: false
 *                 balanceQty: 2
 *                 tyres:
 *                   - tyreId: "uuid-tyre-1"
 *                     saleAmount: 1500
 *                   - tyreId: "uuid-tyre-2"
 *                     saleAmount: 1200
 *                   - tyreId: "uuid-tyre-3"
 *                     saleAmount: 1000
 *                   - tyreId: "uuid-tyre-4"
 *                     saleAmount: 900
 *                   - tyreId: "uuid-tyre-5"
 *                     saleAmount: 800
 *                   - tyreId: "uuid-tyre-6"
 *                     saleAmount: 1100
 *                   - tyreId: "uuid-tyre-7"
 *                     saleAmount: 950
 *                   - tyreId: "uuid-tyre-8"
 *                     saleAmount: 875
 *             Update and Submit:
 *               summary: Add remaining tyres and submit
 *               value:
 *                 submit: true
 *                 noOfTyres: 10
 *                 tyres:
 *                   - tyreId: "uuid-tyre-1"
 *                     saleAmount: 1500
 *                   - tyreId: "uuid-tyre-2"
 *                     saleAmount: 1200
 *                   - tyreId: "uuid-tyre-3"
 *                     saleAmount: 1000
 *                   - tyreId: "uuid-tyre-4"
 *                     saleAmount: 900
 *                   - tyreId: "uuid-tyre-5"
 *                     saleAmount: 800
 *                   - tyreId: "uuid-tyre-6"
 *                     saleAmount: 1100
 *                   - tyreId: "uuid-tyre-7"
 *                     saleAmount: 950
 *                   - tyreId: "uuid-tyre-8"
 *                     saleAmount: 875
 *                   - tyreId: "uuid-tyre-9"
 *                     saleAmount: 750
 *                   - tyreId: "uuid-tyre-10"
 *                     saleAmount: 825
 *     responses:
 *       200:
 *         description: Order updated or updated and submitted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreOrderResponse'
 *             examples:
 *               Update Response:
 *                 value:
 *                   status: success
 *                   message: "Tyre order updated successfully"
 *                   data:
 *                     orderId: "uuid-order"
 *                     billNo: null
 *               Update and Submit Response:
 *                 value:
 *                   status: success
 *                   message: "Tyre order updated and submitted successfully"
 *                   data:
 *                     orderId: "uuid-order"
 *                     billNo: "TSB-2026-0001"
 *                     totalSaleAmount: 9900
 *                     inventoryTransactionId: "uuid-inv-txn"
 *       400:
 *         description: |
 *           Validation errors:
 *           - Order not in Draft status
 *           - Tyre count mismatch on submit
 *           - Tyre not marked Not Useable
 *           - Tyre already scrapped
 *       404:
 *         description: Order not found / Quick code missing
 * /tyreOrderTransaction/close-tyre-order/{id}:
 *   post:
 *     summary: Close a Submitted Tyre Scrap Order
 *     description: |
 *       Closes a tyre scrap order that is already in **Submitted** status.
 *
 *       During close:
 *       - Order status changes from **Submitted** → **Closed**
 *       - Tyre Master status changes to **Scrapped**
 *       - Stock Status changes to **Scrapped**
 *       - Open Tyre History record is closed (`toDate` updated)
 *       - New Scrap Tyre History record is created
 *       - Inventory Transaction is generated for Scrap Close
 *       - Total sale amount is calculated from tyre details
 *
 *       > Only orders in **Submitted** status can be closed.
 *
 *     tags: [Tyre Order Transaction]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Submitted Tyre Order ID
 *         schema:
 *           type: string
 *           format: uuid
 *
 *     responses:
 *       200:
 *         description: Tyre order closed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreOrderResponse'
 *             example:
 *               status: success
 *               message: Tyre scrap order closed successfully
 *               data:
 *                 orderId: "uuid-order"
 *                 billNo: "TSB-2026-0001"
 *                 totalSaleAmount: 9800
 *                 inventoryTransactionId: "uuid-inventory-transaction"
 *
 *       400:
 *         description: |
 *           Validation errors:
 *           - Order is not in Submitted status
 *           - Sale amount missing for one or more tyres
 *           - Invalid tyre status
 *
 *       404:
 *         description: |
 *           Order not found or required quick codes not found
 *
 */

router.all("*", authService.validate);

router.post('/search-orderTyre', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-orderTyre/:id',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/create-tyre-order", requestHandler(async (req) => {
    req.body.clientId      = req.user.clientId;
    req.body.companyId     = req.headers["company"];
    req.body.createdById   = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy     = req.user.name;
    req.body.user          = req.user;
    return tyreOrderService.createTyreOrder(req.body);
}));

router.post("/add-tyre-order", requestHandler(async (req) => {
    req.body.clientId      = req.user.clientId;
    req.body.companyId     = req.headers["company"];
    req.body.createdById   = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy     = req.user.name;
    req.body.user          = req.user;
    return tyreOrderService.createTyreOrder(req.body);
}));

router.put("/update-tyre-order/:id", requestHandler(async (req) => {
    req.body.clientId      = req.user.clientId;
    req.body.companyId     = req.headers["company"];
    req.body.createdById   = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy     = req.user.name;
    req.body.updateBy      = req.user.name;
    req.body.user          = req.user;
    return tyreOrderService.updateTyreOrder(req.params.id, req.body);
}));

router.post("/close-tyre-order/:id", requestHandler(async (req) => {
    req.body.clientId      = req.user.clientId;
    req.body.companyId     = req.headers["company"];
    req.body.createdById   = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy     = req.user.name;
    req.body.user          = req.user;
    return tyreOrderService.closeTyreOrder(req.params.id, req.body);
}));

module.exports = router;