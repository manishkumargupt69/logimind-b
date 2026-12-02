const router= require('express').Router();
const multer= require('multer');
const { requestHandler, sendErrorResponse } = require('../../shared/http/reqHandler');
const authService= require('../../auth/auth.service');
const AppError = require('../../shared/errors/AppError');
const aiRepository = require('./ai.repository');
const CONFIG = require('../../shared/config/config');
const {
    extractTyreNumber,
    detectPersonWithLogoAndUniform,
    extractContainerNumber,
    recognizeLicensePlate,
    checkDuplicateImage,
    getUserFolderDuplicateSummary,
    getUserFolderDuplicateDetails,
    bulkSaveFolderEmbeddings,
    bulkUpdateFolderImageMetadata,
    bulkSaveVoiceCallLogs,
    classifyDocument,
    compareClassifyDocument,
    validateNumberPlateWithHumanDetect,
    optimizeRoute,
    extractGcDetails,
    extractContractClauses,
    handleContractClauseCallback,
    extractBankDetails,
    compareDuplicateImage,
    searchAgentAudit,
    extractDocumentClassification,
    extractOdometer,
    extractInvoice,
    handleInvoiceUpdate,
    planNavRoute,
} = require('./ai.service');

const upload = multer({ storage: multer.memoryStorage() });

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const validateAiCallback = (req, res, next) => {
    const expectedSecret = CONFIG.aiContractClauseWebhookSecret;
    if (!expectedSecret) {
        return sendErrorResponse(req, res, AppError.internal('AI contract clause webhook secret is not configured'));
    }

    const receivedSecret = req.headers['x-ai-contract-clause-webhook-secret']
        || req.headers['x-ai-invoice-webhook-secret']
        || req.headers['x-ai-webhook-secret'];
    if (receivedSecret !== expectedSecret) {
        return sendErrorResponse(req, res, AppError.forbidden('Access denied.'));
    }

    return next();
};

const createAiAccessMiddleware = ({ handlerKey, routePath }) => async (req, res, next) => {
    try {
        if (isSuperAdmin(req.user)) {
            return next();
        }

        const assignment = await aiRepository.findActiveAssignmentByApiAccess({
            clientId: req.user?.clientId,
            handlerKey,
            routePaths: [routePath, `/ai${routePath}`],
        });

        if (!assignment) {
            return sendErrorResponse(req, res, AppError.forbidden('Access denied.'));
        }

        req.aiAssignment = assignment;
        return next();
    } catch (error) {
        return sendErrorResponse(req, res, error);
    }
};

