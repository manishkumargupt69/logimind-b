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

function ensureOptionalNonEmptyString(value, fieldName) {
    if (value === undefined || value === null || value === "") {
        return;
    }

    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} must be a non-empty string`);
    }
}

function ensureValidDate(value, fieldName) {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
}

function ensureOptionalNumber(value, fieldName) {
    if (value === undefined || value === null || value === "") {
        return;
    }

    if (!Number.isFinite(Number(value))) {
        throw AppError.badRequest(`${fieldName} must be a valid number`);
    }
}

function ensureArray(value, fieldName) {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function ensureNonEmptyStringArray(value, fieldName) {
    if (!Array.isArray(value) || value.length === 0) {
        throw AppError.badRequest(`${fieldName} must be a non-empty array`);
    }

    value.forEach((item, index) => {
        ensureNonEmptyString(item, `${fieldName}[${index}]`);
    });
}

function validateBookingServiceSubServices(bookingServices) {
    ensureArray(bookingServices, "BookingService");

    if (!Array.isArray(bookingServices)) {
        return;
    }

    bookingServices.forEach((serviceItem, index) => {
        ensureObject(serviceItem, `BookingService[${index}]`);
        ensureNonEmptyString(serviceItem.subServiceId, `BookingService[${index}].subServiceId`);
    });
}

function parseBookingBody(rawData) {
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
}

function validateBookingMutationPayload(bookingPayload) {
    ensureObject(bookingPayload, "data");

    if (!bookingPayload.customerId) {
        throw AppError.badRequest("customerId is required");
    }

    if (!bookingPayload.brDateTime && bookingPayload.pickupDateTime) {
        bookingPayload.brDateTime = bookingPayload.pickupDateTime;
    }
    if (bookingPayload.brDateTime) {
        ensureValidDate(bookingPayload.brDateTime, "brDateTime");
    }
    ensureArray(bookingPayload.charge, "charge");
    ensureArray(bookingPayload.instructions, "instructions");
    ensureArray(bookingPayload.shipmentDetails, "shipmentDetails");
    ensureArray(bookingPayload.invoice, "invoice");
    ensureNonEmptyStringArray(bookingPayload.transportSubService, "transportSubService");
    validateBookingServiceSubServices(bookingPayload.BookingService);
    ensureOptionalNonEmptyString(bookingPayload.vehicleType, "vehicleType");
    ensureOptionalNonEmptyString(bookingPayload.vehicleTypeId, "vehicleTypeId");
}

function validateConfirmBookingPayload(confirmPayload, pathId) {
    ensureObject(confirmPayload, "request body");
    if (confirmPayload.ids !== undefined) {
        ensureNonEmptyStringArray(confirmPayload.ids, "ids");
    } else if (!pathId && !confirmPayload.id) {
        throw AppError.badRequest("ids must be a non-empty array");
    }
}

function validateContractRatePayload(filters) {
    ensureObject(filters, "request body");
    ensureNonEmptyString(filters.customerId, "customerId");
    ensureNonEmptyString(filters.fromGeoName, "fromGeoName");
    ensureNonEmptyString(filters.toGeoName, "toGeoName");
    ensureValidDate(filters.date, "date");
    ensureOptionalNumber(filters.weight, "weight");
    ensureOptionalNumber(filters.totalWeight, "totalWeight");
    ensureOptionalNumber(filters.volume, "volume");
    ensureOptionalNumber(filters.totalVolume, "totalVolume");
    ensureOptionalNumber(filters.volumetricWeight, "volumetricWeight");
    ensureOptionalNumber(filters.totalVolumetricWeight, "totalVolumetricWeight");
    ensureOptionalNumber(filters.chargeableWeight, "chargeableWeight");
    ensureOptionalNumber(filters.distance, "distance");
    ensureOptionalNumber(filters.km, "km");
    ensureOptionalNumber(filters.quantity, "quantity");
    ensureOptionalNumber(filters.qty, "qty");
    ensureOptionalNonEmptyString(filters.weightUom, "weightUom");
    ensureOptionalNonEmptyString(filters.totalWeightUom, "totalWeightUom");
    ensureOptionalNonEmptyString(filters.volumeUom, "volumeUom");
    ensureOptionalNonEmptyString(filters.totalVolumeUom, "totalVolumeUom");
    ensureOptionalNonEmptyString(filters.distanceUom, "distanceUom");
    ensureOptionalNonEmptyString(filters.kmUom, "kmUom");
    ensureOptionalNonEmptyString(filters.rateBasisUom, "rateBasisUom");

    if (!Array.isArray(filters.serviceSubServiceIds) || !filters.serviceSubServiceIds.length) {
        throw AppError.badRequest("serviceSubServiceIds must be a non-empty array");
    }

    filters.serviceSubServiceIds.forEach((serviceItem, index) => {
        ensureObject(serviceItem, `serviceSubServiceIds[${index}]`);
        ensureNonEmptyString(serviceItem.serviceId, `serviceId is required at index ${index}`);
        ensureNonEmptyString(serviceItem.subServiceId, `subServiceId is required at index ${index}`);
    });
}

module.exports = {
    parseBookingBody,
    validateBookingMutationPayload,
    validateConfirmBookingPayload,
    validateContractRatePayload,
};

