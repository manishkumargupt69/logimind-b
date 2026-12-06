const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const trendSummaryHelper = require("../../../../shared/helpers/trendSummaryHelper");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const { prepareDocumentRows } = require("../../../../shared/files/fileAttachmentService");
const jobSheetRepository = require("./jobSheet.repository");
const { assignMechanicsFromPayload } = require("./jobSheetMechanic.helper");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const {batchInsertSafe} = require("../../inventory/inventoryCommonHelper");
const {getEffectiveParameterValue} = require("../../../masterData/configuration/processLevel/processLevel.service");
const mrService = require("../../procurement/materialRequest/materialRequest.service");
const logger = require("../../../../shared/logging/winstonLogger")("[JobSheetService]");
const { syncInsertJobOrderData } = require("../../../../shared/integrations/fleetInventory");

const jobSheetService = {};

const normalizeDocType = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
const isComplaintDocType  = (t) => ['drivercomplaint', 'drivercomplaints', 'drivercomplained'].includes(normalizeDocType(t));
const isPreventiveDocType = (t) => ['preventive', 'preventivemaintenance'].includes(normalizeDocType(t));

const normalizeCodeValue = (value) => String(value || '').trim().toUpperCase();

const buildPreventiveKey = (item = {}) => (
    item.scheduleDetailId || item.id || `${item.workGroupId || ""}|${item.workItemId || ""}`
);

const isCompletedPreventiveStatus = (status) => normalizeCodeValue(status) === "COMPLETED";

const addDays = (date, days) => {
    if (!date || days === null || days === undefined) return null;
    const result = new Date(date);
    result.setDate(result.getDate() + Number(days));
    return result;
};

const differenceInCalendarDays = (laterDate, earlierDate) => {
    if (!laterDate || !earlierDate) return null;

    const later = new Date(laterDate);
    const earlier = new Date(earlierDate);
    later.setHours(0, 0, 0, 0);
    earlier.setHours(0, 0, 0, 0);

    return Math.floor((later.getTime() - earlier.getTime()) / (1000 * 60 * 60 * 24));
};

const toPreventiveWorkItemResponse = ({
    detail,
    previousJobSheet,
    lastCompletedWork,
    source,
    carryForwardItem,
    currentKm,
    currentDate,
    kmSinceLastDone,
    daysSinceLastDone,
    dueByRunKm,
    dueByDays,
    fallbackBaseKm,
    fallbackBaseDate,
}) => {
    const scheduleDetail = detail || carryForwardItem?.scheduleDetail || null;
    const everyRunKm = scheduleDetail?.everyRunKm ?? null;
    const periodDays = scheduleDetail?.periodDays ?? null;
    const lastJobKmRun = lastCompletedWork?.kmReading ?? fallbackBaseKm ?? carryForwardItem?.lastJobKmRun ?? null;
    const lastJobDate = lastCompletedWork?.currentDate || fallbackBaseDate || carryForwardItem?.lastJobDate || null;
    const dueKm = everyRunKm !== null && everyRunKm !== undefined && lastJobKmRun !== null && lastJobKmRun !== undefined
        ? Number(lastJobKmRun) + Number(everyRunKm)
        : carryForwardItem?.dueKm ?? null;
    const dueDate = periodDays !== null && periodDays !== undefined && lastJobDate
        ? addDays(lastJobDate, periodDays)
        : carryForwardItem?.dueDate || null;

    return {
        selected: true,
        additional: Boolean(carryForwardItem?.additional),
        scheduleDetailId: scheduleDetail?.id || carryForwardItem?.scheduleDetailId || null,
        workGroupId: scheduleDetail?.workGroupId || carryForwardItem?.workGroupId,
        workItemId: scheduleDetail?.workItemId || carryForwardItem?.workItemId,
        lastJobDate,
        lastJobKmRun,
        dueKm,
        dueDate,
        overdueKm: everyRunKm !== null && everyRunKm !== undefined
            ? Math.max(Number(kmSinceLastDone || 0) - Number(everyRunKm), 0)
            : carryForwardItem?.overdueKm ?? null,
        overdueDays: periodDays !== null && periodDays !== undefined
            ? Math.max(Number(daysSinceLastDone || 0) - Number(periodDays), 0)
            : carryForwardItem?.overdueDays ?? null,
        remarks: carryForwardItem?.remarks || null,
        reason: carryForwardItem?.reason || null,
        isPreventive: true,
        workStatus: carryForwardItem?.workStatus || "Pending",
        source,
        carryForward: source === "CarryForward",
        dueByRunKm: Boolean(dueByRunKm),
        dueByDays: Boolean(dueByDays),
        everyRunKm,
        periodDays,
        currentKm,
        currentDate,
        kmSinceLastDone,
        daysSinceLastDone,
        lastDoneSource: lastCompletedWork ? "CompletedWorkItem" : "VehicleInitial",
        mandatory: Boolean(scheduleDetail?.mandatory),
        workGroup: scheduleDetail?.workGroup || carryForwardItem?.workGroup || null,
        workItem: scheduleDetail?.workItem || carryForwardItem?.workItem || null,
        previousJobSheet: previousJobSheet
            ? {
                id: previousJobSheet.id,
                jobSheetNumber: previousJobSheet.jobSheetNumber,
                vehicleInDate: previousJobSheet.vehicleInDate,
                kmReading: previousJobSheet.kmReading,
            }
            : null,
    };
};

const buildJobSheetStatusIdBuckets = async (where = {}) => {
    const statusGroups = await prisma.FLT_JobSheet_Header.groupBy({
        by: ['statusId'],
        where,
        _count: { _all: true },
    });
    if (!statusGroups.length) return [];
 
    const statusIds = statusGroups.map((group) => group.statusId).filter(Boolean);
    const statuses = await prisma.MST_GBL_GeneralCode.findMany({
        where: { id: { in: statusIds } },
        select: { id: true, codeValue: true },
    });
    const statusById = new Map(statuses.map((status) => [status.id, status]));
    return statusGroups.map((group) => ({
        statusId: group.statusId,
        statusName: statusById.get(group.statusId)?.codeValue || 'Unknown',
        statusCode: normalizeCodeValue(statusById.get(group.statusId)?.codeValue),
        count: group._count?._all || 0,
    }));
};

const buildRelationSyncOps = (items = [], existingRecords = []) => {
    if (!Array.isArray(items)) return {};

    const existingMapById = new Map();
    const existingUnusedList = [];

    if (Array.isArray(existingRecords)) {
        for (const rec of existingRecords) {
            if (rec && rec.id) {
                existingMapById.set(rec.id, rec);
                existingUnusedList.push(rec);
            }
        }
    }

    const usedExistingIds = new Set();
    const toUpdate = [];
    const toCreate = [];

    for (const rawItem of items) {
        if (!rawItem) continue;

        let targetId = null;

        // 1. Check if rawItem.id directly exists in existing database records for this relation
        if (rawItem.id && existingMapById.has(rawItem.id) && !usedExistingIds.has(rawItem.id)) {
            targetId = rawItem.id;
        } else {
            // 2. Try matching by domain key if rawItem.id is missing or not a valid relation record ID
            const matchIndex = existingUnusedList.findIndex((e) => {
                if (usedExistingIds.has(e.id)) return false;
                if (rawItem.itemId && e.itemId && rawItem.itemId === e.itemId) return true;
                if (rawItem.workItemId && e.workItemId && rawItem.workItemId === e.workItemId) return true;
                if (rawItem.complaintId && e.complaintId && rawItem.complaintId === e.complaintId) return true;
                return false;
            });

            if (matchIndex !== -1) {
                targetId = existingUnusedList[matchIndex].id;
            }
        }

        if (targetId) {
            usedExistingIds.add(targetId);
            const { id, ...data } = rawItem;
            toUpdate.push({ id: targetId, data });
        } else {
            const { id, ...data } = rawItem;
            toCreate.push(data);
        }
    }

    const keptIds = Array.from(usedExistingIds);

    return {
        deleteMany: { id: { notIn: keptIds } },
        ...(toUpdate.length ? { update: toUpdate.map(({ id, data }) => ({ where: { id }, data })) } : {}),
        ...(toCreate.length ? { create: toCreate } : {}),
    };
};

const stripNonModelFields = (body = {}) => {
    const {
        id,
        branchId,
        documents,
        filesMeta,
        attachments,
        driverComplaints,
        preventiveMaintenances,
        preventiveMaintenanceItems,
        deletedPreventiveMaintenances,
        materialRequirements,
        deletedMaterialRequirements,
        deletedMaterials,
        toolVerifications,
        deletedToolVerifications,
        tools,
        deletedTools,
        mechanics,
        ormDetails,
        mechanicsAssigned,
        materialConsumption,
        materialAgainstJobSheet,
        materialsAgainstJobsheet,
        ...data
    } = body;

    return data;
};

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return null;
    return value instanceof Date ? value : new Date(value);
};

const findJobSheetStatus = (tx, codeValue) => jobSheetRepository.findJobSheetStatusByCode(tx, codeValue);

const normalizeDriverComplaints = (complaints = []) => {
    if (complaints === undefined || complaints === null) return [];
    if (!Array.isArray(complaints)) {
        throw AppError.badRequest("driverComplaints must be an array");
    }

    return complaints
        .filter((item) => item && Object.keys(item).length)
        .map((item, index) => {
            if (!item.complaintDate) throw AppError.badRequest(`driverComplaints[${index}].complaintDate is required`);
            if (!item.complaint) throw AppError.badRequest(`driverComplaints[${index}].complaint is required`);

            return {
                ...(item.id ? { id: item.id } : {}),
                uniqueId: item.uniqueId || null,
                lineNo: item.lineNo ?? index + 1,
                complaintDate: normalizeDate(item.complaintDate),
                workGroupId: item.workGroupId || null,
                complaint: item.complaint,
                actionRemarks: item.actionRemarks || null,
                workItemId: item.workItemId || null,
                moveToWorkList: Boolean(item.moveToWorkList),
            };
        });
};

const normalizePreventiveMaintenances = (items = []) => {
    if (items === undefined || items === null) return [];
    if (!Array.isArray(items)) {
        throw AppError.badRequest("preventiveMaintenances must be an array");
    }

    return items
        .filter((item) => item && Object.keys(item).length)
        .map((item, index) => {
            if (!item.workGroupId) throw AppError.badRequest(`preventiveMaintenances[${index}].jobGroupId is required`);
            if (!item.workItemId) throw AppError.badRequest(`preventiveMaintenances[${index}].jobItemId is required`);

            return {
                ...(item.id ? { id: item.id } : {}),
                uniqueId: item.uniqueId || null,
                lineNo: item.lineNo ?? index + 1,
                selected: Boolean(item.selected),
                additional: Boolean(item.additional),
                scheduleDetailId: item.scheduleDetailId || null,
                workGroupId: item.workGroupId,
                workItemId: item.workItemId,
                lastJobDate: normalizeDate(item.lastJobDate),
                lastJobKmRun: item.lastJobKmRun !== undefined && item.lastJobKmRun !== null ? Number(item.lastJobKmRun) : null,
                dueKm: item.dueKm !== undefined && item.dueKm !== null ? Number(item.dueKm) : null,
                dueDate: normalizeDate(item.dueDate),
                overdueKm: item.overdueKm !== undefined && item.overdueKm !== null ? Number(item.overdueKm) : null,
                overdueDays: item.overdueDays !== undefined && item.overdueDays !== null ? Number(item.overdueDays) : null,
                remarks: item.remarks || null,
                reason: item.reason || null,
                isRemoved: Boolean(item.isRemoved),
                isPreventive: Boolean(item.isPreventive),
                isDriverComplaint: Boolean(item.isDriverComplaint),
            };
        });
};

const toDeletedPreventiveMaintenanceRows = (items = []) => items.map((item) => ({
    uniqueId: item.uniqueId || null,
    lineNo: item.lineNo ?? null,
    selected: Boolean(item.selected),
    additional: Boolean(item.additional),
    scheduleDetailId: item.scheduleDetailId || null,
    workGroupId: item.workGroupId,
    workItemId: item.workItemId,
    lastJobDate: normalizeDate(item.lastJobDate),
    lastJobKmRun: item.lastJobKmRun !== undefined && item.lastJobKmRun !== null ? Number(item.lastJobKmRun) : null,
    dueKm: item.dueKm !== undefined && item.dueKm !== null ? Number(item.dueKm) : null,
    dueDate: normalizeDate(item.dueDate),
    overdueKm: item.overdueKm !== undefined && item.overdueKm !== null ? Number(item.overdueKm) : null,
    overdueDays: item.overdueDays !== undefined && item.overdueDays !== null ? Number(item.overdueDays) : null,
    remarks: item.remarks || null,
}));

const buildDeletedPreventiveRowsForUpdate = (existingPreventives = [], incomingPreventives = [], deletedPreventives = []) => {
    const keptIds = new Set(incomingPreventives.filter((item) => item.id).map((item) => item.id));
    const archivedExisting = existingPreventives.filter((item) => item.id && !keptIds.has(item.id));
    const explicitDeleted = deletedPreventives || [];
    const rowsBySourceId = new Map();

    for (const item of [...archivedExisting, ...explicitDeleted]) {
        if (!item) continue;
        const key = item.id || `${item.scheduleDetailId || ""}|${item.workGroupId || ""}|${item.workItemId || ""}|${item.lineNo || ""}`;
        rowsBySourceId.set(key, item);
    }

    return toDeletedPreventiveMaintenanceRows([...rowsBySourceId.values()]);
};

