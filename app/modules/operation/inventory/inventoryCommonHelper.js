const BATCH_SIZE = 500;
const TRANSACTION_TIMEOUT = 2 * 60 * 1000;
const CommonUtility = require("../../../shared/helpers/commonUtility");
const AppError = require('../../../shared/errors/AppError');

// find duplicate value in array
const findDuplicates = (values) => {
    const seen = new Set();
    const duplicateValues = new Set();
    for (const value of values) {
        if (seen.has(value)) duplicateValues.add(value);
        else seen.add(value);
    }
    return [...duplicateValues];
};

//Batch insert with safety checks
async function batchInsertSafe(tx, model, data, batchSize = BATCH_SIZE) {
    if (!data?.length) return;
    if (!tx[model]) throw AppError.internal(`Model '${model}' not found on transaction object`);
    for (let i = 0; i < data.length; i += batchSize) {
        const batch = data.slice(i, i + batchSize);
        if (batch.length) {
            await tx[model].createMany({ data: batch, skipDuplicates: false });
        }
    }
}

// Fetch required Quick codes with validation
async function fetchRequiredQuickCodes(tx, codeConfigs) {
    const results = await Promise.all(
        codeConfigs.map(({ codeType, codeValue }) =>
            tx.MST_GBL_GeneralCode.findFirst({ where: { codeType, codeValue } })
        )
    );

    const missing = [];
    const codes = {};

    codeConfigs.forEach(({ codeValue }, index) => {
        if (!results[index]) {
            missing.push(codeValue);
        } else {
            codes[codeValue] = results[index];
        }
    });

    if (missing.length > 0) {
        throw AppError.notFound(`Required Quick codes missing: ${missing.join(", ")}`);
    }

    return codes;
}

// Fetch required Inventory Statuses (from dedicated MST_GBL_Inventory_Status table)
async function fetchRequiredInventoryStatuses(tx, statuses) {
    const results = await Promise.all(
        statuses.map((statusVal) =>
            tx.MST_GBL_Inventory_Status.findFirst({
                where: {
                    OR: [
                        { code: { equals: statusVal, mode: "insensitive" } },
                        { status: { equals: statusVal, mode: "insensitive" } },
                    ],
                    deleted: false,
                },
            })
        )
    );

    const missing = [];
    const statusMap = {};

    statuses.forEach((statusVal, index) => {
        if (!results[index]) {
            missing.push(statusVal);
        } else {
            statusMap[statusVal] = results[index];
        }
    });

    if (missing.length > 0) {
        throw AppError.notFound(`Required Inventory Status missing: ${missing.join(", ")}`);
    }

    return statusMap;
}

// Fetch required Stock Statuses (from dedicated MST_GBL_Stock_Status table)
async function fetchRequiredStockStatuses(tx, statuses) {
    const results = await Promise.all(
        statuses.map((statusVal) =>
            tx.MST_GBL_Stock_Status.findFirst({
                where: {
                    OR: [
                        { code: { equals: statusVal, mode: "insensitive" } },
                        { status: { equals: statusVal, mode: "insensitive" } },
                    ],
                    deleted: false,
                },
            })
        )
    );

    const missing = [];
    const statusMap = {};

    statuses.forEach((statusVal, index) => {
        if (!results[index]) {
            missing.push(statusVal);
        } else {
            statusMap[statusVal] = results[index];
        }
    });

    if (missing.length > 0) {
        throw AppError.notFound(`Required Stock Status missing: ${missing.join(", ")}`);
    }

    return statusMap;
}

