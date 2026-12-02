const AppError = require("../../../../shared/errors/AppError");

const normalizeText = (value) => String(value || "").trim();

const toNumber = (value, defaultValue = 0) => {
    if (value === undefined || value === null || value === "") return defaultValue;
    const parsed = Number(value);
    return Number.isNaN(parsed) ? defaultValue : parseFloat(parsed.toFixed(2));
};

// Fields needed off a trip for expense context (driver fallback + display)
const tripSelect = {
    id: true,
    tripNumber: true,
    status: { select: { id: true, codeValue: true } },
    statusId: true,
    driverId: true,
    driverName: true,
    driver: {
        select: {
            id: true,
            name: true,
            code: true,
            nameCode: true,
            mobile: true,
        },
    },
    vehicleId: true,
};

async function findVehicle(tx, { vehicleNumber, clientId, companyId }) {
    const vehicle = await tx.MST_FLT_Vehicle.findFirst({
        where: {
            vehicleNumber,
            clientId,
            companyId,
        },
        include: {
            segment: true,
            fleetTraffic: { select: { id: true, fleetTrafficName: true } },
            drivers: {
                select: {
                    id: true,
                    name: true,
                    code: true,
                    nameCode: true,
                    mobile: true,
                },
                take: 1,
            },
            currentGPSStatus: {
                select: {
                    lat: true,
                    lng: true,
                    address: true,
                    city: true,
                    trackingTime: true,
                    tripId: true,
                    tripNumber: true,
                    tripStatus: true,
                    driverName: true,
                    driverContact: true,
                    fleetTraffic: true,
                },
                orderBy: { updatedAt: "desc" },
                take: 1,
            },
        },
    });

    if (!vehicle) throw AppError.notFound("Vehicle not found");
    return vehicle;
}

async function resolveTrip(tx, { vehicle, clientId, companyId }) {
    // 1. Current active trip (no endDate = still running)
    const currentTrip = await tx.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            vehicleId: vehicle.id,
            clientId,
            companyId,
            isCancelled: false,
            endDate: null,
        },
        select: tripSelect,
        orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    });

    if (currentTrip) return currentTrip;

    // 2. Last trip with same assigned driver
    const assignedDriverId = vehicle.drivers?.[0]?.id || null;
    const lastTrip = await tx.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            vehicleId: vehicle.id,
            clientId,
            companyId,
            isCancelled: false,
            ...(assignedDriverId
                ? { driverId: assignedDriverId }
                : { driverId: { not: null } }),
        },
        select: tripSelect,
        orderBy: [{ endDate: "desc" }, { startDate: "desc" }, { createdAt: "desc" }],
    });

    if (!lastTrip) {
        throw AppError.unprocessable(
            "Trip does not exist and advance can't be given"
        );
    }

    return lastTrip;
}

async function resolveExpenseType(tx, { expenseTypeId }) {
    const record = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            id: expenseTypeId,
            codeType: "ExpenseType",
        },
    });

    if (!record) throw AppError.notFound("Selected Expense Type category does not exist");
    return record;
}

async function resolveExpenseDocumentPrefixType(tx) {
    const record = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DocumentType",
            codeValue: "Trip Expense Request",
        },
    });

    if (!record) throw AppError.notFound("Prefix sequence configuration for Trip Expense Request not found");
    return record;
}

function buildVehicleContext({ vehicle, trip }) {
    const gps = vehicle.currentGPSStatus?.[0] || null;
    const tripDriver = trip?.driver || null;

    return {
        tripId: trip?.id || null,
        tripNumber: trip?.tripNumber || null,
        tripStatus: trip?.status?.codeValue || null,
        segment: vehicle.segment?.codeValue ?? null,
        fleetTrafficId: vehicle.fleetTrafficId || null,
        fleetTrafficName: vehicle.fleetTraffic?.fleetTrafficName || gps?.fleetTraffic || null,
        driverId: trip?.driverId || tripDriver?.id || vehicle.drivers?.[0]?.id || null,
        driverCode: tripDriver?.code || vehicle.drivers?.[0]?.code || null,
        driverName: tripDriver?.name || trip?.driverName || gps?.driverName || vehicle.drivers?.[0]?.name || null,
    };
}

module.exports = {
    findVehicle,
    normalizeText,
    resolveTrip,
    toNumber,
    resolveExpenseType,
    resolveExpenseDocumentPrefixType,
    buildVehicleContext,
};