'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value)
        ? null
        : String(value).trim().toLowerCase();
}

function extractCodeSequence(code) {
    if (!code) return 0;
    const match = String(code).match(/(\d+)\s*$/);
    return match ? parseInt(match[1], 10) : 0;
}

function buildOemCode(sequence) {
    return `OEM${String(sequence).padStart(3, '0')}`;
}

const validateOemMasterBusinessRows = async (rows, context, prisma) => {

    const results = [];
    const clientId = context.clientId;
    const companyId = context.companyId;

    const clientWhere = clientId === 1000
        ? { clientId }
        : { clientId: { in: [clientId, 1000] } };

    const companyWhere = companyId
        ? { companyId: { in: [companyId, ""] } }
        : {};
    const existingOems = await prisma.MST_FLT_Oem.findMany({
        where: {
            deleted: false,
            ...clientWhere,
            ...companyWhere
        },
        select: {
            name: true
        }
    });

    const existingOemMap = new Map();
    existingOems.forEach((oem) => {
        const key = normalizeKey(oem.name);
        if (key) {
            existingOemMap.set(key, oem);
        }
    });

    const existingCodedOems = await prisma.MST_FLT_Oem.findMany({
        where: {
            clientId,
            code: { startsWith: 'OEM' }
        },
        select: { code: true }
    });

    let nextSequence = existingCodedOems.reduce(
        (max, oem) => Math.max(max, extractCodeSequence(oem.code)),
        0
    ) + 1;

    const seenNamesInFile = new Set();

    for (const row of rows) {

        const errors = [];
        const payload = { ...row.data };

        const oemKey = normalizeKey(payload.name);

        if (!oemKey) {
            errors.push('OEM Name is required.');
        } else {
            if (existingOemMap.has(oemKey)) {
                errors.push(
                    `OEM Name "${payload.name}" already exists in the system.`
                );
            }

            if (seenNamesInFile.has(oemKey)) {
                errors.push(
                    `OEM Name "${payload.name}" is duplicated in this file.`
                );
            }
            seenNamesInFile.add(oemKey);
        }
        if (errors.length) {
            results.push({
                rowIndex: row.rowIndex,
                errors,
                proceedData: null
            });
            continue;
        }

        const code = buildOemCode(nextSequence);
        nextSequence += 1;

        payload.code = code;
        payload.nameCode = `${payload.name} (${code})`;
        results.push({
            rowIndex: row.rowIndex,
            errors,
            proceedData: payload
        });
    }

    return results;
};

module.exports = {
    validateOemMasterBusinessRows
};