const normalizeMaterialRequirements = (items = []) => {
    if (items === undefined || items === null) return [];
    if (!Array.isArray(items)) {
        throw AppError.badRequest("materialRequirements must be an array");
    }

    return items
        .filter((item) => item && Object.keys(item).length)
        .map((item, index) => {
            if (!item.itemGroupId) throw AppError.badRequest(`materialRequirements[${index}].itemGroupId is required`);
            if (!item.itemId) throw AppError.badRequest(`materialRequirements[${index}].itemId is required`);
            if (item.requiredQty === undefined || item.requiredQty === null) {
                throw AppError.badRequest(`materialRequirements[${index}].requiredQty is required`);
            }

            return {
                ...(item.id ? { id: item.id } : {}),
                lineNo: item.lineNo ?? index + 1,
                itemGroupId: item.itemGroupId,
                itemSubGroupId: item.itemSubGroupId || null,
                itemId: item.itemId,
                make: item.make || null,
                model: item.model || null,
                availableQty: item.availableQty !== undefined && item.availableQty !== null
                    ? Number(item.availableQty)
                    : 0,
                requiredQty: item.requiredQty || 0,
                stockStatusId: item.stockStatusId || null,
                inventoryStatusId: item.inventoryStatusId || null,
                approxTotalAmount: item.approxTotalAmount || 0,
                uom: item.uom || null,
                issuedQty: item.issuedQty || 0,
                pendingQty: item.pendingQty || 0,
                remarks: item.remarks || null,
                status: item.status || "Created",
                workItemId: item.workItemId || null,
            };
        });
};

const getPreventiveMaintenancePayload = (body) => (
    body.preventiveMaintenances !== undefined
        ? body.preventiveMaintenances
        : body.preventiveMaintenanceItems
);

const normalizeOrmDetails = (items = []) => {
    if (items === undefined || items === null) return [];
    if (!Array.isArray(items)) {
        throw AppError.badRequest("ormDetails must be an array");
    }

    return items
        .filter((item) => item && Object.keys(item).length)
        .map((item, index) => {
            if (!item.ormId)     throw AppError.badRequest(`ormDetails[${index}].ormId is required`);
            if (!item.ormNumber) throw AppError.badRequest(`ormDetails[${index}].ormNumber is required`);
            if (!item.ormType)   throw AppError.badRequest(`ormDetails[${index}].ormType is required`);
            if (!item.ormNature) throw AppError.badRequest(`ormDetails[${index}].ormNature is required`);
            if (!item.ormPlace)  throw AppError.badRequest(`ormDetails[${index}].ormPlace is required`);
            if (!item.ormStatus) throw AppError.badRequest(`ormDetails[${index}].ormStatus is required`);
            if (!item.ormDate)   throw AppError.badRequest(`ormDetails[${index}].ormDate is required`);

            return {
                ormId:                        item.ormId,
                ormNumber:                    item.ormNumber,
                ormType:                      item.ormType,
                ormNature:                    item.ormNature,
                ormPlace:                     item.ormPlace,
                ormStatus:                    item.ormStatus,
                ormDate:                      normalizeDate(item.ormDate),
                approvedAmount:               item.approvedAmount               ?? null,
                requestedAmount:              item.requestedAmount              ?? null,
                driverComments:               item.driverComments               ?? null,
                remarks:                      item.remarks                      ?? null,
                fleetSupervisorRemarks:       item.fleetSupervisorRemarks       ?? null,
                maintenanceSupervisorRemarks: item.maintenanceSupervisorRemarks ?? null,
                verificationDate:             normalizeDate(item.verificationDate),
                verifiedBy:                   item.verifiedBy                   ?? null,
                verificationRemarks:          item.verificationRemarks          ?? null,
                maintenanceSupervisorName:    item.maintenanceSupervisorName    ?? null,
            };
        });
};

const normalizeToolVerifications = (items = [], defaultContext = {}) => {
    if (items === undefined || items === null) return [];
    if (!Array.isArray(items)) {
        throw AppError.badRequest("toolVerifications must be an array");
    }

    return items
        .filter((item) => item && Object.keys(item).length)
        .map((item, index) => {
            if (!item.itemId) throw AppError.badRequest(`toolVerifications[${index}].itemId is required`);

            const isVerified = Boolean(item.isVerified);
            const verifiedAt = isVerified
                ? (normalizeDate(item.verifiedAt) || normalizeDate(item.verificationDate) || new Date())
                : (item.verifiedAt ? normalizeDate(item.verifiedAt) : null);

            return {
                ...(item.id ? { id: item.id } : {}),
                vehicleToolId: item.vehicleToolId || null,
                vehicleId: item.vehicleId || defaultContext.vehicleId,
                itemId: item.itemId,
                itemGroupId: item.itemGroupId || null,
                itemSubGroupId: item.itemSubGroupId || null,
                serialNo: item.serialNo || null,
                isVerified,
                verificationStatus: item.verificationStatus || "Present",
                verifiedAt,
                remarks: item.remarks || null,
                _verifiedById: item.verifiedById || defaultContext.createdById || null,
                _verifiedBy: item.verifiedBy || defaultContext.createdBy || null,
                _clientId: item.clientId || defaultContext.clientId,
                _companyId: item.companyId || defaultContext.companyId || null,
            };
        });
};

const toJobsheetToolRow = (item) => {
    const isVerified = Boolean(item.isVerified);
    const parsedQty = item.currentQty !== undefined && item.currentQty !== null && item.currentQty !== ""
        ? Number(item.currentQty)
        : 0;
    const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 0;

    const rawIssueQty = item.qty !== undefined && item.qty !== null && item.qty !== ""
        ? item.qty
        : item.issueQty;
    const parsedIssueQty = rawIssueQty !== undefined && rawIssueQty !== null && rawIssueQty !== ""
        ? Number(rawIssueQty)
        : 0;
    const issueQty = Number.isFinite(parsedIssueQty) && parsedIssueQty >= 0 ? parsedIssueQty : 0;

    return {
        ...(item.id ? { id: item.id } : {}),
        itemId: item.itemId,
        itemGroupId: item.itemGroupId || null,
        itemSubGroupId: item.itemSubGroupId || null,
        serialNo: item.serialNo || null,
        quantity,
        issueQty,
        isVerified,
        verificationStatus: item.verificationStatus || "Present",
        verifiedAt: isVerified
            ? (normalizeDate(item.verifiedAt) || new Date())
            : (item.verifiedAt ? normalizeDate(item.verifiedAt) : null),
        remarks: item.remarks || null,
    };
};

const syncVehicleToolStatuses = async (tx, tools = [], context = {}) => {
    const historyRows = [];
    const vehicleId = context.vehicleId;

    const vehicleIds = [...new Set(tools.map((v) => vehicleId || v.vehicleId).filter(Boolean))];
    const existingVehicleTools = vehicleIds.length
        ? await tx.FLT_Vehicle_Tool.findMany({
            where: {
                vehicleId: { in: vehicleIds },
                ...(context.clientId ? { clientId: context.clientId } : {}),
            },
            orderBy: { createdAt: "desc" },
        })
        : [];

    for (const v of tools) {
        if (!v.vehicleToolId && !v.itemId) continue;

        // isVerified false hone par vehicle tool status update nahi hoga
        if (!v.isVerified) continue;

        let targetToolId = v.vehicleToolId || null;
        const currentVehicleId = vehicleId || v.vehicleId;

        // If direct vehicleToolId was not provided, look up the tool in-memory by vehicleId, itemId and serialNo
        if (!targetToolId && currentVehicleId && v.itemId) {
            const matchingTool = existingVehicleTools.find(
                (t) =>
                    t.vehicleId === currentVehicleId &&
                    t.itemId === v.itemId &&
                    (!v.serialNo || t.serialNo === v.serialNo)
            );
            if (matchingTool) {
                targetToolId = matchingTool.id;
            }
        }

        // Determine tool status based on verificationStatus
        let toolStatus = "Active";
        const statusLower = String(v.verificationStatus || "").toLowerCase();
        if (statusLower === "missing") {
            toolStatus = "Missing";
        } else if (statusLower === "damaged") {
            toolStatus = "Damaged";
        } else if (statusLower === "replaced") {
            toolStatus = "Replaced";
        } else if (statusLower === "returned") {
            toolStatus = "Returned";
        } else if (statusLower === "present" || statusLower === "active") {
            toolStatus = "Active";
        } else if (v.verificationStatus) {
            toolStatus = v.verificationStatus;
        }

        if (targetToolId) {
            await tx.FLT_Vehicle_Tool.update({
                where: { id: targetToolId },
                data: {
                    status: toolStatus,
                    updateAt: new Date(),
                    ...(context.verifiedBy || v.verifiedBy || context.createdBy ? {
                        updateBy: context.verifiedBy || v.verifiedBy || context.createdBy,
                    } : {}),
                },
            });
        }

        const parsedQty = v.quantity !== undefined && v.quantity !== null && v.quantity !== ""
            ? Number(v.quantity)
            : (v.currentQty !== undefined && v.currentQty !== null && v.currentQty !== "" ? Number(v.currentQty) : 0);
        const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 0;

        const rawIssueQty = v.issueQty !== undefined && v.issueQty !== null && v.issueQty !== ""
            ? v.issueQty
            : v.qty;
        const parsedIssueQty = rawIssueQty !== undefined && rawIssueQty !== null && rawIssueQty !== ""
            ? Number(rawIssueQty)
            : 0;
        const issueQty = Number.isFinite(parsedIssueQty) && parsedIssueQty >= 0 ? parsedIssueQty : 0;

        const historyRow = {
            vehicleToolId: targetToolId || v.vehicleToolId || null,
            jobSheetId: context.jobSheetId || v.jobSheetId || null,
            vehicleId: currentVehicleId,
            itemId: v.itemId,
            serialNo: v.serialNo || null,
            quantity,
            issueQty,
            isVerified: true,
            verificationStatus: v.verificationStatus || (toolStatus === "Active" ? "Present" : toolStatus),
            verifiedById: context.createdById || v.verifiedById || null,
            verifiedBy: context.createdBy || v.verifiedBy || null,
            verifiedAt: v.verifiedAt || new Date(),
            remarks: v.remarks || null,
            clientId: context.clientId || v.clientId,
            companyId: context.companyId || v.companyId || null,
            createdBy: context.createdBy || null,
            createdById: context.createdById || null,
            createdByRole: context.createdByRole || null,
        };

        historyRows.push(historyRow);
    }

    if (historyRows.length) {
        await batchInsertSafe(tx, "FLT_Tool_Verification_History", historyRows);
    }
};

const createMaterialAgainstJobSheet = async (tx, jobSheetId) => {
    const jobSheet = await tx.FLT_JobSheet_Header.findUnique({
        where: { id: jobSheetId },
        select: {
            id: true,
            storeId: true,
            clientId: true,
            companyId: true,
            createdById: true,
            createdBy: true,
            createdByRole: true,
            updateBy: true,
        },
    });

    if (!jobSheet) {
        throw AppError.notFound("JobSheet not found");
    }

    // 1. Fetch all approved material requirements
    const materialRequirements = await tx.FLT_Jobsheet_Material_Requirement.findMany({
        where: { jobSheetId },
    });

    if (!materialRequirements.length) return;

    const materialStatuses = await fetchMaterialStatuses(tx);

    // 2. Delete only unissued entries for the JobSheet to avoid deleting already-issued records
    await tx.FLT_Material_Against_Jobsheet.deleteMany({
        where: { jobSheetId, issuedQty: 0 },
    });

    // 3. Find which material requirements are already issued so we don't recreate or overwrite them
    const existingIssuedRows = await tx.FLT_Material_Against_Jobsheet.findMany({
        where: { jobSheetId, issuedQty: { gt: 0 } },
        select: { materialRequestId: true },
    });
    const issuedRequirementIds = new Set(existingIssuedRows.map((r) => r.materialRequestId).filter(Boolean));

    const pendingRequirements = materialRequirements.filter(
        (mr) => Number(mr.approvedQty) > 0 && !issuedRequirementIds.has(mr.id)
    );

    if (!pendingRequirements.length) return;

    // 4. Batch fetch lots for all material items
    const itemIds = [...new Set(pendingRequirements.map((mr) => mr.itemId).filter(Boolean))];
    const allLots = itemIds.length ? await tx.INV_OnHand_Lot.findMany({
        where: {
            itemId: { in: itemIds },
            storeId: jobSheet.storeId,
            qty: { gt: 0 },
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, itemId: true, qty: true, rate: true, lotNo: true },
    }) : [];

    const lotsByItem = new Map();
    for (const lot of allLots) {
        if (!lotsByItem.has(lot.itemId)) lotsByItem.set(lot.itemId, []);
        lotsByItem.get(lot.itemId).push(lot);
    }

    const entries = pendingRequirements.map((mr) => {
        const itemLots = lotsByItem.get(mr.itemId) || [];
        const result = jobSheetRepository.calculateFIFOAmount(itemLots, mr.approvedQty);
        const estimatedAmount = result.totalAmount;

        return {
            jobSheetId: mr.jobSheetId,
            materialRequestId: mr.id,
            lineNo: mr.lineNo,
            storeId: jobSheet.storeId,
            itemGroupId: mr.itemGroupId,
            itemSubGroupId: mr.itemSubGroupId ?? null,
            itemId: mr.itemId,
            itemDescription: mr.itemDescription || null,
            statusId: materialStatuses.Pending,
            stockStatusId: mr.stockStatusId || null,
            inventoryStatusId: mr.inventoryStatusId || null,
            requiredQty: mr.requiredQty,
            approvedQty: mr.approvedQty,
            stockQty: 0,
            issuedQty: 0,
            balanceQty: mr.approvedQty,
            issueQty: 0,
            totalAmount: estimatedAmount,  
            remarks: mr.remarks ?? null,
            clientId: jobSheet.clientId,
            companyId: jobSheet.companyId ?? null,
            createdById: jobSheet.createdById,
            createdBy: jobSheet.createdBy,
            createdByRole: jobSheet.createdByRole,
        };
    });

    await tx.FLT_Material_Against_Jobsheet.createMany({ data: entries });
};

