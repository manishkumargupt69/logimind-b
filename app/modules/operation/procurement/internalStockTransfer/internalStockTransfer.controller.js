const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const internalStockTransferService = require("./internalStockTransfer.service");
const {
    validateAddIstnPayload,
    validateUpdateIstnPayload,
    validateDispatchIstnPayload,
    validateReceiveIstnPayload,
    validatePickIstnPayload,
    validatePackIstnPayload,
} = require("./internalStockTransfer.validator");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'INV_STN_Header' });
const { printStn } = require('./internalStockTransfer.print');

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix")
 *
 *   schemas:
 *     InternalStockTransfer:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         stnNo:
 *           type: string
 *         fromLocationId:
 *           type: string
 *         toLocationId:
 *           type: string
 *         stockTransferDate:
 *           type: string
 *           format: date-time
 *         dispatchDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         receiptDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         status:
 *           type: string
 *           nullable: true
 *         reason:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         stnNo: "ISTN-001"
 *         fromLocationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *         toLocationId: "f45c77e7-8f44-4b4d-b512-123456789abc"
 *         stockTransferDate: "2025-09-14T10:00:00Z"
 *         dispatchDate: null
 *         receiptDate: null
 *         statusId: "f45c77e7-8f44-4b4d-b512-123456789abc"
 *         reason: "Urgent transfer"
 *         remarks: "Handle carefully"
 *
 *     InternalStockTransferCreate:
 *       type: object
 *       required:
 *         - stnNo
 *         - fromLocationId
 *         - toLocationId
 *         - stockTransferDate
 *         - clientId
 *         - createdByRole
 *         - createdById
 *       properties:
 *         stnNo:
 *           type: string
 *         fromLocationId:
 *           type: string
 *         toLocationId:
 *           type: string
 *         stockTransferDate:
 *           type: string
 *           format: date-time
 *         dispatchDate:
 *           type: string
 *           format: date-time
 *         receiptDate:
 *           type: string
 *           format: date-time
 *         status:
 *           type: string
 *         reason:
 *           type: string
 *         remarks:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *       example:
 *         fromLocationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *         toLocationId: "f45c77e7-8f44-4b4d-b512-123456789abc"
 *         stockTransferDate: "2025-09-14T10:00:00Z"
 *         dispatchDate: "2025-09-14T15:00:00Z"
 *         receiveDate: "2025-09-14T16:00:00Z"
 *         statusId: "f45c77e7-8f44-4b4d-b512-123456789abc"
 *         reason: "Urgent transfer"
 *         remarks: "Handle carefully"
 *         lines:
 *           - itemId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *             itemCode: "code123"
 *             itemGroupName: "Electronics"
 *             itemSubGroupName: "Mobile Phones"
 *             requestedQty: 100
 *             dispatchedQty: 50
 *             receivedQty: 50
 *             stockStatusId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *             uom: "BOX"
 *             remarks: "First batch"
 *
 *     InternalStockTransferUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/InternalStockTransferCreate'
 *
 *     InternalStockTransferDispatch:
 *       type: object
 *       properties:
 *         dispatchDate:
 *           type: string
 *           format: date-time
 *         lines:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               istnId:
 *                 type: string
 *                 format: uuid
 *               itemId:
 *                 type: string
 *                 format: uuid
 *               itemCode:
 *                 type: string
 *               itemGroupName:
 *                 type: string
 *               itemSubGroupName:
 *                 type: string
 *               stockStatusId:
 *                 type: string
 *                 format: uuid
 *               requestedQty:
 *                 type: number
 *               dispatchedQty:
 *                 type: number
 *               receivedQty:
 *                 type: number
 *               uomId:
 *                 type: string
 *                 format: uuid
 *               remarks:
 *                 type: string
 *                 nullable: true
 *       example:
 *         dispatchDate: "2025-09-14T15:00:00Z"
 *         lines:
 *           - id: "b0b37da1-88a5-430d-8cec-d9980f9cae01"
 *             istnId: "082792de-11f5-40be-92e2-ca8febba82e7"
 *             itemId: "c293b1d7-0e10-4dad-9542-b3dcfba52940"
 *             itemCode: "TST1"
 *             itemGroupName: "Test"
 *             itemSubGroupName: "Mobile Phones"
 *             stockStatusId: "90c7f8bd-636c-4f76-8bde-3e91b3b8bc08"
 *             requestedQty: 100
 *             dispatchedQty: 7
 *             uom: "BOX"
 *             remarks: null
 *
 *     InternalStockTransferReceive:
 *       type: object
 *       properties:
 *         receiveDate:
 *           type: string
 *           format: date-time
 *         lines:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               istnId:
 *                 type: string
 *                 format: uuid
 *               itemId:
 *                 type: string
 *                 format: uuid
 *               itemCode:
 *                 type: string
 *               itemGroupName:
 *                 type: string
 *               itemSubGroupName:
 *                 type: string
 *               stockStatusId:
 *                 type: string
 *                 format: uuid
 *               requestedQty:
 *                 type: number
 *               dispatchedQty:
 *                 type: number
 *               receivedQty:
 *                 type: number
 *               uomId:
 *                 type: string
 *                 format: uuid
 *               remarks:
 *                 type: string
 *                 nullable: true
 *       example:
 *         receiveDate: "2025-09-14T15:00:00Z"
 *         lines:
 *           - id: "b0b37da1-88a5-430d-8cec-d9980f9cae01"
 *             istnId: "082792de-11f5-40be-92e2-ca8febba82e7"
 *             itemId: "c293b1d7-0e10-4dad-9542-b3dcfba52940"
 *             itemCode: "TST1"
 *             itemGroupName: "Test"
 *             itemSubGroupName: "Mobile Phones"
 *             stockStatusId: "90c7f8bd-636c-4f76-8bde-3e91b3b8bc08"
 *             requestedQty: 100
 *             receivedQty: 5
 *             uom: "BOX"
 *             remarks: null
 *
 *     InternalStockTransferPick:
 *       type: object
 *       required:
 *         - lines
 *       properties:
 *         pickDate:
 *           type: string
 *           format: date-time
 *         lines:
 *           type: array
 *           items:
 *             type: object
 *             required:
 *               - id
 *               - pickQty
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               pickQty:
 *                 type: number
 *               pickRemarks:
 *                 type: string
 *                 nullable: true
 *               serialNo:
 *                 type: array
 *                 items:
 *                   type: string
 *       example:
 *         pickDate: "2026-09-30T10:00:00Z"
 *         lines:
 *           - id: "b0b37da1-88a5-430d-8cec-d9980f9cae01"
 *             pickQty: 100
 *             pickRemarks: "Picked from Bin A-12"
 *             serialNo: ["SN001", "SN002"]
 *
 *     InternalStockTransferPack:
 *       type: object
 *       required:
 *         - ghuId
 *         - lines
 *       properties:
 *         ghuId:
 *           type: string
 *           format: uuid
 *           description: Selected GHU ID
 *         ghuSerialNo:
 *           type: string
 *           nullable: true
 *           description: Serial number if GHU is serial-controlled
 *         remarks:
 *           type: string
 *           nullable: true
 *         packDate:
 *           type: string
 *           format: date-time
 *         lines:
 *           type: array
 *           items:
 *             type: object
 *             required:
 *               - id
 *               - packedQty
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *                 description: ISTN line detail ID
 *               packedQty:
 *                 type: number
 *                 description: Quantity to pack into this GHU
 *       example:
 *         ghuId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         ghuSerialNo: "GHU-SN-001"
 *         remarks: "Packed in Box 1"
 *         lines:
 *           - id: "b0b37da1-88a5-430d-8cec-d9980f9cae01"
 *             packedQty: 50
 */

