const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");
const tripAdvanceRequestService = require("./tripAdvanceRequest.service");
const { uploadDocument, uploadExcel } = require("../../../../shared/files/multerUploader");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const exportReportToExcelAsync = require("../../../../shared/reporting/reportExcelService");
const path = require('path');

const { fetchAllData, fetchById } = require("../../../../shared/helpers/masterCreator")({ table: 'FLT_Trip_Advance_Request' });

/**
 * @swagger
 * components:
 *   schemas:
 *     TripAdvanceRequestBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of the trip advance request
 *         advanceRequestNo:
 *           type: string
 *           description: Unique advance request number (auto generated)
 *         requestDate:
 *           type: string
 *           format: date-time
 *           description: Date and time of the request
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           description: Associated vehicle ID (resolved by backend)
 *         vehicleNumber:
 *           type: string
 *           description: Vehicle registration number
 *         tripId:
 *           type: string
 *           format: uuid
 *           description: Associated trip ID (resolved by backend)
 *         tripNumber:
 *           type: string
 *           description: Trip number (resolved by backend)
 *         tripStatus:
 *           type: string
 *           description: Current status of the trip (resolved by backend)
 *         tripCategory:
 *           type: string
 *           description: Category of the trip (resolved by backend)
 *         customerId:
 *           type: string
 *           format: uuid
 *           description: Associated customer ID (resolved by backend)
 *         customerName:
 *           type: string
 *           description: Name of the customer (resolved by backend)
 *         driverId:
 *           type: string
 *           format: uuid
 *           description: Associated driver ID (resolved by backend)
 *         driverCode:
 *           type: string
 *           description: Driver code (resolved by backend)
 *         driverName:
 *           type: string
 *           description: Name of the driver (resolved by backend)
 *         driverMobile:
 *           type: string
 *           description: Driver mobile number (resolved by backend)
 *         gpsLatitude:
 *           type: number
 *           format: float
 *           description: GPS latitude (resolved by backend)
 *         gpsLongitude:
 *           type: number
 *           format: float
 *           description: GPS longitude (resolved by backend)
 *         gpsLocation:
 *           type: string
 *           description: GPS location description (resolved by backend)
 *         gpsLocationDateTime:
 *           type: string
 *           format: date-time
 *           description: Timestamp of GPS location capture (resolved by backend)
 *         fleetTrafficId:
 *           type: string
 *           format: uuid
 *           description: Associated fleet traffic ID (resolved by backend)
 *         fleetTrafficName:
 *           type: string
 *           description: Fleet traffic name (resolved by backend)
 *         budgetedCash:
 *           type: number
 *           description: Planned cash budget for the trip
 *         advanceGivenCash:
 *           type: number
 *           description: Advance cash already given (calculated by backend)
 *         budgetedDiesel:
 *           type: number
 *           description: Planned diesel budget for the trip
 *         givenDiesel:
 *           type: number
 *           description: Diesel already given (calculated by backend)
 *         otherCashAdvance:
 *           type: number
 *           description: Other cash advances already given (calculated by backend)
 *         advanceTypeId:
 *           type: string
 *           format: uuid
 *           description: Advance type ID from MST_FLT_Advance_Type
 *         hsdSourceId:
 *           type: string
 *           format: uuid
 *           description: HSD source general code ID (required if advanceType is HSD)
 *         fuelVendorId:
 *           type: string
 *           format: uuid
 *           description: Fuel vendor ID (required if advanceType is HSD)
 *         fuelCityId:
 *           type: string
 *           format: uuid
 *           description: Fuel city ID (optional for HSD, falls back to vendor city)
 *         fuelTypeId:
 *           type: string
 *           format: uuid
 *           description: Fuel type ID (optional for HSD, falls back to HSD/Diesel from GeneralCode)
 *         hsdLtr:
 *           type: number
 *           description: HSD litres (required if advanceType is HSD, amount is calculated from this)
 *         hsdRatePerLitre:
 *           type: number
 *           description: HSD rate per litre (calculated by backend from daily fuel rate table)
 *         advancePurposeId:
 *           type: string
 *           format: uuid
 *           description: Advance purpose ID from MST_FLT_Sub_Advance_Type
 *         advanceAmount:
 *           type: number
 *           description: Advance amount. Required for Cash/Happay/Challan. Auto-calculated for HSD.
 *         remarks:
 *           type: string
 *           description: Optional notes
 *         priority:
 *           type: boolean
 *           description: Mark as urgent. Default is false.
 *         status:
 *           type: string
 *           description: Always set to Pending on create (set by backend)
 *         otp:
 *           type: string
 *           description: OTP generated by backend for HSD Credit Pump advances
 *         otpGeneratedAt:
 *           type: string
 *           format: date-time
 *           description: When OTP was generated (set by backend)
 *         otpSentTo:
 *           type: string
 *           description: Mobile number OTP was sent to (set by backend)
 *         clientId:
 *           type: integer
 *           description: Injected from auth token
 *         companyId:
 *           type: string
 *           description: Injected from company header
 *         branchId:
 *           type: string
 *           description: Injected from branch header
 *         createdBy:
 *           type: string
 *           description: Injected from auth token
 *         createdById:
 *           type: string
 *           description: Injected from auth token
 *         createdByRole:
 *           type: string
 *           description: Injected from auth token
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         advanceRequestNo: "TADV2506090001"
 *         requestDate: "2026-06-09T11:40:37.000Z"
 *         vehicleId: "4fda2c3a-5853-43e5-83ef-422431160854"
 *         vehicleNumber: "hwfgdysh"
 *         tripId: "03f356d1-d89e-443a-bc8d-b8f2dfdc616d"
 *         tripNumber: "Trip016"
 *         tripStatus: "In Transit"
 *         tripCategory: "FTL"
 *         customerId: "f4e86bb5-43bf-45d5-b38b-ed4404c09cda"
 *         customerName: "ABC Logistics"
 *         driverId: "0b4df943-ee74-4fce-b618-6018dc09ac20"
 *         driverCode: "DRV001"
 *         driverName: "Rajesh Kumar"
 *         driverMobile: "9876543210"
 *         gpsLatitude: 19.076
 *         gpsLongitude: 72.8777
 *         gpsLocation: "Mumbai Central"
 *         gpsLocationDateTime: "2026-06-09T11:40:37.000Z"
 *         fleetTrafficId: "edde7dd2-bb6c-4e6e-90a3-4caabe781424"
 *         fleetTrafficName: "North Zone"
 *         budgetedCash: 5000
 *         advanceGivenCash: 1000
 *         budgetedDiesel: 300
 *         givenDiesel: 100
 *         otherCashAdvance: 500
 *         advanceTypeId: "504af657-716c-4745-bfb2-d131cb45c224"
 *         hsdSourceId: "ae2e2603-db22-4314-8f1f-5c83d1b6db38"
 *         fuelVendorId: "11481a44-ecdb-40e3-ba43-c551a542e8fb"
 *         fuelCityId: "9b555f27-9003-4100-95c9-b5e689dcbd89"
 *         fuelTypeId: "ae2e2603-db22-4314-8f1f-5c83d1b6db38"
 *         hsdLtr: 100
 *         hsdRatePerLitre: 94.5
 *         advancePurposeId: "f99d38f2-c6f0-4661-9a18-f0ea8614f4aa"
 *         advanceAmount: 9450
 *         remarks: "Diesel advance for long route"
 *         priority: true
 *         status: "Pending"
 *         otp: "847291"
 *         otpGeneratedAt: "2026-06-09T11:40:37.000Z"
 *         otpSentTo: "9876543210"
 *         clientId: 1024
 *         companyId: "comp-uuid"
 *         branchId: "branch-uuid"
 *         createdBy: "Uday Bhilme"
 *         createdById: "user-uuid"
 *         createdByRole: "Fleet Executive"
 *         createdAt: "2026-06-09T11:40:37.000Z"
 * 
 *     TripAdvanceRequestDocumentMeta:
 *       type: object
 *       required:
 *         - uniqueId
 *         - documentNumber
 *         - documentType
 *       properties:
 *         uniqueId:
 *           type: string
 *           description: Must match the uploaded file name prefix before "_"
 *           example: tripAdvance1
 *         documentNumber:
 *           type: string
 *           example: BILL-001
 *         documentType:
 *           type: string
 *           example: Advance Bill
 *         description:
 *           type: string
 *           example: Fuel bill
 *
 *     TripAdvanceRequestMultipart:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing Trip Advance Request payload.
 *         filesMeta:
 *           type: array
 *           description: Metadata for uploaded files.
 *           items:
 *             $ref: '#/components/schemas/TripAdvanceRequestDocumentMeta'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 *
 *     TripAdvanceRequestCreate:
 *       type: object
 *       required:
 *         - vehicleNumber
 *         - advanceTypeId
 *         - advancePurposeId
 *       properties:
 *         vehicleNumber:
 *           type: string
 *           description: >
 *             Vehicle registration number. This is the only field needed to resolve
 *             trip, driver, GPS, customer and fleet traffic. Everything else is
 *             auto-populated by the backend.
 *         advanceTypeId:
 *           type: string
 *           format: uuid
 *           description: Advance type ID from MST_FLT_Advance_Type (HSD / Cash / Happay / Challan)
 *         advancePurposeId:
 *           type: string
 *           format: uuid
 *           description: Advance purpose ID from MST_FLT_Sub_Advance_Type (Route Advance / Repair etc.)
 *         advanceAmount:
 *           type: number
 *           description: >
 *             Required when advanceType is Cash / Happay / Challan.
 *             Do NOT send for HSD — amount is auto-calculated from hsdLtr x latest diesel rate.
 *         hsdSourceId:
 *           type: string
 *           format: uuid
 *           description: >
 *             Required when advanceType is HSD.
 *             Determines if OTP is generated (Pump Credit) or not (OTP Fuel Company).
 *         fuelVendorId:
 *           type: string
 *           format: uuid
 *           description: >
 *             Required when advanceType is HSD.
 *             Vendor must have Diesel vendor purpose configured.
 *         hsdLtr:
 *           type: number
 *           description: >
 *             Required when advanceType is HSD. Must be greater than 0.
 *             advanceAmount is calculated as hsdLtr x latest diesel rate per litre.
 *         fuelCityId:
 *           type: string
 *           format: uuid
 *           description: >
 *             Optional for HSD. If not sent, falls back to the city configured on the fuel vendor.
 *             Required only if the fuel vendor has no city configured.
 *         fuelTypeId:
 *           type: string
 *           format: uuid
 *           description: >
 *             Optional for HSD. If not sent, backend auto-resolves HSD/Diesel fuel type
 *             from GeneralCode table.
 *         budgetedCash:
 *           type: number
 *           description: Planned cash budget for this trip. Default 0.
 *         budgetedDiesel:
 *           type: number
 *           description: Planned diesel budget for this trip. Default 0.
 *         remarks:
 *           type: string
 *           description: Optional notes about this advance request.
 *         priority:
 *           type: boolean
 *           description: Mark as urgent for faster approval. Default false.
 *         branchId:
 *           type: string
 *           format: uuid
 *           description: Optional. Injected from branch header if not sent.
 *       example:
 *         vehicleNumber: "HR-26-AB-1234"
 *         vehicleId: "4fda2c3a-5853-43e5-83ef-422431160854"
 *         advanceTypeId: "504af657-716c-4745-bfb2-d131cb45c224"
 *         advancePurposeId: "f99d38f2-c6f0-4661-9a18-f0ea8614f4aa"
 *         advanceAmount: 11
 *         tripId: "03f356d1-d89e-443a-bc8d-b8f2dfdc616d"
 *         tripNumber: "Trip016"
 *         hsdSourceId: "ae2e2603-db22-4314-8f1f-5c83d1b6db38"
 *         fuelVendorId: "11481a44-ecdb-40e3-ba43-c551a542e8fb"
 *         fuelCityId: "9b555f27-9003-4100-95c9-b5e689dcbd89"
 *         fuelTypeId: "ae2e2603-db22-4314-8f1f-5c83d1b6db38"
 *         fleetTrafficId: "edde7dd2-bb6c-4e6e-90a3-4caabe781424"
 *         fleetTrafficName: "North Zone"
 *         hsdLtr: 100
 *         budgetedCash: 5000
 *         budgetedDiesel: 300
 *         remarks: "4545"
 *         priority: true
 *
 *     TripAdvanceRequestUpdate:
 *       type: object
 *       properties:
 *         tripStatus:
 *           type: string
 *         driverName:
 *           type: string
 *         driverMobile:
 *           type: string
 *         gpsLatitude:
 *           type: number
 *         gpsLongitude:
 *           type: number
 *         gpsLocation:
 *           type: string
 *         gpsLocationDateTime:
 *           type: string
 *           format: date-time
 *         budgetedCash:
 *           type: number
 *         advanceGivenCash:
 *           type: number
 *         budgetedDiesel:
 *           type: number
 *         givenDiesel:
 *           type: number
 *         otherCashAdvance:
 *           type: number
 *         hsdLtr:
 *           type: number
 *         hsdRatePerLitre:
 *           type: number
 *         advanceAmount:
 *           type: number
 *         remarks:
 *           type: string
 *         priority:
 *           type: boolean
 *         status:
 *           type: string
 *         otp:
 *           type: string
 *         otpGeneratedAt:
 *           type: string
 *           format: date-time
 *         otpSentTo:
 *           type: string
 *       example:
 *         advanceAmount: 6000
 *         status: "Approved"
 *         remarks: "Updated diesel advance"
 *         priority: true
 */

