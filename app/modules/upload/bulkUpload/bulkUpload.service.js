const prisma = require('../../../shared/prisma/prisma');
const ExcelJS = require('exceljs');
const config = require('./bulkUploadMasterConfig');
const fs = require('fs');
const path = require('path');
const { generateAutoFields, mapUserError } = require('../../../shared/helpers/commonUtility');
const AppError = require('../../../shared/errors/AppError');
const { createSampleExcelFile } = require('../../../shared/helpers/generateExcel');
const { readConfiguredSpreadsheet, readConfiguredMultiSheetSpreadsheet } = require('../../../shared/helpers/readExcel');
const logger = require('../../../shared/logging/winstonLogger')('[BulkUploadService]');
const GCSUploader = require('../../../shared/files/GCSUploader');

const bulkUploadService = {};

const BULK_UPLOAD_STATUS_TYPES = ['BulkUploadStatus', 'Status'];

const BULK_UPLOAD_CONTEXT_SELECT = {
    id: true,
    moduleId: true,
    subModuleId: true,
    componentId: true,
    subComponentId: true,
    fileName: true,
    filePath: true,
    clientId: true,
    createdBy: true,
    createdById: true,
    createdByRole: true,
    verify: true,
    validate: true,
    status: {
        select: { id: true, codeValue: true, codeType: true, description: true }
    }
};

const TEMP_WITH_BULK_UPLOAD_SELECT = {
    id: true,
    bulkUploadId: true,
    rawData: true,
    statusId: true,
    errorMessage: true,
    status: {
        select: { id: true, codeValue: true, codeType: true, description: true }
    },
    bulkUpload: {
        select: BULK_UPLOAD_CONTEXT_SELECT
    }
};

function buildPublicUrl(filePath) {
    const relative = filePath.split('files').pop().replace(/\\/g, '/');
    return `/files${relative}`;
}

function validateRow(rowData, columnsConfig) {
    const errors = [];
    columnsConfig.forEach((col) => {
        const value = rowData[col.key];
        if (col.required && (value === null || value === undefined || value === '')) {
            errors.push(`Missing ${col.key}`);
        }
        if (value === null || value === undefined || value === '') {
            return;
        }

        if (['number', 'float'].includes(col.type) && Number.isNaN(Number(value))) {
            errors.push(`${col.key} must be a number`);
        }

        if (col.type === 'int' && !Number.isInteger(Number(value))) {
            errors.push(`${col.key} must be an integer`);
        }

        if (col.type === 'boolean') {
            const normalized = String(value).trim().toLowerCase();
            if (!['true', 'false', '1', '0', 'yes', 'no'].includes(normalized)) {
                errors.push(`${col.key} must be a boolean`);
            }
        }

        if (col.type === 'json') {
            if (typeof value === 'string') {
                try {
                    JSON.parse(value);
                } catch {
                    errors.push(`${col.key} must be valid JSON`);
                }
            }
        }

        if (['date', 'datetime', 'DateTime'].includes(col.type) && Number.isNaN(Date.parse(value))) {
            errors.push(`${col.key} must be a valid date`);
        }
    });
    return errors;
}

function formatFirstVerificationError(firstError, isMultiSheet = false) {
    if (!firstError) return '';
    const errList = Array.isArray(firstError.errors) ? firstError.errors : [firstError.errors].filter(Boolean);
    if (!errList.length) return '';
    const errText = errList.length > 3 ? `${errList.slice(0, 3).join(', ')} (+${errList.length - 3} more)` : errList.join(', ');
    const sheetPart = isMultiSheet && firstError.sheet ? `Sheet: ${firstError.sheet}, ` : '';
    const rowPart = firstError.rowIndex ? `Row ${firstError.rowIndex}` : '';
    const location = `${sheetPart}${rowPart}`.trim();
    return location ? `: [${location}] ${errText}.` : `: ${errText}.`;
}

async function resolveMenuContextByComponentName(componentName, clientId) {
    const menus = await prisma.MST_GBL_Menu.findMany({
        where: {
            componentName: { equals: componentName, mode: 'insensitive' },
            deleted: false,
            ...(clientId ? { clientId: { in: [clientId, 1000] } } : {})
        },
        select: {
            id: true,
            clientId: true,
            componentName: true,
            parent: {
                select: {
                    id: true,
                    componentName: true,
                    parent: {
                        select: {
                            id: true,
                            componentName: true,
                            parent: {
                                select: { id: true, componentName: true }
                            }
                        }
                    }
                }
            }
        }
    });

    if (!menus.length) {
        const compactName = String(componentName).replace(/\s+/g, '');
        const fallbackMenus = await prisma.MST_GBL_Menu.findMany({
            where: {
                OR: [
                    { componentName: { contains: compactName, mode: 'insensitive' } },
                    { componentName: { contains: componentName, mode: 'insensitive' } }
                ],
                deleted: false,
                ...(clientId ? { clientId: { in: [clientId, 1000] } } : {})
            },
            select: {
                id: true,
                clientId: true,
                componentName: true,
                parent: {
                    select: {
                        id: true,
                        componentName: true,
                        parent: {
                            select: {
                                id: true,
                                componentName: true,
                                parent: {
                                    select: { id: true, componentName: true }
                                }
                            }
                        }
                    }
                }
            }
        });
        if (fallbackMenus.length) {
            menus.push(...fallbackMenus);
        }
    }

    if (!menus.length) {
        throw AppError.badRequest(`Component menu "${componentName}" is not configured for bulk upload`);
    }

    const scopedMenus = clientId
        ? menus.filter((menu) => menu.clientId === clientId)
        : menus;
    const selectedMenus = scopedMenus.length ? scopedMenus : menus.filter((menu) => menu.clientId === 1000);

    if (selectedMenus.length > 1) {
        throw AppError.badRequest(`Multiple menu records found for "${componentName}". Please make componentName unique.`);
    }

    const node = selectedMenus[0];
    const p1 = node.parent;
    const p2 = p1?.parent;
    const p3 = p2?.parent;

    if (p3) {
        // Node is SubComponent (Level 4)
        return {
            moduleId: p3.id,
            subModuleId: p2.id,
            componentId: p1.id,
            subComponentId: node.id,
            moduleName: p3.componentName,
            subModuleName: p2.componentName,
            componentName: p1.componentName,
            subComponentName: node.componentName
        };
    }

    if (p2) {
        // Node is Component (Level 3)
        return {
            moduleId: p2.id,
            subModuleId: p1.id,
            componentId: node.id,
            subComponentId: null,
            moduleName: p2.componentName,
            subModuleName: p1.componentName,
            componentName: node.componentName,
            subComponentName: null
        };
    }

    if (p1) {
        // Node is SubModule (Level 2)
        return {
            moduleId: p1.id,
            subModuleId: node.id,
            componentId: null,
            subComponentId: null,
            moduleName: p1.componentName,
            subModuleName: node.componentName,
            componentName: null,
            subComponentName: null
        };
    }

    return {
        moduleId: node.id,
        subModuleId: null,
        componentId: null,
        subComponentId: null,
        moduleName: node.componentName,
        subModuleName: null,
        componentName: null,
        subComponentName: null
    };
}
// ─── Helpers used by sampleExcelDownload ────────────────────────────────────

