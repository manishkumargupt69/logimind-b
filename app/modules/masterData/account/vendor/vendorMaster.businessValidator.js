'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toLowerCase();
}

function collectMultiValueKeys(rows, field) {
    const keys = new Set();

    rows.forEach((row) => {
        const raw = row.data ? row.data[field] : row[field];
        String(raw || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .forEach((name) => keys.add(name));
    });

    return Array.from(keys);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const TAN_REGEX = /^[A-Z]{4}[0-9]{5}[A-Z]{1}$/;


async function buildVendorMasterBusinessCache(rows, context, prisma) {
    const vendorTypeNames = collectMultiValueKeys(rows, 'vendorTypes');
    const branchNames = collectMultiValueKeys(rows, 'associatedBranches');

    const [vendorTypeRows, branchRows, approvedStatus] = await Promise.all([
        vendorTypeNames.length
            ? prisma.MST_GBL_GeneralCode.findMany({
                where: {
                    codeValue: {
                        in: vendorTypeNames,
                        mode: 'insensitive'
                    },
                    deleted: false
                },
                select: {
                    id: true,
                    codeValue: true,
                    codeType: true
                }
            })
            : [],
        branchNames.length
            ? prisma.MST_ADM_Branch.findMany({
                where: {
                    branchName: {
                        in: branchNames,
                        mode: 'insensitive'
                    },
                    ...(context.companyId ? { companyId: context.companyId } : {}),
                    deleted: false
                },
                select: {
                    id: true,
                    branchName: true
                }
            })
            : [],
        prisma.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: 'VendorStatus',
                codeValue: { equals: 'Approved', mode: 'insensitive' },
                deleted: false
            },
            select: { id: true }
        })
    ]);

    const vendorTypeMap = new Map();

    vendorTypeRows.forEach((vt) => {
        const key = normalizeKey(vt.codeValue);
        if (key) vendorTypeMap.set(key, vt);
    });

    const branchMap = new Map();

    branchRows.forEach((b) => {
        const key = normalizeKey(b.branchName);
        if (key) branchMap.set(key, b);
    });

    return { vendorTypeMap, branchMap, approvedStatusId: approvedStatus?.id };
}