async function isTyreJobSheetAutoEnabled(tx, { clientId, companyId }) {
    try {
        const clientNum = Number(clientId) || clientId;
        const compId = companyId || null;

        const val = await getEffectiveParameterValue({
            clientId: clientNum,
            companyId: compId,
            moduleName: "Fleet Maintenance",
            subModuleName: "JobSheet Management",
            componentName: "Tyre JobSheet",
            parameterName: "TYRE-JOBSHEET-AUTO",
        });

        if (val !== null && val !== undefined) {
            return String(val).trim().toLowerCase() === "true";
        }

        const prismaClient = tx || prisma;
        const config = await prismaClient.MST_CFG_ProcessLevel.findFirst({
            where: {
                parameterName: "TYRE-JOBSHEET-AUTO",
                deletedAt: null,
                isActive: true,
                OR: [
                    { clientId: clientNum, ...(compId ? { companyId: compId } : {}) },
                    { clientId: clientNum, companyId: null },
                    { isTemplate: true },
                ],
            },
            orderBy: [{ isTemplate: "asc" }, { createdAt: "desc" }],
            select: { parameterValue: true },
        });

        if (config && config.parameterValue !== null && config.parameterValue !== undefined) {
            return String(config.parameterValue).trim().toLowerCase() === "true";
        }
    } catch (e) {
        // Safe fallback if configuration reading fails
    }
    return false;
}

const createTyreJobSheetAgainstVehicle = async (tx, { existing, result }) => {
    const isAutoEnabled = await isTyreJobSheetAutoEnabled(tx, {
        clientId: result?.clientId || existing?.clientId,
        companyId: result?.companyId || existing?.companyId,
    });

    if (!isAutoEnabled) {
        return null;
    }

    if (!result?.jobSheetNumber) {
        return null;
    }

    const existingTyreJobSheet = await tx.FLT_Tyre_JobSheet_Header.findFirst({
        where: {
            tyrejobSheetNumber: result.jobSheetNumber,
        },
    });

    if (existingTyreJobSheet) {
        return existingTyreJobSheet;
    }

    const tyres = await tx.MST_FLT_Tyre_Master.findMany({
        where: {
            currentVehicleId: result.vehicleId,
            deleted: false,
            clientId: existing.clientId,
            companyId: existing.companyId,
        },
        include: {
            tyreType: { select: { codeValue: true } },
            inventoryStatus: { select: { nameCode: true } },
        },
    });

    if (!tyres.length) return null;

    const draftStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TyreJobSheetStatus",
            codeValue: "Draft",
            deleted: false,
        },
        select: { id: true },
    });

    if (!draftStatus) {
        throw AppError.notFound("Draft TyreJobSheet status not found");
    }

    const tyreJobSheetHeader = await tx.FLT_Tyre_JobSheet_Header.create({
        data: {
            tyrejobSheetNumber: result.jobSheetNumber,
            locationId: existing.locationId,
            locationName: existing.locationName,
            vehicleId: result.vehicleId,
            vehicleNumber: existing.vehicleNumber,
            driverId: existing.driverId || null,
            driverName: existing.driverName || null,
            driverMobile: existing.driverMobile || null,
            vehicleInDate: existing.vehicleInDate,
            vehicleOutDate: existing.vehicleOutDate,
            prevKmReading: existing.prevKmReading,
            addKmRun: existing.addKmRun,
            kmReading: existing.kmReading,
            kmRun: existing.kmRun,
            statusId: draftStatus.id,
            storeId: existing.storeId || null,
            expectedCompletionDate: existing.expectedCompletionDate || null,
            actualCompletionDate: existing.actualCompletionDate || null,
            tyreSupervisorId: existing.tyreSupervisorId || null,
            lastJobSheetNo: existing.lastJobSheetNo || null,
            totalTyres: tyres.length,
            modelName: existing.modelName || null,
            submit: false,
            clientId: existing.clientId,
            companyId: existing.companyId,
            createdById: existing.createdById,
            createdBy: existing.createdBy,
            createdByRole:  existing.createdByRole,
        },
    });

    const tyreDetailRows = tyres.map((tyre) => ({
        tyreJobSheetHeaderId: tyreJobSheetHeader.id,
        tyreId: tyre.id,
        tyreNumber: tyre.tyreNumber,
        make: tyre.make,
        model: tyre.model,
        size: tyre.size,
        tyreType: tyre.tyreType?.codeValue || null,
        stepney: tyre.stepney,
        old: false,
        life: tyre.life,
        lastWheelPositionId: tyre.wheelPositionId || null,
        lastWPDate: null,
        lastPSI: tyre.psi,
        lastNSD: tyre.currentDepth ?? 0,
        currentWheelPositionId: null,
        currentWPDate: null,
        currentPSI: null,
        currentNSD: null,
        prevKmRun: tyre.currentKms,
        totalKmRun: tyre.totalKms,
        inventoryStatus: tyre.inventoryStatus?.nameCode || null,
        createdBy: existing.createdBy,
    }));

    await batchInsertSafe(tx, "FLT_Tyre_Detail", tyreDetailRows);

    return tyreJobSheetHeader;
};

const syncTyreJobSheetBasicInfo = async (tx, { existing, result }) => {

    if (!result.vehicleId) return;

    const tyreJobSheet = await tx.FLT_Tyre_JobSheet_Header.findFirst({
        where: {
            vehicleId: result.vehicleId,
            tyrejobSheetNumber: result.jobSheetNumber,
        },
        select: {
            id: true,
            status: { select: { codeValue: true } },
        },
    });

    if (!tyreJobSheet) return;

    await tx.FLT_Tyre_JobSheet_Header.update({
        where: { id: tyreJobSheet.id },
        data: {
            locationId: result.locationId,
            locationName: result.locationName,
            vehicleNumber: result.vehicleNumber,
            driverId: result.driverId || null,
            driverName: result.driverName || null,
            driverMobile: result.driverMobile || null,
            vehicleInDate: result.vehicleInDate,
            vehicleOutDate: result.vehicleOutDate || null,
            prevKmReading: result.prevKmReading,
            addKmRun: result.addKmRun || null,
            kmReading: result.kmReading,
            kmRun: result.kmRun || null,
            lastJobSheetNo: result.lastJobSheetNo || null,
            totalTyres: result.totalTyres || null,
            storeId: result.storeId || null,
            expectedCompletionDate: result.expectedCompletionDate || null,
            tyreSupervisorId: result.tyreSupervisorId || null,
            modelName: result.modelName || null,
            updateAt: new Date(),
            updateBy: result.updateBy || null,
        },
    });
};

const closeTyreJobSheetForVehicle = async (tx, jobSheet) => {
    if (!jobSheet.vehicleId) return;

    const tyreJobSheet = await tx.FLT_Tyre_JobSheet_Header.findFirst({
        where: {
            vehicleId: jobSheet.vehicleId,
            tyrejobSheetNumber: jobSheet.jobSheetNumber,
        },
        select: {
            id: true,
            status: { select: { codeValue: true } },
        },
    });

    if (!tyreJobSheet) return;

    if (tyreJobSheet.status?.codeValue === "Closed") return;

    if (tyreJobSheet.status?.codeValue !== "Submitted") {
        throw AppError.badRequest(
            "Cannot close Tyre Job Sheet. Please ensure the Tyre Job Sheet is 'Submitted' before closing."
        );
    }

    const tyreClosedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TyreJobSheetStatus",
            codeValue: "Closed",
            deleted: false,
        },
        select: { id: true },
    });

    if (!tyreClosedStatus) {
        throw AppError.notFound("Closed status not found for TyreJobSheet");
    }

    await tx.FLT_Tyre_JobSheet_Header.update({
        where: { id: tyreJobSheet.id },
        data: {
            statusId: tyreClosedStatus.id,
            actualCompletionDate: new Date(),
            updateAt: new Date(),
        },
    });
};

const syncJobSheetMaterialRequestOnSubmit = async ({
    tx,
    jobSheetId,
    vehicleId,
    existing,
    body,
    approvalMaterials,
}) => {
    if (!approvalMaterials || !approvalMaterials.length) return null;

    let storeId = existing.storeId || body.storeId || null;
    if (!storeId && existing.locationId) {
        const defaultStore = await tx.MST_INV_Store.findFirst({
            where: {
                branchId: existing.locationId,
                clientId: existing.clientId,
                deleted: false,
            },
            select: { id: true },
        });
        if (defaultStore) {
            storeId = defaultStore.id;
        }
    }

    const existingMR = await tx.INV_Material_Request.findFirst({
        where: { jobSheetId },
        include: {
            materialRequestDetails: true,
            status: { select: { codeValue: true } },
        },
    });

    const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "MaterialRequestStatus", codeValue: "Submitted" },
    });
    if (!submittedStatus) {
        throw AppError.notFound("MaterialRequestStatus 'Submitted' general code not found");
    }

    const defaultStockStatus = await tx.MST_GBL_Stock_Status.findFirst({
        where: {
            OR: [
                { status: { equals: "Available", mode: "insensitive" } },
                { code: { equals: "AVL", mode: "insensitive" } },
            ],
            deleted: false,
        },
    });
    if (!defaultStockStatus) {
        throw AppError.notFound("Stock status 'Available' not found");
    }

    const defaultInventoryStatus = await tx.MST_GBL_Inventory_Status.findFirst({
        where: {
            OR: [
                { status: { equals: "New", mode: "insensitive" } },
                { code: { equals: "NEW", mode: "insensitive" } },
            ],
            deleted: false,
        },
    });
    if (!defaultInventoryStatus) {
        throw AppError.notFound("Inventory status 'New' not found");
    }

    // Batch fetch item masters to avoid N+1 queries in loops
    const uniqueItemIds = [...new Set(approvalMaterials.map((m) => m.itemId).filter(Boolean))];
    const dbItems = uniqueItemIds.length
        ? await tx.MST_INV_Item.findMany({
            where: { id: { in: uniqueItemIds } },
            select: { id: true, itemGroupId: true, itemSubGroupId: true, itemName: true, uom: true },
        })
        : [];
    const dbItemMap = new Map(dbItems.map((i) => [i.id, i]));

    let targetMR;

    if (existingMR && existingMR.status?.codeValue !== "Completed") {
        const existingDetails = await tx.INV_Material_Request_Detail.findMany({
            where: { materialRequestId: existingMR.id },
        });

        const processedDetailIds = new Set();

        for (const item of approvalMaterials) {
            const dbItem = dbItemMap.get(item.itemId);
            const itemGroupId = item.itemGroupId || dbItem?.itemGroupId || null;
            const itemSubGroupId = item.itemSubGroupId || dbItem?.itemSubGroupId || null;
            const itemName = item.itemName || dbItem?.itemName || null;
            const uom = item.uom || dbItem?.uom || "NOS";
            const reqQty = Number(item.requiredQty) || 1;

            let detailRec = null;
            if (item.mrDetailId) {
                detailRec = existingDetails.find(d => d.id === item.mrDetailId);
            }

            if (!detailRec) {
                // Match unlinked unissued MR detail for same item if available
                detailRec = existingDetails.find(d =>
                    !processedDetailIds.has(d.id) &&
                    d.itemId === item.itemId &&
                    (d.itemSubGroupId === itemSubGroupId || !itemSubGroupId) &&
                    Number(d.issuedQty) === 0
                );
            }

            if (!detailRec) {
                // Match unlinked detail for same item even if issued (preserves link if mrDetailId was not stored)
                detailRec = existingDetails.find(d =>
                    !processedDetailIds.has(d.id) &&
                    d.itemId === item.itemId &&
                    (d.itemSubGroupId === itemSubGroupId || !itemSubGroupId)
                );
            }

            if (detailRec) {
                processedDetailIds.add(detailRec.id);

                if (Number(detailRec.issuedQty) > 0 || detailRec.isIssued) {
                    if (reqQty !== Number(detailRec.requestedQty)) {
                        throw AppError.badRequest(
                            `Material item '${detailRec.itemName || detailRec.itemId}' is already issued from store. Modification of issued items is not allowed. Please add a new row for additional quantity.`
                        );
                    }
                } else {
                    detailRec = await tx.INV_Material_Request_Detail.update({
                        where: { id: detailRec.id },
                        data: {
                            requestedQty: reqQty,
                            balanceQty: reqQty,
                            uom: item.uom || detailRec.uom || uom,
                            remarks: item.remarks || detailRec.remarks || null,
                        },
                    });
                }
            } else {
                // Create a brand new detail row (supports duplicate items when previous items are issued)
                detailRec = await tx.INV_Material_Request_Detail.create({
                    data: {
                        materialRequestId: existingMR.id,
                        itemId: item.itemId,
                        itemName: itemName || null,
                        itemGroupId: itemGroupId,
                        itemSubGroupId: itemSubGroupId,
                        requestedQty: reqQty,
                        approvedQty: 0,
                        issuedQty: 0,
                        consumedQty: 0,
                        returnedQty: 0,
                        balanceQty: reqQty,
                        isIssued: false,
                        totalAmount: 0,
                        stockStatusId: defaultStockStatus.id,
                        inventoryStatusId: defaultInventoryStatus.id,
                        uom,
                        remarks: item.remarks || null,
                    },
                });
                processedDetailIds.add(detailRec.id);
            }

            await tx.FLT_Jobsheet_Material_Requirement.update({
                where: { id: item.id },
                data: {
                    materialRequestId: existingMR.id,
                    mrNumber: existingMR.mrNumber,
                    mrDetailId: detailRec.id,
                },
            });
        }

        // Delete unreferenced unissued details, throw if issued details were removed
        for (const detail of existingDetails) {
            if (!processedDetailIds.has(detail.id)) {
                // Verify if this detail is still associated with any active requirement on the JobSheet
                const isStillReferencedInJS = await tx.FLT_Jobsheet_Material_Requirement.findFirst({
                    where: {
                        jobSheetId,
                        OR: [
                            { mrDetailId: detail.id },
                            { itemId: detail.itemId },
                        ],
                    },
                });

                if (isStillReferencedInJS) {
                    processedDetailIds.add(detail.id);
                    continue;
                }

                if (Number(detail.issuedQty) > 0 || detail.isIssued) {
                    throw AppError.badRequest(
                        `Material item '${detail.itemName || detail.itemId}' has already been issued from store (Issued Qty: ${detail.issuedQty}) and cannot be removed.`
                    );
                } else {
                    await tx.INV_Material_Request_Detail.delete({
                        where: { id: detail.id },
                    });
                }
            }
        }

        await tx.INV_Material_Request.update({
            where: { id: existingMR.id },
            data: {
                statusId: submittedStatus.id,
                submit: true,
                vehicleId: vehicleId || existing.vehicleId || null,
                storeId: storeId || existingMR.storeId || null,
                updateAt: new Date(),
                updateBy: body.updateBy || body.createdBy || existing.createdBy,
            },
        });
        targetMR = existingMR;
    } else if (!existingMR) {
        const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
            where: { codeType: "DocumentType", codeValue: "MaterialRequest" },
        });
        if (!prefixType) {
            throw AppError.notFound("Prefix type for Material Request not found");
        }

        const mrNumber = await CommonUtility.generatePrefixNumber({
            typeId: prefixType.id,
            branchId: existing.locationId,
            clientId: existing.clientId,
            companyId: existing.companyId,
            tx,
        });

        const createdMR = await tx.INV_Material_Request.create({
            data: {
                mrNumber,
                requestType: "JOBSHEET",
                jobSheetId,
                vehicleId: vehicleId || existing.vehicleId || null,
                storeId,
                branchId: existing.locationId,
                clientId: existing.clientId,
                companyId: existing.companyId,
                createdById: body.createdById || existing.createdById,
                createdByRole: body.createdByRole || existing.createdByRole,
                createdBy: body.createdBy || existing.createdBy,
                submit: true,
                statusId: submittedStatus.id,
            },
        });

        for (const item of approvalMaterials) {
            const dbItem = dbItemMap.get(item.itemId);
            const itemGroupId = item.itemGroupId || dbItem?.itemGroupId || null;
            const itemSubGroupId = item.itemSubGroupId || dbItem?.itemSubGroupId || null;
            const itemName = item.itemName || dbItem?.itemName || null;
            const uom = item.uom || dbItem?.uom || "NOS";
            const reqQty = Number(item.requiredQty) || 1;

            const detail = await tx.INV_Material_Request_Detail.create({
                data: {
                    materialRequestId: createdMR.id,
                    itemId: item.itemId,
                    itemName: itemName || null,
                    itemGroupId: itemGroupId,
                    itemSubGroupId: itemSubGroupId,
                    requestedQty: reqQty,
                    approvedQty: 0,
                    issuedQty: 0,
                    consumedQty: 0,
                    returnedQty: 0,
                    balanceQty: reqQty,
                    isIssued: false,
                    totalAmount: 0,
                    stockStatusId: defaultStockStatus.id,
                    inventoryStatusId: defaultInventoryStatus.id,
                    uom,
                    remarks: item.remarks || null,
                },
            });

            await tx.FLT_Jobsheet_Material_Requirement.update({
                where: { id: item.id },
                data: {
                    materialRequestId: createdMR.id,
                    mrNumber: createdMR.mrNumber,
                    mrDetailId: detail.id,
                },
            });
        }

        targetMR = createdMR;
    }

    if (targetMR?.id) {
        await mrService.recalculateMrHeaderQuantities(tx, targetMR.id);
    }

    return targetMR;
};

