const { getLabel } = require('../../../labels/label');
const AppError = require('./AppError');
const logger = require('../logging/winstonLogger')('[CommonErrorHandler]');

const extractMissingArgumentField = (message = '') => {
    const match = message.match(/Argument\s`(\w+)`\sis\smissing/);
    return match ? match[1] : null;
};

function handleError(error, table = 'UnknownTable', functionName = 'UnknownFunction', lang = 'en') {
    let userFriendlyMessage = getLabel(lang, 'UNEXPECTED_ERROR') || 'An unexpected error occurred.';

    if (error.code) {
        switch (error.code) {
            case 'P2002': {
                const fields = error.meta?.target?.join(', ') || 'a unique field';
                const dupMsg = getLabel(lang, 'DUPLICATE_ENTRY') || 'Duplicate entry for {field}.';
                userFriendlyMessage = dupMsg.replace('{field}', fields);
                break;
            }
            case 'P2003': {
                const field = error.meta?.field_name || 'related record';
                userFriendlyMessage =
                    getLabel(lang, 'FOREIGN_KEY_ERROR') ||
                    `Foreign key conflict: ${field}. Ensure you are sending '${field}Id' instead of the object itself.`;
                break;
            }
            case 'P2025': {
                userFriendlyMessage = getLabel(lang, 'RECORD_NOT_FOUND') || 'Record not found.';
                break;
            }
            default:
                userFriendlyMessage = `Prisma error: ${error.message}`;
        }
    } else if (error.message?.includes('Argument') && error.message?.includes('is missing')) {
        const field = extractMissingArgumentField(error.message);
        const normalizedField = field || 'Field';
        const isLikelyRelationField = normalizedField.endsWith('Id');

        userFriendlyMessage = isLikelyRelationField
            ? (
                getLabel(lang, 'MISSING_RELATION') ||
                `Missing required relation: '${normalizedField}'. Make sure you are sending '${normalizedField}' correctly.`
            )
            : `${normalizedField} is required`;
    } else if (error.message?.includes('Invalid value for argument')) {
        const match = error.message.match(/Invalid value for argument `(\w+)`/);
        const field = match ? match[1] : 'a field';
        userFriendlyMessage =
            getLabel(lang, 'INVALID_VALUE') ||
            `Invalid value provided for '${field}'. Please check your input.`;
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

    throw new AppError(`[${functionName} - ${table}] ${userFriendlyMessage}`, error.statusCode || 500, {
        originalError: error,
        table,
        functionName,
    });
}

module.exports = handleError;


