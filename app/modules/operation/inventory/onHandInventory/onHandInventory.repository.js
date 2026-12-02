const prisma = require("../../../../shared/prisma/prisma");

function countInventory(where) {
    return prisma.INV_OnHand_Header.count({ where });
}

function findInventoryRecords(where, skip, take, orderBy) {
    return prisma.INV_OnHand_Header.findMany({
        where,
        skip,
        take,
        include: {
            item: {
                select: {
                    id: true,
                    nameCode: true,
                    itemCode: true,
                    serialNumber: true,
                },
            },
            itemGroup: {
                select: {
                    id: true,
                    itemGroupName: true,
                },
            },
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupName: true,
                },
            },
            inventoryStatus: {
                select: {
                    id: true,
                    code: true,
                    description: true,
                },
            },
            stockStatus: {
                select: {
                    id: true,
                    code: true,
                    status: true,
                    description: true,
                },
            },
            location: {
                select: {
                    id: true,
                    branchName: true,
                    branchCode: true,
                },
            },
            store: {
                select: {
                    id: true,
                    storeName: true,
                },
            },
            onHandInventoryLot: {
                select: {
                    id: true,
                    lotNo: true,
                    qty: true,
                    rate: true,
                    totalValue: true,
                    createdAt: true,
                },
            },
        },
        orderBy,
    });
}

function findCompanyByIdOrCode(companyIdentifier) {
    if (!companyIdentifier || typeof companyIdentifier !== 'string') {
        return null;
    }
    const val = companyIdentifier.trim();

    return prisma.MST_ADM_Company.findFirst({
        where: {
            OR: [
                { id: val },
                { code: { equals: val, mode: 'insensitive' } },
                { name: { equals: val, mode: 'insensitive' } },
                { nameCode: { equals: val, mode: 'insensitive' } },
            ],
        },
        select: {
            id: true,
            code: true,
            name: true,
        },
    });
}

function findBranchesByCompanyId(companyId, clientId, branchIds) {
    const where = {
        companyId,
        deleted: false,
        ...(clientId ? { clientId } : {}),
    };

    if (Array.isArray(branchIds) && branchIds.length > 0) {
        where.id = { in: branchIds };
    } else if (typeof branchIds === 'string' && branchIds.trim()) {
        where.id = branchIds.trim();
    }

    return prisma.MST_ADM_Branch.findMany({
        where,
        select: {
            id: true,
            branchName: true,
            branchCode: true,
        },
        orderBy: {
            branchName: 'asc',
        },
    });
}

function findCompanyInventorySummary(where) {
    return prisma.INV_OnHand_Header.findMany({
        where,
        select: {
            itemId: true,
            stockQty: true,
            item: {
                select: {
                    purchasePrice: true,
                    openingRate: true,
                    MRP: true,
                },
            },
            onHandInventoryLot: {
                select: {
                    qty: true,
                    rate: true,
                    totalValue: true,
                },
            },
        },
    });
}

function findDistinctInventoryItems(where) {
    return prisma.INV_OnHand_Header.findMany({
        where,
        distinct: ['itemId'],
        select: {
            itemId: true,
        },
    });
}

function findInventoryRecordsByItemIds(where) {
    return prisma.INV_OnHand_Header.findMany({
        where,
        include: {
            item: {
                select: {
                    id: true,
                    itemId: true,
                    itemCode: true,
                    itemName: true,
                    nameCode: true,
                    uom: true,
                    purchasePrice: true,
                    openingRate: true,
                    MRP: true,
                },
            },
            itemGroup: {
                select: {
                    id: true,
                    itemGroupName: true,
                },
            },
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupName: true,
                },
            },
            onHandInventoryLot: {
                select: {
                    id: true,
                    qty: true,
                    rate: true,
                    totalValue: true,
                },
            },
        },
    });
}

module.exports = {
    countInventory,
    findInventoryRecords,
    findCompanyByIdOrCode,
    findBranchesByCompanyId,
    findCompanyInventorySummary,
    findDistinctInventoryItems,
    findInventoryRecordsByItemIds,
};