const handleJobSheetSubmission = async ({
    tx,
    body,
    existing,
    result,
    id,
}) => {

    if (!body.submit) {
        return null;
    }

    const allMaterials = await tx.FLT_Jobsheet_Material_Requirement.findMany({
        where: {
            jobSheetId: id,
        },
    });

    const activeMaterials = allMaterials.filter(
        (item) => Number(item.requiredQty) > 0
    );

    const materialsNeedingApproval = activeMaterials.filter(
        (item) => (
            item.status === "Created" ||
            item.status === "Rejected" ||
            (item.status === "Pending" && Number(item.approvedQty) === 0)
        )
    );

    let approvalFlow = null;

    if (materialsNeedingApproval.length > 0) {
        await tx.MA_WF_Approval.updateMany({
            where: {
                jobSheetId: id,
                status: 'Pending',
            },
            data: {
                status: 'Rejected',
                rejectedBy: body.createdBy || existing.createdBy || null,
                rejectedById: body.createdById || existing.createdById || null,
                rejectedAt: new Date(),
                remarks: 'Superseded by resubmission',
            },
        });

        await tx.FLT_Jobsheet_Material_Requirement.updateMany({
            where: {
                jobSheetId: id,
                id: { in: materialsNeedingApproval.map(m => m.id) },
            },
            data: { status: "Pending" },
        });

        await syncJobSheetMaterialRequestOnSubmit({
            tx,
            jobSheetId: id,
            vehicleId: result?.vehicleId || existing.vehicleId,
            existing,
            body,
            approvalMaterials: activeMaterials,
        });

        approvalFlow =
            await CommonUtility.generateApprovalFlow({
                documentTypeName: "JobSheet",
                documentDate: new Date(),
                amount: 0,
                documentId: id,
                clientId: existing.clientId,
                createdById: existing.createdById,
                createdByRole: existing.createdByRole,
                companyId: existing.companyId,
                branchId: existing.locationId,
                tx,
            });
    }

    // Vehicle Status
    if (result.vehicleId) {

        const maintenanceStatus =
            await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: "VehicleStatus",
                    codeValue: "Maintenance",
                    deleted: false,
                },
                select: {
                    id: true,
                    codeValue: true,
                },
            });

        if (maintenanceStatus) {

            const vehicle =
                await tx.MST_FLT_Vehicle.findUnique({
                    where: {
                        id: result.vehicleId,
                    },
                    select: {
                        vehicleStatus: {
                            select: {
                                codeValue: true,
                            },
                        },
                    },
                });

            if (
                vehicle?.vehicleStatus?.codeValue !==
                maintenanceStatus.codeValue
            ) {

                await tx.MST_FLT_Vehicle.update({
                    where: {
                        id: result.vehicleId,
                    },
                    data: {
                        vehicleStatusId:
                            maintenanceStatus.id,
                    },
                });

                await CommonUtility.logVehicleEvent(tx, {
                    vehicleId: result.vehicleId,
                    jobSheetId: result.id,
                    oldStatus:
                        vehicle?.vehicleStatus?.codeValue,
                    newStatus:
                        maintenanceStatus.codeValue,
                    remarks:
                        "Vehicle sent for maintenance",
                    createdBy:
                        body.createdBy ||
                        existing.createdBy,
                    documentType: "JobSheet",
                    documentNumber:
                        result.jobSheetNumber,
                });
            }
        }
    }

    if (result.vehicleId) {
        const isAutoEnabled = await isTyreJobSheetAutoEnabled(tx, {
            clientId: result.clientId || existing.clientId,
            companyId: result.companyId || existing.companyId,
        });

        if (isAutoEnabled) {
            await createTyreJobSheetAgainstVehicle(tx, { existing, result });
        }
    }

    return approvalFlow;
};

const fetchMaterialStatuses = async (tx) => {
    const statuses = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: "MaterialAgainstJSStatus",
            codeValue: { in: ["Pending", "Partially Issued", "Issued", "Returned", "Return Pending", "Completed"] },
        },
        select: { id: true, codeValue: true },
    });

    const statusMap = Object.fromEntries(statuses.map(s => [s.codeValue, s.id]));

    if (!statusMap.Pending)   throw AppError.notFound("Pending status not found");
    if (!statusMap["Partially Issued"])   throw AppError.notFound("Partially Issued status not found");
    if (!statusMap.Issued)    throw AppError.notFound("Issued status not found");

    const returnStatus = statusMap["Return Pending"] || statusMap.Returned;
    if (!returnStatus)  throw AppError.notFound("Return Pending / Returned status not found");
    if (!statusMap.Completed) throw AppError.notFound("Completed status not found");

    return {
        ...statusMap,
        Returned: statusMap.Returned || returnStatus,
        "Return Pending": statusMap["Return Pending"] || returnStatus,
    };
};

const applyMaterialConsumption = async (tx, { jobSheetId, materials = [], updateBy }) => {
    const rawMaterials = Array.isArray(materials)
        ? materials
        : (materials && typeof materials === "object" ? [materials] : []);

    const validMaterials = rawMaterials.filter((x) => x && (x.materialAgainstJsId || x.id || x.materialRequestId || x.mrDetailId || x.itemId));
    if (!validMaterials.length) return [];

    const allIds = [...new Set(validMaterials.flatMap(m => [m.materialAgainstJsId, m.id, m.materialRequestId, m.mrDetailId, m.itemId]).filter(Boolean))];

    const existingRecords = await tx.FLT_Material_Against_Jobsheet.findMany({
        where: {
            ...(jobSheetId ? { jobSheetId } : {}),
            OR: [
                { id: { in: allIds } },
                { materialRequestId: { in: allIds } },
                { itemId: { in: allIds } },
                { materialRequest: { mrDetailId: { in: allIds } } },
            ],
        },
        include: {
            materialRequest: {
                select: {
                    id: true,
                    mrDetailId: true,
                    materialRequestId: true,
                },
            },
        },
    });

    const recordMap = new Map();
    for (const rec of existingRecords) {
        if (rec.id) recordMap.set(rec.id, rec);
        if (rec.materialRequestId) recordMap.set(rec.materialRequestId, rec);
        if (rec.itemId) recordMap.set(rec.itemId, rec);
        if (rec.materialRequest?.mrDetailId) recordMap.set(rec.materialRequest.mrDetailId, rec);
    }

    const materialStatuses = await fetchMaterialStatuses(tx);
    const updatedRecords = [];
    const affectedMrIds = new Set();

    for (const m of validMaterials) {
        const candidateKeys = [
            m.materialAgainstJsId,
            m.id,
            m.materialRequestId,
            m.mrDetailId,
            m.itemId,
        ].filter(Boolean);

        let record = null;
        for (const k of candidateKeys) {
            if (recordMap.has(k)) {
                record = recordMap.get(k);
                break;
            }
        }

        const rawQty = m.consumeQty !== undefined
            ? m.consumeQty
            : (m.consumedQty !== undefined ? m.consumedQty : null);

        const qty = (rawQty !== undefined && rawQty !== null && rawQty !== "") ? Number(rawQty) : null;

        if (qty !== null && (Number.isNaN(qty) || qty < 0)) {
            throw AppError.badRequest("Consumed Qty cannot be negative");
        }

        if (!record) {
            // Material item was not issued from store for this JobSheet: skip consumption for it silently
            continue;
        }

        const issuedQty = Number(record.issuedQty || 0);
        if (issuedQty <= 0) {
            // Item has 0 issued quantity: skip silently
            continue;
        }

        const alreadyReturned = Number(record.returnedQty || 0);
        const remainingIssued = Math.max(0, issuedQty - alreadyReturned);

        const finalQty = qty !== null ? qty : (Number(record.consumedQty) > 0 ? Number(record.consumedQty) : remainingIssued);

        if (finalQty > remainingIssued) {
            throw AppError.badRequest(`Consumed Qty (${finalQty}) cannot exceed remaining issued quantity (${remainingIssued})`);
        }

        const totalConsumed = finalQty;
        const toBeReturned = Math.max(0, remainingIssued - totalConsumed);

        const statusId = toBeReturned > 0
            ? (materialStatuses["Return Pending"] || materialStatuses.Returned)
            : materialStatuses.Completed;

        const updated = await jobSheetRepository.updateMaterialAgainstJobSheet(
            tx,
            record.id,
            {
                consumedQty: totalConsumed,
                toBeReturnedQty: toBeReturned,
                isReturned: toBeReturned === 0 && (alreadyReturned > 0 || totalConsumed === issuedQty),
                statusId,
                updateAt: new Date(),
                updateBy: updateBy || null,
            }
        );

        if (record.materialRequest?.mrDetailId) {
            await tx.INV_Material_Request_Detail.update({
                where: { id: record.materialRequest.mrDetailId },
                data: { consumedQty: totalConsumed },
            });
            if (record.materialRequest.materialRequestId) {
                affectedMrIds.add(record.materialRequest.materialRequestId);
            }
        }

        if (record.materialRequest?.id) {
            await tx.FLT_Jobsheet_Material_Requirement.update({
                where: { id: record.materialRequest.id },
                data: { consumedQty: totalConsumed },
            });
        } else if (record.materialRequest?.mrDetailId) {
            await tx.FLT_Jobsheet_Material_Requirement.updateMany({
                where: { mrDetailId: record.materialRequest.mrDetailId },
                data: { consumedQty: totalConsumed },
            });
        }

        updatedRecords.push({
            ...updated,
            consumeQty: totalConsumed,
            consumedQty: totalConsumed,
            returnQty: toBeReturned,
            toBeReturnedQty: toBeReturned,
        });
    }

    for (const mrId of affectedMrIds) {
        await mrService.recalculateMrHeaderQuantities(tx, mrId, "CONSUME");
    }

    return updatedRecords;
};

