const logger = require('../logging/winstonLogger')('[ReqHandler]');
const { getLabel, Label } = require('../../../labels/label');
const AppError = require('../errors/AppError');
const { formatKnownError } = require('../errors/commonErrorHandler');
const HTTP_STATUS = require('./httpStatus');

const isPlainObject = (value) => Object.prototype.toString.call(value) === '[object Object]';

const interpolate = (template, params = {}) => {
    return Object.entries(params).reduce((message, [key, value]) => {
        return message.replaceAll(`{${key}}`, String(value));
    }, template);
};

const translateMessage = (lang, rawMessage) => {
    if (!rawMessage) {
        return getLabel(lang, Label.UNEXPECTED_ERROR);
    }

    const exactMap = {
        'Image file is required': Label.IMAGE_FILE_REQUIRED,
        GCS_UPLOAD_FAILED: Label.GCS_UPLOAD_FAILED,
        'Access denied.': Label.FORBIDDEN,
        'Access denied. Only Super Admin can perform this action.': Label.ACCESS_DENIED_SUPERADMIN_ONLY,
        'Failed to generate signed URL': Label.SIGNED_URL_GENERATION_FAILED,
        'Failed to extract tyre number': Label.AI_TYRE_EXTRACTION_FAILED,
        'Failed to detect person with logo': Label.AI_LOGO_DETECTION_FAILED,
        'Failed to extract container number': Label.AI_CONTAINER_EXTRACTION_FAILED,
        'Failed to recognize license plate': Label.AI_LICENSE_PLATE_RECOGNITION_FAILED,
        'Failed to check duplicate image': Label.AI_DUPLICATE_IMAGE_CHECK_FAILED,
        'Failed to bulk save folder embeddings': Label.AI_BULK_FOLDER_EMBEDDING_FAILED,
        'Failed to validate vehicle number plate': Label.AI_VEHICLE_VALIDATION_FAILED,
        'Failed to classify document': Label.AI_DOCUMENT_CLASSIFICATION_FAILED,
        'Failed to extract GC details': Label.AI_GC_EXTRACTION_FAILED,
        'Failed to extract contract clauses': Label.AI_CONTRACT_CLAUSE_EXTRACTION_FAILED,
    };

    if (exactMap[rawMessage]) {
        return getLabel(lang, exactMap[rawMessage]);
    }

    const requiredMatch = rawMessage.match(/^(.+?) is required\.?$/i);
    if (requiredMatch) {
        return interpolate(getLabel(lang, Label.FIELD_REQUIRED), {
            field: requiredMatch[1].trim(),
        });
    }

    const missingMatch = rawMessage.match(/^Missing (.+)$/i);
    if (missingMatch) {
        return interpolate(getLabel(lang, Label.FIELD_REQUIRED), {
            field: missingMatch[1].trim(),
        });
    }

    const noProvidedMatch = rawMessage.match(/^No (.+) provided$/i);
    if (noProvidedMatch) {
        return interpolate(getLabel(lang, Label.FIELD_REQUIRED), {
            field: noProvidedMatch[1].trim(),
        });
    }

    const noUploadedMatch = rawMessage.match(/^No (.+) uploaded$/i);
    if (noUploadedMatch) {
        return interpolate(getLabel(lang, Label.FIELD_REQUIRED), {
            field: noUploadedMatch[1].trim(),
        });
    }

    const invalidReferenceMatch = rawMessage.match(/^Invalid (.+?)\.\s+No matching .+ found\.?$/i);
    if (invalidReferenceMatch) {
        return interpolate(getLabel(lang, Label.INVALID_REFERENCE_NOT_FOUND), {
            field: invalidReferenceMatch[1].trim(),
        });
    }

    const parentEntityNotFoundMatch = rawMessage.match(/^Invalid (.+?)\.\s+(.+?) not found\.?$/i);
    if (parentEntityNotFoundMatch) {
        return interpolate(getLabel(lang, Label.PARENT_ENTITY_NOT_FOUND), {
            field: parentEntityNotFoundMatch[1].trim(),
            entity: parentEntityNotFoundMatch[2].trim(),
        });
    }

    const invalidMatch = rawMessage.match(/^Invalid (.+?)\.?$/i);
    if (invalidMatch) {
        return interpolate(getLabel(lang, Label.INVALID_FIELD), {
            field: invalidMatch[1].trim(),
        });
    }

    const notFoundMatch = rawMessage.match(/^(.+?) not found\.?$/i);
    if (notFoundMatch) {
        return interpolate(getLabel(lang, Label.ENTITY_NOT_FOUND), {
            entity: notFoundMatch[1].trim(),
        });
    }

    const noEntityFoundMatch = rawMessage.match(/^No (.+?) found\.?$/i);
    if (noEntityFoundMatch) {
        return interpolate(getLabel(lang, Label.NO_ENTITY_FOUND), {
            entity: noEntityFoundMatch[1].trim(),
        });
    }

    const fileTypeMatch = rawMessage.match(/^Only (.+) are allowed$/i);
    if (fileTypeMatch) {
        return interpolate(getLabel(lang, Label.FILE_TYPE_NOT_ALLOWED), {
            types: fileTypeMatch[1].trim(),
        });
    }

    const underReviewMatch = rawMessage.match(/^(.+?) is under review\.?$/i);
    if (underReviewMatch) {
        return interpolate(getLabel(lang, Label.ENTITY_UNDER_REVIEW), {
            entity: underReviewMatch[1].trim(),
        });
    }

    const alreadyExistsMatch = rawMessage.match(/^This (.+?) already exists and cannot be duplicated\.?$/i);
    if (alreadyExistsMatch) {
        return interpolate(getLabel(lang, Label.ENTITY_ALREADY_EXISTS_CANNOT_DUPLICATE), {
            entity: alreadyExistsMatch[1].trim(),
        });
    }

    const processingFailedMatch = rawMessage.match(/^Error processing (.+?)\.?$/i);
    if (processingFailedMatch) {
        return interpolate(getLabel(lang, Label.PROCESSING_FAILED), {
            entity: processingFailedMatch[1].trim(),
        });
    }

    const successPatterns = [
        { regex: /^(.+?) added successfully\.?$/i, label: Label.ADDED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) updated successfully\.?$/i, label: Label.UPDATED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) saved successfully\.?$/i, label: Label.SAVED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) generated successfully\.?$/i, label: Label.GENERATED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) uploaded successfully\.?$/i, label: Label.UPLOADED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) deleted successfully\.?$/i, label: Label.DELETED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) processed successfully\.?$/i, label: Label.PROCESSED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) verified successfully\.?$/i, label: Label.VERIFIED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) changed successfully\.?$/i, label: Label.CHANGED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) set successfully\.?$/i, label: Label.SET_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) completed successfully\.?$/i, label: Label.COMPLETED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) fetched successfully\.?$/i, label: Label.FETCHED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) retrieved successfully\.?$/i, label: Label.FETCHED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(.+?) completed\.?$/i, label: Label.COMPLETED_SUCCESSFULLY, key: 'entity' },
        { regex: /^(?!.*not\s+found)(.+?) found\.?$/i, label: Label.ENTITY_FOUND, key: 'entity' },
    ];

    for (const pattern of successPatterns) {
        const match = rawMessage.match(pattern.regex);
        if (match) {
            return interpolate(getLabel(lang, pattern.label), {
                [pattern.key]: match[1].trim(),
            });
        }
    }
 
    const responseCodeMatch = rawMessage.match(/^Response code \d+\s*\((.+?)\)$/i);
    if (responseCodeMatch) {
        const text = responseCodeMatch[1].trim();
        return getLabel(lang, text) || text;
    }

    const numericResponseCodeMatch = rawMessage.match(/^Response code (\d+)$/i);
    if (numericResponseCodeMatch) {
        const codeMap = {
            '503': 'Service Unavailable',
            '502': 'Bad Gateway',
            '504': 'Gateway Timeout',
            '500': 'Internal Server Error',
            '404': 'Not Found',
            '429': 'Too Many Requests',
        };
        const mapped = codeMap[numericResponseCodeMatch[1]] || 'Service Unavailable';
        return getLabel(lang, mapped) || mapped;
    }

    return getLabel(lang, rawMessage) || rawMessage;
};

