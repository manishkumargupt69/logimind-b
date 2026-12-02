'use strict';

const commonUtil = require('../../../../shared/helpers/commonUtil');

const ShipPointPrefix = 'SHIP';

function isBlank(value) {
    return value === undefined || value === null || String(value).trim() === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function chunkArray(items, size = 1000) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) {
        chunks.push(items.slice(i, i + size));
    }
    return chunks;
}

async function validateShipPointBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];
    const results = [];

    const clientId = context?.clientId;
    const companyId = context?.companyId;

    const clientWhere = clientId === 1000
        ? { clientId }
        : { clientId: { in: [clientId, 1000] } };

    const baseWhere = {
        deleted: false,
        ...clientWhere,
        ...(companyId ? { companyId } : {})
    };

    const CHUNK_SIZE = 1000;

    // ── 1. Batch collect all customer identifiers and codes ────────────────
    const customerCodes = new Set();
    const customerIds = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        if (data.customerId) customerIds.add(String(data.customerId).trim());
        if (!isBlank(data.customer)) {
            const raw = String(data.customer).trim();
            customerCodes.add(raw);
            const match = raw.match(/\(([^)]+)\)\s*$/);
            if (match) customerCodes.add(match[1].trim());
        }
    });

    // ── 2. Batch fetch Customers into Memory Cache (Indexed Code Search) ───
    const customerCacheById = new Map();
    const customerCacheByLookup = new Map();

    const allCustomerCodes = Array.from(customerCodes);
    const allCustomerIds = Array.from(customerIds);

    if (allCustomerIds.length) {
        for (const chunk of chunkArray(allCustomerIds, CHUNK_SIZE)) {
            const custs = await db.MST_CC_Customer.findMany({
                where: { id: { in: chunk }, deleted: false },
                select: { id: true, name: true, code: true, nameCode: true }
            });
            custs.forEach((c) => {
                customerCacheById.set(c.id, c);
                if (c.code) {
                    customerCacheByLookup.set(normalizeKey(c.code), c);
                    customerCacheByLookup.set(String(c.code).trim(), c);
                }
            });
        }
    }

    if (allCustomerCodes.length) {
        const upperCodes = allCustomerCodes.map((c) => String(c).toUpperCase());
        const uniqueCodes = [...new Set([...allCustomerCodes, ...upperCodes])];

        for (const chunk of chunkArray(uniqueCodes, CHUNK_SIZE)) {
            const custs = await db.MST_CC_Customer.findMany({
                where: {
                    deleted: false,
                    ...clientWhere,
                    ...(companyId ? { companyId } : {}),
                    code: { in: chunk }
                },
                select: { id: true, name: true, code: true, nameCode: true }
            });
            custs.forEach((c) => {
                customerCacheById.set(c.id, c);
                if (c.code) {
                    customerCacheByLookup.set(normalizeKey(c.code), c);
                    customerCacheByLookup.set(String(c.code).trim(), c);
                }
            });
        }
    }

    // ── 3. Pre-compute Name for all rows & resolve customer ────────────────
    const computedRows = rows.map((row) => {
        const data = row.data || {};
        const payload = { ...data };
        const errors = [];

        // Normalize Geofencing enum
        if (payload.Geofencing) {
            const geoStatus = String(payload.Geofencing).trim().toUpperCase();
            if (['YES', 'NO', 'NOT_REQUIRED'].includes(geoStatus)) {
                payload.Geofencing = geoStatus;
            } else {
                delete payload.Geofencing;
            }
        } else {
            payload.Geofencing = null;
        }

        // Check Type
        const typeStr = String(payload.type || '').trim().toLowerCase();
        const isConsignorConsignee = typeStr === 'consignor-consignee' || typeStr === 'consignor consignee';

        if (isConsignorConsignee) {
            const rawConsigneeType = String(payload.consigneeType || '').trim().toUpperCase();
            if (!rawConsigneeType) {
                errors.push('Consignee Type is required when Type is Consignor-Consignee (must be OWN or DEALER)');
            } else if (!['OWN', 'DEALER'].includes(rawConsigneeType)) {
                errors.push(`Invalid Consignee Type "${payload.consigneeType}". Allowed values are OWN or DEALER`);
            } else {
                payload.consigneeType = rawConsigneeType;
            }

            // Customer resolution from cache (by ID or Code)
            let cust = null;
            if (payload.customerId && customerCacheById.has(payload.customerId)) {
                cust = customerCacheById.get(payload.customerId);
            } else if (!isBlank(payload.customer)) {
                const rawCust = String(payload.customer).trim();
                cust = customerCacheByLookup.get(normalizeKey(rawCust)) || customerCacheByLookup.get(rawCust);
                if (!cust) {
                    const match = rawCust.match(/\(([^)]+)\)\s*$/);
                    if (match) {
                        const extracted = match[1].trim();
                        cust = customerCacheByLookup.get(normalizeKey(extracted)) || customerCacheByLookup.get(extracted);
                    }
                }
            }

            if (!cust && !payload.customerId && isBlank(payload.customer)) {
                errors.push('Customer is required when Type is Consignor-Consignee');
            } else if (!cust && !isBlank(payload.customer)) {
                errors.push(`Customer "${payload.customer}" not found in system`);
            } else if (cust) {
                payload.customerId = cust.id;
                payload.customerName = cust.name;
            }

            if (payload.consigneeType === 'DEALER') {
                payload.dealerName = isBlank(payload.dealerName) ? null : String(payload.dealerName).trim();
            } else {
                payload.dealerName = null;
            }

            const baseTypePart = payload.consigneeType === 'DEALER'
                ? (payload.dealerName || 'DEALER')
                : 'OWN';
            const customerPart = payload.customerName || payload.customer || '';
            const nameParts = [baseTypePart, customerPart, payload.city, payload.postalCode]
                .filter((part) => !isBlank(part));
            payload.name = nameParts.join(' - ');
        } else {
            payload.consigneeType = null;
            payload.dealerName = null;
            payload.customerId = null;
            payload.customerName = null;

            const nameParts = [payload.additionalName, payload.city, payload.postalCode]
                .filter((part) => !isBlank(part));
            payload.name = nameParts.join(' - ');
        }

        if (isBlank(payload.name)) {
            errors.push('Name could not be generated — required name fields are missing');
        }

        return { row, payload, errors, isConsignorConsignee };
    });

    // ── 4. Batch query existing ShipPoint codes in DB for Upsert ─────────
    const existingByCode = new Map();

    if (options.checkDuplicate !== false) {
        const codesToQuery = Array.from(new Set(
            computedRows
                .map((r) => r.payload.code || r.payload.shipPointCode)
                .filter((c) => !isBlank(c))
        ));

        if (codesToQuery.length) {
            for (const chunk of chunkArray(codesToQuery, CHUNK_SIZE)) {
                const found = await db.MST_OPS_ShipPoint.findMany({
                    where: { ...baseWhere, code: { in: chunk } },
                    select: { id: true, code: true, name: true }
                });
                found.forEach((s) => {
                    const norm = normalizeKey(s.code);
                    if (norm && !existingByCode.has(norm)) existingByCode.set(norm, s);
                });
            }
        }
    }

    // ── 5. Auto-code generation base counter ──────────────────────────────
    let nextAutoNumber = 1;
    if (options.autoGenerateCode !== false) {
        const latestRecord = await db.MST_OPS_ShipPoint.findFirst({
            where: {
                ...baseWhere,
                code: { startsWith: ShipPointPrefix }
            },
            orderBy: { code: 'desc' },
            select: { code: true }
        });

        if (latestRecord?.code) {
            const match = latestRecord.code.match(/\d+$/);
            if (match) {
                nextAutoNumber = parseInt(match[0], 10) + 1;
            }
        }
    }

    // ── 6. In-file duplicate code tracker & Final in-memory validation ────
    const seenCodesInFile = new Set();

    for (const item of computedRows) {
        const { row, payload, errors, isConsignorConsignee } = item;

        const manualCodeCandidate = payload.code || payload.shipPointCode;
        const hasManualCode = !isBlank(manualCodeCandidate);

        const isAutoCodeFalse = payload.autoCodeGenerated === false ||
            String(payload.autoCodeGenerated).trim().toLowerCase() === 'false' ||
            String(payload.autoCodeGenerated).trim().toLowerCase() === 'no' ||
            (hasManualCode && isBlank(payload.autoCodeGenerated));

        if (isAutoCodeFalse) {
            const manualCode = manualCodeCandidate;
            if (isBlank(manualCode)) {
                errors.push('code is required when autoCodeGenerated is false');
            } else {
                payload.code = String(manualCode).trim();
                payload.autoCodeGenerated = false;

                const normCode = normalizeKey(payload.code);
                const existingRecordByCode = normCode ? existingByCode.get(normCode) : null;

                if (existingRecordByCode) {
                    // ShipPoint code exists in DB -> mark for UPDATE / UPSERT
                    payload.id = existingRecordByCode.id;
                } else if (!isConsignorConsignee) {
                    // Creating a NEW record with manual code is only allowed for Consignor-Consignee
                    errors.push('Manual code is only allowed when Type is Consignor-Consignee');
                }

                if (normCode && options.checkDuplicate !== false) {
                    if (seenCodesInFile.has(normCode)) {
                        errors.push(`ShipPoint code '${payload.code}' is duplicated within this upload file`);
                    } else {
                        seenCodesInFile.add(normCode);
                    }
                }

                payload.nameCode = `${payload.name} (${payload.code})`;
            }
        } else if (!errors.length && options.autoGenerateCode !== false) {
            const padded = String(nextAutoNumber++).padStart(3, '0');
            payload.code = ShipPointPrefix + padded;
            payload.autoCodeGenerated = true;
            payload.nameCode = `${payload.name} (${payload.code})`;
        }

        results.push({
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : payload
        });
    }

    return results;
}

module.exports = {
    validateShipPointBusinessRows
};