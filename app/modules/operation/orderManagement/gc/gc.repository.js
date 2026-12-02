const prisma = require("../../../../shared/prisma/prisma");

function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue },
    });
}

function createBooking(tx, data) {
    return tx.OM_BR_Header.create({ data });
}

function updateBooking(tx, bookingId, data) {
    return tx.OM_BR_Header.update({
        where: { id: bookingId },
        data,
    });
}

async function getBookingCnPolicy(tx, bookingId) {
    const booking = await tx.OM_BR_Header.findUnique({
        where: { id: bookingId },
        select: {
            id: true,
            customer: {
                select: {
                    multiCNAllowed: true,
                },
            },
        },
    });

    if (!booking) {
        return null;
    }

    const existingCnCount = await tx.OM_CN_Header.count({
        where: { bookingId },
    });

    return {
        multiCNAllowed: booking.customer?.multiCNAllowed === true,
        existingCnCount,
    };
}

function linkGcChildRowsToBooking(tx, table, gcId, bookingId) {
    return tx[table].updateMany({
        where: { gcId },
        data: {
            bookingRequestId: bookingId,
        },
    });
}

function deleteBookingOnlyChildRows(tx, table, bookingId) {
    return tx[table].deleteMany({
        where: {
            bookingRequestId: bookingId,
            gcId: null,
        },
    });
}

function unlinkGcChildRowsFromBooking(tx, table, gcId) {
    return tx[table].updateMany({
        where: { gcId },
        data: { bookingRequestId: null },
    });
}

function linkGcDocumentsToBooking(tx, gcId, bookingId) {
    return tx.MST_GBL_Document.updateMany({
        where: { goodsConsignmentId: gcId },
        data: {
            goodsConsignmentId: gcId,
            bookingRequestId: bookingId,
        },
    });
}

function linkBookingJobsToGc(tx, gcId, bookingId) {
    return tx.OPS_BR_Job.updateMany({
        where: {
            bookingRequestId: bookingId,
            OR: [
                { gcId: null },
                { gcId },
            ],
        },
        data: { gcId },
    });
}

async function getMaxBookingJobSequence(tx, bookingId) {
    const result = await tx.OPS_BR_Job.aggregate({
        where: { bookingRequestId: bookingId },
        _max: { sequence: true },
    });
    return result._max.sequence ?? 0;
}

function deleteBookingOnlyDocuments(tx, bookingId) {
    return tx.MST_GBL_Document.deleteMany({
        where: {
            bookingRequestId: bookingId,
            goodsConsignmentId: null,
        },
    });
}

function findGcLinkedBookingGoods(tx, bookingId) {
    return tx.OM_BR_Goods.findMany({
        where: {
            bookingRequestId: bookingId,
            gcId: { not: null },
        },
        select: {
            quantity: true,
            weight: true,
            totalWeight: true,
            totalVolume: true,
            totalPackages: true,
        },
    });
}

function findGcLinkedHeaders(tx, bookingId) {
    return tx.OM_CN_Header.findMany({
        where: {
            bookingId: bookingId,
        },
        select: {
            loadWeight: true,
            totalWeight: true,
            totalVolume: true,
            totalPackages: true,
        },
    });
}

// Nested relation keys that trigger Prisma checked-input mode.
// We create the header with scalar fields first (unchecked input → scalar FKs work),
// then attach nested records via update so no `connect` objects are needed.
const GC_NESTED_KEYS = [
    'transportSubService', 'Charge', 'instructions', 'shipmentDetails',
    'articles', 'invoice', 'BookingService', 'bookingJobs', 'attachments',
];

async function createGc(tx, data) {
    // Strip relation object keys and removed schema fields
    const {
        gcStatus, serviceNetwork, bookingBranch, servingBranch,
        deliveryBranch, consignor, consignee, company,
        cnType,  // removed from OM_CN_Header schema
        ...rest
    } = data;

    // Separate nested creates from scalar fields
    const nestedData = {};
    const scalarData = { ...rest };
    for (const key of GC_NESTED_KEYS) {
        if (key in scalarData) {
            nestedData[key] = scalarData[key];
            delete scalarData[key];
        }
    }

    // Create header with scalar fields only → unchecked input mode → scalar FKs accepted
    const gc = await tx.OM_CN_Header.create({ data: scalarData });

    // Attach nested child records via update (parent's required relations already satisfied)
    if (Object.keys(nestedData).length > 0) {
        await tx.OM_CN_Header.update({ where: { id: gc.id }, data: nestedData });
    }

    return gc;
}

function findGcById(txOrPrisma, id, include) {
    return txOrPrisma.OM_CN_Header.findUnique({
        where: { id },
        ...(include ? { include } : {}),
    });
}

function updateGc(txOrPrisma, id, data) {
    return txOrPrisma.OM_CN_Header.update({
        where: { id },
        data,
    });
}

function deleteGcTracking(tx, gcId) {
    return tx.VB_CN_Track.deleteMany({
        where: { gcId },
    });
}

function groupGcByStatus(where) {
    return prisma.OM_CN_Header.groupBy({
        by: ["gcStatusId"],
        where,
        _count: { _all: true },
    });
}

function findStatusesByIds(statusIds) {
    return prisma.MST_GBL_GeneralCode.findMany({
        where: { id: { in: statusIds } },
        select: { id: true, codeValue: true },
    });
}

function createCnInv(data) {
    return prisma.HUB_INV_CN_Header.create({
        data,
        include: { transactions: true },
    });
}

module.exports = {
    findStatus,
    createBooking,
    updateBooking,
    getBookingCnPolicy,
    linkGcChildRowsToBooking,
    deleteBookingOnlyChildRows,
    unlinkGcChildRowsFromBooking,
    linkGcDocumentsToBooking,
    linkBookingJobsToGc,
    getMaxBookingJobSequence,
    deleteBookingOnlyDocuments,
    findGcLinkedBookingGoods,
    findGcLinkedHeaders,
    createGc,
    findGcById,
    updateGc,
    deleteGcTracking,
    groupGcByStatus,
    findStatusesByIds,
    createCnInv,
};
