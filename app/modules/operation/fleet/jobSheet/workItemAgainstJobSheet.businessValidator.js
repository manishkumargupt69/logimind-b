'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function parseStrictDate(value) {
    if (isBlank(value)) return null;
    const parsed = value instanceof Date ? value : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function collectIds(rows, field) {
    return Array.from(new Set(
        (rows || [])
            .map((row) => (row?.data ? row.data[field] : row[field]))
            .filter((value) => !isBlank(value))
            .map((v) => String(v).trim())
    ));
}

async function buildWorkItemAgainstJobSheetBusinessCache(rows, context, prisma) {
    const clientId = context?.clientId ? Number(context.clientId) : null;
    const companyId = context?.companyId;
    const dataRows = rows || [];

    const vehicleIds = collectIds(dataRows, 'vehicleId');
    const workItemIds = collectIds(dataRows, 'workItemId');
    const jobSheetIds = collectIds(dataRows, 'jobSheetId');

    const cache = {
        vehicleMap: new Map(),
        workItemMap: new Map(),
        jobSheetMap: new Map(),
    };

    if (vehicleIds.length && prisma.MST_FLT_Vehicle) {
        const vehicles = await prisma.MST_FLT_Vehicle.findMany({
            where: {
                id: { in: vehicleIds },
                ...(clientId ? { clientId: { in: [clientId, 1000] } } : {})
            },
            select: { id: true, vehicleNumber: true }
        });
        vehicles.forEach((v) => cache.vehicleMap.set(v.id, v));
    }

    if (workItemIds.length && prisma.MST_INV_Item) {
        const items = await prisma.MST_INV_Item.findMany({
            where: {
                id: { in: workItemIds },
                deleted: false,
            },
            select: { id: true, itemName: true, itemCode: true }
        });
        items.forEach((i) => cache.workItemMap.set(i.id, i));
    }

    if (jobSheetIds.length && prisma.FLT_JobSheet_Header) {
        const jobSheets = await prisma.FLT_JobSheet_Header.findMany({
            where: {
                id: { in: jobSheetIds }
            },
            select: { id: true, jobSheetNumber: true }
        });
        jobSheets.forEach((j) => cache.jobSheetMap.set(j.id, j));
    }

    return cache;
}

function validateWorkItemAgainstJobSheetPayload(data, context, cache = {}) {
    const errors = [];
    const payload = { ...data };

    if (isBlank(payload.workItemId)) {
        errors.push('Work Item is required');
    } else if (cache.workItemMap && !cache.workItemMap.has(payload.workItemId)) {
        errors.push('Work Item not found in master data');
    }

    if (!isBlank(payload.vehicleId) && cache.vehicleMap && !cache.vehicleMap.has(payload.vehicleId)) {
        errors.push('Vehicle not found in master data');
    }

    if (!isBlank(payload.jobSheetId) && cache.jobSheetMap && !cache.jobSheetMap.has(payload.jobSheetId)) {
        errors.push('JobSheet Number not found');
    }

    if (isBlank(payload.workShopType)) {
        errors.push('Workshop Type is required');
    }

    if (!isBlank(payload.kmReading)) {
        const km = Number(payload.kmReading);
        if (Number.isNaN(km) || km < 0) {
            errors.push('Km Reading must be a non-negative number');
        }
    }

    if (!isBlank(payload.nextServiceKm)) {
        const nextKm = Number(payload.nextServiceKm);
        if (Number.isNaN(nextKm) || nextKm < 0) {
            errors.push('Next Service Km must be a non-negative number');
        } else if (!isBlank(payload.kmReading) && nextKm <= Number(payload.kmReading)) {
            errors.push('Next Service Km must be greater than Km Reading');
        }
    }

    if (!isBlank(payload.currentDate)) {
        const dateObj = parseStrictDate(payload.currentDate);
        if (!dateObj) {
            errors.push('Current Date must be a valid date');
        }
    }

    return errors;
}

async function validateWorkItemAgainstJobSheetBusinessRows(rows, context, prisma) {
    if (!rows?.length) return [];

    const cache = await buildWorkItemAgainstJobSheetBusinessCache(rows, context, prisma);
    const resultsByRowIndex = new Map();
    const duplicateKeySet = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const errors = validateWorkItemAgainstJobSheetPayload(data, context, cache);

        if (data.vehicleId && data.workItemId && data.currentDate) {
            const dateStr = parseStrictDate(data.currentDate)?.toISOString()?.slice(0, 10) || data.currentDate;
            const dupKey = `${data.vehicleId}__${data.workItemId}__${dateStr}`;
            if (duplicateKeySet.has(dupKey)) {
                errors.push('Duplicate entry for same vehicle, work item, and date in this file');
            } else {
                duplicateKeySet.add(dupKey);
            }
        }

        resultsByRowIndex.set(row.rowIndex, {
            rowIndex: row.rowIndex,
            errors,
            proceedData: null
        });
    });

    return rows.map((row) => resultsByRowIndex.get(row.rowIndex) || {
        rowIndex: row.rowIndex,
        errors: [],
        proceedData: null
    });
}

module.exports = {
    buildWorkItemAgainstJobSheetBusinessCache,
    validateWorkItemAgainstJobSheetPayload,
    validateWorkItemAgainstJobSheetBusinessRows
};
