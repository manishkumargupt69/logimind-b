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

function validateAddItemWorkSubGroupPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.itemWorkGroupMasterId, "itemWorkGroupMasterId");
    ensureNonEmptyString(body.itemWorkSubGroupId, "itemWorkSubGroupId");
    ensureOptionalString(body.description, "description");
    ensureOptionalBoolean(body.isActive, "isActive");
}

function validateUpdateItemWorkSubGroupPayload(body) {
    ensureObject(body, "request body");

    if (body.itemWorkGroupMasterId !== undefined) {
        ensureNonEmptyString(body.itemWorkGroupMasterId, "itemWorkGroupMasterId");
    }
    if (body.itemWorkSubGroupId !== undefined) {
        ensureNonEmptyString(body.itemWorkSubGroupId, "itemWorkSubGroupId");
    }

    ensureOptionalString(body.description, "description");
    ensureOptionalBoolean(body.isActive, "isActive");
}

module.exports = {
    validateAddItemWorkSubGroupPayload,
    validateUpdateItemWorkSubGroupPayload,
};
