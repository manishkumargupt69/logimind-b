'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value)? null: String(value).trim().toLowerCase();
}

const validateHSNCodeBusinessRows = async (rows, context, prisma) => {

    const results = [];

    const existingHSNCodes =await prisma.MST_INV_HsnCode.findMany({
        where: {
                deleted: false,
                ...(context.clientId
                    ? { clientId: context.clientId }
                    : {}),
                ...(context.companyId
                    ? { companyId: context.companyId }
                    : {})
            },

            select: {
                hsnSacCode: true
            }

        });

    const existingHSNMap = new Map();

    existingHSNCodes.forEach(hsn => {

        const key = normalizeKey(hsn.hsnSacCode);

        if (key) existingHSNMap.set(key, hsn);
    });

    const gstRateMap = new Map();

    for (const row of rows) {

        const errors = [];
        const payload = { ...row.data };

        const hsnKey = normalizeKey(payload.hsnSacCode);

        if (existingHSNMap.has(hsnKey)) {errors.push(`HSN/SAC Code "${payload.hsnSacCode}" already exists in the system.`);}

        if (gstRateMap.has(hsnKey)) {

            if (gstRateMap.get(hsnKey) !== payload.gstRate) {errors.push(
                    `GST Rate mismatch for HSN/SAC Code "${payload.hsnSacCode}". Same HSN/SAC Code must have the same GST Rate.`
                );

            }

        } else {gstRateMap.set(hsnKey, payload.gstRate);}

        results.push({

            rowIndex: row.rowIndex,

            errors,

            proceedData:
                errors.length
                    ? null
                    : payload

        });

    }

    return results;

};

module.exports = {
    validateHSNCodeBusinessRows
};