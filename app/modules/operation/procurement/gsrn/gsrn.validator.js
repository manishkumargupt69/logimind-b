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

function validateGsrnDetails(gsrnDetails) {
    ensureArray(gsrnDetails, "gsrnDetails");
    if (!Array.isArray(gsrnDetails) || !gsrnDetails.length) {
        throw AppError.badRequest("gsrnDetails must be a non-empty array");
    }

    gsrnDetails.forEach((gsrnDetail, index) => {
        ensureObject(gsrnDetail, `gsrnDetails[${index}]`);
        ensureNonEmptyString(gsrnDetail.itemId, `gsrnDetails[${index}].itemId`);
    });
}

function validateGsrnPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.vendorId, "vendorId");
    ensureNonEmptyString(body.branchId, "branchId");
    ensureNonEmptyString(body.storeId, "storeId");
    validateGsrnDetails(body.gsrnDetails);
}

function validateIssueItemPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.itemId, "itemId");
    ensureNonEmptyString(body.locationId, "locationId");
    if (typeof body.qtyToIssue !== "number" || body.qtyToIssue <= 0) {
        throw AppError.badRequest("qtyToIssue must be a positive number");
    }
}

module.exports = {
    validateGsrnPayload,
    validateIssueItemPayload,
};

