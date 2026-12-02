const AppError = require("../../../../shared/errors/AppError");

const isPlainObject = (value) => value && typeof value === "object" && !Array.isArray(value);

function ensureObject(value, fieldName) {
    if (!isPlainObject(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
    }
}

function ensureNonEmptyString(value, fieldName) {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
}

function ensureValidResponses(value) {
    const validObject = isPlainObject(value) && Object.keys(value).length > 0;
    const validArray = Array.isArray(value) && value.length > 0;

    if (!validObject && !validArray) {
        throw AppError.badRequest("responses must be a non-empty object or array");
    }
}

function validateSubmitQuestionaryResponse(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.questionaryConfigId, "questionaryConfigId");

    const responses = body.responses ?? body.response ?? body.answers;
    ensureValidResponses(responses);

    const notifyViaProvided = typeof body.notifyVia === "string" && body.notifyVia.trim().length > 0;

    if (notifyViaProvided
        && (typeof body.subjectKey !== "string" || !body.subjectKey.trim())) {
        throw AppError.badRequest("subjectKey is required when notification channel is enabled");
    }
}

function validateSearchPayload(body = {}) {
    if (body && !isPlainObject(body)) {
        throw AppError.badRequest("request body must be an object");
    }
}

module.exports = {
    validateSubmitQuestionaryResponse,
    validateSearchPayload,
};
