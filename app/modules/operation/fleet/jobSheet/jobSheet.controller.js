const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const prisma = require("../../../../shared/prisma/prisma");
const jobSheetService = require("./jobSheet.service");
const { printJobSheet } = require('./jobSheet.print');

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'FLT_JobSheet_Header' });


const parseJobSheetBody = (input) => {
    if (!input) return {};
    if (typeof input !== "string") return input;

    try {
        return JSON.parse(input);
    } catch {
        throw AppError.badRequest("Invalid JSON format in request data");
    }
};

const withJobSheetSearchSummary = async (result, where, req) => {
    if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
        return result;
    }
 
    const tasks = [
        where ? jobSheetService.buildJobSheetStatusSummary(where) : { total: result.data.totalRecords, byStatus: [] },
        where ? jobSheetService.buildJobSheetTypeSummary(where) : { total: result.data.totalRecords, byType: [] },
    ];

    const shouldIncludeTrend = req?.body?.includeTrend === true || Boolean(req?.body?.trendPeriod);
    if (shouldIncludeTrend && where) {
        tasks.push(
            jobSheetService.buildJobSheetTrendSummary({
                where,
                period: req.body.trendPeriod || "WEEKLY",
                date: req.body.trendDate || req.body.date,
                view: req.body.trendView || "DAY_WISE",
                dateField: req.body.trendDateField || "createdAt",
                typeField: req.body.trendTypeField || "typeId",
                typeCodeType: req.body.trendTypeCodeType || "JobSheetType",
            })
        );
    }

    const [ statusSummary, typeSummary, trend ] = await Promise.all(tasks);
 
    return {
        ...result,
        data: {
            ...(result?.data || {}),
            statusSummary,
            typeSummary,
            ...(trend ? { trend } : {}),
        },
    };
};