/**
 * @swagger
 * tags:
 *   name: TripAdvanceRequest
 *   description: Fleet Trip Advance Request management
 */

/**
 * @swagger
 * paths:
 *   /tripAdvanceRequest/search-tripAdvanceRequest:
 *     post:
 *       summary: Get all trip advance requests with pagination, filter and search
 *       tags: [TripAdvanceRequest]
 *       security:
 *         - TokenAuth: []
 *           CompanyHeader: []
 *           RoleHeader: []
 *           BranchHeader: []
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
 *                     advanceRequestNo: "ADV-2025-0001"
 *                 filters:
 *                   type: object
 *                   example:
 *                     status: "Pending"
 *                     priority: true
 *                     createdAt: ["2025-01-01", "2025-06-01"]
 *       responses:
 *         200:
 *           description: List of trip advance requests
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
 *                       $ref: '#/components/schemas/TripAdvanceRequestBase'
 *
 *   /tripAdvanceRequest/details-tripAdvanceRequest/{id}:
 *     post:
 *       summary: Get trip advance request by ID
 *       tags: [TripAdvanceRequest]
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
 *           description: TripAdvanceRequest ID
 *       responses:
 *         200:
 *           description: TripAdvanceRequest details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceRequestBase'
 *
 *   /tripAdvanceRequest/add-tripAdvanceRequest:
 *     post:
 *       summary: Add a new trip advance request
 *       tags: [TripAdvanceRequest]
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
 *               $ref: '#/components/schemas/TripAdvanceRequestMultipart'
 *       responses:
 *         201:
 *           description: TripAdvanceRequest created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceRequestBase'
 *
 *   /tripAdvanceRequest/update-tripAdvanceRequest/{id}:
 *     put:
 *       summary: Update trip advance request by ID
 *       tags: [TripAdvanceRequest]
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
 *           description: TripAdvanceRequest ID
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               $ref: '#/components/schemas/TripAdvanceRequestMultipart'
 *       responses:
 *         200:
 *           description: TripAdvanceRequest updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceRequestBase'
 *
 *   /tripAdvanceRequest/cancel-tripAdvanceRequest/{id}:
 *     put:
 *       summary: Cancel trip advance request by ID
 *       tags: [TripAdvanceRequest]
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
 *           description: TripAdvanceRequest ID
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
 *           description: TripAdvanceRequest cancelled successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceRequestBase'
 *
 */

