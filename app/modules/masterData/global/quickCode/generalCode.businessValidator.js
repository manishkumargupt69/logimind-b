'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

async function buildGeneralCodeBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const isSuperAdmin = context.createdByRole === 'Super Admin' || context.role === 'Super Admin' || Number(clientId) === 1000;
    const dataRows = rows || [];

    const pairs = dataRows
        .map((r) => {
            const data = r?.data || r;
            const codeType = normalizeKey(data.codeType);
            const codeValue = normalizeKey(data.codeValue);
            return codeType && codeValue ? { codeType: data.codeType, codeValue: data.codeValue } : null;
        })
        .filter(Boolean);

    if (!pairs.length) {
        return { superAdminPairs: new Set(), clientPairs: new Set(), isSuperAdmin };
    }

    const uniqueCodeTypes = Array.from(new Set(pairs.map((p) => p.codeType)));

    const existingRecords = await db.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: { in: uniqueCodeTypes },
            deleted: false,
            OR: [
                { clientId: 1000 },
                ...(clientId ? [{ clientId: Number(clientId) }] : [])
            ]
        },
        select: { id: true, codeType: true, codeValue: true, clientId: true }
    });

    const superAdminPairs = new Set();
    const clientPairs = new Set();

    existingRecords.forEach((record) => {
        const normType = normalizeKey(record.codeType);
        const normVal = normalizeKey(record.codeValue);
        if (normType && normVal) {
            const pairKey = `${normType}__${normVal}`;
            if (record.clientId === 1000) {
                superAdminPairs.add(pairKey);
            } else {
                clientPairs.add(pairKey);
            }
        }
    });

    return { superAdminPairs, clientPairs, isSuperAdmin };
}

async function validateGeneralCodeBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildGeneralCodeBusinessCache(rows, context, db);

    const seenPairs = new Set();
    const duplicatedPairs = new Set();

    for (const row of rows) {
        const data = row.data || {};
        const normType = normalizeKey(data.codeType);
        const normVal = normalizeKey(data.codeValue);

        if (normType && normVal) {
            const pairKey = `${normType}__${normVal}`;
            if (seenPairs.has(pairKey)) duplicatedPairs.add(pairKey);
            seenPairs.add(pairKey);
        }
    }

    return rows.map((row) => {
        const data = row.data || {};
        const errors = [];

        if (isBlank(data.codeType)) errors.push('codeType is required');
        if (isBlank(data.codeValue)) errors.push('codeValue is required');

        const normType = normalizeKey(data.codeType);
        const normVal = normalizeKey(data.codeValue);

        if (normType && normVal) {
            const pairKey = `${normType}__${normVal}`;
            if (duplicatedPairs.has(pairKey)) {
                errors.push(`Quick Code value "${data.codeValue}" for codeType "${data.codeType}" is duplicated within this upload file`);
            } else if (!cache.isSuperAdmin && cache.superAdminPairs.has(pairKey)) {
                errors.push(`Quick Code value "${data.codeValue}" for codeType "${data.codeType}" already exists in Super Admin data and cannot be duplicated by client`);
            } else if (cache.clientPairs.has(pairKey) || (cache.isSuperAdmin && cache.superAdminPairs.has(pairKey))) {
                errors.push(`Quick Code value "${data.codeValue}" for codeType "${data.codeType}" already exists in the system`);
            }
        }

        return {
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : { ...data }
        };
    });
}

module.exports = {
    validateGeneralCodeBusinessRows
};