/**
 * @swagger
 * components:
 *   schemas:
 *     JobSheetBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         jobSheetNumber:
 *           type: string
 *         locationId:
 *           type: string
 *           format: uuid
 *         locationName:
 *           type: string
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         vehicleNumber:
 *           type: string
 *         typeId:
 *           type: string
 *           format: uuid
 *         workshopType:
 *           type: string
 *           description: Own or Outside
 *         workshopVendorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vendorName:
 *           type: string
 *         driverId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         driverName:
 *           type: string
 *         driverMobile:
 *           type: string
 *         vehicleInDate:
 *           type: string
 *           format: date-time
 *         vehicleOutDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         prevKmReading:
 *           type: number
 *         kmReading:
 *           type: number
 *         addKmRun:
 *           type: number
 *         kmRun:
 *           type: number
 *         expectedCompletionDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         actualCompletionDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         supervisorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         supervisorName:
 *           type: string
 *         tyreSupervisorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         bodySupervisorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         bodySupervisorName:
 *           type: string
 *         remarks:
 *           type: string
 *         attachments:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetDocument'
 *         driverComplaints:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetDriverComplaint'
 *         ormHistory:
 *           type: array
 *           description: Read-only ORM transactions for this vehicle since the previous job sheet.
 *           items:
 *             $ref: '#/components/schemas/JobSheetOrmHistory'
 *         preventiveMaintenances:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetPreventiveMaintenance'
 *         materialRequirements:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetMaterialRequirement'
 *         tools:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetToolVerification'
 *         companyId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "b4d1c15f-c4ff-41a6-8f8b-0784c4ecb3de"
 *         jobSheetNumber: "JS-0001"
 *         locationId: "9e5fbe77-c0a8-4b5f-a915-79a6954c2ef2"
 *         locationName: "Delhi Workshop"
 *         vehicleId: "2d1f5f1a-8c65-4a48-97cc-9544fce46709"
 *         vehicleNumber: "DL01AB1234"
 *         typeId: "d9839c5e-95f8-4511-879d-ee2213f6309e"
 *         workshopType: "Own"
 *         vehicleInDate: "2026-05-29T10:00:00.000Z"
 *         kmReading: 56000
 *         clientId: 1000
 *         createdById: "user-123"
 *         createdBy: "Admin"
 *         createdAt: "2026-05-29T10:00:00.000Z"
 *
 *     JobSheetCreate:
 *       type: object
 *       required:
 *         - locationId
 *         - vehicleId
 *         - typeId
 *         - workshopType
 *         - vehicleInDate
 *         - kmReading
 *       properties:
 *         jobSheetNumber:
 *           type: string
 *           readOnly: true
 *         locationId:
 *           type: string
 *           format: uuid
 *         locationName:
 *           type: string
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         vehicleNumber:
 *           type: string
 *         typeId:
 *           type: string
 *           format: uuid
 *         workshopType:
 *           type: string
 *           enum: [Own, Outside]
 *         workshopVendorId:
 *           type: string
 *           format: uuid
 *         vendorName:
 *           type: string
 *         driverId:
 *           type: string
 *           format: uuid
 *         driverName:
 *           type: string
 *         driverMobile:
 *           type: string
 *         vehicleInDate:
 *           type: string
 *           format: date-time
 *         vehicleOutDate:
 *           type: string
 *           format: date-time
 *         prevKmReading:
 *           type: number
 *         kmReading:
 *           type: number
 *         addKmRun:
 *           type: number
 *         kmRun:
 *           type: number
 *         expectedCompletionDate:
 *           type: string
 *           format: date-time
 *         actualCompletionDate:
 *           type: string
 *           format: date-time
 *         supervisorId:
 *           type: string
 *           format: uuid
 *         supervisorName:
 *           type: string
 *         tyreSupervisorId:
 *           type: string
 *           format: uuid
 *         bodySupervisorId:
 *           type: string
 *           format: uuid
 *         bodySupervisorName:
 *           type: string
 *         remarks:
 *           type: string
 *         driverComplaints:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetDriverComplaintInput'
 *         preventiveMaintenances:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetPreventiveMaintenanceInput'
 *         materialRequirements:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JobSheetMaterialRequirementInput'
 *         tools:
 *           type: array
 *           description: Vehicle tools verification data for this jobsheet (supports both 'tools' and 'toolVerifications')
 *           items:
 *             $ref: '#/components/schemas/JobSheetToolVerificationInput'
 *       example:
 *         jobSheetNumber: "JS-0001"
 *         locationId: "9e5fbe77-c0a8-4b5f-a915-79a6954c2ef2"
 *         locationName: "Delhi Workshop"
 *         vehicleId: "2d1f5f1a-8c65-4a48-97cc-9544fce46709"
 *         vehicleNumber: "DL01AB1234"
 *         typeId: "d9839c5e-95f8-4511-879d-ee2213f6309e"
 *         workshopType: "Own"
 *         vehicleInDate: "2026-05-29T10:00:00.000Z"
 *         kmReading: 56000
 *         remarks: "Routine maintenance"
 *         driverComplaints:
 *           - complaintDate: "2026-05-16T10:00:00.000Z"
 *             jobGroupId: "65ee8df7-361d-4638-9782-630bff7d59a5"
 *             complaint: "Noise from front suspension during last trip"
 *             actionRemarks: "Inspect suspension and bushes"
 *         preventiveMaintenances:
 *           - selected: true
 *             scheduleDetailId: "b1a9ce7d-4512-4729-a821-47cfe79da9ee"
 *             jobGroupId: "65ee8df7-361d-4638-9782-630bff7d59a5"
 *             jobItemId: "c19f1c2f-6fc1-4dd7-99f8-d4f1b82d93af"
 *             lastJobDate: "2026-04-16T10:00:00.000Z"
 *             lastJobKmRun: 54000
 *             dueKm: 56000
 *             dueDate: "2026-05-16T10:00:00.000Z"
 *             overdueKm: 250
 *             overdueDays: 3
 *         materialRequirements:
 *           - storeId: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *             itemGroupId: "626d8ebe-8022-4577-bd57-d6d91777db90"
 *             itemSubGroupId: "4eeb79c2-b9f6-445a-8c1f-8e6e3271a43c"
 *             itemId: "8a9d581e-0ae7-4429-a0ea-bf21169525d8"
 *             make: "OEM"
 *             model: "M-100"
 *             stockQty: 12
 *             requiredQty: 2
 *             uomId: "c2d7c690-bacb-4430-9d74-b307d7c5e45c"
 *             remarks: "Required for scheduled maintenance"
 *
 *     JobSheetUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/JobSheetCreate'
 *         - type: object
 *           properties:
 *             isActive:
 *               type: boolean
 *
 *     JobSheetDocument:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         moduleName:
 *           type: string
 *           example: JobSheet
 *         documentNumber:
 *           type: string
 *           example: JS-DOC-001
 *         documentType:
 *           type: string
 *           example: Repair Estimate
 *         description:
 *           type: string
 *           example: Initial repair estimate document
 *         attachmentUrl:
 *           type: string
 *           example: "1000/JobSheet/Repair-Estimate/jsdoc1.pdf"
 *
 *     JobSheetDriverComplaintInput:
 *       type: object
 *       required:
 *         - complaintDate
 *         - jobGroupId
 *         - complaint
 *       properties:
 *         complaintDate:
 *           type: string
 *           format: date-time
 *         jobGroupId:
 *           type: string
 *           format: uuid
 *         complaint:
 *           type: string
 *         actionRemarks:
 *           type: string
 *
 *     JobSheetDriverComplaint:
 *       allOf:
 *         - $ref: '#/components/schemas/JobSheetDriverComplaintInput'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             lineNo:
 *               type: integer
 *             jobGroup:
 *               type: object
 *
 *     JobSheetOrmHistory:
 *       type: object
 *       properties:
 *         ormType:
 *           type: object
 *         ormNature:
 *           type: object
 *         ormDate:
 *           type: string
 *           format: date-time
 *         ormPlace:
 *           type: string
 *         status:
 *           type: object
 *         approxAmount:
 *           type: number
 *         driverComments:
 *           type: string
 *         fleetSupervisorRemarks:
 *           type: string
 *         maintenanceSupervisorRemarks:
 *           type: string
 *         verificationDate:
 *           type: string
 *           format: date-time
 *         verifiedBy:
 *           type: string
 *         verificationRemarks:
 *           type: string
 *
 *     JobSheetPreventiveMaintenanceInput:
 *       type: object
 *       required:
 *         - jobGroupId
 *         - jobItemId
 *       properties:
 *         selected:
 *           type: boolean
 *         additional:
 *           type: boolean
 *         scheduleDetailId:
 *           type: string
 *           format: uuid
 *         jobGroupId:
 *           type: string
 *           format: uuid
 *         jobItemId:
 *           type: string
 *           format: uuid
 *         lastJobDate:
 *           type: string
 *           format: date-time
 *         lastJobKmRun:
 *           type: number
 *         dueKm:
 *           type: number
 *         dueDate:
 *           type: string
 *           format: date-time
 *         overdueKm:
 *           type: number
 *         overdueDays:
 *           type: integer
 *         remarks:
 *           type: string
 *
 *     JobSheetPreventiveMaintenance:
 *       allOf:
 *         - $ref: '#/components/schemas/JobSheetPreventiveMaintenanceInput'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             jobGroup:
 *               type: object
 *             jobItem:
 *               type: object
 *
 *     JobSheetMaterialRequirementInput:
 *       type: object
 *       required:
 *         - storeId
 *         - itemGroupId
 *         - itemId
 *         - requiredQty
 *       properties:
 *         storeId:
 *           type: string
 *           format: uuid
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *         itemId:
 *           type: string
 *           format: uuid
 *         make:
 *           type: string
 *         model:
 *           type: string
 *         stockQty:
 *           type: number
 *         requiredQty:
 *           type: number
 *         uomId:
 *           type: string
 *           format: uuid
 *         remarks:
 *           type: string
 *         status:
 *           type: string
 *           default: Submitted
 *
 *     JobSheetMaterialRequirement:
 *       allOf:
 *         - $ref: '#/components/schemas/JobSheetMaterialRequirementInput'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             store:
 *               type: object
 *             item:
 *               type: object
 *
 *     JobSheetToolVerificationInput:
 *       type: object
 *       required:
 *         - itemId
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Optional, provide when updating an existing verification record
 *         vehicleToolId:
 *           type: string
 *           format: uuid
 *           description: Linked vehicle tool record ID (from active-tools-by-vehicle)
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         itemId:
 *           type: string
 *           format: uuid
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *         serialNo:
 *           type: string
 *         materialRequestId:
 *           type: string
 *           format: uuid
 *         mrDetailId:
 *           type: string
 *           format: uuid
 *         isVerified:
 *           type: boolean
 *           default: true
 *         verificationStatus:
 *           type: string
 *           enum: [Present, Missing, Damaged, Replaced]
 *           default: Present
 *         verifiedById:
 *           type: string
 *         verifiedBy:
 *           type: string
 *         verifiedAt:
 *           type: string
 *           format: date-time
 *         remarks:
 *           type: string
 *
 *     JobSheetToolVerification:
 *       allOf:
 *         - $ref: '#/components/schemas/JobSheetToolVerificationInput'
 *         - type: object
 *           properties:
 *             item:
 *               type: object
 *             itemGroup:
 *               type: object
 *             itemSubGroup:
 *               type: object
 *             vehicleTool:
 *               type: object
 *             materialRequest:
 *               type: object
 *
 *     JobSheetDocumentMeta:
 *       type: object
 *       required:
 *         - uniqueId
 *         - documentNumber
 *         - documentType
 *       properties:
 *         uniqueId:
 *           type: string
 *           description: Match this with uploaded file original name prefix before the first underscore.
 *           example: jsdoc1
 *         documentNumber:
 *           type: string
 *           example: JS-DOC-001
 *         documentType:
 *           type: string
 *           example: Repair Estimate
 *         description:
 *           type: string
 *           example: Initial repair estimate document
 *
 *     JobSheetMultipart:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing JobSheetCreate or JobSheetUpdate fields.
 *           example: '{"locationId":"9e5fbe77-c0a8-4b5f-a915-79a6954c2ef2","locationName":"Delhi Workshop","vehicleId":"2d1f5f1a-8c65-4a48-97cc-9544fce46709","vehicleNumber":"DL01AB1234","typeId":"d9839c5e-95f8-4511-879d-ee2213f6309e","workshopType":"Own","vehicleInDate":"2026-05-29T10:00:00.000Z","kmReading":56000,"remarks":"Routine maintenance"}'
 *         filesMeta:
 *           type: array
 *           description: Metadata for uploaded files. Each uniqueId must match the file original name prefix.
 *           items:
 *             $ref: '#/components/schemas/JobSheetDocumentMeta'
 *         files:
 *           type: array
 *           description: Document files to upload.
 *           items:
 *             type: string
 *             format: binary
 */

