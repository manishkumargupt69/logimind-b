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

function buildPmScheduleKey(makeId, modelId, workGroupId, workItemId) {
    if (isBlank(makeId) || isBlank(modelId) || isBlank(workGroupId) || isBlank(workItemId)) {
        return null;
    }
    return `${String(makeId).trim()}__${String(modelId).trim()}__${String(workGroupId).trim()}__${String(workItemId).trim()}`;
}

async function buildPmScheduleBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const makeIds = collectIds(dataRows, 'makeId');
    const modelIds = collectIds(dataRows, 'modelId');

    if (!makeIds.length || !modelIds.length) {
        return { existingScheduleKeys: new Set() };
    }

    const where = {
        deleted: false,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        makeId: { in: makeIds },
        modelId: { in: modelIds }
    };

    const existingHeaders = await db.MST_FLT_PM_Schedule_Header.findMany({
        where,
        select: {
            id: true,
            makeId: true,
            modelId: true,
            details: {
                select: {
                    workGroupId: true,
                    workItemId: true
                }
            }
        }
    });

    const existingScheduleKeys = new Set();
    existingHeaders.forEach((header) => {
        (header.details || []).forEach((detail) => {
            const key = buildPmScheduleKey(header.makeId, header.modelId, detail.workGroupId, detail.workItemId);
            if (key) existingScheduleKeys.add(key);
        });
    });

    return { existingScheduleKeys };
}

function validatePmScheduleBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    if (isBlank(payload.makeId)) {
        errors.push('Make is required');
    }
    if (isBlank(payload.modelId)) {
        errors.push('Model is required');
    }
    if (isBlank(payload.workGroupId)) {
        errors.push('Work Group is required');
    }
    if (isBlank(payload.workItemId)) {
        errors.push('Work Item is required');
    }

    const hasRunKm = !isBlank(payload.everyRunKm);
    const hasPeriodDays = !isBlank(payload.periodDays);

    if (!hasRunKm && !hasPeriodDays) {
        errors.push('At least one of everyRunKm or periodDays is required');
    }

    if (hasRunKm) {
        const km = Number(payload.everyRunKm);
        if (Number.isNaN(km) || km <= 0) {
            errors.push('everyRunKm must be a positive number');
        }
    }

    if (hasPeriodDays) {
        const days = Number(payload.periodDays);
        if (Number.isNaN(days) || days <= 0 || !Number.isInteger(days)) {
            errors.push('periodDays must be a positive integer');
        }
    }

    const key = buildPmScheduleKey(payload.makeId, payload.modelId, payload.workGroupId, payload.workItemId);

    if (key && options.checkDuplicate !== false && cache?.existingScheduleKeys?.has(key)) {
        errors.push('Preventive maintenance schedule for this Make, Model, Work Group, and Work Item already exists in the system');
    }

    return { errors, payload };
}

async function validatePmScheduleBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildPmScheduleBusinessCache(rows, context, db);
    const seenKeys = new Set();
    const duplicatedKeys = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const key = buildPmScheduleKey(data.makeId, data.modelId, data.workGroupId, data.workItemId);

        if (key) {
            if (seenKeys.has(key)) duplicatedKeys.add(key);
            seenKeys.add(key);
        }
    });

    return rows.map((row) => {
        const data = row.data || {};
        const result = validatePmScheduleBusinessPayload(data, context, cache, {
            ...options,
            throwOnError: false
        });

        const key = buildPmScheduleKey(data.makeId, data.modelId, data.workGroupId, data.workItemId);

        if (key && duplicatedKeys.has(key)) {
            result.errors.push('Combination of Make, Model, Work Group, and Work Item is duplicated within this upload file');
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

module.exports = {
    validatePmScheduleBusinessRows
};
