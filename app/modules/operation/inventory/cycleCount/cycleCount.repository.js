const prisma = require("../../../../shared/prisma/prisma");

const getDb = (tx) => tx || prisma;

const findBranchById = (tx, branchId) => {
    return getDb(tx).MST_ADM_Branch.findUnique({
        where: { id: branchId },
        select: { id: true, branchName: true, branchCode: true },
    });
};

const findStoreById = (tx, storeId) => {
    return getDb(tx).MST_INV_Store.findUnique({
        where: { id: storeId },
        select: { id: true, storeName: true },
    });
};

const findItemsByIds = (tx, itemIds) => {
    return getDb(tx).MST_INV_Item.findMany({
        where: { id: { in: itemIds } },
        select: {
            id: true,
            itemCode: true,
            itemName: true,
            uom: true,
            serialNumber: true,
            purchasePrice: true,
            itemGroupId: true,
            itemSubGroupId: true,
            abcCategoryId: true,
            fsnCategoryId: true,
            fsn_abc: true,
            abcCategory: { select: { id: true, codeValue: true } },
            fsnCategory: { select: { id: true, codeValue: true } },
            itemGroup: { select: { id: true, itemGroupName: true } },
            itemSubGroup: { select: { id: true, itemSubGroupName: true } },
        },
    });
};

const findOnHandStocks = (tx, { itemIds, locationId, storeId, clientId, companyId }) => {
    return getDb(tx).INV_OnHand_Header.findMany({
        where: {
            itemId: { in: itemIds },
            locationId,
            ...(storeId ? { storeId } : {}),
            clientId,
            companyId,
        },
    });
};

const createCycleCount = (tx, data) => {
    return getDb(tx).INV_Cycle_Count_Header.create({
        data,
        include: {
            details: {
                orderBy: { lineNo: "asc" },
            },
        },
    });
};

const updateCycleCount = (tx, id, data) => {
    return getDb(tx).INV_Cycle_Count_Header.update({
        where: { id },
        data,
        include: {
            details: {
                orderBy: { lineNo: "asc" },
            },
        },
    });
};

const searchCycleCounts = async ({
    clientId,
    companyId,
    locationId,
    storeId,
    countType,
    status,
    countNumber,
    fromDate,
    toDate,
    page = 1,
    limit = 10,
}) => {
    const pageNum = Number(page) || 1;
    const limitNum = Number(limit) || 10;
    const skip = (pageNum - 1) * limitNum;

    const where = {
        deleted: false,
        ...(clientId !== undefined ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        ...(locationId ? { locationId } : {}),
        ...(storeId ? { storeId } : {}),
        ...(countType ? { countType: String(countType).trim().toUpperCase() } : {}),
        ...(status ? { status } : {}),
        ...(countNumber ? { countNumber: { contains: countNumber, mode: "insensitive" } } : {}),
    };

    if (fromDate || toDate) {
        where.countDate = {};
        if (fromDate) where.countDate.gte = new Date(fromDate);
        if (toDate) where.countDate.lte = new Date(toDate);
    }

    const [data, totalCount] = await Promise.all([
        prisma.INV_Cycle_Count_Header.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip,
            take: limitNum,
        }),
        prisma.INV_Cycle_Count_Header.count({ where }),
    ]);

    return {
        data,
        totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum) || 1,
    };
};