const sendTranslatedJson = (req, res, statusCode, payload = {}) => {
    const lang = req.lang || 'en';
    const responseBody = { ...payload };

    if (typeof responseBody.message === 'string') {
        responseBody.message = translateMessage(lang, responseBody.message);
    }

    return res.status(statusCode).json(responseBody);
};

const normalizeErrorResponse = (lang, err) => {
    if (err instanceof AppError && isPlainObject(err.metadata?.responseBody)) {
        const {
            status: _ignoredStatus,
            message,
            data,
            meta,
            ...rest
        } = err.metadata.responseBody;

        const rawMessage = message || err.message;
        const normalizedBody = {
            status: 'error',
            ...(rawMessage !== undefined ? { message: translateMessage(lang, rawMessage) } : {}),
            ...(meta !== undefined ? { meta } : {}),
        };

        if (data !== undefined && data !== null) {
            if (Object.keys(rest).length === 0) {
                normalizedBody.data = data;
            } else if (isPlainObject(data)) {
                normalizedBody.data = { ...data, ...rest };
            } else {
                normalizedBody.data = { value: data, ...rest };
            }
        } else if (Object.keys(rest).length > 0) {
            normalizedBody.data = rest;
        }

        return {
            statusCode: err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR,
            body: normalizedBody,
        };
    }

    const knownFormatted = formatKnownError(err, lang);
    if (knownFormatted) {
        return {
            statusCode: knownFormatted.statusCode,
            body: {
                status: 'error',
                message: knownFormatted.message,
            },
        };
    }

    let rawMessage = err?.message || 'An unexpected error occurred.';
    const prefixMatch = rawMessage.match(/^\[.*?\]\s*/);
    if (prefixMatch) {
        rawMessage = rawMessage.replace(prefixMatch[0], '').trim();
    }

    return {
        statusCode: err instanceof AppError ? err.statusCode : (err?.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR),
        body: {
            status: 'error',
            message: translateMessage(lang, rawMessage),
        },
    };
};