/***
 * @swagger
 * tags:
 *   name: Internal Stock Transfer
 *   description: Manage internal stock transfers (ISTN)
 */

/**
 * @swagger
 * paths:
 *   /internalStockTransfer/search-internalStockTransfer:
 *     post:
 *       summary: Get all ISTNs (scoped by creator branch)
 *       description: Returns paginated ISTNs. Branch header is applied as `branchId` filter (creator branch). Use for general ISTN list view.
 *       tags: [Internal Stock Transfer]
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
 *                     stnNo: "ISTN-001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     status: "Created"
 *                     stockTransferDate: ["2024-01-01", "2025-01-01"]
 *       responses:
 *         200:
 *           description: List of ISTNs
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
 *                       $ref: '#/components/schemas/InternalStockTransfer'
 *
 *   /internalStockTransfer/search-dispatch-internalStockTransfer:
 *     post:
 *       summary: Get ISTNs pending dispatch (scoped by fromLocation branch)
 *       description: |
 *         Returns paginated ISTNs filtered by `fromLocationId` = branch header.
 *         Use for the **Dispatch screen** — only shows STNs whose source branch matches the logged-in user's branch.
 *         Typically used with `filters.dispatchDate: null` to show undispatched records.
 *       tags: [Internal Stock Transfer]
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
 *                   example: 25
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     dispatchDate: null
 *       responses:
 *         200:
 *           description: List of ISTNs pending dispatch for this branch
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
 *                       $ref: '#/components/schemas/InternalStockTransfer'
 *
 *   /internalStockTransfer/search-receive-internalStockTransfer:
 *     post:
 *       summary: Get ISTNs pending receive (scoped by toLocation branch)
 *       description: |
 *         Returns paginated ISTNs filtered by `toLocationId` = branch header.
 *         Use for the **Receive screen** — only shows STNs whose destination branch matches the logged-in user's branch.
 *         Typically used with `filters.receiveDate: null` and `filters.dispatchDate: { not: null }` to show dispatched-but-not-yet-received records.
 *       tags: [Internal Stock Transfer]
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
 *                   example: 25
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     receiveDate: null
 *                     dispatchDate: { not: null }
 *       responses:
 *         200:
 *           description: List of ISTNs pending receive for this branch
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
 *                       $ref: '#/components/schemas/InternalStockTransfer'
 *
 *   /internalStockTransfer/details-internalStockTransfer/{id}:
 *     post:
 *       summary: Get ISTN by ID
 *       description: Applies client, company, and branch scoping for non-Super Admin users.
 *       tags: [Internal Stock Transfer]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ISTN ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: ISTN details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/InternalStockTransfer'
 *
 *   /internalStockTransfer/details-dispatch-internalStockTransfer/{id}:
 *     post:
 *       summary: Get dispatch ISTN by ID (scoped by fromLocation branch)
 *       description: |
 *         Fetches a single ISTN detail scoped so that `fromLocationId` must match the branch header.
 *         Use for the **Dispatch screen** detail view.
 *       tags: [Internal Stock Transfer]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ISTN ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: ISTN dispatch detail
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/InternalStockTransfer'
 *         404:
 *           description: Not found (ISTN does not belong to this branch's fromLocation)
 *
 *   /internalStockTransfer/details-receive-internalStockTransfer/{id}:
 *     post:
 *       summary: Get receive ISTN by ID (scoped by toLocation branch)
 *       description: |
 *         Fetches a single ISTN detail scoped so that `toLocationId` must match the branch header.
 *         Use for the **Receive screen** detail view.
 *       tags: [Internal Stock Transfer]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ISTN ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: ISTN receive detail
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/InternalStockTransfer'
 *         404:
 *           description: Not found (ISTN does not belong to this branch's toLocation)
 *
 *   /internalStockTransfer/add-internalStockTransfer:

 *     post:
 *       summary: Add a new ISTN
 *       description: Creates and submits an internal stock transfer request after validator checks and authenticated scoping are applied.
 *       tags: [Internal Stock Transfer]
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
 *               $ref: '#/components/schemas/InternalStockTransferCreate'
 *       responses:
 *         201:
 *           description: ISTN created successfully
 *
 *   /internalStockTransfer/update-internalStockTransfer/{id}:
 *     put:
 *       summary: Update ISTN by ID
 *       description: Updates an existing internal stock transfer after validator checks and authenticated scoping are applied.
 *       tags: [Internal Stock Transfer]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ISTN ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/InternalStockTransferUpdate'
 *       responses:
 *         200:
 *           description: ISTN updated successfully
 *
 *   /internalStockTransfer/pick-internalStockTransfer/{id}:
 *     put:
 *       summary: Pick ISTN items by ID
 *       description: |
 *         Records picked items for all lines in the ISTN and updates status to "Picked".
 *         **Full pick rule:** All lines in the ISTN must be picked completely; partial picking is not allowed.
 *       tags: [Internal Stock Transfer]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ISTN ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/InternalStockTransferPick'
 *       responses:
 *         200:
 *           description: ISTN items picked successfully
 *
 *   /internalStockTransfer/pack-internalStockTransfer/{id}:
 *     put:
 *       summary: Pack picked ISTN items into a GHU
 *       description: |
 *         Packs selected items into a GHU, issues/deducts GHU inventory, and links/creates the Consignment Note (CN).
 *         When all picked items are packed, ISTN status updates to "Packed".
 *       tags: [Internal Stock Transfer]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ISTN ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/InternalStockTransferPack'
 *       responses:
 *         200:
 *           description: Items packed into GHU successfully
 *
 *   /internalStockTransfer/dispatch-internalStockTransfer/{id}:
 *    put:
 *      summary: Dispatch ISTN by ID
 *      description: |
 *        Dispatches the transfer and updates inventory state.
 *        **Branch validation:** The branch header must match the STN's `fromLocationId`. If it doesn't, a 403 is returned.
 *      tags: [Internal Stock Transfer]
 *      security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *      parameters:
 *        - name: id
 *          in: path
 *          required: true
 *          description: ISTN ID
 *          schema:
 *            type: string
 *      requestBody:
 *        required: true
 *        content:
 *          application/json:
 *            schema:
 *              $ref: '#/components/schemas/InternalStockTransferDispatch'
 *      responses:
 *        200:
 *          description: ISTN dispatched successfully
 *        403:
 *          description: You can only dispatch STN created from your branch
 * /internalStockTransfer/receive-internalStockTransfer/{id}:
 *    put:
 *      summary: Receive ISTN by ID
 *      description: |
 *        Receives the transfer into destination inventory and updates stock movement state.
 *        **Branch validation:** The branch header must match the STN's `toLocationId`. If it doesn't, a 403 is returned.
 *      tags: [Internal Stock Transfer]
 *      security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *      parameters:
 *        - name: id
 *          in: path
 *          required: true
 *          description: ISTN ID
 *          schema:
 *            type: string
 *      requestBody:
 *        required: true
 *        content:
 *          application/json:
 *            schema:
 *              $ref: '#/components/schemas/InternalStockTransferReceive'
 *      responses:
 *        200:
 *          description: ISTN received successfully
 *        403:
 *          description: You can only receive STN destined for your branch
 */

