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

async function buildMaterialBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const materialNames = collectKeys(dataRows, 'materialName');
    const hsnCodes = collectKeys(dataRows, 'hsnCode');

    if (!materialNames.length) {
    return {
        existingMaterialMap: new Map(),
        existingHsnCodeMap: new Map()
    };
}

    const where = {
    deleted: false,
    ...(clientId === 1000
        ? { clientId }
        : { clientId: { in: [clientId, 1000] } }),

    ...(companyId
        ? { companyId: { in: [companyId, ""] } }
        : {}),

    materialName: {
        in: materialNames
    }
};

    const existingMaterials = await db.MST_OPS_Material.findMany({
        where,
        select: {
             id: true,
            materialName: true,
            materialCode: true,
            materialGroupId: true,
            hsnCodeId: true
        }
    });
    const existingHsnCodes = await db.MST_INV_HsnCode.findMany({
    where: {
        deleted: false,
        ...(clientId === 1000
            ? { clientId }
            : { clientId: { in: [clientId, 1000] } }),

        ...(companyId
            ? { companyId: { in: [companyId, ""] } }
            : {}),

        hsnSacCode: {
            in: hsnCodes
        }
    },
    select: {
        id: true,
        hsnSacCode: true
    }
});
    const existingMaterialMap = new Map();

    existingMaterials.forEach((material) => {
        const key = normalizeKey(material.materialName);
        if (key) existingMaterialMap.set(key,material);
    });
    const existingHsnCodeMap = new Map();

existingHsnCodes.forEach((hsn) => {
    const key = normalizeKey(hsn.hsnSacCode);
    if (key) existingHsnCodeMap.set(key, hsn);
});

    return { existingMaterialMap , existingHsnCodeMap};
}

function validateMaterialBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };

    if (isBlank(payload.materialName)) {
        errors.push('materialName is required');
    }

    if (isBlank(payload.materialGroupId)) {
        errors.push('materialGroupId is required');
    }

    if (isBlank(payload.hsnCode)) {
        errors.push('hsnCode is required');
    } else if (!isBlank(payload.hsnCodeId)) {
        // hsnCodeId already resolved by the mapping/lookup step — trust it, skip re-validation
    } else {
        const hsnCodeKey = normalizeKey(payload.hsnCode);
        const existingHsnCode = cache?.existingHsnCodeMap?.get(hsnCodeKey);

        if (existingHsnCode) {
            payload.hsnCodeId = existingHsnCode.id;
        } else {
            errors.push(
                `HSN Code "${payload.hsnCode}" does not exist in the system`
            );
        }
    }

    if (typeof payload.instruction === 'string') {
        payload.instruction = payload.instruction
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }

    const materialNameKey = normalizeKey(payload.materialName);
    const existingMaterial = cache?.existingMaterialMap?.get(materialNameKey);
  

    if (existingMaterial) {
        errors.push(
            `Material "${payload.materialName}" Already exist in the system`
        );
    }

    return { errors, payload };
}

async function validateCustomerMaterialBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const cache = await buildMaterialBusinessCache(rows, context, db);

    const seenMaterialNames = new Set();
    const duplicatedMaterialNames = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const key = normalizeKey(data.materialName);

        if (key) {
            if (seenMaterialNames.has(key)) {
                duplicatedMaterialNames.add(key);
            }
            seenMaterialNames.add(key);
        }
    });

    const validatedRows = rows.map((row) => {
        const data = row.data || {};

        const result = validateMaterialBusinessPayload(
            data,
            context,
            cache,
            {
                ...options,
                throwOnError: false
            }
        );

        const key = normalizeKey(data.materialName);

        if (key && duplicatedMaterialNames.has(key)) {
            result.errors.push(
                `Material "${data.materialName}" is duplicated within this upload file`
            );
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    });

    // Auto-generate materialCode for valid rows that are missing it, using the
    // same autoGenerateCode logic that material.service.js uses.
    const rowsNeedingCode = validatedRows.filter((r) => r.proceedData && isBlank(r.proceedData.materialCode));
    if (rowsNeedingCode.length > 0) {
        // Fetch the next code once (same as service: autoGenerateCode returns the next available code)
        const firstCode = await commonUtil.autoGenerateCode(
            'MST_OPS_Material', 'MAT', 'materialCode', context.clientId, context.companyId, db
        );

        // Extract the numeric portion so subsequent batch rows get MAT002, MAT003 … without
        // re-querying the DB (the DB hasn't been updated yet during validation).
        const firstMatch = firstCode.match(/(MAT)(\d+)$/);
        const prefix = firstMatch ? firstMatch[1] : 'MAT';
        let nextNumber = firstMatch ? parseInt(firstMatch[2], 10) : 1;

        for (const row of rowsNeedingCode) {
            const code = prefix + String(nextNumber).padStart(3, '0');
            row.proceedData.materialCode = code;
            row.proceedData.nameCode = `${row.proceedData.materialName}-${code}`;
            nextNumber++;
        }
    }

    return validatedRows.filter((item) => item.errors.length || item.proceedData);
}

module.exports = {
    validateCustomerMaterialBusinessRows
};