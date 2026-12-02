const prisma = require("../../../shared/prisma/prisma");

function findPrefixType(tx, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DocumentType",
            codeValue,
        },
    });
}

function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType,
            codeValue,
        },
    });
}

function createRepairOrder(tx, data) {
    return tx.MST_Repair_Order.create({
        data,
        include: {
            repairOrderItems: true,
        },
    });
}

function findRepairOrderById(tx, id) {
    return tx.MST_Repair_Order.findUnique({
        where: {
            id,
        },
    });
}

function updateRepairOrder(tx, id, data) {
    return tx.MST_Repair_Order.update({
        where: {
            id,
        },
        data,
        include: {
            repairOrderItems: true,
        },
    });
}

function findRepairOrderForDispatch(tx, id) {
    return tx.MST_Repair_Order.findUnique({
        where: { id },
        include: {
            repairOrderItems: {
                include: {
                    item: {
                        select: {
                            id: true,
                            itemCode: true,
                            itemName: true,
                            itemGroupId: true,
                            itemSubGroupId: true,
                        },
                    },
                    repairOrderSerials: true,
                },
            },
            status: true,
            location: true,
            store: true,
            vendor: {
                select: {
                    id: true,
                    name: true,
                    branchId: true,
                },
            },
        },
    });
}

function findRepairOrderForAllocation(tx, id) {
    return tx.MST_Repair_Order.findUnique({
        where: { id },
        include: {
            repairOrderItems: {
                include: {
                    item: {
                        select: {
                            id: true,
                            itemCode: true,
                            itemName: true,
                            itemGroupId: true,
                            itemSubGroupId: true,
                        },
                    },
                    repairOrderSerials: true,
                },
            },
            status: true,
        },
    });
}

module.exports = {
    findPrefixType,
    findStatus,
    createRepairOrder,
    findRepairOrderById,
    updateRepairOrder,
    findRepairOrderForDispatch,
    findRepairOrderForAllocation,
};
