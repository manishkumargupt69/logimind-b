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

function ensureArray(value, fieldName) {
    if (!Array.isArray(value) || !value.length) {
        throw AppError.badRequest(`${fieldName} must be a non-empty array`);
    }
}

function validateCreateGsrnReturnPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.vendorId, "vendorId");
    ensureNonEmptyString(body.branchId, "branchId");
    ensureNonEmptyString(body.returnReason, "returnReason");
    ensureArray(body.returnItems, "returnItems");

    body.returnItems.forEach((item, index) => {
        ensureObject(item, `returnItems[${index}]`);
        ensureNonEmptyString(item.gsrnId, `returnItems[${index}].gsrnId`);
        ensureNonEmptyString(item.gsrnDetailId, `returnItems[${index}].gsrnDetailId`);
        ensureNonEmptyString(item.itemId, `returnItems[${index}].itemId`);
        ensureNonEmptyString(item.itemGroupId, `returnItems[${index}].itemGroupId`);

        const returnQty = Number(item.returnQty);
        if (isNaN(returnQty) || returnQty <= 0) {
            throw AppError.badRequest(`returnItems[${index}].returnQty must be a positive number`);
        }

        if (item.serialNos !== undefined && !Array.isArray(item.serialNos)) {
            throw AppError.badRequest(`returnItems[${index}].serialNos must be an array`);
        }
    });
}

module.exports = {
    validateCreateGsrnReturnPayload
};
