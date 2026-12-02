const prisma = require("../../../../shared/prisma/prisma");

function findOverlap(where) {
    return prisma.FLT_TripSheet_Header.findFirst({ where });
}

function findPrefixType(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "TripSheet" },
    });
}

function findCreatedStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "TripSheetStatus", codeValue: "Created" },
    });
}

function createTripSheet(tx, data) {
    return tx.FLT_TripSheet_Header.create({ data });
}

function updateTripLinks(tx, tripIds, tripSheetId) {
    return tx.OPS_PE_TRIP_HEADER.updateMany({
        where: { id: { in: tripIds } },
        data: { tripSheetId },
    });
}

function updateTripSheet(tx, id, data) {
    return tx.FLT_TripSheet_Header.update({ where: { id }, data });
}

function findScheduledDriverStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DriverStatus", codeValue: "Scheduled" },
    });
}

function findScheduledVehicleStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "VehicleStatus", codeValue: "Scheduled" },
    });
}

function findAvailableDriverStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DriverStatus", codeValue: "Available" },
    });
}

function findAvailableVehicleStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "VehicleStatus", codeValue: "Available" },
    });
}

function findTripSheetById(tx, id) {
    return tx.FLT_TripSheet_Header.findUnique({
        where: { id },
        select: { vehicleId: true, driverId: true },
    });
}

function findAlreadyLinkedTrips(tx, tripIds, excludeTripSheetId) {
    const where = {
        id: { in: tripIds },
        tripSheetId: { not: null },
    };
    if (excludeTripSheetId) {
        where.tripSheetId = { not: excludeTripSheetId };
    }
    return tx.OPS_PE_TRIP_HEADER.findFirst({ where, select: { id: true, tripNumber: true } });
}

function findLinkedTripsForTripSheet(tx, tripSheetId) {
    return tx.OPS_PE_TRIP_HEADER.findFirst({
        where: { tripSheetId },
        select: { id: true, tripNumber: true },
    });
}

function findInProgressTripSheetStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "TripSheetStatus", codeValue: "InProgress" },
    });
}

function countLinkedTrips(tx, tripSheetId) {
    return tx.OPS_PE_TRIP_HEADER.count({ where: { tripSheetId } });
}

function findDNAVehicleStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "VehicleStatus", codeValue: "DNA" },
    });
}

function findInTripVehicleStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "VehicleStatus", codeValue: "In Trip" },
    });
}

function findOperationalClosedStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TripSheetStatus",
            OR: [
                { codeValue: { equals: "Operational Closed", mode: "insensitive" } },
                { codeValue: { equals: "OperationalClose", mode: "insensitive" } },
                { codeValue: { equals: "Operational Close", mode: "insensitive" } },
            ],
            deleted: false,
        },
    });
}

function findFinancialClosedStatus(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TripSheetStatus",
            OR: [
                { codeValue: { equals: "Financial Closed", mode: "insensitive" } },
                { codeValue: { equals: "FinancialClose", mode: "insensitive" } },
                { codeValue: { equals: "Financial Close", mode: "insensitive" } },
            ],
            deleted: false,
        },
    });
}

// Count trip sheets for this vehicle that are operationally open (no operational close)
function countOpenOperationalTripSheets(tx, { vehicleId, clientId, companyId, excludeId }) {
    const where = {
        vehicleId,
        clientId,
        companyId,
        operationalClosedAt: null,
    };
    if (excludeId) where.id = { not: excludeId };
    return tx.FLT_TripSheet_Header.count({ where });
}

function fetchTripSheetWithRelations(txOrPrisma, id) {
    return txOrPrisma.FLT_TripSheet_Header.findUnique({
        where: { id },
        include: {
            vehicle: {
                select: {
                    id: true,
                    vehicleNumber: true,
                    vehicleType: { select: { id: true, vehicleType: true } },
                },
            },
            driver: {
                select: {
                    id: true,
                    name: true,
                    code: true,
                    mobile: true,
                    licenseNumber: true,
                },
            },
            status: {
                select: { id: true, codeValue: true, description: true },
            },
            branch: {
                select: { id: true, branchName: true, branchCode: true },
            },
            company: {
                select: { id: true, name: true },
            },
        },
    });
}

