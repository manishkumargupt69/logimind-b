/**
 * Maps request charge lines to Prisma create records.
 *
 * @param {Array<object>} charges
 * @returns {Array<object>}
 */
function mapDealCharges(charges = []) {
    return charges.map((charge) => ({
        itemId: charge.itemId,
        itemName: String(charge.itemName).trim(),
        amount: Number(charge.amount),
        remark: charge.remark ?? null,
    }));
}

/**
 * Maps request deduction lines to Prisma create records.
 *
 * @param {Array<object>} deductions
 * @returns {Array<object>}
 */
function mapDealDeductions(deductions = []) {
    return deductions.map((deduction) => ({
        slaMasterId: deduction.slaMasterId,
        slaMasterName: String(deduction.slaMasterName).trim(),
        amount: Number(deduction.amount),
        remark: deduction.remark ?? null,
    }));
}

/**
 * Extracts flattened bank fields from the canonical `bankDetails` object.
 *
 * @param {object|undefined} bankDetails
 * @returns {object}
 */
function mapDealBankFields(bankDetails) {
    if (!bankDetails) return {};

    return {
        bankAccountId: bankDetails.bankAccountId ?? null,
        beneficiaryName: bankDetails.beneficiaryName ?? null,
        bankAccountNo: bankDetails.bankAccountNo ?? null,
        bankName: bankDetails.bankName ?? null,
        ifscCode: bankDetails.ifscCode ?? null,
    };
}

/**
 * Maps request payment line items to Prisma create records.
 *
 * @param {Array<object>} payments
 * @returns {Array<object>}
 */
function mapDealPaymentDetails(payments = []) {
    return payments.map((line) => ({
        bankAccountId: line.bankAccountId ?? null,
        paymentDate: new Date(line.paymentDate),
        amount: Number(line.amount),
        paymentMode: String(line.paymentMode).trim(),
        referenceNumber: line.referenceNumber ? String(line.referenceNumber).trim() : null,
        remark: line.remark ?? null,
    }));
}

module.exports = {
    mapDealCharges,
    mapDealDeductions,
    mapDealBankFields,
    mapDealPaymentDetails,
};