// Validate serials for an item
async function validateSerials(tx, invStatusId, stockStatusId, itemId, itemCode, serialNos, expectedQty) {
    if (!Array.isArray(serialNos) || !serialNos.length) return;

    // Check serial count matches quantity
    if (serialNos.length !== expectedQty) {
        throw AppError.badRequest(
            `Serial count (${serialNos.length}) does not match quantity (${expectedQty}) for item ${itemCode}`
        );
    }

    // Check for duplicates in request
    const duplicateSerials = findDuplicates(serialNos);
    if (duplicateSerials.length) {
        throw AppError.badRequest(`Duplicate serial(s) in request for ${itemCode}: ${duplicateSerials.join(", ")}`);
    }

    // Check if serials already exist
    const existing = await tx.INV_OnHand_Serial.findMany({
        where: { itemId, serialNo: { in: serialNos } },
        select: { serialNo: true }
    });

    if (existing.length) {
        throw AppError.badRequest(
            `Serial(s) already exist for ${itemCode}: ${existing.map(existingSerial => existingSerial.serialNo).join(", ")}`
        );
    }
}

// Validate all items with serials in a detail array
async function validateAllSerials(tx, details) {
    for (const detail of details) {
        const itemData = await tx.MST_INV_Item.findUnique({
            where: { id: detail.itemId },
            select: { serialNumber: true }
        });

        if (itemData?.serialNumber && detail.serialNo?.length) {
            await validateSerials(
                tx,
                detail.inventoryStatusId,
                detail.stockStatusId,
                detail.itemId,
                detail.itemCode || detail.itemId,
                detail.serialNo,
                detail.gsrnQty || detail.requestedQty || detail.dispatchedQty || detail.receivedQty
            );
        }
    }
}

// Upsert on-hand lot safely handling nullable storeId (e.g. In Transit stock)
async function upsertOnHandLotSafe(tx, {
    itemId,
    locationId,
    storeId,
    lotNo,
    inventoryStatusId,
    stockStatusId,
    onHandInventoryId,
    itemGroupId,
    itemSubGroupId,
    itemCode,
    moveQty,
    rate,
    uom,
}) {
    if (storeId) {
        return await tx.INV_OnHand_Lot.upsert({
            where: {
                itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                    itemId,
                    locationId,
                    storeId,
                    lotNo,
                    inventoryStatusId,
                    stockStatusId,
                },
            },
            update: {
                qty: { increment: moveQty },
                totalValue: { increment: moveQty * rate },
            },
            create: {
                onHandInventoryId,
                itemGroupId,
                itemSubGroupId,
                itemId,
                itemCode,
                locationId,
                storeId,
                lotNo,
                qty: moveQty,
                rate,
                totalValue: moveQty * rate,
                uom,
                inventoryStatusId,
                stockStatusId,
            },
        });
    }

    // Fall back to findFirst + update/create when storeId is null (e.g. In Transit stock).
    // Prisma compound unique constraint cannot match nullable fields properly.
    const existing = await tx.INV_OnHand_Lot.findFirst({
        where: {
            itemId,
            locationId,
            storeId: null,
            lotNo,
            inventoryStatusId,
            stockStatusId,
        },
    });

    if (existing) {
        return await tx.INV_OnHand_Lot.update({
            where: { id: existing.id },
            data: {
                qty: { increment: moveQty },
                totalValue: { increment: moveQty * rate },
            },
        });
    }

    return await tx.INV_OnHand_Lot.create({
        data: {
            onHandInventoryId,
            itemGroupId,
            itemSubGroupId,
            itemId,
            itemCode,
            locationId,
            storeId: null,
            lotNo,
            qty: moveQty,
            rate,
            totalValue: moveQty * rate,
            uom,
            inventoryStatusId,
            stockStatusId,
        },
    });
}

