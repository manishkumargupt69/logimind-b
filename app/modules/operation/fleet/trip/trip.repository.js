const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

function withTransaction(work, options = { maxWait: 10000, timeout: 30000 }) {
    return prisma.$transaction(work, options);
}

const buildTripScopeWhere = (tripId, scope = {}) => ({
    id: tripId,
    ...(scope.clientId !== undefined && scope.clientId !== null ? { clientId: scope.clientId } : {}),
    ...(scope.companyId ? { companyId: scope.companyId } : {}),
});

function findTripSummary(tx, tripId, scope = {}) {
    return tx.OPS_PE_TRIP_HEADER.findFirst({
        where: buildTripScopeWhere(tripId, scope),
        select: {
            id: true,
            statusId: true,
            status: { select: { id: true, codeValue: true } },
            isCancelled: true,
            bidId: true,
            ownershipType: true,
            tripSheetId: true,
            vendorId: true,
            tripNumber: true,
            source: true,
            destination: true,
        },
    });
}

function findGeneralCode(tx, codeValue, codeType) {
    const where = {
        codeValue: { equals: codeValue, mode: "insensitive" },
    };

    if (codeType) {
        where.codeType = {
            in: [codeType, "BIDStatus", "BidStatus", "BIDSTATUS", "BID_STATUS"],
            mode: "insensitive",
        };
    }

    return tx.MST_GBL_GeneralCode.findFirst({ where });
}

function findTripSheet(tx, tripSheetId) {
    return tx.FLT_TripSheet_Header.findUnique({
        where: { id: tripSheetId },
        select: {
            id: true,
            driverId: true,
            vehicleId: true,
            tripSheetNumber: true,
            vehicle: {
                select: {
                    id: true,
                    vehicleNumber: true,
                    gpsLastLocation: true,
                    gpsLastLocationTime: true,
                    currentGPSStatus: {
                        select: {
                            lat: true,
                            lng: true,
                            address: true,
                        },
                        take: 1,
                        orderBy: { updatedAt: "desc" },
                    },
                },
            },
            driver: { select: { name: true, mobile: true } },
        },
    });
}

function updateTrip(tx, tripId, data) {
    return tx.OPS_PE_TRIP_HEADER.update({
        where: { id: tripId },
        data,
    });
}

function createBid(tx, data) {
    return tx.OPS_BID_Header.create({ data });
}

function updateBid(tx, bidId, data) {
    return tx.OPS_BID_Header.update({
        where: { id: bidId },
        data,
    });
}

function cancelBid(tx, bidId, statusId) {
    if (!statusId) {
        throw AppError.notFound("BID Status 'Cancelled' not found");
    }
    return Promise.all([
        tx.OPS_BID_Header.update({
            where: { id: bidId },
            data: { statusId },
        }),
        tx.OPS_BID_Supplier.updateMany({
            where: { bidId },
            data: { statusId },
        }),
    ]);
}

function upsertBidSupplier(tx, bidId, supplier, statusId) {
    const vendorId = typeof supplier === "string" ? supplier : (supplier?.vendorId || supplier?.id);
    const bidSupplierName = typeof supplier === "object" ? (supplier?.bidSupplierName || supplier?.vendorName || supplier?.name || null) : null;
    const bidSupplierEmail = typeof supplier === "object" ? (supplier?.bidSupplierEmail || supplier?.vendorEmail || supplier?.email || null) : null;
    const bidSupplierPhone = typeof supplier === "object" ? (supplier?.bidSupplierPhone || supplier?.vendorPhone || supplier?.vendorContact || supplier?.phone || supplier?.mobile || null) : null;
    const remark = typeof supplier === "object" ? (supplier?.remark || supplier?.remarks || null) : null;

    return tx.OPS_BID_Supplier.upsert({
        where: { bidId_vendorId: { bidId, vendorId } },
        update: {
            bidSupplierName,
            bidSupplierEmail,
            bidSupplierPhone,
            remark,
            statusId,
        },
        create: {
            bidId,
            vendorId,
            bidSupplierName,
            bidSupplierEmail,
            bidSupplierPhone,
            remark,
            interested: false,
            statusId,
        },
    });
}

function findHandlerHeader(tx, tripId) {
    return tx.OPS_PE_Trip_Handler_Header.findFirst({
        where: { tripId },
        select: { id: true, bidId: true },
    });
}

