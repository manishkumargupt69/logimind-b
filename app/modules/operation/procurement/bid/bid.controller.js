const router = require("express").Router();
const prisma = require("../../../../shared/prisma/prisma");
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const bidService = require("./bid.service");
const { exportTableReport } = require("../../../../shared/reporting/reportDownloadService");
const {
    validateBidResponsePayload,
    validateSelectSuppliersPayload,
    validateRespondedFilter,
} = require("./bid.validator");

/**
 * @swagger
 * tags:
 *   name: BID Detail
 *   description: Supplier-side APIs for viewing and responding to assigned RFQs
 *
 * @swagger
 * /bid/list-bids:
 *   post:
 *     summary: List all bids assigned to a vendor
 *     description: >
 *       Supplier can view bids assigned to them and search by trip number, source, destination, or status.
 *       Displays summarized list of bids with supplier-specific details.
 *     tags: [BID Detail]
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
 *             type: object
 *             example:
 *               search:
 *                 responded: true
 *     responses:
 *       200:
 *         description: List of bids assigned to vendor
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalRecords:
 *                       type: integer
 *                       example: 2
 *                     totalPages:
 *                       type: integer
 *                       example: 1
 *                     currentPage:
 *                       type: integer
 *                       example: 1
 *                     data:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           tripId:
 *                             type: string
 *                             example: "trip-uuid"
 *                           tripNumber:
 *                             type: string
 *                             example: "TRIP-1001"
 *                           source:
 *                             type: string
 *                             example: "Delhi"
 *                           via:
 *                             type: string
 *                             example: "Agra"
 *                           destination:
 *                             type: string
 *                             example: "Mumbai"
 *                           legBehavior:
 *                             type: string
 *                             example: "Direct"
 *                           mode:
 *                             type: string
 *                             example: "Road"
 *                           tripStatus:
 *                             type: string
 *                             example: "Open"
 *                           statusId:
 *                             type: string
 *                             example: "status-uuid"
 *                           vehicleType:
 *                             type: string
 *                             example: "Truck"
 *                           supplierInfo:
 *                             type: object
 *                             properties:
 *                               supplierId:
 *                                 type: string
 *                                 example: "supplier-uuid"
 *                               vendorId:
 *                                 type: string
 *                                 example: "vendor-uuid"
 *                               vendorName:
 *                                 type: string
 *                                 example: "ABC Logistics"
 *                               vendorCode:
 *                                 type: string
 *                                 example: "VEND-001"
 *                               vendorAddress:
 *                                 type: string
 *                                 example: "123 Main St, Delhi"
 *                               contactPerson:
 *                                 type: string
 *                                 example: "John Doe"
 *                               contactPhone:
 *                                 type: string
 *                                 example: "+91-9876543210"
 *                               contactEmail:
 *                                 type: string
 *                                 example: "john@abc.com"
 *                               remark:
 *                                 type: string
 *                                 example: "Ready for dispatch"
 *       404:
 *         description: No trips found for this vendor
 */

