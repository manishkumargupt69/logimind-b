const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const tripExpenseRequestService = require("../../../../modules/operation/fleet/tripExpenseRequest/tripExpenseRequest.service");
const { uploadDocument }   = require("../../../../shared/files/multerUploader");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const commonUtility     = require("../../../../shared/helpers/commonUtility");

const {
    fetchAllData,
    fetchById,
}=require("../../../../shared/helpers/masterCreator")({table:'FLT_Trip_Expense_Request'})


/**
 * @swagger
 * components:
 *   schemas:
 *     Attachment:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         fileUrl:
 *           type: string
 *           format: uri
 *
 *     TripExpenseRequestBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of the trip expense request
 *         expenseRequestNo:
 *           type: string
 *           description: Unique expense request sequence number (auto generated)
 *         requestDate:
 *           type: string
 *           format: date-time
 *           description: Date and time when the expense request was created
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           description: Associated vehicle ID record
 *         vehicleNumber:
 *           type: string
 *           description: Vehicle registration number
 *         tripId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Associated trip ID (null if expense occurred out-of-trip)
 *         tripNumber:
 *           type: string
 *           nullable: true
 *           description: Trip number resolved by backend
 *         tripStatus:
 *           type: string
 *           nullable: true
 *           description: In-transit status tracking string
 *         segment:
 *           type: string
 *           nullable: true
 *           description: Business or lane segment classification
 *         driverId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Associated driver ID
 *         driverCode:
 *           type: string
 *           nullable: true
 *           description: Driver registration code
 *         driverName:
 *           type: string
 *           nullable: true
 *           description: Name of the driver claiming the cost
 *         fleetTrafficId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Associated fleet traffic node ID
 *         fleetTrafficName:
 *           type: string
 *           nullable: true
 *           description: Operational zone name
 *         expenseTypeId:
 *           type: string
 *           format: uuid
 *           description: Core expense category identifier from MST_GBL_GeneralCode
 *         expenseDate:
 *           type: string
 *           format: date-time
 *           description: Actual timestamp when the invoice/receipt was paid
 *         expenseAmount:
 *           type: number
 *           format: float
 *           description: Gross currency amount claimed by driver
 *         expenseRemarks:
 *           type: string
 *           nullable: true
 *           description: Contextual notes written by creator
 *         expenseStatus:
 *           type: string
 *           description: Accounting settlement track (Default is Suspense)
 *         approvalStatus:
 *           type: string
 *           description: Workflow verification marker (Default is Pending)
 *         approvedBy:
 *           type: string
 *           nullable: true
 *           description: Name of the auditor who approved this expense
 *         approvedById:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Account UUID of the approving auditor
 *         approvedAmount:
 *           type: number
 *           format: float
 *           description: Adjusted cash value cleared by auditing authority
 *         approvalRemarks:
 *           type: string
 *           nullable: true
 *           description: Notes left by the auditor during approval
 *         approvalDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Timestamp the expense was approved
 *         submit:
 *           type: boolean
 *           description: Draft control state flag
 *         clientId:
 *           type: integer
 *           description: Global tenant partition ID
 *         companyId:
 *           type: string
 *           description: Corporate identity key
 *         branchId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Regional operating branch filter
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *           format: uuid
 *         createdByRole:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         attachments:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Attachment'
 *       example:
 *         id: "e9c2b841-3957-4bda-bc6c-7236b2110c95"
 *         expenseRequestNo: "EXP-2026-06290001"
 *         requestDate: "2026-06-29T11:40:37.000Z"
 *         vehicleId: "4fda2c3a-5853-43e5-83ef-422431160854"
 *         vehicleNumber: "HR-26-AB-1234"
 *         tripId: "03f356d1-d89e-443a-bc8d-b8f2dfdc616d"
 *         tripNumber: "Trip-88042"
 *         tripStatus: "In Transit"
 *         segment: "FTL Hub Delivery"
 *         driverId: "0b4df943-ee74-4fce-b618-6018dc09ac20"
 *         driverCode: "DRV-9081"
 *         driverName: "Rajesh Kumar"
 *         fleetTrafficId: "edde7dd2-bb6c-4e6e-90a3-4caabe781424"
 *         fleetTrafficName: "West Hub Zone"
 *         expenseTypeId: "7cbd312a-3091-4e45-81ef-cc2431190bc4"
 *         expenseDate: "2026-06-29T08:15:00.000Z"
 *         expenseAmount: 3250.50
 *         expenseRemarks: "En-route highway structural toll tax fee"
 *         expenseStatus: "Suspense"
 *         approvalStatus: "Pending"
 *         approvedAmount: 0
 *         submit: true
 *         clientId: 1024
 *         companyId: "comp-uuid-99"
 *         branchId: "branch-uuid-11"
 *         createdBy: "Rajesh Kumar"
 *         createdById: "user-uuid-77"
 *         createdByRole: "Driver"
 *         createdAt: "2026-06-29T11:40:37.000Z"
 *
 *     TripExpenseRequestDocumentMeta:
 *       type: object
 *       required:
 *         - uniqueId
 *         - documentNumber
 *         - documentType
 *       properties:
 *         uniqueId:
 *           type: string
 *           description: Must match the uploaded file name prefix before "_"
 *           example: tripExpense1
 *         documentNumber:
 *           type: string
 *           example: BILL-001
 *         documentType:
 *           type: string
 *           example: Expense Bill
 *         description:
 *           type: string
 *           example: Toll receipt
 *
 *     TripExpenseRequestMultipart:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing Trip Expense Request payload.
 *         filesMeta:
 *           type: array
 *           description: Metadata for uploaded files.
 *           items:
 *             $ref: '#/components/schemas/TripExpenseRequestDocumentMeta'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 *
 *     TripExpenseRequestCreate:
 *       type: object
 *       required:
 *         - vehicleNumber
 *         - expenseTypeId
 *         - expenseAmount
 *       properties:
 *         vehicleNumber:
 *           type: string
 *           description: Vehicle registration tracking string used to resolve trip, tracking and telemetry.
 *         expenseTypeId:
 *           type: string
 *           format: uuid
 *           description: Sub-category general code reference ID mapping to the specific transaction target.
 *         expenseDate:
 *           type: string
 *           format: date-time
 *           description: Time card recording for invoice context. Defaults to current date if missing.
 *         expenseAmount:
 *           type: number
 *           minimum: 0.01
 *           description: Value being requested for validation. Must be strictly greater than zero.
 *         expenseRemarks:
 *           type: string
 *           description: Explanatory notes detailing the operational validity of the expense log.
 *         segment:
 *           type: string
 *           description: Optional segment lane grouping tag.
 *         submit:
 *           type: boolean
 *           default: false
 *           description: Set to false to treat as a private draft layer; set to true to pipe to auditors.
 *       example:
 *         vehicleNumber: "HR-26-AB-1234"
 *         expenseTypeId: "7cbd312a-3091-4e45-81ef-cc2431190bc4"
 *         expenseDate: "2026-06-29T08:15:00.000Z"
 *         expenseAmount: 3250.50
 *         expenseRemarks: "En-route highway structural toll tax fee"
 *         segment: "FTL Hub Delivery"
 *         submit: true
 *
 *     TripExpenseRequestUpdate:
 *       type: object
 *       properties:
 *         vehicleNumber:
 *           type: string
 *           description: Optional. If changed from the existing record, trip/driver/fleet/segment context is re-resolved.
 *         expenseTypeId:
 *           type: string
 *           format: uuid
 *         expenseDate:
 *           type: string
 *           format: date-time
 *         expenseAmount:
 *           type: number
 *           minimum: 0.01
 *         expenseRemarks:
 *           type: string
 *         expenseStatus:
 *           type: string
 *           description: Suspense / Unsettled / Settled
 *         approvalStatus:
 *           type: string
 *           description: Manual override of approval status (ignored if `approve` is true)
 *         approve:
 *           type: boolean
 *           description: Set true to approve this expense in this same call. Requires approvedAmount.
 *         approvedAmount:
 *           type: number
 *           description: Required when approve is true.
 *         approvalRemarks:
 *           type: string
 *         submit:
 *           type: boolean
 *       example:
 *         expenseAmount: 3400
 *         approve: true
 *         approvedAmount: 3400
 *         approvalRemarks: "Verified against toll receipt"
 *
 *     TripExpenseRequestSearch:
 *       type: object
 *       properties:
 *         vehicleNumber:
 *           type: string
 *         tripNumber:
 *           type: string
 *         driverCode:
 *           type: string
 *         driverName:
 *           type: string
 *         fleetTrafficId:
 *           type: string
 *           format: uuid
 *         segment:
 *           type: string
 *         expenseDateFrom:
 *           type: string
 *           format: date-time
 *         expenseDateTo:
 *           type: string
 *           format: date-time
 *         expenseStatus:
 *           type: string
 *         approvalStatus:
 *           type: string
 *         page:
 *           type: integer
 *           default: 1
 *         pageSize:
 *           type: integer
 *           default: 20
 */