function sanitizeWorksheetName(name) {
    return String(name || 'Sample')
        .replace(/['\[\]\*\?\/\\:]/g, '_')
        .substring(0, 31);
}

// ─── Helpers used by verifyExcel ────────────────────────────────────────────

async function getStatusId(codeValue) {
    for (const codeType of [...BULK_UPLOAD_STATUS_TYPES, null]) {
        const status = await prisma.MST_GBL_GeneralCode.findFirst({
            where: {
                ...(codeType ? { codeType } : {}),
                codeValue: { equals: codeValue, mode: 'insensitive' },
                deleted: false
            },
            select: { id: true }
        });

        if (status?.id) return status.id;
    }

    throw AppError.badRequest(`Bulk upload status not configured for ${codeValue}`);
}

function normalizePathSegment(value, fallback = 'General') {
    const normalized = String(value || fallback)
        .trim()
        .replace(/[\\/]+/g, '-')
        .replace(/\s+/g, '-');
    return normalized || fallback;
}

function buildBulkUploadFolder(body = {}) {
    return [
        normalizePathSegment(body.clientId, 'client'),
        'BulkUpload',
        normalizePathSegment(body.componentName, 'Component')
    ].join('/');
}

async function uploadBulkUploadSourceFile(filePath, body = {}) {
    const folder = buildBulkUploadFolder(body);
    return GCSUploader.uploadToGCS(filePath, folder, { deleteLocal: false });
}

function parseStrictDateParts(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth()    !== month - 1 ||
        date.getUTCDate()     !== day
    ) return null;
    return date.toISOString();
}

function extractExcelCellValue(value) {
    if (typeof value === 'object' && value !== null && 'result' in value) {
        return value.result;
    }

    if (typeof value === 'object' && value !== null && 'richText' in value) {
        return value.richText.map((r) => r.text).join('');
    }

    return value;
}

function parseBulkNumber(value) {
    const extractedValue = extractExcelCellValue(value);

    if (extractedValue === null || extractedValue === undefined) {
        return null;
    }

    if (typeof extractedValue === 'number') {
        return Number.isFinite(extractedValue) ? extractedValue : NaN;
    }

    const normalized = String(extractedValue).trim();
    if (!normalized) {
        return null;
    }

    const numberValue = Number(normalized.replace(/,/g, ''));
    return Number.isNaN(numberValue) ? NaN : numberValue;
}

function normalizeCellValue(value, type) {
    if (value === '' || value === undefined) return null;
    type = type?.toLowerCase();

    if (type === 'string' && value != null) return String(value).trim();
    if (['number', 'float'].includes(type) && value != null) {
        const num = parseBulkNumber(value);
        return Number.isNaN(num) ? extractExcelCellValue(value) : num;
    }
    if (type === 'int' && value != null) {
        const num = parseBulkNumber(value);
        return Number.isNaN(num) ? extractExcelCellValue(value) : num;
    }
    if (type === 'boolean' && value != null) {
        const normalized = String(value).trim().toLowerCase();
        if (['true',  '1', 'yes'].includes(normalized)) return true;
        if (['false', '0', 'no' ].includes(normalized)) return false;
        return value;
    }
    if (type === 'json' && typeof value === 'string') {
        try { return JSON.parse(value); } catch { return value; }
    }
    if (type === 'date' && value != null) {
        if (value instanceof Date) return isNaN(value.getTime()) ? value : value.toISOString();
        const str = String(value).trim();
        if (!str) return null;
        const dmyMatch = str.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
        if (dmyMatch) { const [, d, m, y] = dmyMatch; return parseStrictDateParts(Number(y), Number(m), Number(d)) || str; }
        const ymdMatch = str.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
        if (ymdMatch) { const [, y, m, d] = ymdMatch; return parseStrictDateParts(Number(y), Number(m), Number(d)) || str; }
        const fallback = new Date(str);
        return isNaN(fallback.getTime()) ? str : fallback.toISOString();
    }
    return value;
}

// ─── Service methods ─────────────────────────────────────────────────────────

bulkUploadService.getBulkUploadFileForDownload = async (bulkUploadId, user) => {
    const bulkUpload = await prisma.UPLOAD_BulkUpload.findUnique({
        where: { id: bulkUploadId },
        select: {
            id: true,
            clientId: true,
            fileName: true,
            filePath: true
        }
    });

    if (!bulkUpload) {
        throw AppError.notFound('Bulk upload record not found');
    }

    if (!isSuperAdmin(user) && bulkUpload.clientId !== user?.clientId) {
        throw AppError.forbidden('Access denied.');
    }

    const filePath = bulkUpload.filePath || null;
    const isLocalFilePath = !filePath || filePath.startsWith('/files') || filePath.startsWith('files/');

    if (filePath && !isLocalFilePath) {
        const fileName = bulkUpload.fileName;
        const downloadFileName = String(fileName).replace(/"/g, '');
        return {
            signedUrl: await GCSUploader.generateSignedUrl(
                filePath,
                15,
                { responseDisposition: `attachment; filename="${downloadFileName}"` }
            ),
            fileName
        };
    }

    const storedPath = filePath || `files/temp/${bulkUpload.fileName}`;
    const absolutePath = resolveStoredFilePath(storedPath);

    if (!absolutePath || !fs.existsSync(absolutePath)) {
        throw AppError.notFound('Bulk upload file not found');
    }

    return {
        filePath: absolutePath,
        fileName: bulkUpload.fileName
    };
};

bulkUploadService.sampleExcelDownload = async (subComponentName, componentName, subModuleName) => {
    const targetComponentName = subComponentName || componentName || subModuleName;
    if (!targetComponentName) {
        throw AppError.badRequest('componentName, subComponentName, or subModuleName is required');
    }

    const cfg = config.resolveByComponentName(targetComponentName);
    if (cfg?.__ambiguous) {
        throw AppError.badRequest('Multiple bulk upload configs found for this componentName. Please use a unique componentName.');
    }

    if (!cfg?.columns && !cfg?.sheets) {
        throw AppError.badRequest('Sample Excel download is not configured for the selected componentName');
    }

    const saveDir = path.join(path.resolve(__dirname, '../../../../'), 'files', 'sampleFiles');
    const fileBaseName = cfg.subComponentName || cfg.componentName || cfg.subModuleName || targetComponentName;
    const lovData = {};

    // Collect all columns and mappings from root config and all sheets (if multi-sheet)
    const allColumns = [...(cfg.columns || [])];
    const allMappings = [...(cfg.mappings || [])];

    if (cfg.isMultiSheet && cfg.sheets) {
        for (const sheetDef of Object.values(cfg.sheets)) {
            if (Array.isArray(sheetDef.columns)) {
                for (const col of sheetDef.columns) {
                    if (!allColumns.some((c) => c.key === col.key)) {
                        allColumns.push(col);
                    }
                }
            }
            if (Array.isArray(sheetDef.mappings)) {
                for (const m of sheetDef.mappings) {
                    if (!allMappings.some((existing) => existing.from === m.from)) {
                        allMappings.push(m);
                    }
                }
            }
        }
    }

    if (allColumns.length > 0 && allMappings.length > 0) {
        for (const col of allColumns) {
            if (!col.lov) continue;
            const mapping = allMappings.find((m) => m.from === col.key);
            if (!mapping || !mapping.model || !mapping.lookup) continue;
            const where = {
                ...(mapping.hasDeleted === false ? {} : { deleted: false }),
                ...(mapping.extraWhere || {})
            };
            let records = [];
            try {
                records = await prisma[mapping.model].findMany({
                    where,
                    select: { [mapping.lookup]: true },
                    orderBy: { [mapping.lookup]: 'asc' }
                });
            } catch (err) {
                if (err.message?.includes('Unknown argument `deleted`') || err.message?.includes('Unknown argument "deleted"')) {
                    delete where.deleted;
                    try {
                        records = await prisma[mapping.model].findMany({
                            where,
                            select: { [mapping.lookup]: true },
                            orderBy: { [mapping.lookup]: 'asc' }
                        });
                    } catch (innerErr) {
                        records = [];
                    }
                } else {
                    records = [];
                }
            }
            const values = records.map((r) => r[mapping.lookup]).filter(Boolean);
            lovData[col.key] = [...new Set(values)];
        }
    }

    let resultFile;
    if (cfg.isMultiSheet && cfg.sheets) {
        const multiSheets = Object.values(cfg.sheets).map((s) => ({
            sheetName: s.sheetName,
            columns: s.columns,
            sampleRows: s.sampleRows,
            sampleRow: s.sampleRow
        }));
        resultFile = await createSampleExcelFile({
            sheets: multiSheets,
            columns: allColumns,
            fileBaseName,
            outputDir: saveDir,
            instructions: cfg.instructions,
            lovData
        });
    } else {
        resultFile = await createSampleExcelFile({
            sheetName: sanitizeWorksheetName(fileBaseName),
            columns: cfg.columns,
            fileBaseName,
            outputDir: saveDir,
            sampleRow: cfg.sampleRow,
            sampleRows: cfg.sampleRows,
            instructions: cfg.instructions,
            lovData
        });
    }

    const { filePath } = resultFile;
    return { status: 'success', message: 'Sample Excel generated successfully', fileUrl: buildPublicUrl(filePath) };
};

bulkUploadService.verifyExcel = async ({ filePath, body }) => {
    const { componentName, clientId, createdById } = body;
    const fileName = path.basename(filePath);

    if (!componentName) throw AppError.badRequest('componentName is required');

    const cfg = config.resolveByComponentName(componentName);
    if (!cfg || (!cfg.columns && !cfg.sheets)) throw AppError.badRequest('Bulk upload is not configured for the selected component. Please contact admin.');
    if (cfg.__ambiguous)      throw AppError.badRequest('Multiple bulk upload configs found for this componentName. Please use a unique componentName.');

    // Resolve menu context + all needed status IDs in parallel
    const [menuContext, inProgressStatusId, errorStatusId, pendingStatusId] = await Promise.all([
        resolveMenuContextByComponentName(componentName, clientId),
        getStatusId('In Progress'),
        getStatusId('Error'),
        getStatusId('Pending')
    ]);

    const filePublicUrl = buildPublicUrl(filePath);
    let storedFilePath   = filePublicUrl;

    // Create BulkUpload + Temp in one nested DB write
    const record = await prisma.UPLOAD_BulkUpload.create({
        data: {
            moduleId:       menuContext.moduleId,
            subModuleId:    menuContext.subModuleId,
            componentId:    menuContext.componentId,
            subComponentId: menuContext.subComponentId,
            fileName,
            filePath:       filePublicUrl,
            totalRecords:   0,
            successCount:   0,
            errorCount:     0,
            statusId:       inProgressStatusId,
            errorMessage:   null,
            verify:         false,
            validate:       false,
            processed:      false,
            clientId:       body.clientId,
            createdBy:      body.createdBy,
            createdById:    body.createdById,
            createdByRole:  body.createdByRole
        }
    });
    const bulkUploadId = record.id;

    // Small helper — mark BulkUpload as Error without touching temp rawData
    const markFailed = (msg, extra = {}) =>
        prisma.UPLOAD_BulkUpload.update({
            where: { id: bulkUploadId },
            data:  { statusId: errorStatusId, errorMessage: msg, ...extra }
        });

    // ── Upload file to GCS ───────────────────────────────────────────────────
    try {
        const upload = await uploadBulkUploadSourceFile(filePath, body);
        storedFilePath = upload.gcsPath;
        await prisma.UPLOAD_BulkUpload.update({
            where: { id: bulkUploadId },
            data:  { filePath: storedFilePath, fileName: upload.fileName || fileName }
        });
    } catch (err) {
        const msg = mapUserError(err) || 'Unable to save uploaded file to storage';
        await markFailed(msg);
        throw AppError.internal(msg);
    }

    // ── Parse Excel ──────────────────────────────────────────────────────────
    if (cfg.isMultiSheet && cfg.sheets) {
        let multiSheetResult;
        try {
            multiSheetResult = await readConfiguredMultiSheetSpreadsheet({
                filePath,
                sheetsConfig: cfg.sheets,
                normalizeCellValue
            });
        } catch (err) {
            const msg = mapUserError(err) || 'Unable to read the uploaded multi-sheet Excel file';
            await markFailed(msg);
            throw AppError.badRequest(msg);
        }

        if (multiSheetResult.missingSheets.length > 0) {
            const msg = `Missing required sheet(s): ${multiSheetResult.missingSheets.join(', ')}`;
            await markFailed(msg);
            throw AppError.badRequest(msg);
        }

        const sheetKeys = Object.keys(cfg.sheets);
        const sheetValidationErrors = [];
        const multiSheetRawData = { isMultiSheet: true };
        let totalRecords = 0;

        for (const sKey of sheetKeys) {
            const sDef = cfg.sheets[sKey];
            const sheetData = multiSheetResult.sheets[sKey] || {};
            const expectedHeaders = sDef.columns.map((col) =>
                col.header.toString().toLowerCase().replace(/\s+/g, '').replace(/\*/g, '').trim()
            );
            const missingHeaders = expectedHeaders.filter((h) => !sheetData.headers.includes(h));
            if (missingHeaders.length) {
                const msg = `Missing headers in sheet "${sDef.sheetName}": ${missingHeaders.join(', ')}`;
                await markFailed(msg);
                throw AppError.badRequest(msg);
            }

            const rows = (sheetData.dataRows || []).map(({ rowIndex, rowData }) => {
                const errors = validateRow(rowData, sDef.columns);
                if (errors.length) sheetValidationErrors.push({ sheet: sDef.sheetName, rowIndex, errors });
                return { rowIndex, data: rowData };
            });

            const dataKey = sDef.dataKey || sKey;
            multiSheetRawData[dataKey] = rows;
            totalRecords += rows.length;
        }

        const primarySheetKey = sheetKeys[0];
        const primarySheetDef = cfg.sheets[primarySheetKey];
        const primaryDataKey = primarySheetDef?.dataKey || primarySheetKey;
        const primaryRows = multiSheetRawData[primaryDataKey] || [];
        if (!primaryRows.length) {
            const sheetName = primarySheetDef?.sheetName || primarySheetKey;
            await markFailed(`No data rows found in ${sheetName} sheet`);
            throw AppError.badRequest(`No data rows found in ${sheetName} sheet`);
        }

        const primaryTotalRecords = primaryRows.length;

        if (sheetValidationErrors.length) {
            const detail = formatFirstVerificationError(sheetValidationErrors[0], true);
            const msg = detail
                ? `Verification failed across worksheets${detail} Fix the errors and re-upload.`
                : 'Verification failed across worksheets. Fix the errors and re-upload.';
            await markFailed(msg, { totalRecords: primaryTotalRecords });
            throw new AppError(msg, 400, {
                responseBody: {
                    status: 'error',
                    message: msg,
                    bulkUploadId,
                    totalRows: primaryTotalRecords,
                    errorCount: sheetValidationErrors.length,
                    errors: sheetValidationErrors
                }
            });
        }

        const [, tempRecord] = await Promise.all([
            prisma.UPLOAD_BulkUpload.update({
                where: { id: bulkUploadId },
                data: {
                    verify: true,
                    totalRecords: primaryTotalRecords,
                    statusId: inProgressStatusId,
                    errorMessage: null,
                    updatedAt: new Date(),
                    updatedBy: createdById
                }
            }),
            prisma.MST_GBL_Temp.create({
                data: { bulkUploadId, rawData: multiSheetRawData, statusId: pendingStatusId, errorMessage: null },
                select: { id: true }
            })
        ]);

        const message = typeof cfg.buildVerifyMessage === 'function'
            ? cfg.buildVerifyMessage(multiSheetRawData, primaryTotalRecords, sheetKeys)
            : `${primaryTotalRecords} rows verified across ${sheetKeys.length} sheet(s) successfully. Proceed to validate.`;

        return {
            status: 'verified',
            message,
            bulkUploadId,
            tempId: tempRecord.id,
            fileName,
            filePath: storedFilePath,
            totalRows: primaryTotalRecords
        };
    }

    let headers, dataRows;
    try {
        ({ headers, dataRows } = await readConfiguredSpreadsheet({
            filePath, fileType: body.fileType, columns: cfg.columns, normalizeCellValue
        }));
    } catch (err) {
        const msg = mapUserError(err) || 'Unable to read the uploaded Excel file';
        await markFailed(msg);
        throw AppError.badRequest(msg);
    }

    if (!dataRows.length) {
        await markFailed('No data rows found in the file');
        throw AppError.badRequest('No data rows found in the file');
    }

    // ── Check 1: Required column headers present ─────────────────────────────
    const headersToCheck = cfg.allowPartialColumns
        ? cfg.columns.filter((col) => col.required)
        : cfg.columns;
    const expectedHeaders = headersToCheck.map((col) =>
        col.header.toString().toLowerCase().replace(/\s+/g, '').replace(/\*/g, '').trim()
    );
    const missingHeaders = expectedHeaders.filter((h) => !headers.includes(h));
    if (missingHeaders.length) {
        const msg = `Missing headers: ${missingHeaders.join(', ')}`;
        await markFailed(msg);
        throw AppError.badRequest(msg);
    }

    // ── Check 2: Required fields + data types per row ────────────────────────
    const rowErrors = [];
    const allRows   = dataRows.map(({ rowIndex, rowData }) => {
        const errors = validateRow(rowData, cfg.columns);
        if (errors.length) rowErrors.push({ rowIndex, errors });
        return { rowIndex, data: rowData };
    });

    if (rowErrors.length) {
        const detail = formatFirstVerificationError(rowErrors[0], false);
        const msg = detail
            ? `Verification failed${detail} Fix the errors and re-upload.`
            : 'Verification failed. Fix the errors and re-upload.';
        await markFailed(msg, { totalRecords: dataRows.length });
        throw new AppError(msg, 400, {
            responseBody: {
                status:       'error',
                message:      msg,
                bulkUploadId,
                totalRows:    dataRows.length,
                errorCount:   rowErrors.length,
                errors:       rowErrors
            }
        });
    }

    // ── All rows passed → verify=true + push to temp (Pending) ──────────────
    const [, tempRecord] = await Promise.all([
        prisma.UPLOAD_BulkUpload.update({
            where: { id: bulkUploadId },
            data:  {
                verify:       true,
                totalRecords: allRows.length,
                statusId:     inProgressStatusId,
                errorMessage: null,
                updatedAt:    new Date(),
                updatedBy:    createdById
            }
        }),
        prisma.MST_GBL_Temp.create({
            data:   { bulkUploadId, rawData: allRows, statusId: pendingStatusId, errorMessage: null },
            select: { id: true }
        })

    ]);

    return {
        status:       'verified',
        message:      `${allRows.length} rows verified successfully. Proceed to validate.`,
        bulkUploadId,
        tempId:       tempRecord.id,
        fileName,
        filePath:     storedFilePath,
        totalRows:    allRows.length
    };
};

async function validateGenericMultiSheet(tempRecord, cfg, context) {
    const rawData = tempRecord.rawData || {};
    const sheetKeys = Object.keys(cfg.sheets || {});
    const sheetsData = {};
    let totalErrors = 0;
    let totalRows = 0;
    const allCombinedRows = [];

    for (const sKey of sheetKeys) {
        const sDef = cfg.sheets[sKey];
        const dataKey = sDef.dataKey || sKey;
        const sheetRows = Array.isArray(rawData[dataKey]) ? rawData[dataKey] : [];
        totalRows += sheetRows.length;

        const rowsForCache = sheetRows.map((r) => ({ rowData: r.data }));
        const lookupCache = await buildLookupCache(rowsForCache, sDef.mappings || [], context);

        for (const row of sheetRows) {
            const rowErrors = validateDBRulesFromCache(row.data, sDef.mappings || [], lookupCache, sDef.columns || []);
            row.errorMessage = rowErrors.length ? rowErrors.join('; ') : null;
            if (row.errorMessage) {
                row.proceedData = null;
                totalErrors++;
            } else {
                const mappedData = { ...row.data };
                (sDef.mappings || []).forEach((m) => {
                    const val = row.data[m.from];
                    const extraKey = m.extraWhere ? JSON.stringify(m.extraWhere) : '';
                    const modelKey = `${m.model}__${m.lookup}__${m.from}__${extraKey}`;
                    const resolved = lookupCache[modelKey]?.[String(val).toLowerCase().trim()] || lookupCache[m.model]?.[String(val).toLowerCase().trim()];
                    if (resolved) mappedData[m.field] = resolved[m.target || 'id'] || resolved.id || resolved;
                    else if (row.data[m.field]) mappedData[m.field] = row.data[m.field];
                });
                row.proceedData = mappedData;
            }
        }
        sheetsData[dataKey] = sheetRows;
        allCombinedRows.push(...sheetRows);
    }

    const allValid = totalErrors === 0;
    const validationStatus = allValid ? 'In Progress' : 'Error';
    const validationMessage = allValid
        ? null
        : `${totalErrors} row error(s) found across sheets. Please review and fix before proceeding.`;
    const validationStatusId = await getStatusId(validationStatus);

    await prisma.MST_GBL_Temp.update({
        where: { id: tempRecord.id },
        data: { rawData, statusId: validationStatusId, errorMessage: validationMessage },
        select: { id: true }
    });

    if (tempRecord.bulkUploadId) {
        await prisma.UPLOAD_BulkUpload.update({
            where: { id: tempRecord.bulkUploadId },
            data: {
                validate: allValid,
                statusId: validationStatusId,
                errorMessage: validationMessage,
                updatedAt: new Date()
            },
            select: { id: true }
        });
    }

    return {
        validate: allValid,
        status: allValid ? 'validated' : 'validated_with_errors',
        message: validationMessage || 'All sheets validated successfully',
        tempId: tempRecord.id,
        bulkUploadId: tempRecord.bulkUploadId,
        totalRows,
        errorCount: totalErrors,
        successCount: totalRows - totalErrors,
        isMultiSheet: true,
        rawData,
        sheets: sheetsData,
        rows: allCombinedRows,
        data: {
            tempId: tempRecord.id,
            status: allValid ? 'valid' : 'error',
            validationStatus,
            totalRows,
            errorCount: totalErrors,
            successCount: totalRows - totalErrors,
            isMultiSheet: true,
            rawData,
            sheets: sheetsData
        }
    };
}

// DB-lookup validation + per-component business rules.
// Must be called after verifyExcel (verify=true).
bulkUploadService.validateRows = async (tempId, companyId, options = {}) => {
    const { tempRecord, cfg, processKey } = await getTempRecordWithConfig(tempId);

    const bulkUpload = tempRecord.bulkUpload || {};
    if (!bulkUpload.verify) {
        throw AppError.badRequest('Excel must be verified before validation. Please call verify first.');
    }

    if (tempRecord.rawData && tempRecord.rawData.isMultiSheet) {
        const branchId = (typeof options === 'object' ? (options?.branchId || options?.headers?.branch) : options) || bulkUpload.branchId;
        const context = {
            clientId: bulkUpload.clientId,
            companyId,
            createdById: bulkUpload.createdById,
            branchId
        };

        if (typeof cfg.validateMultiSheet === 'function') {
            return await cfg.validateMultiSheet(tempRecord, cfg, context, prisma, {
                buildLookupCache,
                validateDBRulesFromCache,
                getStatusId,
                sortTempRowsForReview
            });
        }

        return await validateGenericMultiSheet(tempRecord, cfg, context);
    }

    const rawData = Array.isArray(tempRecord.rawData) ? tempRecord.rawData : [];
    if (!rawData.length) {
        throw AppError.badRequest('No rows found in temp record to validate.');
    }

    const branchId = typeof options === 'object' ? (options?.branchId || options?.headers?.branch) : options;

    const context = {
        clientId: bulkUpload.clientId,
        companyId,
        createdById: bulkUpload.createdById,
        branchId: branchId || bulkUpload.branchId
    };

    // Build lookup cache from all rows (not just valid ones — give full picture)
    const rowsForCache = rawData.map((row) => ({ rowData: row.data }));
    const lookupCache = await buildLookupCache(rowsForCache, cfg.mappings, context);

    let errorCount = 0;
    let successCount = 0;

    const preliminaryValidRows = [];

    for (const row of rawData) {
        const rowErrors = [];
        row.proceedData = null;

        // DB lookup / mapping validation
        const dbErrors = validateDBRulesFromCache(row.data, cfg.mappings, lookupCache, cfg.columns);
        rowErrors.push(...dbErrors);

        // Config enrichment (e.g. employee enrichRow)
        if (!rowErrors.length) {
            const enrichmentErrors = await applyConfigEnrichment(row.data, cfg, context);
            rowErrors.push(...enrichmentErrors);
        }

        row.errorMessage = rowErrors.length ? rowErrors.join('; ') : null;
        row.processed = false;
        if (!row.errorMessage) preliminaryValidRows.push(row);
    }

    await applyBusinessValidation(preliminaryValidRows, cfg, context);

    for (const row of rawData) {
        if (row.errorMessage) {
            row.proceedData = null;
            errorCount += 1;
        } else {
            row.proceedData = buildProceedData(row.proceedData || row.data, tempRecord, cfg, { companyId, processType: processKey });
            successCount += 1;
        }
    }

    const allValid = errorCount === 0;
    const validationStatus = allValid ? 'In Progress' : 'Error';
    const validationMessage = allValid
        ? null
        : `${errorCount} rows have validation errors. Please review and fix before proceeding.`;
    const validationStatusId = await getStatusId(validationStatus);

    await prisma.MST_GBL_Temp.update({
        where: { id: tempRecord.id },
        data: { rawData, statusId: validationStatusId, errorMessage: validationMessage },
        select: { id: true }
    });

    await prisma.UPLOAD_BulkUpload.update({
        where: { id: tempRecord.bulkUploadId },
        data: {
            validate: allValid,
            totalRecords: rawData.length,
            successCount,
            errorCount,
            statusId: validationStatusId,
            errorMessage: validationMessage,
            updatedAt: new Date()
        },
        select: { id: true }
    });

    const sortedRows = sortTempRowsForReview(rawData);

    return {
        status: allValid ? 'validated' : 'validated_with_errors',
        message: allValid
            ? `All ${successCount} rows passed validation. You can now proceed.`
            : `${errorCount} rows have validation errors. Please review and fix before proceeding.`,
        tempId: tempRecord.id,
        bulkUploadId: tempRecord.bulkUploadId,
        totalRows: rawData.length,
        successCount,
        errorCount,
        validate: allValid,
        rows: sortedRows,
        rawData
    };
};

function isSuperAdmin(user) {
    return user?.role === 'Super Admin' || user?.isSuperAdmin === true;
}

async function findConfigEntryByMenuIds(moduleId, subModuleId, componentId, subComponentId = null) {
    const menuIds = [moduleId, subModuleId, componentId, subComponentId].filter(Boolean);
    
    const menus = await prisma.MST_GBL_Menu.findMany({
        where: { id: { in: menuIds }, deleted: false },
        select: { id: true, moduleName: true, componentName: true }
    });

    const menuMap = new Map(menus.map((m) => [m.id, m]));

    const moduleName       = menuMap.get(moduleId)?.componentName;
    const subModuleName    = menuMap.get(subModuleId)?.componentName;
    const componentName    = componentId ? menuMap.get(componentId)?.componentName : null;
    const subComponentName = subComponentId ? menuMap.get(subComponentId)?.componentName : null;

    let cfg = subComponentName ? config.resolveByComponentName(subComponentName) : null;
    if (!cfg && componentName) {
        cfg = config.resolveByComponentName(componentName);
    }
    if (!cfg && subModuleName) {
        cfg = config.resolveByComponentName(subModuleName);
    }

    if (!cfg) return null;
    if (cfg.__ambiguous) {
        throw AppError.badRequest('Multiple bulk upload configs found for the selected component.');
    }

    const configKey = cfg.table || subComponentName || componentName || subModuleName || moduleName;
    return { key: configKey, cfg };
}

async function updateBulkUploadStatusByTempId(tempId, statusCodeValue, errorMessage = null) {
    const tempRecord = await prisma.MST_GBL_Temp.findUnique({
        where: { id: tempId },
        select: { id: true, bulkUploadId: true }
    });

    if (!tempRecord?.bulkUploadId) {
        throw AppError.notFound('Temp record not found');
    }

    const statusId = await getStatusId(statusCodeValue);

    await prisma.MST_GBL_Temp.update({
        where: { id: tempId },
        data: {
            statusId,
            errorMessage
        },
        select: { id: true }
    });

    await prisma.UPLOAD_BulkUpload.update({
        where: { id: tempRecord.bulkUploadId },
        data: {
            statusId,
            errorMessage,
            updatedAt: new Date()
        },
        select: { id: true }
    });
}

function getBulkUploadStatusSummary(successCount, errorCount) {
    let status = 'Success';
    let message = 'All rows processed successfully';

    if (successCount === 0) {
        status = 'Error';
        message = 'No valid rows to process';
    } else if (errorCount > 0) {
        status = 'Partial Success';
        message = 'Some rows failed to process';
    }

    return { status, message };
}

function ensureDir(dirPath) {
    if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
}

function resolveStoredFilePath(filePath) {
    if (!filePath) return null;
    if (path.isAbsolute(filePath)) return filePath;

    const normalizedPath = String(filePath).replace(/^\//, '').replace(/\//g, path.sep);
    return path.join(path.resolve(__dirname, '../../../../'), normalizedPath);
}

function prepareExcelColumns(columns) {
    return columns.map((col) => {
        const header = col.header || col.key;
        const headerText = header.charAt(0).toUpperCase() + header.slice(1);
        return { ...col, header: headerText, width: Math.max(headerText.length + 5, 20) };
    });
}

async function buildLookupCache(dataRows, mappings, context = {}) {
    const cache = {};
    if (!mappings?.length) return cache;

    // Group compatible mappings so multiple fields can be resolved in one DB call.
    const groupedMappings = new Map();

    for (const map of mappings) {
        const extraWhere = map.extraWhere || {};
        const groupKey = JSON.stringify({
            model: map.model,
            lookup: map.lookup,
            extraWhere,
            byClient: Boolean(map.byClient),
            byCompany: Boolean(map.byCompany)
        });

        if (!groupedMappings.has(groupKey)) {
            groupedMappings.set(groupKey, {
                model: map.model,
                lookup: map.lookup,
                extraWhere,
                byClient: Boolean(map.byClient),
                byCompany: Boolean(map.byCompany),
                maps: [],
                values: new Set(),
                targetFields: new Set()
            });
        }

        const group = groupedMappings.get(groupKey);
        group.maps.push(map);
        group.targetFields.add(map.target || 'id');

        dataRows
            .map(({ rowData }) => (map.value !== undefined ? map.value : rowData[map.from]))
            .filter((v) => v !== undefined && v !== null && v !== '')
            .map((v) => String(v).trim())
            .forEach((value) => group.values.add(value));
    }

    for (const group of groupedMappings.values()) {
        const uniqueValues = [...group.values];
        if (!uniqueValues.length) continue;

        const prismaModel = prisma[group.model];
        if (!prismaModel || typeof prismaModel.findMany !== 'function') {
            throw AppError.badRequest(`Invalid bulk upload mapping model: ${group.model}`);
        }

        const clientScopedModels = ['MST_GBL_GeneralCode', 'MST_INV_HsnCode'];
        const isClientScoped = clientScopedModels.includes(group.model);
        const isSuperAdmin = context.clientId === 1000;

        const select = { [group.lookup]: true, id: true };
        group.targetFields.forEach((targetField) => {
            select[targetField] = true;
        });

        if (group.model === 'MST_FLT_Item_Work_Sub_Group') {
            select.itemWorkSubGroupName = true;
            select.itemWorkSubGroup = { select: { codeValue: true } };
            select.itemWorkGroupMaster = { select: { itemWorkGroupName: true } };
        } else if (group.model === 'MST_FLT_Item_Work_Group') {
            select.itemWorkGroupName = true;
            select.itemWorkGroup = { select: { codeValue: true } };
        } else if (group.model === 'MST_INV_Item') {
            select.itemName = true;
            select.itemCode = true;
            select.nameCode = true;
            select.serialNumber = true;
            select.itemGroupId = true;
            select.itemSubGroupId = true;
            select.uom = true;
        } else if (group.model === 'MST_FLT_Product_Model') {
            select.modelName = true;
            select.productName = true;
        } else if (group.model === 'MST_ADM_Branch') {
            select.branchName = true;
            select.branchCode = true;
            select.nameCode = true;
        } else if (group.model === 'MST_ADM_GEO_City') {
            select.name = true;
            select.cityCode = true;
        } else if (group.model === 'MST_ADM_GEO_State') {
            select.name = true;
            select.code = true;
            select.nameCode = true;
        } else if (group.model === 'MST_CC_Customer') {
            select.name = true;
            select.code = true;
            select.nameCode = true;
        }

        const valueBatches = chunkRows(uniqueValues, 100);
        const results = [];

        const safeIlikeValue = (val) => {
            if (val === undefined || val === null) return '';
            return String(val).replace(/\\+$/, '').trim();
        };

        for (const batchValues of valueBatches) {
            const safeBatchValues = [...new Set(batchValues.map(safeIlikeValue).filter(Boolean))];
            const lookupConditions = [
                { [group.lookup]: { in: batchValues } }
            ];
            if (group.lookup !== 'id') {
                lookupConditions.push(
                    ...safeBatchValues.map((v) => ({
                        [group.lookup]: { equals: v, mode: 'insensitive' }
                    })),
                    { id: { in: batchValues } }
                );
            }

            if (group.model === 'MST_FLT_Item_Work_Sub_Group') {
                lookupConditions.push(
                    { itemWorkSubGroupName: { in: batchValues } },
                    { itemWorkSubGroup: { codeValue: { in: batchValues } } },
                    { itemWorkGroupMaster: { itemWorkGroupName: { in: batchValues } } }
                );
            } else if (group.model === 'MST_FLT_Item_Work_Group') {
                lookupConditions.push(
                    { itemWorkGroupName: { in: batchValues } },
                    { itemWorkGroup: { codeValue: { in: batchValues } } },
                    ...safeBatchValues.map((v) => ({ itemWorkGroup: { codeValue: { equals: v, mode: 'insensitive' } } }))
                );
            } else if (group.model === 'MST_INV_Item') {
                const itemCodesFromParens = safeBatchValues
                    .map((v) => {
                        const m = String(v).match(/\(([^)]+)\)\s*$/);
                        return m ? m[1].trim() : null;
                    })
                    .filter(Boolean);

                lookupConditions.push(
                    { itemName: { in: batchValues } },
                    { itemCode: { in: [...batchValues, ...itemCodesFromParens] } },
                    { nameCode: { in: batchValues } },
                    ...safeBatchValues.map((v) => ({ itemName: { equals: v, mode: 'insensitive' } })),
                    ...safeBatchValues.map((v) => ({ itemCode: { equals: v, mode: 'insensitive' } })),
                    ...safeBatchValues.map((v) => ({ nameCode: { equals: v, mode: 'insensitive' } })),
                    ...itemCodesFromParens.map((c) => ({ itemCode: { equals: c, mode: 'insensitive' } }))
                );
            } else if (group.model === 'MST_FLT_Product_Model') {
                lookupConditions.push(
                    { productName: { in: batchValues } },
                    ...safeBatchValues.map((v) => ({ productName: { equals: v, mode: 'insensitive' } }))
                );
            } else if (group.model === 'MST_ADM_Branch') {
                lookupConditions.push(
                    { branchCode: { in: batchValues } },
                    { nameCode: { in: batchValues } },
                    ...safeBatchValues.map((v) => ({ branchCode: { equals: v, mode: 'insensitive' } })),
                    ...safeBatchValues.map((v) => ({ nameCode: { equals: v, mode: 'insensitive' } }))
                );
            } else if (group.model === 'MST_ADM_GEO_City') {
                lookupConditions.push(
                    { cityCode: { in: batchValues } },
                    ...safeBatchValues.map((v) => ({ cityCode: { equals: v, mode: 'insensitive' } }))
                );
            } else if (group.model === 'MST_ADM_GEO_State') {
                lookupConditions.push(
                    { nameCode: { in: batchValues } },
                    { code: { in: batchValues } },
                    ...safeBatchValues.map((v) => ({ nameCode: { equals: v, mode: 'insensitive' } })),
                    ...safeBatchValues.map((v) => ({ code: { equals: v, mode: 'insensitive' } }))
                );
            } else if (group.model === 'MST_CC_Customer') {
                if (group.lookup === 'code') {
                    const codesFromParens = safeBatchValues
                        .map((v) => {
                            const m = String(v).match(/\(([^)]+)\)\s*$/);
                            return m ? m[1].trim() : null;
                        })
                        .filter(Boolean);
                    const upperCodes = safeBatchValues.map((v) => String(v).toUpperCase());
                    const upperParens = codesFromParens.map((v) => String(v).toUpperCase());
                    const allCustomerCodes = [...new Set([...batchValues, ...safeBatchValues, ...upperCodes, ...codesFromParens, ...upperParens])];

                    lookupConditions.push(
                        { code: { in: allCustomerCodes } }
                    );
                } else {
                    lookupConditions.push(
                        { nameCode: { in: batchValues } },
                        { code: { in: batchValues } },
                        { name: { in: batchValues } },
                        ...safeBatchValues.map((v) => ({ nameCode: { equals: v, mode: 'insensitive' } })),
                        ...safeBatchValues.map((v) => ({ code: { equals: v, mode: 'insensitive' } })),
                        ...safeBatchValues.map((v) => ({ name: { equals: v, mode: 'insensitive' } }))
                    );
                }
            }

            const andConditions = [{ OR: lookupConditions }];

            if (isClientScoped && context.clientId) {
                if (isSuperAdmin) {
                    andConditions.push({ clientId: context.clientId });
                } else {
                    andConditions.push({
                        OR: [{ clientId: context.clientId }, { clientId: 1000 }]
                    });
                    andConditions.push({
                        OR: [{ companyId: context.companyId }, { companyId: '' }, { companyId: null }]
                    });
                }
            } else if (context.clientId) {
                const clientNum = Number(context.clientId);
                andConditions.push(
                    isSuperAdmin
                        ? { clientId: clientNum }
                        : { clientId: { in: [clientNum, 1000] } }
                );
            }

            if (!isClientScoped && group.byCompany) {
                andConditions.push({ companyId: context.companyId });
            }

            const where = {
                AND: andConditions,
                ...(group.extraWhere || {})
            };

            let batchResults = [];
            try {
                batchResults = await prismaModel.findMany({ where, select });
            } catch (err) {
                if (err.message?.includes('Unknown argument `clientId`') || err.message?.includes('Unknown argument "clientId"')) {
                    const filteredAnd = andConditions.filter((c) => !c.clientId);
                    where.AND = filteredAnd;
                    batchResults = await prismaModel.findMany({ where, select });
                } else {
                    throw err;
                }
            }
            results.push(...batchResults);
        }

        for (const map of group.maps) {
            const extraKey = map.extraWhere ? JSON.stringify(map.extraWhere) : '';
            const modelKey = `${map.model}__${map.lookup}__${map.from}__${extraKey}`;
            cache[modelKey] = {};

            results.forEach((record) => {
                if (record) {
                    const keysToIndex = new Set();
                    const addKey = (val) => {
                        if (val !== undefined && val !== null) {
                            const str = String(val).toLowerCase().trim();
                            if (str) {
                                keysToIndex.add(str);
                                keysToIndex.add(str.replace(/\s+/g, ' '));
                                keysToIndex.add(str.replace(/\\+$/, '').trim());
                            }
                        }
                    };

                    addKey(record[map.lookup]);
                    addKey(record.id);
                    addKey(record.jobSheetNumber);
                    addKey(record.itemWorkSubGroupName);
                    addKey(record.itemWorkSubGroup?.codeValue);
                    addKey(record.itemWorkGroupMaster?.itemWorkGroupName);
                    addKey(record.itemWorkGroupName);
                    addKey(record.itemWorkGroup?.codeValue);
                    addKey(record.itemName);
                    addKey(record.itemCode);
                    addKey(record.nameCode);
                    addKey(record.productName);
                    addKey(record.branchCode);
                    addKey(record.cityCode);
                    addKey(record.code);
                    addKey(record.name);

                    keysToIndex.forEach((k) => {
                        cache[modelKey][k] = record;
                    });
                }
            });
        }
    }

    return cache;
}

function validateDBRulesFromCache(rowData, mappings, cache, columns = []) {
    const errors = [];
    const missingFields = [];
    if (!mappings?.length) return errors;

    // Column config se required flag ka map banao
    const requiredByKey = new Map(columns.map((col) => [col.key, !!col.required]));

    for (const map of mappings) {
        const lookupValue = map.value !== undefined ? map.value : rowData[map.from];
        const fieldLabel = map.label || map.from;

        // Required check: mapping mein override ho, warna column config se lo
        const isRequired = map.required !== undefined
            ? map.required
            : (requiredByKey.get(map.from) ?? false);

        if (lookupValue === undefined || lookupValue === null || lookupValue === '') {
            if (isRequired) {
                missingFields.push(fieldLabel); // required hai toh error
            }
            continue; // optional hai toh silently skip
        }

        const extraKey = map.extraWhere ? JSON.stringify(map.extraWhere) : '';
        const modelKey = `${map.model}__${map.lookup}__${map.from}__${extraKey}`;
        const rawCacheKey = String(lookupValue).toLowerCase().trim();
        const normCacheKey = rawCacheKey.replace(/\s+/g, ' ');
        const cleanCacheKey = rawCacheKey.replace(/\\+$/, '').trim();
        const related = cache[modelKey]?.[rawCacheKey]
            || cache[modelKey]?.[normCacheKey]
            || cache[modelKey]?.[cleanCacheKey]
            || cache[map.model]?.[rawCacheKey]
            || cache[map.model]?.[normCacheKey]
            || cache[map.model]?.[cleanCacheKey];

        if (!related) {
            if (!map.optionalLookup) {
                missingFields.push(fieldLabel); // value di hai but match nahi hui
            }
        } else {
            const targetField = map.target || 'id';
            rowData[map.field] = related[targetField];
        }
    }

    if (missingFields.length === 1) {
        errors.push(`${missingFields[0]} is missing, Please Fill the required field and also check if the value exists in the system`);
    } else if (missingFields.length > 1) {
        const last = missingFields[missingFields.length - 1];
        const rest = missingFields.slice(0, -1);
        errors.push(`${rest.join(', ')} and ${last} are missing in Master Data`);
    }

    return errors;
}

async function applyConfigEnrichment(rowData, cfg, context = {}) {
    if (typeof cfg?.enrichRow !== 'function') {
        return [];
    }

    const result = await cfg.enrichRow({ rowData, context, prisma });
    if (!result) {
        return [];
    }

    if (Array.isArray(result)) {
        return result;
    }

    if (Array.isArray(result.errors)) {
        return result.errors;
    }

    return [];
}

async function applyBusinessValidation(rows, cfg, context = {}) {
    if (!rows.length || typeof cfg.validateRows !== 'function') {
        return;
    }

    const componentResults = await cfg.validateRows(rows, context, prisma);
    const componentResultMap = new Map(
        (Array.isArray(componentResults) ? componentResults : [])
            .map((item) => [Number(item.rowIndex), item])
    );

    for (const row of rows) {
        const componentResult = componentResultMap.get(Number(row.rowIndex));

        if (componentResult?.errors?.length) {
            row.errorMessage = componentResult.errors.join('; ');
            row.proceedData = null;
            continue;
        }

        row.proceedData = componentResult?.proceedData || row.proceedData || null;
    }
}

async function ensureProceedDataForRows(rows, cfg, context, tempRecord, processKey, companyId) {
    const errorDetails = [];
    const rowResults = [];
    const validRows = [...rows];
    const rowsNeedingProceedData = validRows.filter((row) => !row.proceedData);

    if (rowsNeedingProceedData.length > 0) {
        await applyBusinessValidation(rowsNeedingProceedData, cfg, context);
    }

    for (let index = validRows.length - 1; index >= 0; index -= 1) {
        const row = validRows[index];

        if (row.errorMessage) {
            const errorMessage = row.errorMessage;
            row.proceedData = null;
            errorDetails.push({ row: row.rowIndex, error: errorMessage });
            rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: errorMessage });
            validRows.splice(index, 1);
            continue;
        }

        row.proceedData = buildProceedData(
            row.proceedData || row.data,
            tempRecord,
            cfg,
            { companyId, processType: processKey }
        );
    }

    return { validRows, errorDetails, rowResults };
}

