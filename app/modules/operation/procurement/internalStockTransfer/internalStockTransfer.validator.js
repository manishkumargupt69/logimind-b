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

function ensureValidDate(value, fieldName) {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
}

function ensureArray(value, fieldName) {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function validateLineItems(lines, fieldName) {
    ensureArray(lines, fieldName);
    if (!Array.isArray(lines) || !lines.length) {
        throw AppError.badRequest(`${fieldName} must be a non-empty array`);
    }

    lines.forEach((lineItem, index) => {
        ensureObject(lineItem, `${fieldName}[${index}]`);
        if (lineItem.itemId !== undefined) {
            ensureNonEmptyString(lineItem.itemId, `${fieldName}[${index}].itemId`);
        }
    });
}

function validateAddIstnPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.fromLocationId, "fromLocationId");
    ensureNonEmptyString(body.toLocationId, "toLocationId");
    ensureValidDate(body.stockTransferDate, "stockTransferDate");
    validateLineItems(body.lines, "lines");
}

function validateUpdateIstnPayload(body) {
    ensureObject(body, "request body");
    if (body.stockTransferDate !== undefined) {
        ensureValidDate(body.stockTransferDate, "stockTransferDate");
    }
    if (body.lines !== undefined) {
        validateLineItems(body.lines, "lines");
    }
}

function validateDispatchIstnPayload(body) {
    ensureObject(body, "request body");
    ensureValidDate(body.dispatchDate, "dispatchDate");
    validateLineItems(body.lines, "lines");
}

function validateReceiveIstnPayload(body) {
    ensureObject(body, "request body");
    ensureValidDate(body.receiveDate, "receiveDate");
    validateLineItems(body.lines, "lines");
}

function validatePickIstnPayload(body) {
    ensureObject(body, "request body");
    if (body.pickDate !== undefined) {
        ensureValidDate(body.pickDate, "pickDate");
    }
    validateLineItems(body.lines, "lines");
}

function validatePackIstnPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.ghuId, "ghuId");
    if (body.packDate !== undefined) {
        ensureValidDate(body.packDate, "packDate");
    }
    if (body.ghuSerialNo !== undefined && body.ghuSerialNo !== null && typeof body.ghuSerialNo !== "string") {
        throw AppError.badRequest("ghuSerialNo must be a string");
    }
    validateLineItems(body.lines, "lines");
}

module.exports = {
    validateAddIstnPayload,
    validateUpdateIstnPayload,
    validateDispatchIstnPayload,
    validateReceiveIstnPayload,
    validatePickIstnPayload,
    validatePackIstnPayload,
};