/**
 * @swagger
 * components:
 *   schemas:
 *     TyreExtractResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         data:
 *           type: object
 *           properties:
 *             tyre_number:
 *               type: string
 *               example: "MRF123456"
 *             confidence:
 *               type: number
 *               example: 0.98
 *             imagePath:
 *               type: string
 *               example: "12/tyre/1234567890-tyre.jpg"
 *             imageUrl:
 *               type: string
 *               example: "https://storage.googleapis.com/bucket/12/tyre/1234567890-tyre.jpg"
 *
 *     ContainerExtractResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Container number extracted"
 *         data:
 *           type: object
 *           properties:
 *             container_number:
 *               type: string
 *               example: "AM8572"
 *         imagePath:
 *           type: string
 *           example: "12/container/1234567890-container.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/container/1234567890-container.jpg"
 *
 *     HumanInfo:
 *       type: object
 *       properties:
 *         has_logo:
 *           type: boolean
 *           example: true
 *         bbox:
 *           type: array
 *           items:
 *             type: integer
 *           example: [696, 219, 1198, 1590]
 *
 *     LogoDetectResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Detected 4 humans (4 with logo)"
 *         data:
 *           type: object
 *           properties:
 *             total_humans:
 *               type: integer
 *               example: 4
 *             humans_with_logo:
 *               type: integer
 *               example: 4
 *             humans_without_logo:
 *               type: integer
 *               example: 0
 *             humans_info:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/HumanInfo'
 *             result_image:
 *               type: string
 *               description: Base64-encoded annotated image (only when return_image=true)
 *               example: "iVBORw0KGgo..."
 *         imagePath:
 *           type: string
 *           example: "12/logo/1234567890-people.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/logo/1234567890-people.jpg"
 *
 *     LicensePlateResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "License plate detected: DL 09 8155"
 *         data:
 *           type: object
 *           properties:
 *             plate_number:
 *               type: string
 *               example: "DL 09 8155"
 *             plate_detected:
 *               type: boolean
 *               example: true
 *             full_text:
 *               type: string
 *               example: ""
 *             raw_ocr:
 *               type: string
 *               nullable: true
 *               example: null
 *             llm_response:
 *               type: string
 *               example: "```json\n{\"license_plate\": \"DL 09 8155\"}\n```"
 *         imagePath:
 *           type: string
 *           example: "12/LicensePlate/1234567890-plate.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/LicensePlate/1234567890-plate.jpg"
 *
 *     VehicleValidationError:
 *       type: object
 *       properties:
 *         code:
 *           type: string
 *           example: "invalid_pose"
 *         field:
 *           type: string
 *           example: "front"
 *         filename:
 *           type: string
 *           example: "front akshit.jpg"
 *         expected:
 *           type: string
 *           example: "center"
 *         detected:
 *           type: string
 *           example: "right"
 *         yaw:
 *           type: string
 *           example: "RIGHT 4 deg"
 *
 *     NumberPlateHumanDetectResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 400
 *         message:
 *           type: string
 *           example: "center image is missing."
 *         data:
 *           type: object
 *           properties:
 *             errors:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/VehicleValidationError'
 *         imagePath:
 *           type: string
 *           example: "12/VehicleValidation/1234567890-vehicle.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/VehicleValidation/1234567890-vehicle.jpg"
 *
 *     DuplicateImageMatch:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           example: "550e8400-e29b-41d4-a716-446655440000"
 *         folderName:
 *           type: string
 *           example: "delivery-proof"
 *         bucketName:
 *           type: string
 *           example: "my-app-bucket"
 *         imageName:
 *           type: string
 *           example: "1713000000000-phase-embedding.jpg"
 *         pHash:
 *           type: string
 *           example: "e5c068607275d677"
 *         source:
 *           type: string
 *           example: "GCS"
 *         createdAt:
 *           type: string
 *           format: date-time
 *
 *     DuplicateImageCheckResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Duplicate image found"
 *         data:
 *           type: object
 *           properties:
 *             bucketName:
 *               type: string
 *               example: "backup_ap"
 *             folderName:
 *               type: string
 *               example: "delivery-proof"
 *             pHash:
 *               type: string
 *               example: "e5c068607275d677"
 *             isDuplicate:
 *               type: boolean
 *               example: true
 *             matchedAgainst:
 *               nullable: true
 *               allOf:
 *                 - $ref: '#/components/schemas/DuplicateImageMatch'
 *         imagePath:
 *           type: string
 *           example: "12/AI/DuplicateImage/delivery-proof/1713000000000-phase-embedding.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/AI/DuplicateImage/delivery-proof/1713000000000-phase-embedding.jpg"
 *
 *     BulkFolderEmbeddingRecord:
 *       type: object
 *       required:
 *         - bucketName
 *         - folderName
 *         - image
 *         - pHash
 *       properties:
 *         bucketName:
 *           type: string
 *           example: "backup_ap"
 *         folderName:
 *           type: string
 *           enum:
 *             - SaathiApp
 *             - ChallanGeneration
 *             - ChallanOwnerBrokerDoc
 *             - ConveyanceExpense
 *             - FMDocuments
 *             - FOBDocuments
 *             - VendorMaster
 *             - HUBApp
 *             - FODDocuments
 *           example: "SaathiApp"
 *         image:
 *           type: string
 *           example: "1713000000000-sample.jpg"
 *         pHash:
 *           type: string
 *           example: "e5c068607275d677"
 *
 *     BulkFolderEmbeddingResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Folder embeddings processed successfully"
 *         data:
 *           type: object
 *           properties:
 *             receivedCount:
 *               type: integer
 *               example: 1000
 *             uniqueCount:
 *               type: integer
 *               example: 995
 *             insertedCount:
 *               type: integer
 *               example: 990
 *             skippedCount:
 *               type: integer
 *               example: 5
 *             skippedRecords:
 *               type: array
 *               items:
 *                 type: object
 *
 *     FolderImageMetadataUpdateRecord:
 *       type: object
 *       required:
 *         - imageName
 *       properties:
 *         imageName:
 *           type: string
 *           example: "1713000000000-sample.jpg"
 *         bucketName:
 *           type: string
 *           nullable: true
 *           description: Optional bucket filter when the same image name can exist in multiple buckets
 *           example: "backup_ap"
 *         uploadDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2026-05-21T10:30:00.000Z"
 *         documentType:
 *           type: string
 *           nullable: true
 *           description: Metadata document type (OPS_Folder_Embedding.documentType)
 *           example: "invoice"
 *         documentNumber:
 *           type: string
 *           nullable: true
 *           description: Metadata document number (OPS_Folder_Embedding.documentNumber)
 *           example: "INV-2026-1001"
 *         employeeCode:
 *           type: string
 *           nullable: true
 *           description: Employee code associated with image (OPS_Folder_Embedding.employeeCode)
 *           example: "EMP-1024"
 *         employeeName:
 *           type: string
 *           nullable: true
 *           description: Employee name associated with image (OPS_Folder_Embedding.employeeName)
 *           example: "Rahul Sharma"
 *         category:
 *           type: string
 *           nullable: true
 *           description: Metadata category (OPS_Folder_Embedding.category)
 *           example: "operations"
 *         latitude:
 *           type: number
 *           nullable: true
 *           example: 28.4595
 *         longitude:
 *           type: number
 *           nullable: true
 *           example: 77.0266
 *         group:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         groupCount:
 *           type: integer
 *           nullable: true
 *           example: 5
 *
 *     BulkFolderImageMetadataUpdateResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Folder image metadata updated successfully"
 *         data:
 *           type: object
 *           properties:
 *             folderName:
 *               type: string
 *               example: "SaathiApp"
 *             receivedCount:
 *               type: integer
 *               example: 2
 *             updatedCount:
 *               type: integer
 *               example: 2
 *             notFoundCount:
 *               type: integer
 *               example: 0
 *             notFoundRecords:
 *               type: array
 *               items:
 *                 type: object
 *
 *     VoiceCallLogRecord:
 *       type: object
 *       required:
 *         - callNumber
 *         - callVlogNumber
 *       properties:
 *         callNumber:
 *           type: string
 *           example: "9876543210"
 *         callVlogNumber:
 *           type: string
 *           example: "1234567890"
 *         callStartTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         callEndTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         duration:
 *           type: string
 *           nullable: true
 *           example: "00:02:31"
 *         callType:
 *           type: string
 *           nullable: true
 *         callCli:
 *           type: string
 *           nullable: true
 *         callLeadId:
 *           type: string
 *           nullable: true
 *           example: "987654"
 *         callServiceName:
 *           type: string
 *           nullable: true
 *         callAgentName:
 *           type: string
 *           nullable: true
 *         callAgentTerminal:
 *           type: string
 *           nullable: true
 *         callAgentLoginId:
 *           type: string
 *           nullable: true
 *         callEndTypeName:
 *           type: string
 *           nullable: true
 *         callTrunkNumber:
 *           type: string
 *           nullable: true
 *         callReadFlag:
 *           type: string
 *           nullable: true
 *         callDni:
 *           type: string
 *           nullable: true
 *         subDisposition:
 *           type: string
 *           nullable: true
 *         callConference:
 *           type: string
 *           nullable: true
 *         callPeerDisconnected:
 *           type: string
 *           nullable: true
 *         fixAgent:
 *           type: string
 *           nullable: true
 *         summary:
 *           type: string
 *           nullable: true
 *           example: "Customer asked for relocation quotation and requested a callback."
 *         transcription:
 *           type: string
 *           nullable: true
 *           example: "Hello, I need help with relocation pricing."
 *         sentiment:
 *           type: string
 *           nullable: true
 *           example: "Positive"
 *         filename:
 *           type: string
 *           nullable: true
 *           example: "call-recording-1234567890.mp3"
 *
 *     BulkVoiceCallLogResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Voice call logs saved successfully"
 *         data:
 *           type: object
 *           properties:
 *             receivedCount:
 *               type: integer
 *               example: 10
 *             insertedCount:
 *               type: integer
 *               example: 10
 *
 *     RouteCoordinate:
 *       type: object
 *       required:
 *         - lat
 *         - lng
 *       properties:
 *         lat:
 *           type: number
 *           minimum: -90
 *           maximum: 90
 *           example: 28.6139
 *         lng:
 *           type: number
 *           minimum: -180
 *           maximum: 180
 *           example: 77.2090
 *
 *     RouteOptimizeRequest:
 *       type: object
 *       required:
 *         - start_location
 *         - end_location
 *         - locations
 *       properties:
 *         start_location:
 *           $ref: '#/components/schemas/RouteCoordinate'
 *         end_location:
 *           $ref: '#/components/schemas/RouteCoordinate'
 *         locations:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/RouteCoordinate'
 *       example:
 *         start_location:
 *           lat: 28.6139
 *           lng: 77.2090
 *         end_location:
 *           lat: 19.0760
 *           lng: 72.8777
 *         locations:
 *           - lat: 26.9124
 *             lng: 75.7873
 *
 *     RouteOptimizeResponse:
 *       type: object
 *       additionalProperties: true
 *       description: Response returned by the AI route optimization service.
 *
 *     DocumentClassifyResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Prediction completed successfully"
 *         data:
 *           type: object
 *           properties:
 *             filename:
 *               type: string
 *               example: "tmpg8srgkle.jpg"
 *             predicted_class:
 *               type: string
 *               example: "driving"
 *             documentType:        
 *               type: string
 *               nullable: true
 *             documentSubType:  
 *               type: string
 *               nullable: true
 *         imagePath:
 *           type: string
 *           example: "12/DocumentClassification/1234567890-doc.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/DocumentClassification/1234567890-doc.jpg"
 *
 *     GcExtractResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Extraction successful"
 *         data:
 *           type: object
 *           additionalProperties: true
 *           example:
 *             GSTIN: "27AAFCA3559A1ZZ"
 *             State: "MAHARASHTRA"
 *             Consignment_Note_No: "ACPUN252640429"
 *             Vehicle_No: "RJ11 GD 4021"
 *         imagePath:
 *           type: string
 *           example: "12/AI/GCExtraction/1234567890-gc.jpg"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/AI/GCExtraction/1234567890-gc.jpg"
 *
 *     ContractClauseExtractResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: object
 *           properties:
 *             code:
 *               type: integer
 *               example: 200
 *         message:
 *           type: string
 *           example: "Contract clause extraction job queued"
 *         data:
 *           type: object
 *           properties:
 *             job_id:
 *               type: string
 *               example: "contract_clauses_20260513115740_b938a617"
 *             celery_task_id:
 *               type: string
 *               example: "a7516a9e-5794-4cea-959a-d0495981bd83"
 *             status:
 *               type: string
 *               example: "pending"
 *             phase:
 *               type: string
 *               example: "queued"
 *             filename:
 *               type: string
 *               example: "one.pdf"
 *             return_excel:
 *               type: boolean
 *               example: false
 *         imagePath:
 *           type: string
 *           example: "12/AI/ContractClauses/1234567890-one.pdf"
 *         imageUrl:
 *           type: string
 *           example: "https://storage.googleapis.com/bucket/12/AI/ContractClauses/1234567890-one.pdf"
 *
 *     FolderDuplicateSummaryRow:
 *       type: object
 *       properties:
 *         folderName:
 *           type: string
 *           example: "SaathiApp"
 *         duplicateCount:
 *           type: integer
 *           example: 12
 *         totalImages:
 *           type: integer
 *           example: 240
 *
 *     FolderDuplicateSummaryResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: "Folder-wise duplicate summary fetched"
 *         data:
 *           type: object
 *           properties:
 *             totalDuplicateImages:
 *               type: integer
 *               example: 34
 *             rows:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/FolderDuplicateSummaryRow'
 *
 *     UserFolderDuplicateSummaryFolderRow:
 *       type: object
 *       properties:
 *         folderName:
 *           type: string
 *           example: "SaathiApp"
 *         duplicateCount:
 *           type: integer
 *           example: 4
 *         totalImages:
 *           type: integer
 *           example: 17
 *         detailFilters:
 *           type: object
 *           description: Send this object back with detail=true to fetch the clicked row details
 *           properties:
 *             userId:
 *               type: string
 *               nullable: true
 *               example: "APML-3001"
 *             folderName:
 *               type: string
 *               example: "SaathiApp"
 *
 *     UserFolderDuplicateSummaryRow:
 *       type: object
 *       properties:
 *         userId:
 *           type: string
 *           example: "APML-3001"
 *         userName:
 *           type: string
 *           example: "Rahul Sharma"
 *         userDisplay:
 *           type: string
 *           example: "Rahul Sharma (EMP1024)"
 *         totalDuplicateCount:
 *           type: integer
 *           example: 9
 *         folders:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/UserFolderDuplicateSummaryFolderRow'
 *
 *     UserFolderDuplicateSummaryResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: "User + folder duplicate summary fetched"
 *         data:
 *           type: object
 *           properties:
 *             totalDuplicateImages:
 *               type: integer
 *               example: 29
 *             rows:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/UserFolderDuplicateSummaryRow'
 *
 *     DuplicateImageDetailRow:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           example: "550e8400-e29b-41d4-a716-446655440000"
 *         folderName:
 *           type: string
 *           example: "SaathiApp"
 *         userId:
 *           type: string
 *           nullable: true
 *           example: "APML-3001"
 *         userName:
 *           type: string
 *           nullable: true
 *           example: "Rahul Sharma"
 *         userDisplay:
 *           type: string
 *           nullable: true
 *           example: "Rahul Sharma (EMP1024)"
 *         imageName:
 *           type: string
 *           example: "1713000000000-sample.jpg"
 *         pHash:
 *           type: string
 *           example: "e5c068607275d677"
 *         source:
 *           type: string
 *           nullable: true
 *           example: "GCS"
 *         group:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         groupCount:
 *           type: integer
 *           nullable: true
 *           example: 5
 *         documentType:
 *           type: string
 *           nullable: true
 *           example: "invoice"
 *         documentNumber:
 *           type: string
 *           nullable: true
 *           example: "INV-2026-1001"
 *         employeeCode:
 *           type: string
 *           nullable: true
 *           example: "EMP-1024"
 *         employeeName:
 *           type: string
 *           nullable: true
 *           example: "Rahul Sharma"
 *         category:
 *           type: string
 *           nullable: true
 *           example: "operations"
 *         latitude:
 *           type: number
 *           nullable: true
 *           example: 28.4595
 *         longitude:
 *           type: number
 *           nullable: true
 *           example: 77.0266
 *         uploadDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         bucketName:
 *           type: string
 *           nullable: true
 *           example: "backup_ap"
 *
 *     DuplicateImageDetailsListResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: "Duplicate detail list fetched"
 *         data:
 *           type: object
 *           properties:
 *             data:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/DuplicateImageDetailRow'
 *             totalRecords:
 *               type: integer
 *               example: 156
 *             page:
 *               type: integer
 *               example: 1
 *             limit:
 *               type: integer
 *               example: 25
 *
 *     DuplicateImageDetailsDownloadResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: "Duplicate detail download generated"
 *         data:
 *           type: object
 *           properties:
 *             totalRecords:
 *               type: integer
 *               example: 156
 *             url:
 *               type: string
 *               example: "https://storage.googleapis.com/bucket/reports/DuplicateImageDetails-20260603.xlsx"
 *             filename:
 *               type: string
 *               example: "DuplicateImageDetails-20260603.xlsx"
 *
 * tags:
 *   - name: AI
 *     description: AI-powered extraction and detection APIs
 *
 * /ai/extract-tyre-number:
 *   post:
 *     summary: Extract tyre number from an image
 *     tags: [AI]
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
 *             required:
 *               - image
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *                 description: Tyre image file
 *               mode:
 *                 type: string
 *                 enum: [rapid, accurate]
 *                 default: rapid
 *                 description: Extraction mode
 *     responses:
 *       200:
 *         description: Tyre number extracted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreExtractResponse'
 *       400:
 *         description: Image file is missing
 *       500:
 *         description: Extraction failed
 *
 * /ai/detect-person-with-logo-and-uniform:
 *   post:
 *     summary: Detect persons wearing a logo/uniform in an image
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Image file to analyse
 *               return_image:
 *                 type: boolean
 *                 default: false
 *                 description: Return base64-encoded annotated result image
 *     responses:
 *       200:
 *         description: Detection successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LogoDetectResponse'
 *       400:
 *         description: Image file is missing
 *       500:
 *         description: Detection failed
 *
 * /ai/extract-container-number:
 *   post:
 *     summary: Extract container number from an image
 *     tags: [AI]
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
 *             required:
 *               - image
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *                 description: Container image file
 *     responses:
 *       200:
 *         description: Container number extracted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ContainerExtractResponse'
 *       400:
 *         description: Image file is missing
 *       500:
 *         description: Extraction failed
 *
 * /ai/recognize-license-plate:
 *   post:
 *     summary: Recognize license plate number from an image
 *     tags: [AI]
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
 *             required:
 *               - image
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *                 description: Vehicle image file
 *     responses:
 *       200:
 *         description: License plate recognized successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LicensePlateResponse'
 *       400:
 *         description: Image file is missing
 *       500:
 *         description: Recognition failed
 *
 * /ai/check-duplicate-image:
 *   post:
 *     summary: Check duplicate image by folder using pHash embedding
 *     tags: [AI]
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
 *             required:
 *               - bucketName
 *               - folderName
 *               - image
 *             properties:
 *               bucketName:
 *                 type: string
 *                 description: Bucket name in which folder is maintained
 *                 example: "backup_ap"
 *               folderName:
 *                 type: string
 *                 description: Logical folder name under which image uniqueness is tracked
 *                 enum:
 *                   - SaathiApp
 *                   - ChallanGeneration
 *                   - ChallanOwnerBrokerDoc
 *                   - ConveyanceExpense
 *                   - FMDocuments
 *                   - FOBDocuments
 *                   - VendorMaster
 *                   - HUBApp
 *                   - FODDocuments
 *                 example: "SaathiApp"
 *               image:
 *                 type: string
 *                 format: binary
 *                 description: Image file to check for duplicate
 *     responses:
 *       200:
 *         description: Duplicate image check completed
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DuplicateImageCheckResponse'
 *       400:
 *         description: folderName or image is missing
 *       500:
 *         description: Duplicate image check failed
 *
 * /ai/folder-duplicate-summary:
 *   post:
 *     summary: Get folder-wise duplicate image summary
 *     tags: [AI]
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
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *               folderName:
 *                 type: string
 *               bucketName:
 *                 type: string
 *               source:
 *                 type: string
 *               group:
 *                 type: integer
 *               userId:
 *                 type: string
 *                 description: Employee code/user key from OPS_Folder_Embedding.employeeCode
 *               employeeCode:
 *                 type: string
 *               pHash:
 *                 type: string
 *               dateFrom:
 *                 type: string
 *                 format: date-time
 *               dateTo:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       200:
 *         description: Folder duplicate summary fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FolderDuplicateSummaryResponse'
 *       400:
 *         description: Invalid filters
 *       500:
 *         description: Summary fetch failed
 *
 * /ai/user-folder-duplicate-summary:
 *   post:
 *     summary: Get user and folder wise duplicate image summary
 *     tags: [AI]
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
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *               folderName:
 *                 type: string
 *               bucketName:
 *                 type: string
 *               source:
 *                 type: string
 *               group:
 *                 type: integer
 *               userId:
 *                 type: string
 *               pHash:
 *                 type: string
 *               dateFrom:
 *                 type: string
 *                 format: date-time
 *               dateTo:
 *                 type: string
 *                 format: date-time
 *               detail:
 *                 type: boolean
 *                 description: When true, returns duplicate image details for the supplied userId/folderName filters
 *               detailFilters:
 *                 type: object
 *                 description: Use the detailFilters object returned in a summary folder row
 *                 properties:
 *                   userId:
 *                     type: string
 *                     nullable: true
 *                     example: "APML-3001"
 *                   folderName:
 *                     type: string
 *                     example: "SaathiApp"
 *               selectedRow:
 *                 type: object
 *                 description: Alternate selected summary row payload; supports userId/employeeCode and folderName
 *                 additionalProperties: true
 *               mode:
 *                 type: string
 *                 enum: [summary, detail]
 *                 description: Use detail when opening a user-folder summary row
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 25
 *               download:
 *                 type: boolean
 *                 description: In detail mode, returns download URL instead of paginated rows
 *               Excel:
 *                 type: boolean
 *                 description: Alternate detail download flag used by existing API clients
 *     responses:
 *       200:
 *         description: User-folder duplicate summary or selected row details fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/UserFolderDuplicateSummaryResponse'
 *                 - $ref: '#/components/schemas/DuplicateImageDetailsListResponse'
 *                 - $ref: '#/components/schemas/DuplicateImageDetailsDownloadResponse'
 *       400:
 *         description: Invalid filters
 *       500:
 *         description: Summary fetch failed
 *
 * /ai/user-folder-duplicate-details:
 *   post:
 *     summary: Get duplicate image detail rows using detailFilter from user-folder summary
 *     description: Use the detailFilters object returned in /ai/user-folder-duplicate-summary folder rows.
 *     tags: [AI]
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
 *               detailFilter:
 *                 type: object
 *                 description: Selected summary row filter payload
 *                 properties:
 *                   userId:
 *                     type: string
 *                     nullable: true
 *                     description: Employee code/user key from OPS_Folder_Embedding.employeeCode
 *                   folderName:
 *                     type: string
 *               detailFilters:
 *                 type: object
 *                 description: Alias of detailFilter
 *                 additionalProperties: true
 *               selectedRow:
 *                 type: object
 *                 description: Alternate selected summary row payload
 *                 additionalProperties: true
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 25
 *               download:
 *                 type: boolean
 *                 description: Returns download URL instead of paginated list
 *               Excel:
 *                 type: boolean
 *                 description: Alternate download flag
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *           example:
 *             detailFilter:
 *               userId: "EMP-1024"
 *               folderName: "SaathiApp"
 *             page: 1
 *             limit: 25
 *     responses:
 *       200:
 *         description: Duplicate details fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/DuplicateImageDetailsListResponse'
 *                 - $ref: '#/components/schemas/DuplicateImageDetailsDownloadResponse'
 *       400:
 *         description: userId and folderName are required in detailFilter/detailFilters
 *       500:
 *         description: Detail fetch failed
 *
 * /ai/bulk-save-folder-embeddings:
 *   post:
 *     summary: Bulk save folder embeddings pushed by python server
 *     tags: [AI]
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
 *             required:
 *               - records
 *             properties:
 *               records:
 *                 type: array
 *                 maxItems: 1000
 *                 items:
 *                   $ref: '#/components/schemas/BulkFolderEmbeddingRecord'
 *     responses:
 *       200:
 *         description: Folder embeddings processed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BulkFolderEmbeddingResponse'
 *       400:
 *         description: Invalid payload
 *       500:
 *         description: Bulk save failed
 *
 * /ai/bulk-update-folder-image-metadata:
 *   post:
 *     summary: Bulk update OPS_Folder_Embedding metadata by folder name and image name
 *     description: Updates metadata columns in OPS_Folder_Embedding for matched folderName + imageName (+ optional bucketName).
 *     tags: [AI]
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
 *             required:
 *               - folderName
 *               - records
 *             properties:
 *               folderName:
 *                 type: string
 *                 enum:
 *                   - SaathiApp
 *                   - ChallanGeneration
 *                   - ChallanOwnerBrokerDoc
 *                   - ConveyanceExpense
 *                   - FMDocuments
 *                   - FOBDocuments
 *                   - VendorMaster
 *                   - HUBApp
 *                   - FODDocuments
 *                 example: "SaathiApp"
 *               bucketName:
 *                 type: string
 *                 nullable: true
 *                 description: Optional top-level bucket filter applied to all records
 *                 example: "backup_ap"
 *               records:
 *                 type: array
 *                 maxItems: 1000
 *                 items:
 *                   $ref: '#/components/schemas/FolderImageMetadataUpdateRecord'
 *           example:
 *             folderName: "SaathiApp"
 *             bucketName: "backup_ap"
 *             records:
 *               - imageName: "1713000000000-sample.jpg"
 *                 uploadDate: "2026-05-21T10:30:00.000Z"
 *                 documentType: "invoice"
 *                 documentNumber: "INV-2026-1001"
 *                 employeeCode: "EMP-1024"
 *                 employeeName: "Rahul Sharma"
 *                 category: "operations"
 *                 latitude: 28.4595
 *                 longitude: 77.0266
 *                 group: 1
 *                 groupCount : 5
 *     responses:
 *       200:
 *         description: Folder image metadata updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BulkFolderImageMetadataUpdateResponse'
 *       400:
 *         description: Invalid payload
 *       500:
 *         description: Bulk metadata update failed
 *
 * /ai/bulk-save-voice-call-logs:
 *   post:
 *     summary: Save a single voice call log pushed by AI service
 *     tags: [AI]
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
 *             $ref: '#/components/schemas/VoiceCallLogRecord'
 *           example:
 *             callNumber: "18499093"
 *             callVlogNumber: "14014525"
 *             callStartTime: "2026-06-04 17:42:52"
 *             callEndTime: "2026-06-04 17:43:36"
 *             duration: "00:00:44"
 *             callType: "INBOUND"
 *             callCli: "+917020980350"
 *             callServiceName: "GSM_FIXED_BDO_29"
 *             callAgentName: ""
 *             callAgentTerminal: ""
 *             callEndTypeName: "ANSWERED BY IVR"
 *             subDisposition: "Transfer_To_AgentMobile"
 *             callAgentLoginId: ""
 *             callPeerDisconnected: "HangupBYAgent"
 *             filename: "9821100826_7020980350_04-Jun-26-17-42-30.WAV"
 *             callLeadId: "0"
 *             callTrunkNumber: "492"
 *             callReadFlag: "N"
 *             callConference: "N"
 *             fixAgent: "9821100826"
 *             summary: "The customer was transferred to an agent's mobile number but received an automated message."
 *             transcription: "[00:00:00 - 00:00:03] speaker_unknown: We are transferring to your call to agent mobile number."
 *             sentiment: "Neutral"
 *             sentiment_customer: "Neutral"
 *             sentiment_executive: "Neutral"
 *             time_taken_answer: "00:00:22"
 *             remark: "Automated message only, no agent interaction."
 *             callback: "N"
 *             sop_filled_form: "N"
 *             sop_survey_suggested: "N"
 *             feedback: ""
 *             language_spoken: "Hindi"
 *             escalation_risk: "Low"
 *             missed_opportunity_flag: "N"
 *             call_outcome: "SUCCESS"
 *             talk_ratio: "0.8"
 *             next_followup_committed: "2026-06-05 10:00:00"
 *             objection_reason: ""
 *             problem_resolving_skill: "Good"
 *             executive_interested_disinterested: "Interested"
 *             suggested_booking: "N"
 *             rating: "4"
 *             comments: "The call was handled professionally, and the customer was satisfied with the resolution."
 *             greeting: "Hello"
 *             ownership_resolution: "Resolved by owner"
 *             sop_adherence: "Yes"
 *             communication_tone: "Professional"
 *             closing_followup: "Followed up successfully"
 *             improvement_suggested: "Consider providing more detailed information on the next steps."
 *             positive_words: "satisfied, professional, resolved"
 *             negative_words: "none"
 *             stopwords: "none"
 *             customer_repeat_count: "0"
 *             executive_word_sharpness: "Normal"
 *             executive_speech_rate: "Normal"
 *             call_fresh_repeat: "N"
 *             false_commitment: "N"
 *             risk_coverage: "Low"
 *             transit_time: "00:15:00"
 *             enquiry_escalation_analysis: "N"
 *             small_item_booking_request: "N"
 *             repeat_call_escalation_flag: "N"
 *             agent_negotiation_effort: "N"
 *             same_call_booking_status: "N"
 *     responses:
 *       200:
 *         description: Voice call log saved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SaveVoiceCallLogResponse'
 *       400:
 *         description: Invalid payload
 *       500:
 *         description: Voice call log save failed
 *
 * /ai/loading_truck_with_vehicle_plate:
 *   post:
 *     summary: Validate vehicle number plate image with human pose detection
 *     description: Validate vehicle number plate image with human pose detection
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Vehicle image file
 *     responses:
 *       200:
 *         description: Vehicle validation completed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/NumberPlateHumanDetectResponse'
 *       400:
 *         description: Invalid image pose or missing center image
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/NumberPlateHumanDetectResponse'
 *       500:
 *         description: Validation failed
 *
 * /ai/route-optimize:
 *   post:
 *     summary: Optimize route order using AI service
 *     description: Proxies route optimization requests to the configured AI service endpoint `/api/route/optimize`.
 *     tags: [AI]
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
 *             $ref: '#/components/schemas/RouteOptimizeRequest'
 *     responses:
 *       200:
 *         description: Route optimized successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RouteOptimizeResponse'
 *       400:
 *         description: Invalid coordinates or locations payload
 *       500:
 *         description: Route optimization failed
 *
 * /ai/classify-document:
 *   post:
 *     summary: Classify document type from an image
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Document image file
 *               document_type:          
 *                 type: string
 *                 nullable: true
 *                 description: Type of document (e.g. invoice, contract)
 *               document_sub_type:       
 *                 type: string
 *                 nullable: true
 *                 description: Sub-type of document (e.g. gst_invoice, rent_agreement)
 *     responses:
 *       200:
 *         description: Document classified successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DocumentClassifyResponse'
 *       400:
 *         description: Image file is missing
 *       500:
 *         description: Classification failed
 *
 * /ai/classify-document/compare:
 *   post:
 *     summary: Compare two document images for classification matching
 *     tags: [AI]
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
 *             required:
 *               - file1
 *               - file2
 *             properties:
 *               file1:
 *                 type: string
 *                 format: binary
 *                 description: First document image file
 *               file2:
 *                 type: string
 *                 format: binary
 *                 description: Second document image file
 *     responses:
 *       200:
 *         description: Documents compared successfully
 *       400:
 *         description: Missing file1 or file2 image files
 *       500:
 *         description: Document comparison failed
 *
 * /ai/extract-gc-details:
 *   post:
 *     summary: Extract GC details from an image
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: GC image file
 *               model:
 *                 type: string
 *                 nullable: true
 *                 default: ""
 *                 description: Optional model override to forward to python service
 *     responses:
 *       200:
 *         description: GC details extracted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GcExtractResponse'
 *       400:
 *         description: Image file is missing
 *       500:
 *         description: GC extraction failed
 *
 * /ai/extract-contract-clauses:
 *   post:
 *     summary: Queue contract clause extraction from a PDF
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Contract PDF file
 *     responses:
 *       200:
 *         description: Contract clause extraction job queued successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ContractClauseExtractResponse'
 *       400:
 *         description: File is missing or request is invalid
 *       500:
 *         description: Contract clause extraction failed
 *
 * /ai/extract-contract-clauses/callback:
 *   post:
 *     summary: Receive async contract clause extraction callback from AI service
 *     tags: [AI]
 *     parameters:
 *       - in: header
 *         name: x-ai-contract-clause-webhook-secret
 *         required: true
 *         schema:
 *           type: string
 *         description: Shared secret configured between this backend and AI service
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - job_id
 *             properties:
 *               job_id:
 *                 type: string
 *                 example: "contract_clauses_20260513115740_b938a617"
 *               celery_task_id:
 *                 type: string
 *                 example: "a7516a9e-5794-4cea-959a-d0495981bd83"
 *               status:
 *                 type: string
 *                 example: "completed"
 *               phase:
 *                 type: string
 *                 example: "finished"
 *               message:
 *                 type: string
 *                 example: "Contract clause extraction completed"
 *               data:
 *                 type: object
 *                 additionalProperties: true
 *     responses:
 *       200:
 *         description: Callback processed successfully
 *       400:
 *         description: job_id missing
 *       403:
 *         description: Invalid callback secret
 *       404:
 *         description: Matching AI log not found
 *
 * /ai/extract-invoice/update:
 *   post:
 *     summary: Update extracted invoice data by AI job_id (callback from AI service)
 *     tags: [AI]
 *     parameters:
 *       - in: header
 *         name: x-ai-contract-clause-webhook-secret
 *         required: true
 *         schema:
 *           type: string
 *         description: Shared secret configured via AI_CONTRACT_CLAUSE_WEBHOOK_SECRET between this backend and AI service
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - job_id
 *             properties:
 *               job_id:
 *                 type: string
 *                 example: "invoice_20260926120000_abc123"
 *               status:
 *                 type: string
 *                 example: "completed"
 *               message:
 *                 type: string
 *                 example: "Invoice extracted successfully"
 *               data:
 *                 type: object
 *                 additionalProperties: true
 *     responses:
 *       200:
 *         description: Invoice extraction log updated successfully
 *       400:
 *         description: job_id is missing
 *       403:
 *         description: Invalid webhook secret
 *       404:
 *         description: Matching AI log not found
 *
 * /ai/update-voice-call-log-feedback/{id}:
 *   put:
 *     summary: Update feedback fields for a voice call log
 *     tags: [AI]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Voice call log UUID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               feedback:
 *                 type: string
 *                 description: Feedback text for the call log
 *                 example: "Customer satisfied with the response."
 *     responses:
 *       200:
 *         description: Voice call log updated successfully
 *       400:
 *         description: No updatable fields provided
 *       404:
 *         description: Voice call log not found
 *
 * /ai/extract-bank-details:
 *   post:
 *     summary: Extract bank details from a document
 *     description: |
 *       Upload a bank document such as a cancelled cheque, bank statement,
 *       or bank details document. The uploaded file is processed by the
 *       AI bank-details extraction service and the extracted details are returned.
 *     tags: [AI]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Bank document/image to extract bank details from
 *     responses:
 *       200:
 *         description: Bank details extracted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: object
 *                   properties:
 *                     code:
 *                       type: integer
 *                       example: 200
 *                 message:
 *                   type: string
 *                   example: Bank details extracted successfully
 *                 data:
 *                   type: object
 *                   description: Extracted bank details returned by the AI service
 *                   additionalProperties: true
 *
 *       400:
 *         description: File is missing or request is invalid
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: object
 *                   properties:
 *                     code:
 *                       type: integer
 *                       example: 400
 *                 message:
 *                   type: string
 *                   example: Image file is required
 *
 *       401:
 *         description: Unauthorized
 *
 *       500:
 *         description: Bank details extraction failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: object
 *                   properties:
 *                     code:
 *                       type: integer
 *                       example: 500
 *                 message:
 *                   type: string
 *                   example: Failed to extract bank details
 *
 * /ai/check-duplicate-image/compare:
 *   post:
 *     summary: Compare a source image against a candidate image for duplicate/similarity detection
 *     tags: [AI]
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
 *             required:
 *               - source_image
 *               - candidate_image
 *             properties:
 *               source_image:
 *                 type: string
 *                 format: binary
 *                 description: Original/reference image file
 *               candidate_image:
 *                 type: string
 *                 format: binary
 *                 description: Image file to compare against the source
 *     responses:
 *       200:
 *         description: Images compared successfully
 *       400:
 *         description: Missing source_image or candidate_image
 *       500:
 *         description: Duplicate image comparison failed
 */
 /**
 * @swagger
 * components:
 *   schemas:
 *     AgentAuditRow:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           example: "550e8400-e29b-41d4-a716-446655440000"
 *         agentId:
 *           type: string
 *           example: "9c1e0a5b-2f3d-4a7e-8b1c-1234567890ab"
 *         agentLoginId:
 *           type: string
 *           example: "9821100826"
 *         agentName:
 *           type: string
 *           nullable: true
 *           example: "Rahul Sharma"
 *         rating:
 *           type: string
 *           nullable: true
 *           example: "4"
 *         avgRating:
 *           type: string
 *           nullable: true
 *           example: "3.75"
 *         weekStartDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         weekEndDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         callNumber:
 *           type: string
 *           nullable: true
 *           example: "18499093"
 *         callVlogNumber:
 *           type: string
 *           nullable: true
 *           example: "14014525"
 *
 *     AgentAuditSearchRequest:
 *       type: object
 *       properties:
 *         filters:
 *           type: object
 *           properties:
 *             agentLoginId:
 *               type: string
 *               example: "9821100826"
 *             agentName:
 *               type: string
 *               description: Partial, case-insensitive match
 *               example: "Rahul"
 *             agentId:
 *               type: string
 *               example: "9c1e0a5b-2f3d-4a7e-8b1c-1234567890ab"
 *             rating:
 *               type: string
 *               example: "4"
 *             weekStartFrom:
 *               type: string
 *               format: date-time
 *             weekStartTo:
 *               type: string
 *               format: date-time
 *             weekEndFrom:
 *               type: string
 *               format: date-time
 *             weekEndTo:
 *               type: string
 *               format: date-time
 *             dateFrom:
 *               type: string
 *               format: date-time
 *               description: Filters on createdAt
 *             dateTo:
 *               type: string
 *               format: date-time
 *               description: Filters on createdAt
 *             clientId:
 *               type: integer
 *               description: Super Admin only — filter by client
 *               example: 1000
 *         sortBy:
 *           type: string
 *           enum:
 *             - createdAt
 *             - agentLoginId
 *             - agentName
 *             - rating
 *             - avgRating
 *             - weekStartDate
 *             - weekEndDate
 *           default: createdAt
 *         sortOrder:
 *           type: string
 *           enum: [asc, desc]
 *           default: desc
 *         page:
 *           type: integer
 *           default: 1
 *           example: 1
 *         limit:
 *           type: integer
 *           default: 25
 *           example: 25
 *         download:
 *           type: boolean
 *           description: When true, returns an Excel download URL instead of paginated rows
 *         Excel:
 *           type: boolean
 *           description: Alias of download
 *       example:
 *         filters:
 *           agentLoginId: "9821100826"
 *           agentName: "Rahul"
 *           weekStartFrom: "2026-08-01"
 *           weekEndTo: "2026-08-15"
 *         sortBy: "avgRating"
 *         sortOrder: "desc"
 *         page: 1
 *         limit: 25
 *
 *     AgentAuditSearchListResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: "Agent audit records fetched"
 *         data:
 *           type: object
 *           properties:
 *             data:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/AgentAuditRow'
 *             totalRecords:
 *               type: integer
 *               example: 42
 *             page:
 *               type: integer
 *               example: 1
 *             limit:
 *               type: integer
 *               example: 25
 *
 *     AgentAuditSearchDownloadResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: "Agent audit search download generated"
 *         data:
 *           type: object
 *           properties:
 *             totalRecords:
 *               type: integer
 *               example: 42
 *             url:
 *               type: string
 *               example: "https://storage.googleapis.com/bucket/reports/AgentAuditSearch-20260819.xlsx"
 *             filename:
 *               type: string
 *               example: "AgentAuditSearch-20260819.xlsx"
 *
 * /ai/agent-audit/search:
 *   post:
 *     summary: Search AI Agent Audit records with filters, sorting and pagination
 *     description: Searches the AI_Agent_Audit table (per-call agent rating audits linked to VoiceData_CallLog). Supports filtering by agent, rating, week range, and date range, with optional Excel export.
 *     tags: [AI]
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
 *             $ref: '#/components/schemas/AgentAuditSearchRequest'
 *     responses:
 *       200:
 *         description: Agent audit records fetched or download generated
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/AgentAuditSearchListResponse'
 *                 - $ref: '#/components/schemas/AgentAuditSearchDownloadResponse'
 *       400:
 *         description: Invalid filters
 *       500:
 *         description: Search failed
 *
 *
 */

