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

function generateCityCode(cityName, stateCode) {
    if (!cityName || !stateCode) return null;
    const cleanCity = String(cityName).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const cityPrefix = cleanCity.substring(0, 3);
    const cleanState = String(stateCode).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!cityPrefix || !cleanState) return null;
    return `${cityPrefix}${cleanState}`;
}

function buildCityKey(cityName, stateId, countryId) {
    const normName = normalizeKey(cityName);
    if (!normName || isBlank(stateId) || isBlank(countryId)) return null;
    return `${normName}__${String(stateId).trim()}__${String(countryId).trim()}`;
}

async function buildCityBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const stateIds = collectIds(dataRows, 'stateId');
    const countryIds = collectIds(dataRows, 'countryId');

    const stateMap = new Map();
    if (stateIds.length) {
        const stateRecords = await db.MST_ADM_GEO_State.findMany({
            where: { id: { in: stateIds } },
            select: { id: true, code: true }
        });
        stateRecords.forEach((s) => {
            if (s.id && s.code) stateMap.set(s.id, s.code);
        });
    }

    if (!stateIds.length || !countryIds.length) {
        return { existingCities: new Map(), stateMap };
    }

    const where = {
        deleted: false,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        stateId: { in: stateIds },
        countryId: { in: countryIds }
    };

    const existingRecords = await db.MST_ADM_GEO_City.findMany({
        where,
        select: { id: true, name: true, stateId: true, countryId: true }
    });

    const existingCities = new Map();

    existingRecords.forEach((record) => {
        const cityKey = buildCityKey(record.name, record.stateId, record.countryId);
        if (cityKey) existingCities.set(cityKey, record);
    });

    return { existingCities, stateMap };
}

function validateCityBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    const cityKey = buildCityKey(payload.name, payload.stateId, payload.countryId);

    if (!normalizeKey(payload.name)) {
        errors.push('City name is required');
    }
    const existingCity = cityKey && options.checkDuplicate !== false ? cache?.existingCities?.get(cityKey) : null;
    if (existingCity) {
        errors.push("This record already exists. Please check for duplicates and try again.");
    }

    if (payload.name && payload.stateId && cache?.stateMap) {
        const stateCode = cache.stateMap.get(payload.stateId);
        if (stateCode) {
            payload.cityCode = generateCityCode(payload.name, stateCode);
        }
    }

    return { errors, payload };
}

async function validateCityBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildCityBusinessCache(rows, context, db);
    const seenCities = new Set();
    const duplicatedCities = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const cityKey = buildCityKey(data.name, data.stateId, data.countryId);

        if (cityKey) {
            if (seenCities.has(cityKey)) duplicatedCities.add(cityKey);
            seenCities.add(cityKey);
        }
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validateCityBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const cityKey = buildCityKey(data.name, data.stateId, data.countryId);

        if (cityKey && duplicatedCities.has(cityKey)) {
            result.errors.push(`City "${data.name}" is duplicated under the same state and country within this upload file`);
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

const AppError = require('../../../../../shared/errors/AppError');

async function prepareCityBusinessPayload(data, context, db, options = {}) {
    const cache = options.cache || await buildCityBusinessCache([{ data }], context, db);
    const result = validateCityBusinessPayload(data, context, cache, options);

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    return result;
}

module.exports = {
    normalizeKey,
    buildCityKey,
    generateCityCode,
    buildCityBusinessCache,
    validateCityBusinessPayload,
    prepareCityBusinessPayload,
    validateCityBusinessRows
};