function prepareRowForInsert(rowData, temp, cfg, context = {}) {
    const bulkUpload = temp.bulkUpload || {};
    const mappedData = generateAutoFields(context.processType, rowData, config);
    const excludeFieldsTables = ['GPSData_Location_Analysis', 'FLT_WorkItem_Against_Jobsheet'];
    const defaults = typeof cfg.defaults === 'function'
        ? cfg.defaults({ rowData, temp, context })
        : (cfg.defaults || {});

    Object.assign(mappedData, {
        ...defaults,
        ...rowData,
        ...(excludeFieldsTables.includes(cfg.table) ? {} : {
            createdBy: rowData.createdBy || bulkUpload.createdBy,
            createdById: rowData.createdById || bulkUpload.createdById,
            createdByRole: rowData.createdByRole || bulkUpload.createdByRole,
            clientId: rowData.clientId != null ? rowData.clientId : bulkUpload.clientId,
            ...(context.companyId ? { companyId: context.companyId } : (rowData.companyId ? { companyId: rowData.companyId } : {}))
        })
    });

    let allowedKeys = [
        ...(rowData.id ? ['id'] : []),
        ...(cfg.columns || []).map((column) => column.key),
        ...(cfg.mappings || []).map((mapping) => mapping.field),
        ...(cfg.autoFields || []).map((autoField) => autoField.key),
        ...(cfg.proceedFields || []),
        ...(excludeFieldsTables.includes(cfg.table) ? [] : ['createdBy', 'createdById', 'createdByRole', 'clientId', 'companyId'])
    ];

    if (cfg.mappings) {
        cfg.mappings.forEach((mapping) => {
            const shouldDropSourceField =
                mapping.keepCodeField === false ||
                (mapping.keepCodeField !== true && mappedData[mapping.field]);

            if (shouldDropSourceField) {
                allowedKeys = allowedKeys.filter((key) => key !== mapping.from);
            }
        });
    }

    const ignoredFields = new Set(cfg.ignoredFields || []);

    return Object.fromEntries(
        Object.entries(mappedData).filter(([key]) => allowedKeys.includes(key) && !ignoredFields.has(key))
    );
}

