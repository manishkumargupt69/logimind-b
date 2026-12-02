const prisma = require("../../../../shared/prisma/prisma");
const logger = require("../../../../shared/logging/winstonLogger")("[OnHandDayWiseService]");

const INWARD_DOC_TYPES = new Set([
    "GSRN",
    "GSRN-RO-RECEIPT",
    "GSRN-CLAIM-RECEIPT",
    "ISTN-RECEIVE",
    "MR-MATERIAL-RETURN",
    "TYRE-RECEIPT",
    "INVENTORY_UPLOAD",
    "INVENTORY-UPLOAD",
    "INVENTORYUPLOAD",
    "OPENING-STOCK",
    "STOCK-ADJUSTMENT-IN",
]);

const OUTWARD_DOC_TYPES = new Set([
    "MR-MATERIAL-ISSUE",
    "ISTN-DISPATCH",
    "REPAIR-ORDER-DISPATCH",
    "TYRE-ISSUE",
    "GSRN-RETURN",
    "STOCK-ADJUSTMENT-OUT",
]);

function getTransactionDirection(docType) {
    if (!docType) return null;
    const cleanType = String(docType).toUpperCase().trim();

    if (INWARD_DOC_TYPES.has(cleanType)) return "INWARD";
    if (OUTWARD_DOC_TYPES.has(cleanType)) return "OUTWARD";

    if (
        cleanType.includes("RECEIPT") ||
        cleanType.includes("RECEIVE") ||
        cleanType.includes("UPLOAD") ||
        cleanType === "MR-MATERIAL-RETURN"
    ) {
        return "INWARD";
    }

    if (
        cleanType.includes("ISSUE") ||
        cleanType.includes("DISPATCH") ||
        cleanType.includes("GSRN-RETURN") ||
        cleanType.includes("-RETURN")
    ) {
        return "OUTWARD";
    }

    return null;
}

function resolveDateDetails(targetDateInput, timeZone = "Asia/Kolkata") {
    let dateStr;
    const now = new Date();

    if (targetDateInput === "yesterday") {
        const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        dateStr = new Intl.DateTimeFormat("en-CA", { timeZone }).format(yesterday);
    } else if (targetDateInput === "today") {
        dateStr = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
    } else if (targetDateInput instanceof Date) {
        dateStr = new Intl.DateTimeFormat("en-CA", { timeZone }).format(targetDateInput);
    } else if (typeof targetDateInput === "string" && targetDateInput.trim() !== "") {
        dateStr = targetDateInput.trim().slice(0, 10);
    } else {
        const mode = process.env.ONHAND_DAYWISE_TARGET_DATE || "today";
        if (mode === "yesterday") {
            const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
            dateStr = new Intl.DateTimeFormat("en-CA", { timeZone }).format(yesterday);
        } else {
            dateStr = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
        }
    }

    const [year, month, day] = dateStr.split("-").map(Number);
    const normalizedDate = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    const prevDate = new Date(Date.UTC(year, month - 1, day - 1, 0, 0, 0, 0));

    const startOfRange = new Date(`${dateStr}T00:00:00.000+05:30`);
    const endOfRange = new Date(`${dateStr}T23:59:59.999+05:30`);

    return {
        dateStr,
        normalizedDate,
        prevDate,
        startOfRange,
        endOfRange,
    };
}