/**
 * @swagger
 * tags:
 *   name: TripAdvanceDisburse
 *   description: Trip Advance Disbursement management
 */

/**
 * @swagger
 * /tripAdvanceRequest/add-disburse:
 *   post:
 *     summary: Create a disbursement against a trip advance request
 *     tags: [TripAdvanceDisburse]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - advanceRequestId
 *               - disburseAmount
 *             properties:
 *               advanceRequestId:
 *                 type: string
 *                 format: uuid
 *               disburseAmount:
 *                 type: number
 *     responses:
 *       200:
 *         description: Disbursement created successfully
 */

/**
 * @swagger
 * /tripAdvanceRequest/search-disburse:
 *   post:
 *     summary: Search disbursements with pagination, filter and search
 *     tags: [TripAdvanceDisburse]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     responses:
 *       200:
 *         description: Disbursements fetched successfully
 */

/**
 * @swagger
 * /tripAdvanceRequest/happay-download:
 *   post:
 *     summary: Download Happay Excel for pending advance requests
 *     tags: [TripAdvanceDisburse]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     responses:
 *       200:
 *         description: Happay Excel generated successfully
 */

/**
 * @swagger
 * /tripAdvanceRequest/hsd-download:
 *   post:
 *     summary: Download HSD OTP pending requests as Excel
 *     tags: [TripAdvanceDisburse]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     responses:
 *       200:
 *         description: HSD Excel generated successfully
 */