/**
 * @swagger
 * tags:
 *   name: JobSheet
 *   description: Job Sheet master management
 */

/**
 * @swagger
 * paths:
 *   /jobSheet/search-jobSheet:
 *     post:
 *       summary: Get all job sheets with pagination, filter and search
 *       tags: [JobSheet]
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
 *                     jobSheetNumber: "JS-0001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     locationId: "9e5fbe77-c0a8-4b5f-a915-79a6954c2ef2"
 *                     vehicleId: "2d1f5f1a-8c65-4a48-97cc-9544fce46709"
 *       responses:
 *         200:
 *           description: List of job sheets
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
 *                       $ref: '#/components/schemas/JobSheetBase'
 *
 *   /jobSheet/details-jobSheet/{id}:
 *     post:
 *       summary: Get job sheet by ID
 *       tags: [JobSheet]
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
 *           description: JobSheet ID
 *       responses:
 *         200:
 *           description: JobSheet details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobSheetBase'
 *
 *   /jobSheet/add-jobSheet:
 *     post:
 *       summary: Add a new job sheet
 *       tags: [JobSheet]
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
 *               $ref: '#/components/schemas/JobSheetMultipart'
 *       responses:
 *         201:
 *           description: JobSheet created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobSheetBase'
 *
 *   /jobSheet/update-jobSheet/{id}:
 *     put:
 *       summary: Update job sheet by ID
 *       tags: [JobSheet]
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
 *           description: JobSheet ID
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               $ref: '#/components/schemas/JobSheetMultipart'
 *       responses:
 *         200:
 *           description: JobSheet updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/JobSheetBase'
 * /jobSheet/search-material-against-jobsheet:
 *   post:
 *     summary: Search material issued against job sheets
 *     tags: [JobSheet]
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
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               filters:
 *                 type: object
 *                 properties:
 *                   jobSheetId:
 *                     type: string
 *                   storeId:
 *                     type: string
 *                   itemId:
 *                     type: string
 *                   status:
 *                     type: string
 *                     example: "Pending"
 *               search:
 *                 type: object
 *                 properties:
 *                   itemDescription:
 *                     type: string
 *     responses:
 *       200:
 *         description: List of materials against job sheets
 *
 * /jobSheet/search-work-items:
 *   post:
 *     summary: Search work items against jobsheet
 *     tags: [JobSheet]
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
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               filters:
 *                 type: object
 *                 properties:
 *                   jobSheetId:
 *                     type: string
 *                   vehicleId:
 *                     type: string
 *                   workItemId:
 *                     type: string
 *               include:
 *                 type: object
 *                 example:
 *                   workItem: true
 *                   vehicle: true
 *     responses:
 *       200:
 *         description: List of work items against jobsheet
 * /jobSheet/preventive-work-items:
 *   post:
 *     summary: Get due and carry-forward preventive work items for a vehicle
 *     tags: [JobSheet]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleId
 *               - runKm
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 format: uuid
 *               runKm:
 *                 type: number
 *                 description: Current KM minus previous JobSheet KM. Either runKm or currentKm is required.
 *               currentKm:
 *                 type: number
 *                 description: Current vehicle KM reading. Used directly when provided.
 *               currentDate:
 *                 type: string
 *                 format: date-time
 *               excludeJobSheetId:
 *                 type: string
 *                 format: uuid
 *                 description: Current draft JobSheet ID to exclude when recalculating.
 *           example:
 *             vehicleId: "2d1f5f1a-8c65-4a48-97cc-9544fce46709"
 *             runKm: 3500
 *     responses:
 *       200:
 *         description: Preventive work items fetched successfully
 * /jobSheet/close-jobSheet/{id}:
 *   put:
 *     summary: Operationally close a JobSheet
 *     tags: [JobSheet]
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
 *         description: JobSheet Id
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - materials
 *             properties:
 *               materials:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - materialRequestId
 *                     - consumedQty
 *                   properties:
 *                     materialRequestId:
 *                       type: string
 *                       format: uuid
 *                     consumedQty:
 *                       type: number
 *                       example: 5
 *           example:
 *             materials:
 *               - materialRequestId: "d17d3bc6-5cf7-4e95-b7df-9e7d61d8a22d"
 *                 consumedQty: 4
 *               - materialRequestId: "4df72fc8-dc8d-42e2-9172-c0c7b0fa6c7a"
 *                 consumedQty: 2
 *     responses:
 *       200:
 *         description: JobSheet closed successfully
 *       400:
 *         description: Validation failed
 *       404:
 *         description: JobSheet or material not found
 *
 * /jobSheet/cancel-jobSheet/{id}:
 *   put:
 *     summary: Cancel a JobSheet (only allowed before any material has been issued)
 *     tags: [JobSheet]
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
 *         description: JobSheet Id
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               remarks:
 *                 type: string
 *                 description: Reason for cancelling the JobSheet
 *                 example: "Vehicle repair no longer required"
 *           example:
 *             remarks: "Duplicate job sheet created by mistake"
 *     responses:
 *       200:
 *         description: JobSheet cancelled successfully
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
 *                   example: JobSheet cancelled successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     jobSheet:
 *                       $ref: '#/components/schemas/JobSheetBase'
 *       400:
 *         description: JobSheet already closed/cancelled, or material already issued against it
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: error
 *                 message:
 *                   type: string
 *                   example: Cannot cancel JobSheet — material has already been issued against it
 *       404:
 *         description: JobSheet not found
 */

