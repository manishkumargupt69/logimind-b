'use strict';

const AppError = require('../../../../../shared/errors/AppError');

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function collectKeys(rows, field) {
    return Array.from(
        new Set(
            (rows || [])
                .map((row) => row?.data ? row.data[field] : row[field])
                .filter((value) => !isBlank(value))
                .map((value) => String(value).trim())
        )
    );
}

function buildSuburbKey(countryId, stateId, cityId, name) {
    if (isBlank(countryId) ||isBlank(stateId) ||isBlank(cityId) ||isBlank(name)) {
        return null;
    }

    return [
        normalizeKey(countryId),
        normalizeKey(stateId),
        normalizeKey(cityId),
        normalizeKey(name)
    ].join('__');
}

async function buildSuburbBusinessCache(rows, context, db) {

    const clientId = context.clientId;
    const companyId = context.companyId;

    const names = collectKeys(rows, 'name');
    const postalCodes = collectKeys(rows, 'postalCode');

    const existing = names.length
    ? await db.MST_OPS_GEO_Suburb.findMany({
          where: {
              deleted: false,
              ...(clientId ? { clientId } : {}),
              ...(companyId ? { companyId } : {}),
              name: {
                  in: names
              }
          },
          select: {
              countryId: true,
              stateId: true,
              cityId: true,
              name: true
          }
      })
    : [];

    const existingSuburbKeys = new Set();

    existing.forEach((item) => {

        const key = buildSuburbKey(
            item.countryId,
            item.stateId,
            item.cityId,
            item.name
        );

        if (key) {
            existingSuburbKeys.add(key);
        }

    });

    const postalMappings = postalCodes.length
        ? await db.MST_OPS_GEO_PostalCode_Area.findMany({
              where: {
                  code: {
                      in: postalCodes
                  }
              },
              select: {
                  id: true,
                  code: true,
                  postalCode: {
                      select: {
                          countryId: true,
                          stateId: true,
                          cityId: true
                      }
                  }
              }
          })
        : [];

    const postalCodeMap = new Map();

    postalMappings.forEach((item) => {

        const key = normalizeKey(item.code);

        if (!postalCodeMap.has(key)) {
            postalCodeMap.set(key, []);
        }

        postalCodeMap.get(key).push({
            postalCodeAreaId: item.id,
            countryId: item.postalCode.countryId,
            stateId: item.postalCode.stateId,
            cityId: item.postalCode.cityId
        });

    });

    return {
        existingSuburbKeys,
        postalCodeMap
    };

}

function validateSuburbBusinessPayload(data, context, cache, options = {}) {

    const errors = [];
    const payload = { ...data };

    if (isBlank(payload.countryId)) {
        errors.push('Country is required');
    }

    if (isBlank(payload.stateId)) {
        errors.push('State is required');
    }

    if (isBlank(payload.cityId)) {
        errors.push('City is required');
    }

    if (isBlank(payload.name)) {
        errors.push('Suburb Name is required');
    }

    if (isBlank(payload.code)) {
        errors.push('Code is required');
    }

    if (isBlank(payload.postalCode)) {
        errors.push('Postal Code is required');
    }

    if (
        !errors.length &&
        !isBlank(payload.postalCode)
    ) {

        const mappings = cache?.postalCodeMap?.get(
            normalizeKey(payload.postalCode)
        );

        if (!mappings?.length) {

            errors.push(`Postal Code "${payload.postalCode}" does not exist`);

        } else {

            const matched = mappings.find(item =>
                item.countryId === payload.countryId &&
                item.stateId === payload.stateId &&
                item.cityId === payload.cityId
            );

            if (!matched) {

                errors.push(
                    `Postal Code "${payload.postalCode}" is not mapped with selected Country, State and City`
                );

            } else {

                payload.postalCodeAreaId = matched.postalCodeAreaId;

                

            }

        }

    }

    const key = buildSuburbKey(
        payload.countryId,
        payload.stateId,
        payload.cityId,
        payload.name
    );

    if (
        key &&
        options.checkDuplicate !== false &&
        cache?.existingSuburbKeys?.has(key)
    ) {
        errors.push(
            `Suburb "${payload.name}" already exists for selected Country, State and City`
        );
    }

    return {
        errors,
        payload
    };

}

async function validateSuburbBusinessRows(rows, context, db, options = {}) {

    if (!rows?.length) return [];

    const cache = await buildSuburbBusinessCache(rows, context, db);

    const seenKeys = new Set();
    const duplicatedKeys = new Set();

    rows.forEach((row) => {

        const data = row.data || {};

        const key = buildSuburbKey(
            data.countryId,
            data.stateId,
            data.cityId,
            data.name
        );

        if (key) {

            if (seenKeys.has(key)) {
                duplicatedKeys.add(key);
            }

            seenKeys.add(key);
        }

    });

    return rows.map((row) => {

        const data = row.data || {};

        const result = validateSuburbBusinessPayload(
            data,
            context,
            cache,
            {
                ...options,
                throwOnError: false
            }
        );

        const key = buildSuburbKey(
            data.countryId,
            data.stateId,
            data.cityId,
            data.name
        );

        if (key && duplicatedKeys.has(key)) {

            result.errors.push(
                `Suburb "${data.name}" is duplicated within this upload file`
            );

        }
        

        return {

            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length
                ? null
                : result.payload

        };

    }).filter(item => item.errors.length || item.proceedData);

}

async function prepareSuburbBusinessPayload(data, context, db, options = {}) {

    const rows = [{ rowIndex: 1, data }];

    const validatedRows = await validateSuburbBusinessRows(
        rows,
        context,
        db,
        options
    );

    const rowResult = validatedRows[0];

    if (rowResult?.errors?.length && options.throwOnError !== false) {
        throw AppError.badRequest(rowResult.errors.join('; '));
    }

    return {
        errors: rowResult?.errors || [],
        payload: rowResult?.proceedData || data
    };
}

module.exports = {
    buildSuburbBusinessCache,
    prepareSuburbBusinessPayload,
    validateSuburbBusinessRows
};