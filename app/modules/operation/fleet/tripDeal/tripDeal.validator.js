const AppError = require("../../../../shared/errors/AppError");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value, fieldName) {
    if (typeof value !== "string" || !UUID_REGEX.test(value)) {
        throw AppError.badRequest(`${fieldName} must be a valid UUID`);
    }
}

function assertFiniteNumber(value, fieldName, { min = 0 } = {}) {
    const parsed = Number(value);
    if (value === null || value === undefined || value === "" || !Number.isFinite(parsed)) {
        throw AppError.badRequest(`${fieldName} must be a valid number`);
    }
    if (parsed < min) {
        throw AppError.badRequest(`${fieldName} must be greater than or equal to ${min}`);
    }
    return parsed;
}

function assertValidDate(value, fieldName) {
    if (!value) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
    return parsed;
}

function assertNonEmptyString(value, fieldName) {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
}

function validateCharges(charges) {
    if (charges === undefined) return;
    if (!Array.isArray(charges)) {
        throw AppError.badRequest("charges must be an array");
    }

    charges.forEach((charge, index) => {
        if (!charge || typeof charge !== "object") {
            throw AppError.badRequest(`charges[${index}] must be an object`);
        }
        assertUuid(charge.itemId, `charges[${index}].itemId`);
        assertNonEmptyString(charge.itemName, `charges[${index}].itemName`);
        assertFiniteNumber(charge.amount, `charges[${index}].amount`, { min: 0 });
    });
}

function validateDeductions(deductions) {
    if (deductions === undefined) return;
    if (!Array.isArray(deductions)) {
        throw AppError.badRequest("deductions must be an array");
    }

    deductions.forEach((deduction, index) => {
        if (!deduction || typeof deduction !== "object") {
            throw AppError.badRequest(`deductions[${index}] must be an object`);
        }
        assertUuid(deduction.slaMasterId, `deductions[${index}].slaMasterId`);
        assertNonEmptyString(deduction.slaMasterName, `deductions[${index}].slaMasterName`);
        assertFiniteNumber(deduction.amount, `deductions[${index}].amount`, { min: 0 });
    });
}

function validateBankDetails(bankDetails, { requireAll = false } = {}) {
    if (bankDetails === undefined) {
        if (requireAll) {
            throw AppError.badRequest("bankDetails is required when submitting a trip deal");
        }
        return;
    }

    if (!bankDetails || typeof bankDetails !== "object" || Array.isArray(bankDetails)) {
        throw AppError.badRequest("bankDetails must be an object");
    }

    if (bankDetails.bankAccountId !== undefined && bankDetails.bankAccountId !== null) {
        assertUuid(bankDetails.bankAccountId, "bankDetails.bankAccountId");
    } else if (requireAll) {
        throw AppError.badRequest("bankDetails.bankAccountId is required");
    }

    if (requireAll || bankDetails.beneficiaryName !== undefined) {
        assertNonEmptyString(bankDetails.beneficiaryName, "bankDetails.beneficiaryName");
    }
    if (requireAll || bankDetails.bankAccountNo !== undefined) {
        assertNonEmptyString(bankDetails.bankAccountNo, "bankDetails.bankAccountNo");
    }
    if (requireAll || bankDetails.bankName !== undefined) {
        assertNonEmptyString(bankDetails.bankName, "bankDetails.bankName");
    }
    if (requireAll || bankDetails.ifscCode !== undefined) {
        assertNonEmptyString(bankDetails.ifscCode, "bankDetails.ifscCode");
    }
}

/**
 * Validates payload for creating a trip deal.
 *
 * @param {object} body Request payload.
 */
