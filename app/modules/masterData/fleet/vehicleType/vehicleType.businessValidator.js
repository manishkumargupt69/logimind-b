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

async function buildVehicleTypeBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const types = collectKeys(dataRows, 'vehicleType');

    if (!types.length) {
        return { existingTypes: new Set() };
    }

    const existingRecords = await db.MST_FLT_Vehicle_Type.findMany({
        where: {
            vehicleType: { in: types },
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {})
        },
        select: { id: true, vehicleType: true }
    });

    const existingTypes = new Set();
    existingRecords.forEach((record) => {
        const normType = normalizeKey(record.vehicleType);
        if (normType) existingTypes.add(normType);
    });

    return { existingTypes };
}

async function validateVehicleTypeBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildVehicleTypeBusinessCache(rows, context, db);

    const seenTypes = new Set();
    const duplicatedTypes = new Set();

    for (const row of rows) {
        const data = row.data || {};
        const normType = normalizeKey(data.vehicleType);

        if (normType) {
            if (seenTypes.has(normType)) duplicatedTypes.add(normType);
            seenTypes.add(normType);
        }
    }

    return rows.map((row) => {
        const data = row.data || {};
        const errors = [];

        if (isBlank(data.vehicleType)) {
            errors.push('vehicleType is required');
        }

        const normType = normalizeKey(data.vehicleType);
        if (normType) {
            if (duplicatedTypes.has(normType)) {
                errors.push(`Vehicle type "${data.vehicleType}" is duplicated within this upload file`);
            } else if (cache.existingTypes.has(normType)) {
                errors.push(`Vehicle type "${data.vehicleType}" already exists in the system`);
            }
        }

        return {
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : { ...data }
        };
    });
}

module.exports = {
    validateVehicleTypeBusinessRows
};