router.all('*', authService.validate);

router.post('/search-internalStockTransfer',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

// Dispatch STN search — branch filter applies to fromLocationId (source branch)
router.post('/search-dispatch-internalStockTransfer', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.fromLocationId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

// Receive STN search — branch filter applies to toLocationId (destination branch)
router.post('/search-receive-internalStockTransfer', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.toLocationId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-internalStockTransfer/:id', (req, res, next) => {
    if (req.body.print === true) return requestHandler(printStn)(req, res, next);
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

// Dispatch detail — validates fromLocationId matches branch header
router.post('/details-dispatch-internalStockTransfer/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.fromLocationId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

// Receive detail — validates toLocationId matches branch header
router.post('/details-receive-internalStockTransfer/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.toLocationId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-internalStockTransfer', requestHandler(async (req,) => {
    const {body} = req;
    validateAddIstnPayload(body);
    body.createdBy = req.user.name;
    body.companyId = req.headers['company'];
    body.branchId =  req.headers['branch'];
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return internalStockTransferService.addAndSubmitISTN(body,req.user);
}));

router.put('/update-internalStockTransfer/:id', requestHandler(async (req,) => {
    const {id} = req.params;
    const {body} = req;
    validateUpdateIstnPayload(body);
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'] ;
    return internalStockTransferService.updateISTN(body,req.user, id);
}));

router.put('/pick-internalStockTransfer/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    validatePickIstnPayload(body);
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.pickedBy = req.user.name;
    body.pickedById = req.user.id;
    body.pickedAt = new Date();
    return internalStockTransferService.pickISTN(body, id);
}));

router.put('/pack-internalStockTransfer/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    validatePackIstnPayload(body);
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.packedBy = req.user.name;
    body.packedById = req.user.id;
    body.packedAt = new Date();
    return internalStockTransferService.packISTN(body, id);
}));

router.put('/dispatch-internalStockTransfer/:id', requestHandler(async (req,) => {
    const {id} = req.params;
    const {body} = req;
    validateDispatchIstnPayload(body);
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.fromLocationId = req.headers['branch'];
    body.dispatchBy = req.user.name;
    body.dispatchById = req.user.id;
    body.dispatchAt = new Date();
    return internalStockTransferService.dispatchISTN(body,id)
}));

router.put('/receive-internalStockTransfer/:id', requestHandler(async (req,) => {
    const {id} = req.params;
    const {body} = req;
    validateReceiveIstnPayload(body);
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.toLocationId = req.headers['branch'];
    body.receiveBy = req.user.name;
    body.receiveById = req.user.id;
    body.receiveAt = new Date();
    return internalStockTransferService.receiveISTN(body,id)
}));

module.exports = router;
