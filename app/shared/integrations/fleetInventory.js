const axios = require('axios');
const moment = require('moment-timezone');
const CONFIG = require('../config/config');
const logger = require('../logging/winstonLogger')('[FleetInventory]');
const prisma = require('../prisma/prisma');

const DEFAULT_API_URL = 'https://stagingapi2.apml.in/api/Fleet/AddRemoveJobOrderInventory';
const DEFAULT_USERNAME = 'LOGIMIND';
const DEFAULT_PASSWORD = 'LogiMind@531';
const DEFAULT_INSERT_JOB_ORDER_API_URL = 'https://stagingapi2.apml.in/api/Fleet/InsertJobOrderData';
const DEFAULT_INSERT_JOB_ORDER_USERNAME = 'UniProApp';
const DEFAULT_INSERT_JOB_ORDER_PASSWORD = 'U|/|IPr@App';

const ORDER_TYPE_CODE_MAP = {
    preventivemaintenance: '01',
    preventive: '01',
    pm: '01',
    '01': '01',
    runningrepair: '02',
    running: '02',
    general: '02',
    '02': '02',
    accident: '03',
    '03': '03',
    breakdown: '04',
    '04': '04',
    fitnesscertificaterenewal: '05',
    fitness: '05',
    fc: '05',
    '05': '05',
    schedulemaintenance: '06',
    scheduledmaintenance: '06',
    schedule: '06',
    '06': '06',
};

function round2(value) {
    return Number((Number(value) || 0).toFixed(2));
}

function getIndianFinancialYear(date = new Date()) {
    const m = moment(date).tz('Asia/Kolkata');
    const year = m.year();
    const startYear = m.month() >= 3 ? year : year - 1;
    return `${startYear}-${startYear + 1}`;
}

function formatApiDateTime(date) {
    if (!date) return '0001-01-01T00:00:00';
    const m = moment(date).tz('Asia/Kolkata');
    return m.isValid() ? m.format('YYYY-MM-DDTHH:mm:ss') : '0001-01-01T00:00:00';
}

function resolveOrderTypeCode(codeValue) {
    const raw = String(codeValue || '').trim();
    if (!raw) return '02';
    const normalized = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    return ORDER_TYPE_CODE_MAP[normalized] || raw;
}

function calculateTaskActualHours(mechanics = []) {
    if (!Array.isArray(mechanics) || mechanics.length === 0) return 0;
    let totalMs = 0;

    for (const assignment of mechanics) {
        const logs = Array.isArray(assignment.workLogs) ? assignment.workLogs : [];
        if (logs.length > 0) {
            for (const log of logs) {
                if (log.status !== 'Started' && log.status !== 'Resumed') continue;
                const start = log.punchStartDate || log.punchResumeDate;
                const end = log.punchHoldDate || log.punchEndDate || assignment.endDate;
                if (!start || !end) continue;
                const diff = new Date(end).getTime() - new Date(start).getTime();
                if (diff > 0) totalMs += diff;
            }
        } else if (assignment.startDate && assignment.endDate) {
            const diff = new Date(assignment.endDate).getTime() - new Date(assignment.startDate).getTime();
            if (diff > 0) totalMs += diff;
        }
    }

    return round2(totalMs / (1000 * 60 * 60));
}

function resolveLatestTaskCompletionDate(mechanics = [], fallbackDate = null) {
    let latestMs = 0;
    for (const assignment of mechanics || []) {
        if (assignment.endDate) {
            const t = new Date(assignment.endDate).getTime();
            if (!Number.isNaN(t) && t > latestMs) latestMs = t;
        }
        for (const log of assignment.workLogs || []) {
            if (log.punchEndDate) {
                const t = new Date(log.punchEndDate).getTime();
                if (!Number.isNaN(t) && t > latestMs) latestMs = t;
            }
        }
    }
    return latestMs > 0 ? new Date(latestMs) : fallbackDate;
}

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

