const AppError = require("../../../../shared/errors/AppError");

function ensureObject(value, fieldName) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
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

function ensureNonEmptyString(value, fieldName) {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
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

function findDuplicates(values = []) {
    const seen = new Set();
    const duplicates = new Set();

    for (const value of values) {
        if (seen.has(value)) duplicates.add(value);
        else seen.add(value);
    }

    return [...duplicates];
}

function validateShipmentDetailSerials(shipmentDetails) {
    ensureArray(shipmentDetails, "shipmentDetails");

    if (!Array.isArray(shipmentDetails)) {
        return;
    }

    shipmentDetails.forEach((item, index) => {
        ensureObject(item, `shipmentDetails[${index}]`);

        if (item.serialNo !== undefined) {
            ensureArray(item.serialNo, `shipmentDetails[${index}].serialNo`);

            const serialNo = item.serialNo
                .map((serial) => String(serial || "").trim())
                .filter(Boolean);

            if (serialNo.length && serialNo.length !== Number(item.quantity || 0)) {
                throw AppError.badRequest(`Serial count mismatch for ${item.ghuCode || item.ghuid}`);
            }

            const duplicates = findDuplicates(serialNo);
            if (duplicates.length) {
                throw AppError.badRequest(`Duplicate serial(s) for ${item.ghuCode || item.ghuid}: ${duplicates.join(", ")}`);
            }
        }

        const labelSerialRaw = item.labelSerialNo || item.labelSerial || item.labelSerials;
        if (labelSerialRaw !== undefined) {
            ensureArray(labelSerialRaw, `shipmentDetails[${index}].labelSerialNo`);

            const labelSerialNo = labelSerialRaw
                .map((serial) => String(serial || "").trim())
                .filter(Boolean);

            if (labelSerialNo.length && labelSerialNo.length !== Number(item.quantity || 0)) {
                throw AppError.badRequest(`Label serial count mismatch for ${item.ghuCode || item.ghuid}`);
            }

            const duplicates = findDuplicates(labelSerialNo);
            if (duplicates.length) {
                throw AppError.badRequest(`Duplicate label serial(s) for ${item.ghuCode || item.ghuid}: ${duplicates.join(", ")}`);
            }
        }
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

function parseGcBody(rawData) {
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

function validateGcMutationPayload(gcPayload) {
    ensureObject(gcPayload, "data");
    ensureNonEmptyStringArray(gcPayload.transportSubService, "transportSubService");
    validateBookingServiceSubServices(gcPayload.BookingService);
    validateShipmentDetailSerials(gcPayload.shipmentDetails);
    ensureOptionalNonEmptyString(gcPayload.vehicleType, "vehicleType");
    ensureOptionalNonEmptyString(gcPayload.vehicleTypeId, "vehicleTypeId");
}

module.exports = {
    parseGcBody,
    validateGcMutationPayload,
};
