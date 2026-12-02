const got = require('got');
const logger = require('../../shared/logging/winstonLogger')('[FetchGPSData]');
const prisma = require('../../shared/prisma/prisma');
const {
    applyVehicleGpsLastLocationChanges,
    applyVehicleCurrentStatusChanges,
    buildErrorApiLog,
    buildVehicleCurrentStatusChanges,
    createApiLog,
    getExistingVehicleStatusMap,
    getVehicleMasterMap,
    insertGpsHistory,
    maskCredential,
    parseISTDate,
} = require('./gpsJobUtils');

const buildApiLogKey = (username) => `gps:${maskCredential(username)}`;
const MIRROR_CLIENT_ID = 1005;

const syncVehicleCurrentStatusForClient = async (mappedData, targetClientId) => {
    const vehicleNumbers = mappedData.map((item) => item.vehicleNumber).filter(Boolean);

    if (!vehicleNumbers.length) {
        return { toCreate: [], toUpdate: [] };
    }

    const existingStatusMap = await getExistingVehicleStatusMap(vehicleNumbers, { clientId: targetClientId });
    const vehicleMasterMap = await getVehicleMasterMap(vehicleNumbers, { clientId: targetClientId });
    const { toCreate, toUpdate } = buildVehicleCurrentStatusChanges(mappedData, existingStatusMap, vehicleMasterMap, {
        clientId: targetClientId,
        resolveGpsProvider: (_, vehicleMaster) => vehicleMaster?.gpsDevices?.[0]?.vendor?.name || null,
    });

    await applyVehicleCurrentStatusChanges({ toCreate, toUpdate });

    return { toCreate, toUpdate };
};