/**
 * @swagger
 * /bid/details-bids/{bidId}:
 *   put:
 *     summary: Get bid details for a specific vendor
 *     description: >
 *       Retrieve detailed information about a specific bid assigned to a vendor.
 *       Automatically identifies if it's a VEHICLE, HANDLER, EQUIPMENT or RFQ bid using bidId.
 *     tags: [BID Detail]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: bidId
 *         required: true
 *         schema:
 *           type: string
 *         description: BID Header ID (from list-trip-supplier response)
 *         example: "b9fe3ab6-5d1c-4100-8cf7-3e3fe08b9a10"
 *     responses:
 *       200:
 *         description: Bid details based on type
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Vehicle Bid Details"
 *                 data:
 *                   type: object
 *                   properties:
 *                     type:
 *                       type: string
 *                       enum: [VEHICLE, HANDLER, EQUIPMENT, RFQ]
 *                       example: "VEHICLE"
 *                     bidId:
 *                       type: string
 *                       example: "b9fe3ab6-..."
 *                     bidNumber:
 *                       type: string
 *                       example: "BID-V-1772177395614"
 *                     askingPrice:
 *                       type: number
 *                       example: 1000
 *                     lastResponseDate:
 *                       type: string
 *                       nullable: true
 *                     tripNumber:
 *                       type: string
 *                       example: "trip003"
 *                     source:
 *                       type: string
 *                       example: "Delhi"
 *                     destination:
 *                       type: string
 *                       example: "Mumbai"
 *                     tripStatus:
 *                       type: string
 *                       example: "Allocated"
 *                     supplier:
 *                       type: object
 *                       properties:
 *                         bidSupplierId:
 *                           type: string
 *                         interested:
 *                           type: boolean
 *                         remark:
 *                           type: string
 *                           nullable: true
 *                         responses:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               id:
 *                                 type: string
 *                               price:
 *                                 type: number
 *                               remarks:
 *                                 type: string
 *                               scoreRanking:
 *                                 type: integer
 *                               ranking:
 *                                 type: string
 *                                 example: "L1"
 *                               responseDate:
 *                                 type: string
 *                               responseBy:
 *                                 type: string
 *       404:
 *         description: Bid not found or not assigned to this vendor
 */

/**
 * @swagger
 * /bid/bid-summary/{tripId}:
 *   put:
 *     summary: Get complete bid summary for a trip
 *     description: Returns vehicle, handler, equipment and RFQ bid summary with all vendor responses grouped by detail/item
 *     tags:
 *       - BID Detail
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - in: path
 *         name: tripId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Trip ID
 *         example: "7d2e8497-a832-4fda-aa65-0e6f17c1ceef"
 *     responses:
 *       200:
 *         description: Bid summary fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Bid summary
 *                 data:
 *                   type: object
 *                   properties:
 *                     vehicle:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         bidId:
 *                           type: string
 *                           example: "f2142324-5225-4c1d-a6f3-41d3cf7f46ad"
 *                         bidNumber:
 *                           type: string
 *                           example: "BID-V-1772527164542"
 *                         askingPrice:
 *                           type: number
 *                           example: 200
 *                         lastResponseDate:
 *                           type: string
 *                           format: date-time
 *                           example: "2026-03-09 10:45:37"
 *                         vendors:
 *                           type: array
 *                           items:
 *                             $ref: '#/components/schemas/VendorResponse'
 *                     handler:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         headerId:
 *                           type: string
 *                           example: "c1c73afa-f062-4488-acb7-842d1e91c55e"
 *                         ownershipType:
 *                           type: string
 *                           example: "MARKET"
 *                         bidId:
 *                           type: string
 *                           example: "e35e93ae-32de-4f9b-a9ac-f0e0a50042f2"
 *                         bidNumber:
 *                           type: string
 *                           example: "BID-H-1772527249442"
 *                         askingPrice:
 *                           type: number
 *                           example: 400
 *                         lastResponseDate:
 *                           type: string
 *                           format: date-time
 *                           example: "2026-03-09 10:45:37"
 *                         details:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               detailId:
 *                                 type: string
 *                                 example: "73e6228e-cedb-4d28-9336-f924e3b51817"
 *                               handlerCount:
 *                                 type: integer
 *                                 example: 2
 *                               employeeId:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               employeeName:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               contact:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               location:
 *                                 type: string
 *                                 example: "Abcd - Haryana - Gurugram - 122004"
 *                               timeFrom:
 *                                 type: string
 *                                 format: date-time
 *                                 example: "2026-03-02 05:10:04"
 *                               timeTo:
 *                                 type: string
 *                                 format: date-time
 *                                 example: "2026-03-04 05:10:06"
 *                               selectedVendorId:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               selectedVendorName:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               vendors:
 *                                 type: array
 *                                 items:
 *                                   $ref: '#/components/schemas/VendorResponse'
 *                     equipment:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         headerId:
 *                           type: string
 *                           example: "4e77c7af-1065-4dbc-8c83-8f534729d630"
 *                         ownershipType:
 *                           type: string
 *                           example: "MARKET"
 *                         bidId:
 *                           type: string
 *                           example: "332d10cb-f7f9-45a1-bf72-8b15b5737a55"
 *                         bidNumber:
 *                           type: string
 *                           example: "BID-E-1772527249466"
 *                         askingPrice:
 *                           type: number
 *                           example: 600
 *                         lastResponseDate:
 *                           type: string
 *                           format: date-time
 *                           example: "2026-03-09 10:45:37"
 *                         details:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               detailId:
 *                                 type: string
 *                                 example: "1d7fa619-bc06-42e9-b407-761bcb542592"
 *                               equipmentId:
 *                                 type: string
 *                                 example: "fb947ad6-f924-4d02-a2ba-aa1195b9fae3"
 *                               equipmentName:
 *                                 type: string
 *                                 example: "Fork Lift"
 *                               equipmentCode:
 *                                 type: string
 *                                 example: "EQP002"
 *                               quantity:
 *                                 type: integer
 *                                 example: 1
 *                               location:
 *                                 type: string
 *                                 example: "Abcd - Haryana - Gurugram - 122004"
 *                               timeFrom:
 *                                 type: string
 *                                 format: date-time
 *                                 example: "2026-03-03 05:10:37"
 *                               timeTo:
 *                                 type: string
 *                                 format: date-time
 *                                 example: "2026-03-04 05:10:39"
 *                               selectedVendorId:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               selectedVendorName:
 *                                 type: string
 *                                 nullable: true
 *                                 example: null
 *                               vendors:
 *                                 type: array
 *                                 items:
 *                                   $ref: '#/components/schemas/VendorResponse'
 *                     rfq:
 *                       type: array
 *                       nullable: true
 *                       items:
 *                         type: object
 *                         properties:
 *                           bidId:
 *                             type: string
 *                             example: "uuid"
 *                           bidNumber:
 *                             type: string
 *                             example: "BID-R-123"
 *                           rfqId:
 *                             type: string
 *                             example: "uuid"
 *                           rfqNumber:
 *                             type: string
 *                             example: "RFQ-001"
 *                           askingPrice:
 *                             type: number
 *                             example: 1000
 *                           lastResponseDate:
 *                             type: string
 *                             format: date-time
 *                             example: "2026-03-09 10:45:37"
 *                           items:
 *                             type: array
 *                             items:
 *                               type: object
 *                               properties:
 *                                 itemId:
 *                                   type: string
 *                                   example: "uuid"
 *                                 itemName:
 *                                   type: string
 *                                   example: "Steel Rod"
 *                                 itemCode:
 *                                   type: string
 *                                   example: "ITM001"
 *                                 quantity:
 *                                   type: integer
 *                                   example: 10
 *                                 vendors:
 *                                   type: array
 *                                   items:
 *                                     $ref: '#/components/schemas/VendorResponse'
 *       404:
 *         description: Trip not found
 *       500:
 *         description: Internal server error
 *
 */

