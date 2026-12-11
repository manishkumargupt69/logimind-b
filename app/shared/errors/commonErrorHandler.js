const { getLabel } = require('../../../labels/label');
const AppError = require('./AppError');
const logger = require('../logging/winstonLogger')('[CommonErrorHandler]');

const extractMissingArgumentField = (message = '') => {
    const match = message.match(/Argument\s`(\w+)`\sis\smissing/);
    return match ? match[1] : null;
};

const extractPrismaField = (error = {}) => {
    if (Array.isArray(error.meta?.target) && error.meta.target.length > 0) {
        return error.meta.target.join(', ');
    }
    if (typeof error.meta?.target === 'string' && error.meta.target.trim()) {
        return error.meta.target.replace(/[`'"]/g, '').trim();
    }
    if (typeof error.meta?.column === 'string' && error.meta.column.trim()) {
        return error.meta.column.replace(/[`'"]/g, '').trim();
    }
    if (typeof error.meta?.field_name === 'string' && error.meta.field_name.trim()) {
        return error.meta.field_name.replace(/[`'"]/g, '').trim();
    }
    const match = String(error.message || '').match(/Unique constraint failed on the (?:fields|constraint):?\s*\(([^)]+)\)/i);
    if (match && match[1]) {
        return match[1].replace(/[`'"]/g, '').trim();
    }
    return null;
};

const extractLastPrismaLine = (message = '') => {
    const lines = String(message)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    return lines[lines.length - 1] || 'Database operation failed.';
};

const formatPrismaError = (error, lang = 'en') => {
    if (!error) return null;

    const isPrismaError = Boolean(
        (typeof error.code === 'string' && /^P\d{4}$/.test(error.code)) ||
        (typeof error.name === 'string' && error.name.startsWith('PrismaClient')) ||
        (typeof error.message === 'string' && error.message.includes('invocation in'))
    );

    if (!isPrismaError) return null;

    if (typeof error.code === 'string' && error.code.startsWith('P1')) {
        return {
            statusCode: error.statusCode || 503,
            message: 'Database connection error. Please try again later.',
        };
    }

    switch (error.code) {
        case 'P2000': {
            const field = extractPrismaField(error) || 'field';
            return {
                statusCode: error.statusCode || 400,
                message: `Input value is too long for ${field}.`,
            };
        }
        case 'P2001':
        case 'P2015':
        case 'P2018':
        case 'P2025':
            return {
                statusCode: error.statusCode || 404,
                message: getLabel(lang, 'RECORD_NOT_FOUND') || 'Record not found.',
            };
        case 'P2002': {
            const fields = extractPrismaField(error) || 'a unique field';
            const dupMsg = getLabel(lang, 'DUPLICATE_ENTRY') || 'Duplicate entry for {field}.';
            return {
                statusCode: error.statusCode || 409,
                message: dupMsg.replace('{field}', fields),
            };
        }
        case 'P2003': {
            const field = extractPrismaField(error) || 'related record';
            return {
                statusCode: error.statusCode || 400,
                message:
                    getLabel(lang, 'FOREIGN_KEY_ERROR') ||
                    `Foreign key conflict: ${field}. Ensure you are sending '${field}Id' instead of the object itself.`,
            };
        }
        case 'P2004':
            return {
                statusCode: error.statusCode || 400,
                message: 'Database constraint validation failed.',
            };
        case 'P2011': {
            const field = extractPrismaField(error) || 'Required field';
            return {
                statusCode: error.statusCode || 400,
                message: `${field} cannot be null.`,
            };
        }
        case 'P2012': {
            const field = extractPrismaField(error) || 'required field';
            return {
                statusCode: error.statusCode || 400,
                message: `Missing required value for ${field}.`,
            };
        }
        case 'P2014':
            return {
                statusCode: error.statusCode || 400,
                message: 'Required relation violation. Please verify linked records.',
            };
        case 'P2020':
        case 'P2033':
            return {
                statusCode: error.statusCode || 400,
                message: 'Numeric value is out of allowed range.',
            };
        case 'P2021':
        case 'P2022':
            return {
                statusCode: error.statusCode || 500,
                message: 'Database schema mismatch. Please contact support.',
            };
        case 'P2023':
            return {
                statusCode: error.statusCode || 400,
                message: 'Invalid identifier or data format.',
            };
        case 'P2024':
            return {
                statusCode: error.statusCode || 503,
                message: 'Database is busy. Please try again in a moment.',
            };
        case 'P2028':
            return {
                statusCode: error.statusCode || 504,
                message: 'Request timed out while processing database transaction. Please try again.',
            };
    }

    if (error.message?.includes('Argument') && error.message?.includes('is missing')) {
        const field = extractMissingArgumentField(error.message);
        const normalizedField = field || 'Field';
        const isLikelyRelationField = normalizedField.endsWith('Id');
        return {
            statusCode: error.statusCode || 400,
            message: isLikelyRelationField
                ? (
                    getLabel(lang, 'MISSING_RELATION') ||
                    `Missing required relation: '${normalizedField}'. Make sure you are sending '${normalizedField}' correctly.`
                )
                : `${normalizedField} is required`,
        };
    }

    if (error.message?.includes('Invalid value for argument')) {
        const match = error.message.match(/Invalid value for argument `(\w+)`/);
        const field = match ? match[1] : 'a field';
        return {
            statusCode: error.statusCode || 400,
            message:
                getLabel(lang, 'INVALID_VALUE') ||
                `Invalid value provided for '${field}'. Please check your input.`,
        };
    }

    return {
        statusCode: error.statusCode || (error.name === 'PrismaClientValidationError' ? 400 : 500),
        message: extractLastPrismaLine(error.message),
    };
};

const formatKnownError = (error, lang = 'en') => {
    if (!error) return null;

    const prismaFormatted = formatPrismaError(error, lang);
    if (prismaFormatted) return prismaFormatted;

    if (error.name === 'MulterError') {
        const multerMessages = {
            LIMIT_FILE_SIZE: 'Uploaded file exceeds the maximum allowed size.',
            LIMIT_FILE_COUNT: 'Too many files uploaded.',
            LIMIT_UNEXPECTED_FILE: `Unexpected file field${error.field ? `: ${error.field}` : ''}.`,
            LIMIT_PART_COUNT: 'Too many form parts in upload.',
            LIMIT_FIELD_KEY: 'Upload field name is too long.',
            LIMIT_FIELD_VALUE: 'Upload field value is too long.',
            LIMIT_FIELD_COUNT: 'Too many form fields in upload.',
        };
        return {
            statusCode: 400,
            message: multerMessages[error.code] || error.message || 'File upload failed.',
        };
    }

    if (error.name === 'TokenExpiredError') {
        return { statusCode: 401, message: 'Session expired. Please log in again.' };
    }

    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
        return { statusCode: 401, message: 'Invalid authentication token.' };
    }

    if (error.type === 'entity.parse.failed' || (error instanceof SyntaxError && error.status === 400 && 'body' in error)) {
        return { statusCode: 400, message: 'Invalid JSON request payload.' };
    }

    if (error.type === 'entity.too.large' || error.status === 413) {
        return { statusCode: 413, message: 'Request payload is too large.' };
    }

    if (error.isAxiosError) {
        const upstreamMessage =
            error.response?.data?.message ||
            error.response?.data?.error ||
            error.message ||
            'External service request failed.';
        return {
            statusCode: error.response?.status || 502,
            message: typeof upstreamMessage === 'string' ? upstreamMessage : 'External service request failed.',
        };
    }

    return null;
};

function handleError(error, table = 'UnknownTable', functionName = 'UnknownFunction', lang = 'en') {
    let userFriendlyMessage = getLabel(lang, 'UNEXPECTED_ERROR') || 'An unexpected error occurred.';
    let statusCode = error.statusCode || 500;

    const knownFormatted = formatKnownError(error, lang);
    if (knownFormatted) {
        userFriendlyMessage = knownFormatted.message;
        statusCode = knownFormatted.statusCode;
    } else if (!error.code && error.message && !error.message.includes('Prisma')) {
        let cleanMsg = error.message;
        const responseCodeMatch = cleanMsg.match(/^Response code \d+\s*\((.+?)\)$/i);
        if (responseCodeMatch) {
            cleanMsg = responseCodeMatch[1].trim();
        } else if (/^Response code 503$/i.test(cleanMsg)) {
            cleanMsg = 'Service Unavailable';
        }
        userFriendlyMessage = getLabel(lang, cleanMsg) || cleanMsg;
    } else if (error instanceof TypeError) {
        userFriendlyMessage = `Type error: ${error.message}`;
    } else if (error instanceof ReferenceError) {
        userFriendlyMessage = `Reference error: ${error.message}`;
    } else if (error instanceof SyntaxError) {
        userFriendlyMessage = `Syntax error: ${error.message}`;
    } else if (error instanceof RangeError) {
        userFriendlyMessage = `Range error: ${error.message}`;
    }

    logger.error(`[${functionName} - ${table}] ${error.message}`);

    throw new AppError(`[${functionName} - ${table}] ${userFriendlyMessage}`, statusCode, {
        originalError: error,
        table,
        functionName,
    });
}

module.exports = handleError;
module.exports.formatPrismaError = formatPrismaError;
module.exports.formatKnownError = formatKnownError;


