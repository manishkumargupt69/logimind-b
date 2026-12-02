const AppError = require("../../../../shared/errors/AppError");

const hasValue = (value) => value !== undefined && value !== null && String(value).trim() !== "";

const requireField = (body, field) => {
    if (!hasValue(body[field])) {
        throw AppError.badRequest(`${field} is required`);
    }
};

const ensureObject = (value, fieldName) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
    }
};

const validateCoordinate = (value, fieldName) => {
    if (!hasValue(value)) return;
    if (Number.isNaN(Number(value))) {
        throw AppError.badRequest(`${fieldName} must be a valid number`);
    }
};

const parseOrmBody = (rawData) => {
    if (rawData && typeof rawData === "object" && !Array.isArray(rawData)) {
        return rawData;
    }

    if (typeof rawData !== "string" || !rawData.trim()) {
        throw AppError.badRequest("data is required");
    }

    try {
        const parsedData = JSON.parse(rawData);
        ensureObject(parsedData, "data");
        return parsedData;
    } catch (error) {
        throw AppError.badRequest("data must be valid JSON");
    }
};

const validateParts = (parts = []) => {
    if (!Array.isArray(parts)) {
        throw AppError.badRequest("parts must be an array");
    }

    parts.forEach((part, index) => {
        if (!hasValue(part.itemGroupId)) {
            throw AppError.badRequest(`parts[${index}].itemGroupId is required`);
        }
        if (!hasValue(part.itemSubGroupId)) {
            throw AppError.badRequest(`parts[${index}].itemSubGroupId is required`);
        }
        if (!hasValue(part.itemId)) {
            throw AppError.badRequest(`parts[${index}].itemId is required`);
        }
        const qtyVal = part.qty !== undefined && part.qty !== null && part.qty !== "" ? part.qty : part.reqQty;
        if (qtyVal === undefined || qtyVal === null || Number(qtyVal) <= 0 || Number.isNaN(Number(qtyVal))) {
            throw AppError.badRequest(`parts[${index}].qty must be greater than zero`);
        }
    });
};

const validateAddOrmPayload = (body = {}) => {
    [
        "ormDate",
        "vehicleId",
        "maintenanceSupervisorId",
        "ormTypeId",
        "workGroupId",    
        "ormNatureId",
        "ormPlace",
        "approxAmount",
    ].forEach((field) => {
        requireField(body, field);
    });

    if (body.submit !== undefined && typeof body.submit !== "boolean") {
        throw AppError.badRequest("submit must be boolean");
    }

    if (body.parts !== undefined) {
        validateParts(body.parts);
    }

    validateCoordinate(body.latitude, "latitude");
    validateCoordinate(body.longitude, "longitude");
    validateVendorAndPaymentFields(body);
};

const validateVendorAndPaymentFields = (body = {}) => {
    if (body.paidByDriver !== undefined && typeof body.paidByDriver !== "boolean" && body.paidByDriver !== "true" && body.paidByDriver !== "false") {
        throw AppError.badRequest("paidByDriver must be a boolean");
    }
    if (body.registeredVendor !== undefined && typeof body.registeredVendor !== "boolean" && body.registeredVendor !== "true" && body.registeredVendor !== "false") {
        throw AppError.badRequest("registeredVendor must be a boolean");
    }
    if (body.paidAmount !== undefined && body.paidAmount !== null && body.paidAmount !== "" && Number.isNaN(Number(body.paidAmount))) {
        throw AppError.badRequest("paidAmount must be a valid number");
    }
};

const validateUpdateOrmPayload = (body = {}) => {
    if (body.submit !== undefined && typeof body.submit !== "boolean") {
        throw AppError.badRequest("submit must be boolean");
    }

    if (body.parts !== undefined) {
        validateParts(body.parts);
    }

    validateCoordinate(body.latitude, "latitude");
    validateCoordinate(body.longitude, "longitude");
    validateVendorAndPaymentFields(body);
};

const validateUpdateRemarkPayload = (body = {}) => {
    if (!hasValue(body.remark)) {
        throw AppError.badRequest("remark is required");
    }
};

module.exports = {
    parseOrmBody,
    validateAddOrmPayload,
    validateUpdateOrmPayload,
    validateUpdateRemarkPayload,
};
