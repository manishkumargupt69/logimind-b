function findExistingEWayBill(prismaClient, ewbNo) {
    return prismaClient.OPS_Eway_Bill.findFirst({
        where: { ewbNo },
        include: {
            itemList: true,
            VehiclListDetails: true,
        },
    });
}

function updateEWayBill(tx, id, data) {
    return tx.OPS_Eway_Bill.update({
        where: { id },
        data,
    });
}

function createEWayBill(tx, data) {
    return tx.OPS_Eway_Bill.create({ data });
}

function createAuditLogs(tx, data) {
    if (!data.length) {
        return Promise.resolve();
    }
    return tx.SU_Audit_Log.createMany({ data });
}

function findAllEWayBills(prismaClient, skip, take) {
    return prismaClient.OPS_Eway_Bill.findMany({
        skip,
        take,
        include: {
            itemList: true,
            VehiclListDetails: true,
        },
    });
}

function countEWayBills(prismaClient) {
    return prismaClient.OPS_Eway_Bill.count();
}

module.exports = {
    findExistingEWayBill,
    updateEWayBill,
    createEWayBill,
    createAuditLogs,
    findAllEWayBills,
    countEWayBills,
};
