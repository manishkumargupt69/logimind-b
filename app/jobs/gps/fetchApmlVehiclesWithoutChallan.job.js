const got = require('got');
const logger = require('../../shared/logging/winstonLogger')('[FetchVehiclesWithoutChallan]');
const prisma = require('../../shared/prisma/prisma');
const {
    maskCredential,
    parseISTDate,
    createApiLog,
} = require('./gpsJobUtils');

const buildApiLogKey = (username) => `gps_without_challan:${maskCredential(username)}`;
const MIRROR_CLIENT_ID = 1005;

const syncVehiclesWithoutChallanStatusForClient = async (mappedData, targetClientId) => {
    if (!prisma.OPS_FLT_Last_Vehicle_Challan_Detail) {
        logger.warn('OPS_FLT_Last_Vehicle_Challan_Detail model is not yet generated on Prisma Client. Please run npx prisma generate.');
        return { createdCount: 0, updatedCount: 0, deletedCount: 0 };
    }

    const validItems = mappedData.filter((item) => item.vehicleNumber);
    const incomingVehicleNumbers = [...new Set(validItems.map((item) => item.vehicleNumber))];

    // Remove vehicles that are no longer running without challan (not present in current API response)
    const deleteWhere = {
        clientId: Number(targetClientId),
        ...(incomingVehicleNumbers.length > 0 ? { vehicleNumber: { notIn: incomingVehicleNumbers } } : {}),
    };

    const deleteResult = await prisma.OPS_FLT_Last_Vehicle_Challan_Detail.deleteMany({
        where: deleteWhere,
    });
    const deletedCount = deleteResult.count;

    if (!validItems.length) {
        return { createdCount: 0, updatedCount: 0, deletedCount };
    }

    let createdCount = 0;
    let updatedCount = 0;

    for (const item of validItems) {
        const vehicleNumber = item.vehicleNumber;
        const now = new Date();

        const existingRecord = await prisma.OPS_FLT_Last_Vehicle_Challan_Detail.findUnique({
            where: {
                clientId_vehicleNumber: {
                    clientId: Number(targetClientId),
                    vehicleNumber,
                },
            },
        });

        const updateData = {
            tripSheetNo: item.tripSheetNo,
            driverName: item.driverName,
            driverMobileNo: item.driverMobileNo,
            trackingTime: item.trackingTime,
            speed: item.speed,
            address: item.address,
            vehicleStatus: item.vehicleStatus,
            latitude: item.latitude,
            longitude: item.longitude,
            pincode: item.pincode,
            createdDate: item.createdDate,
            withoutChallanSince: item.trackingTime,
            routeType: item.routeType,
            ftlType: item.ftlType,
            controlBranch: item.controlBranch,
            yesterdayKm: item.yesterdayKm,
        };

        if (existingRecord) {
            await prisma.OPS_FLT_Last_Vehicle_Challan_Detail.update({
                where: { id: existingRecord.id },
                data: updateData,
            });
            updatedCount++;
        } else {
            await prisma.OPS_FLT_Last_Vehicle_Challan_Detail.create({
                data: {
                    clientId: Number(targetClientId),
                    vehicleNumber,
                    firstSeenAt: item.trackingTime,
                    ...updateData,
                },
            });
            createdCount++;
        }
    }

    return { createdCount, updatedCount, deletedCount };
};