function updateHandlerHeader(tx, id, data) {
    return tx.OPS_PE_Trip_Handler_Header.update({
        where: { id },
        data,
    });
}

function createHandlerHeader(tx, data) {
    return tx.OPS_PE_Trip_Handler_Header.create({ data });
}

function findEquipmentHeader(tx, tripId) {
    return tx.OPS_PE_Trip_Equipment_Header.findFirst({
        where: { tripId },
        select: { id: true, bidId: true },
    });
}

function updateEquipmentHeader(tx, id, data) {
    return tx.OPS_PE_Trip_Equipment_Header.update({
        where: { id },
        data,
    });
}

function createEquipmentHeader(tx, data) {
    return tx.OPS_PE_Trip_Equipment_Header.create({ data });
}

function findTripForRelease(tx, tripId, scope = {}) {
    return tx.OPS_PE_TRIP_HEADER.findFirst({
        where: buildTripScopeWhere(tripId, scope),
        select: {
            id: true,
            statusId: true,
            isCancelled: true,
            ownershipType: true,
            routeKm: true,
            totalWeight: true,
            startDate: true,
            createdAt: true,
            vehicleId: true,
            vehicleTypeId: true,
            routeName: true,
            routeSegment: {
                select: {
                    sequence: true,
                    location: true,
                    branchId: true,
                },
                orderBy: { sequence: 'asc' },
            },
            tripSheetId: true,
            tripSheet: { select: { tripSheetNumber: true } },
            vendorId: true,
            selectedBidSupplierId: true,
            driverName: true,
            driverContact: true,
            vehicleNumber: true,
            tripNumber: true,
            source: true,
            destination: true,
            tripHandlers: {
                select: {
                    ownershipType: true,
                    details: {
                        select: {
                            id: true,
                            selectedBidSupplierId: true,
                            handlerInfo: {
                                select: {
                                    id: true,
                                    employeeName: true,
                                    employeeContact: true,
                                    bidSupplierId: true,
                                },
                            },
                        },
                    },
                },
            },
            tripEquipments: {
                select: {
                    ownershipType: true,
                    details: {
                        select: {
                            id: true,
                            selectedBidSupplierId: true,
                            equipmentInfo: {
                                select: {
                                    id: true,
                                    operatorName: true,
                                    operatorContact: true,
                                    equipmentSrNo: true,
                                    bidSupplierId: true,
                                },
                            },
                        },
                    },
                },
            },
        },
    });
}

async function createTripDocuments(docs = []) {
    if (!Array.isArray(docs) || docs.length === 0) return [];
    const created = [];
    for (const doc of docs) {
        const res = await prisma.$queryRawUnsafe(
            `INSERT INTO "MST_GBL_Document" (
                "id", "moduleName", "documentType", "documentNumber", "description",
                "attachmentUrl", "issueDate", "expiryDate", "clientId",
                "createdByRole", "createdById", "createdBy", "createdAt", "tripId"
            ) VALUES (
                gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), $12
            ) RETURNING *`,
            doc.moduleName || "Trip",
            doc.documentType || "Trip",
            doc.documentNumber || null,
            doc.description || null,
            doc.attachmentUrl,
            doc.issueDate || null,
            doc.expiryDate || null,
            doc.clientId,
            doc.createdByRole,
            doc.createdById,
            doc.createdBy,
            doc.tripId
        );
        if (res && res[0]) created.push(res[0]);
    }
    return created;
}

async function findTripDocuments(tripId) {
    if (!tripId) return [];
    return prisma.$queryRawUnsafe(
        `SELECT * FROM "MST_GBL_Document" WHERE "tripId" = $1 ORDER BY "createdAt" DESC`,
        tripId
    );
}

module.exports = {
    withTransaction,
    findTripSummary,
    findGeneralCode,
    findTripSheet,
    updateTrip,
    createBid,
    updateBid,
    cancelBid,
    upsertBidSupplier,
    findHandlerHeader,
    updateHandlerHeader,
    createHandlerHeader,
    findEquipmentHeader,
    updateEquipmentHeader,
    createEquipmentHeader,
    findTripForRelease,
    createTripDocuments,
    findTripDocuments,
};