const sendErrorResponse = (req, res, err) => {
    const lang = req.lang || 'en';
    const { statusCode, body } = normalizeErrorResponse(lang, err);
    return res.status(statusCode).json(body);
};

const normalizeSuccessBody = (payload = {}) => {
    if (!isPlainObject(payload)) {
        return {
            status: 'success',
            data: payload,
        };
    }

    const {
        status: _ignoredStatus,
        message,
        data,
        meta,
        ...rest
    } = payload;

    const responseBody = {
        status: 'success',
        ...(message !== undefined ? { message } : {}),
        ...(meta !== undefined ? { meta } : {}),
    };

    if (data !== undefined) {
        if (Object.keys(rest).length === 0) {
            responseBody.data = data;
        } else if (isPlainObject(data)) {
            responseBody.data = { ...data, ...rest };
        } else {
            responseBody.data = { value: data, ...rest };
        }
    } else if (Object.keys(rest).length > 0) {
        responseBody.data = rest;
    }

    return responseBody;
};

const buildResponse = (statusCode, payload = {}, message) => {
    if (payload === null || payload === undefined) {
        return { statusCode, message };
    }

    if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { statusCode, message, data: payload };
    }

    return {
        statusCode,
        ...payload,
        ...(message !== undefined ? { message } : {}),
    };
};

const ok = (payload = {}, message) => buildResponse(HTTP_STATUS.OK, payload, message);
const created = (payload = {}, message) => buildResponse(HTTP_STATUS.CREATED, payload, message);

module.exports.requestHandler = (func) => {
    if (typeof func !== 'function') {
        throw AppError.internal('Invalid Middleware');
    }

    return async function (req, res, next) {
        const lang = req.lang || 'en';

        try {
            const d = await func(req, res, next);
            if (!d || res.destroyed) {
                return;
            }

            // Raw HTML response for print templates
            if (d && typeof d === 'object' && d.__rawHtml) {
                return res.status(HTTP_STATUS.OK).set('Content-Type', 'text/html; charset=utf-8').send(d.__rawHtml);
            }

            if (typeof d === 'string') {
                return res.status(HTTP_STATUS.OK).json({
                    status: 'success',
                    message: translateMessage(lang, d),
                });
            }

            const statusCode = d?.statusCode || HTTP_STATUS.OK;
            const responseData = d && typeof d === 'object' ? { ...d } : {};
            delete responseData.statusCode;

            const responseBody = normalizeSuccessBody(responseData);

            if (typeof responseBody.message === 'string') {
                responseBody.message = translateMessage(lang, responseBody.message);
            }

            return res.status(statusCode).json(responseBody);
        } catch (err) {
            logger.error({ ...err, status: 'error' });
            return sendErrorResponse(req, res, err);
        }
    };
};

module.exports.translateMessage = translateMessage;
module.exports.sendTranslatedJson = sendTranslatedJson;
module.exports.sendErrorResponse = sendErrorResponse;
module.exports.ok = ok;
module.exports.created = created;