module.exports = class FetchApmlVehiclesWithoutChallanJob {
    static async exec(runtimeContext = {}) {
        const clientId = runtimeContext.assignment?.clientId || runtimeContext.clientId || 1024;
        const triggerType = runtimeContext.triggerType || (runtimeContext.schedule ? 'SCHEDULED' : 'MANUAL');
        logger.info(`APML Vehicles Running Without Challan sync started for client ${clientId} via ${triggerType} at ${new Date().toISOString()}`);
        await this.fetchAndStoreData({ ...runtimeContext, clientId });
    }

    static async fetchAndStoreData(runtimeContext = {}) {
        let activeConfig = runtimeContext.activeConfig || null;
        const clientId = runtimeContext.assignment?.clientId || runtimeContext.clientId || 1024;

        if (!activeConfig) {
            const assignment = await prisma.TRN_Client_API_Assignment.findFirst({
                where: {
                    clientId: Number(clientId),
                    api: {
                        handlerKey: {
                            in: [
                                'gps.GetOwnVehiclesRunningWithoutChallan',
                                'gps.apml.vehicles.without.challan.sync',
                                'gps.apml.latest.sync',
                            ],
                        },
                    },
                    status: 'ACTIVE',
                },
                include: {
                    configs: { where: { isActive: true }, take: 1 },
                    api: true,
                },
            }).catch(() => null);

            if (assignment?.configs?.length) {
                activeConfig = assignment.configs[0];
            } else {
                const fallbackGpsConfig = await prisma.TRN_Client_API_Config.findFirst({
                    where: {
                        assignment: {
                            clientId: Number(clientId),
                            api: { handlerKey: 'gps.apml.latest.sync' },
                        },
                        isActive: true,
                    },
                }).catch(() => null);
                if (fallbackGpsConfig) {
                    activeConfig = fallbackGpsConfig;
                }
            }
        }

        const apiUrl = activeConfig?.secretConfig?.url ||
            (activeConfig?.baseUrlOverride?.includes('GetOwnVehiclesRunningWithoutChallan') ? activeConfig.baseUrlOverride : null) ||
            'https://stagingapi2.apml.in/api/GPS/GetOwnVehiclesRunningWithoutChallan';
        const username = activeConfig?.secretConfig?.username || 'LOGIMIND';
        const password = activeConfig?.secretConfig?.password || 'LogiMind@531';
        const method = (activeConfig?.secretConfig?.method || 'POST').toUpperCase();
        const requestBody = activeConfig?.secretConfig?.requestBody || { VehicleNo: 'ALL' };

        logger.info(`APML Vehicles Without Challan config check for client ${clientId}: configId=${activeConfig?.id || 'resolved'}, url=${apiUrl}, method=${method}`);

        const requestOptions = {
            timeout: { request: 30000 },
            retry: { limit: 2 },
            responseType: 'json',
        };

        if (username && password) {
            requestOptions.username = username;
            requestOptions.password = password;
        }

        try {
            let response;
            if (method === 'GET') {
                response = await got.get(apiUrl, requestOptions);
            } else {
                response = await got.post(apiUrl, { ...requestOptions, json: requestBody });
            }

            const apiResponse = response.body;
            const items = Array.isArray(apiResponse?.Data) ? apiResponse.Data : [];

            if (!items.length) {
                logger.warn(`No vehicles running without challan data received for client ${clientId}`);
                return;
            }

            const parseNumber = (val) => {
                if (val === undefined || val === null || val === '') return null;
                const num = parseFloat(val);
                return Number.isNaN(num) ? null : num;
            };

            const mappedData = items.map((item) => ({
                tripSheetNo: item.TripSheetNo || null,
                driverName: item.Driver_Name || null,
                driverMobileNo: item.Driver_Mobileno || null,
                vehicleNumber: item.VehicleNumber || null,
                trackingTime: item.Trackingtime ? parseISTDate(item.Trackingtime) : null,
                speed: item.Speed ? parseFloat(item.Speed) : null,
                address: item.Address || null,
                vehicleStatus: item.VehicleStatus || null,
                latitude: item.Latitude ? parseFloat(item.Latitude) : null,
                longitude: item.Longitude ? parseFloat(item.Longitude) : null,
                pincode: item.Pincode || null,
                createdDate: item.CreatedDate ? parseISTDate(item.CreatedDate) : null,
                routeType: item.RouteType || item.Route_Type || item.routeType || null,
                ftlType: item.FTLType || item.FTL_Type || item.ftlType || null,
                controlBranch: item.Conrtl_branch || item.Conrtl_Branch || item.Control_Branch || item.ControlBranch || item.controlBranch || null,
                yesterdayKm: parseNumber(item.yesterdayKm ?? item.YesterdayKm ?? item.Yesterday_Km),
                clientId: Number(clientId),
            })).filter((item) => item.vehicleNumber);

            if (mappedData.length > 0) {
                if (prisma.OPS_FLT_Vehicle_Without_Challan_History) {
                    await prisma.OPS_FLT_Vehicle_Without_Challan_History.createMany({
                        data: mappedData,
                    });
                } else {
                    logger.warn('OPS_FLT_Vehicle_Without_Challan_History model is not yet generated on Prisma Client. Please run npx prisma generate.');
                }
            }

            let hasMirrorClient = false;
            if (Number(clientId) !== MIRROR_CLIENT_ID) {
                const mirrorClient = await prisma.MST_GBL_Client.findUnique({
                    where: { clientId: MIRROR_CLIENT_ID },
                    select: { clientId: true },
                }).catch(() => null);
                hasMirrorClient = Boolean(mirrorClient);

                if (hasMirrorClient && mappedData.length > 0 && prisma.OPS_FLT_Vehicle_Without_Challan_History) {
                    const mirroredMappedData = mappedData.map((item) => ({
                        ...item,
                        clientId: MIRROR_CLIENT_ID,
                    }));
                    await prisma.OPS_FLT_Vehicle_Without_Challan_History.createMany({
                        data: mirroredMappedData,
                    });
                    logger.info(`Mirrored ${mirroredMappedData.length} raw history records to client ${MIRROR_CLIENT_ID}`);
                }
            }

            const { createdCount, updatedCount, deletedCount } = await syncVehiclesWithoutChallanStatusForClient(mappedData, clientId);

            let mirrorCreated = 0;
            let mirrorUpdated = 0;
            let mirrorDeleted = 0;

            if (Number(clientId) !== MIRROR_CLIENT_ID && hasMirrorClient) {
                const mirroredMappedData = mappedData.map((item) => ({
                    ...item,
                    clientId: MIRROR_CLIENT_ID,
                }));
                const mirrorResult = await syncVehiclesWithoutChallanStatusForClient(mirroredMappedData, MIRROR_CLIENT_ID);
                mirrorCreated = mirrorResult.createdCount;
                mirrorUpdated = mirrorResult.updatedCount;
                mirrorDeleted = mirrorResult.deletedCount;
            }

            logger.info(`Vehicles Running Without Challan sync completed for client ${clientId} - ${mappedData.length} records processed (${createdCount} new, ${updatedCount} updated, ${deletedCount} removed)`);
            if (mirrorCreated || mirrorUpdated || mirrorDeleted) {
                logger.info(`Mirrored to client ${MIRROR_CLIENT_ID} - (${mirrorCreated} new, ${mirrorUpdated} updated, ${mirrorDeleted} removed)`);
            }

            await createApiLog({
                apiName: 'GetOwnVehiclesRunningWithoutChallan',
                apiKey: buildApiLogKey(username || 'default'),
                contextType: 'GPS_WITHOUT_CHALLAN_FETCH',
                requestBody: { url: apiUrl },
                responseBody: {
                    fetchedAt: new Date().toISOString(),
                    vehicleCount: mappedData.length,
                    createdCount,
                    updatedCount,
                    deletedCount,
                    data: apiResponse.Data || null,
                },
                status: 'SUCCESS',
                clientId: Number(clientId),
            });

            if (Number(clientId) !== MIRROR_CLIENT_ID && hasMirrorClient) {
                await createApiLog({
                    apiName: 'GetOwnVehiclesRunningWithoutChallan',
                    apiKey: buildApiLogKey(username || 'default'),
                    contextType: 'GPS_WITHOUT_CHALLAN_FETCH',
                    requestBody: { url: apiUrl },
                    responseBody: {
                        fetchedAt: new Date().toISOString(),
                        vehicleCount: mappedData.length,
                        createdCount: mirrorCreated,
                        updatedCount: mirrorUpdated,
                        deletedCount: mirrorDeleted,
                        data: apiResponse.Data || null,
                    },
                    status: 'SUCCESS',
                    clientId: MIRROR_CLIENT_ID,
                });
            }
        } catch (error) {
            logger.error(`Error in FetchApmlVehiclesWithoutChallanJob for client ${clientId}: ${error.message}`);
            await createApiLog({
                apiName: 'GetOwnVehiclesRunningWithoutChallan',
                apiKey: buildApiLogKey(username || 'default'),
                contextType: 'GPS_WITHOUT_CHALLAN_FETCH',
                requestBody: { url: apiUrl },
                responseBody: { error: error.message },
                status: 'FAILED',
                errorMessage: error.message,
                clientId: Number(clientId),
            }).catch(() => null);
        }
    }
};
