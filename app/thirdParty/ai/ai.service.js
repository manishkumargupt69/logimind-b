const got = require("got");
const FormData = require("form-data");
const path = require("path");
const crypto = require("crypto");
const moment = require("moment-timezone");
const { existsSync, mkdirSync, writeFileSync, unlinkSync } = require("fs");
const GCSUploader = require("../../shared/files/GCSUploader");
const commonErrorHandler = require("../../shared/errors/commonErrorHandler");
const CONFIG = require("../../shared/config/config");
const { Label } = require("../../../labels/label");
const aiRepository = require("./ai.repository");
const { buildRequestLog, buildAiResponse, extractAiOutput } = require("./ai.mapper");
const { AI_FOLDER_NAME_VALUES } = require("./ai.constants");
const logger = require("../../shared/logging/winstonLogger")('[AIService]');
const AppError = require('../../shared/errors/AppError');
const reportExcelService = require('../../shared/reporting/reportExcelService');

function getResolvedApiKey() {
    const rawSecret = CONFIG.aiSecretKey || process.env.AI_SECRET_KEY;
    if (!rawSecret) return null;

    return crypto.createHash("sha256").update(rawSecret).digest("hex");
}

const aiService = {};
const PYTHON_BASE_URL = process.env.AI_SERVICE_URL;
const PYTHON_TIMEOUT_MS = 30000;
const FAST_AI_TIMEOUT_MS = 5000; // 5 seconds timeout for fast classification & GC extraction

const getAiApmlUrls = (overrideBaseUrl = null) => {
    let primary = CONFIG.aiApmlUrl || 'https://ai.apml.in';
    let fallback = CONFIG.aiApmlFallbackUrl || 'https://ai2.apml.in';

    if (overrideBaseUrl && typeof overrideBaseUrl === 'string') {
        primary = overrideBaseUrl;
    } else if (Array.isArray(overrideBaseUrl) && overrideBaseUrl.length > 0) {
        return overrideBaseUrl;
    }

    const urls = [primary];
    if (fallback && fallback !== primary) {
        urls.push(fallback);
    }
    return urls;
};

const buildAiServiceUrl = (endpoint, overrideBaseUrl = null) => {
    const rawUrl = overrideBaseUrl !== null ? overrideBaseUrl : (CONFIG.aiUrl || CONFIG.aiApmlUrl || 'https://ai.apml.in');
    const baseUrl = String(rawUrl || '').replace(/\/+$/, '');
    if (!baseUrl) {
        throw AppError.internal('AI service URL is not configured');
    }

    const normalizedEndpoint = endpoint.startsWith('/api/') && baseUrl.endsWith('/api')
        ? endpoint.slice(4)
        : endpoint;

    return `${baseUrl}${normalizedEndpoint}`;
};

const postAiServiceWithFallback = async ({
    endpoint,
    overrideBaseUrl = null,
    body,
    json,
    headers = {},
    options = {},
}) => {
    const urls = getAiApmlUrls(overrideBaseUrl);
    let lastError = null;

    let reusableBody = body;
    let requestHeaders = { ...headers };

    if (body && typeof body === 'object' && typeof body.getBuffer === 'function') {
        try {
            reusableBody = body.getBuffer();
            requestHeaders = {
                ...requestHeaders,
                ...body.getHeaders(),
                'content-length': String(reusableBody.length),
            };
        } catch (bufErr) {
            logger.warn(`Could not buffer FormData: ${bufErr.message}`);
        }
    }

    for (let i = 0; i < urls.length; i++) {
        const baseUrl = urls[i];
        const targetUrl = buildAiServiceUrl(endpoint, baseUrl);
        logger.info(`Calling AI service (${i === 0 ? 'primary' : 'fallback'}): ${targetUrl}`);

        try {
            const requestPayload = {
                headers: requestHeaders,
                responseType: "json",
                timeout: { request: PYTHON_TIMEOUT_MS },
                ...options,
            };
            if (json !== undefined) {
                requestPayload.json = json;
            } else if (reusableBody !== undefined) {
                requestPayload.body = reusableBody;
            }

            const response = await got.post(targetUrl, requestPayload);

            const statusCode = response.statusCode;
            const bodyText = typeof response.body === "string"
                ? response.body
                : (response.body?.detail || response.body?.message || response.body?.error || JSON.stringify(response.body || ""));
            const responseText = `${bodyText}`.toLowerCase();

            // HARD RULE: Only retry if message explicitly contains "overload" or "unconditional drop"
            const isOverloadOrDrop = responseText.includes("overload") || responseText.includes("unconditional drop");

            if (isOverloadOrDrop) {
                logger.warn(`AI service on ${targetUrl} returned overload/unconditional drop message, trying next server...`);
                lastError = new Error(`AI service on ${targetUrl} returned overload/unconditional drop`);
                if (i < urls.length - 1) {
                    continue;
                }
            } else if (statusCode >= 400) {
                throw new Error(`AI service on ${targetUrl} returned status ${statusCode}`);
            }

            return response;
        } catch (error) {
            lastError = error;
            const statusCode = error.response?.statusCode;
            const errorCode = error.code;
            logger.warn(`AI service call failed on ${targetUrl} (status=${statusCode || errorCode || 'Network/Timeout'}): ${error.message}`);

            // Extract all error text from error.message and error.response.body
            const rawBody = error.response?.body;
            let bodyText = "";
            if (typeof rawBody === "string") {
                bodyText = rawBody;
            } else if (rawBody && typeof rawBody === "object") {
                bodyText = rawBody.detail || rawBody.message || rawBody.error || JSON.stringify(rawBody);
            }
            const fullErrorText = `${error.message || ""} ${bodyText}`.toLowerCase();

            // HARD RULE: Only hit fallback URL if message explicitly contains "overload" or "unconditional drop"
            const isOverloadOrDrop = fullErrorText.includes("overload") || fullErrorText.includes("unconditional drop");

            const shouldRetryFallback = isOverloadOrDrop && i < urls.length - 1;

            if (!shouldRetryFallback) {
                // In all other cases (e.g. 503, 500, Timeout, 400, 422), do NOT hit fallback URL
                throw error;
            }
        }
    }

    throw lastError;
};

aiService.checkHealth = async (overrideBaseUrl = null) => {
    const urls = getAiApmlUrls(overrideBaseUrl);
    let lastError = null;

    for (let i = 0; i < urls.length; i++) {
        const baseUrl = urls[i];
        const targetUrl = `${baseUrl.replace(/\/+$/, '')}/health`;
        logger.info(`Checking AI health (${i === 0 ? 'primary' : 'fallback'}): ${targetUrl}`);

        try {
            const response = await got.get(targetUrl, {
                responseType: "json",
                timeout: { request: 5000 },
                throwHttpErrors: false,
            });

            if (response.statusCode >= 200 && response.statusCode < 300) {
                return {
                    status: "ok",
                    statusCode: response.statusCode,
                    url: targetUrl,
                    baseUrl,
                    isFallback: i > 0,
                    data: response.body,
                };
            }
            logger.warn(`AI health check on ${targetUrl} returned status ${response.statusCode}`);
        } catch (err) {
            lastError = err;
            logger.warn(`AI health check failed on ${targetUrl}: ${err.message}`);
        }
    }

    return {
        status: "down",
        error: lastError?.message || "All AI servers unreachable",
    };
};

const getAiLogActor = (req) => ({
    companyId: req.headers?.company || req.user?.companyId || null,
    userId: req.user?.id || null,
    userName: req.user?.name || null,
    userRole: req.user?.role || null,
});

const saveTempFile = (file, clientId, subFolder) => {
    const tempDir = path.join(process.cwd(), "uploads", "temp", String(clientId), subFolder);
    if (!existsSync(tempDir)) {
        mkdirSync(tempDir, { recursive: true });
    }
    const filePath = path.join(tempDir, `${Date.now()}-${file.originalname}`);
    writeFileSync(filePath, file.buffer);
    return filePath;
};

const cleanupTempFile = (filePath) => {
    try {
        if (filePath && existsSync(filePath)) {
            unlinkSync(filePath);
        }
    } catch (error) {
        logger.error(`Temp cleanup failed: ${error.message}`);
    }
};

const uploadToGCS = async (tempFilePath, gcsFolder) => {
    const result = await GCSUploader.uploadToGCS(tempFilePath, gcsFolder);
    if (!result?.gcsPath) {
        throw AppError.internal(Label.GCS_UPLOAD_FAILED);
    }
    return result;
};

const safeDeleteFromGCS = async (gcsPath, errorMessage) => {
    if (gcsPath && errorMessage !== Label.GCS_UPLOAD_FAILED) {
        await GCSUploader.deleteFromGCS(gcsPath).catch((error) => {
            logger.error(`GCS cleanup failed: ${error.message}`);
        });
    }
};

const extractPythonErrorMessage = (body, fallback) => {
    if (!body) {
        return fallback;
    }

    const detail = body?.detail ?? body?.message ?? body?.error;

    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
        if (detail.message) return detail.message;
        if (detail.error) return detail.error;
    }

    if (Array.isArray(detail)) {
        return detail.map((item) => {
            if (typeof item === "string") return item;
            if (item?.msg) return item.msg;
            return JSON.stringify(item);
        }).join("; ");
    }

    if (typeof detail === "string") {
        return detail;
    }

    if (detail && typeof detail === "object") {
        return JSON.stringify(detail);
    }

    return fallback;
};

const buildFolderEmbeddingPayload = ({ clientId, folderName, pHash, gcsPath }) => ({
    clientId,
    folderName,
    bucketName: CONFIG.bucketName,
    imageName: path.basename(gcsPath || ''),
    pHash,
    source: "GCS",
});

const validateBucketName = (bucketName) => {
    const normalizedBucketName = String(bucketName || '').trim();

    if (!normalizedBucketName) {
        throw AppError.badRequest('bucketName is required');
    }

    return normalizedBucketName;
};

const isValidAiFolderName = (folderName) => AI_FOLDER_NAME_VALUES.includes(String(folderName || '').trim());