module.exports = class FetchApmlGpsDataJob {
    static async exec(runtimeContext = {}) {
        const clientId = runtimeContext.assignment?.clientId || 'unknown-client';
        const triggerType = runtimeContext.triggerType || (runtimeContext.schedule ? 'SCHEDULED' : 'MANUAL');
        logger.info(`APML GPS sync started for client ${clientId} via ${triggerType} at ${new Date().toISOString()}`);
        await this.fetchAndStoreGPSData(runtimeContext);
    }

    static async fetchAndStoreGPSData(runtimeContext = {}) {
        const activeConfig = runtimeContext.activeConfig || null;
        const clientId = runtimeContext.assignment?.clientId || 'unknown-client';
        const apiUrl = activeConfig?.baseUrlOverride || activeConfig?.secretConfig?.url;
        const username = activeConfig?.secretConfig?.username;
        const password = activeConfig?.secretConfig?.password;
        logger.info(`APML GPS config check for client ${clientId}: configId=${activeConfig?.id || 'missing'}, baseUrl=${apiUrl ? 'present' : 'missing'}, username=${username ? 'present' : 'missing'}, password=${password ? 'present' : 'missing'}`);

        const requestBody = { VehicleNo: 'ALL' };

        if (!apiUrl || !username || !password) {
            logger.error(`APML GPS configuration is incomplete for client ${clientId}. Provide url, username, and password in active assignment config`);
            return;
        }

        try {
            const response = await got.post(apiUrl, {
                username,
                password,
                json: requestBody,
                responseType: 'json',
                timeout: { request: 30000 },
                retry: { limit: 2, methods: ['POST'] },
            });

            const apiResponse = response.body;

            if (!apiResponse.Data?.length) {
                logger.warn(`No APML GPS data received for client ${clientId}`);
                return;
            }

            const mappedData = apiResponse.Data.map((gpsItem) => ({
                externalId: gpsItem.ID,
                city: gpsItem.City || null,
                speed: gpsItem.Speed ? parseFloat(gpsItem.Speed) : null,
                tripId: gpsItem.TripID || null,
                address: gpsItem.Address || null,
                battery: gpsItem.Battery ? parseInt(gpsItem.Battery, 10) : null,
                pincode: gpsItem.Pincode || null,
                latitude: gpsItem.Latitude ? parseFloat(gpsItem.Latitude) : null,
                longitude: gpsItem.Longitude ? parseFloat(gpsItem.Longitude) : null,
                odometer: gpsItem.Odometer ? parseInt(gpsItem.Odometer, 10) : null,
                mainPower: gpsItem.MainPower ? parseInt(gpsItem.MainPower, 10) === 1 : null,
                satellite: gpsItem.Satellite ? parseInt(gpsItem.Satellite, 10) : null,
                documentNo: gpsItem.DocumentNo || null,
                createdDate: gpsItem.CreatedDate ? parseISTDate(gpsItem.CreatedDate) : null,
                yesterdayKm: gpsItem.yesterdayKm ? parseInt(gpsItem.yesterdayKm, 10) : null,
                trackingTime: gpsItem.Trackingtime ? parseISTDate(gpsItem.Trackingtime) : null,
                vehicleNumber: gpsItem.VehicleNumber || null,
                vehicleStatus: gpsItem.VehicleStatus || null,
                signalStrength: gpsItem.SignalStrength ? parseInt(gpsItem.SignalStrength, 10) : null,
                statusProvider: gpsItem.StatusProvider || null,
                distanceCovered: gpsItem.DistanceCovered || null,
                distanceRemaining: gpsItem.DistanceRemaining || null,
                clientId,
            }));

            await insertGpsHistory(mappedData, { skipDuplicates: true });

            let hasMirrorClient = false;
            if (Number(clientId) !== MIRROR_CLIENT_ID) {
                const mirrorClient = await prisma.MST_GBL_Client.findUnique({
                    where: { clientId: MIRROR_CLIENT_ID },
                    select: { clientId: true },
                });
                hasMirrorClient = Boolean(mirrorClient);

                if (hasMirrorClient) {
                    const mirroredMappedData = mappedData.map((item) => ({
                        ...item,
                        clientId: MIRROR_CLIENT_ID,
                    }));

                    await insertGpsHistory(mirroredMappedData, { skipDuplicates: true });
                    logger.info(`APML GPS history mirrored from client ${clientId} to client ${MIRROR_CLIENT_ID} for ${mirroredMappedData.length} vehicles`);
                } else {
                    logger.warn(`APML GPS mirror skipped because client ${MIRROR_CLIENT_ID} was not found`);
                }
            }

            const { toCreate, toUpdate } = await syncVehicleCurrentStatusForClient(mappedData, clientId);

            let mirrorToCreate = [];
            let mirrorToUpdate = [];
            if (Number(clientId) !== MIRROR_CLIENT_ID && hasMirrorClient) {
                const mirroredMappedData = mappedData.map((item) => ({
                    ...item,
                    clientId: MIRROR_CLIENT_ID,
                }));

                const mirrorSyncResult = await syncVehicleCurrentStatusForClient(mirroredMappedData, MIRROR_CLIENT_ID);
                mirrorToCreate = mirrorSyncResult.toCreate;
                mirrorToUpdate = mirrorSyncResult.toUpdate;
            }

            const gpsLocationUpdatedVehicles = await applyVehicleGpsLastLocationChanges(mappedData, {
                actor: 'FetchApmlGpsDataJob',
            });

            let mirrorGpsLocationUpdatedVehicles = 0;
            if (Number(clientId) !== MIRROR_CLIENT_ID && hasMirrorClient) {
                const mirroredMappedData = mappedData.map((item) => ({
                    ...item,
                    clientId: MIRROR_CLIENT_ID,
                }));

                mirrorGpsLocationUpdatedVehicles = await applyVehicleGpsLastLocationChanges(mirroredMappedData, {
                    actor: 'FetchApmlGpsDataJob',
                });
            }

            logger.info(`APML GPS sync done for client ${clientId} - ${mappedData.length} vehicles, ${toCreate.length} new, ${toUpdate.length} updated, ${gpsLocationUpdatedVehicles} vehicle gps fields updated`);
            if (mirrorToCreate.length || mirrorToUpdate.length) {
                logger.info(`APML GPS current status mirrored to client ${MIRROR_CLIENT_ID} - ${mirrorToCreate.length} new, ${mirrorToUpdate.length} updated, ${mirrorGpsLocationUpdatedVehicles} vehicle gps fields updated`);
            }

            await createApiLog({
                apiName: 'GetVehicleGPSStatus',
                apiKey: buildApiLogKey(username),
                contextType: 'GPS_FETCH',
                requestBody,
                responseBody: {
                    fetchedAt: new Date().toISOString(),
                    vehicleCount: mappedData.length,
                    newStatusCount: toCreate.length,
                    updatedStatusCount: toUpdate.length,
                    gpsLocationUpdated: gpsLocationUpdatedVehicles,
                    data: apiResponse.Data || null,
                },
                status: 'SUCCESS',
                clientId: Number(clientId),
            });

            if (Number(clientId) !== MIRROR_CLIENT_ID && hasMirrorClient) {
                await createApiLog({
                    apiName: 'GetVehicleGPSStatus',
                    apiKey: buildApiLogKey(username),
                    contextType: 'GPS_FETCH',
                    requestBody,
                    responseBody: {
                        fetchedAt: new Date().toISOString(),
                        vehicleCount: mappedData.length,
                        newStatusCount: mirrorToCreate.length,
                        updatedStatusCount: mirrorToUpdate.length,
                        gpsLocationUpdated: mirrorGpsLocationUpdatedVehicles,
                        data: apiResponse.Data || null,
                    },
                    status: 'SUCCESS',
                    clientId: MIRROR_CLIENT_ID,
                });
            }
        } catch (error) {
            const statusCode = error?.response?.statusCode;
            if (statusCode === 401) {
                logger.error(`APML GPS sync error for client ${clientId}: APML returned 401 Unauthorized. Verify username and password in active assignment config`);
            } else {
                logger.error(`APML GPS sync error for client ${clientId}: ${error.message}`);
            }

            try {
                await createApiLog({
                    apiName: 'GetVehicleGPSStatus',
                    apiKey: buildApiLogKey(username),
                    contextType: 'GPS_FETCH',
                    requestBody,
                    responseBody: buildErrorApiLog(error),
                    status: 'ERROR',
                    errorMessage: error.message || 'Unknown error',
                    clientId: Number(clientId),
                });
            } catch (logError) {
                logger.error(`Error logging APML GPS failure for client ${clientId}: ${logError.message}`);
            }
        }
    }
};
