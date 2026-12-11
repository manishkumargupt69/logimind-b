const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const logger = require("../../../../shared/logging/winstonLogger")("[CycleCountService]");
const { getTransactionDirection } = require("../onHandInventoryDayWise/onHandInventoryDayWise.service");
const {
    batchInsertSafe,
    fetchRequiredStockStatuses,
    updateOnHandAggregate,
    createInventoryTransaction,
} = require("../inventoryCommonHelper");
const {
    recordInventoryReceipt,
    recordInventoryIssue,
} = require("../onHandInventoryDayWiseHelper");
const repository = require("./cycleCount.repository");
const {
    validateSubmitCount,
    validateRecalculateClassification,
    validateDueItems,
    validateSearch,
} = require("./cycleCount.validator");

const cycleCountService = {};

const DEFAULT_LOOKBACK_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FSN_CODE_TYPE = "ItemFSNCategory";
const ABC_CODE_TYPE = "AbcCategory";
const REQUIRED_FSN_VALUES = ["Fast-moving", "Slow-moving", "No-moving"];
const REQUIRED_ABC_VALUES = ["A", "B", "C"];
const FSN_LETTER_BY_LABEL = {
    "Fast-moving": "F",
    "Slow-moving": "S",
    "No-moving": "N",
};

const MATRIX_INTERVAL_DAYS = {
    F_A: 7,
    S_A: 15,
    F_B: 15,
    N_A: 30,
    S_B: 30,
    F_C: 30,
    N_B: 60,
    S_C: 60,
    N_C: 90,
};

const ABC_INTERVAL_DAYS = { A: 7, B: 30, C: 90 };
const FSN_INTERVAL_DAYS = { F: 7, S: 30, N: 90 };

function normalizeFsnLetter(value) {
    if (!value) return null;
    const raw = String(value).trim().toLowerCase();
    if (raw === "f" || raw.startsWith("fast")) return "F";
    if (raw === "s" || raw.startsWith("slow")) return "S";
    if (raw === "n" || raw.startsWith("no") || raw.includes("non")) return "N";
    return null;
}

function getIntervalDays({ countType, abcCategory, fsnCategory, fsn_abc }) {
    const mode = countType
        ? String(countType).trim().toUpperCase()
        : deriveItemCountType({ fsn_abc, abcCategory, fsnCategory });
    if (!mode) return null;

    const abc = abcCategory ? String(abcCategory).trim().toUpperCase() : null;
    const fsnLetter = normalizeFsnLetter(fsnCategory);

    if (mode === "ABC") {
        return abc ? (ABC_INTERVAL_DAYS[abc] ?? null) : null;
    }
    if (mode === "FSN") {
        return fsnLetter ? (FSN_INTERVAL_DAYS[fsnLetter] ?? null) : null;
    }

    const combinedKey = fsn_abc
        ? String(fsn_abc).trim().toUpperCase()
        : (fsnLetter && abc ? `${fsnLetter}_${abc}` : null);
    return combinedKey ? (MATRIX_INTERVAL_DAYS[combinedKey] ?? null) : null;
}

function deriveItemCountType({ fsn_abc, abcCategory, abcCategoryId, fsnCategory, fsnCategoryId }) {
    const hasAbc = Boolean((abcCategory && String(abcCategory).trim()) || abcCategoryId);
    const hasFsn = Boolean((fsnCategory && String(fsnCategory).trim()) || fsnCategoryId);
    if ((fsn_abc && String(fsn_abc).trim()) || (hasAbc && hasFsn)) {
        return "FSN_ABC";
    }
    if (hasAbc) return "ABC";
    if (hasFsn) return "FSN";
    return null;
}

function deriveBatchCountType(items = []) {
    const types = new Set();
    for (const item of items) {
        const t = deriveItemCountType({
            fsn_abc: item.fsn_abc,
            abcCategory: item.abcCategory?.codeValue || item.abcCategory,
            abcCategoryId: item.abcCategoryId,
            fsnCategory: item.fsnCategory?.codeValue || item.fsnCategory,
            fsnCategoryId: item.fsnCategoryId,
        });
        if (t) types.add(t);
    }
    if (types.has("FSN_ABC") || (types.has("ABC") && types.has("FSN"))) return "FSN_ABC";
    if (types.has("ABC")) return "ABC";
    if (types.has("FSN")) return "FSN";
    return null;
}

function resolveCategoryGeneralCodeMap(rows, requiredValues, codeTypeLabel) {
    const resolved = new Map();
    for (const label of requiredValues) {
        const match = rows.find(
            (r) => r.codeValue && String(r.codeValue).trim().toLowerCase() === label.toLowerCase()
        );
        if (!match) {
            throw AppError.notFound(
                `Required GeneralCode '${codeTypeLabel}' value '${label}' not found`
            );
        }
        resolved.set(label, match.id);
    }
    return resolved;
}

/**
 * Computes FSN, ABC, and combined fsn_abc classifications per active item
 * from inventory transaction history and OnHand balances.
 */