/**
 * @swagger
 * /tripAdvanceRequest/happay-upload:
 *   post:
 *     summary: Upload Happay Excel to mark advance requests as disbursed
 *     tags: [TripAdvanceDisburse]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Happay upload processed successfully
 */

/**
 * @swagger
 * /tripAdvanceRequest/hsd-upload:
 *   post:
 *     summary: Upload HSD Excel to mark advance requests as disbursed
 *     tags: [TripAdvanceDisburse]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: HSD upload processed successfully
 */

/**
 * @swagger
 * /tripAdvanceRequest/unsettled-advance:
 *   post:
 *     summary: Get unsettled advance amounts (Cash + HSD) for a vehicle from open tripsheets
 *     tags: [TripAdvanceRequest]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleNumber
 *               - clientId
 *               - companyId
 *             properties:
 *               vehicleNumber:
 *                 type: string
 *                 example: "MH12AB1234"
 *               clientId:
 *                 type: integer
 *                 example: 1
 *               companyId:
 *                 type: string
 *                 example: "8f14e45f-ceea-467e-9b7f-6a9e5f8c7d20"
 *     responses:
 *       200:
 *         description: Unsettled advance fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Unsettled advance fetched successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     advReqHSDAmount:
 *                       type: number
 *                       example: 3200.50
 *                     advReqAmount:
 *                       type: number
 *                       example: 1500
 *       400:
 *         description: vehicleNumber is required
 *       404:
 *         description: No open tripsheets found for this vehicle
 */