function fetchTripsForTripSheet(txOrPrisma, tripSheetId) {
    return txOrPrisma.OPS_PE_TRIP_HEADER.findMany({
        where: {
            tripSheetId,
            isCancelled: false,
        },
        select: {
            id: true,
            tripNumber: true,
            source: true,
            destination: true,
            routeName: true,
            routeKm: true,
            loadStatus: true,
            startDate: true,
            endDate: true,
            status: { select: { id: true, codeValue: true, description: true } },
            budgetAssignments: {
                select: {
                    id: true,
                    budgetedAdvCash: true,
                    budgetedHSD: true,
                    budgetAmount: true,
                    routeKm: true,
                    advReqHSD: true,
                    advHSDDisbursed: true,
                    advHSDDisbursedAmount: true,
                    advReqAmount: true,
                    advDisbursedAmount: true,
                },
            },
        },
        orderBy: { createdAt: "asc" },
    });
}

function fetchAdvancesForTrips(txOrPrisma, tripIds) {
    if (!tripIds || !tripIds.length) return Promise.resolve([]);
    return txOrPrisma.FLT_Trip_Advance_Request.findMany({
        where: {
            tripId: { in: tripIds },
        },
        select: {
            id: true,
            advanceRequestNo: true,
            requestDate: true,
            tripId: true,
            advanceAmount: true,
            approvedAmount: true,
            disburseAmount: true,
            balanceAmount: true,
            budgetedCash: true,
            budgetedDiesel: true,
            advanceGivenCash: true,
            hsdLtr: true,
            hsdRatePerLitre: true,
            advanceTypeId: true,
            advanceType: {
                select: {
                    advanceType: { select: { codeValue: true } },
                },
            },
            advancePurpose: {
                select: { subAdvType: true },
            },
            status: { select: { codeValue: true } },
            remarks: true,
        },
    });
}

function fetchExpensesForTrips(txOrPrisma, tripIds) {
    if (!tripIds || !tripIds.length) return Promise.resolve([]);
    return txOrPrisma.FLT_Trip_Expense_Request.findMany({
        where: {
            tripId: { in: tripIds },
        },
        select: {
            id: true,
            expenseRequestNo: true,
            expenseDate: true,
            tripId: true,
            expenseTypeId: true,
            expenseType: { select: { codeValue: true } },
            expenseAmount: true,
            approvedAmount: true,
            approvalStatus: true,
            expenseStatus: true,
            remarks: true,
            attachments: {
                select: {
                    id: true,
                    attachmentUrl: true,
                    documentType: true,
                    description: true,
                },
            },
        },
    });
}

function fetchOrmForTripSheet(txOrPrisma, { tripSheetId, tripIds = [] }) {
    const whereConditions = [{ tripSheetId }];
    if (tripIds && tripIds.length) {
        whereConditions.push({ tripId: { in: tripIds } });
    }

    return txOrPrisma.FLT_ORM_Header.findMany({
        where: {
            OR: whereConditions,
        },
        select: {
            id: true,
            ormNumber: true,
            ormDate: true,
            tripId: true,
            tripSheetId: true,
            ormPlace: true,
            approxAmount: true,
            approvedAmount: true,
            paidAmount: true,
            paidByDriver: true,
            registeredVendor: true,
            vendorName: true,
            ormType: { select: { codeValue: true } },
            ormNature: { select: { codeValue: true } },
            status: { select: { codeValue: true } },
            attachments: {
                select: {
                    id: true,
                    attachmentUrl: true,
                    documentType: true,
                    description: true,
                },
            },
        },
    });
}

function settleTripExpenses(tx, tripIds, updateBy) {
    if (!tripIds || !tripIds.length) return Promise.resolve({ count: 0 });
    return tx.FLT_Trip_Expense_Request.updateMany({
        where: {
            tripId: { in: tripIds },
            expenseStatus: { not: "Settled" },
        },
        data: {
            expenseStatus: "Settled",
            updateBy: updateBy || "System",
            updateAt: new Date(),
        },
    });
}

module.exports = {
    findOverlap,
    findPrefixType,
    findCreatedStatus,
    createTripSheet,
    updateTripLinks,
    updateTripSheet,
    findScheduledDriverStatus,
    findScheduledVehicleStatus,
    findAvailableDriverStatus,
    findAvailableVehicleStatus,
    findDNAVehicleStatus,
    findInTripVehicleStatus,
    findTripSheetById,
    findAlreadyLinkedTrips,
    findLinkedTripsForTripSheet,
    findInProgressTripSheetStatus,
    countLinkedTrips,
    findOperationalClosedStatus,
    findFinancialClosedStatus,
    countOpenOperationalTripSheets,
    fetchTripSheetWithRelations,
    fetchTripsForTripSheet,
    fetchAdvancesForTrips,
    fetchExpensesForTrips,
    fetchOrmForTripSheet,
    settleTripExpenses,
};