// Process lot operations with serial tracking
async function processLotWithSerials(tx, params) {
    const {
        serials, // Array of serial objects with onHandInventoryLot
        sourceStatusId,
        targetStatusId,
        sourceLocation,
        targetLocation,
        sourceOnHandId,
        targetOnHandId,
        itemGroupId,
        itemSubGroupId,
        inventoryStatusId,
        itemCode
    } = params;

    const resolvedInventoryStatusId = inventoryStatusId || params.targetInventoryStatusId || targetStatusId || sourceStatusId;
    const resolvedStockStatusId = params.stockStatusId || params.targetStockStatusId || targetStatusId;

    // Ensure all serials have an associated lot (auto-resolve/fallback if missing)
    for (const serial of serials) {
        if (!serial.onHandInventoryLotId || !serial.onHandInventoryLot) {
            let lot = await tx.INV_OnHand_Lot.findFirst({
                where: {
                    itemId: serial.itemId,
                    locationId: serial.locationId || sourceLocation?.locationId,
                    inventoryStatusId: serial.inventoryStatusId || sourceStatusId,
                    stockStatusId: serial.stockStatusId || sourceStatusId,
                },
            });

            if (!lot && (serial.onHandInventoryId || sourceOnHandId)) {
                lot = await tx.INV_OnHand_Lot.findFirst({
                    where: { onHandInventoryId: serial.onHandInventoryId || sourceOnHandId },
                });
            }

            if (!lot) {
                const locId = serial.locationId || sourceLocation?.locationId;
                const strId = serial.storeId || sourceLocation?.storeId;
                const invStatId = serial.inventoryStatusId || sourceStatusId;
                const stkStatId = serial.stockStatusId || sourceStatusId;
                const onHandId = serial.onHandInventoryId || sourceOnHandId;

                lot = await tx.INV_OnHand_Lot.upsert({
                    where: {
                        itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                            itemId: serial.itemId,
                            locationId: locId,
                            storeId: strId,
                            lotNo: "DEFAULT",
                            inventoryStatusId: invStatId,
                            stockStatusId: stkStatId,
                        },
                    },
                    update: { qty: { increment: 1 } },
                    create: {
                        onHandInventoryId: onHandId,
                        itemGroupId: itemGroupId || "",
                        itemSubGroupId: itemSubGroupId || "",
                        itemId: serial.itemId,
                        itemCode: itemCode || serial.itemId,
                        locationId: locId,
                        storeId: strId,
                        lotNo: "DEFAULT",
                        qty: 1,
                        rate: 0,
                        totalValue: 0,
                        inventoryStatusId: invStatId,
                        stockStatusId: stkStatId,
                    },
                });
            }

            serial.onHandInventoryLotId = lot.id;
            serial.onHandInventoryLot = lot;

            await tx.INV_OnHand_Serial.update({
                where: { id: serial.id },
                data: { onHandInventoryLotId: lot.id },
            });
        }
    }

    // Group serials by lot
    const lotGroups = new Map();
    serials.forEach(serial => {
        const lotId = serial.onHandInventoryLotId;
        if (!lotId) throw AppError.badRequest(`Serial ${serial.serialNo} has no associated lot`);

        if (!lotGroups.has(lotId)) {
            lotGroups.set(lotId, {
                lot: serial.onHandInventoryLot,
                serials: []
            });
        }
        lotGroups.get(lotId).serials.push(serial);
    });

    const lotRecords = [];

    // Process each lot group
    for (const [lotId, { lot, serials: lotSerials }] of lotGroups) {
        const moveQty = lotSerials.length;

        // Decrement source lot with optimistic locking; delete row if qty drops to zero
        const remainingLotQty = Number(lot.qty) - moveQty;

        if (remainingLotQty <= 0) {
            const deletedLot = await tx.INV_OnHand_Lot.deleteMany({
                where: { id: lot.id, qty: moveQty }
            });

            if (deletedLot.count !== 1) {
                throw AppError.unprocessable(`Lot already consumed by concurrent operation: ${lot.lotNo}`);
            }
        } else {
            const decLot = await tx.INV_OnHand_Lot.updateMany({
                where: { id: lot.id, qty: { gte: moveQty } },
                data: {
                    qty: { decrement: moveQty },
                    totalValue: { decrement: moveQty * lot.rate }
                }
            });

            if (decLot.count !== 1) {
                throw AppError.unprocessable(`Lot already consumed by concurrent operation: ${lot.lotNo}`);
            }
        }

        // Upsert target lot
        const targetLot = await upsertOnHandLotSafe(tx, {
            itemId: lot.itemId,
            locationId: targetLocation.locationId,
            storeId: targetLocation.storeId,
            lotNo: lot.lotNo,
            inventoryStatusId: resolvedInventoryStatusId,
            stockStatusId: resolvedStockStatusId,
            onHandInventoryId: targetOnHandId,
            itemGroupId,
            itemSubGroupId,
            itemCode: lot.itemCode,
            moveQty,
            rate: lot.rate,
            uom: lot.uom,
        });

        // Update serials
        for (const serial of lotSerials) {
            await tx.INV_OnHand_Serial.update({
                where: { id: serial.id },
                data: {
                    stockStatusId: resolvedStockStatusId,
                    inventoryStatusId: resolvedInventoryStatusId,
                    onHandInventoryId: targetOnHandId,
                    locationId: targetLocation.locationId,
                    storeId: targetLocation.storeId,
                    onHandInventoryLotId: targetLot.id
                }
            });
        }

        lotRecords.push({
            lotNum: lot.lotNo,
            qty: moveQty,
            rate: lot.rate,
            itemId: lot.itemId
        });
    }

    return lotRecords;
}