function validateCreateTripDealPayload(body) {
    if (!body || typeof body !== "object") {
        throw AppError.badRequest("Request body is required");
    }

    if (body.submit !== undefined && typeof body.submit !== "boolean") {
        throw AppError.badRequest("submit must be a boolean");
    }

    const isSubmitting = body.submit === true;

    assertUuid(body.tripId, "tripId");
    assertValidDate(body.voucherDate, "voucherDate");

    if (body.dueDate !== undefined && body.dueDate !== null) {
        assertValidDate(body.dueDate, "dueDate");
    }

    assertFiniteNumber(body.freight, "freight", { min: 0 });
    assertFiniteNumber(body.totalCharges, "totalCharges", { min: 0 });
    assertFiniteNumber(body.totalDeduction, "totalDeduction", { min: 0 });
    assertFiniteNumber(body.totalDealAmount, "totalDealAmount", { min: 0 });
    assertFiniteNumber(body.tdsPercentage, "tdsPercentage", { min: 0 });
    assertFiniteNumber(body.tdsAmount, "tdsAmount", { min: 0 });
    assertFiniteNumber(body.finalDealAmount, "finalDealAmount", { min: 0 });

    validateCharges(body.charges);
    validateDeductions(body.deductions);
    validateBankDetails(body.bankDetails, { requireAll: isSubmitting });
}

/**
 * Validates payload for updating an existing trip deal.
 *
 * @param {object} body Request payload.
 */
function validateUpdateTripDealPayload(body) {
    if (!body || typeof body !== "object") {
        throw AppError.badRequest("Request body is required");
    }

    if (body.submit !== undefined && typeof body.submit !== "boolean") {
        throw AppError.badRequest("submit must be a boolean");
    }

    if (body.statusId !== undefined && body.statusId !== null) {
        assertUuid(body.statusId, "statusId");
    }

    if (body.tripId !== undefined) {
        assertUuid(body.tripId, "tripId");
    }

    if (body.voucherDate !== undefined) {
        assertValidDate(body.voucherDate, "voucherDate");
    }

    if (body.dueDate !== undefined && body.dueDate !== null) {
        assertValidDate(body.dueDate, "dueDate");
    }

    const numericFields = [
        "freight",
        "totalCharges",
        "totalDeduction",
        "totalDealAmount",
        "tdsPercentage",
        "tdsAmount",
        "finalDealAmount",
    ];
    for (const field of numericFields) {
        if (body[field] !== undefined) {
            assertFiniteNumber(body[field], field, { min: 0 });
        }
    }

    validateCharges(body.charges);
    validateDeductions(body.deductions);
    validateBankDetails(body.bankDetails, { requireAll: body.submit === true && body.bankDetails !== undefined });
}

/**
 * Validates payload for recording a payment against an approved trip deal.
 *
 * @param {object} body Request payload.
 */
function validateAddTripDealPaymentPayload(body) {
    if (!body || typeof body !== "object") {
        throw AppError.badRequest("Request body is required");
    }

    assertUuid(body.dealId, "dealId");
    assertNonEmptyString(body.dealNumber, "dealNumber");
    assertValidDate(body.paymentDate, "paymentDate");

    const totalPaidAmount = assertFiniteNumber(body.totalPaidAmount, "totalPaidAmount", { min: 0 });
    if (totalPaidAmount <= 0) {
        throw AppError.badRequest("totalPaidAmount must be greater than 0");
    }

    if (!Array.isArray(body.payments) || body.payments.length === 0) {
        throw AppError.badRequest("payments must be a non-empty array");
    }

    let sum = 0;
    body.payments.forEach((line, index) => {
        if (!line || typeof line !== "object") {
            throw AppError.badRequest(`payments[${index}] must be an object`);
        }
        if (line.bankAccountId !== undefined && line.bankAccountId !== null) {
            assertUuid(line.bankAccountId, `payments[${index}].bankAccountId`);
        }
        assertValidDate(line.paymentDate, `payments[${index}].paymentDate`);
        const lineAmount = assertFiniteNumber(line.amount, `payments[${index}].amount`, { min: 0 });
        if (lineAmount <= 0) {
            throw AppError.badRequest(`payments[${index}].amount must be greater than 0`);
        }
        assertNonEmptyString(line.paymentMode, `payments[${index}].paymentMode`);
        if (
            line.referenceNumber !== undefined &&
            line.referenceNumber !== null &&
            typeof line.referenceNumber !== "string"
        ) {
            throw AppError.badRequest(`payments[${index}].referenceNumber must be a string or null`);
        }
        sum += lineAmount;
    });

    if (Math.abs(sum - totalPaidAmount) > 0.01) {
        throw AppError.badRequest("totalPaidAmount must equal the sum of payments amounts");
    }
}

module.exports = {
    validateCreateTripDealPayload,
    validateUpdateTripDealPayload,
    validateAddTripDealPaymentPayload,
};

