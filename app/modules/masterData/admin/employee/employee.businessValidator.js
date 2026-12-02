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

function isAutoCodeTrue(val) {
    if (typeof val === 'boolean') return val;
    if (isBlank(val)) return true;
    const s = String(val).trim().toLowerCase();
    return s === 'yes' || s === 'true' || s === '1';
}

async function buildEmployeeBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const codes = collectKeys(dataRows, 'employeeCode');
    const emails = collectKeys(dataRows, 'email');
    const phones = collectKeys(dataRows, 'phoneNumber');

    const OR = [];
    if (codes.length) OR.push({ employeeCode: { in: codes } });
    if (emails.length) OR.push({ email: { in: emails } });
    if (phones.length) OR.push({ phoneNumber: { in: phones } });

    if (!OR.length) {
        return { existingCodes: new Set(), existingEmails: new Set(), existingPhones: new Set() };
    }

    const where = {
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        OR
    };

    const existingRecords = await db.MST_ADM_Employee.findMany({
        where,
        select: { id: true, employeeCode: true, email: true, phoneNumber: true, countryId: true }
    });

    const existingCodes = new Set();
    const existingEmails = new Set();
    const existingPhones = new Set();

    existingRecords.forEach((record) => {
        const normCode = normalizeKey(record.employeeCode);
        const normEmail = normalizeKey(record.email);
        const normPhone = normalizeKey(record.phoneNumber);
        const normCountry = normalizeKey(record.countryId);

        if (normCode) existingCodes.add(normCode);
        if (normEmail) existingEmails.add(normEmail);
        if (normPhone) existingPhones.add(`${normCountry || ''}_${normPhone}`);
    });

    return { existingCodes, existingEmails, existingPhones };
}

async function validateEmployeeBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildEmployeeBusinessCache(rows, context, db);

    const seenCodes = new Set();
    const duplicatedCodes = new Set();
    const seenEmails = new Set();
    const duplicatedEmails = new Set();
    const seenPhones = new Set();
    const duplicatedPhones = new Set();

    let generatedCount = 0;

    for (const row of rows) {
        const data = row.data || {};
        const isAutoCode = isAutoCodeTrue(data.autoCodeGenerated);

        data.autoCodeGenerated = isAutoCode;

        // Auto-generate fullName from firstName, middleName, lastName
        const nameParts = [data.firstName, data.middleName, data.lastName]
            .filter((v) => !isBlank(v))
            .map((v) => String(v).trim());
        if (nameParts.length > 0) {
            data.fullName = nameParts.join(' ');
        }

        // Auto-generate code if autoCodeGenerated is true and employeeCode is missing
        if (isAutoCode && isBlank(data.employeeCode)) {
            generatedCount += 1;
            const baseCode = await commonUtil.autoGenerateCode(
                'MST_ADM_Employee',
                'EMP',
                'employeeCode',
                context.clientId,
                context.companyId
            );
            data.employeeCode = generatedCount > 1 ? `${baseCode}-${generatedCount}` : baseCode;
        }

        if (data.fullName && data.employeeCode) {
            data.nameCode = `${data.fullName} (${data.employeeCode})`;
        }

        const normCode = normalizeKey(data.employeeCode);
        const normEmail = normalizeKey(data.email);
        const normPhone = normalizeKey(data.phoneNumber);
        const normCountry = normalizeKey(data.countryId);
        const phoneKey = normPhone ? `${normCountry || ''}_${normPhone}` : null;

        if (normCode) {
            if (seenCodes.has(normCode)) duplicatedCodes.add(normCode);
            seenCodes.add(normCode);
        }
        if (normEmail) {
            if (seenEmails.has(normEmail)) duplicatedEmails.add(normEmail);
            seenEmails.add(normEmail);
        }
        if (phoneKey) {
            if (seenPhones.has(phoneKey)) duplicatedPhones.add(phoneKey);
            seenPhones.add(phoneKey);
        }
    }

    return rows.map((row) => {
        const data = row.data || {};
        const errors = [];

        // Mandatory fields check
        if (isBlank(data.firstName)) errors.push('firstName is required');
        if (isBlank(data.lastName)) errors.push('lastName is required');
        if (isBlank(data.phoneNumber)) errors.push('phoneNumber is required');
        if (isBlank(data.email)) errors.push('email is required');
        if (isBlank(data.doj)) errors.push('doj is required');
        if (isBlank(data.dob)) errors.push('dob is required');

        if (data.autoCodeGenerated === false && isBlank(data.employeeCode)) {
            errors.push('employeeCode is required when autoCodeGenerated is false');
        }

        const normCode = normalizeKey(data.employeeCode);
        const normEmail = normalizeKey(data.email);
        const normPhone = normalizeKey(data.phoneNumber);
        const normCountry = normalizeKey(data.countryId);
        const phoneKey = normPhone ? `${normCountry || ''}_${normPhone}` : null;

        if (normCode) {
            if (duplicatedCodes.has(normCode)) {
                errors.push(`Employee code "${data.employeeCode}" is duplicated within this upload file`);
            } else if (cache.existingCodes.has(normCode)) {
                errors.push(`Employee code "${data.employeeCode}" already exists in the system`);
            }
        }

        if (normEmail) {
            if (duplicatedEmails.has(normEmail)) {
                errors.push(`Email "${data.email}" is duplicated within this upload file`);
            } else if (cache.existingEmails.has(normEmail)) {
                errors.push(`Email "${data.email}" already exists in the system`);
            }
        }

        if (phoneKey) {
            if (duplicatedPhones.has(phoneKey)) {
                errors.push(`Phone number "${data.phoneNumber}" is duplicated within this upload file for this country`);
            } else if (cache.existingPhones.has(phoneKey)) {
                errors.push(`Phone number "${data.phoneNumber}" already exists in the system for this country`);
            }
        }

        return {
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : data
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

const AppError = require('../../../../shared/errors/AppError');

async function prepareEmployeeBusinessPayload(data, context, db, options = {}) {
    const rows = [{ rowIndex: 1, data }];
    const validatedRows = await validateEmployeeBusinessRows(rows, context, db, options);
    const rowResult = validatedRows[0];

    if (rowResult?.errors?.length && options.throwOnError !== false) {
        throw AppError.badRequest(rowResult.errors.join('; '));
    }

    return { errors: rowResult?.errors || [], payload: rowResult?.proceedData || data };
}

module.exports = {
    isAutoCodeTrue,
    buildEmployeeBusinessCache,
    prepareEmployeeBusinessPayload,
    validateEmployeeBusinessRows
};