router.all('*',authService.validate);

router.post('/search-tripAdvanceRequest' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-tripAdvanceRequest/:id' ,  async (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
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

async function addTripAdvanceRequest(req) {
    const body      = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    body.createdBy     = req.user.name;
    body.createdById   = req.user.id;
    body.createdByRole = req.user.role;
    body.clientId      = req.user.clientId;
    body.companyId     = req.headers['company'];
    body.branchId      = req.headers['branch'];
    return tripAdvanceRequestService.createTripAdvanceRequest(body, documents, req.files || []);
}

async function updateTripAdvanceRequest(req) {
    const body      = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    body.clientId      = req.user.clientId;
    body.companyId     = req.headers['company'];
    body.branchId      = req.headers['branch'];
    body.updateBy      = req.user.name;
    return tripAdvanceRequestService.updateTripAdvanceRequest(req.params.id, body, documents, req.files || []);
}

router.post('/add-tripAdvanceRequest', uploadDocument.any(), requestHandler(addTripAdvanceRequest));

router.put('/update-tripAdvanceRequest/:id', uploadDocument.any(), requestHandler(updateTripAdvanceRequest));

router.put('/cancel-tripAdvanceRequest/:id', requestHandler(async (req) => {
    req.body.updateBy = req.user.name;
    return tripAdvanceRequestService.cancelTripAdvanceRequest(req.params.id, req.body);
}));

// ─── DISBURSE ROUTES ─────────────────────────────────────────────────────────

router.post('/add-disburse', requestHandler(async (req) => {
    return tripAdvanceRequestService.createDisburse({
        ...req.body,
        disburseBy: req.user.name,
        createdById: req.user.id || req.user.userId,
        createdByRole: req.user.role,
    });
}));

router.post('/happay-download', requestHandler(async (req) => {
    const clientId = req.user.clientId;
    const companyId = req.headers['company'] || req.user.companyId;
    const { data } = await tripAdvanceRequestService.happayDownload(clientId, companyId);
    const excel = await exportReportToExcelAsync.exportReportToExcelAsync(data, clientId, 'happay');
    return { message: 'Happay excel generated', data: excel };
}));

router.post('/hsd-download', requestHandler(async (req) => {
    const clientId = req.user.clientId;
    const companyId = req.headers['company'] || req.user.companyId;
    const { data } = await tripAdvanceRequestService.hsdDownload(clientId, companyId);
    const excel = await exportReportToExcelAsync.exportReportToExcelAsync(data, clientId, 'HSD');
    return { message: 'HSD excel generated', data: excel };
}));

router.post('/happay-upload', uploadExcel.single('file'), requestHandler(async (req) => {
    if (!req.file) throw AppError.badRequest('Excel file is required');
    const fileType = path.extname(req.file.originalname).toLowerCase();
    return tripAdvanceRequestService.happayUpload(req.file.path, fileType, {
        disburseBy:    req.user.name,
        clientId:      req.user.clientId,
        companyId:     req.headers['company'] || req.user.companyId,
        createdByRole: req.user.role,
    });
}));

router.post('/hsd-upload', uploadExcel.single('file'), requestHandler(async (req) => {
    if (!req.file) throw AppError.badRequest('Excel file is required');
    const fileType = path.extname(req.file.originalname).toLowerCase();
    return tripAdvanceRequestService.hsdUpload(req.file.path, fileType, {
        disburseBy:    req.user.name,
        clientId:      req.user.clientId,
        companyId:     req.headers['company'] || req.user.companyId,
        createdByRole: req.user.role,
    });
}));

router.post('/unsettled-advance', requestHandler(async (req) => {
    const { body } = req;
    body.vehicleNumber = body.vehicleNumber
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    return tripAdvanceRequestService.getUnsettledAdvance(body);
}));

/**
 * @swagger
 * /tripAdvanceRequest/advance-type-summary:
 *   post:
 *     summary: Get advance type summary with total requests, approved, disbursed and balance amounts
 *     tags: [TripAdvanceRequest]
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               fromDate:
 *                 type: string
 *                 format: date
 *                 description: Optional from date filter (e.g. 2026-04-01)
 *               toDate:
 *                 type: string
 *                 format: date
 *                 description: Optional to date filter (e.g. 2026-10-13)
 *     responses:
 *       200:
 *         description: Advance type summary fetched successfully
 */
router.post('/advance-type-summary', requestHandler(async (req) => {
    const { body } = req;
    if (req.user.role !== "Super Admin") {
        body.clientId = req.user.clientId;
        body.companyId = req.headers['company'] || req.user.companyId;
    }
    return tripAdvanceRequestService.getAdvanceTypeSummary(body);
}));

module.exports = router;