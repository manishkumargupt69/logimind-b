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

function ensureBoolean(value, fieldName) {
    if (value !== undefined && typeof value !== "boolean") {
        throw AppError.badRequest(`${fieldName} must be a boolean`);
    }
}

function ensureArray(value, fieldName) {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function validateMaintenanceWorkItems(items) {
    ensureArray(items, "maintenanceWorkItems");
    if (!Array.isArray(items)) {
        return;
    }

    items.forEach((item, index) => {
        ensureObject(item, `maintenanceWorkItems[${index}]`);
        ensureNonEmptyString(item.workItemId, `maintenanceWorkItems[${index}].workItemId`);

        if (item.workItemDescription !== undefined && item.workItemDescription !== null && typeof item.workItemDescription !== "string") {
            throw AppError.badRequest(`maintenanceWorkItems[${index}].workItemDescription must be a string`);
        }
        if (item.skillId !== undefined && item.skillId !== null && typeof item.skillId !== "string") {
            throw AppError.badRequest(`maintenanceWorkItems[${index}].skillId must be a string`);
        }
        if (item.labelId !== undefined && item.labelId !== null && typeof item.labelId !== "string") {
            throw AppError.badRequest(`maintenanceWorkItems[${index}].labelId must be a string`);
        }

    });
}

function validateAddMaintenanceWorkGroupPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.workGroupId, "workGroupId");
    ensureBoolean(body.isActive, "isActive");
    validateMaintenanceWorkItems(body.maintenanceWorkItems);
}

function validateUpdateMaintenanceWorkGroupPayload(body) {
    ensureObject(body, "request body");

    if (body.workGroupId !== undefined) {
        ensureNonEmptyString(body.workGroupId, "workGroupId");
    }

    ensureBoolean(body.isActive, "isActive");
    validateMaintenanceWorkItems(body.maintenanceWorkItems);
}

module.exports = {
    validateAddMaintenanceWorkGroupPayload,
    validateUpdateMaintenanceWorkGroupPayload,
};