jobSheetService.searchWorkItems = async (body) => {
    const { page = 1, limit = 50, filters = {}, include = {}, sortOrder = "desc", select = {} } = body;

    const skip = (Number(page) - 1) * Number(limit);

    const where = {
        ...(filters.jobSheetId ? { jobSheetId: filters.jobSheetId } : {}),
        ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
        ...(filters.workItemId ? { workItemId: filters.workItemId } : {}),
        ...(filters.vehicleNumber ? { vehicleNumber: filters.vehicleNumber } : {}),
    
        ...(filters.jobSheet
            ? {
                jobSheet: filters.jobSheet
            }
            : {}),
    };

    const [data, total] = await Promise.all([
        prisma.FLT_WorkItem_Against_Jobsheet.findMany({
            where,
            include: Object.keys(include).length ? include : undefined,
            select: Object.keys(select || {}).length ? select : undefined,
            orderBy: { currentDate: sortOrder },
            skip,
            take: Number(limit),
        }),
        prisma.FLT_WorkItem_Against_Jobsheet.count({ where }),
    ]);

    return {
        message: "Work items fetched successfully",
        data: { data, total, page, limit },
    };
};

jobSheetService.getPreventiveWorkItems = async (body = {}) => {
    try {
        const {
            vehicleId,
            runKm,
            currentKm,
            currentDate,
            clientId,
            companyId,
            excludeJobSheetId,
        } = body;

        if (!vehicleId) throw AppError.badRequest("vehicleId is required");

        const parsedRunKm = runKm !== undefined && runKm !== null ? Number(runKm) : null;
        if (parsedRunKm !== null && (Number.isNaN(parsedRunKm) || parsedRunKm < 0)) {
            throw AppError.badRequest("runKm must be a valid non-negative number");
        }

        const parsedCurrentKm = currentKm !== undefined && currentKm !== null ? Number(currentKm) : null;
        if (parsedCurrentKm !== null && (Number.isNaN(parsedCurrentKm) || parsedCurrentKm < 0)) {
            throw AppError.badRequest("currentKm must be a valid non-negative number");
        }

        if (parsedRunKm === null && parsedCurrentKm === null) {
            throw AppError.badRequest("Either runKm or currentKm is required");
        }

        const asOfDate = normalizeDate(currentDate) || new Date();

        const vehicle = await prisma.MST_FLT_Vehicle.findFirst({
            where: {
                id: vehicleId,
                ...(clientId !== undefined ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
            },
            select: {
                id: true,
                vehicleNumber: true,
                makeId: true,
                modelId: true,
                initialKm: true,
                initialKmDate: true,
                registrationDate: true,
                clientId: true,
                companyId: true,
            },
        });

        if (!vehicle) throw AppError.notFound("Vehicle not found");

        const scheduleHeaders = await prisma.MST_FLT_PM_Schedule_Header.findMany({
            where: {
                makeId: vehicle.makeId,
                clientId: vehicle.clientId,
                ...(vehicle.companyId ? { companyId: vehicle.companyId } : {}),
                deleted: false,
                OR: [
                    { modelId: vehicle.modelId },
                    { modelId: null },
                ],
            },
            include: {
                details: {
                    include: {
                        workGroup: true,
                        workItem: true,
                    },
                },
            },
        });

        const exactSchedule = scheduleHeaders.find((schedule) => schedule.modelId === vehicle.modelId);
        const fallbackSchedule = scheduleHeaders.find((schedule) => !schedule.modelId);
        const schedule = exactSchedule || fallbackSchedule || null;

        const previousJobSheet = await prisma.FLT_JobSheet_Header.findFirst({
            where: {
                vehicleId,
                clientId: vehicle.clientId,
                ...(vehicle.companyId ? { companyId: vehicle.companyId } : {}),
                ...(excludeJobSheetId ? { id: { not: excludeJobSheetId } } : {}),
                status: {
                    codeValue: { not: "Cancelled" },
                },
            },
            orderBy: [
                { vehicleInDate: "desc" },
                { createdAt: "desc" },
            ],
            select: {
                id: true,
                jobSheetNumber: true,
                vehicleInDate: true,
                kmReading: true,
                preventiveMaintenances: {
                    where: {
                        isRemoved: false,
                        NOT: { workStatus: "Completed" },
                    },
                    include: {
                        scheduleDetail: {
                            include: {
                                workGroup: true,
                                workItem: true,
                            },
                        },
                        workGroup: true,
                        workItem: true,
                    },
                    orderBy: { lineNo: "asc" },
                },
            },
        });

        const scheduleDetails = schedule?.details || [];

        const workItemIds = [
            ...new Set([
                ...scheduleDetails.map((item) => item.workItemId),
                ...(previousJobSheet?.preventiveMaintenances || []).map((item) => item.workItemId),
            ].filter(Boolean)),
        ];

        const lastCompletedWorks = workItemIds.length
            ? await prisma.FLT_WorkItem_Against_Jobsheet.findMany({
                where: {
                    vehicleId,
                    workItemId: { in: workItemIds },
                },
                orderBy: { currentDate: "desc" },
                select: {
                    workItemId: true,
                    currentDate: true,
                    kmReading: true,
                },
            })
            : [];

        const lastCompletedByWorkItem = new Map();
        for (const work of lastCompletedWorks) {
            if (!lastCompletedByWorkItem.has(work.workItemId)) {
                lastCompletedByWorkItem.set(work.workItemId, work);
            }
        }

        const rowsByKey = new Map();
        const effectiveCurrentKm = parsedCurrentKm ?? (
            previousJobSheet?.kmReading !== null && previousJobSheet?.kmReading !== undefined && parsedRunKm !== null
                ? Number(previousJobSheet.kmReading) + parsedRunKm
                : parsedRunKm
        );
        const fallbackBaseKm = vehicle.initialKm ?? 0;
        const fallbackBaseDate = vehicle.registrationDate || vehicle.initialKmDate || null;

        for (const detail of scheduleDetails) {
            const lastCompletedWork = lastCompletedByWorkItem.get(detail.workItemId);
            const lastDoneKm = lastCompletedWork?.kmReading ?? fallbackBaseKm;
            const lastDoneDate = lastCompletedWork?.currentDate || fallbackBaseDate;
            const kmSinceLastDone = effectiveCurrentKm !== null && effectiveCurrentKm !== undefined && lastDoneKm !== null && lastDoneKm !== undefined
                ? Number(effectiveCurrentKm) - Number(lastDoneKm)
                : null;
            const daysSinceLastDone = lastDoneDate ? differenceInCalendarDays(asOfDate, lastDoneDate) : null;
            const dueByRunKm = detail.everyRunKm !== null && detail.everyRunKm !== undefined
                ? (kmSinceLastDone !== null && Number(kmSinceLastDone) >= Number(detail.everyRunKm))
                : false;
            const dueByDays = detail.periodDays !== null && detail.periodDays !== undefined
                ? (daysSinceLastDone !== null && Number(daysSinceLastDone) >= Number(detail.periodDays))
                : false;

            if (!dueByRunKm && !dueByDays) continue;

            rowsByKey.set(buildPreventiveKey(detail), toPreventiveWorkItemResponse({
                detail,
                previousJobSheet,
                lastCompletedWork,
                source: "Schedule",
                currentKm: effectiveCurrentKm,
                currentDate: asOfDate,
                kmSinceLastDone,
                daysSinceLastDone,
                dueByRunKm,
                dueByDays,
                fallbackBaseKm,
                fallbackBaseDate,
            }));
        }

        for (const carryForwardItem of previousJobSheet?.preventiveMaintenances || []) {
            if (isCompletedPreventiveStatus(carryForwardItem.workStatus)) continue;

            const detail = carryForwardItem.scheduleDetail || null;
            const lastCompletedWork = lastCompletedByWorkItem.get(carryForwardItem.workItemId);
            const lastDoneKm = lastCompletedWork?.kmReading ?? fallbackBaseKm;
            const lastDoneDate = lastCompletedWork?.currentDate || fallbackBaseDate;
            const kmSinceLastDone = effectiveCurrentKm !== null && effectiveCurrentKm !== undefined && lastDoneKm !== null && lastDoneKm !== undefined
                ? Number(effectiveCurrentKm) - Number(lastDoneKm)
                : null;
            const daysSinceLastDone = lastDoneDate ? differenceInCalendarDays(asOfDate, lastDoneDate) : null;
            const dueByRunKm = detail?.everyRunKm !== null && detail?.everyRunKm !== undefined
                ? (kmSinceLastDone !== null && Number(kmSinceLastDone) >= Number(detail.everyRunKm))
                : false;
            const dueByDays = detail?.periodDays !== null && detail?.periodDays !== undefined
                ? (daysSinceLastDone !== null && Number(daysSinceLastDone) >= Number(detail.periodDays))
                : false;
            const key = buildPreventiveKey({
                scheduleDetailId: carryForwardItem.scheduleDetailId,
                workGroupId: carryForwardItem.workGroupId,
                workItemId: carryForwardItem.workItemId,
            });

            const row = toPreventiveWorkItemResponse({
                detail,
                previousJobSheet,
                lastCompletedWork,
                source: rowsByKey.has(key) ? "ScheduleAndCarryForward" : "CarryForward",
                carryForwardItem,
                currentKm: effectiveCurrentKm,
                currentDate: asOfDate,
                kmSinceLastDone,
                daysSinceLastDone,
                dueByRunKm,
                dueByDays,
                fallbackBaseKm,
                fallbackBaseDate,
            });

            rowsByKey.set(key, {
                ...(rowsByKey.get(key) || {}),
                ...row,
                carryForward: true,
            });
        }

        const data = [...rowsByKey.values()];

        return {
            message: "Preventive work items fetched successfully",
            data: {
                data,
                total: data.length,
                runKm: parsedRunKm,
                currentKm: effectiveCurrentKm,
                currentDate: asOfDate,
                vehicle,
                schedule: schedule
                    ? {
                        id: schedule.id,
                        makeId: schedule.makeId,
                        modelId: schedule.modelId,
                    }
                    : null,
                previousJobSheet: previousJobSheet
                    ? {
                        id: previousJobSheet.id,
                        jobSheetNumber: previousJobSheet.jobSheetNumber,
                        vehicleInDate: previousJobSheet.vehicleInDate,
                        kmReading: previousJobSheet.kmReading,
                    }
                    : null,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "getPreventiveWorkItems");
    }
};

jobSheetService.buildJobSheetStatusSummary = async (where = {}) => {
    const [total, statusBuckets] = await Promise.all([
        prisma.FLT_JobSheet_Header.count({ where }),
        buildJobSheetStatusIdBuckets(where),
    ]);
    return {
        total,
        byStatus: statusBuckets.map(({ statusId, statusName, count }) => ({
            statusId,
            statusName,
            count,
        })),
    };
};

jobSheetService.buildJobSheetTypeSummary = async (where = {}) => {
    try {
        const summary = await statusSummaryHelper.buildStatusSummary({
            model: 'FLT_JobSheet_Header',
            statusField: 'typeId',
            statusRelations: ['type'],
            where,
            moduleName: 'JobSheet',
        });

        const byType = summary.byStatus.map((item) => ({
            typeId: item.statusId,
            typeName: item.statusName,
            typeCode: item.statusCode,
            count: item.count,
        }));

        return {
            total: summary.total,
            byType,
        };
    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "buildJobSheetTypeSummary");
    }
};

jobSheetService.buildJobSheetTrendSummary = async ({
    where = {},
    period = 'WEEKLY',
    date,
    view = 'DAY_WISE',
    dateField = 'createdAt',
    typeField = 'typeId',
    typeCodeType = 'JobSheetType',
} = {}) => {
    return trendSummaryHelper.buildTrendSummary({
        model: 'FLT_JobSheet_Header',
        dateField,
        typeField,
        typeCodeType,
        period,
        date,
        view,
        where,
        moduleName: 'JobSheet',
    });
};

jobSheetService.addJobSheet = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {

            const prefixType = await jobSheetRepository.findPrefixType(tx);

            if (!prefixType) {
                throw AppError.notFound("Prefix type for JobSheet not found");
            }

            const existingOpenJobSheet = await tx.FLT_JobSheet_Header.findFirst({
                where: {
                    vehicleId: body.vehicleId,
                    clientId: body.clientId,
                    ...(body.companyId ? { companyId: body.companyId } : {}),
                    status: {
                        codeValue: { notIn: ["Operationally Closed", "Cancelled"] },
                    },
                },
                select: {
                    id: true,
                    jobSheetNumber: true,
                    status: { select: { codeValue: true } },
                },
            });

            if (existingOpenJobSheet) {
                throw AppError.badRequest(
                    `Cannot create JobSheet — vehicle already has an open JobSheet (${existingOpenJobSheet.jobSheetNumber}, status: ${existingOpenJobSheet.status?.codeValue}). Please close it before creating a new one.`
                );
            }

            body.jobSheetNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId || body.locationId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            const draftStatus = await findJobSheetStatus(tx, "Draft");

            if (!draftStatus) {
                throw AppError.notFound("Draft JobSheet status not found");
            }

            body.statusId = draftStatus.id;

            const preventiveInput = getPreventiveMaintenancePayload(body);
            const preventiveMaintenances = preventiveInput !== undefined
                ? normalizePreventiveMaintenances(preventiveInput)
                : undefined;
            const deletedPreventiveMaintenances = body.deletedPreventiveMaintenances !== undefined
                ? normalizePreventiveMaintenances(body.deletedPreventiveMaintenances)
                : undefined;

            const toolInput = body.tools !== undefined ? body.tools : body.toolVerifications;
            const tools = toolInput !== undefined
                ? normalizeToolVerifications(toolInput, {
                    vehicleId: body.vehicleId,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    createdBy: body.createdBy,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                })
                : undefined;

            const data = {
                ...stripNonModelFields(body),
                ...(preventiveMaintenances?.length
                    ? { preventiveMaintenances: { create: preventiveMaintenances.map(({ id, ...item }) => item) } }
                    : {}),
                ...(deletedPreventiveMaintenances?.length
                    ? { deletedPreventiveMaintenances: { create: toDeletedPreventiveMaintenanceRows(deletedPreventiveMaintenances) } }
                    : {}),
                ...(tools?.length
                    ? { tools: { create: tools.map((item) => toJobsheetToolRow(item, body.vehicleId)).map(({ id, ...item }) => item) } }
                    : {}),
            };

            const created = await jobSheetRepository.createJobSheet(tx, data);

            if (tools?.length) {
                await syncVehicleToolStatuses(tx, tools, {
                    jobSheetId: created.id,
                    vehicleId: body.vehicleId,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    createdBy: body.createdBy,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                });
            }

            // Assign mechanics against work items if present in payload
            await assignMechanicsFromPayload(tx, created.id, body);

            return {
                message: "JobSheet added successfully",
                data: {
                    jobSheet: created,
                },
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });

    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "addJobSheet");
    }
};

