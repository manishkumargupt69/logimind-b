'use strict';

const commonUtil = require('../../../../shared/helpers/commonUtil');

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

async function buildDepartmentBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const names = collectKeys(dataRows, 'name');
    const codes = collectKeys(dataRows, 'code');

    const OR = [];
    if (names.length) OR.push({ name: { in: names } });
    if (codes.length) OR.push({ code: { in: codes } });

    if (!OR.length) {
        return { existingNames: new Set(), existingCodes: new Set() };
    }

    const where = {
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        OR
    };

    const existingRecords = await db.MST_GBL_Department.findMany({
        where,
        select: { id: true, name: true, code: true }
    });

    const existingNames = new Set();
    const existingCodes = new Set();

    existingRecords.forEach((record) => {
        const normName = normalizeKey(record.name);
        const normCode = normalizeKey(record.code);

        if (normName) existingNames.add(normName);
        if (normCode) existingCodes.add(normCode);
    });

    return { existingNames, existingCodes };
}

async function validateDepartmentBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildDepartmentBusinessCache(rows, context, db);

    const seenNames = new Set();
    const duplicatedNames = new Set();
    const seenCodes = new Set();
    const duplicatedCodes = new Set();

    let generatedCount = 0;

    for (const row of rows) {
        const data = row.data || {};

        if (isBlank(data.code) && !isBlank(data.name)) {
            generatedCount += 1;
            const baseCode = await commonUtil.autoGenerateCode(
                'MST_GBL_Department',
                'DEP',
                'code',
                context.clientId,
                context.companyId
            );
            data.code = generatedCount > 1 ? `${baseCode}-${generatedCount}` : baseCode;
        }

        if (!isBlank(data.name) && !isBlank(data.code)) {
            data.nameCode = `${data.name} (${data.code})`;
        }

        const normName = normalizeKey(data.name);
        const normCode = normalizeKey(data.code);

        if (normName) {
            if (seenNames.has(normName)) duplicatedNames.add(normName);
            seenNames.add(normName);
        }
        if (normCode) {
            if (seenCodes.has(normCode)) duplicatedCodes.add(normCode);
            seenCodes.add(normCode);
        }
    }

    return rows.map((row) => {
        const data = row.data || {};
        const errors = [];

        if (isBlank(data.name)) errors.push('name is required');

        const normName = normalizeKey(data.name);
        const normCode = normalizeKey(data.code);

        if (normName) {
            if (duplicatedNames.has(normName)) {
                errors.push(`Department name "${data.name}" is duplicated within this upload file`);
            } else if (cache.existingNames.has(normName)) {
                errors.push(`Department name "${data.name}" already exists in the system`);
            }
        }

        if (normCode) {
            if (duplicatedCodes.has(normCode)) {
                errors.push(`Department code "${data.code}" is duplicated within this upload file`);
            } else if (cache.existingCodes.has(normCode)) {
                errors.push(`Department code "${data.code}" already exists in the system`);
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
    validateDepartmentBusinessRows
};
