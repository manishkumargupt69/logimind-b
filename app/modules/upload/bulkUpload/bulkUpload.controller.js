const router = require('express').Router();
const bulkUploadService = require('./bulkUpload.service');
const authService = require('../../../auth/auth.service');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { requestHandler, ok } = require('../../../shared/http/reqHandler');
const AppError = require('../../../shared/errors/AppError');

const {
    fetchAllData,
} = require("../../../shared/helpers/masterCreator")({table:'UPLOAD_BulkUpload'})

/**
 * @swagger
 * components:
 *   schemas:
 *     BulkUploadExcelResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *           example: File uploaded successfully. Your records are being processed in the background.
 *         data:
 *           type: object
 *           properties:
 *             status:
 *               type: string
 *               example: in_progress
 *             bulkUploadId:
 *               type: string
 *               format: uuid
 *             tempId:
 *               type: string
 *               format: uuid
 *             totalRows:
 *               type: integer
 *               example: 120
 *             fileName:
 *               type: string
 *               example: items.xlsx
 *             filePath:
 *               type: string
 *               example: https://storage.googleapis.com/...
 *
 *     BulkUploadProcessBatchResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *           example: Some rows failed to process
 *         data:
 *           type: object
 *           properties:
 *             status:
 *               type: string
 *               example: partial_success
 *             message:
 *               type: string
 *               example: Some rows failed to process
 *             totalProcessed:
 *               type: integer
 *               example: 8
 *             errors:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   row:
 *                     type: integer
 *                     example: 5
 *                   error:
 *                     type: string
 *                     example: MST_ADM_GEO_Country not found for India
 *
 *     BulkUploadTempResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *           example: Data fetched successfully
 *         data:
 *           type: object
 *           properties:
 *             rawData:
 *               type: array
 *               items:
 *                 type: object
 *             fileName:
 *               type: string
 *               example: file-171264879.xlsx
 *             moduleId:
 *               type: string
 *               example: e7c54a5d-1111-2222-3333-444444444444
 *             subModuleId:
 *               type: string
 *               example: 7df0c4df-1111-2222-3333-444444444444
 *             componentId:
 *               type: string
 *               example: 83ca1d2c-1111-2222-3333-444444444444
 *             subComponentId:
 *               type: string
 *               nullable: true
 *
 *     BulkUploadUpdateAndProcessRowsResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *           example: Rows updated and processed successfully
 *         data:
 *           type: object
 *           properties:
 *             status:
 *               type: string
 *               example: partial_success
 *             message:
 *               type: string
 *               example: Some rows failed to process
 *             processedCount:
 *               type: integer
 *               example: 1
 *             results:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   rowIndex:
 *                     type: integer
 *                     example: 9
 *                   status:
 *                     type: string
 *                     example: success
 *                   error:
 *                     type: string
 *                     nullable: true
 *                     example: vehicleType is missing
 *
 * tags:
 *   - name: Bulk Upload
 *     description: Bulk upload utility APIs
 *
 * /bulkUpload/sample-download:
 *   post:
 *     summary: Download sample Excel for menu IDs
 *     tags: [Bulk Upload]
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
 *               - moduleId
 *               - subModuleId
 *             properties:
 *               moduleId:
 *                 type: string
 *                 example: e7c54a5d-1111-2222-3333-444444444444
 *               subModuleId:
 *                 type: string
 *                 example: 7df0c4df-1111-2222-3333-444444444444
 *               componentId:
 *                 type: string
 *                 example: 83ca1d2c-1111-2222-3333-444444444444
 *               subComponentId:
 *                 type: string
 *                 nullable: true
 *                 example: 2a4fa7f1-1111-2222-3333-444444444444
 *     responses:
 *       200:
 *         description: Sample Excel generated successfully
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
 *                   example: Sample Excel generated successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     fileUrl:
 *                       type: string
 *                       example: http://localhost:5012/files/sampleFiles/Vehicle-171264879.xlsx
 *
 * /bulkUpload/search-bulkUpload:
 *   post:
 *     summary: Get bulk upload records
 *     tags: [Bulk Upload]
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
 *                 example: 20
 *               clientId:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Bulk upload records fetched successfully
 *
 * /bulkUpload/upload-excel:
 *   post:
 *     summary: Upload and validate bulk upload Excel or CSV
 *     tags: [Bulk Upload]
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
 *               - data
 *               - files
 *             properties:
 *               data:
 *                 type: string
 *                 description: JSON string containing module selection ids
 *                 example: '{"moduleId":"e7c54a5d-1111-2222-3333-444444444444","subModuleId":"7df0c4df-1111-2222-3333-444444444444","componentId":"83ca1d2c-1111-2222-3333-444444444444"}'
 *               files:
 *                 type: string
 *                 format: binary
 *               filesMeta:
 *                 type: string
 *                 description: Optional JSON string containing uploaded file metadata from frontend
 *                 example: '{"documentType":"BULK_UPLOAD","description":"Bulk upload Excel file"}'
 *     responses:
 *       200:
 *         description: File uploaded and validated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BulkUploadExcelResponse'
 *
 * /bulkUpload/process-batch/{tempId}:
 *   post:
 *     summary: Process validated temp rows in batches
 *     tags: [Bulk Upload]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: tempId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: batchSize
 *         required: false
 *         schema:
 *           type: integer
 *           example: 10
 *         description: Number of rows to process in one batch
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               replace:
 *                 type: boolean
 *                 example: false
 *                 description: If true, replaces scoped existing data before import when allowed for that bulk upload config.
 *     responses:
 *       200:
 *         description: Batch processed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BulkUploadProcessBatchResponse'
 *
 * /bulkUpload/download/temp/{id}:
 *   get:
 *     summary: Generate and download error Excel for a temp bulk upload record
 *     tags: [Bulk Upload]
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
 *         description: Temp bulk upload record ID
 *     responses:
 *       200:
 *         description: Error Excel generated successfully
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
 *                   example: File generated successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       example: success
 *                     message:
 *                       type: string
 *                       example: File generated successfully
 *                     downloadUrl:
 *                       type: string
 *                       example: http://localhost:5012/files/errorFiles/BulkUploadResult_Vehicle_2026-04-20T10-30-00-000Z.xlsx
 *
 * /bulkUpload/temp/update-and-process-rows/{tempId}:
 *   put:
 *     summary: Update selected temp rows and immediately process them into the main table
 *     tags: [Bulk Upload]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: tempId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - rows
 *             properties:
 *               rows:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - rowIndex
 *                     - data
 *                   properties:
 *                     rowIndex:
 *                       type: integer
 *                       example: 9
 *                     data:
 *                       type: object
 *                       additionalProperties: true
 *                       example:
 *                         vehicleType: HMV
 *                         vehicleStatus: Available
 *     responses:
 *       200:
 *         description: Selected rows updated and processed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BulkUploadUpdateAndProcessRowsResponse'
 *
 * /bulkUpload/temp/rows/{tempId}:
 *   delete:
 *     summary: Delete selected temp bulk upload rows
 *     tags: [Bulk Upload]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: tempId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - rowIndexes
 *             properties:
 *               rowIndexes:
 *                 type: array
 *                 items:
 *                   type: integer
 *                 example: [5, 8, 11]
 *     responses:
 *       200:
 *         description: Selected temp rows deleted successfully
 *       400:
 *         description: Invalid rowIndexes payload
 *       403:
 *         description: Access denied
 *       404:
 *         description: Temp record or rows not found
 *
 * /bulkUpload/temp/{tempId}:
 *   get:
 *     summary: Get temp bulk upload rows and menu selection details
 *     tags: [Bulk Upload]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: tempId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Temp bulk upload data fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BulkUploadTempResponse'
 */

