const prisma = require('../../../../shared/prisma/prisma');

const gsrnReturnRepository = {};

gsrnReturnRepository.findReturnHeaderById = async (id, clientId, companyId) => {
    const where = { id };
    if (clientId) where.clientId = clientId;
    if (companyId) where.companyId = companyId;

    return prisma.PRC_GSRN_Return_Header.findFirst({
        where,
        select: {
            id: true,
            returnNumber: true,
            returnDate: true,
            vendorId: true,
            branchId: true,
            returnReason: true,
            description: true,
            totalAmount: true,
            createdAt: true,
            createdBy: true,
            vendor: {
                select: { id: true, vendorName: true, code: true }
            },
            branch: {
                select: { id: true, branchName: true, branchCode: true }
            },
            status: {
                select: { id: true, codeValue: true, name: true }
            },
            returnDetails: {
                select: {
                    id: true,
                    srNo: true,
                    gsrnId: true,
                    gsrnDetailId: true,
                    deliveryChallan: true,
                    invoice: true,
                    itemGroupId: true,
                    itemSubGroupId: true,
                    itemId: true,
                    itemCode: true,
                    itemDescription: true,
                    make: true,
                    uom: true,
                    gsrnQty: true,
                    returnQty: true,
                    rate: true,
                    amount: true,
                    remarks: true,
                    gsrn: {
                        select: { id: true, gsrnNumber: true }
                    },
                    returnSerials: {
                        select: { id: true, serialNo: true }
                    }
                },
                orderBy: { srNo: 'asc' }
            }
        }
    });
};

gsrnReturnRepository.findReturnHeaderForUpdate = async (tx, id, clientId, companyId) => {
    return tx.PRC_GSRN_Return_Header.findFirst({
        where: { id, clientId, companyId },
        select: {
            id: true,
            branchId: true,
            statusId: true,
            status: { select: { id: true, codeValue: true } }
        }
    });
};

gsrnReturnRepository.findGsrnDetailsByIds = async (tx, gsrnDetailIds) => {
    return tx.PRC_GSRN_Detail.findMany({
        where: { id: { in: gsrnDetailIds } },
        select: {
            id: true,
            gsrnId: true,
            srNo: true,
            itemId: true,
            itemSubGroupId: true,
            gsrnQty: true,
            receivedQty: true,
            gsrnRate: true,
            gsrnUom: true,
            gsrn: {
                select: {
                    id: true,
                    gsrnNumber: true,
                    storeId: true,
                    deliveryChallan: true,
                    invoice: true,
                    itemGroupId: true
                }
            },
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                    description: true,
                    itemGroupId: true,
                    serialNumber: true
                }
            }
        }
    });
};

gsrnReturnRepository.getAlreadyReturnedQuantities = async (tx, gsrnDetailIds, excludeHeaderId = null) => {
    const where = { gsrnDetailId: { in: gsrnDetailIds } };
    if (excludeHeaderId) {
        where.returnHeaderId = { not: excludeHeaderId };
    }

    const results = await tx.PRC_GSRN_Return_Detail.groupBy({
        by: ['gsrnDetailId'],
        where,
        _sum: { returnQty: true }
    });

    const map = new Map();
    for (const r of results) {
        map.set(r.gsrnDetailId, r._sum.returnQty || 0);
    }
    return map;
};

gsrnReturnRepository.getAlreadyReturnedSerials = async (tx, itemIds, serialNos, excludeHeaderId = null) => {
    if (!serialNos || !serialNos.length) return [];
    const where = {
        itemId: { in: itemIds },
        serialNo: { in: serialNos }
    };
    if (excludeHeaderId) {
        where.returnDetail = { returnHeaderId: { not: excludeHeaderId } };
    }

    return tx.PRC_GSRN_Return_Serial.findMany({
        where,
        select: { serialNo: true, itemId: true }
    });
};

gsrnReturnRepository.findStatusByValue = async (tx, codeValue, clientId) => {
    let status = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: { in: ['GSRNReturnStatus', 'GSRNStatus'] },
            codeValue
        },
        select: { id: true }
    });

    if (!status) {
        status = await tx.MST_GBL_GeneralCode.findFirst({
            where: { codeValue },
            select: { id: true }
        });
    }

    if (!status && clientId) {
        status = await tx.MST_GBL_GeneralCode.findFirst({
            where: { clientId },
            select: { id: true }
        });
    }

    return status;
};

gsrnReturnRepository.findOnHandLot = async (tx, itemId, locationId, lotNo) => {
    return tx.INV_OnHand_Lot.findFirst({
        where: { itemId, locationId, lotNo },
        select: { id: true, qty: true, totalValue: true, rate: true, inventoryStatusId: true, stockStatusId: true }
    });
};

gsrnReturnRepository.updateOnHandLot = async (tx, id, data) => {
    return tx.INV_OnHand_Lot.update({
        where: { id },
        data,
        select: { id: true }
    });
};

gsrnReturnRepository.findOnHandHeader = async (tx, itemId, locationId, companyId) => {
    return tx.INV_OnHand_Header.findFirst({
        where: { itemId, locationId, companyId },
        select: { id: true, stockQty: true, inventoryStatusId: true, stockStatusId: true }
    });
};

gsrnReturnRepository.updateOnHandHeader = async (tx, id, data) => {
    return tx.INV_OnHand_Header.update({
        where: { id },
        data,
        select: { id: true }
    });
};

gsrnReturnRepository.findStockStatus = async (tx, statusName) => {
    return tx.MST_GBL_Stock_Status.findFirst({
        where: {
            OR: [
                { status: { equals: statusName, mode: 'insensitive' } },
                { code: { equals: statusName, mode: 'insensitive' } }
            ],
            deleted: false
        },
        select: { id: true }
    });
};

gsrnReturnRepository.updateOnHandSerialsStatus = async (tx, itemId, serialNos, stockStatusId) => {
    if (!serialNos || !serialNos.length) return;
    return tx.INV_OnHand_Serial.updateMany({
        where: {
            itemId,
            serialNo: { in: serialNos }
        },
        data: {
            stockStatusId,
            storeId: null
        }
    });
};

gsrnReturnRepository.createReturnHeader = async (tx, data) => {
    return tx.PRC_GSRN_Return_Header.create({
        data,
        select: {
            id: true,
            returnNumber: true,
            returnDate: true,
            vendorId: true,
            branchId: true,
            statusId: true,
            totalAmount: true
        }
    });
};

gsrnReturnRepository.updateReturnHeader = async (tx, id, data) => {
    return tx.PRC_GSRN_Return_Header.update({
        where: { id },
        data,
        select: {
            id: true,
            returnNumber: true,
            returnDate: true,
            vendorId: true,
            branchId: true,
            statusId: true,
            totalAmount: true
        }
    });
};

gsrnReturnRepository.deleteReturnDetailsByHeaderId = async (tx, returnHeaderId) => {
    return tx.PRC_GSRN_Return_Detail.deleteMany({
        where: { returnHeaderId }
    });
};

gsrnReturnRepository.createReturnDetail = async (tx, data) => {
    return tx.PRC_GSRN_Return_Detail.create({
        data,
        select: { id: true }
    });
};

gsrnReturnRepository.createReturnSerials = async (tx, serialRows) => {
    if (!serialRows || !serialRows.length) return;
    return tx.PRC_GSRN_Return_Serial.createMany({ data: serialRows });
};

module.exports = gsrnReturnRepository;