/**
 * @swagger
 * /bid/pending-bids:
 *   post:
 *     summary: Get pending vehicle bids for all trips assigned to a vendor
 *     description: >
 *       Returns only pending vehicle bid records where a trip has a vehicle bid
 *       but no final vehicle supplier has been selected yet.
 *       This is the same vehicle-only digest used by the pending bid cron job.
 *     tags: [BID Detail]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             example: {}
 *     responses:
 *       200:
 *         description: Pending vehicle bids retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Pending vehicle bids retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     generatedAt:
 *                       type: string
 *                       format: date-time
 *                     totalRecords:
 *                       type: integer
 *                       example: 1
 *                     data:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           source:
 *                             type: string
 *                             example: Delhi
 *                           destination:
 *                             type: string
 *                             example: Mumbai
 *                           mode:
 *                             type: string
 *                             nullable: true
 *                             example: Road
 *                           vehicleType:
 *                             type: string
 *                             nullable: true
 *                             example: Truck
 *                           totalWeight:
 *                             type: number
 *                             format: float
 *                             example: 1200
 *                           totalVolume:
 *                             type: number
 *                             format: float
 *                             example: 45
 *                             properties:
 *                               vendorId:
 *                                 type: string
 *                                 format: uuid
 *                               vendorName:
 *                                 type: string
 *                               vendorCode:
 *                                 type: string
 *                           askingPrice:
 *                             type: number
 *                             format: float
 *                             nullable: true
 *                             example: 25000
 *                           bid:
 *                             type: object
 *                             nullable: true
 *                             properties:
 *                               bidId:
 *                                 type: string
 *                                 format: uuid
 *                                 nullable: true
 *                               lastResponseDate:
 *                                 type: string
 *                                 format: date-time
 *                                 nullable: true
 *                               suppliers:
 *                                 type: array
 *                                 items:
 *                                   type: object
 *                                   properties:
 *                                     vendorId:
 *                                       type: string
 *                                       format: uuid
 *                                     vendorName:
 *                                       type: string
 *                                       nullable: true
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

/**
 * @swagger
 * /bid/update-supplier-response/{bidId}:
 *   put:
 *     summary: Submit or update supplier response for a bid
 *     description: >
 *       Vendor submits their response for an assigned bid.
 *       - **NOT INTERESTED**: Set interested=false, clears all responses
 *       - **VEHICLE**: Single price + driver/vehicle info
 *       - **HANDLER**: Per-detail price + handler employee info
 *       - **EQUIPMENT**: Per-detail price + equipment operator info
 *       - **GOODS_AND_SERVICES**: Per-item price response
 *     tags: [BID Detail]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: bidId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: BID Header ID
 *         example: "d02e7fd5-513d-421a-9fc5-f04b0ef1ee08"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - interested
 *             properties:
 *               interested:
 *                 type: boolean
 *                 description: "true = interested, false = not interested (clears all responses)"
 *                 example: true
 *               remark:
 *                 type: string
 *                 nullable: true
 *                 description: General remark from supplier
 *                 example: "We can fulfill this requirement"
 *
 *               # ── VEHICLE fields ───────────────────────────────────────
 *               price:
 *                 type: number
 *                 description: "**VEHICLE only** — Quoted price for vehicle"
 *                 example: 4500
 *               remarks:
 *                 type: string
 *                 nullable: true
 *                 description: "**VEHICLE only** — Additional remarks"
 *                 example: "Price includes toll charges"
 *               summary:
 *                 type: string
 *                 nullable: true
 *                 description: Optional AI/customer conversation summary
 *                 example: "Supplier confirmed vehicle availability"
 *               transcription:
 *                 type: string
 *                 nullable: true
 *                 description: Optional call/chat transcription
 *                 example: "Vehicle is available for tomorrow pickup"
 *               sentiment:
 *                 type: string
 *                 nullable: true
 *                 description: Optional sentiment label
 *                 example: "positive"
 *               userId:
 *                 type: string
 *                 nullable: true
 *                 description: Optional user id. Defaults to logged-in user.
 *               userName:
 *                 type: string
 *                 nullable: true
 *                 description: Optional user name. Defaults to logged-in user.
 *               driverName:
 *                 type: string
 *                 nullable: true
 *                 description: "**VEHICLE only** — Driver name"
 *                 example: "Ramesh Kumar"
 *               driverContact:
 *                 type: string
 *                 nullable: true
 *                 description: "**VEHICLE only** — Driver contact number"
 *                 example: "9876543210"
 *               driverCode:
 *                 type: string
 *                 nullable: true
 *                 description: "**VEHICLE only** — Driver code"
 *                 example: "DR001"
 *               vehicleNumber:
 *                 type: string
 *                 nullable: true
 *                 description: "**VEHICLE only** — Vehicle registration number"
 *                 example: "UP21BS4470"
 *
 *               # ── HANDLER / EQUIPMENT fields ───────────────────────────
 *               response:
 *                 type: array
 *                 description: "**HANDLER / EQUIPMENT / GOODS_AND_SERVICES** — Per detail/item responses"
 *                 items:
 *                   type: object
 *                   properties:
 *                     # HANDLER
 *                     tripHandlerDetailId:
 *                       type: string
 *                       description: "**HANDLER only** — Handler detail ID"
 *                       example: "669b5236-4200-4e60-b054-5071761e3235"
 *                     # EQUIPMENT
 *                     tripEquipmentDetailId:
 *                       type: string
 *                       description: "**EQUIPMENT only** — Equipment detail ID"
 *                       example: "72afe1b4-f209-49fe-a998-9270609ef328"
 *                     price:
 *                       type: number
 *                       description: Quoted price for this detail
 *                       example: 300
 *                     remarks:
 *                       type: string
 *                       nullable: true
 *                       example: "Available at location"
 *                     summary:
 *                       type: string
 *                       nullable: true
 *                       example: "Supplier confirmed availability"
 *                     transcription:
 *                       type: string
 *                       nullable: true
 *                       example: "We can provide this resource"
 *                     sentiment:
 *                       type: string
 *                       nullable: true
 *                       example: "positive"
 *                     userId:
 *                       type: string
 *                       nullable: true
 *                     userName:
 *                       type: string
 *                       nullable: true
 *                     # HANDLER info
 *                     handlerInfo:
 *                       type: array
 *                       description: "**HANDLER only** — Employee details for this handler slot"
 *                       items:
 *                         type: object
 *                         required:
 *                           - employeeName
 *                           - employeeContact
 *                           - empCode
 *                         properties:
 *                           employeeName:
 *                             type: string
 *                             example: "John Doe"
 *                           employeeContact:
 *                             type: string
 *                             example: "9876543210"
 *                           empCode:
 *                             type: string
 *                             example: "EMP001"
 *                           employeeId:
 *                             type: string
 *                             nullable: true
 *                             example: null
 *                           vendorEmployeeId:
 *                             type: string
 *                             nullable: true
 *                             example: null
 *                     # EQUIPMENT info
 *                     equipmentInfo:
 *                       type: array
 *                       description: "**EQUIPMENT only** — Operator details for this equipment slot"
 *                       items:
 *                         type: object
 *                         required:
 *                           - operatorName
 *                           - operatorContact
 *                           - equipmentSrNo
 *                         properties:
 *                           operatorName:
 *                             type: string
 *                             example: "Jane Doe"
 *                           operatorContact:
 *                             type: string
 *                             example: "9876543210"
 *                           equipmentSrNo:
 *                             type: string
 *                             example: "SN-EQP-001"
 *
 *           examples:
 *             Not Interested:
 *               summary: Vendor marks as not interested
 *               value:
 *                 interested: false
 *                 remark: "Currently not available"
 *
 *             Vehicle Response:
 *               summary: VEHICLE — price + driver/vehicle info
 *               value:
 *                 interested: true
 *                 remark: "We can provide the vehicle"
 *                 price: 4500
 *                 remarks: "Price includes toll charges"
 *                 driverName: "Ramesh Kumar"
 *                 driverContact: "9876543210"
 *                 driverCode: "DR001"
 *                 vehicleNumber: "UP21BS4470"
 *
 *             Handler Response:
 *               summary: HANDLER — per detail price + handler employee info
 *               value:
 *                 interested: true
 *                 remark: "We can provide handlers"
 *                 response:
 *                   - tripHandlerDetailId: "669b5236-4200-4e60-b054-5071761e3235"
 *                     price: 300
 *                     remarks: "Available at Delhi location"
 *                     handlerInfo:
 *                       - employeeName: "John Doe"
 *                         employeeContact: "9876543210"
 *                         empCode: "EMP001"
 *                         employeeId: null
 *                         vendorEmployeeId: null
 *                       - employeeName: "Jane Smith"
 *                         employeeContact: "9876543211"
 *                         empCode: "EMP002"
 *                         employeeId: null
 *                         vendorEmployeeId: null
 *                   - tripHandlerDetailId: "b43c8862-dce4-41ef-9796-2bc250cbb6ce"
 *                     price: 100
 *                     remarks: "Available at Manesar"
 *                     handlerInfo:
 *                       - employeeName: "Alice"
 *                         employeeContact: "9876543212"
 *                         empCode: "EMP003"
 *
 *             Equipment Response:
 *               summary: EQUIPMENT — per detail price + operator info
 *               value:
 *                 interested: true
 *                 remark: "Equipment available"
 *                 response:
 *                   - tripEquipmentDetailId: "72afe1b4-f209-49fe-a998-9270609ef328"
 *                     price: 600
 *                     remarks: "Forklift available at Delhi"
 *                     equipmentInfo:
 *                       - operatorName: "Bob Operator"
 *                         operatorContact: "9876543213"
 *                         equipmentSrNo: "SN-EQP-001"
 *                   - tripEquipmentDetailId: "bad4bccf-67c1-4a5d-8c99-7f4645fc7052"
 *                     price: 800
 *                     remarks: "Printer available at Manesar"
 *                     equipmentInfo:
 *                       - operatorName: "Charlie Operator"
 *                         operatorContact: "9876543214"
 *                         equipmentSrNo: "SN-EQP-002"
 *
 *             RFQ Response:
 *               summary: GOODS_AND_SERVICES — per item price
 *               value:
 *                 interested: true
 *                 remark: "We can supply the items"
 *                 response:
 *                   - price: 1500
 *                     remarks: "Steel rod available"
 *                   - price: 2000
 *                     remarks: "Cement bags available"
 *
 *     responses:
 *       200:
 *         description: Response recorded successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   nullable: true
 *             examples:
 *               Not Interested:
 *                 value:
 *                   message: "Supplier marked as not interested"
 *                   data:
 *                     bidSupplierId: "eafc03e4-2dc1-4898-b7a0-4be68d340192"
 *                     interested: false
 *               Vehicle:
 *                 value:
 *                   message: "Vehicle response recorded successfully"
 *                   data:
 *                     id: "2aad5744-b55c-42ac-882d-47813dee7c51"
 *                     price: 4500
 *                     ranking: "L1"
 *                     scoreRanking: 1
 *               Handler:
 *                 value:
 *                   message: "Handler response recorded successfully"
 *                   data: null
 *               Equipment:
 *                 value:
 *                   message: "Equipment response recorded successfully"
 *                   data: null
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *             examples:
 *               Not Found:
 *                 value:
 *                   message: "BID Supplier not found"
 *               Missing BidId:
 *                 value:
 *                   message: "BID ID is required."
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Bid not found
 */

