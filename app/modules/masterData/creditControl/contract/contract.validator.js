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
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function ensureValidDate(value, fieldName) {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
}

function parseContractBody(rawData) {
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

function validateContractMutationPayload(contractPayload) {
    ensureObject(contractPayload, "data");
    ensureNonEmptyString(contractPayload.contractName, "contractName");
    ensureNonEmptyString(contractPayload.type, "type");
    ensureValidDate(contractPayload.contractStartDate, "contractStartDate");
    ensureValidDate(contractPayload.contractEndDate, "contractEndDate");
    ensureArray(contractPayload.termsAndCondition, "termsAndCondition");

    const isStandardContract = contractPayload.standardContract === true
        || contractPayload.standardContract === "true";

    if (isStandardContract) {
        return;
    }

    if (contractPayload.type === "BUY") {
        if (!contractPayload.vendorId) {
            throw AppError.badRequest("vendorId is required for BUY contract");
        }
        if (contractPayload.customerId) {
            throw AppError.badRequest("customerId is not allowed for BUY contract");
        }
    }

    if (contractPayload.type === "SELL") {
        if (!contractPayload.customerId) {
            throw AppError.badRequest("customerId is required for SELL contract");
        }
        if (contractPayload.vendorId) {
            throw AppError.badRequest("vendorId is not allowed for SELL contract");
        }
    }

    ensureArray(contractPayload.liabilities, "liabilities");
    ensureArray(contractPayload.rateCharts, "rateCharts");
    ensureArray(contractPayload.ntRateCharts, "ntRateCharts");
    ensureArray(contractPayload.fuelSurcharge, "fuelSurcharge");
    ensureArray(contractPayload.exception, "exception");
    ensureArray(contractPayload.labourRates || contractPayload.contractLabourRates, "labourRates");
}

function validateRateChartsPayload(rateCharts, fieldName) {
    if (!Array.isArray(rateCharts)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

module.exports = {
    parseContractBody,
    validateContractMutationPayload,
    validateRateChartsPayload,
};

