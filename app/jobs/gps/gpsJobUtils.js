const prisma = require('../../shared/prisma/prisma');

const BATCH_SIZE = 500;
const UPDATE_CONCURRENCY = 50;
const GPS_OFFLINE_THRESHOLD_MINUTES = 30;

const maskCredential = (value) => {
    if (!value) return 'missing';
    if (value.length <= 4) return '****';
    return `${value.slice(0, 2)}****${value.slice(-2)}`;
};

// GPS providers (APML, DGFC) send datetime strings in IST without a timezone indicator.
// Appending +05:30 ensures Node.js parses them as IST instead of UTC, preventing a
// ~5:30-hour forward shift that would flip the date to the next day.
const parseISTDate = (value) => {
    if (!value) return null;
    const str = String(value).trim();
    const hasTimezone = /[Zz]$|[+-]\d{2}:?\d{2}$/.test(str);
    const parsed = new Date(hasTimezone ? str : `${str}+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const buildErrorApiLog = (error) => ({
    statusCode: error?.response?.statusCode || null,
    responseBody: error?.response?.body || null,
    message: error?.message || 'Unknown error',
    loggedAt: new Date().toISOString(),
});

const createApiLog = async ({
    apiName,
    apiKey,
    contextType,
    requestBody,
    responseBody,
    status,
    errorMessage = null,
    clientId = null,
}) => prisma.SU_ApiLog.create({
    data: {
        clientId,
        apiName,
        apiKey,
        contextType,
        requestBody,
        responseBody,
        status,
        errorMessage,
    },
});

const insertGpsHistory = async (mappedData, { skipDuplicates = false } = {}) => {
    for (let i = 0; i < mappedData.length; i += BATCH_SIZE) {
        await prisma.GPSData.createMany({
            data: mappedData.slice(i, i + BATCH_SIZE),
            ...(skipDuplicates ? { skipDuplicates: true } : {}),
        });
    }
};

const getExistingVehicleStatusMap = async (vehicleNumbers, options = {}) => {
    const { clientId } = options;
    const existingRecords = await prisma.GPS_Vehicle_Current_Status.findMany({
        where: {
            vehicleNumber: { in: vehicleNumbers },
            ...(clientId ? { clientId: Number(clientId) } : {}),
        },
        select: {
            clientId: true,
            vehicleNumber: true,
            gpsProvider: true,
        },
    });

    return new Map(existingRecords.map((record) => [`${record.clientId}::${record.vehicleNumber}`, record]));
};

const getVehicleMasterMap = async (vehicleNumbers, options = {}) => {
    if (!vehicleNumbers.length) {
        return {};
    }

    const { clientId } = options;
    const vehicleMasterList = await prisma.MST_FLT_Vehicle.findMany({
        where: {
            vehicleNumber: { in: vehicleNumbers },
            ...(clientId ? { clientId: Number(clientId) } : {}),
        },
        select: {
            id: true,
            clientId: true,
            vehicleNumber: true,
            vehicleType: { select: { vehicleType: true } },
            segment: { select: { codeValue: true } },
            fleetTraffic: { select: { fleetTrafficName: true } },
            vehicleStatus: { select: { codeValue: true } },
            ownershipType: true,
            gpsDevices: { select: { vendor: { select: { name: true } } }, take: 1 },
            trip: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                    id: true,
                    tripNumber: true,
                    source: true,
                    destination: true,
                    driverName: true,
                    driverContact: true,
                    status: { select: { codeValue: true } },
                },
            },
        },
    });

    return Object.fromEntries(
        vehicleMasterList.map((vehicle) => [vehicle.vehicleNumber, vehicle])
    );
};

const isOfflineTracking = (trackingTime) => {
    if (!trackingTime) {
        return true;
    }

    return (Date.now() - new Date(trackingTime).getTime()) >= GPS_OFFLINE_THRESHOLD_MINUTES * 60 * 1000;
};

const deriveGpsStatus = ({ speed, trackingTime, hasGpsDevice }) => {
    if (!hasGpsDevice) {
        return 'No GPS';
    }

    if (isOfflineTracking(trackingTime)) {
        return 'Offline';
    }

    return Number(speed) > 0 ? 'Running' : 'Stopped';
};

const buildCurrentStatusPayload = (item, options = {}) => ({
    lat: item.latitude,
    lng: item.longitude,
    speed: item.speed,
    address: item.address,
    city: item.city,
    gpsStatus: deriveGpsStatus({
        speed: item.speed,
        trackingTime: item.trackingTime,
        hasGpsDevice: options.hasGpsDevice !== false,
    }),
    mainPower: item.mainPower,
    odometer: item.odometer,
    trackingTime: item.trackingTime,
});

const buildVehicleCurrentStatusChanges = (mappedData, existingStatusMap, vehicleMasterMap, options = {}) => {
    const resolveGpsProvider = options.resolveGpsProvider || (() => null);
    const toCreate = [];
    const toUpdate = [];

    for (const item of mappedData) {
        if (!item.vehicleNumber) continue;

        const clientId = Number(item.clientId || options.clientId || vehicleMasterMap[item.vehicleNumber]?.clientId);
        const existingStatus = existingStatusMap.get(`${clientId}::${item.vehicleNumber}`);
        const vehicleMaster = vehicleMasterMap[item.vehicleNumber];
        const hasExistingGpsDevice = Boolean(existingStatus?.gpsProvider);

        if (existingStatus) {
            const gpsPayload = buildCurrentStatusPayload(item, {
                hasGpsDevice: hasExistingGpsDevice,
            });
            const trip = vehicleMaster?.trip?.[0];
            toUpdate.push({
                clientId: Number(item.clientId || vehicleMaster?.clientId),
                vehicleNumber: item.vehicleNumber,
                ...(vehicleMaster ? {
                    vehicleId: vehicleMaster.id,
                    vehicleType: vehicleMaster.vehicleType?.vehicleType || '',
                    segment: vehicleMaster.segment?.codeValue || '',
                    fleetTraffic: vehicleMaster.fleetTraffic?.fleetTrafficName || null,
                    gpsProvider: resolveGpsProvider(item, vehicleMaster),
                    vehicleStatus: vehicleMaster.vehicleStatus?.codeValue,
                    ownershipType: vehicleMaster.ownershipType,
                    tripId: trip?.id || null,
                    tripNumber: trip?.tripNumber || null,
                    tripSource: trip?.source || null,
                    tripDest: trip?.destination || null,
                    tripStatus: trip?.status?.codeValue || null,
                    driverName: trip?.driverName || null,
                    driverContact: trip?.driverContact || null,
                } : {}),
                ...gpsPayload,
            });
            continue;
        }

        if (!vehicleMaster) continue;
        const hasMasterGpsDevice = Array.isArray(vehicleMaster.gpsDevices) && vehicleMaster.gpsDevices.length > 0;
        const gpsPayload = buildCurrentStatusPayload(item, {
            hasGpsDevice: hasMasterGpsDevice,
        });

        const trip = vehicleMaster.trip?.[0];
        toCreate.push({
            clientId: Number(item.clientId || vehicleMaster.clientId),
            vehicleId: vehicleMaster.id,
            vehicleNumber: item.vehicleNumber,
            vehicleCode: '',
            vehicleType: vehicleMaster.vehicleType?.vehicleType || '',
            segment: vehicleMaster.segment?.codeValue || '',
            fleetTraffic: vehicleMaster.fleetTraffic?.fleetTrafficName || null,
            gpsProvider: resolveGpsProvider(item, vehicleMaster),
            vehicleStatus: vehicleMaster.vehicleStatus?.codeValue || '',
            ownershipType: vehicleMaster.ownershipType,
            tripId: trip?.id || null,
            tripNumber: trip?.tripNumber || null,
            tripSource: trip?.source || null,
            tripDest: trip?.destination || null,
            tripStatus: trip?.status?.codeValue || null,
            driverName: trip?.driverName || null,
            driverContact: trip?.driverContact || null,
            ...gpsPayload,
        });
    }

    return { toCreate, toUpdate };
};

const applyVehicleCurrentStatusChanges = async ({ toCreate, toUpdate }) => {
    for (let i = 0; i < toCreate.length; i += BATCH_SIZE) {
        await prisma.GPS_Vehicle_Current_Status.createMany({
            data: toCreate.slice(i, i + BATCH_SIZE),
            skipDuplicates: true,
        });
    }

    for (let i = 0; i < toUpdate.length; i += UPDATE_CONCURRENCY) {
        await Promise.all(
            toUpdate.slice(i, i + UPDATE_CONCURRENCY).map((item) =>
                prisma.GPS_Vehicle_Current_Status.update({
                    where: { clientId_vehicleNumber: { clientId: item.clientId, vehicleNumber: item.vehicleNumber } },
                    data: {
                        clientId: item.clientId,
                        ...(item.vehicleId ? { vehicleId: item.vehicleId } : {}),
                        ...(item.vehicleCode ? { vehicleCode: item.vehicleCode } : {}),
                        ...(item.vehicleType ? { vehicleType: item.vehicleType } : {}),
                        ...(item.segment !== undefined ? { segment: item.segment } : {}),
                        ...(item.fleetTraffic !== undefined ? { fleetTraffic: item.fleetTraffic } : {}),
                        ...(item.gpsProvider !== undefined ? { gpsProvider: item.gpsProvider } : {}),
                        ...(item.vehicleStatus ? { vehicleStatus: item.vehicleStatus } : {}),
                        ...(item.ownershipType !== undefined ? { ownershipType: item.ownershipType } : {}),
                        tripId: item.tripId,
                        tripNumber: item.tripNumber,
                        tripSource: item.tripSource,
                        tripDest: item.tripDest,
                        tripStatus: item.tripStatus,
                        driverName: item.driverName,
                        driverContact: item.driverContact,
                        lat: item.lat,
                        lng: item.lng,
                        speed: item.speed,
                        address: item.address,
                        city: item.city,
                        gpsStatus: item.gpsStatus,
                        mainPower: item.mainPower,
                        odometer: item.odometer,
                        trackingTime: item.trackingTime,
                    },
                })
            )
        );
    }
};

const applyVehicleGpsLastLocationChanges = async (mappedData, options = {}) => {
    const actor = options.actor || 'GPSFetchCron';
    if (!Array.isArray(mappedData) || !mappedData.length) return 0;

    const latestByVehicleClient = new Map();

    for (const item of mappedData) {
        const vehicleNumber = String(item.vehicleNumber || '').trim().toUpperCase();
        const clientId = Number(item.clientId || options.clientId);
        const trackingTime = item.trackingTime ? new Date(item.trackingTime) : null;

        if (!vehicleNumber || !clientId || !trackingTime || Number.isNaN(trackingTime.getTime())) {
            continue;
        }

        const mapKey = `${clientId}::${vehicleNumber}`;
        const current = latestByVehicleClient.get(mapKey);
        if (!current || trackingTime > current.trackingTime) {
            latestByVehicleClient.set(mapKey, {
                clientId,
                vehicleNumber,
                normalizedVehicleNumber: vehicleNumber.replace(/[^A-Z0-9]/g, ''),
                address: item.address || null,
                trackingTime,
            });
        }
    }

    const latestRecords = Array.from(latestByVehicleClient.values());
    if (!latestRecords.length) return 0;

    let updated = 0;
    for (let i = 0; i < latestRecords.length; i += UPDATE_CONCURRENCY) {
        const batch = latestRecords.slice(i, i + UPDATE_CONCURRENCY);
        const results = await Promise.all(batch.map(async (row) => {
            // Try exact match first, then fallback to normalized vehicle-number matching
            const exactResult = await prisma.MST_FLT_Vehicle.updateMany({
                where: {
                    clientId: row.clientId,
                    vehicleNumber: { equals: row.vehicleNumber, mode: 'insensitive' }
                },
                data: {
                    gpsLastLocation: row.address,
                    gpsLastLocationTime: row.trackingTime,
                    updateBy: actor,
                    updateAt: new Date(),
                },
            });
            if (exactResult.count > 0) return exactResult;

            if (!row.normalizedVehicleNumber) return { count: 0 };

            // Fallback: match vehicle number ignoring formatting (e.g. "DL01AB1234" vs "DL 01 AB 1234")
            const normalizedMatches = await prisma.$queryRaw`
                SELECT "id"
                FROM "public"."MST_FLT_Vehicle"
                WHERE "clientId" = ${row.clientId}
                  AND regexp_replace(upper("vehicleNumber"), '[^A-Z0-9]', '', 'g') = ${row.normalizedVehicleNumber}
            `;
            const vehicleIds = normalizedMatches.map((vehicle) => vehicle.id).filter(Boolean);

            if (!vehicleIds.length) return { count: 0 };

            return prisma.MST_FLT_Vehicle.updateMany({
                where: {
                    id: { in: vehicleIds },
                },
                data: {
                    gpsLastLocation: row.address,
                    gpsLastLocationTime: row.trackingTime,
                    updateBy: actor,
                    updateAt: new Date(),
                },
            });
        }));

        updated += results.reduce((sum, result) => sum + Number(result?.count || 0), 0);
    }

    return updated;
};

module.exports = {
    applyVehicleGpsLastLocationChanges,
    applyVehicleCurrentStatusChanges,
    buildCurrentStatusPayload,
    buildErrorApiLog,
    buildVehicleCurrentStatusChanges,
    createApiLog,
    deriveGpsStatus,
    getExistingVehicleStatusMap,
    getVehicleMasterMap,
    isOfflineTracking,
    insertGpsHistory,
    maskCredential,
    parseISTDate,
};
