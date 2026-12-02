const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const vehicleService = require("./vehicle.service");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const { normalizeFilesMeta } = require("../../../../shared/files/fileAttachmentService");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const AppError = require("../../../../shared/errors/AppError");
const {parseContractBody} = require("../../creditControl/contract/contract.validator");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     VehicleMaster:
 *       type: object
 *       required:
 *         - vehicleNumber
 *         - vehicleStatusId
 *         - registrationDate
 *         - ownershipType
 *         - ownerName
 *         - hypothecated
 *         - vehicleTypeId
 *         - segmentId
 *         - fleetTrafficId
 *         - fleetCoordinator
 *         - capacityRcTon
 *         - tareWeightTon
 *         - goodsWeightAllowedTon
 *         - grossWeightAllowedTon
 *         - dimensions
 *         - totalTyres
 *         - isAC
 *         - ledgerAccountNumber
 *         - make
 *         - modelNumber
 *         - yearOfManufacturing
 *         - chassisNumber
 *         - engineNumber
 *         - emissionStandard
 *         - dealerName
 *         - dealerType
 *         - purchaseDate
 *         - amcUpto
 *       properties:
 *         vehicleNumber:
 *           type: string
 *           example: "KA01AB12344"
 *         vehicleStatusId:
 *           type: string
 *           example: "Active"
 *         registrationDate:
 *           type: string
 *         ownershipType:
 *           type: string
 *         ownerName:
 *           type: string
 *         hypothecated:
 *           type: boolean
 *         vehicleTypeId:
 *           type: string
 *           example: "e53823e2-78cf-4606-8899-a52669b126be"
 *         segmentId:
 *           type: string
 *         fleetTrafficId:
 *           type: string
 *           example: "2416fc0c-36dd-4a89-8a17-60f212dde66d"
 *         fleetCoordinator:
 *           type: string
 *         capacityRcTon:
 *           type: number
 *         tareWeightTon:
 *           type: number
 *         goodsWeightAllowedTon:
 *           type: number
 *         grossWeightAllowedTon:
 *           type: number
 *         dimensions:
 *           type: number
 *         totalTyres:
 *           type: number
 *         isAC:
 *           type: boolean
 *         trailerId:
 *           type: string
 *         trailerNumber:
 *           type: string
 *         acType:
 *           type: boolean
 *         ledgerAccountNumber:
 *           type: string
 *         accountLedgerId:
 *           type: string
 *         accountHeadId:
 *           type: string
 *           description: Used to auto-create the default vehicle ledger when accountLedgerId/ledgerAccountNumber are not supplied.
 *         accountGroupId:
 *           type: string
 *           description: Used to auto-create the default vehicle ledger.
 *         accountSubGroupId:
 *           type: string
 *           description: Used to auto-create the default vehicle ledger.
 *         ledgerBranchId:
 *           type: string
 *           description: Branch used to auto-create the default vehicle ledger.
 *         make:
 *           type: string
 *         modelNumber:
 *           type: string
 *         yearOfManufacturing:
 *           type: number
 *         chassisNumber:
 *           type: string
 *         engineNumber:
 *           type: string
 *         emissionStandard:
 *           type: string
 *         dealerName:
 *           type: string
 *         dealerType:
 *           type: string
 *         purchaseDate:
 *           type: string
 *         amcUpto:
 *           type: string
 *         gpsDevices:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/GpsDevice'
 *         insurances:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InsuranceDetail'
 *         ownershipHistories:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/OwnershipHistory'
 *         preferredCustomers:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PreferredCustomer'
 *       example:
 *         vehicleNumber: "6537"
 *         vehicleStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         registrationDate: "2025-09-01T15:30:00.000Z"
 *         ownershipType: "Personal"
 *         ownerName: "John Doe"
 *         hypothecated: false
 *         vehicleTypeId: "e53823e2-78cf-4606-8899-a52669b126be"
 *         segmentId: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         fleetTrafficId: "2416fc0c-36dd-4a89-8a17-60f212dde66d"
 *         fleetCoordinator: "John Doe"
 *         capacityRcTon: 10
 *         tareWeightTon: 5
 *         goodsWeightAllowedTon: 15
 *         grossWeightAllowedTon: 15
 *         dimensions: 2.5
 *         totalTyres: 4
 *         isAC: true
 *         trailerId: "trl123"
 *         trailerNumber: "TRL001"
 *         acType: true
 *         ledgerAccountNumber: "123456789"
 *         accountHeadId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         accountGroupId: "b2c3d4e5-6789-01ab-cdef-2345678901bc"
 *         accountSubGroupId: "c3d4e5f6-7890-12ab-cdef-3456789012cd"
 *         ledgerBranchId: "d4e5f6a7-8901-23ab-cdef-4567890123de"
 *         make: "Toyota"
 *         modelNumber: "Camry"
 *         yearOfManufacturing: 2022
 *         chassisNumber: "123456789"
 *         engineNumber: "123456789"
 *         emissionStandard: "Euro 6"
 *         dealerName: "John Doe"
 *         dealerType: "Dealer"
 *         purchaseDate: "2025-09-01T15:30:00.000Z"
 *         amcUpto: "2025-09-01T15:30:00.000Z"
 *     VehicleMasterCreate:
 *       type: object
 *       required:
 *         - vehicleNumber
 *         - vehicleStatusId
 *         - registrationDate
 *         - ownershipType
 *         - ownerName
 *         - hypothecated
 *         - vehicleTypeId
 *         - segmentId
 *         - fleetTrafficId
 *         - fleetCoordinator
 *         - capacityRcTon
 *         - tareWeightTon
 *         - goodsWeightAllowedTon
 *         - grossWeightAllowedTon
 *         - dimensions
 *         - totalTyres
 *         - isAC
 *         - ledgerAccountNumber
 *         - make
 *         - modelNumber
 *         - yearOfManufacturing
 *         - chassisNumber
 *         - engineNumber
 *         - emissionStandard
 *         - dealerName
 *         - dealerType
 *         - purchaseDate
 *         - amcUpto
 *       properties:
 *         vehicleNumber:
 *           type: string
 *           example: "KA01AB12344"
 *         vehicleStatusId:
 *           type: string
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         registrationDate:
 *           type: string
 *           example: "2025-09-01T15:30:00.000Z"
 *         ownershipType:
 *           type: string
 *           example: "Personal"
 *         ownerName:
 *           type: string
 *           example: "John Doe"
 *         hypothecated:
 *           type: boolean
 *           example: false
 *         vehicleTypeId:
 *           type: string
 *           example: "e53823e2-78cf-4606-8899-a52669b126be"
 *         segmentId:
 *           type: string
 *           example: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         fleetTrafficId:
 *           type: string
 *           example: "2416fc0c-36dd-4a89-8a17-60f212dde66d"
 *         fleetCoordinator:
 *           type: string
 *           example: "John Doe"
 *         capacityRcTon:
 *           type: number
 *           example: 10
 *         tareWeightTon:
 *           type: number
 *           example: 5
 *         goodsWeightAllowedTon:
 *           type: number
 *           example: 15
 *         grossWeightAllowedTon:
 *           type: number
 *           example: 15
 *         dimensions:
 *           type: number
 *           example: 2.5
 *         totalTyres:
 *           type: number
 *           example: 4
 *         isAC:
 *           type: boolean
 *           example: true
 *         trailerId:
 *           type: string
 *           example: "trl123"
 *         trailerNumber:
 *           type: string
 *           example: "TRL001"
 *         acType:
 *           type: boolean
 *           example: true
 *         ledgerAccountNumber:
 *           type: string
 *           example: "123456789"
 *         make:
 *           type: string
 *           example: "Toyota"
 *         modelNumber:
 *           type: string
 *           example: "Camry"
 *         yearOfManufacturing:
 *           type: number
 *           example: 2022
 *         chassisNumber:
 *           type: string
 *           example: "123456789"
 *         engineNumber:
 *           type: string
 *           example: "123456789"
 *         emissionStandard:
 *           type: string
 *           example: "Euro 6"
 *         dealerName:
 *           type: string
 *           example: "John Doe"
 *         dealerType:
 *           type: string
 *           example: "Authorized"
 *         purchaseDate:
 *           type: string
 *           example: "2022-01-01"
 *         amcUpto:
 *           type: string
 *           example: "2025-01-01"
 *         gpsDevices:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/GpsDevice'
 *         example:
 *           gpsDevices:
 *             - deviceType: "AIS140"
 *               gpsVendorCode: "V001"
 *               gpsVendorName: "TrackMate"
 *         insurances:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InsuranceDetail'
 *         ownershipHistories:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/OwnershipHistory'
 *         preferredCustomers:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PreferredCustomer'
 *       example:
 *         vehicleNumber: "6537"
 *         vehicleStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         registrationDate: "2025-09-01T15:30:00.000Z"
 *         ownershipType: "Personal"
 *         ownerName: "John Doe"
 *         hypothecated: false
 *         vehicleTypeId: "b089517c-2b2b-4431-adc5-59b09c12a284"
 *         segmentId: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         fleetTrafficId: "2416fc0c-36dd-4a89-8a17-60f212dde66d"
 *         fleetCoordinator: "John Doe"
 *         capacityRcTon: 10
 *         tareWeightTon: 5
 *         goodsWeightAllowedTon: 15
 *         grossWeightAllowedTon: 15
 *         dimensions: 10
 *         totalTyres: 4
 *         isAC: true
 *         trailerId: "trl123"
 *         trailerNumber: "TRL001"
 *         acType: true
 *         ledgerAccountNumber: "123456789"
 *         make: "Toyota"
 *         modelNumber: "Camry"
 *         yearOfManufacturing: 2022
 *         chassisNumber: "123456789"
 *         engineNumber: "123456789"
 *         emissionStandard: "Euro 6"
 *         dealerName: "Toyota Dealer"
 *         dealerType: "Authorized"
 *         purchaseDate: "2025-09-01T15:30:00.000Z"
 *         amcUpto: "2025-09-01T15:30:00.000Z"
 *         gpsDevices:
 *             - deviceType: "AIS140"
 *               gpsVendorCode: "V001"
 *               gpsVendorName: "TrackMate"
 *         insurances:
 *             - insuranceVendor: "Third Party"
 *               insuranceCompany: "TrackMate"
 *               policyNumber: "V001"
 *               validFrom: "2025-09-01T15:30:00.000Z"
 *               validUpto: "2025-09-01T15:30:00.000Z"
 *               agentCode: "V001"
 *               agentName: "TrackMate"
 *               claimStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *               insuranceTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         ownershipHistories:
 *             - ownerName: "Personal"
 *               ownershipStartDate: "2025-09-01T15:30:00.000Z"
 *               ownershipEndDate: "2025-09-01T15:30:00.000Z"
 *         preferredCustomers:
 *             - customerId: "037b87d9-05ea-412e-ab0c-beb19ffff8d6"
 *               customerCode: "CUST0001"
 *               customerName: "APML"
 *     VehicleMasterUpdate:
 *       type: object
 *       required:
 *         - vehicleNumber
 *         - vehicleStatusId
 *         - registrationDate
 *         - ownershipType
 *         - ownerName
 *         - hypothecated
 *         - vehicleTypeId
 *         - segmentId
 *         - fleetTrafficId
 *         - fleetCoordinator
 *         - capacityRcTon
 *         - tareWeightTon
 *         - goodsWeightAllowedTon
 *         - grossWeightAllowedTon
 *         - dimensions
 *         - totalTyres
 *         - isAC
 *         - ledgerAccountNumber
 *         - make
 *         - modelNumber
 *         - yearOfManufacturing
 *         - chassisNumber
 *         - engineNumber
 *         - emissionStandard
 *         - dealerName
 *         - dealerType
 *         - purchaseDate
 *         - amcUpto
 *       properties:
 *         vehicleNumber:
 *           type: string
 *           example: "KA01AB12344"
 *         vehicleStatusId:
 *           type: string
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         registrationDate:
 *           type: string
 *           example: "2025-09-01T15:30:00.000Z"
 *         ownershipType:
 *           type: string
 *           example: "Personal"
 *         ownerName:
 *           type: string
 *           example: "John Doe"
 *         hypothecated:
 *           type: boolean
 *           example: false
 *         vehicleTypeId:
 *           type: string
 *           example: "b089517c-2b2b-4431-adc5-59b09c12a284"
 *         segmentId:
 *           type: string
 *           example: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         fleetTrafficId:
 *           type: string
 *           example: "2416fc0c-36dd-4a89-8a17-60f212dde66d"
 *         fleetCoordinator:
 *           type: string
 *           example: "John Doe"
 *         capacityRcTon:
 *           type: number
 *           example: 10
 *         tareWeightTon:
 *           type: number
 *           example: 5
 *         goodsWeightAllowedTon:
 *           type: number
 *           example: 15
 *         grossWeightAllowedTon:
 *           type: number
 *           example: 15
 *         dimensions:
 *           type: number
 *           example: 2.5
 *         totalTyres:
 *           type: number
 *           example: 4
 *         isAC:
 *           type: boolean
 *           example: true
 *         trailerId:
 *           type: string
 *           example: "trl123"
 *         trailerNumber:
 *           type: string
 *           example: "TRL001"
 *         acType:
 *           type: boolean
 *           example: true
 *         ledgerAccountNumber:
 *           type: string
 *           example: "123456789"
 *         make:
 *           type: string
 *           example: "Toyota"
 *         modelNumber:
 *           type: string
 *           example: "Camry"
 *         yearOfManufacturing:
 *           type: number
 *           example: 2022
 *         chassisNumber:
 *           type: string
 *           example: "123456789"
 *         engineNumber:
 *           type: string
 *           example: "123456789"
 *         emissionStandard:
 *           type: string
 *           example: "Euro 6"
 *         dealerName:
 *           type: string
 *           example: "Toyota Dealer"
 *         dealerType:
 *           type: string
 *           example: "Authorized"
 *         purchaseDate:
 *           type: string
 *           example: "2025-09-01T15:30:00.000Z"
 *         amcUpto:
 *           type: string
 *           example: "2025-09-01T15:30:00.000Z"
 *         gpsDevices:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/GpsDevice'
 *           example:
 *             - deviceType: "AIS140"
 *               gpsVendorCode: "V001"
 *               gpsVendorName: "TrackMate"
 *         insurances:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InsuranceDetail'
 *           example:
 *             - insuranceVendor: "Third Party"
 *               insuranceCompany: "TrackMate"
 *               policyNumber: "V001"
 *               validFrom: "2025-09-01T15:30:00.000Z"
 *               validUpto: "2025-09-01T15:30:00.000Z"
 *               agentCode: "V001"
 *               agentName: "TrackMate"
 *               claimStatusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *               insuranceTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         ownershipHistories:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/OwnershipHistory'
 *           example:
 *             - ownerName: "Personal"
 *               ownershipStartDate: "2025-09-01T15:30:00.000Z"
 *               ownershipEndDate: "2025-09-01T15:30:00.000Z"
 *         preferredCustomers:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PreferredCustomer'
 *           example:
 *             - customerId: "037b87d9-05ea-412e-ab0c-beb19ffff8d6"
 *               customerCode: "CUST0001"
 *               customerName: "APML"
 *
 * /vehicle/import-vehicle:
 *   post:
 *     summary: Import vehicle from Excel/CSV file
 *     tags: [Vehicle Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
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
 *         description: Vehicle imported successfully
 *       400:
 *         description: No file uploaded
 *       500:
 *         description: Import error
 */

/**
 * @swagger
 * tags:
 *   name: Vehicle Master
 *   description: Vehicle Master management APIs
 */

/**
 * @swagger
 * paths:
 *   /vehicle/search-vehicle:
 *     post:
 *       summary: Get all vehicle
 *       tags: [Vehicle Master]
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
 *           description: List of all vehicle
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/VehicleMaster'
 *
 *   /vehicle/details-vehicle/{id}:
 *     post:
 *       summary: Get vehicle by code
 *       tags: [Vehicle Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: vehicle id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: vehicle details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleMaster'
 *
 *   /vehicle/add-vehicle:
 *     post:
 *       summary: Add a new vehicle
 *       tags: [Vehicle Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/VehicleMasterCreate'
 *                 - type: object
 *                   properties:
 *                     documentsMeta:
 *                       type: string
 *                       description: JSON array. Each item must include uniqueId for matching uploaded files by order.
 *                     files:
 *                       type: array
 *                       items:
 *                         type: string
 *                         format: binary
 *       responses:
 *         201:
 *           description: vehicle created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleMaster'
 *
 *   /vehicle/update-vehicle/{id}:
 *     put:
 *       summary: Update an existing vehicle by code
 *       tags: [Vehicle Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: vehicle id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/VehicleMasterUpdate'
 *                 - type: object
 *                   properties:
 *                     documentsMeta:
 *                       type: string
 *                       description: JSON array. Each item must include uniqueId for matching uploaded files by order.
 *                     files:
 *                       type: array
 *                       items:
 *                         type: string
 *                         format: binary
 *       responses:
 *         200:
 *           description: vehicle updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleMaster'
 *
 *   /vehicle/delete-vehicle/{id}:
 *     delete:
 *       summary: Soft delete a vehicle
 *       tags: [Vehicle Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vehicle ID to soft delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vehicle deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: object
 *                     properties:
 *                       message:
 *                         type: string
 *                         example: Record deleted successfully
 *         404:
 *           description: Vehicle not found
 * /vehicle/import-vehicle:
 *   post:
 *     summary: Import vehicle from Excel/CSV file
 *     tags: [Vehicle Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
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
 *         description: Vehicle imported successfully
 *       400:
 *         description: No file uploaded
 *       500:
 *         description: Import error
 * /vehicle/attach-trailer:
 *   post:
 *     tags:
 *       - Vehicle
 *     summary: Attach a trailer vehicle to a tractor vehicle
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleId
 *               - trailerId
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 description: Tractor vehicle UUID
 *               trailerId:
 *                 type: string
 *                 description: Trailer vehicle UUID (where trailer is true)
 *               fromDate:
 *                 type: string
 *                 format: date-time
 *               remarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: Trailer attached to vehicle successfully
 *       404:
 *         description: Vehicle or trailer vehicle not found
 * /vehicle/detach-trailer:
 *   post:
 *     tags:
 *       - Vehicle
 *     summary: Detach trailer from a vehicle
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleId
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 description: Vehicle UUID
 *               toDate:
 *                 type: string
 *                 format: date-time
 *               remarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: Trailer detached from vehicle successfully
 *       404:
 *         description: Vehicle not found
 * /vehicle/trailer-history/{id}:
 *   post:
 *     tags:
 *       - Vehicle
 *     summary: Fetch trailer attachment history for a vehicle
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Vehicle ID
 *     responses:
 *       200:
 *         description: Vehicle trailer history fetched successfully
 */

const {fetchAllData , fetchById, softDeleteData} = require("../../../../shared/helpers/masterCreator")({table: 'MST_FLT_Vehicle'})

router.all("*" , authService.validate);

const ARRAY_FIELDS = ["gpsDevices", "insurances", "ownershipHistories", "preferredCustomers", "documents"];
const BOOLEAN_FIELDS = ["hypothecated", "isAC", "acType"];
const NUMBER_FIELDS = [
    "capacityRcTon",
    "tareWeightTon",
    "goodsWeightAllowedTon",
    "grossWeightAllowedTon",
    "dimensions",
    "totalTyres",
    "yearOfManufacturing",
    "initialKm",
];

function parseJsonValue(value) {
    if (typeof value !== "string") {
        return value;
    }

    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function normalizeVehicleMultipartBody(body) {
    ARRAY_FIELDS.forEach((field) => {
        if (body[field] !== undefined) {
            const parsed = parseJsonValue(body[field]);
            body[field] = Array.isArray(parsed) ? parsed : [parsed].filter(Boolean);
        }
    });

    BOOLEAN_FIELDS.forEach((field) => {
        if (body[field] !== undefined) {
            body[field] = body[field] === true || body[field] === "true";
        }
    });

    NUMBER_FIELDS.forEach((field) => {
        if (body[field] === undefined || body[field] === null) {
            return;
        }

        if (typeof body[field] === "string" && !body[field].trim()) {
            delete body[field];
            return;
        }

        const numericValue = Number(body[field]);
        if (Number.isNaN(numericValue)) {
            throw AppError.badRequest(`${field} must be a number`);
        }

        body[field] = numericValue;
    });

    return body;
}

router.post("/add-vehicle", uploadDocument.array("files"), requestHandler(async (req) => {
    const body = parseContractBody(req.body.data);
    normalizeVehicleMultipartBody(body);
    const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
    body.createdBy = req.user.name;
    body.companyId = req.headers['company'];
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return vehicleService.addVehicle(body, documentsMeta, req.files || [])
}));

const withVehicleSearchSummary = (result, where, req) => {
    return statusSummaryHelper.attachSearchStatusSummary(
        result,
        where,
        req,
        () => vehicleService.buildVehicleStatusSummary(where)
    );
};

router.post('/search-vehicle', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    const result = await fetchAllData(req);
    return withVehicleSearchSummary(result, req._masterCreatorWhere, req);
}));

