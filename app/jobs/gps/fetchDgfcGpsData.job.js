const got = require('got');
const logger = require('../../shared/logging/winstonLogger')('[FetchDgfcGPSData]');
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

const toFloat = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const toInt = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
};

const toDate = (value) => parseISTDate(value);

const buildApiLogKey = (clientId, vendorKey) => `gps-dgfc:${clientId}:${maskCredential(vendorKey)}`;

const extractRecords = (apiResponse) => {
    if (Array.isArray(apiResponse)) return apiResponse;
    if (Array.isArray(apiResponse?.Data)) return apiResponse.Data;
    if (Array.isArray(apiResponse?.data)) return apiResponse.data;
    if (Array.isArray(apiResponse?.Result)) return apiResponse.Result;
    if (Array.isArray(apiResponse?.result)) return apiResponse.result;
    if (Array.isArray(apiResponse?.responseData)) return apiResponse.responseData;
    if (Array.isArray(apiResponse?.ResponseData)) return apiResponse.ResponseData;
    return [];
};

const mapGpsItem = (gpsItem, clientId) => ({
    externalId: null,
    city: null,
    speed: toFloat(gpsItem.VehicleSpeed),
    tripId: null,
    address: gpsItem.LocationAddress || null,
    battery: null,
    pincode: gpsItem.AddressPostalCode || null,
    latitude: toFloat(gpsItem.Latitude),
    longitude: toFloat(gpsItem.Longitude),
    odometer: toInt(gpsItem.VehicleOdometerReading),
    mainPower: null,
    satellite: null,
    documentNo: null,
    createdDate: toDate(gpsItem.CreationDateTime),
    yesterdayKm: null,
    trackingTime: toDate(gpsItem.LocationDateTime),
    vehicleNumber: gpsItem.VehicleNo ? String(gpsItem.VehicleNo).trim().toUpperCase() : null,
    vehicleStatus: null,
    signalStrength: null,
    statusProvider: gpsItem.GPS_OBD_SP || null,
    distanceCovered: null,
    distanceRemaining: null,
    clientId,
});

module.exports = class FetchDgfcGpsDataJob {
    static async exec(runtimeContext = {}) {
        await this.fetchAndStoreGPSData(runtimeContext);
    }

    static async fetchAndStoreGPSData(runtimeContext = {}) {
        const activeConfig = runtimeContext.activeConfig || null;
        const url = activeConfig?.baseUrlOverride || activeConfig?.secretConfig?.url;
        const vendorKey = activeConfig?.secretConfig?.vendorKey;
        const clientId = runtimeContext.assignment?.clientId;
        const triggerType = runtimeContext.triggerType || (runtimeContext.schedule ? 'SCHEDULED' : 'MANUAL');
        logger.info(`DGFC GPS config check for client ${clientId || 'unknown-client'}: configId=${activeConfig?.id || 'missing'}, url=${url ? 'present' : 'missing'}, vendorKey=${vendorKey ? 'present' : 'missing'}`);

        if (!url || !vendorKey || !clientId) {
            logger.warn('DGFC GPS configuration is incomplete. Provide url, vendorKey, and clientId in active assignment config');
            return;
        }

        logger.info(`DGFC GPS sync started for client ${clientId} via ${triggerType} at ${new Date().toISOString()}`);

        const requestBody = {
            clientId,
            url,
            vendorKey: maskCredential(vendorKey),
        };

        try {
            const response = await got.get(url, {
                searchParams: { vendorKey },
                responseType: 'json',
                timeout: { request: 30000 },
                retry: { limit: 2, methods: ['GET'] },
                headers: { accept: '*/*' },
            });

            const apiResponse = response.body;
            const records = extractRecords(apiResponse);

            if (!records.length) {
                logger.warn(`No DGFC GPS data received for client ${clientId}`);
                return;
            }

            const mappedData = records
                .map((gpsItem) => mapGpsItem(gpsItem, clientId))
                .filter((item) => item.vehicleNumber);

            if (!mappedData.length) {
                logger.warn(`DGFC GPS response did not contain usable vehicle numbers for client ${clientId}`);
                return;
            }

            await insertGpsHistory(mappedData);

            const vehicleNumbers = mappedData.map((item) => item.vehicleNumber);
            const existingStatusMap = await getExistingVehicleStatusMap(vehicleNumbers, { clientId });
            const vehicleMasterMap = await getVehicleMasterMap(vehicleNumbers, { clientId });
            const { toCreate, toUpdate } = buildVehicleCurrentStatusChanges(mappedData, existingStatusMap, vehicleMasterMap, {
                clientId,
                resolveGpsProvider: (item, vehicleMaster) => item.statusProvider || vehicleMaster.gpsDevices?.[0]?.vendor?.name || 'DGFC',
            });

            await applyVehicleCurrentStatusChanges({ toCreate, toUpdate });

            const gpsLocationUpdatedVehicles = await applyVehicleGpsLastLocationChanges(mappedData, {
                actor: 'FetchDgfcGpsDataJob',
            });

            logger.info(`DGFC GPS sync done for client ${clientId} - ${mappedData.length} vehicles, ${toCreate.length} new, ${toUpdate.length} updated, ${gpsLocationUpdatedVehicles} vehicle gps fields updated`);

            await createApiLog({
                apiName: 'GetLatestVehicleData',
                apiKey: buildApiLogKey(clientId, vendorKey),
                contextType: 'GPS_FETCH_DGFC',
                requestBody,
                responseBody: {
                    fetchedAt: new Date().toISOString(),
                    vehicleCount: mappedData.length,
                    newStatusCount: toCreate.length,
                    updatedStatusCount: toUpdate.length,
                    gpsLocationUpdated: gpsLocationUpdatedVehicles,
                    data: records,
                },
                status: 'SUCCESS',
                clientId: Number(clientId),
            });
        } catch (error) {
            logger.error(`DGFC GPS sync error for client ${clientId}: ${error.message}`);

            try {
                await createApiLog({
                    apiName: 'GetLatestVehicleData',
                    apiKey: buildApiLogKey(clientId, vendorKey),
                    contextType: 'GPS_FETCH_DGFC',
                    requestBody,
                    responseBody: buildErrorApiLog(error),
                    status: 'ERROR',
                    errorMessage: error.message || 'Unknown error',
                    clientId: Number(clientId),
                });
            } catch (logError) {
                logger.error(`Error logging DGFC GPS failure for client ${clientId}: ${logError.message}`);
            }
        }
    }
};