/**
 * @swagger
 * /bid/select-supplier/{tripId}:
 *   put:
 *     summary: Select suppliers for vehicle, handler, and equipment
 *     description: >
 *       Select final suppliers for a trip in a single API call.
 *       - VEHICLE: Single vendor — object with bidSupplierId
 *       - HANDLER: Array — each entry has bidSupplierId + detailIds (diff vendor per detail supported)
 *       - EQUIPMENT: Array — each entry has bidSupplierId + detailIds (diff vendor per detail supported)
 *       All three types are optional. If all selections done, trip status → "Quotation Confirmed".
 *     tags: [BID Detail]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: tripId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *           example: "7d2e8497-a832-4fda-aa65-0e6f17c1ceef"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               vehicle:
 *                 type: object
 *                 nullable: true
 *                 description: Single vendor for whole trip
 *                 properties:
 *                   bidSupplierId:
 *                     type: string
 *                     example: "097b294d-fe3e-494e-bbdd-17686c3040ed"
 *               handler:
 *                 type: array
 *                 nullable: true
 *                 description: Array of vendor-detail assignments — diff vendor per detail allowed
 *                 items:
 *                   type: object
 *                   required:
 *                     - bidSupplierId
 *                     - detailIds
 *                   properties:
 *                     bidSupplierId:
 *                       type: string
 *                       example: "1a2b3c4d-1234-5678-abcd-ef1234567890"
 *                     detailIds:
 *                       type: array
 *                       description: Handler detail IDs to assign this vendor to
 *                       items:
 *                         type: string
 *                       example: ["7990c805-782d-4b44-bc0a-ab8fefaf8827"]
 *               equipment:
 *                 type: array
 *                 nullable: true
 *                 description: Array of vendor-detail assignments — diff vendor per detail allowed
 *                 items:
 *                   type: object
 *                   required:
 *                     - bidSupplierId
 *                     - detailIds
 *                   properties:
 *                     bidSupplierId:
 *                       type: string
 *                       example: "5e6f7g8h-5678-9012-bcde-fg5678901234"
 *                     detailIds:
 *                       type: array
 *                       description: Equipment detail IDs to assign this vendor to
 *                       items:
 *                         type: string
 *                       example: ["ad76d1f4-8059-433e-a726-247c73b59b0d"]
 *           examples:
 *             All three — same vendor all details:
 *               value:
 *                 vehicle:
 *                   bidSupplierId: "097b294d-fe3e-494e-bbdd-17686c3040ed"
 *                 handler:
 *                   - bidSupplierId: "1a2b3c4d-1234-5678-abcd-ef1234567890"
 *                     detailIds: ["7990c805-782d-4b44-bc0a-ab8fefaf8827", "6332aeac-bce6-4b0b-ae37-0753f8303c9a"]
 *                 equipment:
 *                   - bidSupplierId: "5e6f7g8h-5678-9012-bcde-fg5678901234"
 *                     detailIds: ["ad76d1f4-8059-433e-a726-247c73b59b0d"]
 *             Handler — diff vendor per detail:
 *               value:
 *                 handler:
 *                   - bidSupplierId: "1a2b3c4d-1234-5678-abcd-ef1234567890"
 *                     detailIds: ["7990c805-782d-4b44-bc0a-ab8fefaf8827"]
 *                   - bidSupplierId: "9z8y7x6w-9876-5432-wxyz-ab9876543210"
 *                     detailIds: ["6332aeac-bce6-4b0b-ae37-0753f8303c9a"]
 *             Equipment — diff vendor per detail:
 *               value:
 *                 equipment:
 *                   - bidSupplierId: "5e6f7g8h-5678-9012-bcde-fg5678901234"
 *                     detailIds: ["ad76d1f4-8059-433e-a726-247c73b59b0d"]
 *                   - bidSupplierId: "2a3b4c5d-2345-6789-bcde-gh2345678901"
 *                     detailIds: ["43d7fdf6-6376-47cc-8f79-277866132a57"]
 *             Vehicle only:
 *               value:
 *                 vehicle:
 *                   bidSupplierId: "097b294d-fe3e-494e-bbdd-17686c3040ed"
 *     responses:
 *       200:
 *         description: Supplier selected successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "All suppliers selected successfully — Trip confirmed"
 *                 data:
 *                   type: object
 *                   properties:
 *                     tripId:
 *                       type: string
 *                       example: "7d2e8497-a832-4fda-aa65-0e6f17c1ceef"
 *                     vendor:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         id:
 *                           type: string
 *                         name:
 *                           type: string
 *                           example: "Tata Motors Ltd"
 *                         code:
 *                           type: string
 *                           example: "VEND-001"
 *                     status:
 *                       type: object
 *                       properties:
 *                         id:
 *                           type: string
 *                         codeValue:
 *                           type: string
 *                           example: "Quotation Confirmed"
 *                     allSelected:
 *                       type: boolean
 *                       example: true
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *             examples:
 *               Not Interested:
 *                 value:
 *                   message: "Vehicle supplier is not interested"
 *               No Quote:
 *                 value:
 *                   message: "Handler supplier has not submitted a quote yet"
 *               Missing DetailIds:
 *                 value:
 *                   message: "detailIds required for handler selection"
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Bid Supplier not found
 */

