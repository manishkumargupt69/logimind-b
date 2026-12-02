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

async function buildCountryBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const names = collectKeys(dataRows, 'name');
    const codes = collectKeys(dataRows, 'code');

    if (!names.length && !codes.length) {
        return { existingNames: new Set(), existingCodes: new Set() };
    }

    const OR = [];
    if (names.length) OR.push({ name: { in: names } });
    if (codes.length) OR.push({ code: { in: codes } });

    const where = {
        deleted: false,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        OR
    };

    const existingRecords = await db.MST_ADM_GEO_Country.findMany({
        where,
        select: { id: true, name: true, code: true }
    });

    const existingNames = new Set();
    const existingCodes = new Set();

    existingRecords.forEach((record) => {
        const normName = normalizeKey(record.name);
        const normCode = normalizeKey(record.code);
        if (normName) existingNames.add(normName);
        if (normCode) existingCodes.add(normCode);
    });

    return { existingNames, existingCodes };
}

function validateCountryBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    const normName = normalizeKey(payload.name);
    const normCode = normalizeKey(payload.code);

    if (!normName) {
        errors.push('Country name is required');
    } else if (options.checkDuplicate !== false && cache?.existingNames?.has(normName)) {
        errors.push(`Country name "${payload.name}" already exists in the system`);
    }

    if (!normCode) {
        errors.push('Country code is required');
    } else if (options.checkDuplicate !== false && cache?.existingCodes?.has(normCode)) {
        errors.push(`Country code "${payload.code}" already exists in the system`);
    }

    if (isBlank(payload.maxMobileLength)) {
        errors.push('maxMobileLength is required');
    } else {
        const len = Number(payload.maxMobileLength);
        if (Number.isNaN(len) || len <= 0 || !Number.isInteger(len)) {
            errors.push('maxMobileLength must be a positive integer');
        }
    }

    if (payload.name && payload.code) {
        payload.nameCode = `${payload.name} (${payload.code})`;
    }

    return { errors, payload };
}

async function validateCountryBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildCountryBusinessCache(rows, context, db);
    const seenNames = new Set();
    const duplicatedNames = new Set();
    const seenCodes = new Set();
    const duplicatedCodes = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const normName = normalizeKey(data.name);
        const normCode = normalizeKey(data.code);

        if (normName) {
            if (seenNames.has(normName)) duplicatedNames.add(normName);
            seenNames.add(normName);
        }
        if (normCode) {
            if (seenCodes.has(normCode)) duplicatedCodes.add(normCode);
            seenCodes.add(normCode);
        }
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validateCountryBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const normName = normalizeKey(data.name);
        const normCode = normalizeKey(data.code);

        if (normName && duplicatedNames.has(normName)) {
            result.errors.push(`Country name "${data.name}" is duplicated within this upload file`);
        }
        if (normCode && duplicatedCodes.has(normCode)) {
            result.errors.push(`Country code "${data.code}" is duplicated within this upload file`);
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

const AppError = require('../../../../../shared/errors/AppError');

async function prepareCountryBusinessPayload(data, context, db, options = {}) {
    const cache = options.cache || await buildCountryBusinessCache([{ data }], context, db);
    const result = validateCountryBusinessPayload(data, context, cache, options);

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    return result;
}

module.exports = {
    normalizeKey,
    buildCountryBusinessCache,
    validateCountryBusinessPayload,
    prepareCountryBusinessPayload,
    validateCountryBusinessRows
};
