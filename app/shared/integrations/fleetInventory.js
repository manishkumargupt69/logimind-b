const axios = require('axios');
const moment = require('moment');
const CONFIG = require('../config/config');
const logger = require('../logging/winstonLogger')('[FleetInventory]');
const prisma = require('../prisma/prisma');

const DEFAULT_API_URL = 'https://stagingapi2.apml.in/api/Fleet/AddRemoveJobOrderInventory';
const DEFAULT_USERNAME = 'LOGIMIND';
const DEFAULT_PASSWORD = 'LogiMind@531';

function formatJobOrderDate(date) {
    if (!date) return moment().format('DD MMM YYYY');
    const m = moment(date);
    return m.isValid() ? m.format('DD MMM YYYY') : moment().format('DD MMM YYYY');
}

/**
 * Inventory Type mapping:
 * "NEW" (or "1") -> "1"
 * Any other status -> "0"
 */

function resolveInventoryType(value) {
    if (!value) return '0';
    const str = String(value).trim().toUpperCase();
    return (str === 'NEW' || str === '1') ? '1' : '0';
}

async function resolveFleetApiConfig(clientId) {
    if (!clientId) return null;
    try {
        const assignment = await prisma.TRN_Client_API_Assignment.findFirst({
            where: {
                clientId: Number(clientId),
                api: {
                    handlerKey: 'fleet.jobOrder.inventory.sync',
                },
                status: 'ACTIVE',
            },
            include: {
                configs: {
                    where: { isActive: true },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
                api: true,
            },
        }).catch(() => null);

        if (assignment?.configs?.length) {
            const activeConfig = assignment.configs[0];
            const secretConfig = activeConfig.secretConfig || {};
            return {
                url: secretConfig.url || activeConfig.baseUrlOverride || assignment.api?.fullUrl || null,
                username: secretConfig.username || null,
                password: secretConfig.password || null,
                configId: activeConfig.id,
                assignmentId: assignment.id,
            };
        }

        if (assignment?.api?.fullUrl) {
            return {
                url: assignment.api.fullUrl,
                assignmentId: assignment.id,
            };
        }
    } catch (err) {
        logger.warn(`[Fleet Sync] Could not resolve dynamic API config for client ${clientId}: ${err.message}`);
    }
    return null;
}

async function syncJobOrderInventory({ syncItems = [], isRemoved = false, defaultCreatedBy = null, contextType = null }) {
    if (!Array.isArray(syncItems) || syncItems.length === 0) {
        return;
    }

    const defaultApiUrl = CONFIG.fleetJobOrderInventoryApiUrl || DEFAULT_API_URL;
    const defaultUsername = CONFIG.fleetJobOrderInventoryUsername || DEFAULT_USERNAME;
    const defaultPassword = CONFIG.fleetJobOrderInventoryPassword || DEFAULT_PASSWORD;

    // Group items by JobOrderNo
    const grouped = new Map();

    for (const item of syncItems) {
        const mr = item.mr || item.materialRequest || {};

        // JobOrderNo: item direct, JobSheet number, or ORM number, or mrNumber
        const jobOrderNo = item.jobOrderNo
            || item.jobSheet?.jobSheetNumber
            || mr.jobSheet?.jobSheetNumber
            || mr.orm?.ormNumber
            || mr.mrNumber
            || 'UNKNOWN_ORDER';

        // Location: item direct, branch code from JobSheet location or MR branch
        const location = item.location
            || item.jobSheet?.location?.branchCode
            || mr.jobSheet?.location?.branchCode
            || mr.branch?.branchCode
            || mr.locationName
            || 'GGN';

        // Date: item direct, vehicleInDate, ormDate, mrDate, or current date
        const date = formatJobOrderDate(
            item.date
            || item.jobSheet?.vehicleInDate
            || item.jobSheet?.actualCompletionDate
            || item.jobSheet?.createdAt
            || mr.jobSheet?.vehicleInDate
            || mr.jobSheet?.createdAt
            || mr.orm?.ormDate
            || mr.mrDate
            || new Date()
        );

        const createdBy = item.createdBy || defaultCreatedBy || mr.createdBy || 'System';
        const clientId = item.clientId || mr.clientId || item.jobSheet?.clientId || 1000;

        if (!grouped.has(jobOrderNo)) {
            grouped.set(jobOrderNo, {
                jobOrderNo,
                location,
                date,
                createdBy,
                clientId,
                parts: [],
            });
        }

        const entry = grouped.get(jobOrderNo);
        entry.parts.push({
            PartCode: String(item.itemCode || ''),
            PartQTY: Number(item.qty || 0),
            // InventoryType: NEW = "1", all others = "0"
            InventoryType: resolveInventoryType(item.inventoryType),
            // isRemoved ab always "False" rahega
            IsRemoved: 'False',
            Rate: Number(item.rate || 0),
        });
    }

    // Dispatch requests per JobOrderNo
    for (const [jobOrderNo, group] of grouped.entries()) {
        const clientConfig = await resolveFleetApiConfig(group.clientId);

        const apiUrl = clientConfig?.url || defaultApiUrl;
        const username = clientConfig?.username || defaultUsername;
        const password = clientConfig?.password || defaultPassword;

        const payload = {
            JOSPD: group.parts,
            JobOrderNo: jobOrderNo,
            JobOrderDate: group.date,
            JobOrderLocation: group.location,
            EntryBy: group.createdBy,
        };

        let status = 'SUCCESS';
        let responseData = null;
        let errorMessage = null;

        try {
            logger.info(`[Fleet Sync] Pushing Job Order Inventory for ${jobOrderNo} (clientId=${group.clientId}, url=${apiUrl}, configSource=${clientConfig?.configId ? 'CLIENT_CONFIG' : 'FALLBACK'}): ${JSON.stringify(payload)}`);

            const response = await axios.post(apiUrl, payload, {
                headers: {
                    'Content-Type': 'application/json',
                },
                auth: {
                    username,
                    password,
                },
                timeout: 15000,
            });

            responseData = response.data;
            logger.info(`[Fleet Sync] Response for ${jobOrderNo}: status=${response.status}, data=${JSON.stringify(response.data)}`);
        } catch (error) {
            status = 'ERROR';
            errorMessage = error.message;
            responseData = error.response?.data || null;
            const errorDetails = error.response?.data ? JSON.stringify(error.response.data) : error.message;
            logger.error(`[Fleet Sync] Failed to push Job Order Inventory for ${jobOrderNo}: ${errorDetails}`);
        }

        // Save request and response into SU_ApiLog
        try {
            await prisma.SU_ApiLog.create({
                data: {
                    clientId: group.clientId ? Number(group.clientId) : 1000,
                    apiName: 'AddRemoveJobOrderInventory',
                    apiKey: jobOrderNo,
                    contextType: contextType || 'FLEET_JOBSHEET_CLOSE',
                    requestBody: payload,
                    responseBody: responseData ? responseData : undefined,
                    status,
                    errorMessage: errorMessage || null,
                },
            });
        } catch (logErr) {
            logger.error(`[Fleet Sync] Failed to write SU_ApiLog for ${jobOrderNo}: ${logErr.message}`);
        }
    }
}

module.exports = {
    syncJobOrderInventory,
    resolveFleetApiConfig,
    formatJobOrderDate,
    resolveInventoryType,
};