async function processDayWiseInventory(targetDateInput = null) {
    const timeZone = process.env.ONHAND_DAYWISE_TIMEZONE || "Asia/Kolkata";
    const { dateStr, normalizedDate, prevDate, startOfRange, endOfRange } = resolveDateDetails(targetDateInput, timeZone);

    logger.info(`Processing DayWise inventory for date: ${dateStr} (Range: ${startOfRange.toISOString()} to ${endOfRange.toISOString()})`);

    // 1. Fetch transactions within date range
    const transactions = await prisma.INV_TRX_Header.findMany({
        where: {
            trxDate: {
                gte: startOfRange,
                lte: endOfRange,
            },
        },
        include: {
            TransactionDetail: {
                include: {
                    item: {
                        select: {
                            id: true,
                            itemGroupId: true,
                            itemSubGroupId: true,
                        },
                    },
                },
            },
        },
    });

    logger.info(`Found ${transactions.length} inventory transaction headers for ${dateStr}`);

    const branchStoreCache = new Map();
    const dailyMap = new Map();

    for (const trx of transactions) {
        let storeId = trx.storeId;
        if (!storeId && trx.locationId) {
            if (!branchStoreCache.has(trx.locationId)) {
                const storeRecord = await prisma.MST_INV_Store.findFirst({
                    where: { locationId: trx.locationId, clientId: trx.clientId, deleted: false },
                    select: { id: true },
                });
                branchStoreCache.set(trx.locationId, storeRecord?.id || null);
            }
            storeId = branchStoreCache.get(trx.locationId);
        }

        if (!storeId) {
            logger.warn(`Skipping transaction ${trx.trxNumber} (${trx.id}): no storeId available for location ${trx.locationId}`);
            continue;
        }

        const direction = getTransactionDirection(trx.docType);
        if (!direction) {
            logger.debug(`Ignoring transaction ${trx.trxNumber} with unmapped docType: ${trx.docType}`);
            continue;
        }

        for (const detail of trx.TransactionDetail || []) {
            if (!detail.itemId || !detail.inventoryStatusId || !detail.stockStatusId) {
                continue;
            }

            const key = `${detail.itemId}#${trx.locationId}#${storeId}#${detail.inventoryStatusId}#${detail.stockStatusId}#${trx.companyId}#${trx.clientId}`;

            if (!dailyMap.has(key)) {
                dailyMap.set(key, {
                    itemId: detail.itemId,
                    itemGroupId: trx.itemGroupId || detail.item?.itemGroupId,
                    itemSubGroupId: detail.itemSubGroupId || detail.item?.itemSubGroupId,
                    locationId: trx.locationId,
                    storeId,
                    inventoryStatusId: detail.inventoryStatusId,
                    stockStatusId: detail.stockStatusId,
                    companyId: trx.companyId,
                    clientId: trx.clientId,
                    receivedQty: 0,
                    issuedQty: 0,
                });
            }

            const itemEntry = dailyMap.get(key);
            const qty = Number(detail.qty || 0);

            if (direction === "INWARD") {
                itemEntry.receivedQty = parseFloat((itemEntry.receivedQty + qty).toFixed(2));
            } else if (direction === "OUTWARD") {
                itemEntry.issuedQty = parseFloat((itemEntry.issuedQty + qty).toFixed(2));
            }
        }
    }

    // 2. Fetch previous day's records to get opening balances and carry forward unchanged stock
    const previousDayRecords = await prisma.INV_OnHand_DayWise.findMany({
        where: {
            date: prevDate,
        },
    });

    const prevDayMap = new Map();
    for (const p of previousDayRecords) {
        const pKey = `${p.itemId}#${p.locationId}#${p.storeId}#${p.inventoryStatusId}#${p.stockStatusId}#${p.companyId}#${p.clientId}`;
        prevDayMap.set(pKey, p);
    }

    // Carry forward unchanged items from yesterday
    for (const [pKey, p] of prevDayMap.entries()) {
        if (!dailyMap.has(pKey)) {
            dailyMap.set(pKey, {
                itemId: p.itemId,
                itemGroupId: p.itemGroupId,
                itemSubGroupId: p.itemSubGroupId,
                locationId: p.locationId,
                storeId: p.storeId,
                inventoryStatusId: p.inventoryStatusId,
                stockStatusId: p.stockStatusId,
                companyId: p.companyId,
                clientId: p.clientId,
                receivedQty: 0,
                issuedQty: 0,
                openingQty: parseFloat(Number(p.closingQty || 0).toFixed(2)),
                closingQty: parseFloat(Number(p.closingQty || 0).toFixed(2)),
                isCarriedForward: true,
            });
        }
    }

    // 3. For entries that had transactions today, resolve openingQty & closingQty
    for (const [key, entry] of dailyMap.entries()) {
        if (entry.isCarriedForward) continue;

        let openingQty = 0;
        const prev = prevDayMap.get(key);
        if (prev) {
            openingQty = parseFloat(Number(prev.closingQty || 0).toFixed(2));
        } else {
            const latestPrior = await prisma.INV_OnHand_DayWise.findFirst({
                where: {
                    itemId: entry.itemId,
                    locationId: entry.locationId,
                    storeId: entry.storeId,
                    inventoryStatusId: entry.inventoryStatusId,
                    stockStatusId: entry.stockStatusId,
                    companyId: entry.companyId,
                    clientId: entry.clientId,
                    date: { lt: normalizedDate },
                },
                orderBy: { date: "desc" },
                select: { closingQty: true },
            });
            if (latestPrior) {
                openingQty = parseFloat(Number(latestPrior.closingQty || 0).toFixed(2));
            } else {
                // If this date's record already exists with an opening quantity, preserve it
                const existingToday = await prisma.INV_OnHand_DayWise.findUnique({
                    where: {
                        itemId_locationId_storeId_inventoryStatusId_stockStatusId_date_companyId_clientId: {
                            itemId: entry.itemId,
                            locationId: entry.locationId,
                            storeId: entry.storeId,
                            inventoryStatusId: entry.inventoryStatusId,
                            stockStatusId: entry.stockStatusId,
                            date: normalizedDate,
                            companyId: entry.companyId,
                            clientId: entry.clientId,
                        },
                    },
                    select: { openingQty: true },
                });

                if (existingToday && Number(existingToday.openingQty || 0) > 0) {
                    openingQty = parseFloat(Number(existingToday.openingQty).toFixed(2));
                } else {
                    // Fallback: derive opening stock from live INV_OnHand_Header
                    // liveStock = openingQty + receivedQty - issuedQty => openingQty = liveStock + issuedQty - receivedQty
                    const liveHeader = await prisma.INV_OnHand_Header.findFirst({
                        where: {
                            itemId: entry.itemId,
                            locationId: entry.locationId,
                            inventoryStatusId: entry.inventoryStatusId,
                            stockStatusId: entry.stockStatusId,
                            companyId: entry.companyId,
                        },
                        select: { stockQty: true },
                    });

                    if (liveHeader && liveHeader.stockQty !== undefined && liveHeader.stockQty !== null) {
                        const calculatedOpening = Number(liveHeader.stockQty) + entry.issuedQty - entry.receivedQty;
                        openingQty = Math.max(0, parseFloat(calculatedOpening.toFixed(2)));
                    }
                }
            }
        }

        entry.openingQty = openingQty;
        entry.closingQty = parseFloat((openingQty + entry.receivedQty - entry.issuedQty).toFixed(2));
    }

    const itemMetaCache = new Map();
    const allEntries = Array.from(dailyMap.values());
    const BATCH_SIZE = 50;
    let upsertedCount = 0;

    for (let i = 0; i < allEntries.length; i += BATCH_SIZE) {
        const batch = allEntries.slice(i, i + BATCH_SIZE);

        await Promise.all(
            batch.map(async (entry) => {
                if (!entry.itemGroupId || !entry.itemSubGroupId) {
                    if (!itemMetaCache.has(entry.itemId)) {
                        const item = await prisma.MST_INV_Item.findUnique({
                            where: { id: entry.itemId },
                            select: { itemGroupId: true, itemSubGroupId: true },
                        });
                        itemMetaCache.set(entry.itemId, item);
                    }
                    const cachedMeta = itemMetaCache.get(entry.itemId);
                    if (cachedMeta) {
                        entry.itemGroupId = entry.itemGroupId || cachedMeta.itemGroupId;
                        entry.itemSubGroupId = entry.itemSubGroupId || cachedMeta.itemSubGroupId;
                    }
                }

                if (!entry.itemGroupId || !entry.itemSubGroupId) {
                    logger.warn(`Skipping item ${entry.itemId}: missing itemGroupId or itemSubGroupId`);
                    return;
                }

                await prisma.INV_OnHand_DayWise.upsert({
                    where: {
                        itemId_locationId_storeId_inventoryStatusId_stockStatusId_date_companyId_clientId: {
                            itemId: entry.itemId,
                            locationId: entry.locationId,
                            storeId: entry.storeId,
                            inventoryStatusId: entry.inventoryStatusId,
                            stockStatusId: entry.stockStatusId,
                            date: normalizedDate,
                            companyId: entry.companyId,
                            clientId: entry.clientId,
                        },
                    },
                    update: {
                        openingQty: entry.openingQty,
                        receivedQty: entry.receivedQty,
                        issuedQty: entry.issuedQty,
                        closingQty: entry.closingQty,
                    },
                    create: {
                        itemId: entry.itemId,
                        itemGroupId: entry.itemGroupId,
                        itemSubGroupId: entry.itemSubGroupId,
                        locationId: entry.locationId,
                        storeId: entry.storeId,
                        inventoryStatusId: entry.inventoryStatusId,
                        stockStatusId: entry.stockStatusId,
                        date: normalizedDate,
                        companyId: entry.companyId,
                        clientId: entry.clientId,
                        openingQty: entry.openingQty,
                        receivedQty: entry.receivedQty,
                        issuedQty: entry.issuedQty,
                        closingQty: entry.closingQty,
                    },
                });

                upsertedCount++;
            })
        );
    }

    logger.info(`Successfully upserted ${upsertedCount} OnHand DayWise inventory records for ${dateStr}`);
    return {
        date: dateStr,
        transactionsProcessed: transactions.length,
        recordsUpserted: upsertedCount,
    };
}

module.exports = {
    processDayWiseInventory,
    resolveDateDetails,
    getTransactionDirection,
};
