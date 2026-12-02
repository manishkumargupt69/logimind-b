'use strict';

const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { createInventoryTransaction, batchInsertSafe } = require('../inventoryCommonHelper');

/**
 * Validates OnHand Inventory multi-sheet payload (Stock + Serial sheets).
 * Links serials to stocks via lotRef, verifies serial counts for serial-tracked items,
 * and resolves item metadata from lookupCache.
 */
async function validateMultiSheetOnHandInventory(tempRecord, cfg, context, db = prisma, helpers = {}) {
    const { buildLookupCache, validateDBRulesFromCache, getStatusId } = helpers;
    const rawData = tempRecord.rawData || {};
    const stockDef = cfg.sheets.stockSheet;
    const serialDef = cfg.sheets.serialSheet;
    const stocksKey = stockDef.dataKey || 'stocks';
    const serialsKey = serialDef.dataKey || 'serials';

    const stocks = rawData[stocksKey] || [];
    const serials = rawData[serialsKey] || [];

    // 1. Build lookup cache for stock rows
    const rowsForCache = stocks.map((row) => ({ rowData: row.data }));
    const lookupCache = buildLookupCache
        ? await buildLookupCache(rowsForCache, stockDef.mappings, context)
        : {};

    // 2. Validate Stock rows (Header + Lot in 1 row)
    let stockErrors = 0;
    const seenLotRefs = new Set();

    for (const s of stocks) {
        const rowErrors = [];
        const lotRef = String(s.data.lotRef || '').trim();
        const lotNo = String(s.data.lotNo || '').trim();

        if (!lotRef) {
            rowErrors.push('Missing Lot Ref');
        } else if (seenLotRefs.has(lotRef)) {
            rowErrors.push(`Duplicate Lot Ref "${lotRef}" in Stock sheet`);
        } else {
            seenLotRefs.add(lotRef);
        }

        if (!lotNo) {
            rowErrors.push('Missing Lot No');
        }

        const qty = Number(s.data.quantity);
        if (s.data.quantity === null || s.data.quantity === undefined || s.data.quantity === '') {
            rowErrors.push('Missing Quantity');
        } else if (isNaN(qty) || qty < 0) {
            rowErrors.push('Quantity must be a valid number (0 or greater)');
        }

        const rate = Number(s.data.unitRate);
        if (s.data.unitRate !== undefined && s.data.unitRate !== null && s.data.unitRate !== '') {
            if (isNaN(rate) || rate < 0) {
                rowErrors.push('Unit Rate must be 0 or greater');
            }
        }

        if (typeof validateDBRulesFromCache === 'function') {
            const dbErrors = validateDBRulesFromCache(s.data, stockDef.mappings, lookupCache, stockDef.columns);
            rowErrors.push(...dbErrors);
        }

        s.errorMessage = rowErrors.length ? rowErrors.join('; ') : null;
        if (s.errorMessage) {
            s.proceedData = null;
            stockErrors++;
        } else {
            const mappedData = {
                ...s.data,
                quantity: qty,
                unitRate: isNaN(rate) ? 0 : rate,
                lotNo,
                lotRef
            };

            let resolvedItem = null;
            stockDef.mappings.forEach((m) => {
                const val = s.data[m.from];
                const extraKey = m.extraWhere ? JSON.stringify(m.extraWhere) : '';
                const modelKey = `${m.model}__${m.lookup}__${m.from}__${extraKey}`;
                const rawKey = String(val).toLowerCase().trim();
                const normKey = rawKey.replace(/\s+/g, ' ');
                const resolved = lookupCache[modelKey]?.[rawKey] || lookupCache[modelKey]?.[normKey] || lookupCache[m.model]?.[rawKey] || lookupCache[m.model]?.[normKey];
                if (resolved) {
                    mappedData[m.field] = resolved[m.target || 'id'] || resolved.id || resolved;
                    if (m.model === 'MST_INV_Item') {
                        resolvedItem = resolved;
                    }
                } else if (s.data[m.field]) {
                    mappedData[m.field] = s.data[m.field];
                }
            });

            if (resolvedItem) {
                mappedData.itemId = resolvedItem.id;
                mappedData.itemGroupId = resolvedItem.itemGroupId;
                mappedData.itemSubGroupId = resolvedItem.itemSubGroupId;
                mappedData.uom = mappedData.uom || resolvedItem.uom;
                mappedData.serialNumberRequired = Boolean(resolvedItem.serialNumber);
            } else if (mappedData.itemId) {
                const dbItem = await db.MST_INV_Item.findUnique({
                    where: { id: mappedData.itemId },
                    select: { id: true, itemGroupId: true, itemSubGroupId: true, uom: true, serialNumber: true }
                });
                if (dbItem) {
                    mappedData.itemGroupId = mappedData.itemGroupId || dbItem.itemGroupId;
                    mappedData.itemSubGroupId = mappedData.itemSubGroupId || dbItem.itemSubGroupId;
                    mappedData.uom = mappedData.uom || dbItem.uom;
                    mappedData.serialNumberRequired = Boolean(dbItem.serialNumber);
                }
            }
            s.proceedData = mappedData;
        }
    }

    const validStockMap = new Map();
    stocks.filter((s) => !s.errorMessage && s.proceedData).forEach((s) => {
        validStockMap.set(String(s.data.lotRef).trim(), s);
    });

    // 3. Validate Serials
    let serialErrors = 0;
    const seenSerialNos = new Set();
    const fileSerialNos = serials.map((s) => String(s.data.serialNo || '').trim()).filter(Boolean);
    const existingSerials = fileSerialNos.length > 0
        ? await db.INV_OnHand_Serial.findMany({
            where: { serialNo: { in: fileSerialNos } },
            select: { serialNo: true }
        })
        : [];
    const existingSerialSet = new Set(existingSerials.map((e) => e.serialNo.toLowerCase()));

    const serialsByLotRef = new Map();
    for (const s of serials) {
        const rowErrors = [];
        const lotRef = String(s.data.lotRef || '').trim();
        const serialNo = String(s.data.serialNo || '').trim();

        const stockRow = lotRef ? validStockMap.get(lotRef) : null;

        if (!lotRef) {
            rowErrors.push('Missing Lot Ref');
        } else if (!stockRow) {
            rowErrors.push(`Lot Ref "${lotRef}" not found or has validation errors in OnHand_Stock sheet`);
        } else if (!stockRow.proceedData?.serialNumberRequired) {
            const itemName = stockRow.data.itemName || stockRow.data.itemCode || lotRef;
            rowErrors.push(`Item "${itemName}" is non-serialized (serialNumber is false). Serial numbers cannot be provided for this item in Serial sheet`);
        }

        if (!serialNo) {
            rowErrors.push('Missing Serial No');
        } else if (seenSerialNos.has(serialNo.toLowerCase())) {
            rowErrors.push(`Duplicate Serial No "${serialNo}" in Serial sheet`);
        } else if (existingSerialSet.has(serialNo.toLowerCase())) {
            rowErrors.push(`Serial No "${serialNo}" already exists in inventory`);
        } else {
            seenSerialNos.add(serialNo.toLowerCase());
        }

        if (lotRef && stockRow && serialNo) {
            if (!serialsByLotRef.has(lotRef)) {
                serialsByLotRef.set(lotRef, []);
            }
            serialsByLotRef.get(lotRef).push(s);
        }

        s.errorMessage = rowErrors.length ? rowErrors.join('; ') : null;
        if (s.errorMessage) {
            s.proceedData = null;
            serialErrors++;
        } else {
            s.proceedData = { ...s.data, serialNo, lotRef };
        }
    }

    // 4. Verify serial count matches lot quantity for serial-tracked items, and non-serialized items have no serials
    for (const [lotRef, stockRow] of validStockMap.entries()) {
        const pData = stockRow.proceedData;
        const linkedSerials = serialsByLotRef.get(lotRef) || [];
        const itemName = stockRow.data.itemName || stockRow.data.itemCode || lotRef;

        if (pData?.serialNumberRequired) {
            const expectedQty = Number(pData.quantity);
            if (linkedSerials.length !== expectedQty) {
                const msg = `Item "${itemName}" is serial-tracked: Lot expects ${expectedQty} serial(s), but ${linkedSerials.length} provided in Serial sheet`;
                stockRow.errorMessage = stockRow.errorMessage ? `${stockRow.errorMessage}; ${msg}` : msg;
                stockRow.proceedData = null;
                stockErrors++;
            }
        } else {
            if (linkedSerials.length > 0) {
                const msg = `Item "${itemName}" is non-serialized: Found ${linkedSerials.length} serial(s) in Serial sheet for Lot Ref "${lotRef}". Non-serialized items cannot have serial numbers`;
                stockRow.errorMessage = stockRow.errorMessage ? `${stockRow.errorMessage}; ${msg}` : msg;
                stockRow.proceedData = null;
                stockErrors++;
            }
        }
    }

    const totalErrors = stockErrors + serialErrors;
    const allValid = totalErrors === 0;
    const validationStatus = allValid ? 'In Progress' : 'Error';
    const validationMessage = allValid
        ? null
        : `${totalErrors} row error(s) found across sheets (${stockErrors} in Stock, ${serialErrors} in Serial). Please review and fix before proceeding.`;
    const validationStatusId = typeof getStatusId === 'function'
        ? await getStatusId(validationStatus)
        : null;

    await db.MST_GBL_Temp.update({
        where: { id: tempRecord.id },
        data: { rawData, statusId: validationStatusId, errorMessage: validationMessage },
        select: { id: true }
    });

    const primaryTotalRows = stocks.length;
    const primaryErrorCount = stockErrors;
    const primarySuccessCount = Math.max(0, primaryTotalRows - primaryErrorCount);

    if (tempRecord.bulkUploadId) {
        await db.UPLOAD_BulkUpload.update({
            where: { id: tempRecord.bulkUploadId },
            data: {
                validate: allValid,
                statusId: validationStatusId,
                errorMessage: validationMessage,
                totalRecords: primaryTotalRows,
                successCount: primarySuccessCount,
                errorCount: primaryErrorCount,
                updatedAt: new Date()
            }
        });
    }

    return {
        validate: allValid,
        status: allValid ? 'validated' : 'validated_with_errors',
        message: validationMessage || 'All sheets validated successfully',
        tempId: tempRecord.id,
        bulkUploadId: tempRecord.bulkUploadId,
        totalRows: primaryTotalRows,
        errorCount: primaryErrorCount,
        successCount: primarySuccessCount,
        isMultiSheet: true,
        rawData,
        sheets: {
            [stocksKey]: stocks,
            [serialsKey]: serials
        },
        rows: [...stocks, ...serials],
        data: {
            tempId: tempRecord.id,
            status: allValid ? 'valid' : 'error',
            validationStatus,
            totalRows: primaryTotalRows,
            errorCount: primaryErrorCount,
            successCount: primarySuccessCount,
            totalStockRows: primaryTotalRows,
            totalSerialRows: serials.length,
            stockErrors,
            serialErrors,
            isMultiSheet: true,
            rawData,
            sheets: {
                [stocksKey]: stocks,
                [serialsKey]: serials
            }
        }
    };
}

