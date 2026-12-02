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

function validatePoDetails(poDetails) {
    ensureArray(poDetails, "PODetails");
    if (!Array.isArray(poDetails) || !poDetails.length) {
        throw AppError.badRequest("PODetails must be a non-empty array");
    }

    poDetails.forEach((poDetail, index) => {
        ensureObject(poDetail, `PODetails[${index}]`);
        ensureNonEmptyString(poDetail.itemId, `PODetails[${index}].itemId`);
    });
}

function validatePoPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.branchId, "branchId");
    validatePoDetails(body.PODetails);

    if (body.rfqId) {
        body.PODetails.forEach((poDetail, index) => {
            ensureNonEmptyString(poDetail.vendorId, `PODetails[${index}].vendorId`);
        });
        return;
    }

    ensureNonEmptyString(body.vendorId, "vendorId");
}

module.exports = {
    validatePoPayload,
};