async function resolveFleetApiConfig(clientId, handlerKey = 'fleet.jobOrder.inventory.sync') {
    if (!clientId) return null;
    try {
        const assignment = await prisma.TRN_Client_API_Assignment.findFirst({
            where: {
                clientId: Number(clientId),
                api: {
                    handlerKey,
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

function buildInsertJobOrderPayload(jobSheet, entryByCode) {
    const closeDate = jobSheet.actualCompletionDate || new Date();
    const locationCode = jobSheet.location?.branchCode || '';
    const isOutside = String(jobSheet.workshopType || '').trim().toLowerCase() === 'outside';

    const activeTasks = (jobSheet.preventiveMaintenances || []).filter((pm) => !pm.isRemoved);
    const Details = activeTasks.map((pm, index) => {
        const mechanics = Array.isArray(pm.mechanics) ? pm.mechanics : [];
        const actualLabourHr = calculateTaskActualHours(mechanics);
        const completionDate = resolveLatestTaskCompletionDate(mechanics, closeDate);

        return {
            EstimateLabourCost: 0,
            ID: index + 1,
            ActualLabourCost: 0,
            EstimateLabourHR: 0,
            IsTaskCompleted: String(pm.workStatus || '').trim().toLowerCase() === 'completed',
            ActualLabourHR: actualLabourHr,
            TaskCopmletionDate: formatApiDateTime(completionDate),
        };
    });

    const SparePartDetails = (jobSheet.materialRequirements || []).map((mr, index) => {
        const matRows = Array.isArray(mr.materialAgainstJobSheet) ? mr.materialAgainstJobSheet : [];
        const partQty = Number(mr.requiredQty || 0);
        const issuedQty = matRows.length
            ? matRows.reduce((sum, r) => sum + Number(r.issuedQty || 0), 0)
            : Number(mr.issuedQty || 0);
        const actualPartQty = matRows.length
            ? matRows.reduce((sum, r) => sum + Number(r.consumedQty || 0), 0)
            : Number(mr.consumedQty || 0);
        const stockQty = matRows.reduce((sum, r) => sum + Number(r.stockQty || 0), 0);

        const cost = round2(mr.approxTotalAmount || 0);
        const costUnit = Math.round(partQty > 0 ? (cost / partQty) : Number(mr.item?.purchasePrice || 0));

        const allLots = matRows.flatMap((r) => (Array.isArray(r.issueLotDetails) ? r.issueLotDetails : []));
        let unitRate = 0;
        if (allLots.length > 0) {
            const activeLotQty = allLots.reduce((sum, l) => sum + Math.max(0, Number(l.issuedQty || 0) - Number(l.returnedQty || 0)), 0);
            const activeLotAmt = allLots.reduce((sum, l) => {
                const netQty = Math.max(0, Number(l.issuedQty || 0) - Number(l.returnedQty || 0));
                return sum + (netQty * Number(l.rate || 0));
            }, 0);
            if (activeLotQty > 0) {
                unitRate = activeLotAmt / activeLotQty;
            } else {
                const grossQty = allLots.reduce((sum, l) => sum + Number(l.issuedQty || 0), 0);
                const grossAmt = allLots.reduce((sum, l) => sum + Number(l.amount || (Number(l.issuedQty || 0) * Number(l.rate || 0))), 0);
                unitRate = grossQty > 0 ? (grossAmt / grossQty) : Number(allLots[0].rate || 0);
            }
        } else {
            const totalMatAmount = matRows.reduce((sum, r) => sum + Number(r.totalAmount || 0), 0);
            unitRate = issuedQty > 0 && totalMatAmount > 0 ? (totalMatAmount / issuedQty) : 0;
        }

        const actualCost = round2(actualPartQty * unitRate);
        const actualCostUnit = actualPartQty > 0 ? round2(unitRate) : 0;

        return {
            ActualPartQTY: actualPartQty,
            ID: index + 1,
            ActualCost: actualCost,
            ActualCostUnit: actualCostUnit,
            CostUnit: costUnit,
            Cost: cost,
            PartCode: String(mr.item?.itemCode || ''),
            StockQTY: stockQty,
            IssuedQTY: issuedQty,
            PartQTY: partQty,
        };
    });

    const StockTransferNoteDetails = SparePartDetails
        .filter((part) => part.PartCode && Number(part.ActualPartQTY) > 0)
        .map((part) => ({
            SKUID: part.PartCode,
            InventoryType: '1',
            QTY: Number(part.ActualPartQTY),
            Rate: Number(part.ActualCostUnit || part.CostUnit || 0),
        }));

    const totalEstimatePartCost = round2(SparePartDetails.reduce((sum, part) => sum + Number(part.Cost || 0), 0));
    const totalActualPartCost = round2(SparePartDetails.reduce((sum, part) => sum + Number(part.ActualCost || 0), 0));
    const totalActualLabourHr = round2(Details.reduce((sum, task) => sum + Number(task.ActualLabourHR || 0), 0));
    const complaintText = (jobSheet.driverComplaints || [])
        .map((c) => String(c.complaint || '').trim())
        .filter(Boolean)
        .join(', ') || String(jobSheet.remarks || '').trim();

    return {
        Header: {
            Source: 'Jivonex',
            JobOrderNo: jobSheet.jobSheetNumber,
            JobOrderDate: formatApiDateTime(jobSheet.vehicleInDate || jobSheet.createdAt),
            JobLocation: locationCode,
            CloseDate: formatApiDateTime(closeDate),
            VehicleNo: jobSheet.vehicleNumber || jobSheet.vehicle?.vehicleNumber || '',
            OrderType: resolveOrderTypeCode(jobSheet.type?.codeValue),
            WorkShopLocation: isOutside ? (jobSheet.workshopVendor?.code || locationCode) : locationCode,
            TotalEstimateLabourHR: 0,
            TotalEstimateLabourCost: 0,
            TotalEstimatePartCost: totalEstimatePartCost,
            TotalActualLabourHR: totalActualLabourHr,
            TotalActualLabourCost: 0,
            TotalActualPartCost: totalActualPartCost,
            SendDateToWorkShop: formatApiDateTime(jobSheet.vehicleInDate || jobSheet.createdAt),
            ReturnDateFromWorkShop: formatApiDateTime(jobSheet.expectedCompletionDate || jobSheet.vehicleOutDate || closeDate),
            ActualRetunDate: formatApiDateTime(jobSheet.vehicleOutDate || closeDate),
            StartKM: Number(jobSheet.kmReading || 0),
            EstimatedLabourHR: 0,
            TotalEstimatedCost: totalEstimatePartCost,
            Complaint: complaintText,
            EntryDate: formatApiDateTime(jobSheet.createdAt),
            Supervisorname: jobSheet.supervisorName || jobSheet.supervison?.name || jobSheet.bodySupervisorName || '',
            DriveName: jobSheet.driver?.code || jobSheet.driverName || '',
            IsVehicleorTruckingCube: false,
            Jobtype: isOutside ? 'External' : 'Internal',
        },
        Details,
        SparePartDetails,
        StockTransferNoteDetails,
        finYear: getIndianFinancialYear(new Date()),
        location: locationCode,
        companyCode: 'C004',
        entryBy: entryByCode,
    };
}

async function syncInsertJobOrderData({ jobSheetId, updateById = null, updateBy = null, contextType = null }) {
    if (!jobSheetId) return;

    const jobSheet = await prisma.FLT_JobSheet_Header.findUnique({
        where: { id: jobSheetId },
        include: {
            location: { select: { branchCode: true } },
            vehicle: { select: { vehicleNumber: true } },
            type: { select: { codeValue: true } },
            workshopVendor: { select: { code: true } },
            driver: { select: { code: true, name: true } },
            supervison: { select: { name: true } },
            driverComplaints: {
                select: { complaint: true, lineNo: true },
                orderBy: { lineNo: 'asc' },
            },
            preventiveMaintenances: {
                where: { isRemoved: false },
                orderBy: { lineNo: 'asc' },
                include: {
                    mechanics: {
                        include: {
                            workLogs: true,
                        },
                    },
                },
            },
            materialRequirements: {
                orderBy: { lineNo: 'asc' },
                include: {
                    item: { select: { itemCode: true, purchasePrice: true } },
                    materialAgainstJobSheet: {
                        include: {
                            issueLotDetails: {
                                select: { issuedQty: true, returnedQty: true, rate: true, amount: true },
                            },
                        },
                    },
                },
            },
        },
    });

    if (!jobSheet) {
        logger.warn(`[Fleet InsertJobOrder] JobSheet not found for ID ${jobSheetId}`);
        return;
    }

    const actorUserId = updateById || jobSheet.createdById;
    const entryUser = actorUserId
        ? await prisma.MST_ADM_User.findUnique({
            where: { id: actorUserId },
            select: {
                code: true,
                userId: true,
                name: true,
                employee: { select: { employeeCode: true } },
            },
        }).catch(() => null)
        : null;

    const entryByCode = entryUser?.employee?.employeeCode
        || entryUser?.code
        || entryUser?.userId
        || updateBy
        || entryUser?.name
        || jobSheet.createdBy
        || 'System';

    const payload = buildInsertJobOrderPayload(jobSheet, entryByCode);
    const clientId = jobSheet.clientId || 1000;
    const clientConfig = await resolveFleetApiConfig(clientId, 'fleet.jobOrder.insert.sync');

    const apiUrl = clientConfig?.url || CONFIG.fleetInsertJobOrderApiUrl || DEFAULT_INSERT_JOB_ORDER_API_URL;
    const username = clientConfig?.username || CONFIG.fleetInsertJobOrderUsername || DEFAULT_INSERT_JOB_ORDER_USERNAME;
    const password = clientConfig?.password || CONFIG.fleetInsertJobOrderPassword || DEFAULT_INSERT_JOB_ORDER_PASSWORD;

    let status = 'SUCCESS';
    let responseData = null;
    let errorMessage = null;

    try {
        logger.info(`[Fleet InsertJobOrder] Pushing JobOrder ${jobSheet.jobSheetNumber} (clientId=${clientId}, url=${apiUrl}, configSource=${clientConfig?.configId ? 'CLIENT_CONFIG' : 'FALLBACK'}): ${JSON.stringify(payload)}`);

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
        logger.info(`[Fleet InsertJobOrder] Response for ${jobSheet.jobSheetNumber}: status=${response.status}, data=${JSON.stringify(response.data)}`);
    } catch (error) {
        status = 'ERROR';
        errorMessage = error.message;
        responseData = error.response?.data || null;
        const errorDetails = error.response?.data ? JSON.stringify(error.response.data) : error.message;
        logger.error(`[Fleet InsertJobOrder] Failed to push JobOrder ${jobSheet.jobSheetNumber}: ${errorDetails}`);
    }

    try {
        await prisma.SU_ApiLog.create({
            data: {
                clientId: Number(clientId),
                apiName: 'InsertJobOrderData',
                apiKey: jobSheet.jobSheetNumber,
                contextType: contextType || 'FLEET_JOBSHEET_CLOSE',
                requestBody: payload,
                responseBody: responseData ? responseData : undefined,
                status,
                errorMessage: errorMessage || null,
            },
        });
    } catch (logErr) {
        logger.error(`[Fleet InsertJobOrder] Failed to write SU_ApiLog for ${jobSheet.jobSheetNumber}: ${logErr.message}`);
    }
}

module.exports = {
    syncJobOrderInventory,
    syncInsertJobOrderData,
    buildInsertJobOrderPayload,
    resolveFleetApiConfig,
    formatJobOrderDate,
    resolveInventoryType,
};