function sanitizeProceedData(insertData, cfg) {
    const sanitized = { ...insertData };

    (cfg.mappings || []).forEach((map) => {
        if (!map.keepCodeField) {
            delete sanitized[map.from];
        }
    });

    (cfg.columns || []).forEach((col) => {
        if (col.type === 'boolean' && sanitized[col.key] === null) {
            delete sanitized[col.key];
        }

        if (['number', 'float', 'int'].includes(col.type) && (sanitized[col.key] === null || sanitized[col.key] === '')) {
            delete sanitized[col.key];
        }

        if (['date', 'datetime', 'DateTime'].includes(col.type) && sanitized[col.key]) {
            if (typeof sanitized[col.key] === 'string') {
                const dateStr = sanitized[col.key].includes(' ')
                    ? sanitized[col.key].replace(' ', 'T')
                    : sanitized[col.key];
                const parsedDate = new Date(dateStr);
                if (!Number.isNaN(parsedDate.getTime())) {
                    sanitized[col.key] = parsedDate;
                }
            }
        }
    });

    return sanitized;
}

function buildProceedData(rowData, tempRecord, cfg, context = {}) {
    return sanitizeProceedData(
        prepareRowForInsert({ ...(rowData || {}) }, tempRecord, cfg, context),
        cfg
    );
}