const storage = multer.diskStorage({
    destination(req, file, cb) {
        const uploadDir = path.join(__dirname, '../../../../files/temp');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename(req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, file.fieldname + '-' + uniqueSuffix + ext);
    }
});

const upload = multer({
    storage,
    fileFilter(req, file, cb) {
        if (
            file.mimetype.includes('excel') ||
            file.mimetype.includes('spreadsheet') ||
            file.mimetype === 'text/csv' ||
            file.originalname.endsWith('.csv') ||
            file.originalname.endsWith('.xlsx')
        ) {
            cb(null, true);
        } else {
            cb(AppError.badRequest('Only Excel and CSV files are allowed'));
        }
    }
});

const bulkUploadMiddleware = upload.fields([
    { name: 'files', maxCount: 1 }
]);

function parseJsonField(value, fieldName) {
    if (value === undefined || value === null || value === '') {
        return {};
    }

    if (typeof value === 'object') {
        return value;
    }

    try {
        return JSON.parse(value);
    } catch {
        throw AppError.badRequest(`${fieldName} must be valid JSON`);
    }
}

function getUploadedFile(req) {
    if (Array.isArray(req.files?.files) && req.files.files[0]) {
        return req.files.files[0];
    }

    return null;
}

router.all('*', authService.validate);

router.post('/search-bulkUpload' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/sample-download', requestHandler(async (req) => {
    const subComponentName = req.body?.subComponentName || req.body?.SubComponentName;
    const componentName = req.body?.componentName || req.body?.ComponentName;
    const subModuleName = req.body?.subModuleName || req.body?.SubModuleName;

    const result = await bulkUploadService.sampleExcelDownload(subComponentName, componentName, subModuleName);
    return ok({
        fileUrl: result.fileUrl
    }, 'Sample Excel generated successfully');
}));

