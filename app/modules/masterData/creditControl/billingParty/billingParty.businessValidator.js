'use strict';

const commonUtil = require('../../../../shared/helpers/commonUtil');

const BillingPartyPrefix = 'BP';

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

function chunkArray(items, size = 1000) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) {
        chunks.push(items.slice(i, i + size));
    }
    return chunks;
}

async function buildBillingPartyBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const codes = collectKeys(dataRows, 'code');
    const customerInputs = Array.from(new Set([
        ...collectKeys(dataRows, 'customer'),
        ...collectKeys(dataRows, 'customerCode')
    ]));

    const existingByCode = new Map();
    const customerByName = new Map();

    const baseWhere = {
        deleted: false,
        ...(clientId === 1000
            ? { clientId }
            : { clientId: { in: [clientId, 1000] } }),
        ...(companyId
            ? { companyId: { in: [companyId, ""] } }
            : {})
    };

    const CHUNK_SIZE = 1000;

    if (codes.length) {
        const codeChunks = chunkArray(codes, CHUNK_SIZE);
        for (const chunk of codeChunks) {
            const records = await db.MST_CC_BillingParty.findMany({
                where: {
                    ...baseWhere,
                    code: { in: chunk }
                },
                select: { id: true, name: true, code: true }
            });
            records.forEach((record) => {
                const normCode = normalizeKey(record.code);
                if (normCode) existingByCode.set(normCode, record);
            });
        }
    }

    if (customerInputs.length) {
        const customerChunks = chunkArray(customerInputs, CHUNK_SIZE);
        for (const chunk of customerChunks) {
            const customerRecords = await db.MST_CC_Customer.findMany({
                where: {
                    ...baseWhere,
                    OR: [
                        { nameCode: { in: chunk } },
                        { code: { in: chunk } },
                        { name: { in: chunk } }
                    ]
                },
                select: {
                    id: true,
                    code: true,
                    name: true,
                    nameCode: true
                }
            });

            customerRecords.forEach(customer => {
                const entry = { id: customer.id, code: customer.code };
                if (customer.nameCode) customerByName.set(normalizeKey(customer.nameCode), entry);
                if (customer.code) customerByName.set(normalizeKey(customer.code), entry);
                if (customer.name) customerByName.set(normalizeKey(customer.name), entry);
            });
        }
    }

    return { existingByCode, customerByName };
}

function validateBillingPartyBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    const customerLookup = payload.customer || payload.customerCode;
    if (isBlank(customerLookup)) {
        errors.push('Customer or Customer Code is required');
    } else {
        const matchedCustomer = cache.customerByName?.get(
            normalizeKey(customerLookup)
        );

        if (!matchedCustomer) {
            errors.push(
                `Customer "${customerLookup}" does not exist in the system`
            );
        } else {
            payload.customerCode = matchedCustomer.code;
            payload.customerId = matchedCustomer.id;
        }
    }

    const normName = normalizeKey(payload.name);
    if (!normName) {
        errors.push('Billing Party name is required');
    }

    const normCode = normalizeKey(payload.code);
    if (normCode) {
        payload.code = String(payload.code).trim();
        const existingRecordByCode = cache?.existingByCode?.get(normCode);

        if (existingRecordByCode) {
            // Code already exists in system -> mark for UPDATE flow!
            payload.id = existingRecordByCode.id;
        }
    }

    return { errors, payload };
}

async function validateBillingPartyBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildBillingPartyBusinessCache(rows, context, db);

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

    let generatedCount = 0;
    const validatedRows = [];

    for (const row of rows) {
        const data = row.data || {};

        const result = validateBillingPartyBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const normCode = normalizeKey(data.code);

        if (normCode && duplicatedCodes.has(normCode)) {
            result.errors.push(`Billing Party code "${data.code}" is duplicated within this upload file`);
        }

        // Auto-generate code if blank, or build nameCode if code is provided
        if (!result.errors.length) {
            if (isBlank(result.payload.code) && options.autoGenerateCode !== false) {
                generatedCount += 1;
                const baseCode = await commonUtil.autoGenerateCode(
                    'MST_CC_BillingParty',
                    BillingPartyPrefix,
                    'code',
                    context.clientId,
                    context.companyId
                );
                result.payload.code = generatedCount > 1 ? `${baseCode}-${generatedCount}` : baseCode;
            }

            if (!isBlank(result.payload.code) && !isBlank(result.payload.name)) {
                result.payload.nameCode = `${result.payload.name} (${result.payload.code})`;
            }
        }

        validatedRows.push({
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        });
    }

    return validatedRows.filter((item) => item.errors.length || item.proceedData);
}

module.exports = {
    validateBillingPartyBusinessRows
};