function chunkRows(rows, batchSize) {
    if (!Number.isInteger(batchSize) || batchSize <= 0) {
        throw AppError.badRequest('batchSize must be a positive integer');
    }

    const batches = [];
    for (let i = 0; i < rows.length; i += batchSize) {
        batches.push(rows.slice(i, i + batchSize));
    }
    return batches;
}

function groupNestedBatchRows(batch, cfg) {
    const nestedCfg = cfg.nested || {};
    const grouped = new Map();

    for (const row of batch) {
        const rowData = row.proceedData || row.data;
        const groupKey = (nestedCfg.groupBy || [])
            .map((field) => rowData[field] ?? '')
            .join('__');

        if (!grouped.has(groupKey)) {
            grouped.set(groupKey, []);
        }

        grouped.get(groupKey).push(row);
    }

    return [...grouped.values()];
}

function buildNestedParentData(rows, tempRecord, companyId, cfg) {
    const firstRow = rows[0]?.proceedData || rows[0]?.data || {};
    const bulkUpload = tempRecord.bulkUpload || {};

    if (typeof cfg.nested?.buildParent === 'function') {
        return cfg.nested.buildParent(firstRow, tempRecord, companyId);
    }

    return {
        countryId: firstRow.countryId,
        stateId: firstRow.stateId,
        cityId: firstRow.cityId,
        clientId: bulkUpload.clientId,
        companyId,
        createdBy: bulkUpload.createdBy,
        createdById: bulkUpload.createdById,
        createdByRole: bulkUpload.createdByRole,
    };
}

function findRawRowEntry(rawData, requestedRowIndex) {
    const normalizedRowIndex = Number(requestedRowIndex);
    const matchedIndex = rawData.findIndex((row) => Number(row?.rowIndex) === normalizedRowIndex);

    if (matchedIndex >= 0) {
        return { row: rawData[matchedIndex], arrayIndex: matchedIndex };
    }

    if (
        Number.isInteger(normalizedRowIndex) &&
        normalizedRowIndex >= 0 &&
        normalizedRowIndex < rawData.length
    ) {
        return { row: rawData[normalizedRowIndex], arrayIndex: normalizedRowIndex };
    }

    return { row: null, arrayIndex: -1 };
}

function buildColumnTypeMap(columns = []) {
    return new Map(columns.map((column) => [column.key, column.type]));
}

function buildColumnKeyMap(columns = []) {
    return new Map(
        columns.map((column) => [String(column.key).toLowerCase(), column.key])
    );
}

function normalizePatchData(patchData = {}, columnTypeMap, columnKeyMap) {
    return Object.fromEntries(
        Object.entries(patchData).map(([key, value]) => {
            const normalizedKey = columnKeyMap.get(String(key).toLowerCase()) || key;

            return [
                normalizedKey,
                columnTypeMap.has(normalizedKey)
                    ? normalizeCellValue(value, columnTypeMap.get(normalizedKey))
                    : value
            ];
        })
    );
}

async function upsertNestedRows(batch, cfg, tempRecord, companyId) {
    const nestedCfg = cfg.nested;
    const groupedRows = groupNestedBatchRows(batch, cfg);

    let processed = 0;
    const rowErrors = [];

    for (const rows of groupedRows) {
        try {
            const firstRowData = rows[0]?.proceedData || rows[0]?.data || {};
            const parentData = buildNestedParentData(rows, tempRecord, companyId, cfg);
            const parentWhere = {
                clientId: tempRecord.bulkUpload?.clientId,
                companyId,
                ...(nestedCfg.hasDeleted === false ? {} : { deleted: false }),
            };

            for (const field of nestedCfg.parentWhere || []) {
                parentWhere[field] = firstRowData[field];
            }

            let parentRecord = await prisma[cfg.table].findFirst({
                where: parentWhere,
                select: { id: true },
            });

            if (!parentRecord) {
                parentRecord = await prisma[cfg.table].create({
                    data: parentData,
                    select: { id: true },
                });
            }

            const childRows = rows
                .map((row) => {
                    const rowData = row.proceedData || row.data;
                    return typeof nestedCfg.buildChild === 'function'
                        ? nestedCfg.buildChild(rowData, parentRecord)
                        : rowData;
                })
                .filter((item) => item && Object.keys(item).length > 0);

            const uniqueChildRows = [...new Map(
                childRows.map((item) => {
                    const key = typeof nestedCfg.childUniqueKey === 'function'
                        ? nestedCfg.childUniqueKey(item)
                        : (item.code || `${item.workGroupId}_${item.workItemId}`);
                    return [key, item];
                })
            ).values()];

            if (uniqueChildRows.length > 0) {
                const parentRefField = nestedCfg.parentRefField || 'postalCodeId';
                await prisma[nestedCfg.childTable].createMany({
                    data: uniqueChildRows.map((item) => ({
                        ...item,
                        [parentRefField]: parentRecord.id,
                    })),
                    skipDuplicates: true,
                });
            }

            processed += rows.length;
        } catch (err) {
            const userError = mapUserError(err);
            for (const row of rows) {
                rowErrors.push({ row: row.rowIndex, error: userError });
            }
        }
    }

    return { processed, rowErrors };
}

async function getTempRecordWithConfig(tempId, options = {}) {
    let tempRecord;
    if (options.preloadedTempRecord) {
        tempRecord = options.preloadedTempRecord;
    } else if (options.preloadedRawData) {
        tempRecord = await prisma.MST_GBL_Temp.findUnique({
            where: { id: tempId },
            select: {
                id: true,
                bulkUploadId: true,
                statusId: true,
                errorMessage: true,
                status: {
                    select: { id: true, codeValue: true, codeType: true, description: true }
                },
                bulkUpload: {
                    select: BULK_UPLOAD_CONTEXT_SELECT
                }
            }
        });
        if (!tempRecord) throw AppError.notFound('Temp record not found');
        tempRecord.rawData = options.preloadedRawData;
    } else {
        tempRecord = await prisma.MST_GBL_Temp.findUnique({
            where: { id: tempId },
            select: TEMP_WITH_BULK_UPLOAD_SELECT
        });
        if (!tempRecord) throw AppError.notFound('Temp record not found');
    }

    const resolvedConfig = await findConfigEntryByMenuIds(
        tempRecord.bulkUpload?.moduleId,
        tempRecord.bulkUpload?.subModuleId,
        tempRecord.bulkUpload?.componentId || null,
        tempRecord.bulkUpload?.subComponentId || null
    );
    const cfg = resolvedConfig?.cfg;
    const processKey = resolvedConfig?.key;
    if (!cfg?.table) throw AppError.badRequest('Table mapping missing');

    return { tempRecord, cfg, processKey };
}

async function getTempRecordWithAccess(tempId, user) {
    const tempRecord = await prisma.MST_GBL_Temp.findUnique({
        where: { id: tempId },
        select: TEMP_WITH_BULK_UPLOAD_SELECT
    });

    if (!tempRecord) {
        throw AppError.notFound('Temp record not found');
    }

    if (!isSuperAdmin(user) && tempRecord.bulkUpload?.clientId !== user?.clientId) {
        throw AppError.forbidden('Access denied.');
    }

    return tempRecord;
}

function sortTempRowsForReview(rawData = []) {
    return [...rawData].sort((left, right) => {
        const leftHasError = Boolean(left?.errorMessage);
        const rightHasError = Boolean(right?.errorMessage);

        if (leftHasError !== rightHasError) {
            return leftHasError ? -1 : 1;
        }

        return Number(left?.rowIndex || 0) - Number(right?.rowIndex || 0);
    });
}

async function getLookupCacheForRows(rowsToProcess, mappings, context) {
    return buildLookupCache(
        rowsToProcess.map((row) => ({ rowData: row.data })),
        mappings,
        context
    );
}

async function getRowProcessingErrors(row, cfg, lookupCache, context) {
    if (row.proceedData && !row.errorMessage) {
        return [];
    }

    const rowErrors = validateRow(row.data, cfg.columns);

    if (!rowErrors.length) {
        const dbErrors = validateDBRulesFromCache(row.data, cfg.mappings, lookupCache, cfg.columns);
        rowErrors.push(...dbErrors);
    }

    if (!rowErrors.length) {
        const enrichmentErrors = await applyConfigEnrichment(row.data, cfg, context);
        rowErrors.push(...enrichmentErrors);
    }

    return rowErrors;
}

async function splitRowsForWrite(rowsToProcess, cfg, lookupCache, context) {
    const errorDetails = [];
    const rowResults = [];
    const validRowsForWrite = [];

    for (const row of rowsToProcess) {
        if (row.proceedData && !row.errorMessage) {
            validRowsForWrite.push(row);
            continue;
        }

        const rowErrors = await getRowProcessingErrors(row, cfg, lookupCache, context);

        if (rowErrors.length) {
            const errorMessage = rowErrors.join('; ');
            row.errorMessage = errorMessage;
            row.proceedData = null;
            row.processed = false;
            errorDetails.push({ row: row.rowIndex, error: errorMessage });
            rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: errorMessage });
            continue;
        }

        row.errorMessage = null;
        validRowsForWrite.push(row);
    }

    return { validRowsForWrite, errorDetails, rowResults };
}

async function processNestedRowsForWrite(validRowsForWrite, cfg, tempRecord, companyId) {
    const nestedResult = await upsertNestedRows(validRowsForWrite, cfg, tempRecord, companyId);
    const rowResults = [];
    const errorDetails = [];
    const nestedErrorMap = new Map();

    nestedResult.rowErrors.forEach((item) => {
        nestedErrorMap.set(Number(item.row), item.error);
        errorDetails.push(item);
    });

    for (const row of validRowsForWrite) {
        const nestedError = nestedErrorMap.get(Number(row.rowIndex));
        if (nestedError) {
            row.errorMessage = nestedError;
            row.processed = false;
            rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: nestedError });
            continue;
        }

        row.errorMessage = null;
        row.processed = true;
        rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
    }

    return {
        processed: nestedResult.processed,
        errorDetails,
        rowResults
    };
}