router.post(
    '/extract-contract-clauses/callback',
    validateAiCallback,
    requestHandler(async (req) => handleContractClauseCallback(req.body || {}))
);

router.post(
    '/extract-invoice/update',
    validateAiCallback,
    requestHandler(async (req) => handleInvoiceUpdate(req.body || {}))
);

router.all('*', authService.attachDefaultCompanyHeader, authService.attachDefaultRoleHeader, authService.validate);

router.post(
    '/extract-tyre-number',
    createAiAccessMiddleware({ handlerKey: 'ai.extract.tyre.number', routePath: '/extract-tyre-number' }),
    upload.single('image'),
    requestHandler(extractTyreNumber)
);

router.post(
    '/detect-person-with-logo-and-uniform',
    createAiAccessMiddleware({ handlerKey: 'ai.detect.person.with.logo.and.uniform', routePath: '/detect-person-with-logo-and-uniform' }),
    upload.single('file'),
    requestHandler(detectPersonWithLogoAndUniform)
);

router.post(
    '/extract-container-number',
    createAiAccessMiddleware({ handlerKey: 'ai.extract.container.number', routePath: '/extract-container-number' }),
    upload.single('image'),
    requestHandler(extractContainerNumber)
);

router.post(
    '/recognize-license-plate',
    createAiAccessMiddleware({ handlerKey: 'ai.recognize.license.plate', routePath: '/recognize-license-plate' }),
    upload.single('image'),
    requestHandler(recognizeLicensePlate)
);

