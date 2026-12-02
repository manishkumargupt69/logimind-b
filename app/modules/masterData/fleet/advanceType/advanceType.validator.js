const AppError = require("../../../../shared/errors/AppError");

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

function ensureOptionalString(value, fieldName) {
    if (value !== undefined && value !== null && typeof value !== "string") {
        throw AppError.badRequest(`${fieldName} must be a string`);
    }
}

function validateAddAdvanceTypePayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.advanceTypeId, "advanceTypeId");
    ensureOptionalString(body.description, "description");
}

function validateUpdateAdvanceTypePayload(body) {
    ensureObject(body, "request body");

    if (body.advanceTypeId !== undefined) {
        ensureNonEmptyString(body.advanceTypeId, "advanceTypeId");
    }

    ensureOptionalString(body.description, "description");
}

module.exports = {
    validateAddAdvanceTypePayload,
    validateUpdateAdvanceTypePayload,
};
