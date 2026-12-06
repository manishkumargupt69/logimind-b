function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue },
    });
}

function createBooking(tx, data) {
    return tx.OM_BR_Header.create({
        data,
    });
}

function findTransportService(tx, id) {
    return tx.MST_OPS_Service.findUnique({
        where: { id },
        select: { id: true, cnTypeId: true },
    });
}

function findBookingById(tx, id) {
    return tx.OM_BR_Header.findUnique({
        where: { id },
        include: {
            shipmentDetails: {
                include: {
                    serials: true,
                    labelSerials: true,
                },
            },
            brStatus: true,
            gcs: {
                select: {
                    gcNumber: true,
                },
            },
            serviceNetwork: {
                select: {
                    pickupAndDelivery: true,
                },
            },
        },
    });
}

function updateBooking(tx, id, data) {
    return tx.OM_BR_Header.update({
        where: { id },
        data,
    });
}

function createGc(tx, data) {
    return tx.OM_CN_Header.create({
        data,
    });
}

function updateBookingGcLink(tx, id, gc) {
    return tx.OM_BR_Header.update({
        where: { id },
        data: { isGCGenerated: true, gcId: gc.id, gcNumber: gc.gcNumber },
    });
}

function updateGcLinkedTable(tx, tableName, bookingId, gcId) {
    return tx[tableName].updateMany({
        where: {
            OR: [
                { bookingRequestId: bookingId },
                { gcId },
            ],
        },
        data: {
            bookingRequestId: bookingId,
            gcId,
        },
    });
}

function updateGcLinkedDocuments(tx, bookingId, gcId) {
    return tx.MST_GBL_Document.updateMany({
        where: {
            OR: [
                { bookingRequestId: bookingId },
                { goodsConsignmentId: gcId },
            ],
        },
        data: {
            bookingRequestId: bookingId,
            goodsConsignmentId: gcId,
        },
    });
}

function findBookingGoods(tx, bookingId) {
    return tx.OM_BR_Goods.findMany({
        where: { bookingRequestId: bookingId },
    });
}

function createHubInventoryHeader(tx, data) {
    return tx.HUB_INV_CN_Header.create({
        data,
    });
}

function createHubInventoryDetail(tx, data) {
    return tx.HUB_INV_CN_Detail.create({
        data,
    });
}

module.exports = {
    findStatus,
    createBooking,
    findTransportService,
    findBookingById,
    updateBooking,
    createGc,
    updateBookingGcLink,
    updateGcLinkedTable,
    updateGcLinkedDocuments,
    findBookingGoods,
    createHubInventoryHeader,
    createHubInventoryDetail,
};