router.post(
    '/check-duplicate-image',
    createAiAccessMiddleware({ handlerKey: 'ai.check.duplicate.image', routePath: '/check-duplicate-image' }),
    upload.single('image'),
    requestHandler(checkDuplicateImage)
);

router.post(
    '/user-folder-duplicate-summary',
    requestHandler(getUserFolderDuplicateSummary)
);

router.post(
    '/user-folder-duplicate-details',
    requestHandler(getUserFolderDuplicateDetails)
);

router.post(
    '/bulk-save-folder-embeddings',
    createAiAccessMiddleware({ handlerKey: 'ai.bulk.save.folder.embeddings', routePath: '/bulk-save-folder-embeddings' }),
    requestHandler(bulkSaveFolderEmbeddings)
);

router.post(
    '/bulk-update-folder-image-metadata',
    requestHandler(bulkUpdateFolderImageMetadata)
);

router.post(
    '/bulk-save-voice-call-logs',
    createAiAccessMiddleware({ handlerKey: 'ai.bulk.save.voice.call.logs', routePath: '/bulk-save-voice-call-logs' }),
    requestHandler(bulkSaveVoiceCallLogs)
);

router.post(
    '/loading_truck_with_vehicle_plate',
    createAiAccessMiddleware({ handlerKey: 'ai.validate.number.plate.with.human.detect', routePath: '/loading_truck_with_vehicle_plate' }),
    upload.single('file'),
    requestHandler(validateNumberPlateWithHumanDetect)
);