/**
 * @swagger
 * /jobSheet/mechanic-dashboard-summary:
 *   post:
 *     summary: Get live mechanic availability, active jobsheet status, and summary metrics for dashboard
 *     tags: [JobSheet]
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
 *             properties:
 *               locationId:
 *                 type: string
 *                 format: uuid
 *                 description: Filter by workshop / branch location ID
 *               workGroupId:
 *                 type: string
 *                 format: uuid
 *                 description: Filter by mechanic work group (Item Group ID)
 *               mechanicTypeId:
 *                 type: string
 *                 format: uuid
 *                 description: Filter by mechanic type (Own / Market General Code ID)
 *               status:
 *                 type: string
 *                 enum: [ALL, WORKING, ON_HOLD, PENDING, AVAILABLE]
 *                 description: Filter mechanic list by live status
 *                 example: "ALL"
 *               search:
 *                 type: string
 *                 description: Search by mechanic name, phone, email, employee code, vehicle number, or jobsheet number
 *                 example: "Ramesh"
 *               page:
 *                 type: integer
 *                 default: 1
 *               limit:
 *                 type: integer
 *                 default: 50
 *     responses:
 *       200:
 *         description: Mechanic dashboard summary retrieved successfully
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
 *                   example: Mechanic dashboard summary retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     summary:
 *                       type: object
 *                       properties:
 *                         totalMechanics:
 *                           type: integer
 *                           example: 25
 *                         workingOnJobSheet:
 *                           type: integer
 *                           example: 8
 *                         onHold:
 *                           type: integer
 *                           example: 2
 *                         assignedPending:
 *                           type: integer
 *                           example: 5
 *                         available:
 *                           type: integer
 *                           example: 15
 *                         completelyIdle:
 *                           type: integer
 *                           example: 10
 *                     mechanics:
 *                       type: array
 *                       items:
 *                         type: object
 *                     pagination:
 *                       type: object
 *                       properties:
 *                         total:
 *                           type: integer
 *                         page:
 *                           type: integer
 *                         limit:
 *                           type: integer
 *                         totalPages:
 *                           type: integer
 */