function computeItemClassifications({
    items = [],
    transactions = [],
    onHandTotals = [],
    fsnCodeIdByLabel,
    abcCodeIdByLabel,
    lookbackDays = DEFAULT_LOOKBACK_DAYS,
    asOfDate = new Date(),
}) {
    const windowStart = new Date(asOfDate.getTime() - lookbackDays * MS_PER_DAY);
    const outwardCountByItem = new Map();
    const outwardQtyByItem = new Map();
    const earliestTrxDateByItem = new Map();
    const onHandQtyByItem = new Map();

    for (const row of onHandTotals) {
        onHandQtyByItem.set(row.itemId, Number(row._sum?.stockQty || 0));
    }

    for (const trx of transactions) {
        const itemId = trx.itemId;
        const trxDate = trx.transaction?.trxDate ? new Date(trx.transaction.trxDate) : null;
        if (!itemId || !trxDate) continue;

        const prevEarliest = earliestTrxDateByItem.get(itemId);
        if (!prevEarliest || trxDate < prevEarliest) {
            earliestTrxDateByItem.set(itemId, trxDate);
        }

        const direction = getTransactionDirection(trx.transaction?.docType);
        if (direction === "OUTWARD" && trxDate >= windowStart && trxDate <= asOfDate) {
            outwardCountByItem.set(itemId, (outwardCountByItem.get(itemId) || 0) + 1);
            outwardQtyByItem.set(
                itemId,
                (outwardQtyByItem.get(itemId) || 0) + Math.abs(Number(trx.qty) || 0)
            );
        }
    }

    // 1. FSN classification
    const fsnLabelByItem = new Map();
    const movingItems = [];

    for (const item of items) {
        const count = outwardCountByItem.get(item.id) || 0;
        const qty = outwardQtyByItem.get(item.id) || 0;
        if (count > 0) {
            movingItems.push({ itemId: item.id, count, qty });
        } else {
            const ageBase = earliestTrxDateByItem.get(item.id) || item.createdAt;
            const ageDays = ageBase
                ? Math.floor((asOfDate.getTime() - new Date(ageBase).getTime()) / MS_PER_DAY)
                : 0;
            fsnLabelByItem.set(item.id, ageDays >= lookbackDays ? "No-moving" : "Slow-moving");
        }
    }

    movingItems.sort((a, b) => (b.count - a.count) || (b.qty - a.qty));
    const totalMovingFreq = movingItems.reduce((sum, entry) => sum + entry.count, 0);
    let cumFreq = 0;
    for (const entry of movingItems) {
        const isFast = totalMovingFreq > 0 && (cumFreq / totalMovingFreq) < 0.7;
        fsnLabelByItem.set(entry.itemId, isFast ? "Fast-moving" : "Slow-moving");
        cumFreq += entry.count;
    }

    // 2. ABC classification (Pareto 80 / 15 / 5 by value)
    const abcByItem = new Map();
    const valuedItems = [];

    for (const item of items) {
        const unitCost = Number(item.purchasePrice || item.openingRate || item.MRP || 0);
        const outQty = outwardQtyByItem.get(item.id) || 0;
        const basisQty = outQty > 0 ? outQty : (onHandQtyByItem.get(item.id) || 0);
        const totalValue = basisQty * unitCost;
        if (totalValue > 0) {
            valuedItems.push({ itemId: item.id, totalValue });
        } else {
            abcByItem.set(item.id, "C");
        }
    }

    valuedItems.sort((a, b) => b.totalValue - a.totalValue);
    const grandTotalValue = valuedItems.reduce((sum, entry) => sum + entry.totalValue, 0);
    let cumValue = 0;
    for (const entry of valuedItems) {
        const ratio = grandTotalValue > 0 ? (cumValue / grandTotalValue) : 1;
        const abc = ratio < 0.8 ? "A" : (ratio < 0.95 ? "B" : "C");
        abcByItem.set(entry.itemId, abc);
        cumValue += entry.totalValue;
    }

    // 3. Build unified classification output
    return items.map((item) => {
        const fsnLabel = fsnLabelByItem.get(item.id) || "Slow-moving";
        const fsnLetter = FSN_LETTER_BY_LABEL[fsnLabel];
        const abcCategory = abcByItem.get(item.id) || "C";
        const fsn_abc = `${fsnLetter}_${abcCategory}`;
        const fsnCategoryId = fsnCodeIdByLabel.get(fsnLabel);
        const abcCategoryId = abcCodeIdByLabel.get(abcCategory);

        return {
            itemId: item.id,
            fsnLabel,
            fsnCategoryId,
            abcCategory,
            abcCategoryId,
            fsn_abc,
            changed:
                item.fsnCategoryId !== fsnCategoryId ||
                item.abcCategoryId !== abcCategoryId ||
                item.fsn_abc !== fsn_abc,
        };
    });
}