router.post(
    '/route-optimize',
    createAiAccessMiddleware({ handlerKey: 'ai.route.optimize', routePath: '/route-optimize' }),
    requestHandler(optimizeRoute)
);

router.post(
    '/classify-document',
    createAiAccessMiddleware({ handlerKey: 'ai.classify.document', routePath: '/classify-document' }),
    upload.single('file'),
    requestHandler(classifyDocument)
);

router.post(
    '/classify-document/compare',
    createAiAccessMiddleware({ handlerKey: 'ai.classify.document.compare', routePath: '/classify-document/compare' }),
    upload.fields([{ name: 'file1', maxCount: 1 }, { name: 'file2', maxCount: 1 }]),
    requestHandler(compareClassifyDocument)
);

router.post(
    '/extract-gc-details',
    createAiAccessMiddleware({ handlerKey: 'ai.extract.gc.details', routePath: '/extract-gc-details' }),
    upload.single('file'),
    requestHandler(extractGcDetails)
);

router.post(
    '/extract-contract-clauses',
    createAiAccessMiddleware({ handlerKey: 'ai.extract.contract.clauses', routePath: '/extract-contract-clauses' }),
    upload.single('file'),
    requestHandler(extractContractClauses)
);

router.post(
    '/check-duplicate-image/compare',
    createAiAccessMiddleware({ handlerKey: 'c', routePath: '/check-duplicate-image/compare' }),
    upload.fields([{ name: 'source_image', maxCount: 1 }, { name: 'candidate_image', maxCount: 1 }]),
    requestHandler(compareDuplicateImage)
);