/**
 * @swagger
 * /bid/status-count:
 *   post:
 *     summary: Get bid supplier status count for logged in vendor
 *     description: >
 *       Returns count of bid suppliers grouped by their status for the logged in vendor.
 *       vendorId is automatically taken from the logged in user — no need to pass it.
 *     tags: [BID Detail]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     responses:
 *       200:
 *         description: Bid supplier status count retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Bid supplier status count retrieved successfully"
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       statusId:
 *                         type: string
 *                         format: uuid
 *                         example: "ea287697-db73-4cda-9f07-a621c673c0e6"
 *                       statusName:
 *                         type: string
 *                         nullable: true
 *                         example: "Interested"
 *                       count:
 *                         type: integer
 *                         example: 3
 *             examples:
 *               Success:
 *                 value:
 *                   message: "Bid supplier status count retrieved successfully"
 *                   data:
 *                     - statusId: "uuid1"
 *                       statusName: "Created"
 *                       count: 2
 *                     - statusId: "uuid2"
 *                       statusName: "Interested"
 *                       count: 3
 *                     - statusId: "uuid3"
 *                       statusName: "Not Interested"
 *                       count: 1
 *                     - statusId: "uuid4"
 *                       statusName: "Responded"
 *                       count: 2
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

async function resolveVendorId(req) {
    const user = req.user;
    if (!user) return null;

    if (user.vendorId) return user.vendorId;

    if (Array.isArray(user.userVendor) && user.userVendor.length > 0) {
        const vId = user.userVendor[0]?.vendorId;
        if (vId) return vId;
    }

    if (user.vendorTeam?.vendorId) return user.vendorTeam.vendorId;
    if (user.vendorTeamId) {
        const team = await prisma.MST_ACT_Vendor_Team.findUnique({
            where: { id: user.vendorTeamId },
            select: { vendorId: true }
        });
        if (team?.vendorId) return team.vendorId;
    }

    if (user.id) {
        const dbUser = await prisma.MST_ADM_User.findUnique({
            where: { id: user.id },
            select: {
                vendorId: true,
                vendorTeam: { select: { vendorId: true } },
                userVendor: { select: { vendorId: true } }
            }
        });
        if (dbUser) {
            return dbUser.vendorId || dbUser.userVendor?.[0]?.vendorId || dbUser.vendorTeam?.vendorId || null;
        }
    }

    return null;
}

router.all("*", authService.validate);

router.post("/list-bids", requestHandler(async (req) => {
    validateRespondedFilter(req.body.responded);
    const vendorId = await resolveVendorId(req);
    const result = await bidService.listBids({
        userId: req.user.id,
        responded: req.body.responded,
        vendorId,
    });
    const data = result?.data?.data || [];

    if (req.body.Excel) return exportTableReport({ format: "excel", data, req, table: "OPS_BID_Header" });
    if (req.body.Csv) return exportTableReport({ format: "csv", data, req, table: "OPS_BID_Header" });
    if (req.body.Pdf) return exportTableReport({ format: "pdf", data, req, table: "OPS_BID_Header" });

    return result;
}));

router.put("/details-bids/:bidId", requestHandler(async (req) => {
    const vendorId = await resolveVendorId(req);
    return bidService.getBidDetails({ bidId: req.params.bidId, vendorId });
}));

router.put("/bid-summary/:tripId", requestHandler(async (req) => {
    return bidService.getBidSummary(req.params.tripId);
}));

router.post("/pending-bids", requestHandler(async () => {
    return bidService.getPendingTripBids();
}));

router.put("/update-supplier-response/:bidId", requestHandler(async (req) => {
    validateBidResponsePayload(req.body);
    const vendorId = await resolveVendorId(req);
    const body = {
        ...req.body,
        vendorId,
        userId: req.body.userId || req.user.id || null,
        userName: req.body.userName || req.user.name || null,
        latitude: commonUtility.parseCoordinate(req.headers['latitude'] || req.body.latitude),
        longitude: commonUtility.parseCoordinate(req.headers['longitude'] || req.body.longitude),
        source: req.body.source || req.user?.loginSource || 'WEB',
    };

    if (Array.isArray(body.response)) {
        body.response = body.response.map((item) => ({
            ...item,
            userId: item.userId || body.userId,
            userName: item.userName || body.userName,
        }));
    }

    return bidService.updateSupplierResponse(body, req.params.bidId, vendorId);
}));

router.put("/select-supplier/:tripId", requestHandler(async (req) => {
    validateSelectSuppliersPayload(req.body);
    const body = { ...req.body, selectedBy: req.user.name };
    return bidService.selectSuppliers(body, req.params.tripId);
}));

router.post("/status-count", requestHandler(async (req) => {
    const vendorId = await resolveVendorId(req);
    return bidService.getBidStatusSummary(vendorId);
}));

module.exports = router;