function resolveMultiValueLov(raw, map, errors, label) {
    const names = String(raw || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const ids = [];

    for (const name of names) {
        const record = map.get(normalizeKey(name));
        if (!record) {
            errors.push(`${label} "${name}" not found`);
        } else {
            ids.push(record.id);
        }
    }

    return ids;
}

function validateVendorMasterBusinessPayload(data, cache) {
    const errors = [];
    const payload = { ...data };

    if (isBlank(payload.name))              errors.push('Name is required');
    if (isBlank(payload.vendorTypes))       errors.push('Vendor Types is required');
    if (isBlank(payload.contactPerson))     errors.push('Contact Person is required');
    if (isBlank(payload.mobile))            errors.push('Mobile is required');
    if (isBlank(payload.email))             errors.push('Email is required');
    if (isBlank(payload.paymentTerm))       errors.push('Payment Term is required');
    if (isBlank(payload.associatedBranches))errors.push('Associated Branch is required');
    if (isBlank(payload.address1))          errors.push('Address 1 is required');
    if (isBlank(payload.country))           errors.push('Country Code is required');
    if (isBlank(payload.state))             errors.push('State Name is required');
    if (isBlank(payload.city))              errors.push('City Name is required');
    if (isBlank(payload.postalCode))        errors.push('Postal Code is required');
    if (isBlank(payload.panNo))             errors.push('PAN No is required');
    if (isBlank(payload.tanNo))             errors.push('TAN No is required');

    if (!isBlank(payload.email) && !EMAIL_REGEX.test(String(payload.email).trim())) {
        errors.push(`Email "${payload.email}" is not a valid email address`);
    }

    if (!isBlank(payload.mobile) && !MOBILE_REGEX.test(String(payload.mobile).trim())) {
        errors.push(`Mobile "${payload.mobile}" is not a valid 10-digit mobile number`);
    }

    if (!isBlank(payload.panNo) && !PAN_REGEX.test(String(payload.panNo).trim().toUpperCase())) {
        errors.push(`PAN No "${payload.panNo}" is not a valid PAN format`);
    }

    if (!isBlank(payload.tanNo) && !TAN_REGEX.test(String(payload.tanNo).trim().toUpperCase())) {
        errors.push(`TAN No "${payload.tanNo}" is not a valid TAN format`);
    }

    if (!isBlank(payload.tdsPercentage)) {
        const parsedTdsPercentage = Number(payload.tdsPercentage);
        if (typeof payload.tdsPercentage === 'boolean' || !Number.isFinite(parsedTdsPercentage) || parsedTdsPercentage < 0 || parsedTdsPercentage > 100) {
            errors.push(`TDS Percentage "${payload.tdsPercentage}" must be a valid number between 0 and 100`);
        } else {
            payload.tdsPercentage = parsedTdsPercentage;
        }
    } else if (Object.prototype.hasOwnProperty.call(payload, 'tdsPercentage')) {
        payload.tdsPercentage = null;
    }

    // vendorTypes / associatedBranches are relations to join tables
    // (MST_ACT_Vendor_Type, MST_ACT_Vendor_Associated_Branch), not scalar FK
    // columns on MST_ACT_Vendor. A flat `vendorTypeIds` array has no matching
    // Prisma field, so downstream nested writes end up empty. Instead we build
    // the nested `create` shape Prisma expects for the relation itself.
    if (!isBlank(payload.vendorTypes)) {
        const ids = resolveMultiValueLov(
            payload.vendorTypes, cache.vendorTypeMap, errors, 'Vendor type'
        );
        payload.vendorTypes = {
            create: ids.map((typeId) => ({ typeId }))
        };
    } else {
        payload.vendorTypes = { create: [] };
    }

    if (!isBlank(payload.associatedBranches)) {
        const ids = resolveMultiValueLov(
            payload.associatedBranches, cache.branchMap, errors, 'Associated branch'
        );
        payload.associatedBranches = {
            create: ids.map((branchId) => ({ branchId }))
        };
    } else {
        payload.associatedBranches = { create: [] };
    }

    return { errors, payload };
}

async function validateVendorMasterBusinessRows(rows, context = {}, prisma) {
    if (!rows?.length) return [];

    const cache = await buildVendorMasterBusinessCache(rows, context, prisma);

    const seenCodes = new Set();
    const duplicateCodes = new Set();

    rows.forEach((row) => {
        const code = normalizeKey(row.data?.code);
        if (!code) return;
        if (seenCodes.has(code)) duplicateCodes.add(code);
        seenCodes.add(code);
    });

    const codesToCheck = Array.from(seenCodes);
    const existingVendors = codesToCheck.length ? await prisma.MST_ACT_Vendor.findMany({
        where: {
            code: { in: codesToCheck, mode: 'insensitive' },
            clientId: context.clientId,
            deleted: false
        },
        select: { code: true }
    }) : [];

    const existingCodeSet = new Set(existingVendors.map((v) => normalizeKey(v.code)));

    return Promise.all(rows.map(async (row) => {
        const data = row.data || {};
        const result = validateVendorMasterBusinessPayload(data, cache);
        const { errors, payload } = result;

        const code = normalizeKey(data.code);

        if (code) {
            if (duplicateCodes.has(code)) {
                errors.push(`Vendor code "${data.code}" is duplicated in this file`);
            } else if (existingCodeSet.has(code)) {
                errors.push(`Vendor code "${data.code}" already exists`);
            }
        }

        if (data.name && data.code) {
            payload.nameCode = `${data.name} (${data.code})`;
        }

        if (cache.approvedStatusId) {
            payload.statusId = cache.approvedStatusId;
        }

        return {
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : payload
        };
    }));
}

module.exports = { validateVendorMasterBusinessRows };