jobSheetService.updateJobSheet = async (id, body, documentsMeta = [], files = []) => {
    try {
        const updated = await prisma.$transaction(async (tx) => {
            const existing = await jobSheetRepository.findJobSheetById(tx, id);

            if (!existing) {
                throw AppError.notFound("JobSheet not found");
            }

            if (body.clientId !== undefined && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this JobSheet");
            }

            if ((existing.status?.codeValue === "Operationally Closed" || existing.status?.codeValue === "Cancelled") && body.submit) {
                throw AppError.badRequest(
                    "JobSheet is already operationally closed or cancelled and cannot be submitted again"
                );
            }

            const uploadBody = {
                ...existing,
                ...body,
                createdBy: existing.createdBy,
                createdByRole: existing.createdByRole,
                createdById: existing.createdById,
            };

            const complaintMeta  = documentsMeta.filter(m => isComplaintDocType(m.documentType));
            const preventiveMeta = documentsMeta.filter(m => isPreventiveDocType(m.documentType));
            const headerMeta     = documentsMeta.filter(m => !isComplaintDocType(m.documentType) && !isPreventiveDocType(m.documentType));

            const [headerDocRows, complaintDocRows, preventiveDocRows] = await Promise.all([
                prepareDocumentRows(headerMeta, files, uploadBody, "JobSheet"),
                prepareDocumentRows(complaintMeta, files, uploadBody, "JobSheet"),
                prepareDocumentRows(preventiveMeta, files, uploadBody, "JobSheet"),
            ]);

            const driverComplaints = body.driverComplaints !== undefined
                ? normalizeDriverComplaints(body.driverComplaints)
                : undefined;

            const preventiveInput = getPreventiveMaintenancePayload(body);
            const preventiveMaintenances = preventiveInput !== undefined
                ? normalizePreventiveMaintenances(preventiveInput)
                : undefined;
            const deletedPreventiveMaintenances = body.deletedPreventiveMaintenances !== undefined
                ? normalizePreventiveMaintenances(body.deletedPreventiveMaintenances)
                : undefined;

            const materialRequirements = body.materialRequirements !== undefined
                ? normalizeMaterialRequirements(body.materialRequirements)
                : undefined;

            const deletedMaterialRequirements = body.deletedMaterialRequirements !== undefined
                ? body.deletedMaterialRequirements
                : (body.deletedMaterials !== undefined ? body.deletedMaterials : undefined);

            const ormDetails = body.ormDetails !== undefined
                ? normalizeOrmDetails(body.ormDetails)
                : undefined;

            const toolInput = body.tools !== undefined ? body.tools : body.toolVerifications;
            const tools = toolInput !== undefined
                ? normalizeToolVerifications(toolInput, {
                    vehicleId: existing.vehicleId || body.vehicleId,
                    clientId: existing.clientId,
                    companyId: existing.companyId,
                    createdBy: body.createdBy || existing.createdBy,
                    createdById: body.createdById || existing.createdById,
                    createdByRole: body.createdByRole || existing.createdByRole,
                })
                : undefined;

            const finalStatus = await CommonUtility.getFinalStatusId(
                tx,
                existing.statusId,
                body.submit,
                body.statusId,
                { allowedUpdateInApproval: false, codeType: "JobSheetStatus", skipWorkflowBlocks: true,  },
            );

            if (finalStatus && finalStatus !== existing.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "JobSheet",
                    currentStatus: existing.statusId,
                    nextStatus: finalStatus,
                    clientId: existing.clientId,
                    companyId: existing.companyId,
                    tx,
                });
            }

            if (preventiveMaintenances !== undefined) {
                const existingMap = new Map(
                    existing.preventiveMaintenances.map(item => [item.id, item])
                );
            
                const keptIds = new Set(preventiveMaintenances.filter(i => i.id).map(i => i.id));
            
                const hardDeletedIds = existing.preventiveMaintenances
                    .filter(item => item.id && !keptIds.has(item.id))
                    .map(item => item.id);
            
                const softRemovedIds = preventiveMaintenances
                    .filter(item => item.id && item.isRemoved === true)
                    .map(item => item.id);
            
                const explicitDeletedIds = (deletedPreventiveMaintenances || [])
                    .filter(item => item.id)
                    .map(item => item.id);
            
                const allRemovalIds = [...new Set([...hardDeletedIds, ...softRemovedIds, ...explicitDeletedIds])];
            
                const blocked = allRemovalIds
                    .map(rid => existingMap.get(rid))
                    .filter(item => item && item.workStatus !== "Pending");
            
                if (blocked.length) {
                    const names = blocked.map(b => b.itemName || b.workItemId || b.id).join(", ");
                    throw AppError.badRequest(`Cannot delete/remove work item(s), work already started`);
                }
            }

            if (driverComplaints !== undefined) {
            const existingMap = new Map(
                existing.driverComplaints.map(item => [item.id, item])
            );
        
            const keptIds = new Set(driverComplaints.filter(i => i.id).map(i => i.id));
        
            const idsToBeDeleted = existing.driverComplaints
                .filter(item => item.id && !keptIds.has(item.id));
        
            if (idsToBeDeleted.length) {
                const relevantComplaints = idsToBeDeleted.filter(c => c.moveToWorkList && c.workItemId);
        
                if (relevantComplaints.length) {
                    const workItemIds = relevantComplaints.map(c => c.workItemId);
        
                    const startedLog = await tx.FLT_Mechanic_Work_Log.findFirst({
                        where: {
                            assignment: {
                                jobSheetId: id,
                                workItemId: { in: workItemIds },
                            },
                            status: { in: ["Started", "OnHold", "Resumed", "Completed"] },
                        },
                        include: {
                            assignment: { select: { workItemId: true } },
                        },
                    });
        
                    if (startedLog) {
                        throw AppError.badRequest(
                            `Cannot delete complaint — work has already started on the related work item.`
                        );
                    }
                }
            }
        }

            body.statusId = finalStatus;

            const deletedPreventiveRows = preventiveMaintenances !== undefined || deletedPreventiveMaintenances !== undefined
                ? buildDeletedPreventiveRowsForUpdate(
                    existing.preventiveMaintenances,
                    preventiveMaintenances || existing.preventiveMaintenances,
                    deletedPreventiveMaintenances || [],
                )
                : [];

            const data = {
                ...stripNonModelFields(body),
                updateAt: new Date(),
                ...(headerDocRows.length ? { attachments: { create: headerDocRows.map(({ _uniqueId, ...r }) => r) } } : {}),
                ...(driverComplaints !== undefined
                    ? { driverComplaints: buildRelationSyncOps(driverComplaints, existing.driverComplaints) }
                    : {}),
                ...(preventiveMaintenances !== undefined
                    ? { preventiveMaintenances: buildRelationSyncOps(preventiveMaintenances, existing.preventiveMaintenances) }
                    : {}),
                ...(deletedPreventiveRows.length
                    ? { deletedPreventiveMaintenances: { create: deletedPreventiveRows } }
                    : {}),
                ...(ormDetails !== undefined
                    ? { ormDetails: { deleteMany: {}, create: ormDetails } }
                    : {}),
                ...(tools !== undefined
                    ? { tools: buildRelationSyncOps(tools.map((item) => toJobsheetToolRow(item, existing.vehicleId || body.vehicleId)), existing.tools) }
                    : {}),
            };

            const result = await jobSheetRepository.updateJobSheet(tx, id, data);

            const deletedToolInput = body.deletedTools !== undefined ? body.deletedTools : body.deletedToolVerifications;
            if (deletedToolInput?.length && tools === undefined) {
                const deletedIds = deletedToolInput
                    .map((t) => (typeof t === "object" && t !== null ? t.id : t))
                    .filter(Boolean);
                if (deletedIds.length) {
                    await tx.FLT_Jobsheet_Tool.deleteMany({
                        where: {
                            id: { in: deletedIds },
                            jobSheetId: id,
                        },
                    });
                }
            }

            if (tools?.length) {
                await syncVehicleToolStatuses(tx, tools, {
                    jobSheetId: id,
                    vehicleId: existing.vehicleId || body.vehicleId,
                    clientId: existing.clientId,
                    companyId: existing.companyId,
                    createdBy: body.createdBy || existing.createdBy,
                    createdById: body.createdById || existing.createdById,
                    createdByRole: body.createdByRole || existing.createdByRole,
                });
            }

            // ── Assign mechanics against work items in JobSheet ───────────
            await assignMechanicsFromPayload(tx, id, body, { isUpdate: true });

            // ── Link complaint documents to newly created complaint records ──
            if (complaintDocRows.length) {
                const complaints = await tx.FLT_Jobsheet_Driver_Complaint.findMany({
                    where: { jobSheetId: id },
                    select: { id: true, uniqueId: true },
                });
                const complaintMap = new Map(complaints.filter(c => c.uniqueId).map(c => [c.uniqueId, c.id]));
                await tx.MST_GBL_Document.createMany({
                    data: complaintDocRows.map(({ _uniqueId, ...r }) => ({
                        ...r,
                        jobSheetId: id,
                        driverComplaintId: complaintMap.get(_uniqueId) || null,
                    })),
                });
            }

            // ── Link preventive documents to newly created preventive records ─
            if (preventiveDocRows.length) {
                const preventives = await tx.FLT_Jobsheet_Preventive_Maintenance.findMany({
                    where: { jobSheetId: id },
                    select: { id: true, uniqueId: true },
                });
                const preventiveMap = new Map(preventives.filter(p => p.uniqueId).map(p => [p.uniqueId, p.id]));
                await tx.MST_GBL_Document.createMany({
                    data: preventiveDocRows.map(({ _uniqueId, ...r }) => ({
                        ...r,
                        jobSheetId: id,
                        preventiveMaintenanceId: preventiveMap.get(_uniqueId) || null,
                    })),
                });
            }

            if (materialRequirements !== undefined || deletedMaterialRequirements !== undefined) {
                const existingMaterials = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                    where: { jobSheetId: id },
                    select: {
                        id: true,
                        itemId: true,
                        status: true,
                        requiredQty: true,
                        approvedQty: true,
                        issuedQty: true,
                    },
                });
            
                const reqList = materialRequirements || [];
                const toCreate = [];
                const toUpdate = [];
                const resetIssueRowIds = [];
                const matchedExistingIds = new Set();
            
                for (const item of reqList) {
                    let existingRec = null;
                    if (item.id) {
                        existingRec = existingMaterials.find(m => m.id === item.id);
                    }
                    if (!existingRec && item.itemId) {
                        existingRec = existingMaterials.find(m =>
                            !matchedExistingIds.has(m.id) &&
                            m.itemId === item.itemId &&
                            Number(m.issuedQty) === 0
                        );
                    }

                    if (existingRec) {
                        matchedExistingIds.add(existingRec.id);
                        const isIssued = Number(existingRec.issuedQty) > 0;
                        if (isIssued) {
                            if (item.requiredQty !== undefined && Number(item.requiredQty) !== Number(existingRec.requiredQty)) {
                                throw AppError.badRequest(`Material item is already issued from store. Modification of issued items is not allowed. Please add a new row for additional quantity.`);
                            }
                            toUpdate.push({
                                ...item,
                                id: existingRec.id,
                                status: existingRec.status,
                                approvedQty: existingRec.approvedQty,
                                issuedQty: existingRec.issuedQty,
                            });
                            continue;
                        }

                        // Material is NOT issued yet
                        const qtyChanged = item.requiredQty !== undefined && Number(item.requiredQty) !== Number(existingRec.requiredQty);
                        const wasApproved = existingRec.status === "Approved" || existingRec.status === "Partially Approved";

                        if (wasApproved && qtyChanged) {
                            // Approved row, but user changed requiredQty before it was issued:
                            // Reset approval so new qty is re-approved, and mark for issue-row cleanup
                            resetIssueRowIds.push(existingRec.id);
                            toUpdate.push({
                                ...item,
                                id: existingRec.id,
                                status: "Created",
                                approvedQty: 0,
                                issuedQty: 0,
                            });
                        } else if (wasApproved && !qtyChanged) {
                            // Approved row with unchanged quantity: keep approved state
                            toUpdate.push({
                                ...item,
                                id: existingRec.id,
                                status: existingRec.status,
                                approvedQty: existingRec.approvedQty,
                                issuedQty: existingRec.issuedQty,
                            });
                        } else {
                            // Regular non-approved row
                            toUpdate.push({
                                ...item,
                                id: existingRec.id,
                                status: "Created",
                            });
                        }
                    } else {
                        toCreate.push({ ...item, jobSheetId: id, status: "Created" });
                    }
                }
            
                // Explicit deleted IDs from body.deletedMaterialRequirements / body.deletedMaterials
                const rawExplicitDeleted = Array.isArray(deletedMaterialRequirements)
                    ? deletedMaterialRequirements
                    : (deletedMaterialRequirements ? [deletedMaterialRequirements] : []);

                const explicitDeletedIds = new Set(
                    rawExplicitDeleted
                        .map(item => (typeof item === 'object' && item !== null ? (item.id || item.materialRequestId) : item))
                        .filter(Boolean)
                );

                const toDelete = [];
                for (const m of existingMaterials) {
                    const isExplicitDeleted = explicitDeletedIds.has(m.id);
                    const isImplicitDeleted = materialRequirements !== undefined && !matchedExistingIds.has(m.id);

                    if (isExplicitDeleted || isImplicitDeleted) {
                        if (Number(m.issuedQty) > 0) {
                            throw AppError.badRequest("Cannot delete material item that has already been issued from the store.");
                        }
                        toDelete.push(m.id);
                    }
                }

                // Delete issue rows from FLT_Material_Against_Jobsheet if requirements are deleted or qty changed (unissued only)
                const allIssueRowsToDelete = [...new Set([...toDelete, ...resetIssueRowIds])];
                if (allIssueRowsToDelete.length) {
                    const jsIssueRows = await tx.FLT_Material_Against_Jobsheet.findMany({
                        where: {
                            jobSheetId: id,
                            materialRequestId: { in: allIssueRowsToDelete },
                            OR: [
                                { issuedQty: 0 },
                                { isIssued: false },
                            ],
                        },
                        select: { id: true },
                    });
                    if (jsIssueRows.length) {
                        const jsIssueRowIds = jsIssueRows.map(r => r.id);
                        await tx.FLT_JS_Material_Issue_History.deleteMany({
                            where: { materialAgainstJsId: { in: jsIssueRowIds } },
                        });
                        await tx.FLT_Material_Issue_Lot_Details.deleteMany({
                            where: { materialAgainstJsId: { in: jsIssueRowIds } },
                        });
                        await tx.FLT_Material_Issue_Serial.deleteMany({
                            where: { materialAgainstJsId: { in: jsIssueRowIds } },
                        });
                        await tx.FLT_Material_Against_Jobsheet.deleteMany({
                            where: { id: { in: jsIssueRowIds } },
                        });
                    }
                }
            
                if (toDelete.length) {
                    await tx.FLT_Jobsheet_Material_Requirement.deleteMany({ where: { id: { in: toDelete } } });
                }

                if (toCreate.length) {
                    const sanitizedToCreate = toCreate.map(item => {
                        const rawConsumed = item.consumedQty !== undefined ? item.consumedQty : item.consumeQty;
                        const copy = { ...item };
                        delete copy.consumeQty;
                        if (rawConsumed !== undefined && rawConsumed !== null) {
                            copy.consumedQty = Number(rawConsumed);
                        }
                        return copy;
                    });
                    await tx.FLT_Jobsheet_Material_Requirement.createMany({ data: sanitizedToCreate });
                }

                for (const item of toUpdate) {
                    const { id: reqId, ...updateData } = item;
                    const rawConsumed = updateData.consumedQty !== undefined ? updateData.consumedQty : updateData.consumeQty;
                    if (rawConsumed !== undefined && rawConsumed !== null) {
                        updateData.consumedQty = Number(rawConsumed);
                        delete updateData.consumeQty;
                    }

                    const updatedReq = await tx.FLT_Jobsheet_Material_Requirement.update({
                        where: { id: reqId },
                        data: updateData,
                    });

                    if (updateData.consumedQty !== undefined && updatedReq.mrDetailId) {
                        await tx.INV_Material_Request_Detail.update({
                            where: { id: updatedReq.mrDetailId },
                            data: { consumedQty: Number(updateData.consumedQty) },
                        });
                    }
                }

                const allCurrentMaterials = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                    where: { jobSheetId: id },
                });
                const currentApprovalMaterials = allCurrentMaterials.filter(item => Number(item.requiredQty) > 0);
                if (currentApprovalMaterials.length) {
                    await syncJobSheetMaterialRequestOnSubmit({
                        tx,
                        jobSheetId: id,
                        vehicleId: result?.vehicleId || existing.vehicleId,
                        existing,
                        body,
                        approvalMaterials: currentApprovalMaterials,
                    });
                }
            }

            // Material consumption sync if explicitly provided in body.materialConsumption or body.materials
            const rawConsumptionList = Array.isArray(body.materialConsumption)
                ? body.materialConsumption
                : (Array.isArray(body.materials) ? body.materials : []);

            const consumptionPayload = [];
            for (const item of rawConsumptionList) {
                const rawQty = item?.consumeQty !== undefined ? item.consumeQty : item?.consumedQty;
                if (rawQty !== undefined && rawQty !== null && rawQty !== "") {
                    consumptionPayload.push(item);
                }
            }

            if (consumptionPayload.length) {
                await applyMaterialConsumption(tx, {
                    jobSheetId: id,
                    materials: consumptionPayload,
                    updateBy: body.updateBy,
                });
            }

            const approvalFlow =
                await handleJobSheetSubmission({
                    tx,
                    body,
                    existing,
                    result,
                    id,
                });
            
            await syncTyreJobSheetBasicInfo(tx, { existing, result });

            return {
                jobSheet: result,
                approvalLevels: approvalFlow,
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });

        return {
            message: "JobSheet updated successfully",
            data: updated,
        };
    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "updateJobSheet");
    }
};



