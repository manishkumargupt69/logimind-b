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

function validatePrDetails(prDetails) {
    ensureArray(prDetails, "prDetails");
    if (!Array.isArray(prDetails) || !prDetails.length) {
        throw AppError.badRequest("prDetails must be a non-empty array");
    }

    prDetails.forEach((prDetail, index) => {
        ensureObject(prDetail, `prDetails[${index}]`);
        ensureNonEmptyString(prDetail.itemId, `prDetails[${index}].itemId`);
    });
}

function validatePrPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.departmentId, "departmentId");
    ensureNonEmptyString(body.priorityId, "priorityId");
    ensureNonEmptyString(body.requiredBranchId, "requiredBranchId");
    validatePrDetails(body.prDetails);
}

function validateApprovedPrPayload(body) {
    ensureObject(body || {}, "request body");
    ensureArray(body?.items, "items");
}

module.exports = {
    validatePrPayload,
    validateApprovedPrPayload,
};

