'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function collectKeys(rows, field) {
    return Array.from(new Set(
        (rows || [])
            .map((row) => row?.data ? row.data[field] : row[field])
            .filter((value) => !isBlank(value))
            .map((v) => String(v).trim())
    ));
}

function chunkArray(items, size = 500) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) {
        chunks.push(items.slice(i, i + size));
    }
    return chunks;
}

async function buildCustomerBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const codes = collectKeys(dataRows, 'code');
    const existingByCode = new Map();

    if (!codes.length) {
        return { existingByCode };
    }

    const baseWhere = {
        deleted: false,
        ...(clientId === 1000
            ? { clientId }
            : { clientId: { in: [clientId, 1000] } }),
        ...(companyId
            ? { companyId: { in: [companyId, ""] } }
            : {})
    };

    const addRecordsToCache = (records) => {
        records.forEach((record) => {
            const normCode = normalizeKey(record.code);
            if (normCode && !existingByCode.has(normCode)) existingByCode.set(normCode, record);
        });
    };

    const CHUNK_SIZE = 500;

    // Query existing customers by Code in safe chunks of 500
    if (codes.length) {
        const codeChunks = chunkArray(codes, CHUNK_SIZE);
        for (const chunk of codeChunks) {
            const records = await db.MST_CC_Customer.findMany({
                where: {
                    ...baseWhere,
                    code: { in: chunk }
                },
                select: { id: true, name: true, code: true }
            });
            addRecordsToCache(records);
        }
    }

    return { existingByCode };
}

function validateCustomerBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    const normName = normalizeKey(payload.name);
    const normCode = normalizeKey(payload.code);

    if (!normName) {
        errors.push('Customer name is required');
        return { errors, payload };
    }

    if (!normCode) {
        errors.push('Customer code is required');
        return { errors, payload };
    }

    const existingCustomerByCode = cache?.existingByCode?.get(normCode);

    if (existingCustomerByCode) {
        // Customer exists with this code -> mark id for update flow
        payload.id = existingCustomerByCode.id;
    }

    if (payload.name && payload.code) {
        payload.nameCode = `${payload.name} (${payload.code})`;
    }

    return { errors, payload };
}

async function validateCustomerBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];
    
    const cache = await buildCustomerBusinessCache(rows, context, db);
    const seenCodes = new Set();
    const duplicatedCodes = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const normCode = normalizeKey(data.code);

        if (normCode) {
            if (seenCodes.has(normCode)) duplicatedCodes.add(normCode);
            seenCodes.add(normCode);
        }
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validateCustomerBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const normCode = normalizeKey(data.code);

        if (normCode && duplicatedCodes.has(normCode)) {
            result.errors.push(`Customer code "${data.code}" is duplicated within this upload file`);
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

module.exports = {
    validateCustomerBusinessRows
};