const validateAiFolderName = (folderName) => {
    const normalizedFolderName = String(folderName || '').trim();

    if (!normalizedFolderName) {
        throw AppError.badRequest('folderName is required');
    }

    if (!isValidAiFolderName(normalizedFolderName)) {
        throw AppError.badRequest(`Invalid folderName. Allowed values: ${AI_FOLDER_NAME_VALUES.join(', ')}`);
    }

    return normalizedFolderName;
};

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

const normalizeOptionalString = (value) => {
    if (value === null) return null;
    if (value === undefined) return undefined;
    return String(value).trim();
};

const normalizeOptionalDate = (value, fieldPath) => {
    if (value === null) return null;
    if (value === undefined || value === '') return undefined;

    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
        throw AppError.badRequest(`${fieldPath} must be a valid date`);
    }

    return parsedDate;
};

const normalizeOptionalVoiceCallDate = (value, fieldPath) => {
    if (value === null) return null;
    if (value === undefined || value === '') return undefined;

    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) {
            throw AppError.badRequest(`${fieldPath} must be a valid date`);
        }
        return value;
    }

    if (typeof value === 'string') {
        const cleanStr = value.replace(/Z$/i, '').trim();
        const m = moment.tz(cleanStr, 'Asia/Kolkata');
        if (m.isValid()) {
            return m.toDate();
        }
    }

    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
        throw AppError.badRequest(`${fieldPath} must be a valid date`);
    }

    return parsedDate;
};

const normalizeRequiredString = (value, fieldPath) => {
    if (value === null || value === undefined || value === '') {
        throw AppError.badRequest(`${fieldPath} is required`);
    }

    const normalizedValue = String(value).trim();
    if (!normalizedValue) {
        throw AppError.badRequest(`${fieldPath} is required`);
    }

    return normalizedValue;
};

const isSuperAdminUser = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const getRequestPayload = (req) => ({
    ...(req.query || {}),
    ...(req.body || {}),
});

const normalizePositiveInteger = (value, defaultValue) => {
    const parsed = Number(value || defaultValue);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : defaultValue;
};

const shouldFetchUserFolderDuplicateDetails = (payload) => {
    const mode = String(payload.mode || payload.view || payload.type || '').trim().toLowerCase();

    return payload.detail === true
        || payload.detail === 'true'
        || payload.details === true
        || payload.details === 'true'
        || mode === 'detail'
        || mode === 'details'
        || payload.download !== undefined
        || payload.Excel !== undefined;
};

const getSelectedUserFolderFilters = (payload) => (
    payload.detailFilter
    || payload.detailFilters
    || payload.selectedRow
    || payload.selected
    || {}
);

const normalizeFolderEmbeddingFilters = (req) => {
    const payload = getRequestPayload(req);
    const filters = {
        ...(payload.filters || {}),
        ...getSelectedUserFolderFilters(payload),
    };
    const where = {};

    if (isSuperAdminUser(req.user)) {
        const clientId = payload.clientId ?? filters.clientId;
        if (clientId !== undefined && clientId !== null && String(clientId).trim() !== '') {
            where.clientId = Number(clientId);
        }
    } else {
        where.clientId = req.user.clientId;
    }

    const stringFilters = {
        folderName: payload.folderName ?? filters.folderName,
        bucketName: payload.bucketName ?? filters.bucketName,
        source: payload.source ?? filters.source,
        employeeCode: payload.userId
            ?? payload.employeeCode
            ?? filters.userId
            ?? filters.employeeCode,
        pHash: payload.pHash ?? filters.pHash,
    };

    Object.entries(stringFilters).forEach(([field, value]) => {
        if (field === 'employeeCode' && value === null) {
            where[field] = null;
            return;
        }

        if (value && typeof value === 'object' && !Array.isArray(value)) {
            where[field] = value;
            return;
        }

        if (value !== undefined && value !== null && String(value).trim() !== '') {
            where[field] = String(value).trim();
        }
    });

    const group = payload.group ?? filters.group;
    if (group !== undefined && group !== null && String(group).trim() !== '') {
        if (group && typeof group === 'object' && !Array.isArray(group)) {
            where.group = group;
        } else {
            where.group = normalizeOptionalInteger(group, 'group');
        }
    }

    if (payload.dateFrom || filters.dateFrom || payload.dateTo || filters.dateTo) {
        const uploadDate = {};
        const dateFrom = payload.dateFrom || filters.dateFrom;
        const dateTo = payload.dateTo || filters.dateTo;

        if (dateFrom) uploadDate.gte = new Date(dateFrom);
        if (dateTo) uploadDate.lte = new Date(dateTo);
        where.uploadDate = uploadDate;
    }

    return where;
};

const DETAIL_SORTABLE_FIELDS = new Set([
    'createdAt',
    'uploadDate',
    'folderName',
    'employeeCode',
    'employeeName',
    'imageName',
    'bucketName',
    'pHash',
    'source',
    'documentType',
    'documentNumber',
    'approvedAt',
    'group',
    'groupCount',
]);

const normalizeDetailSort = (payload = {}) => {
    const sortBy = String(payload.sortBy || '').trim();
    const sortOrder = String(payload.sortOrder || 'desc').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';

    if (!sortBy || !DETAIL_SORTABLE_FIELDS.has(sortBy)) {
        return [
            { uploadDate: 'desc' },
            { createdAt: 'desc' },
        ];
    }

    return [{ [sortBy]: sortOrder }];
};

const buildUserDisplayMap = async ({ clientId, userIds }) => {
    const users = await aiRepository.findUsersForFolderEmbeddingDisplay({ clientId, userIds });
    const displayMap = new Map();

    users.forEach((user) => {
        const candidates = [user.userId, user.code, user.employee?.employeeCode].filter(Boolean);
        const code = user.employee?.employeeCode || user.userId || user.code;
        const name = user.employee?.fullName || user.name || code;

        candidates.forEach((candidate) => {
            displayMap.set(candidate, {
                userName: name,
                userDisplay: code ? `${name} (${code})` : name,
            });
        });
    });

    return displayMap;
};

const mergeUserDisplay = (name, code) => {
    const safeCode = code ? String(code).trim() : '';
    const safeName = name ? String(name).trim() : '';

    if (safeName && safeCode && safeName !== safeCode) {
        return `${safeName} (${safeCode})`;
    }

    return safeName || safeCode || null;
};

const mapFolderEmbeddingDetailRow = (item, displayMap = new Map()) => {
    const userId = item.employeeCode || null;
    const displayInfo = userId ? displayMap.get(userId) : null;
    const userName = displayInfo?.userName || item.employeeName || userId || null;

    return {
        id: item.id,
        folderName: item.folderName,
        userId,
        userName,
        userDisplay: displayInfo?.userDisplay || (userId ? `${userName} (${userId})` : null),
        imageName: item.imageName,
        pHash: item.pHash,
        source: item.source,
        group: item.group || null,
        groupCount: item.groupCount || null,
        documentType: item.documentType || null,
        documentNumber: item.documentNumber || null,
        employeeCode: item.employeeCode || null,
        employeeName: item.employeeName || null,
        category: item.category || null,
        approvedById: item.approvedById || null,
        approvedBy: item.approvedBy || null,
        approvedAt: item.approvedAt || null,
        latitude: item.latitude ?? null,
        longitude: item.longitude ?? null,
        uploadDate: item.uploadDate || item.createdAt,
        bucketName: item.bucketName,
    };
};

const getFolderEmbeddingUserLookupClientId = (where) => (
    where.clientId !== undefined && where.clientId !== null && typeof where.clientId !== 'object'
        ? where.clientId
        : undefined
);

const getUserFolderDuplicateDetails = async (req) => {
    const payload = getRequestPayload(req);
    const page = normalizePositiveInteger(payload.page, 1);
    const limit = normalizePositiveInteger(payload.limit, 25);
    const isDownload = payload.download === true
        || payload.download === 'true'
        || payload.Excel === true
        || payload.Excel === 'true';
    const where = normalizeFolderEmbeddingFilters(req);
    const search = payload.search && typeof payload.search === 'object' ? payload.search : {};
    const orderBy = normalizeDetailSort(payload);

    if (!Object.prototype.hasOwnProperty.call(where, 'employeeCode') || !where.folderName) {
        throw AppError.badRequest('userId and folderName are required for duplicate image details');
    }

    const take = isDownload ? 10000 : limit;
    const skip = isDownload ? 0 : (page - 1) * limit;

    const [data, totalRecords] = await Promise.all([
        aiRepository.findFolderEmbeddings(where, skip, take, { search, orderBy }),
        aiRepository.countFolderEmbeddings(where, { search }),
    ]);
    const hasAnyMissingEmployeeName = data.some((item) => !item.employeeName && item.employeeCode);
    const userIds = hasAnyMissingEmployeeName
        ? Array.from(new Set(data.map((item) => item.employeeCode).filter(Boolean)))
        : [];
    const displayMap = hasAnyMissingEmployeeName
        ? await buildUserDisplayMap({
            clientId: getFolderEmbeddingUserLookupClientId(where),
            userIds,
        })
        : new Map();
    const rows = data.map((item) => mapFolderEmbeddingDetailRow(item, displayMap));

    if (isDownload) {
        const result = await reportExcelService.exportReportToExcelAsync(
            rows,
            String(req.user?.clientId || '1000'),
            'DuplicateImageDetails',
            [
                { label: 'Folder Name', key: 'folderName' },
                { label: 'User', key: 'userDisplay' },
                { label: 'Image Name', key: 'imageName' },
                { label: 'pHash', key: 'pHash' },
                { label: 'Source', key: 'source' },
                { label: 'Group', key: 'group' },
                { label: 'Group Count', key: 'groupCount' },
                { label: 'Document Type', key: 'documentType' },
                { label: 'Document Number', key: 'documentNumber' },
                { label: 'Employee Code', key: 'employeeCode' },
                { label: 'Employee Name', key: 'employeeName' },
                { label: 'Category', key: 'category' },
                { label: 'Approved By ID', key: 'approvedById' },
                { label: 'Approved By', key: 'approvedBy' },
                { label: 'Approved At', key: 'approvedAt' },
                { label: 'Latitude', key: 'latitude' },
                { label: 'Longitude', key: 'longitude' },
                { label: 'Upload Date', key: 'uploadDate' },
                { label: 'Bucket Name', key: 'bucketName' },
            ]
        );

        return {
            success: true,
            message: 'Duplicate detail download generated',
            data: {
                totalRecords,
                url: result.url,
                filename: result.filename,
            },
        };
    }

    return {
        success: true,
        message: 'Duplicate detail list fetched',
        data: {
            data: rows,
            totalRecords,
            page,
            limit,
        },
    };
};