router.post(
    '/agent-audit/search',
    requestHandler(searchAgentAudit)
);

/**
 * @swagger
 * components:
 *   schemas:
 *     DocumentClassificationExtractResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: "success"
 *         message:
 *           type: string
 *           example: "Document classification extracted successfully"
 *         data:
 *           type: object
 *           properties:
 *             gcsPath:
 *               type: string
 *               example: "1000/AI/DocumentClassificationExtract/1724773800000-document.jpg"
 *             publicUrl:
 *               type: string
 *               example: "https://storage.googleapis.com/..."
 *             extractedData:
 *               type: object
 *               description: Parsed OCR classification details from AI APML service
 */

/**
 * @swagger
 * /ai/document-classification/extract:
 *   post:
 *     summary: Extract document classification details via AI APML service
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Image or document file to classify and extract
 *               document_type:
 *                 type: string
 *                 default: "Logistics_Document"
 *                 example: "Logistics_Document"
 *                 description: Document classification type
 *               document_sub_type:
 *                 type: string
 *                 default: "GC_Front"
 *                 example: "GC_Front"
 *                 description: Document classification sub-type
 *     responses:
 *       200:
 *         description: Document classification extraction successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DocumentClassificationExtractResponse'
 *       400:
 *         description: Missing file or invalid request payload
 *       500:
 *         description: AI service extraction failed
 */