router.all('*', authService.validate);

router.post('/search-jobSheet', requestHandler(async (req) => {
    req.body = { ...(req.body || {}) };
 
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
 
    const result = await fetchAllData(req);
    return withJobSheetSearchSummary(result, req._masterCreatorWhere, req);
}));

router.post('/type-summary', requestHandler(async (req) => {
    const where = { ...(req.body?.where || req.body || {}) };
    delete where.where;

    if (req.user.role !== 'Super Admin') {
        where.clientId = req.user.clientId;
        if (req.headers['company']) {
            where.companyId = req.headers['company'];
        }
    }

    if (req.headers['branch'] && !where.locationId) {
        where.locationId = req.headers['branch'];
    }

    const data = await jobSheetService.buildJobSheetTypeSummary(where);
    return {
        message: "JobSheet type summary retrieved successfully",
        data,
    };
}));

router.post('/trend-summary', requestHandler(async (req) => {
    const where = { ...(req.body?.where || req.body || {}) };
    delete where.where;

    if (req.user.role !== 'Super Admin') {
        where.clientId = req.user.clientId;
        if (req.headers['company']) {
            where.companyId = req.headers['company'];
        }
    }

    if (req.headers['branch'] && !where.locationId) {
        where.locationId = req.headers['branch'];
    }

    const data = await jobSheetService.buildJobSheetTrendSummary({
        where,
        period: req.body?.period || req.body?.trendPeriod || 'WEEKLY',
        date: req.body?.date || req.body?.trendDate,
        view: req.body?.view || req.body?.trendView || 'DAY_WISE',
        dateField: req.body?.dateField || req.body?.trendDateField || 'createdAt',
        typeField: req.body?.typeField || req.body?.trendTypeField || 'typeId',
        typeCodeType: req.body?.typeCodeType || req.body?.trendTypeCodeType || 'JobSheetType',
    });

    return {
        message: "JobSheet trend summary retrieved successfully",
        data,
    };
}));

