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

function ensureOptionalArray(value, fieldName) {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function validateResponseItems(responseItems) {
    ensureOptionalArray(responseItems, "response");
    if (!Array.isArray(responseItems)) {
        return;
    }

    for (const responseItem of responseItems) {
        ensureObject(responseItem, "response item");

        if (responseItem.price !== undefined && typeof responseItem.price !== "number") {
            throw AppError.badRequest("response price must be a number");
        }

        ensureOptionalArray(responseItem.handlerInfo, "handlerInfo");
        ensureOptionalArray(responseItem.equipmentInfo, "equipmentInfo");
    }
}

function validateBidResponsePayload(body) {
    ensureObject(body, "request body");

    if (body.interested !== undefined && typeof body.interested !== "boolean") {
        throw AppError.badRequest("interested must be a boolean");
    }

    if (body.price !== undefined && typeof body.price !== "number") {
        throw AppError.badRequest("price must be a number");
    }

    validateResponseItems(body.response);
}

function validateSupplierSelectionItems(selectionItems, fieldName) {
    ensureOptionalArray(selectionItems, fieldName);
    if (!Array.isArray(selectionItems)) {
        return;
    }

    for (const selectionItem of selectionItems) {
        ensureObject(selectionItem, `${fieldName} item`);
        ensureNonEmptyString(selectionItem.bidSupplierId, `${fieldName} bidSupplierId`);

        if (!Array.isArray(selectionItem.detailIds) || !selectionItem.detailIds.length) {
            throw AppError.badRequest(`${fieldName} detailIds must be a non-empty array`);
        }
    }
}

function validateSelectSuppliersPayload(body) {
    ensureObject(body, "request body");

    const hasVehicleSelection = Boolean(body.vehicle?.bidSupplierId);
    const hasHandlerSelection = Array.isArray(body.handler) && body.handler.length > 0;
    const hasEquipmentSelection = Array.isArray(body.equipment) && body.equipment.length > 0;

    if (!hasVehicleSelection && !hasHandlerSelection && !hasEquipmentSelection) {
        throw AppError.badRequest("At least one supplier selection is required");
    }

    if (body.vehicle !== undefined) {
        ensureObject(body.vehicle, "vehicle");
        ensureNonEmptyString(body.vehicle.bidSupplierId, "vehicle bidSupplierId");
    }

    validateSupplierSelectionItems(body.handler, "handler");
    validateSupplierSelectionItems(body.equipment, "equipment");
}

function validateRespondedFilter(responded) {
    if (responded !== undefined && typeof responded !== "boolean") {
        throw AppError.badRequest("responded must be a boolean");
    }
}

module.exports = {
    validateBidResponsePayload,
    validateSelectSuppliersPayload,
    validateRespondedFilter,
};