const findCycleCountById = (id, clientId, companyId, tx) => {
    return getDb(tx).INV_Cycle_Count_Header.findFirst({
        where: {
            id,
            deleted: false,
            ...(clientId !== undefined ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        include: {
            details: {
                orderBy: { lineNo: "asc" },
            },
        },
    });
};

const findGeneralCodesByType = (tx, clientId, codeType) => {
    return getDb(tx).MST_GBL_GeneralCode.findMany({
        where: {
            codeType: { equals: codeType, mode: "insensitive" },
            deleted: false,
            isActive: true,
            ...(clientId !== undefined
                ? { OR: [{ clientId: Number(clientId) }, { clientId: 1000 }, { clientId: null }] }
                : {}),
        },
        orderBy: { clientId: "desc" },
        select: { id: true, codeValue: true, clientId: true },
    });
};

const findActiveItemsForClassification = (tx, { clientId, companyId, itemIds }) => {
    return getDb(tx).MST_INV_Item.findMany({
        where: {
            deleted: false,
            isActive: true,
            ...(clientId !== undefined ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { OR: [{ companyId }, { companyId: null }] } : {}),
            ...(Array.isArray(itemIds) && itemIds.length > 0 ? { id: { in: itemIds } } : {}),
        },
        select: {
            id: true,
            itemCode: true,
            itemName: true,
            purchasePrice: true,
            openingRate: true,
            MRP: true,
            fsnCategoryId: true,
            abcCategoryId: true,
            fsn_abc: true,
            createdAt: true,
        },
    });
};

const findInventoryTransactionsForItems = (tx, { clientId, companyId, itemIds }) => {
    return getDb(tx).INV_TRX_Detail.findMany({
        where: {
            ...(Array.isArray(itemIds) && itemIds.length > 0 ? { itemId: { in: itemIds } } : {}),
            transaction: {
                ...(clientId !== undefined ? { clientId: Number(clientId) } : {}),
                ...(companyId ? { companyId } : {}),
            },
        },
        select: {
            itemId: true,
            qty: true,
            transaction: {
                select: {
                    trxDate: true,
                    docType: true,
                },
            },
        },
    });
};

const findOnHandQtyTotalsByItem = (tx, { clientId, companyId, itemIds }) => {
    return getDb(tx).INV_OnHand_Header.groupBy({
        by: ["itemId"],
        where: {
            ...(clientId !== undefined ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId } : {}),
            ...(Array.isArray(itemIds) && itemIds.length > 0 ? { itemId: { in: itemIds } } : {}),
        },
        _sum: { stockQty: true },
    });
};

const BULK_UPDATE_CHUNK_SIZE = 500;

const bulkUpdateItemClassification = async (tx, { itemIds, fsnCategoryId, abcCategoryId, fsn_abc, updateBy }) => {
    if (!Array.isArray(itemIds) || itemIds.length === 0) return { count: 0 };

    const db = getDb(tx);
    const updateAt = new Date();
    let updatedCount = 0;

    for (let i = 0; i < itemIds.length; i += BULK_UPDATE_CHUNK_SIZE) {
        const chunk = itemIds.slice(i, i + BULK_UPDATE_CHUNK_SIZE);
        const res = await db.MST_INV_Item.updateMany({
            where: { id: { in: chunk } },
            data: {
                fsnCategoryId,
                abcCategoryId,
                fsn_abc,
                updateAt,
                ...(updateBy ? { updateBy } : {}),
            },
        });
        updatedCount += res.count || 0;
    }

    return { count: updatedCount };
};

const findDistinctItemScopes = async () => {
    const rows = await prisma.MST_INV_Item.findMany({
        where: { deleted: false, isActive: true },
        distinct: ["clientId", "companyId"],
        select: { clientId: true, companyId: true },
    });
    return rows.filter((r) => r.clientId !== undefined && r.clientId !== null);
};

const findLocationOnHandForDue = (tx, {
    locationId,
    storeId,
    clientId,
    companyId,
    includeZeroStock = false,
    abcCategory,
    fsnCategory,
    fsn_abc,
}) => {
    const itemWhere = {
        deleted: false,
        isActive: true,
        ...(abcCategory ? {
            abcCategory: {
                codeValue: { equals: String(abcCategory).trim(), mode: "insensitive" },
            },
        } : {}),
        ...(fsn_abc ? { fsn_abc: String(fsn_abc).trim().toUpperCase() } : {}),
        ...(fsnCategory ? {
            fsnCategory: {
                codeValue: { equals: String(fsnCategory).trim(), mode: "insensitive" },
            },
        } : {}),
    };

    return getDb(tx).INV_OnHand_Header.findMany({
        where: {
            locationId,
            ...(storeId ? { storeId } : {}),
            ...(clientId !== undefined ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId } : {}),
            ...(!includeZeroStock ? { stockQty: { gt: 0 } } : {}),
            item: itemWhere,
        },
        select: {
            itemId: true,
            stockQty: true,
            uom: true,
            inventoryStatusId: true,
            stockStatusId: true,
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                    nameCode: true,
                    uom: true,
                    abcCategoryId: true,
                    fsnCategoryId: true,
                    fsn_abc: true,
                    abcCategory: { select: { id: true, codeValue: true } },
                    fsnCategory: { select: { id: true, codeValue: true } },
                    itemGroup: { select: { id: true, itemGroupName: true } },
                    itemSubGroup: { select: { id: true, itemSubGroupName: true } },
                },
            },
        },
    });
};

const findLastCountDatesByItems = async (tx, { locationId, storeId, clientId, companyId, itemIds, asOfDate }) => {
    if (!Array.isArray(itemIds) || itemIds.length === 0) return new Map();

    const rows = await getDb(tx).INV_Cycle_Count_Detail.findMany({
        where: {
            itemId: { in: itemIds },
            cycleCount: {
                locationId,
                deleted: false,
                status: { in: ["Submitted", "Approved"] },
                ...(asOfDate ? { countDate: { lte: asOfDate } } : {}),
                ...(storeId ? { storeId } : {}),
                ...(clientId !== undefined ? { clientId: Number(clientId) } : {}),
                ...(companyId ? { companyId } : {}),
            },
        },
        select: {
            itemId: true,
            cycleCount: {
                select: { countDate: true },
            },
        },
    });

    const latestMap = new Map();
    for (const row of rows) {
        const dt = row.cycleCount?.countDate ? new Date(row.cycleCount.countDate) : null;
        if (!dt) continue;
        const prev = latestMap.get(row.itemId);
        if (!prev || dt > prev) {
            latestMap.set(row.itemId, dt);
        }
    }
    return latestMap;
};

module.exports = {
    findBranchById,
    findStoreById,
    findItemsByIds,
    findOnHandStocks,
    createCycleCount,
    updateCycleCount,
    searchCycleCounts,
    findCycleCountById,
    findGeneralCodesByType,
    findActiveItemsForClassification,
    findInventoryTransactionsForItems,
    findOnHandQtyTotalsByItem,
    bulkUpdateItemClassification,
    findDistinctItemScopes,
    findLocationOnHandForDue,
    findLastCountDatesByItems,
};