router.post('/mechanic-dashboard-summary', requestHandler(async (req) => {
    const body = { ...(req.body || {}) };

    if (req.user.role !== 'Super Admin') {
        body.clientId = req.user.clientId;
        if (req.headers['company']) {
            body.companyId = req.headers['company'];
        }
    }

    if (req.headers['branch'] && !body.locationId) {
        body.locationId = req.headers['branch'];
    }

    const data = await jobSheetService.getMechanicDashboardSummary(body);
    return {
        message: "Mechanic dashboard summary retrieved successfully",
        data,
    };
}));

async function getJobSheetDetails(req) {
    const jobSheet = await fetchById(req);

    try {
        const data = jobSheet?.data?.data;
        if (data) {
            if (Array.isArray(data.attachments)) {
                data.attachments = await mapAttachmentsWithSignedUrl(data.attachments);
            }
            if (Array.isArray(data.driverComplaints)) {
                await Promise.all(
                    data.driverComplaints.map(async (complaint) => {
                        if (Array.isArray(complaint.attachments)) {
                            complaint.attachments = await mapAttachmentsWithSignedUrl(complaint.attachments);
                        }
                    })
                );
            }
            if (Array.isArray(data.preventiveMaintenances)) {
                const mechanicsList = Array.isArray(data.mechanics) ? data.mechanics : [];
                await Promise.all(
                    data.preventiveMaintenances.map(async (pm) => {
                        if (!Array.isArray(pm.mechanics) || !pm.mechanics.length) {
                            pm.mechanics = mechanicsList.filter(
                                m => (m.preventiveMaintenaceId && m.preventiveMaintenaceId === pm.id) ||
                                     (m.workItemId && m.workItemId === pm.workItemId)
                            );
                        }
                        if (Array.isArray(pm.attachments)) {
                            pm.attachments = await mapAttachmentsWithSignedUrl(pm.attachments);
                        }
                    })
                );
            }

            if (Array.isArray(data.tools) && data.vehicleId && data.tools.length) {
                try {
                    const itemIds = data.tools.map((t) => t.itemId).filter(Boolean);
                    const vehicleTools = await prisma.FLT_Vehicle_Tool.findMany({
                        where: {
                            vehicleId: data.vehicleId,
                            itemId: { in: itemIds },
                        },
                        select: {
                            id: true,
                            itemId: true,
                            serialNo: true,
                            status: true,
                            quantity: true,
                            materialRequest: { select: { id: true, mrNumber: true } },
                        },
                    });

                    data.tools = data.tools.map((t) => {
                        const vt = vehicleTools.find(
                            (v) => v.itemId === t.itemId && (!t.serialNo || v.serialNo === t.serialNo)
                        );
                        return {
                            ...t,
                            vehicleToolId: t.vehicleToolId || vt?.id || null,
                            vehicleTool: t.vehicleTool || vt || null,
                        };
                    });
                } catch {
                    // Ignore enrichment errors if table not ready
                }
            }

            // Root-level mechanics remove karna hai (mechanics sirf preventiveMaintenances ke andar aayenge)
            delete data.mechanics;
        }
        return jobSheet;
    } catch (error) {
        throw AppError.internal("Error processing jobSheet attachments", { cause: error });
    }
}

