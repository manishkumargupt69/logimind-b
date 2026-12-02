const AppError = require('../../../../shared/errors/AppError');

const parseTicketPayload = (body = {}) => {
    if (!body?.data) return { ...(body || {}) };

    try {
        return JSON.parse(body.data);
    } catch (_) {
        throw AppError.badRequest('Invalid ticket payload JSON');
    }
};

const validateTicketId = (id) => {
    if (!id) {
        throw AppError.badRequest('Ticket id is required');
    }
};

const validateTicketSearchPayload = (body = {}) => {
    if (body.page !== undefined && Number(body.page) < 1) {
        throw AppError.badRequest('page must be greater than 0');
    }

    if (body.limit !== undefined && Number(body.limit) < 1) {
        throw AppError.badRequest('limit must be greater than 0');
    }
};

module.exports = {
    parseTicketPayload,
    validateTicketId,
    validateTicketSearchPayload,
};
