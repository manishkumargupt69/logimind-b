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

function ensureValidDate(value, fieldName) {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
}

function validateSkillMatrix(skillMatrix) {
    ensureArray(skillMatrix, "skillMatrix");
    if (!Array.isArray(skillMatrix)) {
        return;
    }

    skillMatrix.forEach((item, index) => {
        ensureObject(item, `skillMatrix[${index}]`);
        ensureNonEmptyString(item.workSubGroupId, `skillMatrix[${index}].workSubGroupId`);
        ensureNonEmptyString(item.skillLevelId, `skillMatrix[${index}].skillLevelId`);
        ensureValidDate(item.fromDate, `skillMatrix[${index}].fromDate`);

        if (item.toDate !== undefined && item.toDate !== null && item.toDate !== "") {
            ensureValidDate(item.toDate, `skillMatrix[${index}].toDate`);
        }
    });
}

function validateAddMechanicMasterPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.name, "name");

    if (body.phone !== undefined) {
        ensureNonEmptyString(body.phone, "phone");
    }

    ensureBoolean(body.isActive, "isActive");
    validateSkillMatrix(body.skillMatrix);
}

function validateUpdateMechanicMasterPayload(body) {
    ensureObject(body, "request body");

    if (body.employeeId !== undefined) {
        ensureNonEmptyString(body.employeeId, "employeeId");
    }
    if (body.name !== undefined) {
        ensureNonEmptyString(body.name, "name");
    }
    if (body.phone !== undefined) {
        ensureNonEmptyString(body.phone, "phone");
    }

    ensureBoolean(body.isActive, "isActive");
    validateSkillMatrix(body.skillMatrix);
}

module.exports = {
    validateAddMechanicMasterPayload,
    validateUpdateMechanicMasterPayload,
};