router.post('/details-jobSheet/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    if (req.body.print === true) return requestHandler(printJobSheet)(req, res, next);
    return requestHandler(getJobSheetDetails)(req, res, next);
});

router.post('/add-jobSheet', uploadDocument.array("files"), requestHandler(async (req) => {
    const body = parseJobSheetBody(req.body.data || req.body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.companyId = req.headers['company'];
    body.createdBy = req.user.name;
    body.clientId = req.user.clientId;
    body.createdByRole = req.user.role;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return jobSheetService.addJobSheet(body, documents, files);
}));

router.put('/update-jobSheet/:id', uploadDocument.array("files"), requestHandler(async (req) => {
    const body = parseJobSheetBody(req.body.data || req.body);
    if (body.id) delete body.id;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.updateBy = req.user.name;
    return jobSheetService.updateJobSheet(req.params.id, body, documents, files);
}));

router.post("/search-work-items", requestHandler(async (req) => {
    return jobSheetService.searchWorkItems(req.body);
}));

router.post("/preventive-work-items", requestHandler(async (req) => {
    const body = { ...(req.body || {}) };

    if (req.user.role !== "Super Admin") {
        body.clientId = req.user.clientId;
        body.companyId = req.headers["company"];
    }

    return jobSheetService.getPreventiveWorkItems(body);
}));

router.put("/close-jobSheet/:id", requestHandler(async (req) => {
    const body = req.body;

    body.companyId = req.headers["company"];
    body.clientId = req.user.clientId;
    body.updateBy = req.user.name;
    body.updateById = req.user.id;
    body.updateByRole = req.user.role;

    return jobSheetService.closeJobSheet(req.params.id, body);
}));

router.put("/cancel-jobSheet/:id", requestHandler(async (req) => {
    const body = req.body || {};
    body.companyId = req.headers["company"];
    body.clientId = req.user.clientId;
    body.updateBy = req.user.name;
    body.updateById = req.user.id;
    body.updateByRole = req.user.role;

    return jobSheetService.cancelJobSheet(req.params.id, body);
}));

module.exports = router;