const normalizeOptionalFloat = (value, fieldPath) => {
    if (value === null) return null;
    if (value === undefined || value === '') return undefined;

    const parsedValue = Number(value);
    if (!Number.isFinite(parsedValue)) {
        throw AppError.badRequest(`${fieldPath} must be a valid number`);
    }

    return parsedValue;
};

const normalizeOptionalInteger = (value, fieldPath) => {
    if (value === null) return null;
    if (value === undefined || value === '') return undefined;

    const parsed = Number(value);
    if (!Number.isInteger(parsed)) {
        throw AppError.badRequest(`${fieldPath} must be an integer`);
    }

    return parsed;
};

const normalizeCoordinate = (value, fieldPath, min, max) => {
    const parsedValue = Number(value);

    if (!Number.isFinite(parsedValue)) {
        throw AppError.badRequest(`${fieldPath} must be a valid number`);
    }

    if (parsedValue < min || parsedValue > max) {
        throw AppError.badRequest(`${fieldPath} must be between ${min} and ${max}`);
    }

    return parsedValue;
};

const normalizeLatLng = (value, fieldPath) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldPath} is required`);
    }

    return {
        lat: normalizeCoordinate(value.lat, `${fieldPath}.lat`, -90, 90),
        lng: normalizeCoordinate(value.lng, `${fieldPath}.lng`, -180, 180),
    };
};

const normalizeRouteOptimizePayload = (body = {}) => {
    const locations = Array.isArray(body.locations) ? body.locations : null;

    if (!locations) {
        throw AppError.badRequest('locations must be an array');
    }

    if (locations.length === 0) {
        throw AppError.badRequest('locations must contain at least one item');
    }

    return {
        start_location: normalizeLatLng(body.start_location, 'start_location'),
        end_location: normalizeLatLng(body.end_location, 'end_location'),
        locations: locations.map((location, index) => normalizeLatLng(location, `locations[${index}]`)),
    };
};

const buildFolderImageMetadataUpdate = (item, index) => {
    const data = {};

    if (hasOwn(item, 'uploadDate')) {
        const uploadDate = normalizeOptionalDate(item.uploadDate, `records[${index}].uploadDate`);
        if (uploadDate !== undefined) data.uploadDate = uploadDate;
    }

    [
        'CFRNo',
        'GBONo',
        'documentType',
        'documentNumber',
        'employeeCode',
        'employeeName',
        'category',
    ].forEach((field) => {
        if (hasOwn(item, field)) {
            const value = normalizeOptionalString(item[field]);
            if (value !== undefined) data[field] = value;
        }
    });

    if (hasOwn(item, 'group')) {
        const group = normalizeOptionalInteger(item.group, `records[${index}].group`);
        if (group !== undefined) data.group = group;
    }

    if (hasOwn(item, 'groupCount')) {
        const groupCount = normalizeOptionalInteger(item.groupCount, `records[${index}].groupCount`);
        if (groupCount !== undefined) data.groupCount = groupCount;
    }

    if (hasOwn(item, 'latitude')) {
        const latitude = normalizeOptionalFloat(item.latitude, `records[${index}].latitude`);
        if (latitude !== undefined) data.latitude = latitude;
    }

    if (hasOwn(item, 'longitude')) {
        const longitude = normalizeOptionalFloat(item.longitude, `records[${index}].longitude`);
        if (longitude !== undefined) data.longitude = longitude;
    }

    return data;
};

const normalizeVoiceCallLogRecord = (item = {}, index, clientId) => {
    const data = {
        callNumber: normalizeRequiredString(item.callNumber, `records[${index}].callNumber`),
        callVlogNumber: normalizeRequiredString(item.callVlogNumber, `records[${index}].callVlogNumber`),
        clientId,
    };

    if (hasOwn(item, 'callLeadId')) {
        const callLeadId = normalizeOptionalString(item.callLeadId);
        if (callLeadId !== undefined) data.callLeadId = callLeadId;
    }

    ['callStartTime', 'callEndTime'].forEach((field) => {
        if (hasOwn(item, field)) {
            const value = normalizeOptionalVoiceCallDate(item[field], `records[${index}].${field}`);
            if (value !== undefined) data[field] = value;
        }
    });

    [
        'duration',
        'callType',
        'callCli',
        'callServiceName',
        'callAgentName',
        'callAgentTerminal',
        'callAgentLoginId',
        'callEndTypeName',
        'callTrunkNumber',
        'callReadFlag',
        'callDni',
        'subDisposition',
        'callConference',
        'callPeerDisconnected',
        'fixAgent',
        'summary',
        'transcription',
        'sentiment',
        'filename',
        'remark',
        'sentiment_customer',
        'sentiment_executive',
        'sop_filled_form',
        'sop_survey_suggested',
        'time_taken_answer',
        'feedback',
        'callback',
        'booking',
        'language_spoken',
        'escalation_risk',
        'missed_opportunity_flag',
        'call_outcome',
        'talk_ratio',
        'next_followup_committed',
        'objection_reason',
        'problem_resolving_skill',
        'executive_interested_disinterested',
        'suggested_booking',
        'rating',
        'comments',
        'greeting',
        'ownership_resolution',
        'sop_adherence',
        'communication_tone',
        'closing_followup',
        'improvement_suggested',
        'positive_words',
        'negative_words',
        'stopwords',
        'customer_repeat_count',
        'executive_word_sharpness',
        'executive_speech_rate',
        'call_fresh_repeat',
        'false_commitment',
        'risk_coverage',
        'transit_time',
        'repeat_call_escalation_flag',
        'same_call_booking_status',
        'sentiment_customer_status',
        'sentiment_executive_status',
        'escalation_risk_status',
        'missed_opportunity_reason',
        'executive_interested_disinterested_status',
        'executive_word_sharpness_status',
        'executive_speech_rate_status',
        'false_commitment_status',
        'risk_coverage_status',
    ].forEach((field) => {
        if (hasOwn(item, field)) {
            const value = normalizeOptionalString(item[field]);
            if (value !== undefined) data[field] = value;
        }
    });

    const normalizeJsonField = (value) => {
        if (value === undefined) return undefined;
        if (value === null) return null;
        return typeof value === 'string' ? JSON.parse(value) : value;
    };

    ['enquiry_escalation_analysis', 'small_item_booking_request', 'agent_negotiation_effort'].forEach((field) => {
        if (hasOwn(item, field)) {
            const value = item[field];
            if (value !== undefined) {
                data[field] = normalizeJsonField(value);
            }
        }
    });

    return data;
};

const serializeVoiceCallLogForLog = (item) => ({
    ...item,
    callStartTime: item.callStartTime instanceof Date ? item.callStartTime.toISOString() : item.callStartTime,
    callEndTime: item.callEndTime instanceof Date ? item.callEndTime.toISOString() : item.callEndTime,
});

const getAiJobIdFromResponse = (responseBody = null) => (
    responseBody?.data?.job_id
    || responseBody?.job_id
    || responseBody?.data?.jobId
    || responseBody?.jobId
    || responseBody?.data?.aiJobId
    || responseBody?.aiJobId
    || responseBody?.data?.task_id
    || responseBody?.task_id
    || null
);

const normalizeAiCallbackFinalStatus = (payload = {}) => {
    const statusCode = payload?.status?.code || payload?.statusCode || payload?.code;
    if (statusCode && Number(statusCode) >= 400) {
        return 'ERROR';
    }

    const rawStatus = typeof payload?.status === 'string'
        ? payload.status.trim().toLowerCase()
        : String(payload?.data?.status || '').trim().toLowerCase();
    const rawPhase = String(payload?.phase || payload?.data?.phase || '').trim().toLowerCase();

    if (['failed', 'error', 'failure'].includes(rawStatus) || ['failed', 'error', 'failure'].includes(rawPhase)) {
        return 'ERROR';
    }

    return 'SUCCESS';
};

async function generateImagePhash(file) {
    const startedAt = Date.now();

    try {
        const form = new FormData();
        form.append('image', file.buffer, {
            filename: file.originalname || 'image.jpg',
            contentType: file.mimetype,
        });

        logger.info(`pHash embedding request started filename=${file.originalname || 'image.jpg'}`);

        const response = await got.post(`${PYTHON_BASE_URL}/phash/image-embedding`, {
            body: form,
            headers: form.getHeaders(),
            responseType: 'json',
            timeout: { request: PYTHON_TIMEOUT_MS },
            throwHttpErrors: false,
        });

        logger.info(`pHash embedding request completed filename=${file.originalname || 'image.jpg'} status=${response.statusCode} durationMs=${Date.now() - startedAt}`);

        if (response.statusCode === 400 || response.statusCode === 422) {
            throw AppError.badRequest(extractPythonErrorMessage(response.body, 'Image embedding generation failed'));
        }

        if (response.statusCode !== 200) {
            throw AppError.internal(extractPythonErrorMessage(response.body, 'Image embedding generation failed'));
        }

        const pHash = response.body?.embedding || response.body?.data?.embedding;

        if (!pHash || typeof pHash !== "string") {
            throw AppError.internal(`Invalid embedding response: ${JSON.stringify(response.body)}`);
        }

        return pHash;
    } catch (error) {
        logger.error(`pHash embedding request failed filename=${file.originalname || 'image.jpg'} durationMs=${Date.now() - startedAt} error=${error.message}`);
        if (error.code === 'ECONNREFUSED') throw AppError.internal('Image embedding service unavailable. Please try again later.');
        if (error.code === 'ETIMEDOUT' || error.code === 'ETIMEOUT') throw AppError.internal(`Image embedding service timeout after ${PYTHON_TIMEOUT_MS}ms. Please retry.`);
        if (error.name === 'ReadError' || error.name === 'ParseError') throw AppError.internal('Invalid response from image embedding service.');
        throw error instanceof AppError ? error : AppError.internal(`Image embedding generation failed: ${error.message}`);
    }
}

async function executeAiFlow({
    req,
    apiLogName,
    handlerName,
    contextType,
    gcsSubFolder,
    tempSubFolder,
    endpoint,
    formFieldName,
    extraFormFields = {},
    extraRequestLog = {},
    extraHeaders = {},
    defaultErrorMessage,
    overrideBaseUrl = null,
    timeoutMs = null,
}) {
    if (!req.file) {
        throw AppError.badRequest(Label.IMAGE_FILE_REQUIRED);
    }

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = getResolvedApiKey();
    const gcsFolder = `${clientId}/AI/${gcsSubFolder}`;

    let tempFilePath = null;
    let gcsPath = null;
    let publicUrl = null;

    try {
        tempFilePath = saveTempFile(req.file, clientId, tempSubFolder);
        ({ gcsPath, publicUrl } = await uploadToGCS(tempFilePath, gcsFolder));

        const requestLog = buildRequestLog({
            gcsPath,
            publicUrl,
            file: req.file,
            extra: extraRequestLog,
        });

        const formData = new FormData();
        formData.append(formFieldName, req.file.buffer, {
            filename: req.file.originalname,
            contentType: req.file.mimetype,
        });

        Object.entries(extraFormFields).forEach(([key, value]) => {
            if (value !== null && value !== undefined && value !== "") {
                formData.append(key, value);
            }
        });

        const requestHeaders = {
            accept: "application/json",
            ...formData.getHeaders(),
            ...(apiKey ? { "x-api-key": apiKey, "X-API-KEY": apiKey } : {}),
            ...extraHeaders,
        };

        const { body: responseBody } = await postAiServiceWithFallback({
            endpoint,
            overrideBaseUrl,
            body: formData,
            headers: requestHeaders,
            options: timeoutMs ? { timeout: { request: timeoutMs } } : {},
        });

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: apiLogName,
            apiKey,
            contextType,
            requestBody: requestLog,
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: extractAiOutput(apiLogName, responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return buildAiResponse(responseBody, gcsPath, publicUrl);
    } catch (error) {
        const rawBody = error.response?.body || null;
        const detailArray = Array.isArray(rawBody?.detail) ? rawBody.detail : null;
        let errorMessage = detailArray
            ? detailArray.map((d) => `${(d.loc || []).join('.')} — ${d.msg}`).join('; ')
            : (rawBody?.message || rawBody?.detail || error.message || defaultErrorMessage);

        if (typeof errorMessage === 'string') {
            const codeMatch = errorMessage.match(/Response code \d+\s*\((.+?)\)/i);
            if (codeMatch) {
                errorMessage = codeMatch[1].trim();
            } else if (/^Response code 503$/i.test(errorMessage)) {
                errorMessage = 'Service Unavailable';
            }
        }

        if (typeof error.message === 'string') {
            const errCodeMatch = error.message.match(/Response code \d+\s*\((.+?)\)/i);
            if (errCodeMatch) {
                error.message = errCodeMatch[1].trim();
            } else if (/^Response code 503$/i.test(error.message)) {
                error.message = 'Service Unavailable';
            }
        }

        const responseBody = rawBody;

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: apiLogName,
            apiKey,
            contextType,
            requestBody: buildRequestLog({
                gcsPath,
                publicUrl,
                file: req.file,
                extra: extraRequestLog,
            }),
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: null,
            status: "ERROR",
            errorMessage,
        });

        if (responseBody && typeof responseBody === "object") {
            const errorStatusCode = error.response?.statusCode || error.statusCode || 500;
            throw new AppError(
                errorMessage,
                errorStatusCode,
                { responseBody: buildAiResponse(responseBody, gcsPath, publicUrl) }
            );
        }

        throw commonErrorHandler(error, "AI", handlerName);
    } finally {
        cleanupTempFile(tempFilePath);
    }
}

aiService.extractTyreNumber = async (req) => {
    const mode = req.body.mode || "rapid";

    return executeAiFlow({
        req,
        apiLogName: "extract-tyre-number",
        handlerName: "extractTyreNumber",
        contextType: "TYRE_EXTRACTION",
        gcsSubFolder: "Tyre",
        tempSubFolder: "Tyre",
        endpoint: "/tyre/extract-number",
        overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
        formFieldName: "image",
        extraFormFields: {
            image_base64: "",
            mode,
        },
        extraRequestLog: { mode },
        defaultErrorMessage: Label.AI_TYRE_EXTRACTION_FAILED,
    });
};

aiService.detectPersonWithLogoAndUniform = async (req) => {
    const returnImage = req.body.return_image === "true" || req.body.return_image === true;

    return executeAiFlow({
        req,
        apiLogName: "detect-person-with-logo-and-uniform",
        handlerName: "detectPersonWithLogoAndUniform",
        contextType: "LOGO_DETECTION",
        gcsSubFolder: "logoAndUniformDetection",
        tempSubFolder: "logo",
        endpoint: "/logo/detect",
        overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
        formFieldName: "file",
        extraFormFields: {
            return_image: String(returnImage),
        },
        extraRequestLog: { returnImage },
        defaultErrorMessage: Label.AI_LOGO_DETECTION_FAILED,
    });
};

aiService.extractContainerNumber = async (req) => executeAiFlow({
    req,
    apiLogName: "extract-container-number",
    handlerName: "extractContainerNumber",
    contextType: "CONTAINER_EXTRACTION",
    gcsSubFolder: "Container",
    tempSubFolder: "container",
    endpoint: "/container-number/extract-number",
    overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
    formFieldName: "image",
    defaultErrorMessage: Label.AI_CONTAINER_EXTRACTION_FAILED,
});

aiService.extractBankDetails = async (req) => executeAiFlow({
    req,
    apiLogName: "extract-bank-details",
    handlerName: "extractBankDetails",
    contextType: "BANK_DETAILS_EXTRACTION",
    gcsSubFolder: "BankDetails",
    tempSubFolder: "bank",
    endpoint: "/bank/extract-bank-details",
    overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
    formFieldName: "file",
    defaultErrorMessage: "Failed to extract bank details",
});

aiService.recognizeLicensePlate = async (req) => executeAiFlow({
    req,
    apiLogName: "recognize-license-plate",
    handlerName: "recognizeLicensePlate",
    contextType: "LICENSE_PLATE_RECOGNITION",
    gcsSubFolder: "LicensePlate",
    tempSubFolder: "LicensePlate",
    endpoint: "/vehicle/recognize-license-plate",
    formFieldName: "image",
    extraFormFields: {
        image_base64: "",
    },
    defaultErrorMessage: Label.AI_LICENSE_PLATE_RECOGNITION_FAILED,
});

aiService.validateNumberPlateWithHumanDetect = async (req) => executeAiFlow({
    req,
    apiLogName: "loading_truck_with_vehicle_plate",
    handlerName: "loadingTruckWithVehiclePlate",
    contextType: "VEHICLE_VALIDATION",
    gcsSubFolder: "VehicleValidation",
    tempSubFolder: "VehicleValidation",
    endpoint: "/vehicle/validate",
    overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
    formFieldName: "file",
    defaultErrorMessage: Label.AI_VEHICLE_VALIDATION_FAILED,
});

aiService.optimizeRoute = async (req) => {
    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = req.headers["x-api-key"] || null;
    const payload = normalizeRouteOptimizePayload(req.body || {});

    try {
        const { body: responseBody, statusCode } = await got.post(buildAiServiceUrl('/api/route/optimize'), {
            json: payload,
            headers: { accept: 'application/json' },
            responseType: 'json',
            timeout: { request: PYTHON_TIMEOUT_MS },
            throwHttpErrors: false,
        });

        const status = statusCode >= 200 && statusCode < 300 ? 'SUCCESS' : 'ERROR';
        const errorMessage = status === 'ERROR'
            ? extractPythonErrorMessage(responseBody, 'Route optimization failed')
            : null;

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: 'route-optimize',
            apiKey,
            contextType: 'ROUTE_OPTIMIZATION',
            requestBody: payload,
            responseBody,
            output: extractAiOutput('route-optimize', responseBody),
            status,
            errorMessage,
        });

        if (status === 'ERROR') {
            if (statusCode === 400 || statusCode === 422) {
                throw AppError.badRequest(errorMessage);
            }

            throw new AppError(errorMessage, statusCode || 500, { responseBody });
        }

        return responseBody;
    } catch (error) {
        if (!error.response && !(error instanceof AppError)) {
            await aiRepository.saveApiLog({
                clientId,
                ...logActor,
                apiName: 'route-optimize',
                apiKey,
                contextType: 'ROUTE_OPTIMIZATION',
                requestBody: payload,
                responseBody: null,
                output: null,
                status: 'ERROR',
                errorMessage: error.message || 'Route optimization failed',
            });
        }

        throw commonErrorHandler(error, "AI", "optimizeRoute");
    }
};

aiService.checkDuplicateImage = async (req) => {
    if (!req.file) {
        throw AppError.badRequest(Label.IMAGE_FILE_REQUIRED);
    }

    const bucketName = validateBucketName(req.body.bucketName);
    const folderName = validateAiFolderName(req.body.folderName);

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = req.headers["x-api-key"] || null;
    const gcsFolder = `${clientId}/AI/DuplicateImage/${folderName}`;

    let tempFilePath = null;
    let gcsPath = null;
    let publicUrl = null;
    let pHash = null;

    try {
        tempFilePath = saveTempFile(req.file, clientId, "DuplicateImage");
        ({ gcsPath, publicUrl } = await uploadToGCS(tempFilePath, gcsFolder));

        pHash = await generateImagePhash(req.file);
        let matchedAgainst = await aiRepository.findFolderEmbeddingByHash(clientId, pHash);
        let isDuplicate = Boolean(matchedAgainst);

        if (!matchedAgainst) {
            const createPayload = buildFolderEmbeddingPayload({ clientId, folderName, pHash, gcsPath });
            createPayload.bucketName = bucketName;

            try {
                matchedAgainst = await aiRepository.createFolderEmbedding(createPayload);
                isDuplicate = false;
            } catch (error) {
                if (error.code === 'P2002') {
                    matchedAgainst = await aiRepository.findFolderEmbeddingByHash(clientId, pHash);
                    isDuplicate = true;
                } else {
                    throw error;
                }
            }
        }

        const responseBody = {
            status: {
                code: 200,
            },
            message: isDuplicate ? 'Duplicate image found' : 'No duplicate image found. Embedding saved successfully.',
            data: {
                folderName,
                pHash,
                isDuplicate,
                matchedAgainst: isDuplicate && matchedAgainst ? {
                    id: matchedAgainst.id,
                    folderName: matchedAgainst.folderName,
                    bucketName: matchedAgainst.bucketName,
                    imageName: matchedAgainst.imageName,
                    pHash: matchedAgainst.pHash,
                    source: matchedAgainst.source,
                    createdAt: matchedAgainst.createdAt,
                } : null,
            },
        };

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "check-duplicate-image",
            apiKey,
            contextType: "DUPLICATE_IMAGE_CHECK",
            requestBody: buildRequestLog({
                gcsPath,
                publicUrl,
                file: req.file,
                extra: { bucketName, folderName },
            }),
            responseBody,
            output: extractAiOutput("check-duplicate-image", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return buildAiResponse(responseBody, gcsPath, publicUrl);
    } catch (error) {
        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "check-duplicate-image",
            apiKey,
            contextType: "DUPLICATE_IMAGE_CHECK",
            requestBody: req.file ? buildRequestLog({
                gcsPath,
                publicUrl,
                file: req.file,
                extra: { bucketName, folderName, pHash },
            }) : null,
            responseBody: error.metadata?.responseBody || error.response?.body || null,
            output: null,
            status: "ERROR",
            errorMessage: error.response?.body?.message || error.message || Label.AI_DUPLICATE_IMAGE_CHECK_FAILED,
        });

        throw commonErrorHandler(error, "AI", "checkDuplicateImage");
    } finally {
        cleanupTempFile(tempFilePath);
    }
};

aiService.getFolderDuplicateSummary = async (req) => {
    try {
        const where = normalizeFolderEmbeddingFilters(req);
        const rows = await aiRepository.getFolderDuplicateSummarySnapshot(where);

        return {
            success: true,
            message: 'Folder-wise duplicate summary fetched',
            data: {
                totalDuplicateImages: rows.reduce((total, item) => total + item.duplicateCount, 0),
                rows,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, "AI", "getFolderDuplicateSummary");
    }
};

aiService.getUserFolderDuplicateSummary = async (req) => {
    try {
        const payload = getRequestPayload(req);
        if (shouldFetchUserFolderDuplicateDetails(payload)) {
            return await getUserFolderDuplicateDetails(req);
        }

        const where = normalizeFolderEmbeddingFilters(req);
        const duplicateRows = await aiRepository.getUserFolderDuplicateSummarySnapshot(where);
        const userMap = new Map();

        duplicateRows.forEach((item) => {
            const userId = item.employeeCode || 'UNKNOWN';
            const snapshotEmployeeName = item.employeeName ? String(item.employeeName).trim() : '';

            if (!userMap.has(userId)) {
                const resolvedUserName = snapshotEmployeeName || userId;
                userMap.set(userId, {
                    userId,
                    userName: resolvedUserName,
                    userDisplay: mergeUserDisplay(resolvedUserName, userId),
                    totalDuplicateCount: 0,
                    folders: [],
                });
            }

            const entry = userMap.get(userId);
            if ((!entry.userName || entry.userName === 'UNKNOWN' || entry.userName === userId) && snapshotEmployeeName) {
                entry.userName = snapshotEmployeeName;
                entry.userDisplay = mergeUserDisplay(snapshotEmployeeName, userId);
            }

            const duplicateCount = item.duplicateCount || 0;
            entry.totalDuplicateCount += duplicateCount;
            entry.folders.push({
                folderName: item.folderName,
                totalImages: item.totalImages || 0,
                duplicateCount,
                countOfSets: item.countOfSets || 0,
                maxDuplicate: item.maxDuplicate || 0,
                minDuplicate: item.minDuplicate || 0,
                avgDuplicate: item.avgDuplicate || 0,
                detailFilters: {
                    userId: item.employeeCode || null,
                    folderName: item.folderName,
                },
            });
        });

        const rows = Array.from(userMap.values())
            .map((item) => ({
                ...item,
                folders: item.folders.sort((left, right) => right.duplicateCount - left.duplicateCount),
            }))
            .sort((left, right) => right.totalDuplicateCount - left.totalDuplicateCount);

        return {
            success: true,
            status: 'success',
            message: 'Data loaded',
            data: {
                totalDuplicateImages: rows.reduce((total, item) => total + item.totalDuplicateCount, 0),
                rows,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, "AI", "getUserFolderDuplicateSummary");
    }
};

aiService.getUserFolderDuplicateDetails = async (req) => {
    try {
        return await getUserFolderDuplicateDetails(req);
    } catch (error) {
        throw commonErrorHandler(error, "AI", "getUserFolderDuplicateDetails");
    }
};

aiService.bulkSaveFolderEmbeddings = async (req) => {
    const records = Array.isArray(req.body?.records) ? req.body.records : null;

    if (!records) {
        throw AppError.badRequest('records is required');
    }

    if (records.length === 0) {
        throw AppError.badRequest('records must contain at least one item');
    }

    if (records.length > 1000) {
        throw AppError.badRequest('Maximum 1000 records are allowed per request');
    }

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = req.headers["x-api-key"] || null;

    const normalizedRecords = records.map((item, index) => {
        const bucketName = validateBucketName(item?.bucketName);
        const folderName = validateAiFolderName(item?.folderName);
        const imageName = String(item?.image || '').trim();
        const pHash = String(item?.pHash || '').trim();

        if (!imageName) {
            throw AppError.badRequest(`records[${index}].image is required`);
        }

        if (!pHash) {
            throw AppError.badRequest(`records[${index}].pHash is required`);
        }

        return {
            index,
            bucketName,
            folderName,
            imageName,
            pHash,
        };
    });

    try {
        const requestedHashes = Array.from(new Set(normalizedRecords.map((item) => item.pHash)));
        const existingEmbeddings = await aiRepository.findFolderEmbeddingsByHashes(clientId, requestedHashes);
        const existingEmbeddingByHash = new Map(existingEmbeddings.map((item) => [item.pHash, item]));
        const seenHashes = new Set();
        const skippedRecords = [];

        const toInsert = normalizedRecords.reduce((acc, item) => {
            if (seenHashes.has(item.pHash)) {
                skippedRecords.push({
                    index: item.index,
                    imageName: item.imageName,
                    pHash: item.pHash,
                    reason: 'DUPLICATE_IN_REQUEST',
                });
                return acc;
            }

            seenHashes.add(item.pHash);

            const existingEmbedding = existingEmbeddingByHash.get(item.pHash);
            if (existingEmbedding) {
                skippedRecords.push({
                    index: item.index,
                    imageName: item.imageName,
                    pHash: item.pHash,
                    reason: 'ALREADY_EXISTS',
                    matchedAgainst: {
                        id: existingEmbedding.id,
                        folderName: existingEmbedding.folderName,
                        bucketName: existingEmbedding.bucketName,
                        imageName: existingEmbedding.imageName,
                        pHash: existingEmbedding.pHash,
                        source: existingEmbedding.source,
                        createdAt: existingEmbedding.createdAt,
                    },
                });
                return acc;
            }

            acc.push({
                clientId,
                folderName: item.folderName,
                bucketName: item.bucketName,
                imageName: item.imageName,
                pHash: item.pHash,
                source: "GCS",
            });
            return acc;
        }, []);

        const insertResult = await aiRepository.createManyFolderEmbeddings(toInsert);
        const insertedCount = insertResult.count || 0;
        const insertSkippedCount = Math.max(toInsert.length - insertedCount, 0);

        if (insertSkippedCount > 0) {
            skippedRecords.push({
                reason: 'SKIPPED_BY_DB_UNIQUE',
                count: insertSkippedCount,
            });
        }

        const responseBody = {
            status: {
                code: 200,
            },
            message: "Folder embeddings processed successfully",
            data: {
                receivedCount: records.length,
                uniqueCount: seenHashes.size,
                insertedCount,
                skippedCount: skippedRecords.reduce((count, item) => count + (item.count || 1), 0),
                skippedRecords,
            },
        };

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "bulk-save-folder-embeddings",
            apiKey,
            contextType: "FOLDER_EMBEDDING_BULK_SYNC",
            requestBody: {
                receivedCount: records.length,
                uniqueCount: seenHashes.size,
                records: normalizedRecords.map(({ index, ...item }) => item),
            },
            responseBody,
            output: extractAiOutput("bulk-save-folder-embeddings", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return responseBody;
    } catch (error) {
        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "bulk-save-folder-embeddings",
            apiKey,
            contextType: "FOLDER_EMBEDDING_BULK_SYNC",
            requestBody: {
                receivedCount: records.length,
            },
            responseBody: error.metadata?.responseBody || error.response?.body || null,
            output: null,
            status: "ERROR",
            errorMessage: error.response?.body?.message || error.message || Label.AI_BULK_FOLDER_EMBEDDING_FAILED,
        });

        throw commonErrorHandler(error, "AI", "bulkSaveFolderEmbeddings");
    }
};

aiService.bulkUpdateFolderImageMetadata = async (req) => {
    const folderName = validateAiFolderName(req.body?.folderName);
    const records = Array.isArray(req.body?.records)
        ? req.body.records
        : (Array.isArray(req.body?.images) ? req.body.images : null);

    if (!records) {
        throw AppError.badRequest('records is required');
    }

    if (records.length === 0) {
        throw AppError.badRequest('records must contain at least one item');
    }

    if (records.length > 1000) {
        throw AppError.badRequest('Maximum 1000 records are allowed per request');
    }

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = req.headers["x-api-key"] || null;

    const normalizedRecords = records.map((item, index) => {
        const imageName = String(item?.imageName || item?.image || '').trim();
        if (!imageName) {
            throw AppError.badRequest(`records[${index}].imageName is required`);
        }

        const data = buildFolderImageMetadataUpdate(item, index);
        if (Object.keys(data).length === 0) {
            throw AppError.badRequest(`records[${index}] must contain at least one metadata field to update`);
        }

        const bucketName = normalizeOptionalString(item?.bucketName || req.body?.bucketName);

        return {
            index,
            imageName,
            bucketName,
            data,
        };
    });

    try {
        const updateResults = await aiRepository.bulkUpdateFolderImageMetadata(clientId, folderName, normalizedRecords);
        const updatedRecords = normalizedRecords.map((item, index) => ({
            index: item.index,
            imageName: item.imageName,
            updatedCount: updateResults[index]?.count || 0,
        }));

        const updatedCount = updatedRecords.reduce((count, item) => count + item.updatedCount, 0);
        const notFoundRecords = updatedRecords
            .filter((item) => item.updatedCount === 0)
            .map(({ index, imageName }) => ({ index, imageName, reason: 'NOT_FOUND' }));

        const responseBody = {
            status: {
                code: 200,
            },
            message: 'Folder image metadata updated successfully',
            data: {
                folderName,
                receivedCount: records.length,
                updatedCount,
                notFoundCount: notFoundRecords.length,
                notFoundRecords,
            },
        };

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "bulk-update-folder-image-metadata",
            apiKey,
            contextType: "FOLDER_IMAGE_METADATA_BULK_UPDATE",
            requestBody: {
                folderName,
                receivedCount: records.length,
                records: normalizedRecords.map(({ data, ...item }) => ({
                    ...item,
                    updateFields: Object.keys(data),
                })),
            },
            responseBody,
            output: extractAiOutput("bulk-update-folder-image-metadata", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return responseBody;
    } catch (error) {
        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "bulk-update-folder-image-metadata",
            apiKey,
            contextType: "FOLDER_IMAGE_METADATA_BULK_UPDATE",
            requestBody: {
                folderName,
                receivedCount: records.length,
            },
            responseBody: error.metadata?.responseBody || error.response?.body || null,
            output: null,
            status: "ERROR",
            errorMessage: error.response?.body?.message || error.message || 'Failed to bulk update folder image metadata',
        });

        throw commonErrorHandler(error, "AI", "bulkUpdateFolderImageMetadata");
    }
};

aiService.bulkSaveVoiceCallLogs = async (req) => {
    const record = req.body;

    if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw AppError.badRequest('Request body must be a valid call log object');
    }

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = req.headers["x-api-key"] || null;
    const normalizedRecord = normalizeVoiceCallLogRecord(record, 0, clientId);

    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - 7);
    fromDate.setHours(0, 0, 0, 0);

    try {
        const existingCall = await aiRepository.findVoiceCallLogByCallNumber({
            callNumber: normalizedRecord.callNumber,
            callVlogNumber: normalizedRecord.callVlogNumber,
            clientId,
        });

        let saved;
        let isUpdated = false;

        if (existingCall) {
            const existingAuditId = existingCall.agentAudits?.[0]?.id || null;
            saved = await aiRepository.updateVoiceDataCallLogWithAudit(
                existingCall.id,
                normalizedRecord,
                existingAuditId,
                fromDate,
                new Date()
            );
            isUpdated = true;
        } else {
            saved = await aiRepository.createVoiceDataCallLogWithAudit(
                normalizedRecord,
                fromDate,
                new Date()
            );
        }

        const auditId = saved.agentAudits?.[0]?.id;
        const agentLoginId = normalizedRecord.callAgentLoginId;

        if (agentLoginId && auditId) {
            const auditRows = await aiRepository.getAuditRatingsForAgentLastWeek({
                agentLoginId,
                fromDate,
            });

            const numericRatings = auditRows
                .map((row) => Number(row.rating))
                .filter((val) => !Number.isNaN(val));

            const avgRating = numericRatings.length > 0
                ? (numericRatings.reduce((sum, val) => sum + val, 0) / numericRatings.length).toFixed(2)
                : null;

            await aiRepository.updateAuditAvgRating({ auditId, avgRating });
        }

        const responseBody = {
            status: { code: 200 },
            message: isUpdated
                ? 'Voice call log updated successfully'
                : 'Voice call log saved successfully',
            data: { id: saved.id },
        };

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "save-voice-call-log",
            apiKey,
            contextType: "VOICE_CALL_LOG_SYNC",
            requestBody: serializeVoiceCallLogForLog(normalizedRecord),
            responseBody,
            output: extractAiOutput("save-voice-call-log", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return responseBody;
    } catch (error) {
        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "save-voice-call-log",
            apiKey,
            contextType: "VOICE_CALL_LOG_SYNC",
            requestBody: serializeVoiceCallLogForLog(normalizedRecord),
            responseBody: error.metadata?.responseBody || error.response?.body || null,
            output: null,
            status: "ERROR",
            errorMessage: error.response?.body?.message || error.message || 'Failed to save voice call log',
        });

        throw commonErrorHandler(error, "AI", "bulkSaveVoiceCallLogs");
    }
};

aiService.classifyDocument = async (req) => {
    const document_type = req.body.document_type || "";
    const document_sub_type = req.body.document_sub_type || "";

    return executeAiFlow({
        req,
        apiLogName: "classify-document",
        handlerName: "classifyDocument",
        contextType: "DOCUMENT_CLASSIFICATION",
        gcsSubFolder: "DocumentClassification",
        tempSubFolder: "DocumentClassification",
        endpoint: "/document-classification/predict",
        overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
        formFieldName: "file",
        extraFormFields: {
            document_type,
            document_sub_type,
        },
        extraRequestLog: {
            document_type,
            document_sub_type,
        },
        defaultErrorMessage: Label.AI_DOCUMENT_CLASSIFICATION_FAILED,
        timeoutMs: FAST_AI_TIMEOUT_MS,
    });
};

aiService.compareClassifyDocument = async (req) => {
    const files = req.files || {};
    const file1 = files.file1?.[0] || (Array.isArray(files) ? files[0] : null);
    const file2 = files.file2?.[0] || (Array.isArray(files) ? files[1] : null);

    if (!file1 || !file2) {
        throw AppError.badRequest('Both file1 and file2 image files are required');
    }

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = getResolvedApiKey();
    const gcsFolder = `${clientId}/AI/DocumentClassificationCompare`;

    let tempFilePath1 = null;
    let tempFilePath2 = null;
    let gcsPath1 = null;
    let publicUrl1 = null;
    let gcsPath2 = null;
    let publicUrl2 = null;

    try {
        tempFilePath1 = saveTempFile(file1, clientId, "DocumentClassificationCompare");
        tempFilePath2 = saveTempFile(file2, clientId, "DocumentClassificationCompare");

        const [res1, res2] = await Promise.all([
            uploadToGCS(tempFilePath1, gcsFolder),
            uploadToGCS(tempFilePath2, gcsFolder),
        ]);

        gcsPath1 = res1.gcsPath;
        publicUrl1 = res1.publicUrl;
        gcsPath2 = res2.gcsPath;
        publicUrl2 = res2.publicUrl;

        const formData = new FormData();
        formData.append("file1", file1.buffer, {
            filename: file1.originalname,
            contentType: file1.mimetype,
        });
        formData.append("file2", file2.buffer, {
            filename: file2.originalname,
            contentType: file2.mimetype,
        });

        const requestHeaders = {
            accept: "application/json",
            ...formData.getHeaders(),
            ...(apiKey ? { "x-api-key": apiKey, "X-API-KEY": apiKey } : {}),
        };

        const { body: responseBody } = await postAiServiceWithFallback({
            endpoint: "/document-classification/compare",
            overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
            body: formData,
            headers: requestHeaders,
            options: { timeout: { request: FAST_AI_TIMEOUT_MS } },
        });

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "classify-document-compare",
            apiKey,
            contextType: "DOCUMENT_CLASSIFICATION_COMPARE",
            requestBody: {
                gcsPath1,
                publicUrl1,
                file1Name: file1.originalname,
                gcsPath2,
                publicUrl2,
                file2Name: file2.originalname,
            },
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: extractAiOutput("classify-document-compare", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return buildAiResponse(responseBody, gcsPath1, publicUrl1);
    } catch (error) {
        logger.error(`Document classification compare failed durationMs=${Date.now()} error=${error.message}`);

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "classify-document-compare",
            apiKey,
            contextType: "DOCUMENT_CLASSIFICATION_COMPARE",
            requestBody: {
                gcsPath1,
                publicUrl1,
                file1Name: file1?.originalname,
                gcsPath2,
                publicUrl2,
                file2Name: file2?.originalname,
            },
            responseBody: error.response?.body || null,
            AIJobId: null,
            output: null,
            status: "ERROR",
            errorMessage: error.response?.body?.message || error.message || Label.AI_DOCUMENT_CLASSIFICATION_FAILED,
        });

        throw commonErrorHandler(error, "AI", "compareClassifyDocument");
    } finally {
        cleanupTempFile(tempFilePath1);
        cleanupTempFile(tempFilePath2);
    }
};

aiService.extractGcDetails = async (req) => {
    const model = req.body.model || "";

    return executeAiFlow({
        req,
        apiLogName: "extract-gc-details",
        handlerName: "extractGcDetails",
        contextType: "GC_EXTRACTION",
        gcsSubFolder: "GCExtraction",
        tempSubFolder: "GCExtraction",
        endpoint: "/pkg-count/extract",
        formFieldName: "file",
        extraFormFields: {
            model,
        },
        extraRequestLog: { model },
        defaultErrorMessage: Label.AI_GC_EXTRACTION_FAILED,
        timeoutMs: FAST_AI_TIMEOUT_MS,
    });
};

aiService.extractContractClauses = async (req) => {
    const returnExcel = false;

    return executeAiFlow({
        req,
        apiLogName: "extract-contract-clauses",
        handlerName: "extractContractClauses",
        contextType: "CONTRACT_CLAUSE_EXTRACTION",
        gcsSubFolder: "ContractClauses",
        tempSubFolder: "ContractClauses",
        endpoint: "/contract-clauses/extract",
        formFieldName: "file",
        extraFormFields: {
            return_excel: String(returnExcel),
        },
        extraRequestLog: { returnExcel },
        defaultErrorMessage: Label.AI_CONTRACT_CLAUSE_EXTRACTION_FAILED,
    });
};

aiService.handleContractClauseCallback = async (body = {}) => {
    const aiJobId = String(body.job_id || body.aiJobId || body?.data?.job_id || '').trim();

    if (!aiJobId) {
        throw AppError.badRequest('job_id is required');
    }

    const existingLog = await aiRepository.findApiLogByAiJobId({ AIJobId: aiJobId });
    if (!existingLog) {
        throw AppError.notFound('AI API log not found');
    }

    const finalStatus = normalizeAiCallbackFinalStatus(body);
    const errorMessage = finalStatus === 'ERROR'
        ? (body.errorMessage || body.error || body.message || 'Contract clause extraction failed')
        : null;

    const updateResult = await aiRepository.updateApiLogByAiJobId({
        AIJobId: aiJobId,
        clientId: existingLog.clientId,
        responseBody: body,
        output: extractAiOutput('extract-contract-clauses', body),
        status: finalStatus,
        errorMessage,
    });

    if (!updateResult?.count) {
        throw AppError.notFound('AI API log not found');
    }

    return {
        message: 'Contract clause callback processed successfully',
        data: {
            aiJobId,
            updatedCount: updateResult.count,
            status: finalStatus,
        },
    };
};

aiService.handleInvoiceUpdate = async (body = {}) => {
    const aiJobId = String(
        body.job_id
        || body.jobId
        || body.aiJobId
        || body?.data?.job_id
        || body?.data?.jobId
        || body?.data?.aiJobId
        || ''
    ).trim();

    if (!aiJobId) {
        throw AppError.badRequest('job_id is required');
    }

    const existingLog = await aiRepository.findApiLogByAiJobId({ AIJobId: aiJobId });
    if (!existingLog) {
        throw AppError.notFound('AI API log not found');
    }

    const finalStatus = normalizeAiCallbackFinalStatus(body);
    const errorMessage = finalStatus === 'ERROR'
        ? (body.errorMessage || body.error || body.message || 'Invoice extraction failed')
        : null;

    const updateResult = await aiRepository.updateApiLogByAiJobId({
        AIJobId: aiJobId,
        clientId: existingLog.clientId,
        responseBody: body,
        output: extractAiOutput('extract-invoice', body),
        status: finalStatus,
        errorMessage,
    });

    if (!updateResult?.count) {
        throw AppError.notFound('AI API log not found');
    }

    return {
        message: 'Invoice extraction updated successfully',
        data: {
            aiJobId,
            updatedCount: updateResult.count,
            status: finalStatus,
        },
    };
};

aiService.updateVoiceCallLogFeedback = async (req) => {
    const { callNumber } = req.params;
    const { clientId } = req.user;

    if (!callNumber || typeof callNumber !== 'string' || !callNumber.trim()) {
        throw AppError.badRequest('Call Number is required');
    }

    const feedback = normalizeOptionalString(req.body.feedback);
    if (feedback === undefined) {
        throw AppError.badRequest('feedback is required');
    }

    try {
        const updated = await aiRepository.updateVoiceCallLogFeedback({ callNumber, clientId, feedback });

        if (!updated.count) {
            throw AppError.notFound('Voice call log not found');
        }

        return {
            success: true,
            message: 'Feedback updated successfully',
            data: { callNumber, feedback },
        };
    } catch (error) {
        throw commonErrorHandler(error, 'AI', 'updateVoiceCallLogFeedback');
    }
};

aiService.searchAgentAudit = async (req) => {
    const body = req.body || {};
    const {
        page = 1,
        limit = 10,
        sortBy = 'createdAt',
        sortOrder = 'desc',
        search,
        filters = {},
    } = body;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 10);
    const skip = (pageNum - 1) * limitNum;
    const take = limitNum;

    const where = {};

    // 1. Direct or filter-based fields
    const resolvedAgentId = body.agentId || filters.agentId;
    if (resolvedAgentId) {
        where.agentId = String(resolvedAgentId);
    }

    const resolvedAgentLoginId =
        body.agentLoginId ||
        body.callloginagentid ||
        body.callLoginAgentId ||
        body.callAgentLoginId ||
        filters.agentLoginId ||
        filters.callAgentLoginId ||
        filters.callLoginAgentId;
    if (resolvedAgentLoginId) {
        where.agentLoginId = { contains: String(resolvedAgentLoginId).trim(), mode: 'insensitive' };
    }

    const resolvedAgentName = body.agentName || body.name || filters.agentName || filters.name;
    if (resolvedAgentName) {
        where.agentName = { contains: String(resolvedAgentName).trim(), mode: 'insensitive' };
    }

    const resolvedRating = body.rating || filters.rating;
    if (resolvedRating) {
        where.rating = String(resolvedRating).trim();
    }

    // 2. Global search handling (e.g. search.name or search string)
    let searchKeyword = null;
    if (typeof search === 'string' && search.trim()) {
        searchKeyword = search.trim();
    } else if (search && typeof search === 'object') {
        searchKeyword = (search.name || search.agentName || search.keyword || search.value || '').toString().trim();
    }

    if (searchKeyword) {
        const searchConditions = [
            { agentName: { contains: searchKeyword, mode: 'insensitive' } },
            { agentLoginId: { contains: searchKeyword, mode: 'insensitive' } },
            { agent: { callAgentName: { contains: searchKeyword, mode: 'insensitive' } } },
        ];

        if (where.OR) {
            where.AND = [
                ...(where.AND || []),
                { OR: where.OR },
                { OR: searchConditions },
            ];
            delete where.OR;
        } else {
            where.OR = searchConditions;
        }
    }

    // 3. Agent Relation Where (callNumber, callVlogNumber, clientId)
    const agentWhere = {};
    const resolvedCallNumber = body.callNumber || filters.callNumber;
    if (resolvedCallNumber) {
        agentWhere.callNumber = String(resolvedCallNumber).trim();
    }
    const resolvedCallVlogNumber = body.callVlogNumber || filters.callVlogNumber;
    if (resolvedCallVlogNumber) {
        agentWhere.callVlogNumber = String(resolvedCallVlogNumber).trim();
    }
    const resolvedClientId = body.clientId || filters.clientId;
    if (resolvedClientId) {
        agentWhere.clientId = Number(resolvedClientId);
    } else if (!isSuperAdminUser(req.user) && req.user?.clientId) {
        agentWhere.clientId = Number(req.user.clientId);
    }
    if (Object.keys(agentWhere).length > 0) {
        where.agent = agentWhere;
    }

    // 4. Date ranges
    const resolvedStartDate = body.startDate || filters.startDate || filters.fromDate || filters.dateFrom;
    const resolvedEndDate = body.endDate || filters.endDate || filters.toDate || filters.dateTo;
    if (resolvedStartDate || resolvedEndDate) {
        where.createdAt = {};
        if (resolvedStartDate) {
            where.createdAt.gte = new Date(resolvedStartDate);
        }
        if (resolvedEndDate) {
            where.createdAt.lte = new Date(resolvedEndDate);
        }
    }

    const resolvedWeekStart = filters.weekStartFrom || filters.weekStartDate;
    const resolvedWeekEnd = filters.weekEndTo || filters.weekEndDate;
    if (resolvedWeekStart || resolvedWeekEnd) {
        if (resolvedWeekStart) {
            where.weekStartDate = { ...(where.weekStartDate || {}), gte: new Date(resolvedWeekStart) };
        }
        if (resolvedWeekEnd) {
            where.weekEndDate = { ...(where.weekEndDate || {}), lte: new Date(resolvedWeekEnd) };
        }
    }

    try {
        const { records, totalRecords } = await aiRepository.searchAgentAudit(
            where,
            skip,
            take,
            sortBy,
            sortOrder
        );

        return {
            success: true,
            status: 'success',
            message: 'Agent audit records fetched',
            data: {
                data: records,
                totalRecords,
                totalpages: Math.ceil(totalRecords / limitNum),
                page: pageNum,
                limit: limitNum,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, 'AI', 'searchAgentAudit');
    }
};

aiService.compareDuplicateImage = async (req) => {
    const files = req.files || {};
    const sourceImage = files.source_image?.[0] || (Array.isArray(files) ? files[0] : null);
    const candidateImage = files.candidate_image?.[0] || (Array.isArray(files) ? files[1] : null);

    if (!sourceImage || !candidateImage) {
        throw AppError.badRequest('Both source_image and candidate_image files are required');
    }

    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = getResolvedApiKey();
    const gcsFolder = `${clientId}/AI/DuplicateImageCompare`;

    let tempFilePath1 = null;
    let tempFilePath2 = null;
    let gcsPath1 = null;
    let publicUrl1 = null;
    let gcsPath2 = null;
    let publicUrl2 = null;

    try {
        tempFilePath1 = saveTempFile(sourceImage, clientId, "DuplicateImageCompare");
        tempFilePath2 = saveTempFile(candidateImage, clientId, "DuplicateImageCompare");

        const [res1, res2] = await Promise.all([
            uploadToGCS(tempFilePath1, gcsFolder),
            uploadToGCS(tempFilePath2, gcsFolder),
        ]);

        gcsPath1 = res1.gcsPath;
        publicUrl1 = res1.publicUrl;
        gcsPath2 = res2.gcsPath;
        publicUrl2 = res2.publicUrl;

        const formData = new FormData();
        formData.append("source_image", sourceImage.buffer, {
            filename: sourceImage.originalname,
            contentType: sourceImage.mimetype,
        });
        formData.append("candidate_image", candidateImage.buffer, {
            filename: candidateImage.originalname,
            contentType: candidateImage.mimetype,
        });

        const requestHeaders = {
            accept: "application/json",
            ...formData.getHeaders(),
            ...(apiKey ? { "x-api-key": apiKey, "X-API-KEY": apiKey } : {}),
        };

        const { body: responseBody } = await postAiServiceWithFallback({
            endpoint: "/check_duplicate_image/compare",
            overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
            body: formData,
            headers: requestHeaders,
        });

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "compare-duplicate-image",
            apiKey,
            contextType: "DUPLICATE_IMAGE_COMPARE",
            requestBody: {
                gcsPath1,
                publicUrl1,
                sourceImageName: sourceImage.originalname,
                gcsPath2,
                publicUrl2,
                candidateImageName: candidateImage.originalname,
            },
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: extractAiOutput("compare-duplicate-image", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return buildAiResponse(responseBody, gcsPath1, publicUrl1);
    } catch (error) {
        logger.error(`Duplicate image compare failed error=${error.message}`);

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "compare-duplicate-image",
            apiKey,
            contextType: "DUPLICATE_IMAGE_COMPARE",
            requestBody: {
                gcsPath1,
                publicUrl1,
                sourceImageName: sourceImage?.originalname,
                gcsPath2,
                publicUrl2,
                candidateImageName: candidateImage?.originalname,
            },
            responseBody: error.response?.body || null,
            AIJobId: null,
            output: null,
            status: "ERROR",
            errorMessage: error.response?.body?.message || error.message || 'Failed to compare duplicate images',
        });

        throw commonErrorHandler(error, "AI", "compareDuplicateImage");
    } finally {
        cleanupTempFile(tempFilePath1);
        cleanupTempFile(tempFilePath2);
    }
};

aiService.extractDocumentClassification = async (req) => {
    const file = req.file;
    if (!file) {
        throw AppError.badRequest('file is required');
    }

    const { document_type, documentType, document_sub_type, documentSubType } = req.body || {};
    const docType = String(document_type || documentType || 'Logistics_Document').trim();
    const docSubType = String(document_sub_type || documentSubType || 'GC_Front').trim();

    const clientId = req.user?.clientId || 1000;
    const logActor = getAiLogActor(req);
    const apiKey = getResolvedApiKey();
    const gcsFolder = `${clientId}/AI/DocumentClassificationExtract`;

    let tempFilePath = null;
    let gcsPath = null;
    let publicUrl = null;

    try {
        tempFilePath = saveTempFile(file, clientId, "DocumentClassificationExtract");
        const uploadResult = await uploadToGCS(tempFilePath, gcsFolder);
        gcsPath = uploadResult.gcsPath;
        publicUrl = uploadResult.publicUrl;

        const formData = new FormData();
        formData.append("file", file.buffer || require('fs').createReadStream(tempFilePath), {
            filename: file.originalname || "document.jpg",
            contentType: file.mimetype || "image/jpeg",
        });
        formData.append("document_type", docType);
        formData.append("document_sub_type", docSubType);

        const requestHeaders = {
            accept: "application/json",
            ...formData.getHeaders(),
            ...(apiKey ? { "x-api-key": apiKey, "X-API-KEY": apiKey } : {}),
        };

        const { body: responseBody } = await postAiServiceWithFallback({
            endpoint: "/document-classification/extract",
            overrideBaseUrl: CONFIG.aiApmlUrl || "https://ai.apml.in",
            body: formData,
            headers: requestHeaders,
            options: { timeout: { request: FAST_AI_TIMEOUT_MS } },
        });

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "extract-document-classification",
            apiKey,
            contextType: "DOCUMENT_CLASSIFICATION_EXTRACT",
            requestBody: {
                gcsPath,
                publicUrl,
                fileName: file.originalname,
                document_type: docType,
                document_sub_type: docSubType,
            },
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: extractAiOutput("extract-document-classification", responseBody),
            status: "SUCCESS",
            errorMessage: null,
        });

        return buildAiResponse(responseBody, gcsPath, publicUrl);
    } catch (error) {
        logger.error(`Document classification extract failed error=${error.message}`);
        const responseBody = error.response?.body;
        const aiErrorMessage = extractPythonErrorMessage(responseBody, error.message);

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: "extract-document-classification",
            apiKey,
            contextType: "DOCUMENT_CLASSIFICATION_EXTRACT",
            requestBody: {
                gcsPath,
                publicUrl,
                fileName: file?.originalname,
                document_type: docType,
                document_sub_type: docSubType,
            },
            responseBody: responseBody || null,
            AIJobId: null,
            output: null,
            status: "ERROR",
            errorMessage: aiErrorMessage || 'Failed to extract document classification',
        });

        if (error.response?.statusCode === 400 || error.response?.statusCode === 422) {
            throw AppError.badRequest(aiErrorMessage);
        }

        if (error.response?.statusCode) {
            throw AppError.badRequest(`AI Service Error: ${aiErrorMessage}`);
        }

        throw commonErrorHandler(error, "AI", "extractDocumentClassification");
    } finally {
        if (tempFilePath) {
            cleanupTempFile(tempFilePath);
        }
    }
};

aiService.extractOdometer = async (req) => {
    const file = req.file;
    if (!file) {
        throw AppError.badRequest('file is required');
    }

    const clientId = req.user?.clientId || 1000;
    const logActor = getAiLogActor(req);
    const apiKey = getResolvedApiKey();
    const gcsFolder = `${clientId}/AI/OdometerExtract`;

    let tempFilePath = null;
    let gcsPath = null;
    let publicUrl = null;

    try {
        tempFilePath = saveTempFile(file, clientId, 'OdometerExtract');
        const uploadResult = await uploadToGCS(tempFilePath, gcsFolder);
        gcsPath = uploadResult.gcsPath;
        publicUrl = uploadResult.publicUrl;

        const formData = new FormData();
        formData.append('file', file.buffer || require('fs').createReadStream(tempFilePath), {
            filename: file.originalname || 'odometer.jpg',
            contentType: file.mimetype || 'image/jpeg',
        });

        const requestHeaders = {
            accept: 'application/json',
            ...formData.getHeaders(),
            ...(apiKey ? { 'x-api-key': apiKey, 'X-API-KEY': apiKey } : {}),
        };

        const { body: responseBody } = await postAiServiceWithFallback({
            endpoint: '/document-classification/extract-odometer',
            overrideBaseUrl: CONFIG.aiApmlUrl || 'https://ai.apml.in',
            body: formData,
            headers: requestHeaders,
        });

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: 'extract-odometer',
            apiKey,
            contextType: 'ODOMETER_EXTRACT',
            requestBody: {
                gcsPath,
                publicUrl,
                fileName: file.originalname,
            },
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: extractAiOutput('extract-odometer', responseBody),
            status: 'SUCCESS',
            errorMessage: null,
        });

        return buildAiResponse(responseBody, gcsPath, publicUrl);
    } catch (error) {
        logger.error(`Odometer extract failed error=${error.message}`);
        const responseBody = error.response?.body;
        const aiErrorMessage = extractPythonErrorMessage(responseBody, error.message);

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: 'extract-odometer',
            apiKey,
            contextType: 'ODOMETER_EXTRACT',
            requestBody: {
                gcsPath,
                publicUrl,
                fileName: file?.originalname,
            },
            responseBody: responseBody || null,
            AIJobId: null,
            output: null,
            status: 'ERROR',
            errorMessage: aiErrorMessage || 'Failed to extract odometer reading',
        });

        if (error.response?.statusCode === 400 || error.response?.statusCode === 422) {
            throw AppError.badRequest(aiErrorMessage);
        }

        if (error.response?.statusCode) {
            throw AppError.badRequest(`AI Service Error: ${aiErrorMessage}`);
        }

        throw commonErrorHandler(error, 'AI', 'extractOdometer');
    } finally {
        if (tempFilePath) {
            cleanupTempFile(tempFilePath);
        }
    }
};

aiService.extractInvoice = async (req) => {
    if (!req.file) {
        throw AppError.badRequest('PDF file is required');
    }

    const template_name = req.body.template_name || req.body.templateName || '';
    if (!template_name) {
        throw AppError.badRequest('template_name is required');
    }

    return executeAiFlow({
        req,
        apiLogName: 'extract-invoice',
        handlerName: 'extractInvoice',
        contextType: 'INVOICE_EXTRACTION',
        gcsSubFolder: 'Invoice',
        tempSubFolder: 'invoice',
        endpoint: '/Extract/invoce',
        overrideBaseUrl: CONFIG.aiApmlUrl || 'https://ai.apml.in',
        formFieldName: 'pdf',
        extraFormFields: {
            template_name,
        },
        extraRequestLog: { template_name },
        defaultErrorMessage: 'Failed to extract invoice details',
        timeoutMs: 3 * 60 * 1000, 
    });
};

aiService.planNavRoute = async (req) => {
    const { clientId } = req.user;
    const logActor = getAiLogActor(req);
    const apiKey = getResolvedApiKey() || req.headers['x-api-key'] || null;
    const payload = req.body || {};

    if (!payload.start_point || typeof payload.start_point !== 'object') {
        throw AppError.badRequest('start_point is required');
    }

    if (payload.start_point.lat === undefined || payload.start_point.lng === undefined) {
        throw AppError.badRequest('start_point.lat and start_point.lng are required');
    }

    if (!Array.isArray(payload.stops) || payload.stops.length === 0) {
        throw AppError.badRequest('stops must be a non-empty array');
    }

    const targetUrl = buildAiServiceUrl('/nav-route/api/plan', 'https://ai2.apml.in');

    try {
        const response = await got.post(targetUrl, {
            json: payload,
            headers: {
                accept: 'application/json',
                ...(apiKey ? { 'x-api-key': apiKey, 'X-API-KEY': apiKey } : {}),
            },
            responseType: 'json',
            timeout: { request: 60000 },
            throwHttpErrors: false,
        });

        const statusCode = response.statusCode;
        const responseBody = response.body;
        const status = statusCode >= 200 && statusCode < 300 ? 'SUCCESS' : 'ERROR';
        const errorMessage = status === 'ERROR'
            ? extractPythonErrorMessage(responseBody, 'Nav route planning failed')
            : null;

        await aiRepository.saveApiLog({
            clientId,
            ...logActor,
            apiName: 'nav-route-plan',
            apiKey,
            contextType: 'NAV_ROUTE_PLAN',
            requestBody: payload,
            responseBody,
            AIJobId: getAiJobIdFromResponse(responseBody),
            output: extractAiOutput('nav-route-plan', responseBody),
            status,
            errorMessage,
        });

        if (status === 'ERROR') {
            if (statusCode === 400 || statusCode === 422) {
                throw AppError.badRequest(errorMessage);
            }

            throw new AppError(errorMessage, statusCode || 500, { responseBody });
        }

        return responseBody;
    } catch (error) {
        if (!error.response && !(error instanceof AppError)) {
            await aiRepository.saveApiLog({
                clientId,
                ...logActor,
                apiName: 'nav-route-plan',
                apiKey,
                contextType: 'NAV_ROUTE_PLAN',
                requestBody: payload,
                responseBody: null,
                output: null,
                status: 'ERROR',
                errorMessage: error.message || 'Nav route planning failed',
            });
        }

        throw commonErrorHandler(error, 'AI', 'planNavRoute');
    }
};

module.exports = aiService;
