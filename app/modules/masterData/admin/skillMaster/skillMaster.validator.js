const AppError = require("../../../../shared/errors/AppError");

const ensureObject = (value, fieldName) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
    }
};

const ensureArray = (value, fieldName) => {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
};

const ensureNonEmptyString = (value, fieldName) => {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
};

const validateSkillSets = (skillSets, fieldName) => {
    ensureArray(skillSets, fieldName);

    if (!Array.isArray(skillSets)) {
        return;
    }

    skillSets.forEach((item, index) => {
        const itemField = `${fieldName}[${index}]`;

        if (typeof item === "string") {
            ensureNonEmptyString(item, itemField);
            return;
        }

        ensureObject(item, itemField);
        ensureNonEmptyString(item.skillSetId, `${itemField}.skillSetId`);
    });
};

const validateDetails = (details) => {
    ensureArray(details, "details");

    if (!Array.isArray(details)) {
        return;
    }

    details.forEach((detail, index) => {
        const detailField = `details[${index}]`;
        ensureObject(detail, detailField);
        ensureNonEmptyString(detail.workSubGroupId, `${detailField}.workSubGroupId`);

        if (detail.skillDescription !== undefined && detail.skillDescription !== null && typeof detail.skillDescription !== "string") {
            throw AppError.badRequest(`${detailField}.skillDescription must be a string`);
        }

        validateSkillSets(detail.skillSets, `${detailField}.skillSets`);
    });
};

const validateAddSkillMasterPayload = (body) => {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.workGroupId, "workGroupId");
    validateDetails(body.details);
};

const validateUpdateSkillMasterPayload = (body) => {
    ensureObject(body, "request body");

    if (body.workGroupId !== undefined) {
        ensureNonEmptyString(body.workGroupId, "workGroupId");
    }

    validateDetails(body.details);
};

module.exports = {
    validateAddSkillMasterPayload,
    validateUpdateSkillMasterPayload,
};