cycleCountService.recalculateClassification = async (body = {}, user = {}, companyId) => {
    try {
        validateRecalculateClassification(body);

        const clientId = user.role === "Super Admin"
            ? (body.clientId ?? user.clientId)
            : user.clientId;
        const effectiveCompanyId = companyId || body.companyId || user.companyId;
        const lookbackDays = Number(body.lookbackDays || DEFAULT_LOOKBACK_DAYS);
        const itemIds = Array.isArray(body.itemIds) && body.itemIds.length > 0 ? body.itemIds : undefined;

        const [fsnGeneralCodes, abcGeneralCodes, items, transactions, onHandTotals] = await Promise.all([
            repository.findGeneralCodesByType(null, clientId, FSN_CODE_TYPE),
            repository.findGeneralCodesByType(null, clientId, ABC_CODE_TYPE),
            repository.findActiveItemsForClassification(null, { clientId, companyId: effectiveCompanyId, itemIds }),
            repository.findInventoryTransactionsForItems(null, { clientId, companyId: effectiveCompanyId, itemIds }),
            repository.findOnHandQtyTotalsByItem(null, { clientId, companyId: effectiveCompanyId, itemIds }),
        ]);

        const fsnCodeIdByLabel = resolveCategoryGeneralCodeMap(fsnGeneralCodes, REQUIRED_FSN_VALUES, FSN_CODE_TYPE);
        const abcCodeIdByLabel = resolveCategoryGeneralCodeMap(abcGeneralCodes, REQUIRED_ABC_VALUES, ABC_CODE_TYPE);

        if (items.length === 0) {
            return {
                message: "No active items found for classification",
                data: { lookbackDays, totalItems: 0, updatedItems: 0, breakdown: {} },
            };
        }

        const results = computeItemClassifications({
            items,
            transactions,
            onHandTotals,
            fsnCodeIdByLabel,
            abcCodeIdByLabel,
            lookbackDays,
        });

        const breakdown = { F: 0, S: 0, N: 0, A: 0, B: 0, C: 0, matrix: {} };
        const groupedUpdates = new Map();

        for (const row of results) {
            const letter = FSN_LETTER_BY_LABEL[row.fsnLabel];
            breakdown[letter] += 1;
            breakdown[row.abcCategory] += 1;
            breakdown.matrix[row.fsn_abc] = (breakdown.matrix[row.fsn_abc] || 0) + 1;

            if (row.changed) {
                const groupKey = `${row.fsnCategoryId}|${row.abcCategoryId}|${row.fsn_abc}`;
                let group = groupedUpdates.get(groupKey);
                if (!group) {
                    group = {
                        fsnCategoryId: row.fsnCategoryId,
                        abcCategoryId: row.abcCategoryId,
                        fsn_abc: row.fsn_abc,
                        itemIds: [],
                    };
                    groupedUpdates.set(groupKey, group);
                }
                group.itemIds.push(row.itemId);
            }
        }

        let updatedItems = 0;
        if (groupedUpdates.size > 0) {
            await prisma.$transaction(async (tx) => {
                for (const group of groupedUpdates.values()) {
                    const res = await repository.bulkUpdateItemClassification(tx, {
                        ...group,
                        updateBy: user.name || "System",
                    });
                    updatedItems += res.count || 0;
                }
            }, { maxWait: 10000, timeout: 60000 });
        }

        return {
            message: "Item FSN and ABC classification updated successfully",
            data: {
                lookbackDays,
                totalItems: items.length,
                updatedItems,
                breakdown,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "CycleCount", "recalculateClassification");
    }
};

cycleCountService.recalculateAllClientsClassification = async ({ lookbackDays = DEFAULT_LOOKBACK_DAYS } = {}) => {
    const scopes = await repository.findDistinctItemScopes();
    let scopesProcessed = 0;
    let totalUpdated = 0;
    const errors = [];

    for (const scope of scopes) {
        try {
            const res = await cycleCountService.recalculateClassification(
                { lookbackDays, clientId: scope.clientId, companyId: scope.companyId },
                { role: "Super Admin", clientId: scope.clientId, companyId: scope.companyId, name: "ItemClassificationJob" },
                scope.companyId
            );
            scopesProcessed += 1;
            totalUpdated += res?.data?.updatedItems || 0;
        } catch (err) {
            logger.error(`Classification sync failed for client=${scope.clientId} company=${scope.companyId}: ${err.message}`);
            errors.push({ clientId: scope.clientId, companyId: scope.companyId, error: err.message });
        }
    }

    return { scopesProcessed, totalUpdated, errors };
};

cycleCountService.getDueItemsForCycleCount = async (body = {}, user = {}, companyId) => {
    try {
        validateDueItems(body);

        const clientId = user.role === "Super Admin" ? (body.clientId ?? user.clientId) : user.clientId;
        const effectiveCompanyId = companyId || body.companyId || user.companyId;
        const blindCount = body.blindCount !== undefined ? Boolean(body.blindCount) : true;
        let targetDate = new Date();
        if (body.date !== undefined && body.date !== null && body.date !== "") {
            const rawDate = String(body.date).trim();
            targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
                ? new Date(`${rawDate}T23:59:59.999Z`)
                : new Date(rawDate);
        }

        const branch = await repository.findBranchById(null, body.locationId);
        if (!branch) {
            throw AppError.notFound(`Branch with id '${body.locationId}' not found`);
        }

        let store = null;
        if (body.storeId) {
            store = await repository.findStoreById(null, body.storeId);
            if (!store) {
                throw AppError.notFound(`Store with id '${body.storeId}' not found`);
            }
        }

        const onHandRows = await repository.findLocationOnHandForDue(null, {
            locationId: body.locationId,
            storeId: body.storeId,
            clientId,
            companyId: effectiveCompanyId,
            includeZeroStock: Boolean(body.includeZeroStock),
            abcCategory: body.abcCategory,
            fsnCategory: body.fsnCategory,
            fsn_abc: body.fsn_abc,
        });

        const itemMap = new Map();
        for (const row of onHandRows) {
            const existing = itemMap.get(row.itemId);
            if (!existing) {
                itemMap.set(row.itemId, {
                    itemId: row.itemId,
                    itemCode: row.item?.itemCode || null,
                    itemName: row.item?.itemName || null,
                    nameCode: row.item?.nameCode || null,
                    uom: row.item?.uom || row.uom || null,
                    itemGroupName: row.item?.itemGroup?.itemGroupName || null,
                    itemSubGroupName: row.item?.itemSubGroup?.itemSubGroupName || null,
                    abcCategoryId: row.item?.abcCategoryId || null,
                    fsnCategoryId: row.item?.fsnCategoryId || null,
                    abcCategory: row.item?.abcCategory?.codeValue || null,
                    fsnCategory: row.item?.fsnCategory?.codeValue || null,
                    fsn_abc: row.item?.fsn_abc || null,
                    systemQty: Number(row.stockQty || 0),
                });
            } else {
                existing.systemQty += Number(row.stockQty || 0);
            }
        }

        const itemIds = [...itemMap.keys()];
        const lastCountMap = await repository.findLastCountDatesByItems(null, {
            locationId: body.locationId,
            storeId: body.storeId,
            clientId,
            companyId: effectiveCompanyId,
            itemIds,
            asOfDate: targetDate,
        });

        const dueItems = [];
        for (const entry of itemMap.values()) {
            const itemCountType = deriveItemCountType(entry);
            const intervalDays = getIntervalDays({
                countType: itemCountType,
                abcCategory: entry.abcCategory,
                fsnCategory: entry.fsnCategory,
                fsn_abc: entry.fsn_abc,
            });
            const lastCountDate = lastCountMap.get(entry.itemId) || null;
            const nextDueDate = lastCountDate && intervalDays !== null
                ? new Date(lastCountDate.getTime() + intervalDays * MS_PER_DAY)
                : targetDate;
            const isDue = !lastCountDate || (intervalDays !== null && nextDueDate <= targetDate);

            if (!isDue) continue;

            const overdueDays = lastCountDate && intervalDays !== null
                ? Math.max(0, Math.floor((targetDate.getTime() - nextDueDate.getTime()) / MS_PER_DAY))
                : null;

            const payload = {
                itemId: entry.itemId,
                itemCode: entry.itemCode,
                itemName: entry.itemName,
                nameCode: entry.nameCode,
                uom: entry.uom,
                itemGroupName: entry.itemGroupName,
                itemSubGroupName: entry.itemSubGroupName,
                countType: itemCountType,
                abcCategory: entry.abcCategory,
                fsnCategory: entry.fsnCategory,
                fsn_abc: entry.fsn_abc,
                intervalDays,
                lastCountDate,
                nextDueDate,
                overdueDays,
                neverCounted: !lastCountDate,
                ...(!blindCount ? { systemQty: entry.systemQty } : {}),
            };
            dueItems.push(payload);
        }

        dueItems.sort((a, b) => {
            if (a.neverCounted !== b.neverCounted) return a.neverCounted ? -1 : 1;
            return (b.overdueDays || 0) - (a.overdueDays || 0);
        });

        const derivedCountType = deriveBatchCountType(dueItems);

        return {
            message: "Due cycle count items fetched successfully",
            data: {
                countDate: targetDate,
                locationId: body.locationId,
                locationName: branch.branchName || null,
                storeId: body.storeId || null,
                storeName: store ? store.storeName : null,
                countType: derivedCountType,
                blindCount,
                totalDueItems: dueItems.length,
                items: dueItems,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "CycleCount", "getDueItemsForCycleCount");
    }
};

cycleCountService.submitCount = async (body, user = {}, companyId) => {
    try {
        validateSubmitCount(body);

        const clientId = user.role === "Super Admin" ? (body.clientId || user.clientId) : user.clientId;
        const effectiveCompanyId = companyId || body.companyId || user.companyId;

        return await prisma.$transaction(async (tx) => {
            const branch = await repository.findBranchById(tx, body.locationId);
            if (!branch) {
                throw AppError.notFound(`Branch with id '${body.locationId}' not found`);
            }

            let store = null;
            if (body.storeId) {
                store = await repository.findStoreById(tx, body.storeId);
                if (!store) {
                    throw AppError.notFound(`Store with id '${body.storeId}' not found`);
                }
            }

            const itemIds = [...new Set(body.items.map((i) => i.itemId))];
            const itemRecords = await repository.findItemsByIds(tx, itemIds);
            const itemMap = new Map(itemRecords.map((i) => [i.id, i]));

            const onHandRecords = await repository.findOnHandStocks(tx, {
                itemIds,
                locationId: body.locationId,
                storeId: body.storeId,
                clientId,
                companyId: effectiveCompanyId,
            });

            const onHandMap = new Map();
            for (const oh of onHandRecords) {
                const keyWithStatus = `${oh.itemId}|${oh.inventoryStatusId || ""}|${oh.stockStatusId || ""}`;
                onHandMap.set(keyWithStatus, (onHandMap.get(keyWithStatus) || 0) + Number(oh.stockQty));
                onHandMap.set(oh.itemId, (onHandMap.get(oh.itemId) || 0) + Number(oh.stockQty));
            }

            let totalItems = 0;
            let matchedItems = 0;
            let discrepantItems = 0;
            let totalVarianceQty = 0;

            const detailRows = body.items.map((item, index) => {
                const itemMaster = itemMap.get(item.itemId);
                if (!itemMaster) {
                    throw AppError.badRequest(`Item with id '${item.itemId}' not found in item master`);
                }

                const keyWithStatus = `${item.itemId}|${item.inventoryStatusId || ""}|${item.stockStatusId || ""}`;
                const systemQty = item.inventoryStatusId || item.stockStatusId
                    ? (onHandMap.get(keyWithStatus) || 0)
                    : (onHandMap.get(item.itemId) || 0);

                const countedQty = Number(item.countedQty) || 0;
                const varianceQty = countedQty - systemQty;

                let discrepancyType = "Matched";
                if (varianceQty < 0) {
                    discrepancyType = "Shortage";
                } else if (varianceQty > 0) {
                    discrepancyType = "Surplus";
                }

                totalItems += 1;
                if (varianceQty === 0) {
                    matchedItems += 1;
                } else {
                    discrepantItems += 1;
                }
                totalVarianceQty += varianceQty;

                const serialList = Array.isArray(item.serialNo)
                    ? item.serialNo.map((s) => String(s).trim()).filter(Boolean)
                    : [];

                return {
                    lineNo: index + 1,
                    itemId: item.itemId,
                    itemCode: itemMaster.itemCode || null,
                    itemName: itemMaster.itemName || null,
                    itemGroupId: itemMaster.itemGroupId || null,
                    itemGroupName: itemMaster.itemGroup?.itemGroupName || null,
                    itemSubGroupId: itemMaster.itemSubGroupId || null,
                    itemSubGroupName: itemMaster.itemSubGroup?.itemSubGroupName || null,
                    uom: itemMaster.uom || null,
                    abcCategory: itemMaster.abcCategory?.codeValue || null,
                    fsnCategory: itemMaster.fsnCategory?.codeValue || null,
                    fsn_abc: itemMaster.fsn_abc || null,
                    inventoryStatusId: item.inventoryStatusId || null,
                    stockStatusId: item.stockStatusId || null,
                    systemQty,
                    countedQty,
                    varianceQty,
                    discrepancyType,
                    serialNo: serialList.length > 0 ? serialList : null,
                    remarks: item.remarks || null,
                };
            });

            const isSubmit = body.submit !== undefined ? Boolean(body.submit) : true;
            const targetStatus = isSubmit ? "Submitted" : "Draft";
            const derivedCountType = deriveBatchCountType(itemRecords);

            let savedRecord;
            if (body.id) {
                const existing = await repository.findCycleCountById(
                    body.id,
                    user.role === "Super Admin" ? undefined : clientId,
                    effectiveCompanyId,
                    tx
                );
                if (!existing) {
                    throw AppError.notFound("Cycle count not found");
                }
                if (existing.status !== "Draft") {
                    throw AppError.badRequest(`Cycle count in '${existing.status}' status cannot be edited`);
                }

                savedRecord = await repository.updateCycleCount(tx, existing.id, {
                    countDate: body.countDate ? new Date(body.countDate) : existing.countDate,
                    locationId: body.locationId,
                    locationName: branch.branchName || null,
                    storeId: body.storeId || null,
                    storeName: store ? store.storeName : null,
                    countType: derivedCountType,
                    status: targetStatus,
                    totalItems,
                    matchedItems,
                    discrepantItems,
                    totalVarianceQty,
                    remarks: body.remarks !== undefined ? body.remarks : existing.remarks,
                    updateBy: user.name || null,
                    updateAt: new Date(),
                    details: {
                        deleteMany: {},
                        create: detailRows,
                    },
                });
            } else {
                const countNumber = await commonUtil.autoGenerateCode(
                    "INV_Cycle_Count_Header",
                    "CC",
                    "countNumber",
                    clientId,
                    effectiveCompanyId,
                    tx
                );

                savedRecord = await repository.createCycleCount(tx, {
                    countNumber,
                    countDate: body.countDate ? new Date(body.countDate) : new Date(),
                    locationId: body.locationId,
                    locationName: branch.branchName || null,
                    storeId: body.storeId || null,
                    storeName: store ? store.storeName : null,
                    countType: derivedCountType,
                    status: targetStatus,
                    totalItems,
                    matchedItems,
                    discrepantItems,
                    totalVarianceQty,
                    remarks: body.remarks || null,
                    clientId,
                    companyId: effectiveCompanyId,
                    createdBy: user.name || null,
                    createdById: user.id || null,
                    createdByRole: user.role || null,
                    details: {
                        create: detailRows,
                    },
                });
            }

            let approvalFlow;
            if (isSubmit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "CycleCount",
                    documentDate: savedRecord.countDate || new Date(),
                    amount: 0,
                    documentId: savedRecord.id,
                    clientId,
                    createdById: user.id,
                    createdByRole: user.role,
                    companyId: effectiveCompanyId,
                    branchId: body.locationId,
                    tx,
                });
            }

            return {
                message: isSubmit
                    ? "Cycle count submitted successfully with approval flow"
                    : "Cycle count saved as draft",
                data: {
                    cycleCount: savedRecord,
                    approvalLevels: approvalFlow,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "CycleCount", "submitCount");
    }
};

cycleCountService.searchCycleCounts = async (body, user = {}, companyId) => {
    try {
        validateSearch(body);
        const clientId = user.role === "Super Admin" ? (body.clientId || undefined) : user.clientId;
        const effectiveCompanyId = companyId || body.companyId || user.companyId;

        const result = await repository.searchCycleCounts({
            clientId,
            companyId: effectiveCompanyId,
            locationId: body.locationId,
            storeId: body.storeId,
            countType: body.countType,
            status: body.status,
            countNumber: body.countNumber,
            fromDate: body.fromDate,
            toDate: body.toDate,
            page: body.page,
            limit: body.limit,
        });

        return {
            message: "Cycle counts fetched successfully",
            ...result,
        };
    } catch (err) {
        throw commonErrorHandler(err, "CycleCount", "searchCycleCounts");
    }
};

cycleCountService.getCycleCountById = async (id, user = {}, companyId) => {
    try {
        if (!id) {
            throw AppError.badRequest("Cycle count ID is required");
        }
        const clientId = user.role === "Super Admin" ? undefined : user.clientId;
        const effectiveCompanyId = companyId || user.companyId;

        const record = await repository.findCycleCountById(id, clientId, effectiveCompanyId);
        if (!record) {
            throw AppError.notFound("Cycle count not found");
        }

        return {
            message: "Cycle count details fetched successfully",
            data: record,
        };
    } catch (err) {
        throw commonErrorHandler(err, "CycleCount", "getCycleCountById");
    }
};

cycleCountService.applyStockAdjustmentOnApprove = async (tx, cycleCountId, user = {}) => {
    const cycleCount = await tx.INV_Cycle_Count_Header.findUnique({
        where: { id: cycleCountId },
        include: {
            details: { orderBy: { lineNo: "asc" } },
        },
    });

    if (!cycleCount) {
        throw AppError.notFound("CycleCount record not found.");
    }

    if (cycleCount.status === "Approved") {
        return { skipped: true, reason: "Already approved" };
    }

    const varianceLines = (cycleCount.details || []).filter(
        (line) => Number(line.varianceQty || 0) !== 0
    );

    if (varianceLines.length === 0) {
        return { adjustedLines: 0 };
    }

    let targetStoreId = cycleCount.storeId;
    if (!targetStoreId) {
        const defaultStore = await tx.MST_INV_Store.findFirst({
            where: {
                locationId: cycleCount.locationId,
                companyId: cycleCount.companyId,
                deleted: false,
            },
            orderBy: { createdAt: "asc" },
            select: { id: true },
        });
        if (!defaultStore) {
            throw AppError.badRequest("Store is required for cycle count stock adjustment");
        }
        targetStoreId = defaultStore.id;
    }

    const stockStatuses = await fetchRequiredStockStatuses(tx, ["Available"]);
    const defaultInvStatus = await tx.MST_GBL_Inventory_Status.findFirst({
        where: { deleted: false },
        orderBy: { createdAt: "asc" },
        select: { id: true },
    });

    const itemIds = [...new Set(varianceLines.map((l) => l.itemId))];
    const itemRecords = await repository.findItemsByIds(tx, itemIds);
    const itemMap = new Map(itemRecords.map((i) => [i.id, i]));

    const headerItemGroupId =
        varianceLines.find((l) => l.itemGroupId)?.itemGroupId ||
        itemRecords.find((i) => i.itemGroupId)?.itemGroupId;

    if (!headerItemGroupId) {
        throw AppError.badRequest("itemGroupId is required to create stock adjustment transaction");
    }

    const adjTransaction = await createInventoryTransaction(tx, {
        docType: "CYCLE-COUNT-ADJ",
        docNumber: cycleCount.countNumber,
        trxDate: new Date(),
        itemGroupId: headerItemGroupId,
        locationId: cycleCount.locationId,
        storeId: targetStoreId,
        companyId: cycleCount.companyId,
        clientId: cycleCount.clientId,
        user: {
            id: user?.id || cycleCount.createdById || "SYSTEM",
            role: user?.role || cycleCount.createdByRole || "ADMIN",
            name: user?.name || cycleCount.createdBy || "SYSTEM",
        },
    });

    const trxLotRows = [];
    const trxSerialRows = [];
    const trxDetailRows = [];

    for (const line of varianceLines) {
        const itemMaster = itemMap.get(line.itemId);
        if (!itemMaster) {
            throw AppError.notFound(`Item '${line.itemId}' not found for cycle count adjustment`);
        }

        const itemGroupId = line.itemGroupId || itemMaster.itemGroupId;
        const itemSubGroupId = line.itemSubGroupId || itemMaster.itemSubGroupId;
        const inventoryStatusId = line.inventoryStatusId || defaultInvStatus?.id;
        const stockStatusId = line.stockStatusId || stockStatuses.Available.id;
        const uom = line.uom || itemMaster.uom || "NOS";
        const varianceQty = Number(line.varianceQty || 0);
        const lineSerials = Array.isArray(line.serialNo)
            ? line.serialNo.map((s) => String(s).trim()).filter(Boolean)
            : [];

        if (!inventoryStatusId || !itemGroupId || !itemSubGroupId) {
            throw AppError.badRequest(
                `Missing inventoryStatusId, itemGroupId, or itemSubGroupId for item ${itemMaster.itemCode || line.itemId}`
            );
        }

        if (varianceQty > 0) {
            // SURPLUS: Increase on-hand header + lot + optional serials
            const onHandHeader = await tx.INV_OnHand_Header.upsert({
                where: {
                    itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                        itemId: line.itemId,
                        locationId: cycleCount.locationId,
                        storeId: targetStoreId,
                        inventoryStatusId,
                        stockStatusId,
                        companyId: cycleCount.companyId,
                    },
                },
                update: { stockQty: { increment: varianceQty } },
                create: {
                    itemGroupId,
                    itemSubGroupId,
                    itemId: line.itemId,
                    locationId: cycleCount.locationId,
                    storeId: targetStoreId,
                    stockQty: varianceQty,
                    uom,
                    inventoryStatusId,
                    stockStatusId,
                    companyId: cycleCount.companyId,
                    clientId: cycleCount.clientId,
                },
            });

            const unitRate = Number(itemMaster.purchasePrice || 0);
            const lotNo = `CC-${cycleCount.countNumber}-${line.lineNo}`;
            const onHandLot = await tx.INV_OnHand_Lot.upsert({
                where: {
                    itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                        itemId: line.itemId,
                        locationId: cycleCount.locationId,
                        storeId: targetStoreId,
                        lotNo,
                        inventoryStatusId,
                        stockStatusId,
                    },
                },
                update: {
                    qty: { increment: varianceQty },
                    totalValue: { increment: Number((unitRate * varianceQty).toFixed(2)) },
                },
                create: {
                    itemGroupId,
                    itemSubGroupId,
                    itemId: line.itemId,
                    itemCode: itemMaster.itemCode || null,
                    locationId: cycleCount.locationId,
                    storeId: targetStoreId,
                    inventoryStatusId,
                    stockStatusId,
                    lotNo,
                    uom,
                    qty: varianceQty,
                    rate: unitRate,
                    totalValue: Number((unitRate * varianceQty).toFixed(2)),
                    onHandInventoryId: onHandHeader.id,
                },
            });

            trxLotRows.push({
                transactionId: adjTransaction.id,
                itemId: line.itemId,
                lotNum: lotNo,
                qty: varianceQty,
                uom,
                rate: unitRate,
            });

            if (itemMaster.serialNumber && lineSerials.length > 0) {
                const existingSerials = await tx.INV_OnHand_Serial.findMany({
                    where: {
                        itemId: line.itemId,
                        serialNo: { in: lineSerials },
                    },
                    select: { serialNo: true },
                });
                const existingSet = new Set(existingSerials.map((s) => s.serialNo));
                const serialsToAdd = lineSerials.filter((sn) => !existingSet.has(sn));

                if (serialsToAdd.length !== varianceQty) {
                    throw AppError.badRequest(
                        `Expected ${varianceQty} new serial number(s) for surplus item ${itemMaster.itemCode || line.itemId}, found ${serialsToAdd.length}`
                    );
                }

                await tx.INV_OnHand_Serial.createMany({
                    data: serialsToAdd.map((serialNo) => ({
                        itemId: line.itemId,
                        serialNo,
                        locationId: cycleCount.locationId,
                        storeId: targetStoreId,
                        inventoryStatusId,
                        stockStatusId,
                        onHandInventoryId: onHandHeader.id,
                        onHandInventoryLotId: onHandLot.id,
                    })),
                });

                trxSerialRows.push(
                    ...serialsToAdd.map((serialNo) => ({
                        transactionId: adjTransaction.id,
                        itemId: line.itemId,
                        serialNo,
                    }))
                );
            }

            trxDetailRows.push({
                transactionId: adjTransaction.id,
                itemId: line.itemId,
                itemSubGroupId,
                qty: varianceQty,
                uom,
                inventoryStatusId,
                stockStatusId,
            });

            await recordInventoryReceipt(tx, {
                itemId: line.itemId,
                locationId: cycleCount.locationId,
                storeId: targetStoreId,
                itemGroupId,
                itemSubGroupId,
                inventoryStatusId,
                stockStatusId,
                qty: varianceQty,
                uom,
                rate: unitRate,
                date: new Date(),
                clientId: cycleCount.clientId,
                companyId: cycleCount.companyId,
                itemCode: itemMaster.itemCode,
            });
        } else {
            // SHORTAGE: Deduct on-hand serials (if serial-tracked) & FIFO lots + header
            const absQty = Math.abs(varianceQty);

            if (itemMaster.serialNumber) {
                const existingSerials = await tx.INV_OnHand_Serial.findMany({
                    where: {
                        itemId: line.itemId,
                        locationId: cycleCount.locationId,
                        storeId: targetStoreId,
                        inventoryStatusId,
                        stockStatusId,
                    },
                    include: { onHandInventoryLot: true },
                    orderBy: { createdAt: "asc" },
                });

                let serialsToRemove = [];
                if (lineSerials.length > 0) {
                    const lineSerialSet = new Set(lineSerials);
                    if (lineSerials.length === Number(line.countedQty || 0)) {
                        // line.serialNo contains the physically counted serials -> remove missing ones
                        serialsToRemove = existingSerials.filter((s) => !lineSerialSet.has(s.serialNo));
                    } else if (lineSerials.length === absQty) {
                        // line.serialNo contains the explicitly missing serials
                        serialsToRemove = existingSerials.filter((s) => lineSerialSet.has(s.serialNo));
                    } else {
                        throw AppError.badRequest(
                            `Serial count (${lineSerials.length}) must match countedQty (${line.countedQty}) or shortage variance (${absQty}) for item ${itemMaster.itemCode || line.itemId}`
                        );
                    }
                } else {
                    serialsToRemove = existingSerials.slice(0, absQty);
                }

                if (serialsToRemove.length < absQty) {
                    throw AppError.unprocessable(
                        `Insufficient on-hand serials (${serialsToRemove.length}/${absQty}) to deduct shortage for item ${itemMaster.itemCode || line.itemId}`
                    );
                }

                const lotQtyMap = new Map();
                for (const sr of serialsToRemove) {
                    if (sr.onHandInventoryLotId && sr.onHandInventoryLot) {
                        const existingEntry = lotQtyMap.get(sr.onHandInventoryLotId) || {
                            lot: sr.onHandInventoryLot,
                            qty: 0,
                        };
                        existingEntry.qty += 1;
                        lotQtyMap.set(sr.onHandInventoryLotId, existingEntry);
                    }
                }

                for (const { lot, qty } of lotQtyMap.values()) {
                    const newQty = Math.max(0, Number(lot.qty) - qty);
                    await tx.INV_OnHand_Lot.update({
                        where: { id: lot.id },
                        data: {
                            qty: newQty,
                            totalValue: Number((newQty * Number(lot.rate || 0)).toFixed(2)),
                        },
                    });
                    trxLotRows.push({
                        transactionId: adjTransaction.id,
                        itemId: line.itemId,
                        lotNum: lot.lotNo,
                        qty,
                        uom,
                        rate: Number(lot.rate || 0),
                    });
                }

                await tx.INV_OnHand_Serial.deleteMany({
                    where: { id: { in: serialsToRemove.map((s) => s.id) } },
                });

                trxSerialRows.push(
                    ...serialsToRemove.map((s) => ({
                        transactionId: adjTransaction.id,
                        itemId: line.itemId,
                        serialNo: s.serialNo,
                    }))
                );
            } else {
                const availableLots = await tx.INV_OnHand_Lot.findMany({
                    where: {
                        itemId: line.itemId,
                        locationId: cycleCount.locationId,
                        storeId: targetStoreId,
                        inventoryStatusId,
                        stockStatusId,
                        qty: { gt: 0 },
                    },
                    orderBy: { createdAt: "asc" },
                });

                let remaining = absQty;
                for (const lot of availableLots) {
                    if (remaining <= 0) break;
                    const deductQty = Math.min(remaining, Number(lot.qty));
                    const newQty = Number(lot.qty) - deductQty;
                    await tx.INV_OnHand_Lot.update({
                        where: { id: lot.id },
                        data: {
                            qty: newQty,
                            totalValue: Number((newQty * Number(lot.rate || 0)).toFixed(2)),
                        },
                    });
                    trxLotRows.push({
                        transactionId: adjTransaction.id,
                        itemId: line.itemId,
                        lotNum: lot.lotNo,
                        qty: deductQty,
                        uom,
                        rate: Number(lot.rate || 0),
                    });
                    remaining -= deductQty;
                }

                if (remaining > 0) {
                    throw AppError.unprocessable(
                        `Insufficient lot stock to deduct shortage (${absQty}) for item ${itemMaster.itemCode || line.itemId}`
                    );
                }
            }

            await updateOnHandAggregate(tx, {
                itemId: line.itemId,
                locationId: cycleCount.locationId,
                storeId: targetStoreId,
                stockStatusId,
                inventoryStatusId,
                companyId: cycleCount.companyId,
                qty: absQty,
                operation: "decrement",
            });

            trxDetailRows.push({
                transactionId: adjTransaction.id,
                itemId: line.itemId,
                itemSubGroupId,
                qty: absQty,
                uom,
                inventoryStatusId,
                stockStatusId,
            });

            await recordInventoryIssue(tx, {
                itemId: line.itemId,
                locationId: cycleCount.locationId,
                storeId: targetStoreId,
                itemGroupId,
                itemSubGroupId,
                inventoryStatusId,
                stockStatusId,
                qty: absQty,
                uom,
                date: new Date(),
                clientId: cycleCount.clientId,
                companyId: cycleCount.companyId,
                itemCode: itemMaster.itemCode,
            });
        }
    }

    await Promise.all([
        batchInsertSafe(tx, "INV_TRX_Lot", trxLotRows),
        batchInsertSafe(tx, "INV_TRX_Serial", trxSerialRows),
        batchInsertSafe(tx, "INV_TRX_Detail", trxDetailRows),
    ]);

    return {
        adjustedLines: varianceLines.length,
        transactionId: adjTransaction.id,
    };
};

cycleCountService._computeItemClassifications = computeItemClassifications;
cycleCountService._getIntervalDays = getIntervalDays;
cycleCountService._deriveItemCountType = deriveItemCountType;
cycleCountService._deriveBatchCountType = deriveBatchCountType;

module.exports = cycleCountService;