/**
 * Processes OnHand Inventory multi-sheet payload:
 * 1. Upserts INV_OnHand_Header (grouped by itemId, locationId, statuses, companyId)
 * 2. Upserts INV_OnHand_Lot
 * 3. Creates INV_OnHand_Serial
 * 4. Creates Inventory Transactions (INV_TRX_Header, Detail, Lot, Serial)
 */
async function processMultiSheetOnHandInventory(tempRecord, companyId, helpers = {}) {
    const db = helpers.prisma || prisma;
    const { getStatusId } = helpers;
    const rawData = tempRecord.rawData || {};
    const stocks = rawData.stocks || [];
    const serials = rawData.serials || [];

    const validStocks = stocks.filter((s) => !s.errorMessage && s.proceedData);
    const validSerials = serials.filter((s) => !s.errorMessage);

    if (!validStocks.length) {
        const totalRows = stocks.length;
        const totalErrors = stocks.filter((s) => s.errorMessage).length;
        return {
            status: 'error',
            message: `${totalErrors} row error(s) found across sheets. No valid stock rows to process. Please review and fix the validation errors.`,
            processed: 0,
            totalRows,
            successCount: 0,
            errorCount: totalErrors,
            tempId: tempRecord.id,
            bulkUploadId: tempRecord.bulkUploadId,
            sheets: { stocks, serials },
            rows: [...stocks, ...serials]
        };
    }

    const clientId = tempRecord.bulkUpload?.clientId;

    const result = await db.$transaction(async (tx) => {
        // Group stocks by Header composite key: (itemId, locationId, storeId, inventoryStatusId, stockStatusId, companyId)
        const headerGroups = new Map();

        for (const s of validStocks) {
            const sData = s.proceedData;
            const hKey = `${sData.itemId}_${sData.locationId}_${sData.storeId || ''}_${sData.inventoryStatusId}_${sData.stockStatusId}_${companyId}`;
            if (!headerGroups.has(hKey)) {
                headerGroups.set(hKey, {
                    itemId: sData.itemId,
                    locationId: sData.locationId,
                    storeId: sData.storeId || null,
                    inventoryStatusId: sData.inventoryStatusId,
                    stockStatusId: sData.stockStatusId,
                    itemGroupId: sData.itemGroupId || '',
                    itemSubGroupId: sData.itemSubGroupId || null,
                    uom: sData.uom || null,
                    totalStockQty: 0,
                    stockRows: []
                });
            }
            const group = headerGroups.get(hKey);
            group.totalStockQty += Number(sData.quantity) || 0;
            group.stockRows.push(s);
        }

        const lotIdMap = new Map();
        let headersProcessed = 0;
        let lotsProcessed = 0;

        for (const group of headerGroups.values()) {
            const headerWhere = {
                itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                    itemId: group.itemId,
                    locationId: group.locationId,
                    storeId: group.storeId,
                    inventoryStatusId: group.inventoryStatusId,
                    stockStatusId: group.stockStatusId,
                    companyId
                }
            };

            const headerRecord = await tx.INV_OnHand_Header.upsert({
                where: headerWhere,
                update: {
                    stockQty: { increment: group.totalStockQty },
                },
                create: {
                    itemId: group.itemId,
                    itemGroupId: group.itemGroupId,
                    itemSubGroupId: group.itemSubGroupId,
                    locationId: group.locationId,
                    storeId: group.storeId,
                    inventoryStatusId: group.inventoryStatusId,
                    stockStatusId: group.stockStatusId,
                    stockQty: group.totalStockQty,
                    uom: group.uom,
                    clientId,
                    companyId
                }
            });
            headersProcessed++;

            for (const s of group.stockRows) {
                const sData = s.proceedData;
                const qty = Number(sData.quantity) || 0;
                const rate = Number(sData.unitRate) || 0;
                const totalValue = qty * rate;

                const lotWhere = {
                    itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                        itemId: group.itemId,
                        locationId: group.locationId,
                        storeId: sData.storeId || null,
                        lotNo: String(sData.lotNo).trim(),
                        inventoryStatusId: group.inventoryStatusId,
                        stockStatusId: group.stockStatusId
                    }
                };

                const lotRecord = await tx.INV_OnHand_Lot.upsert({
                    where: lotWhere,
                    update: {
                        qty: { increment: qty },
                        totalValue: { increment: totalValue },
                        rate: rate,
                        onHandInventoryId: headerRecord.id
                    },
                    create: {
                        itemId: group.itemId,
                        itemGroupId: group.itemGroupId,
                        itemSubGroupId: group.itemSubGroupId,
                        locationId: group.locationId,
                        storeId: sData.storeId || null,
                        inventoryStatusId: group.inventoryStatusId,
                        stockStatusId: group.stockStatusId,
                        lotNo: String(sData.lotNo).trim(),
                        qty,
                        rate,
                        totalValue,
                        uom: sData.uom || group.uom,
                        onHandInventoryId: headerRecord.id
                    }
                });

                lotIdMap.set(String(sData.lotRef).trim(), {
                    id: lotRecord.id,
                    headerId: headerRecord.id,
                    group,
                    lotNo: String(sData.lotNo).trim(),
                    qty,
                    serialNumberRequired: Boolean(sData.serialNumberRequired)
                });

                s.processed = true;
                lotsProcessed++;
            }
        }

        let serialsProcessed = 0;
        if (validSerials.length > 0) {
            const serialBatch = [];
            for (const s of validSerials) {
                const sData = s.proceedData || s.data;
                const lotEntry = lotIdMap.get(String(s.data.lotRef).trim());
                if (!lotEntry || !lotEntry.serialNumberRequired) continue;

                serialBatch.push({
                    itemId: lotEntry.group.itemId,
                    serialNo: String(sData.serialNo).trim(),
                    locationId: lotEntry.group.locationId,
                    storeId: lotEntry.group.storeId,
                    inventoryStatusId: lotEntry.group.inventoryStatusId,
                    stockStatusId: lotEntry.group.stockStatusId,
                    onHandInventoryId: lotEntry.headerId,
                    onHandInventoryLotId: lotEntry.id
                });
                s.processed = true;
                serialsProcessed++;
            }

            if (serialBatch.length > 0) {
                await tx.INV_OnHand_Serial.createMany({
                    data: serialBatch,
                    skipDuplicates: true
                });
            }
        }

        // ── 4. Create Inventory Transactions (INV_TRX_Header, Detail, Lot, Serial) ──
        const user = {
            id: String(tempRecord.bulkUpload?.createdById || 'SYSTEM'),
            role: String(tempRecord.bulkUpload?.createdByRole || 'ADMIN'),
            name: String(tempRecord.bulkUpload?.createdBy || 'Bulk Upload')
        };
        const docNumber = String(tempRecord.bulkUpload?.fileName || `BULK-${tempRecord.bulkUploadId}` || 'OPENING_STOCK');

        const serialsByLotRef = new Map();
        for (const s of validSerials) {
            const ref = String(s.data.lotRef || '').trim();
            if (!serialsByLotRef.has(ref)) serialsByLotRef.set(ref, []);
            serialsByLotRef.get(ref).push(s);
        }

        const txnGroups = new Map();
        for (const group of headerGroups.values()) {
            let itemGroupId = group.itemGroupId;
            if (!itemGroupId) {
                const fallbackGroup = await tx.MST_INV_Item_Group.findFirst({
                    where: { deleted: false },
                    select: { id: true }
                });
                itemGroupId = fallbackGroup?.id || '';
            }

            const txnKey = `${group.locationId}_${group.storeId || ''}_${itemGroupId}`;
            if (!txnGroups.has(txnKey)) {
                txnGroups.set(txnKey, {
                    locationId: group.locationId,
                    storeId: group.storeId || null,
                    itemGroupId,
                    groups: []
                });
            }
            txnGroups.get(txnKey).groups.push(group);
        }

        let transactionsProcessed = 0;
        for (const txnGroup of txnGroups.values()) {
            const invTxn = await createInventoryTransaction(tx, {
                docType: 'Inventory_Upload',
                docNumber,
                trxDate: new Date(),
                itemGroupId: txnGroup.itemGroupId,
                locationId: txnGroup.locationId,
                storeId: txnGroup.storeId,
                companyId,
                clientId,
                user,
                documentId: tempRecord.bulkUploadId
            });
            transactionsProcessed++;

            const trxDetails = [];
            const trxLots = [];
            const trxSerials = [];

            for (const grp of txnGroup.groups) {
                let subGroupId = grp.itemSubGroupId;
                if (!subGroupId) {
                    const fallbackSub = await tx.MST_INV_Item_Sub_Group.findFirst({
                        where: { itemGroupId: txnGroup.itemGroupId, deleted: false },
                        select: { id: true }
                    });
                    subGroupId = fallbackSub?.id || '';
                }

                trxDetails.push({
                    transactionId: invTxn.id,
                    itemId: grp.itemId,
                    itemSubGroupId: subGroupId,
                    qty: grp.totalStockQty,
                    uom: grp.uom || 'NOS',
                    inventoryStatusId: grp.inventoryStatusId,
                    stockStatusId: grp.stockStatusId
                });

                for (const s of grp.stockRows) {
                    const sData = s.proceedData;
                    const lotRef = String(sData.lotRef).trim();
                    const qty = Number(sData.quantity) || 0;
                    const rate = Number(sData.unitRate) || 0;

                    trxLots.push({
                        transactionId: invTxn.id,
                        itemId: grp.itemId,
                        lotNum: String(sData.lotNo).trim(),
                        qty,
                        rate
                    });

                    const linkedSerials = serialsByLotRef.get(lotRef) || [];
                    if (sData.serialNumberRequired) {
                        for (const ser of linkedSerials) {
                            const serData = ser.proceedData || ser.data;
                            trxSerials.push({
                                transactionId: invTxn.id,
                                itemId: grp.itemId,
                                serialNo: String(serData.serialNo).trim()
                            });
                        }
                    }
                }
            }

            if (trxDetails.length > 0) {
                await batchInsertSafe(tx, 'INV_TRX_Detail', trxDetails);
            }
            if (trxLots.length > 0) {
                await batchInsertSafe(tx, 'INV_TRX_Lot', trxLots);
            }
            if (trxSerials.length > 0) {
                await batchInsertSafe(tx, 'INV_TRX_Serial', trxSerials);
            }
        }

        return {
            headersProcessed,
            lotsProcessed,
            serialsProcessed,
            transactionsProcessed
        };
    }, { maxWait: 60000, timeout: 120000 });

    const completedStatusId = typeof getStatusId === 'function'
        ? await getStatusId('Completed')
        : null;

    await db.MST_GBL_Temp.update({
        where: { id: tempRecord.id },
        data: { rawData, statusId: completedStatusId },
        select: { id: true }
    });

    const successCount = result.lotsProcessed;
    const totalRows = stocks.length;
    const errorCount = stocks.length - validStocks.length;

    if (tempRecord.bulkUploadId) {
        await db.UPLOAD_BulkUpload.update({
            where: { id: tempRecord.bulkUploadId },
            data: {
                validate: true,
                processed: true,
                statusId: completedStatusId,
                totalRecords: totalRows,
                successCount,
                errorCount,
                updatedAt: new Date()
            }
        });
    }

    return {
        status: 'success',
        message: `Inventory upload processed successfully. ${result.headersProcessed} headers, ${result.lotsProcessed} lots, and ${result.serialsProcessed} serials saved with ${result.transactionsProcessed} inventory transaction(s).`,
        processed: successCount,
        totalRows,
        successCount,
        errorCount,
        tempId: tempRecord.id,
        bulkUploadId: tempRecord.bulkUploadId,
        data: result
    };
}

module.exports = {
    validateMultiSheetOnHandInventory,
    processMultiSheetOnHandInventory
};