router.put('/update-vehicle/:id', uploadDocument.array("files"), requestHandler(async (req) => {
    const {id} = req.params;
    const body = parseContractBody(req.body.data);
    normalizeVehicleMultipartBody(body);
    const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
    body.clientId = req.user.clientId;
    body.createdByRole = req.user.role;
    body.createdById = req.user.id;
    body.createdBy = req.user.name;
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    return vehicleService.updateVehicle(body, id, documentsMeta, req.files || [])
}));

router.post('/details-vehicle/:id',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    requestHandler(async (req) => {
        const vehicle = await fetchById(req);
        if (!vehicle) {
            throw AppError.notFound("Vehicle not found");
        }

        if (vehicle?.data?.data?.documents && Array.isArray(vehicle.data.data.documents)) {
            vehicle.data.data.documents = await mapAttachmentsWithSignedUrl(vehicle.data.data.documents);
        }

        return vehicle;
    })(req, res, next);
});

router.delete('/delete-vehicle/:id?', requestHandler(softDeleteData));

router.post("/attach-trailer", requestHandler(async (req) => {
    if (req.user?.role !== "Super Admin") {
        req.body.clientId = req.user?.clientId ?? 1000;
        req.body.companyId = req.headers["company"];
    }
    req.body.updateBy = req.user?.name || "System";
    return vehicleService.attachVehicleToTrailer(req.body);
}));

router.post("/detach-trailer", requestHandler(async (req) => {
    if (req.user?.role !== "Super Admin") {
        req.body.clientId = req.user?.clientId ?? 1000;
        req.body.companyId = req.headers["company"];
    }
    req.body.updateBy = req.user?.name || "System";
    return vehicleService.detachVehicleFromTrailer(req.body);
}));

router.post("/trailer-history/:id", requestHandler(async (req) => {
    const clientId = req.user?.role !== "Super Admin" ? req.user?.clientId : req.body?.clientId;
    const companyId = req.user?.role !== "Super Admin" ? req.headers["company"] : req.body?.companyId;
    return vehicleService.getVehicleTrailerHistory(req.params.id, clientId, companyId);
}));

module.exports = router;
