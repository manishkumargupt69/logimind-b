function createGsrn(tx, data) {
    return tx.PRC_GSRN_Header.create({
        data,
        include: { gsrnDetails: true },
    });
}

function updateGsrn(tx, id, data) {
    return tx.PRC_GSRN_Header.update({
        where: { id },
        data,
        include: { gsrnDetails: true },
    });
}

function deleteGsrnSerials(tx, gsrnId) {
    return tx.PRC_GSRN_Serial.deleteMany({ where: { gsrnId } });
}

function insertGsrnSerials(tx, serialRows) {
    return tx.PRC_GSRN_Serial.createMany({
        data: serialRows,
    });
}

function findGsrnById(tx, gsrnId) {
    return tx.PRC_GSRN_Header.findUnique({
        where: { id: gsrnId },
        include: {
            vendor: {
                include: { account: true },
            },
            po: true,
            status: true,
            gsrnSerial: true,
            store: {
                include: {
                    contactPerson: {
                        include: {
                            employee: true,
                            department: true,
                        },
                    },
                },
            },
            gsrnDetails: { include: { gsrnSerial: true } },
        },
    });
}

function upsertOnHandInventory(tx, data) {
    return tx.INV_OnHand_Header.upsert(data);
}

function upsertOnHandLot(tx, data) {
    return tx.INV_OnHand_Lot.upsert(data);
}

function findItemById(tx, itemId) {
    return tx.MST_INV_Item.findUnique({
        where: { id: itemId },
        select: {
            id: true,
            itemCode: true,
            itemName: true,
            description: true,
            serialNumber: true,
            isFixedAsset: true,
            assetCodePrefix: true,
            expectedLife: true,
            partModel: true,
            makeId: true,
            make: {
                select: {
                    id: true,
                    name: true,
                },
            },
            modelId: true,
            model: {
                select: {
                    id: true,
                    modelName: true,
                    size: true,
                    nsd: true,
                },
            },
            depreciationMethod: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            goodsService: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            accountId: true,
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupCode: true,
                    itemSubGroupName: true,
                    ledgerId: true,
                },
            },
        },
    });
}

function findPoDetail(tx, poId, itemId) {
    return tx.PRC_PO_Detail.findFirst({
        where: { poId, itemId },
    });
}

function updatePoDetail(tx, id, data) {
    return tx.PRC_PO_Detail.update({
        where: { id },
        data,
    });
}

function updatePoHeader(tx, id, data) {
    return tx.PRC_PO_Header.update({
        where: { id },
        data,
    });
}

function updateGsrnStatus(tx, id, statusId) {
    return tx.PRC_GSRN_Header.update({
        where: { id },
        data: { statusId },
    });
}

function findItemsByIds(tx, itemIds) {
    if (!Array.isArray(itemIds) || !itemIds.length) return [];
    return tx.MST_INV_Item.findMany({
        where: { id: { in: itemIds } },
        select: {
            id: true,
            itemCode: true,
            itemName: true,
            description: true,
            serialNumber: true,
            isFixedAsset: true,
            assetCodePrefix: true,
            expectedLife: true,
            partModel: true,
            makeId: true,
            make: {
                select: {
                    id: true,
                    name: true,
                },
            },
            modelId: true,
            model: {
                select: {
                    id: true,
                    modelName: true,
                    size: true,
                    nsd: true,
                },
            },
            depreciationMethod: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            goodsService: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            accountId: true,
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupCode: true,
                    itemSubGroupName: true,
                    ledgerId: true,
                },
            },
        },
    });
}

module.exports = {
    createGsrn,
    updateGsrn,
    deleteGsrnSerials,
    insertGsrnSerials,
    findGsrnById,
    upsertOnHandInventory,
    upsertOnHandLot,
    findItemById,
    findItemsByIds,
    findPoDetail,
    updatePoDetail,
    updatePoHeader,
    updateGsrnStatus,
};
