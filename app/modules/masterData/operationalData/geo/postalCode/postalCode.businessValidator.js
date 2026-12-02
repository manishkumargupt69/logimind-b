'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function collectIds(rows, field) {
    return Array.from(new Set(
        (rows || [])
            .map((row) => row?.data ? row.data[field] : row[field])
            .filter((value) => !isBlank(value))
            .map((v) => String(v).trim())
    ));
}
function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function buildPostalCodeKey(countryId, stateId, cityId, postalCode, area) {
    if (
        isBlank(countryId) ||
        isBlank(stateId) ||
        isBlank(cityId) ||
        isBlank(postalCode) ||
        isBlank(area)
    ) {
        return null;
    }
    return `${countryId}__${stateId}__${cityId}__${postalCode}__${area.trim().toLowerCase()}`;

}

async function buildPostalCodeBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const countryIds = collectIds(dataRows, 'countryId');
    const stateIds = collectIds(dataRows, 'stateId');
    const cityIds = collectIds(dataRows, 'cityId');

    if (!countryIds.length || !stateIds.length || !cityIds.length) {
        return { existingPostalKeys: new Set(), postalCodeMap: new Map() };
    }

    const where = {
        deleted: false,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        countryId: { in: countryIds },
        stateId: { in: stateIds },
        cityId: { in: cityIds }
    };

    const existingHeaders = await db.MST_OPS_GEO_PostalCode.findMany({
        where,
        select: {
            id: true,
            countryId: true,
            stateId: true,
            cityId: true,
            area: {
                select: {
                    code: true,
                    name: true
                }
            }
        }
    });
    const existingPostalKeys = new Set();

    existingHeaders.forEach((header) => {
        (header.area || []).forEach((detail) => {
            const key = buildPostalCodeKey(
                header.countryId,
                header.stateId,
                header.cityId,
                detail.code,
                detail.name
            );

            if (key) existingPostalKeys.add(key);
        });
    });

    const postalCodes = collectIds(dataRows, 'postalCode');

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
    return { existingPostalKeys, postalCodeMap };
}

function validatePostalCodeBusinessPayload(data, context, cache, options = {}) {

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

    if (isBlank(payload.area)) {
        errors.push('Area is required');
    }

    if (isBlank(payload.postalCode)) {
        errors.push('Postal Code is required');
    }

    const key = buildPostalCodeKey(
        payload.countryId,
        payload.stateId,
        payload.cityId,
        payload.postalCode,
        payload.area
    );
    if (!errors.length && !isBlank(payload.postalCode)) {

        const mappings = cache?.postalCodeMap?.get(
            normalizeKey(payload.postalCode)
        );

        // if (!mappings?.length) {

        //     errors.push(
        //         `Postal Code "${payload.postalCode}" does not exist`
        //     );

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

            }
        }
    
    if (!errors.length && key && options.checkDuplicate !== false && cache?.existingPostalKeys?.has(key)
    ) {
        errors.push(
            'Area already exists for the selected Country, State, City and Postal Code'
        );
    }

    return {
        errors,
        payload
    };
}

async function validatePostalCodeBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildPostalCodeBusinessCache(rows, context, db);
    const seenKeys = new Set();
    const duplicatedKeys = new Set();

    rows.forEach((row) => {

        const data = row.data || {};

        const key = buildPostalCodeKey(
            data.countryId,
            data.stateId,
            data.cityId,
            data.postalCode,
            data.area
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
        const result = validatePostalCodeBusinessPayload(
            data,
            context,
            cache,
            {
                ...options,
                throwOnError: false
            }
        );

        const key = buildPostalCodeKey(
            data.countryId,
            data.stateId,
            data.cityId,
            data.postalCode,
            data.area
        );

        if (!result.errors.length && key && duplicatedKeys.has(key)) {
            result.errors.push(
                'Combination of Country, State, City, Postal Code and Area is duplicated within this upload file'
            );
        }


        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };

    }).filter((item) => item.errors.length || item.proceedData);
}


module.exports = {
    validatePostalCodeBusinessRows
};