const AppError = require("../../../../shared/errors/AppError");

const ALLOWED_COUNT_TYPES = ["FSN_ABC", "ABC", "FSN"];

function validateCountType(countType) {
    if (countType === undefined || countType === null || countType === "") return;
    const normalized = String(countType).trim().toUpperCase();
    if (!ALLOWED_COUNT_TYPES.includes(normalized)) {
        throw AppError.badRequest(`countType must be one of: ${ALLOWED_COUNT_TYPES.join(", ")}`);
    }
}

function validateSubmitCount(body) {
    if (!body || typeof body !== "object") {
        throw AppError.badRequest("Request body must be an object");
    }

    if (!body.locationId || typeof body.locationId !== "string" || !body.locationId.trim()) {
        throw AppError.badRequest("locationId is required");
    }

    if (body.countDate !== undefined && body.countDate !== null && body.countDate !== "") {
        if (isNaN(new Date(body.countDate).getTime())) {
            throw AppError.badRequest("countDate must be a valid date");
        }
    }

    if (body.submit !== undefined && typeof body.submit !== "boolean") {
        throw AppError.badRequest("submit must be a boolean");
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
        throw AppError.badRequest("items must be a non-empty array");
    }

    body.items.forEach((item, index) => {
        if (!item || typeof item !== "object") {
            throw AppError.badRequest(`items[${index}] must be an object`);
        }

        if (!item.itemId || typeof item.itemId !== "string" || !item.itemId.trim()) {
            throw AppError.badRequest(`items[${index}].itemId is required`);
        }

        if (item.countedQty === undefined || item.countedQty === null || isNaN(Number(item.countedQty))) {
            throw AppError.badRequest(`items[${index}].countedQty must be a valid number`);
        }

        if (Number(item.countedQty) < 0) {
            throw AppError.badRequest(`items[${index}].countedQty cannot be negative`);
        }

        if (item.serialNo !== undefined && item.serialNo !== null) {
            if (!Array.isArray(item.serialNo)) {
                throw AppError.badRequest(`items[${index}].serialNo must be an array`);
            }
            const seenSerials = new Set();
            item.serialNo.forEach((sn, snIdx) => {
                if (!sn || typeof sn !== "string" || !sn.trim()) {
                    throw AppError.badRequest(`items[${index}].serialNo[${snIdx}] must be a non-empty string`);
                }
                const normalizedSn = sn.trim();
                if (seenSerials.has(normalizedSn)) {
                    throw AppError.badRequest(`Duplicate serialNo '${normalizedSn}' in items[${index}]`);
                }
                seenSerials.add(normalizedSn);
            });
        }
    });
}

function validateRecalculateClassification(body = {}) {
    if (body && typeof body !== "object") {
        throw AppError.badRequest("Request body must be an object");
    }
    if (body.lookbackDays !== undefined && (isNaN(Number(body.lookbackDays)) || Number(body.lookbackDays) < 1)) {
        throw AppError.badRequest("lookbackDays must be a positive integer");
    }
    if (body.itemIds !== undefined && !Array.isArray(body.itemIds)) {
        throw AppError.badRequest("itemIds must be an array");
    }
}

function validateDueItems(body = {}) {
    if (!body || typeof body !== "object") {
        throw AppError.badRequest("Request body must be an object");
    }
    if (!body.locationId || typeof body.locationId !== "string" || !body.locationId.trim()) {
        throw AppError.badRequest("locationId is required");
    }
    if (body.date !== undefined && body.date !== null && body.date !== "") {
        if (isNaN(new Date(body.date).getTime())) {
            throw AppError.badRequest("date must be a valid date");
        }
    }
}

function validateSearch(body = {}) {
    if (body.countType !== undefined) {
        validateCountType(body.countType);
    }
    if (body.page !== undefined && (isNaN(Number(body.page)) || Number(body.page) < 1)) {
        throw AppError.badRequest("page must be a positive integer");
    }
    if (body.limit !== undefined && (isNaN(Number(body.limit)) || Number(body.limit) < 1)) {
        throw AppError.badRequest("limit must be a positive integer");
    }
}

module.exports = {
    ALLOWED_COUNT_TYPES,
    validateSubmitCount,
    validateRecalculateClassification,
    validateDueItems,
    validateSearch,
};