/**
 * @swagger
 * tags:
 *   name: TripExpenseRequest
 *   description: Fleet Operational Trip Expense Request management and auditing pipeline
 */

/**
 * @swagger
 * paths:
 *   /tripExpenseRequest/search-tripExpenseRequest:
 *     post:
 *       summary: Search trip expense requests with filters and pagination
 *       tags: [TripExpenseRequest]
 *       security:
 *         - TokenAuth: []
 *           CompanyHeader: []
 *           RoleHeader: []
 *           BranchHeader: []
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripExpenseRequestSearch'
 *       responses:
 *         200:
 *           description: Trip expense requests fetched successfully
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
 *                       $ref: '#/components/schemas/TripExpenseRequestBase'
 *
 *   /tripExpenseRequest/details-tripExpenseRequest/{id}:
 *     post:
 *       summary: Get trip expense request by ID
 *       tags: [TripExpenseRequest]
 *       security:
 *         - TokenAuth: []
 *           CompanyHeader: []
 *           RoleHeader: []
 *           BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: TripExpenseRequest ID
 *       responses:
 *         200:
 *           description: TripExpenseRequest details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripExpenseRequestBase'
 *
 *   /tripExpenseRequest/add-tripExpenseRequest:
 *     post:
 *       summary: Add a new trip expense request row with validation checks
 *       tags: [TripExpenseRequest]
 *       security:
 *         - TokenAuth: []
 *           CompanyHeader: []
 *           RoleHeader: []
 *           BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               $ref: '#/components/schemas/TripExpenseRequestMultipart'
 *       responses:
 *         200:
 *           description: TripExpenseRequest created and registered successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripExpenseRequestBase'
 *
 *   /tripExpenseRequest/edit-tripExpenseRequest/{id}:
 *     put:
 *       summary: Update a trip expense request, optionally approving it in the same call
 *       tags: [TripExpenseRequest]
 *       security:
 *         - TokenAuth: []
 *           CompanyHeader: []
 *           RoleHeader: []
 *           BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: TripExpenseRequest ID
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               $ref: '#/components/schemas/TripExpenseRequestMultipart'
 *       responses:
 *         200:
 *           description: TripExpenseRequest updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripExpenseRequestBase'
 *
 *   /tripExpenseRequest/cancel-tripExpenseRequest/{id}:
 *     put:
 *       summary: Cancel trip expense request by ID
 *       tags: [TripExpenseRequest]
 *       security:
 *         - TokenAuth: []
 *           CompanyHeader: []
 *           RoleHeader: []
 *           BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: TripExpenseRequest ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [remark]
 *               properties:
 *                 remark:
 *                   type: string
 *                   example: "Cancelled due to duplicate request"
 *       responses:
 *         200:
 *           description: TripExpenseRequest cancelled successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripExpenseRequestBase'
 *
 */

