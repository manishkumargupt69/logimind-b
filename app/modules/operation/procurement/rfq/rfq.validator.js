const AppError = require('../../../../shared/errors/AppError');

function ensureObject(value, fieldName) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
    }
}

function ensureNonEmptyString(value, fieldName) {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
}

function ensureArray(value, fieldName) {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function validateRfqItems(rfqItems) {
    ensureArray(rfqItems, "rfqItem");
    if (!Array.isArray(rfqItems) || !rfqItems.length) {
        throw AppError.badRequest("rfqItem must be a non-empty array");
    }
}

function validateRfqPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.departmentId, "departmentId");
    ensureNonEmptyString(body.itemGroupId, "itemGroupId");
    validateRfqItems(body.rfqItem);
}

function validateSendVendorPayload(body) {
    ensureObject(body, "request body");
    ensureArray(body.vendorIds, "vendorIds");
    if (!Array.isArray(body.vendorIds) || !body.vendorIds.length) {
        throw AppError.badRequest("vendorIds must be a non-empty array");
    }
}

function validateVendorShowInterestPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.vendorId, "vendorId");
    ensureArray(body.responseParty, "responseParty");
}

module.exports = {
    validateRfqPayload,
    validateSendVendorPayload,
    validateVendorShowInterestPayload,
};

