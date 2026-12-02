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

function ensureOptionalBoolean(value, fieldName) {
    if (value !== undefined && typeof value !== "boolean") {
        throw AppError.badRequest(`${fieldName} must be a boolean`);
    }
}

function ensureOptionalNonNegativeInteger(value, fieldName) {
    if (value === undefined) {
        return;
    }

    if (!Number.isInteger(value) || value < 0) {
        throw AppError.badRequest(`${fieldName} must be a non-negative integer`);
    }
}

function validateTripAdvanceFlags(body) {
    ensureOptionalBoolean(body.previousTripAdvance, "previousTripAdvance");
    ensureOptionalBoolean(body.nextTripAdv, "nextTripAdv");

    if (body.previousTripAdvance === true && body.nextTripAdv === true) {
        throw AppError.badRequest("Advance can go on either previous trip or next trip, not both");
    }
}

function validateAddSubAdvanceTypePayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.advanceTypeId, "advanceTypeId");
    ensureNonEmptyString(body.subAdvType, "subAdvType");
    ensureOptionalBoolean(body.withoutTripAllow, "withoutTripAllow");
    ensureOptionalBoolean(body.budgeted, "budgeted");
    ensureOptionalNonNegativeInteger(body.perDayApproveLimit, "perDayApproveLimit");
    validateTripAdvanceFlags(body);
}

function validateUpdateSubAdvanceTypePayload(body) {
    ensureObject(body, "request body");

    if (body.advanceTypeId !== undefined) {
        ensureNonEmptyString(body.advanceTypeId, "advanceTypeId");
    }
    if (body.subAdvType !== undefined) {
        ensureNonEmptyString(body.subAdvType, "subAdvType");
    }

    ensureOptionalBoolean(body.withoutTripAllow, "withoutTripAllow");
    ensureOptionalBoolean(body.budgeted, "budgeted");
    ensureOptionalNonNegativeInteger(body.perDayApproveLimit, "perDayApproveLimit");
    validateTripAdvanceFlags(body);
}

module.exports = {
    validateAddSubAdvanceTypePayload,
    validateUpdateSubAdvanceTypePayload,
};
