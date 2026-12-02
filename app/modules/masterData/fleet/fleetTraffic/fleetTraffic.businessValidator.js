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

async function buildFleetTrafficBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const names = collectKeys(dataRows, 'fleetTrafficName');

    if (!names.length) {
        return { existingNames: new Set() };
    }

    const existingRecords = await db.MST_FLT_Fleet_Traffic.findMany({
        where: {
            fleetTrafficName: { in: names },
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {})
        },
        select: { id: true, fleetTrafficName: true }
    });

    const existingNames = new Set();
    existingRecords.forEach((record) => {
        const normName = normalizeKey(record.fleetTrafficName);
        if (normName) existingNames.add(normName);
    });

    return { existingNames };
}

async function validateFleetTrafficBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildFleetTrafficBusinessCache(rows, context, db);

    const seenNames = new Set();
    const duplicatedNames = new Set();

    for (const row of rows) {
        const data = row.data || {};
        const normName = normalizeKey(data.fleetTrafficName);

        if (normName) {
            if (seenNames.has(normName)) duplicatedNames.add(normName);
            seenNames.add(normName);
        }
    }

    return rows.map((row) => {
        const data = row.data || {};
        const errors = [];

        if (isBlank(data.fleetTrafficName)) errors.push('fleetTrafficName is required');

        let branchKey = data.branchId;
        if (isBlank(branchKey)) {
            if (typeof data.branch === 'string' && !isBlank(data.branch)) {
                branchKey = data.branch.trim();
            } else if (typeof data.branch === 'object' && data.branch !== null) {
                branchKey = data.branch.id || data.branch.branchName;
            }
        }
        if (isBlank(branchKey)) {
            errors.push('branch is required');
        }

        let supervisorKey = data.fleetSupervisorId;
        if (isBlank(supervisorKey)) {
            if (typeof data.fleetSupervisor === 'string' && !isBlank(data.fleetSupervisor)) {
                supervisorKey = data.fleetSupervisor.trim();
            } else if (typeof data.fleetSupervisor === 'object' && data.fleetSupervisor !== null) {
                supervisorKey = data.fleetSupervisor.id || data.fleetSupervisor.firstName || data.fleetSupervisor.fullName;
            }
        }
        if (isBlank(supervisorKey)) {
            errors.push('fleetSupervisor is required');
        }

        const normName = normalizeKey(data.fleetTrafficName);
        if (normName) {
            if (duplicatedNames.has(normName)) {
                errors.push(`Fleet Traffic name "${data.fleetTrafficName}" is duplicated within this upload file`);
            } else if (cache.existingNames.has(normName)) {
                errors.push(`Fleet Traffic name "${data.fleetTrafficName}" already exists in the system`);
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
    validateFleetTrafficBusinessRows
};
