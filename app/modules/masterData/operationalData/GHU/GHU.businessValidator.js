'use strict';

const commonUtil = require('../../../../shared/helpers/commonUtil');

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
                .map((row) => (row?.data ? row.data[field] : row[field]))
                .filter((value) => !isBlank(value))
                .map((value) => String(value).trim())
        )
    );
}

async function buildGHUBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const ghuCodes = collectKeys(dataRows, 'ghuCode');

    const existingItems = await db.MST_INV_Item.findMany({
        where: {

            deleted: false,
            ghu: true,
              ...(clientId ? { clientId } : {}),
              ...(companyId ? { companyId } : {}),
              nameCode: {
                in: ghuCodes
            }
        },
        select: {
            id: true,
            nameCode: true,
            ghu: true
        }
    });


    const existingItemMap = new Map();

    existingItems.forEach((item) => {

        const key = normalizeKey(item.nameCode);

        if (key) {
            existingItemMap.set(key, item);
        }

    });


    return {
        existingItemMap
    };

}

async function validateGHUBusinessPayload(data, context, cache, db, options = {}) {
    const errors = [];
    const payload = { ...data };

    if (isBlank(payload.ghuCode)) {
        errors.push('Ghu Code is required');
    }
    if (isBlank(payload.description)) {
        errors.push('Description is required');
    }

    const ghuKey = normalizeKey(payload.ghuCode);

    const existingItem = cache?.existingItemMap?.get(ghuKey);

    if (!existingItem) {
        errors.push(
            `Selected GHU Code must be an item where GHU = Yes`
        );
    } else {
        payload.ghuCodeId = existingItem.id;
    }

if (!errors.length && payload.ghuCodeId) {

    const existingGHU = await db.MST_OPS_GHU.findFirst({
        where: {
            deleted: false,
            clientId: context.clientId,
            companyId: context.companyId,
            ghuCodeId: payload.ghuCodeId
        },
        select: {
            id: true
        }
    });

    if (existingGHU) {
        errors.push(
            `GHU "${payload.ghuCode}" already exists in the system`
        );
    }
}

return {
    errors,
    payload
};
}


async function validateGHUBusinessRows(rows, context, db, options = {}) {

    if (!rows?.length) return [];

    const cache = await buildGHUBusinessCache(rows, context, db);

    const validatedRows = [];

    for (const row of rows) {

        const data = row.data || {};

        const result = await validateGHUBusinessPayload(
            data,
            context,
            cache,
            db,
            {
                ...options,
                throwOnError: false
            }
        );

        validatedRows.push({
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        });


    }
    const rowsNeedingCode = validatedRows.filter(
        r => r.proceedData && isBlank(r.proceedData.code)
    );

    if (rowsNeedingCode.length > 0) {

        const firstCode = await commonUtil.autoGenerateCode(
            'MST_OPS_GHU',
            'GHU',
            'code',
            context.clientId,
            context.companyId,
            db
        );

        const firstMatch = firstCode.match(/(GHU)(\d+)$/);

        const prefix = firstMatch ? firstMatch[1] : 'GHU';

        let nextNumber = firstMatch
            ? parseInt(firstMatch[2], 10)
            : 1;

        for (const row of rowsNeedingCode) {

            const code =
                prefix + String(nextNumber).padStart(3, '0');

            row.proceedData.code = code;

            row.proceedData.nameCode =
                `${row.proceedData.description} (${code})`;

            nextNumber++;
        }
    }

    return validatedRows.filter(
        item => item.errors.length || item.proceedData
    );
}

module.exports = {
    validateGHUBusinessRows
};