router.all('*', authService.validate);

router.post('/search-tripExpenseRequest',(async (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId  = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
     return requestHandler(fetchAllData)(req, res, next);
}));

router.post('/add-tripExpenseRequest', uploadDocument.any(), requestHandler(async (req, res) => {
    const body = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    body.createdBy     = req.user.name;
    body.createdById   = req.user.id;
    body.createdByRole = req.user.role;
    body.clientId      = req.user.clientId;
    body.companyId     = req.headers['company'];
    body.branchId      = req.headers['branch'];
    return tripExpenseRequestService.createExpense(body, documents, req.files || []);
}));

router.put('/edit-tripExpenseRequest/:id', uploadDocument.any(), requestHandler(async (req, res) => {
    const body = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    body.updateBy   = req.user.name;
    body.updateById = req.user.id;
    body.clientId   = req.user.clientId;
    body.companyId  = req.headers['company'];
    body.branchId   = req.headers['branch'];
    return tripExpenseRequestService.updateExpense(req.params.id, body, documents, req.files || []);
}));

router.post('/details-tripExpenseRequest/:id', async (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId  = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    req.body.include = { ...(req.body.include || {}), attachments: true };
    return requestHandler(async (innerReq) => {
        const result = await fetchById(innerReq);
        if (result?.data?.data?.attachments?.length) {
            result.data.data.attachments = await mapAttachmentsWithSignedUrl(result.data.data.attachments);
        }
        return result;
    })(req, res, next);
});

router.put('/cancel-tripExpenseRequest/:id', requestHandler(async (req, res) => {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers["company"];
    req.body.updateBy = req.user.name;
    return tripExpenseRequestService.cancelTripExpenseRequest(req.params.id, req.body);
}));

module.exports = router;
