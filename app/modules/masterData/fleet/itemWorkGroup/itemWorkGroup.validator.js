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

function ensureOptionalBoolean(value, fieldName) {
    if (value !== undefined && typeof value !== "boolean") {
        throw AppError.badRequest(`${fieldName} must be a boolean`);
    }
}

function validateAddItemWorkGroupPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.itemWorkGroupId, "itemWorkGroupId");
    ensureOptionalString(body.description, "description");
    ensureOptionalBoolean(body.isActive, "isActive");
}

function validateUpdateItemWorkGroupPayload(body) {
    ensureObject(body, "request body");

    if (body.itemWorkGroupId !== undefined) {
        ensureNonEmptyString(body.itemWorkGroupId, "itemWorkGroupId");
    }

    ensureOptionalString(body.description, "description");
    ensureOptionalBoolean(body.isActive, "isActive");
}

module.exports = {
    validateAddItemWorkGroupPayload,
    validateUpdateItemWorkGroupPayload,
};