const releaseVehicleToAvailable = async (tx, jobSheet, updateBy, remarks) => {
    const availableStatus = await jobSheetRepository.findVehicleAvailableStatus(tx);
    if (!availableStatus) {
        throw AppError.notFound("Available vehicle status not found");
    }
    if (jobSheet.vehicleId) {
        const vehicle = await jobSheetRepository.findVehicleForClose(tx, jobSheet.vehicleId);
        await jobSheetRepository.updateVehicleStatus(tx, jobSheet.vehicleId, availableStatus.id);
        await CommonUtility.logVehicleEvent(tx, {
            vehicleId: jobSheet.vehicleId,
            jobSheetId: jobSheet.id,
            oldStatus: vehicle?.vehicleStatus?.codeValue,
            newStatus: availableStatus.codeValue,
            remarks: remarks,
            createdBy: updateBy || null,
            documentType: "JobSheet",
            documentNumber: jobSheet.jobSheetNumber,
        });
    }
};

jobSheetService.closeJobSheet = async (jobSheetId, body) => {
    try {
        const { materials = [], updateBy } = body;

        const result = await prisma.$transaction(async (tx) => {

            // 1. Fetch JobSheet
            const jobSheet = await jobSheetRepository.findJobSheetForClose(
                tx,
                jobSheetId
            );

            if (!jobSheet) {
                throw AppError.notFound("JobSheet not found");
            }

            // 2. Already Closed Validation
            if (jobSheet.status?.codeValue === "Operationally Closed") {
                throw AppError.badRequest(
                    "JobSheet is already operationally closed"
                );
            }

            // 3. Get Operational Closed Status
            const operationalClosedStatus =
                await jobSheetRepository.findJobSheetStatusByCode(
                    tx,
                    "Operationally Closed"
                );

            if (!operationalClosedStatus) {
                throw AppError.notFound(
                    "Operationally Closed status not found"
                );
            }

            // 4. Validate Status Transition
            await statusHandlerService.validateNextStatusTransition({
                documentType: "JobSheet",
                currentStatus: jobSheet.statusId,
                nextStatus: operationalClosedStatus.id,
                clientId: jobSheet.clientId,
                companyId: jobSheet.companyId,
                tx,
            });

            // 5. Check Mechanics
            const pendingMechanics = jobSheet.mechanics.filter(
                (m) => m.status?.codeValue !== "Completed" && m.status?.codeValue !== "Removed"
            );

            if (pendingMechanics.length) {
                throw AppError.badRequest(
                    "All mechanics must complete their work before closing the JobSheet."
                );
            }

            // 5.1. Check Work Items (Preventive Maintenance)
            const pendingPmItems = await tx.FLT_Jobsheet_Preventive_Maintenance.findMany({
                where: {
                    jobSheetId,
                    isRemoved: false,
                    workStatus: { not: "Completed" },
                },
                include: {
                    workItem: { select: { itemName: true } },
                },
            });

            if (pendingPmItems.length) {
                const pendingNames = pendingPmItems
                    .map((p) => p.workItem?.itemName || p.workItemId)
                    .filter(Boolean)
                    .join(", ");
                throw AppError.badRequest(
                    `Cannot close JobSheet. All work items must be completed before closing${pendingNames ? `: ${pendingNames}` : ""}.`
                );
            }

            // 5.3. Check Pending Material Requirements & Pending Approvals
            const pendingReqs = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                where: {
                    jobSheetId,
                    status: { in: ["Pending", "Created"] },
                },
                include: {
                    item: { select: { itemName: true } },
                },
            });

            if (pendingReqs.length) {
                const pendingNames = pendingReqs
                    .map((r) => r.item?.itemName || r.itemId)
                    .filter(Boolean)
                    .join(", ");
                throw AppError.badRequest(
                    `Cannot close JobSheet. Material requirement(s) are pending approval: ${pendingNames}. Please resolve them before closing.`
                );
            }

            const pendingJsApprovals = await tx.MA_WF_Approval.findFirst({
                where: {
                    jobSheetId,
                    status: "Pending",
                },
            });

            if (pendingJsApprovals) {
                throw AppError.badRequest(
                    "Cannot close JobSheet. JobSheet approval is currently pending."
                );
            }

            // 6. Validate Payload
            if (!Array.isArray(materials)) {
                throw AppError.badRequest(
                    "materials must be an array"
                );
            }

            // 7. Update Material Consumption
            const rawMaterialsToProcess = (Array.isArray(materials) && materials.length)
                ? materials
                : await tx.FLT_Material_Against_Jobsheet.findMany({
                    where: { jobSheetId, issuedQty: { gt: 0 } },
                });

            const materialsToConsume = rawMaterialsToProcess.map((m) => {
                const rawQty = m?.consumeQty !== undefined ? m.consumeQty : m?.consumedQty;
                return {
                    ...m,
                    consumeQty: (rawQty !== undefined && rawQty !== null && rawQty !== "") ? Number(rawQty) : null,
                };
            });

            if (materialsToConsume.length) {
                await applyMaterialConsumption(tx, {
                    jobSheetId,
                    materials: materialsToConsume,
                    updateBy,
                });
            }

            // 8. Close JobSheet
            await jobSheetRepository.updateClosedJobSheet(
                tx,
                jobSheetId,
                {
                    statusId: operationalClosedStatus.id,
                    actualCompletionDate: new Date(),
                    updateAt: new Date(),
                    updateBy: updateBy || null,
                }
            );

            await closeTyreJobSheetForVehicle(tx, jobSheet);

            // 9. Vehicle Available Status Revert
            await releaseVehicleToAvailable(tx, jobSheet, updateBy, "Vehicle maintenance completed");

            // 10. Return Updated JobSheet
            const updatedJobSheet =
                await jobSheetRepository.findClosedJobSheet(
                    tx,
                    jobSheetId
                );

            return {
                message: "JobSheet closed successfully",
                data: {
                    jobSheet: updatedJobSheet,
                },
            };
        });

        /* Commented out old AddRemoveJobOrderInventory sync on JobSheet close (replaced by InsertJobOrderData)
        // Trigger 3rd-party Fleet Inventory Sync for consumed materials
        try {
            const consumedMaterials = await prisma.FLT_Material_Against_Jobsheet.findMany({
                where: {
                    jobSheetId,
                    consumedQty: { gt: 0 },
                },
                include: {
                    item: { select: { itemCode: true } },
                    inventoryStatus: { select: { code: true, status: true } },
                    issueLotDetails: {
                        select: { rate: true, issuedQty: true },
                        orderBy: { createdAt: "desc" },
                    },
                    jobSheet: {
                        select: {
                            id: true,
                            jobSheetNumber: true,
                            vehicleInDate: true,
                            actualCompletionDate: true,
                            createdAt: true,
                            clientId: true,
                            createdBy: true,
                            location: { select: { branchCode: true } },
                        },
                    },
                },
            });

            if (consumedMaterials.length > 0) {
                const syncItems = [];
                for (const mat of consumedMaterials) {
                    if (!mat.item?.itemCode || Number(mat.consumedQty) <= 0) continue;

                    const rate = mat.issueLotDetails?.[0]?.rate
                        || (mat.issuedQty > 0 ? (mat.totalAmount / mat.issuedQty) : (mat.requiredQty > 0 ? (mat.totalAmount / mat.requiredQty) : 0))
                        || 0;

                    syncItems.push({
                        jobOrderNo: mat.jobSheet?.jobSheetNumber,
                        location: mat.jobSheet?.location?.branchCode,
                        date: mat.jobSheet?.vehicleInDate || mat.jobSheet?.actualCompletionDate || mat.jobSheet?.createdAt,
                        clientId: mat.jobSheet?.clientId,
                        createdBy: updateBy || mat.jobSheet?.createdBy,
                        itemCode: mat.item?.itemCode,
                        qty: mat.consumedQty,
                        rate: Number(rate) || 0,
                        inventoryType: mat.inventoryStatus?.code || mat.inventoryStatus?.status || "NEW",
                        isRemoved: false, // Issue/Consumption case: isRemoved is False
                    });
                }

                if (syncItems.length > 0) {
                    syncJobOrderInventory({
                        syncItems,
                        isRemoved: false,
                        defaultCreatedBy: updateBy,
                        contextType: "FLEET_JOBSHEET_CLOSE",
                    }).catch((syncErr) => {
                        logger.error(`[Fleet Sync Close JobSheet] Error: ${syncErr.message}`);
                    });
                }
            }
        } catch (syncErr) {
            logger.error(`[Fleet Sync Close JobSheet] Failed to initiate sync: ${syncErr.message}`);
        }
        */

        // Trigger APML InsertJobOrderData sync on JobSheet close
        syncInsertJobOrderData({
            jobSheetId,
            updateById: body.updateById,
            updateBy,
            contextType: "FLEET_JOBSHEET_CLOSE",
        }).catch((syncErr) => {
            logger.error(`[Fleet InsertJobOrder Close JobSheet] Error: ${syncErr.message}`);
        });

        return result;
    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "closeJobSheet");
    }
};