async function writeStandardRowsToMainTable(validRowsForWrite, tempRecord, cfg, processKey, companyId) {
    const rowResults = [];
    const errorDetails = [];
    let processed = 0;

    // Prepare all insert data first
    const preparedRows = validRowsForWrite.map((row) => {
        const insertData = buildProceedData(
            row.proceedData || row.data,
            tempRecord,
            cfg,
            { companyId, processType: processKey }
        );

        row.proceedData = insertData;

        return { row, insertData };
    });

    const isGpsAnalysis = cfg.table === 'GPSData_Location_Analysis';

    if (isGpsAnalysis) {
        for (const { row, insertData } of preparedRows) {
            try {
                await prisma.GPSData_Location_Analysis.upsert({
                    where: {
                        locationId_latitude_longitude: {
                            locationId: insertData.locationId,
                            latitude: insertData.latitude,
                            longitude: insertData.longitude
                        }
                    },
                    update: insertData,
                    create: insertData
                });
                row.errorMessage = null;
                row.processed = true;
                processed += 1;
                rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
            } catch (err) {
                const userError = mapUserError(err);
                row.errorMessage = userError;
                row.processed = false;
                errorDetails.push({ row: row.rowIndex, error: userError });
                rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: userError });
            }
        }
        return { processed, errorDetails, rowResults };
    }

    if (cfg.upsertBy) {
        const upsertSelect = cfg.upsertSelect || { id: true };
        const rowsToUpdate = [];
        const rowsToCreate = [];

        // 1. Batch lookup existing items by ID
        const idsToFind = preparedRows
            .map((item) => item.insertData?.id)
            .filter((id) => id !== undefined && id !== null && id !== '');

        const existingMapById = new Map();
        if (idsToFind.length > 0) {
            try {
                const idBatches = chunkRows(idsToFind, 1000);
                for (const idBatch of idBatches) {
                    const whereById = { id: { in: idBatch } };
                    if (cfg.hasDeletedField !== false && cfg.table !== 'MST_FLT_Vehicle') {
                        whereById.deleted = false;
                    }
                    try {
                        const foundById = await prisma[cfg.table].findMany({
                            where: whereById,
                            select: upsertSelect
                        });
                        for (const item of foundById) {
                            existingMapById.set(item.id, item);
                        }
                    } catch (findErr) {
                        if (whereById.deleted !== undefined && (findErr.message?.includes('Unknown argument `deleted`') || findErr.message?.includes('Unknown argument "deleted"'))) {
                            delete whereById.deleted;
                            const retryFound = await prisma[cfg.table].findMany({
                                where: whereById,
                                select: upsertSelect
                            });
                            for (const item of retryFound) {
                                existingMapById.set(item.id, item);
                            }
                        } else {
                            throw findErr;
                        }
                    }
                }
            } catch (err) {
                logger.error(`Error in batch lookup by id: ${err.message}`);
            }
        }

        // 2. For items without an existing record by id, lookup via upsertBy in bulk
        const remainingItems = preparedRows.filter(
            (item) => !item.insertData?.id || !existingMapById.has(item.insertData.id)
        );

        const existingMapByCustomKey = new Map();
        if (remainingItems.length > 0 && typeof cfg.upsertBy === 'function') {
            const itemCodesToLookup = remainingItems
                .map((item) => item.insertData?.itemCode)
                .filter(Boolean);

            if (cfg.table === 'MST_INV_Item' && itemCodesToLookup.length > 0) {
                const clientId = tempRecord?.bulkUpload?.clientId;
                const companyId = tempRecord?.bulkUpload?.companyId;
                const clientWhere = clientId === 1000
                    ? { clientId }
                    : { clientId: { in: [clientId, 1000] } };

                const lowerCodes = itemCodesToLookup.map((c) => String(c).toLowerCase());
                const upperCodes = itemCodesToLookup.map((c) => String(c).toUpperCase());
                const combinedCodes = [...new Set([...itemCodesToLookup, ...lowerCodes, ...upperCodes])];

                try {
                    const foundItems = await prisma.MST_INV_Item.findMany({
                        where: {
                            deleted: false,
                            ...clientWhere,
                            ...(companyId ? { companyId } : {}),
                            itemCode: { in: combinedCodes }
                        },
                        select: upsertSelect
                    });

                    for (const item of foundItems) {
                        if (item.itemCode) {
                            existingMapByCustomKey.set(String(item.itemCode).trim().toLowerCase(), item);
                        }
                    }
                } catch (err) {
                    logger.error(`Error in batch lookup for MST_INV_Item: ${err.message}`);
                }
            } else {
                const whereClauses = remainingItems
                    .map((item) => cfg.upsertBy(item.insertData))
                    .filter(Boolean);

                const CHUNK_OR = 100;
                const upsertKey = cfg.upsertKey;
                for (let c = 0; c < whereClauses.length; c += CHUNK_OR) {
                    const orSlice = whereClauses.slice(c, c + CHUNK_OR);
                    try {
                        const matched = await prisma[cfg.table].findMany({
                            where: { OR: orSlice },
                            select: upsertSelect
                        });
                        for (const m of matched) {
                            if (m.id) existingMapById.set(m.id, m);
                            if (upsertKey && m[upsertKey]) existingMapByCustomKey.set(String(m[upsertKey]).trim().toLowerCase(), m);
                        }
                    } catch (_err) {
                        // ignore and allow individual fallback if needed
                    }
                }
            }
        }

        // 3. Separate rows into update and create
        const upsertKey = cfg.upsertKey;
        for (const item of preparedRows) {
            const { row, insertData } = item;
            try {
                let existing = null;
                if (insertData.id && existingMapById.has(insertData.id)) {
                    existing = existingMapById.get(insertData.id);
                } else if (upsertKey && insertData[upsertKey] && existingMapByCustomKey.has(String(insertData[upsertKey]).trim().toLowerCase())) {
                    existing = existingMapByCustomKey.get(String(insertData[upsertKey]).trim().toLowerCase());
                }

                if (existing) {
                    rowsToUpdate.push({ ...item, existing });
                } else {
                    const { id: _dropId, ...createPayload } = insertData;
                    rowsToCreate.push({ row, createPayload, insertData });
                }
            } catch (err) {
                const userError = mapUserError(err);
                row.errorMessage = userError;
                row.processed = false;
                errorDetails.push({ row: row.rowIndex, error: userError });
                rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: userError });
            }
        }

        // 4. Process Updates in concurrent chunks of 15
        const UPDATE_CONCURRENCY = 15;
        for (let u = 0; u < rowsToUpdate.length; u += UPDATE_CONCURRENCY) {
            const updateChunk = rowsToUpdate.slice(u, u + UPDATE_CONCURRENCY);
            await Promise.all(updateChunk.map(async ({ row, insertData, existing }) => {
                try {
                    const {
                        id: _dropId,
                        createdAt: _dropCreatedAt,
                        createdBy: _dropCreatedBy,
                        createdById: _dropCreatedById,
                        createdByRole: _dropCreatedByRole,
                        clientId: _dropClientId,
                        ...updatePayload
                    } = insertData;

                    const updaterName = tempRecord?.bulkUpload?.createdBy || 'System';

                    const updateData = typeof cfg.buildUpdateData === 'function'
                        ? await cfg.buildUpdateData({
                            updatePayload,
                            existing,
                            updaterName,
                            insertData,
                            tempRecord,
                            prisma
                        })
                        : {
                            ...updatePayload,
                            updatedAt: new Date(),
                            updatedBy: updaterName
                        };

                    await prisma[cfg.table].update({
                        where: { id: existing.id },
                        data: updateData,
                        select: { id: true }
                    });

                    row.errorMessage = null;
                    row.processed = true;
                    processed += 1;
                    rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
                } catch (err) {
                    const userError = mapUserError(err);
                    row.errorMessage = userError;
                    row.processed = false;
                    errorDetails.push({ row: row.rowIndex, error: userError });
                    rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: userError });
                }
            }));
        }

        // 2. Process New Rows via createMany (fast bulk write!)
        if (rowsToCreate.length > 0) {
            try {
                const batchPayloads = rowsToCreate.map(({ createPayload }) => createPayload);
                const result = await prisma[cfg.table].createMany({ data: batchPayloads });
                processed += result.count;

                rowsToCreate.forEach(({ row }) => {
                    row.errorMessage = null;
                    row.processed = true;
                    rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
                });
            } catch (err) {
                // If createMany fails, fall back row by row to isolate errors
                for (const { row, createPayload } of rowsToCreate) {
                    try {
                        await prisma[cfg.table].create({ data: createPayload });
                        row.errorMessage = null;
                        row.processed = true;
                        processed += 1;
                        rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
                    } catch (rowErr) {
                        const userError = mapUserError(rowErr);
                        row.errorMessage = userError;
                        row.processed = false;
                        errorDetails.push({ row: row.rowIndex, error: userError });
                        rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: userError });
                    }
                }
            }
        }

        return { processed, errorDetails, rowResults };
    } else {
        // Standard table: one createMany call per batch
        try {
            const batchData = preparedRows.map(({ insertData }) => insertData);
            const result = await prisma[cfg.table].createMany({ data: batchData });
            processed = result.count;

            preparedRows.forEach(({ row }) => {
                row.errorMessage = null;
                row.processed = true;
                rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
            });
        } catch (err) {
            if (err.message && (err.message.includes('Unknown argument') || err.message.includes('Unknown field'))) {
                const crypto = require('crypto');
                const CHUNK_SIZE = 500;
                for (let i = 0; i < preparedRows.length; i += CHUNK_SIZE) {
                    const chunk = preparedRows.slice(i, i + CHUNK_SIZE);
                    const allCols = [...new Set(chunk.flatMap(({ insertData }) => Object.keys(insertData)))];
                    if (!allCols.includes('id')) allCols.unshift('id');

                    const colList = allCols.map(c => `"${c}"`).join(', ');
                    const values = [];
                    const rowPlaceholders = [];

                    chunk.forEach(({ insertData }) => {
                        const rowId = insertData.id || crypto.randomUUID();
                        const rowVals = allCols.map(col => {
                            if (col === 'id') return rowId;
                            return insertData[col] !== undefined ? insertData[col] : null;
                        });
                        const offset = values.length;
                        const placeholders = rowVals.map((_, idx) => `$${offset + idx + 1}`).join(', ');
                        rowPlaceholders.push(`(${placeholders})`);
                        values.push(...rowVals);
                    });

                    try {
                        const sql = `INSERT INTO "${cfg.table}" (${colList}) VALUES ${rowPlaceholders.join(', ')};`;
                        await prisma.$executeRawUnsafe(sql, ...values);
                        processed += chunk.length;
                        chunk.forEach(({ row }) => {
                            row.errorMessage = null;
                            row.processed = true;
                            rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
                        });
                    } catch (rawErr) {
                        for (const { row } of chunk) {
                            const userError = mapUserError(rawErr);
                            row.errorMessage = userError;
                            row.processed = false;
                            errorDetails.push({ row: row.rowIndex, error: userError });
                            rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: userError });
                        }
                    }
                }
            } else {
                // createMany failed entirely — fall back row by row to isolate errors
                for (const { row, insertData } of preparedRows) {
                    try {
                        await prisma[cfg.table].create({ data: insertData });
                        row.errorMessage = null;
                        row.processed = true;
                        processed += 1;
                        rowResults.push({ rowIndex: row.rowIndex, status: 'success' });
                    } catch (rowErr) {
                        const userError = mapUserError(rowErr);
                        row.errorMessage = userError;
                        row.processed = false;
                        errorDetails.push({ row: row.rowIndex, error: userError });
                        rowResults.push({ rowIndex: row.rowIndex, status: 'error', error: userError });
                    }
                }
            }
        }
    }

    return { processed, errorDetails, rowResults };
}

async function persistBulkUploadProgress(tempRecord, rawData) {
    let finalErrorCount = 0;
    let totalRecords = 0;

    // Multi-sheet progress calculation: kept for future safety and external callers invoking persistBulkUploadProgress with multi-sheet rawData
    if (rawData && rawData.isMultiSheet) {
        const sheetKeys = Object.keys(rawData).filter((k) => k !== 'isMultiSheet');
        for (const k of sheetKeys) {
            const rows = Array.isArray(rawData[k]) ? rawData[k] : [];
            totalRecords += rows.length;
            finalErrorCount += rows.filter((r) => r?.errorMessage).length;
        }
    } else {
        const rows = Array.isArray(rawData) ? rawData : [];
        totalRecords = rows.length;
        finalErrorCount = rows.filter((row) => row?.errorMessage).length;
    }

    const finalSuccessCount = totalRecords - finalErrorCount;
    const { status, message } = getBulkUploadStatusSummary(finalSuccessCount, finalErrorCount);
    const statusId = await getStatusId(status);

    await prisma.MST_GBL_Temp.update({
        where: { id: tempRecord.id },
        data: {
            rawData,
            statusId,
            errorMessage: message
        },
        select: { id: true }
    });

    if (tempRecord.bulkUploadId) {
        await prisma.UPLOAD_BulkUpload.update({
            where: { id: tempRecord.bulkUploadId },
            data: {
                totalRecords,
                successCount: finalSuccessCount,
                errorCount: finalErrorCount,
                statusId,
                errorMessage: finalErrorCount ? message : null,
                validate: true,
                processed: true,
                updatedAt: new Date(),
                updatedBy: tempRecord.bulkUpload?.createdById
            },
            select: { id: true }
        });
    }

    return { status, message, finalErrorCount, finalSuccessCount };
}

async function processRowsAgainstMainTable({
    rowsToProcess,
    tempRecord,
    cfg,
    processKey,
    companyId,
    lookupCache: prebuiltCache = null
}) {
    if (!rowsToProcess.length) {
        return { processed: 0, errorDetails: [], rowResults: [] };
    }

    const processingContext = {
        clientId: tempRecord.bulkUpload?.clientId,
        companyId,
        createdById: tempRecord.bulkUpload?.createdById
    };
    const rowsNeedingLookup = rowsToProcess.filter((row) => !row.proceedData);
    const lookupCache = prebuiltCache || (
        rowsNeedingLookup.length
            ? await getLookupCacheForRows(rowsNeedingLookup, cfg.mappings, processingContext)
            : {}
    );
    const {
        validRowsForWrite,
        errorDetails: validationErrorDetails,
        rowResults: validationRowResults
    } = await splitRowsForWrite(rowsToProcess, cfg, lookupCache, processingContext);

    const proceedResult = await ensureProceedDataForRows(
        validRowsForWrite,
        cfg,
        processingContext,
        tempRecord,
        processKey,
        companyId
    );

    if (cfg.nested?.enabled) {
        const nestedWriteResult = await processNestedRowsForWrite(proceedResult.validRows, cfg, tempRecord, companyId);
        return {
            processed: nestedWriteResult.processed,
            errorDetails: [...validationErrorDetails, ...proceedResult.errorDetails, ...nestedWriteResult.errorDetails],
            rowResults: [...validationRowResults, ...proceedResult.rowResults, ...nestedWriteResult.rowResults]
        };
    }

    const writeResult = await writeStandardRowsToMainTable(proceedResult.validRows, tempRecord, cfg, processKey, companyId);

    return {
        processed: writeResult.processed,
        errorDetails: [...validationErrorDetails, ...proceedResult.errorDetails, ...writeResult.errorDetails],
        rowResults: [...validationRowResults, ...proceedResult.rowResults, ...writeResult.rowResults]
    };
}

