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

function ensureNumber(value, fieldName) {
    if (value !== undefined && value !== null && typeof value !== "number") {
        throw AppError.badRequest(`${fieldName} must be a number`);
    }
}

function ensureInteger(value, fieldName) {
    if (value !== undefined && value !== null && !Number.isInteger(value)) {
        throw AppError.badRequest(`${fieldName} must be an integer`);
    }
}

function validateDetails(details) {
    ensureArray(details, "details");
    if (!Array.isArray(details)) {
        return;
    }

    details.forEach((item, index) => {
        ensureObject(item, `details[${index}]`);
        ensureNonEmptyString(item.workGroupId, `details[${index}].workGroupId`);
        ensureNonEmptyString(item.workItemId, `details[${index}].workItemId`);
        ensureNumber(item.everyRunKm, `details[${index}].everyRunKm`);
        ensureInteger(item.periodDays, `details[${index}].periodDays`);
        ensureBoolean(item.mandatory, `details[${index}].mandatory`);

        if (item.everyRunKm === undefined && item.periodDays === undefined) {
            throw AppError.badRequest(`details[${index}] must have either everyRunKm or periodDays`);
        }
    });
}

function validateAddPMScheduleHeaderPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.makeId, "makeId");

    if (body.modelId !== undefined) {
        ensureNonEmptyString(body.modelId, "modelId");
    }

    validateDetails(body.details);
}

function validateUpdatePMScheduleHeaderPayload(body) {
    ensureObject(body, "request body");

    if (body.makeId !== undefined) {
        ensureNonEmptyString(body.makeId, "makeId");
    }
    if (body.modelId !== undefined) {
        ensureNonEmptyString(body.modelId, "modelId");
    }
    validateDetails(body.details);
}

module.exports = {
    validateAddPMScheduleHeaderPayload,
    validateUpdatePMScheduleHeaderPayload,
};