// Process FIFO lot allocation without serials
async function processFIFOLots(tx, params) {
    const {
        availableLots,
        requiredQty,
        targetStatusId,
        targetLocation,
        targetOnHandId,
        itemGroupId,
        itemSubGroupId,
        inventoryStatusId,
        itemCode
    } = params;

    const totalAvailableQty = availableLots.reduce((sum, lot) => sum + lot.qty, 0);
    if (requiredQty > totalAvailableQty) {
        throw AppError.unprocessable(`Insufficient lot stock for item ${itemCode}`);
    }

    let remainingQty = requiredQty;
    const lotRecords = [];

    for (const lot of availableLots) {
        if (remainingQty <= 0) break;

        const moveQty = Math.min(lot.qty, remainingQty);

        // Decrement source lot with optimistic locking; delete row if qty drops to zero
        const remainingLotQty = Number(lot.qty) - moveQty;

        if (remainingLotQty <= 0) {
            const deletedLot = await tx.INV_OnHand_Lot.deleteMany({
                where: { id: lot.id, qty: moveQty }
            });

            if (deletedLot.count !== 1) {
                throw AppError.unprocessable(`Lot already consumed by concurrent operation: ${lot.lotNo}`);
            }
        } else {
            const decLot = await tx.INV_OnHand_Lot.updateMany({
                where: { id: lot.id, qty: { gte: moveQty } },
                data: {
                    qty: { decrement: moveQty },
                    totalValue: { decrement: moveQty * lot.rate }
                }
            });

            if (decLot.count !== 1) {
                throw AppError.unprocessable(`Lot already consumed by concurrent operation: ${lot.lotNo}`);
            }
        }

        // Upsert target lot
        await upsertOnHandLotSafe(tx, {
            itemId: lot.itemId,
            locationId: targetLocation.locationId,
            storeId: targetLocation.storeId,
            lotNo: lot.lotNo,
            inventoryStatusId,
            stockStatusId: targetStatusId,
            onHandInventoryId: targetOnHandId,
            itemGroupId,
            itemSubGroupId,
            itemCode: lot.itemCode,
            moveQty,
            rate: lot.rate,
            uom: lot.uom,
        });

        lotRecords.push({
            lotNum: lot.lotNo,
            qty: moveQty,
            rate: lot.rate,
            itemId: lot.itemId
        });

        remainingQty -= moveQty;
    }

    return lotRecords;
}