bulkUploadService.getTempUploadReview = async (tempId, user) => {
    const tempRecord = await getTempRecordWithAccess(tempId, user);

    if (tempRecord.rawData && tempRecord.rawData.isMultiSheet) {
        const rawData = tempRecord.rawData;
        let cfg = null;
        try {
            const resolved = await findConfigEntryByMenuIds(
                tempRecord.bulkUpload?.moduleId,
                tempRecord.bulkUpload?.subModuleId,
                tempRecord.bulkUpload?.componentId,
                tempRecord.bulkUpload?.subComponentId
            );
            cfg = resolved?.cfg;
        } catch {
            cfg = null;
        }

        const sheetsData = {};
        let firstSheetRows = [];

        const sheetKeys = cfg?.sheets
            ? Object.keys(cfg.sheets)
            : Object.keys(rawData).filter((k) => k !== 'isMultiSheet');

        const primarySheetKey = sheetKeys[0];
        const primarySheetDef = cfg?.sheets?.[primarySheetKey];
        const primaryDataKey = primarySheetDef?.dataKey || primarySheetKey;

        for (const sKey of sheetKeys) {
            const sDef = cfg?.sheets?.[sKey];
            const dataKey = sDef?.dataKey || sKey;
            const rows = Array.isArray(rawData[dataKey]) ? rawData[dataKey] : (Array.isArray(rawData[sKey]) ? rawData[sKey] : []);
            sheetsData[dataKey] = sortTempRowsForReview(rows);
            if (!firstSheetRows.length) firstSheetRows = sheetsData[dataKey];
        }

        const primaryRows = (cfg?.sheets ? sheetsData[primaryDataKey] : null) || firstSheetRows || [];
        const totalRows = primaryRows.length;
        const errorCount = primaryRows.filter((r) => r?.errorMessage).length;
        const successCount = totalRows - errorCount;
        return {
            message: 'Bulk upload temp data fetched successfully',
            data: {
                tempId: tempRecord.id,
                fileName: tempRecord.bulkUpload?.fileName || null,
                filePath: tempRecord.bulkUpload?.filePath || null,
                moduleId: tempRecord.bulkUpload?.moduleId || null,
                subModuleId: tempRecord.bulkUpload?.subModuleId || null,
                componentId: tempRecord.bulkUpload?.componentId || null,
                subComponentId: tempRecord.bulkUpload?.subComponentId || null,
                bulkUploadId: tempRecord.bulkUploadId || null,
                bulkUploadStatus: tempRecord.bulkUpload?.status || null,
                tempStatus: tempRecord.status || null,
                isMultiSheet: true,
                totalRows,
                errorCount,
                successCount,
                sheets: sheetsData,
                rawData: firstSheetRows
            }
        };
    }

    const rawData = Array.isArray(tempRecord.rawData) ? tempRecord.rawData : [];
    const sortedRows = sortTempRowsForReview(rawData);
    const errorCount = rawData.filter((row) => row?.errorMessage).length;
    const successCount = rawData.length - errorCount;

    return {
        message: 'Bulk upload temp data fetched successfully',
        data: {
            tempId: tempRecord.id,
            fileName: tempRecord.bulkUpload?.fileName || null,
            filePath: tempRecord.bulkUpload?.filePath || null,
            moduleId: tempRecord.bulkUpload?.moduleId || null,
            subModuleId: tempRecord.bulkUpload?.subModuleId || null,
            componentId: tempRecord.bulkUpload?.componentId || null,
            subComponentId: tempRecord.bulkUpload?.subComponentId || null,
            bulkUploadId: tempRecord.bulkUploadId || null,
            bulkUploadStatus: tempRecord.bulkUpload?.status || null,
            tempStatus: tempRecord.status || null,
            totalRows: rawData.length,
            errorCount,
            successCount,
            rawData: sortedRows
        }
    };
};

bulkUploadService.deleteTempRows = async (tempId, rowIndexes, user) => {
    if (!Array.isArray(rowIndexes) || rowIndexes.length === 0) {
        throw AppError.badRequest('rowIndexes must be a non-empty array');
    }

    const normalizedRowIndexes = Array.from(new Set(
        rowIndexes
            .map((value) => Number(value))
            .filter((value) => Number.isInteger(value))
    ));

    if (!normalizedRowIndexes.length) {
        throw AppError.badRequest('rowIndexes must contain valid integers');
    }

    const tempRecord = await getTempRecordWithAccess(tempId, user);

    if (tempRecord.rawData && tempRecord.rawData.isMultiSheet) {
        let cfg = null;
        try {
            const resolved = await findConfigEntryByMenuIds(
                tempRecord.bulkUpload?.moduleId,
                tempRecord.bulkUpload?.subModuleId,
                tempRecord.bulkUpload?.componentId,
                tempRecord.bulkUpload?.subComponentId
            );
            cfg = resolved?.cfg;
        } catch {
            cfg = null;
        }

        const rawData = { ...tempRecord.rawData };
        const rowIndexSet = new Set(normalizedRowIndexes);
        let deletedCount = 0;
        const deletedRowIndexes = [];
        const sheetsData = {};
        let totalRows = 0;
        let finalErrorCount = 0;
        let firstSheetRows = [];

        const sheetKeys = cfg?.sheets
            ? Object.keys(cfg.sheets)
            : Object.keys(rawData).filter((k) => k !== 'isMultiSheet');

        for (const sKey of sheetKeys) {
            const sDef = cfg?.sheets?.[sKey];
            const dataKey = sDef?.dataKey || sKey;
            const rows = Array.isArray(rawData[dataKey]) ? rawData[dataKey] : [];
            const remainingRows = [];
            for (const r of rows) {
                if (rowIndexSet.has(Number(r?.rowIndex))) {
                    deletedCount++;
                    deletedRowIndexes.push(r.rowIndex);
                } else {
                    remainingRows.push(r);
                }
            }
            rawData[dataKey] = remainingRows;
            sheetsData[dataKey] = sortTempRowsForReview(remainingRows);
            totalRows += remainingRows.length;
            finalErrorCount += remainingRows.filter((r) => r?.errorMessage).length;
            if (!firstSheetRows.length) firstSheetRows = sheetsData[dataKey];
        }

        if (deletedCount === 0) {
            throw new AppError('No matching rows found for deletion', 404, {
                responseBody: {
                    status: 'error',
                    message: 'No matching rows found for deletion',
                    receivedRowIndexes: normalizedRowIndexes
                }
            });
        }

        const primarySheetKey = sheetKeys[0];
        const primarySheetDef = cfg?.sheets?.[primarySheetKey];
        const primaryDataKey = primarySheetDef?.dataKey || primarySheetKey;
        const primaryRows = (cfg?.sheets ? sheetsData[primaryDataKey] : null) || firstSheetRows || [];
        const finalTotalRecords = primaryRows.length;
        const finalPrimaryErrorCount = primaryRows.filter((r) => r?.errorMessage).length;
        const finalPrimarySuccessCount = finalTotalRecords - finalPrimaryErrorCount;

        const { status, message } = getBulkUploadStatusSummary(finalPrimarySuccessCount, finalPrimaryErrorCount);
        const statusId = await getStatusId(status);

        await prisma.MST_GBL_Temp.update({
            where: { id: tempRecord.id },
            data: { rawData, statusId, errorMessage: message },
            select: { id: true }
        });

        if (tempRecord.bulkUploadId) {
            await prisma.UPLOAD_BulkUpload.update({
                where: { id: tempRecord.bulkUploadId },
                data: {
                    totalRecords: finalTotalRecords,
                    successCount: finalPrimarySuccessCount,
                    errorCount: finalPrimaryErrorCount,
                    statusId,
                    errorMessage: finalPrimaryErrorCount ? message : null,
                    updatedAt: new Date(),
                    updatedBy: user?.id
                },
                select: { id: true }
            });
        }

        return {
            message: 'Bulk upload rows deleted successfully',
            data: {
                tempId: tempRecord.id,
                deletedRowIndexes,
                deletedCount,
                totalRows,
                errorCount: finalErrorCount,
                successCount: finalSuccessCount,
                status: status.toLowerCase(),
                statusMessage: message,
                sheets: sheetsData,
                rawData: firstSheetRows
            }
        };
    }

    const rawData = Array.isArray(tempRecord.rawData) ? tempRecord.rawData : [];
    const rowIndexSet = new Set(normalizedRowIndexes);
    const rowsToDelete = rawData.filter((row) => rowIndexSet.has(Number(row?.rowIndex)));

    if (!rowsToDelete.length) {
        throw new AppError('No matching rows found for deletion', 404, {
            responseBody: {
                status: 'error',
                message: 'No matching rows found for deletion',
                receivedRowIndexes: normalizedRowIndexes,
                availableRowIndexesSample: rawData
                    .slice(0, 10)
                    .map((row) => Number(row?.rowIndex))
            }
        });
    }

    const updatedRawData = rawData.filter((row) => !rowIndexSet.has(Number(row?.rowIndex)));
    const { status, message, finalErrorCount, finalSuccessCount } = await persistBulkUploadProgress(tempRecord, updatedRawData);

    return {
        message: 'Bulk upload rows deleted successfully',
        data: {
            tempId: tempRecord.id,
            deletedRowIndexes: rowsToDelete.map((row) => row.rowIndex),
            deletedCount: rowsToDelete.length,
            totalRows: updatedRawData.length,
            errorCount: finalErrorCount,
            successCount: finalSuccessCount,
            status: status.toLowerCase(),
            statusMessage: message,
            rawData: sortTempRowsForReview(updatedRawData)
        }
    };
};

bulkUploadService.processInBackground = ({ tempId, bulkUploadId, companyId, branchId, batchSize = 1000, replace = false }) => {
    setImmediate(async () => {
        try {
            logger.info(`Starting background bulk upload processing for bulkUploadId=${bulkUploadId}, tempId=${tempId}`);
            const validateResult = await bulkUploadService.validateRows(tempId, companyId, { branchId });
            if (validateResult && validateResult.validate === false) {
                logger.warn(`Validation failed during background processing for bulkUploadId=${bulkUploadId}, tempId=${tempId}: ${validateResult.message}`);
                return;
            }
            const preloadedRawData = validateResult?.isMultiSheet
                ? (validateResult.rawData || { isMultiSheet: true, ...(validateResult.sheets || {}) })
                : (validateResult?.rawData || validateResult?.rows);

            const proceedResult = await bulkUploadService.triggerBulkUploadProcessing(tempId, companyId, {
                batchSize,
                replace,
                branchId,
                preloadedRawData
            });
            logger.info(`Background bulk upload processing completed for bulkUploadId=${bulkUploadId}, tempId=${tempId}. Status: ${proceedResult?.status}`);
        } catch (err) {
            logger.error(`Background bulk upload error for bulkUploadId=${bulkUploadId}, tempId=${tempId}: ${err.message}`, { stack: err.stack });
            try {
                await updateBulkUploadStatusByTempId(tempId, 'Error', err.message || 'Background processing failed');
            } catch (statusError) {
                logger.error(`Failed to update status to Error for bulkUploadId=${bulkUploadId}: ${statusError.message}`);
            }
        }
    });
};

bulkUploadService.triggerBulkUploadProcessing = async (tempId, companyId, options = {}) => {
    const batchSize = Number.isInteger(options.batchSize)
        ? options.batchSize
        : (parseInt(options.batchSize, 10) || 500);
    const replace = options.replace === true;

    try {
        await updateBulkUploadStatusByTempId(tempId, 'In Progress', null);
        return await bulkUploadService.processValidRowsInBatchesWithMapping(tempId, batchSize, companyId, replace, options);
    } catch (error) {
        const errorMessage = error?.message || 'Bulk upload processing failed';

        try {
            await updateBulkUploadStatusByTempId(tempId, 'Error', errorMessage);
        } catch (statusUpdateError) {
            logger.error(`Failed to update bulk upload status after processing error tempId=${tempId}: ${statusUpdateError.message}`);
        }

        throw error;
    }
};