router.post('/upload-excel', bulkUploadMiddleware, requestHandler(async (req) => {
    req.setTimeout(600000);
    const uploadedFile = getUploadedFile(req);
    if (!uploadedFile) {
        throw AppError.badRequest('No files uploaded');
    }

    const parsedData = parseJsonField(req.body.data, 'data') || {};
    const subComponentName = parsedData.subComponentName || parsedData.SubComponentName;
    const componentName = parsedData.componentName || parsedData.ComponentName;
    const subModuleName = parsedData.subModuleName || parsedData.SubModuleName;

    if (!componentName && !subComponentName && !subModuleName) {
        throw AppError.badRequest('componentName, subComponentName, or subModuleName is required');
    }

    const filePath  = uploadedFile.path;
    const fileExt   = path.extname(uploadedFile.originalname).toLowerCase();
    const companyId = req.headers.company;
    const branchId  = req.headers.branch || req.user?.branchId;
    const body = {
        componentName: subComponentName || componentName || subModuleName,
        subComponentName,
        componentNameRaw: componentName,
        subModuleName,
        clientId:      req.user?.clientId,
        createdBy:     req.user?.name,
        createdById:   req.user?.id,
        createdByRole: req.user?.role,
        companyId,
        branchId,
        fileType: fileExt
    };

    // ── Phase 1: VERIFY ──────────────────────────────────────────────────────
    // Parse Excel, check headers, validate mandatory fields + data types.
    // Stops here and returns error if any row fails structural checks.
    const verifyResult = await bulkUploadService.verifyExcel({ filePath, body });
    const { tempId, bulkUploadId } = verifyResult;

    // ── Phase 2 & 3: VALIDATE & PROCEED in BACKGROUND ────────────────────────
    const batchSize = parseInt(req.query.batchSize, 10) || 1000;
    const replace   = parsedData.replace === true;

    bulkUploadService.processInBackground({
        tempId,
        bulkUploadId,
        companyId,
        branchId,
        batchSize,
        replace
    });

    return ok({
        status:       'in_progress',
        bulkUploadId,
        tempId,
        totalRows:    verifyResult.totalRows,
        fileName:     verifyResult.fileName,
        filePath:     verifyResult.filePath
    }, 'File uploaded successfully. Your records are being processed in the background.');
}));

router.get('/download/file/:id', requestHandler(async (req) => {
    const result = await bulkUploadService.getBulkUploadFileForDownload(req.params.id, req.user);
    return ok(result);
}));

// Phase 2: VALIDATE — DB lookups + component business rules
router.post('/validate/:tempId', requestHandler(async (req) => {
    const branchId = req.headers.branch || req.user?.branchId;
    const result = await bulkUploadService.validateRows(req.params.tempId, req.headers.company, { branchId });
    return ok(result, result.message);
}));

router.get('/download/temp/:id', requestHandler(async (req) => {
    const result = await bulkUploadService.generateErrorExcel(req.params.id);
    return ok(result);
}));

// Phase 3: PROCEED — batch write to main table (requires validate=true, guard enforced in service)
router.post('/process-batch/:tempId', requestHandler(async (req) => {
    const tempId = req.params.tempId;
    const companyId = req.headers.company;
    const branchId = req.headers.branch || req.user?.branchId;
    const batchSize = parseInt(req.query.batchSize, 10) || 500;
    const replace = req.body && typeof req.body.replace === 'boolean' ? req.body.replace : false;
    const result = await bulkUploadService.triggerBulkUploadProcessing(tempId, companyId, {
        batchSize,
        replace,
        branchId
    });
    return ok(result);
}));

router.put('/temp/update-and-process-rows/:tempId', requestHandler(async (req) => {
    const tempId = req.params.tempId;
    const companyId = req.headers.company;
    const rows = Array.isArray(req.body)
        ? req.body
        : (req.body?.rows || (req.body?.row ? [req.body.row] : (req.body?.rowIndex !== undefined ? [req.body] : req.body)));
    const result = await bulkUploadService.updateAndProcessRows(tempId, rows, companyId);
    return ok(result);
}));

router.delete('/temp/rows/:tempId', requestHandler(async (req) => {
    const result = await bulkUploadService.deleteTempRows(
        req.params.tempId,
        req.body?.rowIndexes,
        req.user
    );
    return ok(result);
}));

router.get('/temp/:tempId', requestHandler(async (req) => {
    return bulkUploadService.getTempUploadReview(req.params.tempId, req.user);
}));

module.exports = router;


