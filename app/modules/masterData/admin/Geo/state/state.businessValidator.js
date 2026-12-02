'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function collectIds(rows, field) {
    return Array.from(new Set(
        (rows || [])
            .map((row) => row?.data ? row.data[field] : row[field])
            .filter((value) => !isBlank(value))
            .map((v) => String(v).trim())
    ));
}

function buildStateNameKey(name, countryId) {
    const normName = normalizeKey(name);
    if (!normName || isBlank(countryId)) return null;
    return `${normName}__${String(countryId).trim()}`;
}

function buildStateCodeKey(code, countryId) {
    const normCode = normalizeKey(code);
    if (!normCode || isBlank(countryId)) return null;
    return `${normCode}__${String(countryId).trim()}`;
}

async function buildStateBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const countryIds = collectIds(dataRows, 'countryId');

    if (!countryIds.length) {
        return { existingStateNames: new Set(), existingStateCodes: new Set() };
    }

    const where = {
        deleted: false,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        countryId: { in: countryIds }
    };

    const existingRecords = await db.MST_ADM_GEO_State.findMany({
        where,
        select: { id: true, name: true, code: true, countryId: true }
    });

    const existingStateNames = new Set();
    const existingStateCodes = new Set();

    existingRecords.forEach((record) => {
        const nameKey = buildStateNameKey(record.name, record.countryId);
        const codeKey = buildStateCodeKey(record.code, record.countryId);
        if (nameKey) existingStateNames.add(nameKey);
        if (codeKey) existingStateCodes.add(codeKey);
    });

    return { existingStateNames, existingStateCodes };
}

function validateStateBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    const nameKey = buildStateNameKey(payload.name, payload.countryId);
    const codeKey = buildStateCodeKey(payload.code, payload.countryId);

    if (!normalizeKey(payload.name)) {
        errors.push('State name is required');
    } else if (nameKey && options.checkDuplicate !== false && cache?.existingStateNames?.has(nameKey)) {
        errors.push(`State name "${payload.name}" already exists for this country in the system`);
    }

    if (!normalizeKey(payload.code)) {
        errors.push('State code is required');
    } else if (codeKey && options.checkDuplicate !== false && cache?.existingStateCodes?.has(codeKey)) {
        errors.push(`State code "${payload.code}" already exists for this country in the system`);
    }

    if (payload.name && payload.code) {
        payload.nameCode = `${payload.name} (${payload.code})`;
    }

    return { errors, payload };
}

async function validateStateBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildStateBusinessCache(rows, context, db);
    const seenNames = new Set();
    const duplicatedNames = new Set();
    const seenCodes = new Set();
    const duplicatedCodes = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const nameKey = buildStateNameKey(data.name, data.countryId);
        const codeKey = buildStateCodeKey(data.code, data.countryId);

        if (nameKey) {
            if (seenNames.has(nameKey)) duplicatedNames.add(nameKey);
            seenNames.add(nameKey);
        }
        if (codeKey) {
            if (seenCodes.has(codeKey)) duplicatedCodes.add(codeKey);
            seenCodes.add(codeKey);
        }
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validateStateBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const nameKey = buildStateNameKey(data.name, data.countryId);
        const codeKey = buildStateCodeKey(data.code, data.countryId);

        if (nameKey && duplicatedNames.has(nameKey)) {
            result.errors.push(`State name "${data.name}" is duplicated under the same country within this upload file`);
        }
        if (codeKey && duplicatedCodes.has(codeKey)) {
            result.errors.push(`State code "${data.code}" is duplicated under the same country within this upload file`);
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

const AppError = require('../../../../../shared/errors/AppError');

async function prepareStateBusinessPayload(data, context, db, options = {}) {
    const cache = options.cache || await buildStateBusinessCache([{ data }], context, db);
    const result = validateStateBusinessPayload(data, context, cache, options);

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    return result;
}

module.exports = {
    normalizeKey,
    buildStateNameKey,
    buildStateCodeKey,
    buildStateBusinessCache,
    validateStateBusinessPayload,
    prepareStateBusinessPayload,
    validateStateBusinessRows
};