router.post(
    '/document-classification/extract',
    createAiAccessMiddleware({ handlerKey: 'ai.document.classification.extract', routePath: '/document-classification/extract' }),
    upload.single('file'),
    requestHandler(extractDocumentClassification)
);

/**
 * @swagger
 * /ai/document-classification/extract-odometer:
 *   post:
 *     summary: Extract odometer reading from an image via AI APML service
 *     tags: [AI]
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
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Image of the odometer to extract reading from
 *     responses:
 *       200:
 *         description: Odometer reading extracted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               description: Response from AI APML odometer extraction service
 *       400:
 *         description: Missing file or invalid request
 *       500:
 *         description: AI service extraction failed
 */
router.post(
    '/document-classification/extract-odometer',
    createAiAccessMiddleware({ handlerKey: 'ai.document.classification.extract-odometer', routePath: '/document-classification/extract-odometer' }),
    upload.single('file'),
    requestHandler(extractOdometer)
);

/**
 * @swagger
 * /ai/extract-invoice:
 *   post:
 *     summary: Extract invoice details from a PDF document via AI APML service
 *     tags: [AI]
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
 *             required:
 *               - pdf
 *               - template_name
 *             properties:
 *               pdf:
 *                 type: string
 *                 format: binary
 *                 description: PDF document of the invoice
 *               template_name:
 *                 type: string
 *                 example: "SRI HARSHA"
 *                 description: Invoice template name
 *     responses:
 *       200:
 *         description: Invoice extracted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               description: Extracted invoice details returned by the AI service
 *       400:
 *         description: Missing PDF file or template_name
 *       500:
 *         description: AI service extraction failed
 */