// Update on-hand inventory aggregate with optimistic locking
async function updateOnHandAggregate(tx, params) {
    const {
        itemId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId,
        companyId,
        qty,
        operation // 'increment' or 'decrement'
    } = params;

    const updateData = operation === 'increment'
        ? { stockQty: { increment: qty } }
        : { stockQty: { decrement: qty } };

    if (operation === 'decrement') {
        // Use optimistic locking for decrements
        const result = await tx.INV_OnHand_Header.updateMany({
            where: {
                itemId,
                locationId,
                storeId,
                inventoryStatusId,
                stockStatusId,
                companyId,
                stockQty: { gte: qty }
            },
            data: updateData
        });

        if (result.count !== 1) {
            throw AppError.unprocessable(`Stock already consumed by concurrent operation for item ${itemId}`);
        }

        // Delete the header row if stockQty has dropped to zero or below
        const header = await tx.INV_OnHand_Header.findFirst({
            where: {
                itemId,
                locationId,
                storeId,
                inventoryStatusId,
                stockStatusId,
                companyId
            }
        });

        if (header && Number(header.stockQty) <= 0) {
            await tx.INV_OnHand_Header.delete({ where: { id: header.id } });
        }

        return result;
    } else {
        // For increments, direct update is safe
        const updateResult = await tx.INV_OnHand_Header.updateMany({
            where: {
                itemId,
                locationId,
                storeId,
                inventoryStatusId,
                stockStatusId,
                companyId
            },
            data: updateData
        });

        if (updateResult.count === 0) {
            // Header was deleted when stock reached 0; recreate it
            const item = await tx.MST_INV_Item.findUnique({
                where: { id: itemId },
                select: { itemGroupId: true, itemSubGroupId: true, clientId: true }
            });
            if (item) {
                await tx.INV_OnHand_Header.create({
                    data: {
                        itemId,
                        itemGroupId: item.itemGroupId,
                        itemSubGroupId: item.itemSubGroupId,
                        locationId,
                        storeId: storeId || null,
                        inventoryStatusId,
                        stockStatusId,
                        companyId,
                        clientId: item.clientId || params.clientId || 1,
                        stockQty: qty,
                    }
                }).catch(() => null);
            }
        }

        return updateResult;
    }
}

// Create inventory transaction record
async function createInventoryTransaction(tx, params) {
    const {
        docType,
        docNumber,
        trxDate,
        itemGroupId,
        locationId,
        storeId,
        companyId,
        clientId,
        user,
        documentId,
        prefixTypeValue = "InventoryTransaction"
    } = params;

    // Get prefix type
    const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: prefixTypeValue }
    });

    if (!prefixType) throw AppError.notFound(`Prefix type '${prefixTypeValue}' not found`);

    // Generate transaction number
    const trxNumber = await CommonUtility.generatePrefixNumber({
        typeId: prefixType.id,
        branchId: locationId,
        clientId,
        companyId,
        tx
    });

    if (!docNumber) {
        throw AppError.badRequest("docNumber is required");
    }

    if (!itemGroupId) {
        throw AppError.badRequest("itemGroupId is required");
    }

    // Create transaction. INV_TRX_Header currently has FK columns only for GSRN and ISTN.
    const docIdField = docType.includes("GSRN") ? "gsrnId" : docType.includes("ISTN") ? "istnId" : null;

    return await tx.INV_TRX_Header.create({
        data: {
            trxNumber,
            docType,
            docNumber,
            trxDate,
            itemGroupId,
            locationId,
            storeId,
            companyId,
            clientId,
            createdById: user.id,
            createdByRole: user.role,
            createdBy: user.name,
            ...(docIdField && { [docIdField]: documentId })
        }
    });
}

module.exports = {
    BATCH_SIZE,
    TRANSACTION_TIMEOUT,
    findDuplicates,
    batchInsertSafe,
    fetchRequiredQuickCodes,
    fetchRequiredInventoryStatuses,
    fetchRequiredStockStatuses,
    validateSerials,
    validateAllSerials,
    processLotWithSerials,
    processFIFOLots,
    updateOnHandAggregate,
    createInventoryTransaction,
    upsertOnHandLotSafe
};
