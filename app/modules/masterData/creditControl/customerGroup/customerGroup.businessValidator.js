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
            .map((row) => {
                const item = row?.data ? row.data : row;
                if (field === 'customerGroup') {
                    return item[field] || item['group'];
                }
                return item[field];
            })
            .filter((value) => !isBlank(value))
            .map((v) => String(v).trim())
    ));
}

async function buildCustomerGroupBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const groupNames = collectKeys(dataRows, 'customerGroup');
    const codes = collectKeys(dataRows, 'code');

    if (!groupNames.length && !codes.length) {
        return { existingCombinations: new Set() };
    }

    const orConditions = [
        ...(groupNames.length ? [{ customerGroup: { in: groupNames } }] : []),
        ...(codes.length ? [{ code: { in: codes } }] : [])
    ];

    const where = {
        deleted: false,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        ...(orConditions.length ? { OR: orConditions } : {})
    };

    const existingRecords = await db.MST_CC_Customer_Group.findMany({
        where,
        select: { id: true, customerGroup: true, code: true, clientId: true, companyId: true }
    });

    const existingCombinations = new Set();
    existingRecords.forEach((record) => {
        const normGroup = normalizeKey(record.customerGroup);
        const normCode = normalizeKey(record.code);
        if (normGroup && normCode) {
            existingCombinations.add(`${normGroup}__${normCode}__${record.clientId}__${record.companyId}`);
        }
    });

    return { existingCombinations };
}

function validateCustomerGroupBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    if (!payload.customerGroup && payload.group) {
        payload.customerGroup = payload.group;
    }
    delete payload.group;

    if (payload.customerGroup) {
        payload.customerGroup = String(payload.customerGroup).trim();
    }
    if (payload.code) {
        payload.code = String(payload.code).trim();
    }
    if (payload.description) {
        payload.description = String(payload.description).trim();
    }

    if (context?.clientId != null && payload.clientId == null) {
        payload.clientId = context.clientId;
    }
    if (context?.companyId && !payload.companyId) {
        payload.companyId = context.companyId;
    }

    const normGroup = normalizeKey(payload.customerGroup);
    const normCode = normalizeKey(payload.code);

    if (!normGroup) {
        errors.push('Customer group is required');
    }

    if (!normCode) {
        errors.push('Code is required');
    }

    if (normGroup && normCode && options.checkDuplicate !== false) {
        const comboKey = `${normGroup}__${normCode}__${payload.clientId}__${payload.companyId}`;
        if (cache?.existingCombinations?.has(comboKey)) {
            errors.push(`Customer group "${payload.customerGroup}" with code "${payload.code}" already exists in the system`);
        }
    }

    return { errors, payload };
}

async function validateCustomerGroupBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildCustomerGroupBusinessCache(rows, context, db);
    const seenCombos = new Set();
    const duplicatedCombos = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const groupVal = data.customerGroup || data.group;
        const normGroup = normalizeKey(groupVal);
        const normCode = normalizeKey(data.code);

        if (normGroup && normCode) {
            const comboKey = `${normGroup}__${normCode}`;
            if (seenCombos.has(comboKey)) duplicatedCombos.add(comboKey);
            seenCombos.add(comboKey);
        }
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validateCustomerGroupBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const normGroup = normalizeKey(data.customerGroup || data.group);
        const normCode = normalizeKey(data.code);

        if (normGroup && normCode) {
            const comboKey = `${normGroup}__${normCode}`;
            if (duplicatedCombos.has(comboKey)) {
                result.errors.push(`Customer group "${data.customerGroup || data.group}" with code "${data.code}" is duplicated within this upload file`);
            }
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

const AppError = require('../../../../shared/errors/AppError');

async function prepareCustomerGroupBusinessPayload(data, context, db, options = {}) {
    const cache = options.cache || await buildCustomerGroupBusinessCache([{ data }], context, db);
    const result = validateCustomerGroupBusinessPayload(data, context, cache, options);

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    return result;
}

module.exports = {
    normalizeKey,
    buildCustomerGroupBusinessCache,
    validateCustomerGroupBusinessPayload,
    prepareCustomerGroupBusinessPayload,
    validateCustomerGroupBusinessRows
};