router.post(
    '/extract-invoice',
    createAiAccessMiddleware({ handlerKey: 'ai.extract.invoice', routePath: '/extract-invoice' }),
    (req, res, next) => {
        upload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'file', maxCount: 1 }])(req, res, (err) => {
            if (err) return next(err);
            if (!req.file && req.files) {
                req.file = req.files.pdf?.[0] || req.files.file?.[0];
            }
            next();
        });
    },
    requestHandler(extractInvoice)
);

/**
 * @swagger
 * /ai/nav-route/plan:
 *   post:
 *     summary: Plan navigation route with stops and items via AI Nav-Route service
 *     tags: [AI]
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
 *             required:
 *               - start_point
 *               - stops
 *             properties:
 *               start_time:
 *                 type: string
 *                 example: "09:00"
 *               vehicle_type:
 *                 type: string
 *                 example: "truck"
 *               avoid_highways:
 *                 type: boolean
 *                 example: false
 *               avoid_tolls:
 *                 type: boolean
 *                 example: false
 *               num_trips:
 *                 type: integer
 *                 example: 2
 *               start_point:
 *                 type: object
 *                 required:
 *                   - lat
 *                   - lng
 *                 properties:
 *                   lat:
 *                     type: number
 *                     example: 28.6139
 *                   lng:
 *                     type: number
 *                     example: 77.209
 *                   dwell_minutes:
 *                     type: integer
 *                     example: 0
 *                   window_open:
 *                     type: string
 *                     example: ""
 *                   window_close:
 *                     type: string
 *                     example: ""
 *                   items:
 *                     type: array
 *                     items:
 *                       type: object
 *               stops:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - lat
 *                     - lng
 *                   properties:
 *                     lat:
 *                       type: number
 *                       example: 28.7041
 *                     lng:
 *                       type: number
 *                       example: 77.1025
 *                     dwell_minutes:
 *                       type: integer
 *                       example: 15
 *                     window_open:
 *                       type: string
 *                       example: "09:00"
 *                     window_close:
 *                       type: string
 *                       example: "10:30"
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           name:
 *                             type: string
 *                             example: "AC Unit"
 *                           volume_cft:
 *                             type: number
 *                             example: 50
 *     responses:
 *       200:
 *         description: Nav route planned successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *       400:
 *         description: Missing required fields (start_point or stops)
 *       500:
 *         description: Nav route planning failed
 */
router.post(
    '/nav-route/plan',
    createAiAccessMiddleware({ handlerKey: 'ai.nav.route.plan', routePath: '/nav-route/plan' }),
    requestHandler(planNavRoute)
);

module.exports = router;
