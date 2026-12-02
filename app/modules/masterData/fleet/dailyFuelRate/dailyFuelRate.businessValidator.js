'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeDateKey(value) {
    if (isBlank(value)) return null;
    if (value instanceof Date) {
        return isNaN(value.getTime()) ? null : value.toISOString().split('T')[0];
    }
    const str = String(value).trim();
    if (!str) return null;
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
}

function buildDailyFuelRateKey(dateVal, fuelCompanyId, fuelTypeId, cityId) {
    const dateKey = normalizeDateKey(dateVal);
    if (!dateKey || isBlank(fuelCompanyId) || isBlank(fuelTypeId) || isBlank(cityId)) {
        return null;
    }
    return `${dateKey}__${String(fuelCompanyId).trim()}__${String(fuelTypeId).trim()}__${String(cityId).trim()}`;
}

function collectIds(rows, field) {
    return Array.from(new Set(
        (rows || [])
            .map((row) => row?.data ? row.data[field] : row[field])
            .filter((value) => !isBlank(value))
            .map((v) => String(v).trim())
    ));
}

async function buildDailyFuelRateCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const fuelCompanyIds = collectIds(dataRows, 'fuelCompanyId');
    const fuelTypeIds = collectIds(dataRows, 'fuelTypeId');
    const cityIds = collectIds(dataRows, 'cityId');

    if (!fuelCompanyIds.length || !fuelTypeIds.length || !cityIds.length) {
        return { existingFuelRateKeys: new Set() };
    }

    const where = {
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId: companyId } : {}),
        fuelCompanyId: { in: fuelCompanyIds },
        fuelTypeId: { in: fuelTypeIds },
        cityId: { in: cityIds }
    };

    const existingRecords = await db.MST_FLT_Daily_Fuel_Rate.findMany({
        where,
        select: {
            id: true,
            Date: true,
            fuelCompanyId: true,
            fuelTypeId: true,
            cityId: true
        }
    });

    const existingFuelRateKeys = new Set();
    existingRecords.forEach((record) => {
        const key = buildDailyFuelRateKey(record.Date, record.fuelCompanyId, record.fuelTypeId, record.cityId);
        if (key) existingFuelRateKeys.add(key);
    });

    return { existingFuelRateKeys };
}

function validateDailyFuelRateBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    const key = buildDailyFuelRateKey(payload.Date, payload.fuelCompanyId, payload.fuelTypeId, payload.cityId);

    if (key && options.checkDuplicate !== false && cache?.existingFuelRateKeys?.has(key)) {
        errors.push('Daily fuel rate for the same Date, Fuel Company, Fuel Type, and City already exists in the system');
    }

    if (!isBlank(payload.ratePerLitre)) {
        const rate = Number(payload.ratePerLitre);
        if (Number.isNaN(rate) || rate <= 0) {
            errors.push('ratePerLitre must be greater than 0');
        }
    }

    return { errors, payload };
}

async function validateDailyFuelRateBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildDailyFuelRateCache(rows, context, db);
    const seenKeys = new Set();
    const duplicatedKeys = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const key = buildDailyFuelRateKey(data.Date, data.fuelCompanyId, data.fuelTypeId, data.cityId);
        if (!key) return;
        if (seenKeys.has(key)) {
            duplicatedKeys.add(key);
        }
        seenKeys.add(key);
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validateDailyFuelRateBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const key = buildDailyFuelRateKey(data.Date, data.fuelCompanyId, data.fuelTypeId, data.cityId);
        if (key && duplicatedKeys.has(key)) {
            result.errors.push('Daily fuel rate for the same Date, Fuel Company, Fuel Type, and City is duplicated within this upload file');
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

const AppError = require('../../../../shared/errors/AppError');

async function prepareDailyFuelRateBusinessPayload(data, context, db, options = {}) {
    const cache = options.cache || await buildDailyFuelRateCache([{ data }], context, db);
    const result = validateDailyFuelRateBusinessPayload(data, context, cache, options);

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    return result;
}

module.exports = {
    normalizeDateKey,
    buildDailyFuelRateKey,
    buildDailyFuelRateCache,
    validateDailyFuelRateBusinessPayload,
    prepareDailyFuelRateBusinessPayload,
    validateDailyFuelRateBusinessRows
};
