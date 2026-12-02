const prisma = require("../../../shared/prisma/prisma");

function findLiveVehicles(clientId, filters = {}) {
    const { vehicleNumber, segment, fleetTraffic, gpsStatus, vehicleStatus } = filters;

    return prisma.GPS_Vehicle_Current_Status.findMany({
        where: {
            clientId,
            ...(vehicleNumber && { vehicleNumber: { contains: vehicleNumber, mode: "insensitive" } }),
            ...(segment && { segment }),
            ...(fleetTraffic && { fleetTraffic }),
            ...(gpsStatus && { gpsStatus }),
            ...(vehicleStatus && { vehicleStatus }),
        },
    });
}

function findVehicleCurrentStatus(clientId, vehicleNumber) {
    return prisma.GPS_Vehicle_Current_Status.findUnique({
        where: { clientId_vehicleNumber: { clientId, vehicleNumber } },
    });
}

function findHistory(clientId, vehicleNumber, startDate, endDate) {
    return prisma.GPSData.findMany({
        where: {
            clientId,
            vehicleNumber,
            trackingTime: { gte: new Date(startDate), lte: new Date(endDate) },
            latitude: { not: null },
            longitude: { not: null },
        },
        orderBy: { trackingTime: "asc" },
        select: {
            latitude: true,
            longitude: true,
            speed: true,
            address: true,
            vehicleStatus: true,
            trackingTime: true,
            odometer: true,
        },
    });
}

function findTripById(tripId) {
    return prisma.OPS_PE_TRIP_HEADER.findUnique({
        where: { id: tripId },
        select: {
            id: true,
            tripNumber: true,
            source: true,
            destination: true,
            startDate: true,
            endDate: true,
            vehicleNumber: true,
            driverName: true,
            driverContact: true,
            driverCode: true,
            status: { select: { codeValue: true } },
            vehicle: { select: { vehicleNumber: true } },
        },
    });
}

function findPlaybackGpsData(clientId, vehicleNumber, fromDate, toDate) {
    return prisma.GPSData.findMany({
        where: {
            clientId,
            vehicleNumber: { equals: vehicleNumber, mode: "insensitive" },
            trackingTime: { gte: new Date(fromDate), lte: new Date(toDate) },
            latitude: { not: null },
            longitude: { not: null },
        },
        orderBy: { trackingTime: "asc" },
        select: {
            latitude: true,
            longitude: true,
            speed: true,
            address: true,
            vehicleStatus: true,
            trackingTime: true,
            odometer: true,
        },
    });
}

async function findVehicle(clientId, { vehicleId, vehicleNo }) {
    if (vehicleNo) {
        const trimmedNumber = String(vehicleNo).trim();
        const currentStatus = await prisma.GPS_Vehicle_Current_Status.findFirst({
            where: {
                clientId,
                vehicleNumber: { equals: trimmedNumber, mode: "insensitive" },
            },
            select: { vehicleId: true, vehicleNumber: true },
        });
        if (currentStatus) {
            return currentStatus;
        }

        const vehicleMaster = await prisma.MST_FLT_Vehicle.findFirst({
            where: {
                clientId,
                vehicleNumber: { equals: trimmedNumber, mode: "insensitive" },
            },
            select: { id: true, vehicleNumber: true },
        });
        if (vehicleMaster) {
            return { vehicleId: vehicleMaster.id, vehicleNumber: vehicleMaster.vehicleNumber };
        }
    }

    if (vehicleId) {
        const targetId = String(vehicleId).trim();
        const currentStatus = await prisma.GPS_Vehicle_Current_Status.findFirst({
            where: {
                clientId,
                OR: [
                    { vehicleId: targetId },
                    { id: targetId },
                ],
            },
            select: { vehicleId: true, vehicleNumber: true },
        });
        if (currentStatus) {
            return currentStatus;
        }

        const vehicleMaster = await prisma.MST_FLT_Vehicle.findFirst({
            where: {
                clientId,
                id: targetId,
            },
            select: { id: true, vehicleNumber: true },
        });
        if (vehicleMaster) {
            return { vehicleId: vehicleMaster.id, vehicleNumber: vehicleMaster.vehicleNumber };
        }
    }

    return null;
}

module.exports = {
    findLiveVehicles,
    findVehicleCurrentStatus,
    findHistory,
    findTripById,
    findPlaybackGpsData,
    findVehicle,
};