bulkUploadService.processValidRowsInBatchesWithMapping = async (tempId, batchSize = 500, companyId, replace = false, options = {}) => {
    const { tempRecord, cfg, processKey } = await getTempRecordWithConfig(tempId, options);

    if (cfg?.isMultiSheet || (tempRecord.rawData && tempRecord.rawData.isMultiSheet)) {
        if (typeof cfg.processMultiSheet === 'function') {
            if (Array.isArray(tempRecord.rawData) && !tempRecord.rawData.isMultiSheet) {
                const dbTemp = await prisma.MST_GBL_Temp.findUnique({
                    where: { id: tempId },
                    select: { rawData: true }
                });
                if (dbTemp?.rawData && !Array.isArray(dbTemp.rawData)) {
                    tempRecord.rawData = dbTemp.rawData;
                }
            }
            return await cfg.processMultiSheet(tempRecord, companyId, {
                prisma,
                getStatusId,
                updateBulkUploadStatusByTempId,
                sortTempRowsForReview
            });
        }
        throw AppError.badRequest(`Multi-sheet processing not implemented for config: ${cfg.componentName || processKey}`);
    }

    const rawData = tempRecord.rawData || [];
    const validationCompleted = rawData.some((row) =>
        Object.prototype.hasOwnProperty.call(row, 'errorMessage') ||
        Object.prototype.hasOwnProperty.call(row, 'proceedData')
    );

    // Guard: rows must pass through validation before processing. Partial
    // validation is allowed so valid rows can proceed while error rows wait
    // for manual correction.
    if (!tempRecord.bulkUpload?.validate && !validationCompleted) {
        throw AppError.badRequest('Rows must be validated before processing. Please call /validate/:tempId first.');
    }

    if (replace) {
        if (!cfg.allowReplace) {
            throw AppError.badRequest(`Replace mode is not enabled for bulk upload config: ${processKey}`);
        }

        const replaceWhere = typeof cfg.replaceWhere === 'function'
            ? cfg.replaceWhere({ clientId: tempRecord.bulkUpload?.clientId, companyId })
            : cfg.replaceWhere;

        if (!replaceWhere) {
            throw AppError.badRequest(`Safe replace scope is missing for bulk upload config: ${processKey}`);
        }

        await prisma[cfg.table].deleteMany({ where: replaceWhere });
    }

    const validRows = rawData.filter((row) => !row.errorMessage && !row.processed);
    const normalizedBatchSize = Number.isInteger(batchSize) ? batchSize : parseInt(batchSize, 10);

    const batchList = chunkRows(validRows, normalizedBatchSize);

    // Build lookup cache once for all valid rows — avoid per-batch DB calls
    const processingContext = {
        clientId: tempRecord.bulkUpload?.clientId,
        companyId,
        createdById: tempRecord.bulkUpload?.createdById
    };
    const rowsNeedingLookup = validRows.filter((row) => !row.proceedData);
    const sharedLookupCache = rowsNeedingLookup.length
        ? await getLookupCacheForRows(rowsNeedingLookup, cfg.mappings, processingContext)
        : {};

    let processed = 0;
    const errorDetails = [];

    for (const batch of batchList) {
        const batchResult = await processRowsAgainstMainTable({
            rawData,
            rowsToProcess: batch,
            tempRecord,
            cfg,
            processKey,
            companyId,
            lookupCache: sharedLookupCache
        });
        processed += batchResult.processed;
        errorDetails.push(...batchResult.errorDetails);
    }

    const { status, message, finalErrorCount, finalSuccessCount } = await persistBulkUploadProgress(tempRecord, rawData);

    return {
        status: status.toLowerCase(),
        message,
        totalRows: rawData.length,
        successCount: finalSuccessCount,
        errorCount: finalErrorCount,
        totalProcessed: processed,
        tempId: tempRecord.id,
        rows: rawData,
        errors: errorDetails.length ? errorDetails : undefined
    };
};

bulkUploadService.generateErrorExcel = async (tempId) => {
    const tempRecord = await prisma.MST_GBL_Temp.findUnique({
        where: { id: tempId },
        select: TEMP_WITH_BULK_UPLOAD_SELECT
    });
    if (!tempRecord) throw AppError.notFound('Temp record not found');

    const resolvedConfig = await findConfigEntryByMenuIds(
        tempRecord.bulkUpload?.moduleId,
        tempRecord.bulkUpload?.subModuleId,
        tempRecord.bulkUpload?.componentId,
        tempRecord.bulkUpload?.subComponentId || null
    );
    const cfg = resolvedConfig?.cfg;
    const processKey = resolvedConfig?.key || 'BulkUpload';
    if (!cfg) throw AppError.badRequest('Invalid bulk upload config');

    const workbook = new ExcelJS.Workbook();
    const outDir = path.join(path.resolve(__dirname, '../../../../'), 'files', 'errorFiles');
    ensureDir(outDir);

    if (tempRecord.rawData && tempRecord.rawData.isMultiSheet && cfg.sheets) {
        const sheetKeys = Object.keys(cfg.sheets);

        for (const sheetKey of sheetKeys) {
            const sheetDef = cfg.sheets[sheetKey];
            if (!sheetDef) continue;
            const sheet = workbook.addWorksheet(sheetDef.sheetName);
            const columns = prepareExcelColumns(sheetDef.columns || []);
            columns.push({ header: 'Error', key: 'Error', width: 40 });
            sheet.columns = columns;

            const dataKey = sheetDef.dataKey || sheetKey;
            const rows = tempRecord.rawData[dataKey] || [];
            rows.forEach((row) => {
                const rowValues = (sheetDef.columns || []).map((col) => row.data[col.key] || '');
                rowValues.push(row.errorMessage || 'Valid');
                sheet.addRow(rowValues);
            });

            sheet.eachRow((row, idx) => {
                if (idx > 1 && row.getCell(columns.length).value !== 'Valid') {
                    row.eachCell((cell) => {
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
                    });
                }
            });
        }

        const fileName = `BulkUploadResult_${processKey}_${new Date().toISOString().replace(/[:.]/g, '-')}.xlsx`;
        const filePath = path.join(outDir, fileName);
        await workbook.xlsx.writeFile(filePath);

        return { status: 'success', message: 'File generated successfully', downloadUrl: buildPublicUrl(filePath) };
    }

    if (!cfg?.columns) throw AppError.badRequest('Invalid bulk upload config');

    const sheet = workbook.addWorksheet(processKey);
    const columns = prepareExcelColumns(cfg.columns);
    columns.push({ header: 'Error', key: 'Error', width: 40 });
    sheet.columns = columns;

    (Array.isArray(tempRecord.rawData) ? tempRecord.rawData : []).forEach((row) => {
        const rowValues = cfg.columns.map((col) => row.data[col.key] || '');
        rowValues.push(row.errorMessage || 'Valid');
        sheet.addRow(rowValues);
    });

    sheet.eachRow((row, idx) => {
        if (idx > 1 && row.getCell(columns.length).value !== 'Valid') {
            row.eachCell((cell) => {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
            });
        }
    });

    const fileName = `BulkUploadResult_${processKey}_${new Date().toISOString().replace(/[:.]/g, '-')}.xlsx`;
    const filePath = path.join(outDir, fileName);
    await workbook.xlsx.writeFile(filePath);

    return { status: 'success', message: 'File generated successfully', downloadUrl: buildPublicUrl(filePath) };
};

bulkUploadService.updateAndProcessRows = async (tempId, rowsInput, companyId) => {
    let rows = rowsInput;
    if (rows && !Array.isArray(rows)) {
        if (Array.isArray(rows.rows)) {
            rows = rows.rows;
        } else if (rows.row && typeof rows.row === 'object') {
            rows = [rows.row];
        } else if (rows.rowIndex !== undefined) {
            rows = [rows];
        } else {
            rows = [];
        }
    }

    if (!Array.isArray(rows) || rows.length === 0) {
        throw AppError.badRequest('rows must be a non-empty array or row object');
    }

    const { tempRecord, cfg, processKey } = await getTempRecordWithConfig(tempId);

    if (tempRecord.rawData && tempRecord.rawData.isMultiSheet) {
        const rawData = { ...tempRecord.rawData };
        const sheetKeys = cfg?.sheets ? Object.keys(cfg.sheets) : Object.keys(rawData).filter((k) => k !== 'isMultiSheet');
        const selectedRows = [];
        const seenRowKeys = new Set();
        const rowResults = [];
        let updatedCount = 0;

        for (const item of rows) {
            const requestedRowIndex = Number(item?.rowIndex);
            if (!Number.isInteger(requestedRowIndex)) {
                throw AppError.badRequest('Each row must include a valid rowIndex');
            }

            let targetRow = null;
            let targetSheetDef = null;
            let targetSheetKey = null;

            for (const sKey of sheetKeys) {
                const sDef = cfg?.sheets?.[sKey];
                const dataKey = sDef?.dataKey || sKey;
                if (item.sheet && item.sheet !== sKey && item.sheet !== dataKey && item.sheet !== sDef?.sheetName) {
                    continue;
                }
                const sheetRows = Array.isArray(rawData[dataKey]) ? rawData[dataKey] : [];
                const found = sheetRows.find((r) => Number(r?.rowIndex) === requestedRowIndex);
                if (found) {
                    targetRow = found;
                    targetSheetDef = sDef;
                    targetSheetKey = dataKey;
                    break;
                }
            }

            if (!targetRow) {
                throw AppError.badRequest(`Invalid rowIndex: ${requestedRowIndex}`);
            }

            const rowKey = `${targetSheetKey}_${requestedRowIndex}`;
            if (seenRowKeys.has(rowKey)) continue;
            seenRowKeys.add(rowKey);

            if (!targetRow.errorMessage) {
                rowResults.push({
                    rowIndex: targetRow.rowIndex,
                    status: 'skipped',
                    message: 'Row already processed successfully'
                });
                continue;
            }

            const patchData = item?.data && typeof item.data === 'object' ? item.data : {};
            const colTypeMap = buildColumnTypeMap(targetSheetDef?.columns || []);
            const colKeyMap = buildColumnKeyMap(targetSheetDef?.columns || []);
            const normalizedPatchData = normalizePatchData(patchData, colTypeMap, colKeyMap);

            targetRow.data = { ...targetRow.data, ...normalizedPatchData };
            targetRow.errorMessage = null;
            targetRow.proceedData = null;
            updatedCount++;
            rowResults.push({ rowIndex: targetRow.rowIndex, status: 'success' });
        }

        await prisma.MST_GBL_Temp.update({
            where: { id: tempRecord.id },
            data: { rawData },
            select: { id: true }
        });

        tempRecord.rawData = rawData;
        const validationResult = await bulkUploadService.validateRows(tempId, companyId);

        return {
            status: validationResult.status,
            message: `${updatedCount} row(s) updated and re-validated. Call processing endpoint to save changes.`,
            requiresManualProcessing: true,
            processedCount: 0,
            updatedCount,
            results: rowResults,
            validationResult
        };
    }

    const rawData = Array.isArray(tempRecord.rawData) ? tempRecord.rawData : [];
    const columnTypeMap = buildColumnTypeMap(cfg.columns);
    const columnKeyMap = buildColumnKeyMap(cfg.columns);
    const selectedRows = [];
    const seenRowIndexes = new Set();
    const rowResults = [];

    for (const item of rows) {
        const requestedRowIndex = Number(item?.rowIndex);
        if (!Number.isInteger(requestedRowIndex)) {
            throw AppError.badRequest('Each row must include a valid rowIndex');
        }

        if (seenRowIndexes.has(requestedRowIndex)) {
            continue;
        }
        seenRowIndexes.add(requestedRowIndex);

        const { row } = findRawRowEntry(rawData, requestedRowIndex);
        if (!row) {
            throw AppError.badRequest(`Invalid rowIndex: ${requestedRowIndex}`);
        }

        // This API is only for correcting failed temp rows. Already-success rows are ignored.
        if (!row.errorMessage) {
            rowResults.push({
                rowIndex: row.rowIndex,
                status: 'skipped',
                message: 'Row already processed successfully'
            });
            continue;
        }

        const patchData = item?.data && typeof item.data === 'object' ? item.data : {};
        const normalizedPatchData = normalizePatchData(patchData, columnTypeMap, columnKeyMap);

        row.data = { ...row.data, ...normalizedPatchData };
        row.errorMessage = null;
        row.proceedData = null;
        selectedRows.push(row);
    }

    const rowsToProcess = tempRecord.bulkUpload?.processed
        ? selectedRows
        : rawData.filter((row) => !row.errorMessage && !row.processed);

    const processResult = await processRowsAgainstMainTable({
        rawData,
        rowsToProcess,
        tempRecord,
        cfg,
        processKey,
        companyId
    });

    const { status, message } = await persistBulkUploadProgress(tempRecord, rawData);
    const singleRowEdit = rows.length === 1;

    if (singleRowEdit) {
        const targetRowIndex = Number(rows[0]?.rowIndex);
        const rowResult = [...rowResults, ...processResult.rowResults].find(
            r => Number(r.rowIndex) === targetRowIndex
        );

        const errorText = rowResult?.error
            ? rowResult.error.charAt(0).toUpperCase() + rowResult.error.slice(1)
            : 'Unknown error';

        const singleMessage =
            rowResult?.status === 'success' ? 'Row updated and processed successfully!' :
            rowResult?.status === 'skipped' ? 'Row was already processed successfully.' :
            `Row could not be processed: ${errorText}`;

        return {
            status: status.toLowerCase(),
            message: singleMessage,
            processedCount: processResult.processed,
            results: [...rowResults, ...processResult.rowResults]
        };
    }

    return {
        status: status.toLowerCase(),
        message,
        processedCount: processResult.processed,
        results: [...rowResults, ...processResult.rowResults]
    };
};

module.exports = bulkUploadService;

module.exports.persistBulkUploadProgress = persistBulkUploadProgress;
