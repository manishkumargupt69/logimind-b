const prisma = require("../../../../shared/prisma/prisma");

function findPrefixType(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "MaterialRequest" },
    });
}

function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue },
    });
}

function createMr(tx, data) {
    return tx.INV_Material_Request.create({
        data,
    });
}

function findMrById(tx, id) {
    return tx.INV_Material_Request.findUnique({
        where: { id },
        include: {
            materialRequestDetails: true,
        },
    });
}

function updateMr(tx, id, data) {
    return tx.INV_Material_Request.update({
        where: { id },
        data,
    });
}

async function findMrIssueById(tx, id) {
    if (!id) return null;
    return tx.INV_Material_Request_Detail.findUnique({
        where: { id },
        include: {
            materialRequest: {
                select: {
                    id: true,
                    mrNumber: true,
                    mrDate: true,
                    branchId: true,
                    branch: {
                        select: {
                            id: true,
                            branchCode: true,
                            branchName: true,
                        },
                    },
                    storeId: true,
                    companyId: true,
                    clientId: true,
                    createdById: true,
                    createdBy: true,
                    createdByRole: true,
                    vehicleId: true,
                    jobSheetId: true,
                    requestType: true,
                    ormId: true,
                    jobSheet: {
                        select: {
                            id: true,
                            jobSheetNumber: true,
                            vehicleInDate: true,
                            createdAt: true,
                            vehicleId: true,
                            location: {
                                select: {
                                    id: true,
                                    branchCode: true,
                                    branchName: true,
                                },
                            },
                        },
                    },
                    orm: {
                        select: {
                            id: true,
                            ormNumber: true,
                            ormDate: true,
                        },
                    },
                },
            },
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    uom: true,
                    itemGroupId: true,
                    itemSubGroupId: true,
                },
            },
            itemGroup: true,
            itemSubGroup: true,
            stockStatus: true,
            inventoryStatus: true,
            issueLotDetails: true,
            issueHistory: true,
            issueSerials: true,
        },
    });
}

function findMrDetailById(tx, id) {
    return findMrIssueById(tx, id);
}

function findAvailableLots(tx, itemId, storeId, locationId, stockStatusId, inventoryStatusId) {
    return tx.INV_OnHand_Lot.findMany({
        where: {
            itemId,
            storeId,
            locationId,
            stockStatusId,
            ...(inventoryStatusId ? { inventoryStatusId } : {}),
            qty: { gt: 0 },
        },
        orderBy: { createdAt: "asc" },
        include: {
            onHandInventory: {
                select: { uom: true },
            },
            onHandInventorySerials: {
                where: {
                    stockStatusId,
                    ...(inventoryStatusId ? { inventoryStatusId } : {}),
                },
                select: {
                    id: true,
                    serialNo: true,
                },
            },
        },
    });
}

function updateMrDetail(tx, id, data) {
    const { updateAt, updateBy, ...cleanData } = data || {};
    return tx.INV_Material_Request_Detail.update({
        where: { id },
        data: cleanData,
    });
}

function updateLot(tx, id, qty, totalValue) {
    return tx.INV_OnHand_Lot.update({
        where: { id },
        data: {
            qty,
            totalValue,
        },
    });
}

function createMrIssueHistory(tx, data) {
    return tx.INV_MR_Issue_History.createMany({
        data,
    });
}

function createMrIssueLotDetails(tx, data) {
    return tx.INV_MR_Issue_Lot_Details.createMany({
        data,
    });
}

function calculateFIFOAmount(lots, requiredQty) {
    let remainingQty = Number(requiredQty);
    let totalAmount = 0;
    const allocations = [];

    for (const lot of lots) {
        if (remainingQty <= 0) break;

        const issuedQty = Math.min(remainingQty, Number(lot.qty));
        const amount = issuedQty * Number(lot.rate);

        allocations.push({
            lot,
            issuedQty,
            amount,
        });

        totalAmount += amount;
        remainingQty -= issuedQty;
    }

    return {
        totalAmount,
        remainingQty,
        allocations,
    };
}

module.exports = {
    findPrefixType,
    findStatus,
    createMr,
    findMrById,
    updateMr,
    findMrIssueById,
    findMrDetailById,
    findAvailableLots,
    updateMrDetail,
    updateLot,
    createMrIssueHistory,
    createMrIssueLotDetails,
    calculateFIFOAmount,
};