jobSheetService.cancelJobSheet = async (jobSheetId, body = {}) => {
    try {
        const { remarks, updateBy } = body;

        return await prisma.$transaction(async (tx) => {

            // 1. Fetch JobSheet
            const jobSheet = await jobSheetRepository.findJobSheetForClose(
                tx,
                jobSheetId
            );

            if (!jobSheet) {
                throw AppError.notFound("JobSheet not found");
            }

            // 2. Already Closed / Cancelled Validation
            if (jobSheet.status?.codeValue === "Operational Closed") {
                throw AppError.badRequest(
                    "JobSheet is already operationally closed and cannot be cancelled"
                );
            }

            if (jobSheet.status?.codeValue === "Cancelled") {
                throw AppError.badRequest(
                    "JobSheet is already cancelled"
                );
            }

            // 3. Get Cancelled Status
            const cancelledStatus = await findJobSheetStatus(tx, "Cancelled");

            if (!cancelledStatus) {
                throw AppError.notFound("Cancelled JobSheet status not found");
            }

            // 4. Validate Status Transition
            await statusHandlerService.validateNextStatusTransition({
                documentType: "JobSheet",
                currentStatus: jobSheet.statusId,
                nextStatus: cancelledStatus.id,
                clientId: jobSheet.clientId,
                companyId: jobSheet.companyId,
                tx,
            });

            // 5. Block cancellation if any material has already been issued
            const issuedMaterials = await tx.FLT_Material_Against_Jobsheet.findMany({
                where: {
                    jobSheetId,
                    OR: [
                        { isIssued: true },
                        { issuedQty: { gt: 0 } },
                    ],
                },
                select: { id: true, itemId: true, issuedQty: true },
            });

            if (issuedMaterials.length) {
                throw AppError.badRequest(
                    "Cannot cancel JobSheet — material has already been issued against it"
                );
            }

            // 6. Cancel JobSheet
            await jobSheetRepository.updateClosedJobSheet(
                tx,
                jobSheetId,
                {
                    statusId: cancelledStatus.id,
                    remarks: remarks || jobSheet.remarks,
                    updateAt: new Date(),
                    updateBy: updateBy || null,
                }
            );

            // 7. Revert Vehicle Status back to Available
            await releaseVehicleToAvailable(tx, jobSheet, updateBy, "JobSheet cancelled — vehicle released");

            // 8. Return Updated JobSheet
            const updatedJobSheet =
                await jobSheetRepository.findClosedJobSheet(
                    tx,
                    jobSheetId
                );

            return {
                message: "JobSheet cancelled successfully",
                data: {
                    jobSheet: updatedJobSheet,
                },
            };
        });

    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "cancelJobSheet");
    }
};

jobSheetService.getMechanicDashboardSummary = async (body = {}) => {
    try {
        const {
            clientId,
            companyId,
            locationId,
            workGroupId,
            mechanicTypeId,
            status,
            search = "",
            page = 1,
            limit = 50,
        } = body;

        // 1. Fetch mechanics master and active assignments concurrently via repository
        const { mechanics, activeAssignments } =
            await jobSheetRepository.findMechanicDashboardData({
                clientId,
                companyId,
                workGroupId,
                mechanicTypeId,
            });

        // 2. Map assignments by mechanicId
        const assignmentMap = new Map();
        for (const assignment of activeAssignments) {
            const list = assignmentMap.get(assignment.mechanicId) || [];
            list.push(assignment);
            assignmentMap.set(assignment.mechanicId, list);
        }

        // 3. Process each mechanic's live state
        const enrichedMechanics = [];
        let totalCount = 0;
        let workingCount = 0;
        let onHoldCount = 0;
        let pendingCount = 0;
        let availableCount = 0;
        let completelyIdleCount = 0;

        const now = new Date();

        for (const mech of mechanics) {
            const assignments = assignmentMap.get(mech.id) || [];

            // Determine if mechanic matches locationId filter (stationed at location or active on jobsheet at location)
            const baseLocationId = mech.employee?.baseLocationId || null;
            const hasLocationMatch = !locationId
                || baseLocationId === locationId
                || assignments.some((a) => a.jobSheet?.locationId === locationId);

            if (!hasLocationMatch) {
                continue;
            }

            totalCount++;

            // Find ongoing work (Started / Resumed)
            const ongoingWork = assignments.find((a) =>
                ['Started', 'Resumed'].includes(a.status?.codeValue)
            );

            // Find on-hold work
            const onHoldWork = assignments.find((a) =>
                a.status?.codeValue === 'OnHold'
            );

            // All pending assignments
            const pendingTasks = assignments.filter((a) =>
                a.status?.codeValue === 'Pending'
            );

            let liveStatus = 'AVAILABLE';
            let activeAssignment = null;

            if (ongoingWork) {
                liveStatus = 'WORKING';
                workingCount++;
                const startTime = ongoingWork.resumeDate || ongoingWork.startDate || ongoingWork.createdAt;
                const durationMinutes = startTime
                    ? Math.max(0, Math.round((now - new Date(startTime)) / (1000 * 60)))
                    : null;

                activeAssignment = {
                    assignmentId: ongoingWork.id,
                    jobSheetId: ongoingWork.jobSheetId,
                    jobSheetNumber: ongoingWork.jobSheet?.jobSheetNumber,
                    vehicleNumber: ongoingWork.jobSheet?.vehicleNumber,
                    locationId: ongoingWork.jobSheet?.locationId,
                    locationName: ongoingWork.jobSheet?.locationName || ongoingWork.jobSheet?.location?.branchName,
                    workItemName: ongoingWork.workItem?.itemName,
                    status: ongoingWork.status?.codeValue,
                    startDate: ongoingWork.startDate,
                    resumeDate: ongoingWork.resumeDate,
                    durationMinutes,
                };
            } else if (onHoldWork) {
                liveStatus = 'ON_HOLD';
                onHoldCount++;
                activeAssignment = {
                    assignmentId: onHoldWork.id,
                    jobSheetId: onHoldWork.jobSheetId,
                    jobSheetNumber: onHoldWork.jobSheet?.jobSheetNumber,
                    vehicleNumber: onHoldWork.jobSheet?.vehicleNumber,
                    locationId: onHoldWork.jobSheet?.locationId,
                    locationName: onHoldWork.jobSheet?.locationName || onHoldWork.jobSheet?.location?.branchName,
                    workItemName: onHoldWork.workItem?.itemName,
                    status: onHoldWork.status?.codeValue,
                    holdDate: onHoldWork.holdDate,
                };
            } else if (pendingTasks.length > 0) {
                liveStatus = 'PENDING';
                pendingCount++;
                const nextTask = pendingTasks[0];
                activeAssignment = {
                    assignmentId: nextTask.id,
                    jobSheetId: nextTask.jobSheetId,
                    jobSheetNumber: nextTask.jobSheet?.jobSheetNumber,
                    vehicleNumber: nextTask.jobSheet?.vehicleNumber,
                    locationId: nextTask.jobSheet?.locationId,
                    locationName: nextTask.jobSheet?.locationName || nextTask.jobSheet?.location?.branchName,
                    workItemName: nextTask.workItem?.itemName,
                    status: nextTask.status?.codeValue,
                };
            } else {
                liveStatus = 'AVAILABLE';
                completelyIdleCount++;
            }

            // Available count: mechanics currently free to take work (available or pending, but not working/on-hold)
            if (liveStatus === 'AVAILABLE' || liveStatus === 'PENDING') {
                availableCount++;
            }

            enrichedMechanics.push({
                id: mech.id,
                name: mech.name,
                email: mech.email,
                phone: mech.phone,
                employeeCode: mech.employee?.employeeCode || null,
                mechanicType: mech.mechanicType?.codeValue || 'Own',
                workGroup: mech.workGroup
                    ? {
                        id: mech.workGroup.id,
                        itemWorkGroupId: mech.workGroup.itemWorkGroupId,
                        itemWorkGroupName: mech.workGroup.itemWorkGroupName,
                        description: mech.workGroup.description,
                        itemGroupName: mech.workGroup.itemWorkGroupName,
                        itemGroupCode: mech.workGroup.itemWorkGroup?.codeValue || null,
                    }
                    : null,
                baseLocation: mech.employee?.baseLocation
                    ? {
                        id: mech.employee.baseLocation.id,
                        name: mech.employee.baseLocation.branchName,
                        code: mech.employee.baseLocation.branchCode,
                        branchName: mech.employee.baseLocation.branchName,
                        branchCode: mech.employee.baseLocation.branchCode,
                    }
                    : null,
                liveStatus,
                activeAssignment,
                pendingTasksCount: pendingTasks.length,
            });
        }

        // 4. Filter by status if provided (ALL / WORKING / ON_HOLD / PENDING / AVAILABLE)
        let filteredMechanics = enrichedMechanics;
        if (status && status !== 'ALL') {
            const normalizedStatus = String(status).trim().toUpperCase();
            filteredMechanics = filteredMechanics.filter(
                (m) => m.liveStatus === normalizedStatus
            );
        }

        // 5. Filter by search text (name, phone, email, employeeCode, vehicleNumber, jobSheetNumber)
        if (search && search.trim()) {
            const query = search.trim().toLowerCase();
            filteredMechanics = filteredMechanics.filter((m) => {
                return (
                    m.name?.toLowerCase().includes(query) ||
                    m.phone?.toLowerCase().includes(query) ||
                    m.email?.toLowerCase().includes(query) ||
                    m.employeeCode?.toLowerCase().includes(query) ||
                    m.activeAssignment?.vehicleNumber?.toLowerCase().includes(query) ||
                    m.activeAssignment?.jobSheetNumber?.toLowerCase().includes(query)
                );
            });
        }

        // 6. Sort by priority: WORKING -> ON_HOLD -> PENDING -> AVAILABLE, then name asc
        const statusPriority = { WORKING: 1, ON_HOLD: 2, PENDING: 3, AVAILABLE: 4 };
        filteredMechanics.sort((a, b) => {
            const pDiff = (statusPriority[a.liveStatus] || 99) - (statusPriority[b.liveStatus] || 99);
            if (pDiff !== 0) return pDiff;
            return a.name.localeCompare(b.name);
        });

        // 7. Paginate
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 50);
        const startIndex = (pageNum - 1) * limitNum;
        const paginatedList = filteredMechanics.slice(startIndex, startIndex + limitNum);

        return {
            summary: {
                totalMechanics: totalCount,
                workingOnJobSheet: workingCount,
                onHold: onHoldCount,
                assignedPending: pendingCount,
                available: availableCount,
                completelyIdle: completelyIdleCount,
            },
            mechanics: paginatedList,
            pagination: {
                total: filteredMechanics.length,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(filteredMechanics.length / limitNum) || 1,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "JobSheet", "getMechanicDashboardSummary");
    }
};

module.exports = jobSheetService;
module.exports.createMaterialAgainstJobSheet = createMaterialAgainstJobSheet;
