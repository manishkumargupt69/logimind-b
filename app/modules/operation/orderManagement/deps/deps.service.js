'use strict';

const prisma = require('../../../../shared/prisma/prisma');
const commonUtil = require('../../../../shared/helpers/commonUtil');
const AppError = require('../../../../shared/errors/AppError');
const {
    fetchTripHubTransactionSnapshots,
    filterCnGoodsByInventoryState,
    normalizeInventoryToken,
    summarizeHubCnInvActiveState,
} = require('../../hub/hubMovement.helpers');

const depsService = {};

/**
 * Resolves or creates a GeneralCode ID for a DEPS codeType
 */
async function resolveDepsGeneralCode(db, { clientId, companyId, codeType, preferredValue }) {
    let gc = await db.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType,
            ...(preferredValue ? { codeValue: { equals: preferredValue, mode: 'insensitive' } } : {}),
            isActive: true,
        },
        select: { id: true, codeValue: true }
    });

    if (!gc) {
        gc = await db.MST_GBL_GeneralCode.findFirst({
            where: { codeType, isActive: true },
            select: { id: true, codeValue: true }
        });
    }

    if (!gc) {
        const codeValue = preferredValue || 'Open';
        gc = await db.MST_GBL_GeneralCode.create({
            data: {
                codeType,
                codeValue,
                description: `${codeType} - ${codeValue}`,
                clientId: clientId || 1000,
                companyId: companyId || null,
                createdBy: 'System',
                createdById: 'System',
                createdByRole: 'System',
                isActive: true,
            },
            select: { id: true, codeValue: true }
        });
    }

    return gc.id;
}

/**
 * Upserts DEPS Incidents (updates existing incidents if id present, creates new incidents if id absent)
 * and recalculates header totals (totalIncidents, totalClaimAmount).
 */
async function upsertDepsIncidents(tx, depsHeader, incidentItems, { clientId, companyId, user, fallbackPayload = {}, replaceIncidents = false }) {
    const createdBy = user?.name || 'System';
    const createdById = user?.id || 'System';
    const createdByRole = user?.role || 'System';
    const newlyCreatedIncidents = [];

    if (replaceIncidents) {
        const incomingIds = (incidentItems || [])
            .map(item => item && item.id)
            .filter(id => id && id !== 'null' && id !== 'undefined');

        const existingDbIncidents = await tx.OM_DEPS_Incident.findMany({
            where: { depsCaseId: depsHeader.id },
            select: { id: true }
        });

        const idsToDelete = existingDbIncidents
            .map(inc => inc.id)
            .filter(id => !incomingIds.includes(id));

        if (idsToDelete.length > 0) {
            await tx.OM_DEPS_Incident_Responsible_Person.deleteMany({
                where: {
                    depsIncidentId: { in: idsToDelete }
                }
            });

            await tx.OM_DEPS_Incident.deleteMany({
                where: {
                    id: { in: idsToDelete }
                }
            });
        }
    }

    const defaultIncidentStatusId = await resolveDepsGeneralCode(tx, {
        clientId,
        companyId,
        codeType: 'DepsIncidentStatus',
        preferredValue: 'Open'
    });

    const processedIncidents = [];

    for (const item of incidentItems) {
        const rawInputType = item.depsType || item.depsTypeId || fallbackPayload.depsType || 'Damage';
        let resolvedDepsType = 'Damage';

        if (rawInputType) {
            const rawStr = String(rawInputType).trim();
            if (rawStr.length > 25 && rawStr.includes('-')) {
                const gc = await tx.MST_GBL_GeneralCode.findFirst({
                    where: { id: rawStr },
                    select: { codeValue: true, description: true }
                });
                const gcVal = gc?.codeValue || gc?.description || 'Damage';
                resolvedDepsType = ['prefilage', 'pilferage'].includes(gcVal.toLowerCase())
                    ? 'Pilferage'
                    : (['shortage', 'excess', 'damage'].includes(gcVal.toLowerCase())
                        ? (gcVal.charAt(0).toUpperCase() + gcVal.slice(1).toLowerCase())
                        : 'Damage');
            } else {
                resolvedDepsType = ['prefilage', 'pilferage'].includes(rawStr.toLowerCase())
                    ? 'Pilferage'
                    : (['shortage', 'excess', 'damage'].includes(rawStr.toLowerCase())
                        ? (rawStr.charAt(0).toUpperCase() + rawStr.slice(1).toLowerCase())
                        : 'Damage');
            }
        }

        const incPkgQty = item.incidentPkgQty !== undefined
            ? Number(item.incidentPkgQty)
            : (fallbackPayload.incidentPkgQty !== undefined ? Number(fallbackPayload.incidentPkgQty) : 1);

        let incPkgNos = null;
        if (item.packageNumbers !== undefined && item.packageNumbers !== null) {
            if (Array.isArray(item.packageNumbers)) {
                incPkgNos = item.packageNumbers;
            } else if (typeof item.packageNumbers === 'string') {
                const trimmed = item.packageNumbers.trim();
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        incPkgNos = Array.isArray(parsed) ? parsed : [parsed];
                    } catch (e) {
                        incPkgNos = trimmed ? [trimmed] : [];
                    }
                } else if (trimmed.includes(',')) {
                    incPkgNos = trimmed.split(',').map(s => s.trim()).filter(Boolean);
                } else {
                    incPkgNos = trimmed ? [trimmed] : [];
                }
            } else {
                incPkgNos = [item.packageNumbers];
            }
        } else if (item.packageNumber || item.labelSerialNo || item.serialNo || item.ghuSerialNo) {
            incPkgNos = [String(item.packageNumber || item.labelSerialNo || item.serialNo || item.ghuSerialNo).trim()];
        } else if (fallbackPayload.packageNumbers !== undefined && fallbackPayload.packageNumbers !== null) {
            incPkgNos = Array.isArray(fallbackPayload.packageNumbers) ? fallbackPayload.packageNumbers : [fallbackPayload.packageNumbers];
        } else if (fallbackPayload.packageNumber || fallbackPayload.labelSerialNo || fallbackPayload.serialNo) {
            incPkgNos = [String(fallbackPayload.packageNumber || fallbackPayload.labelSerialNo || fallbackPayload.serialNo).trim()];
        }

        const incStatusId = item.depsIncidentStatusId || defaultIncidentStatusId;

        let existingIncident = null;
        if (item.id && item.id !== 'null' && item.id !== 'undefined') {
            existingIncident = await tx.OM_DEPS_Incident.findFirst({
                where: {
                    id: item.id,
                    depsCaseId: depsHeader.id,
                }
            });
        }

        if (existingIncident) {
            const updated = await tx.OM_DEPS_Incident.update({
                where: { id: existingIncident.id },
                data: {
                    ...(item.depsIncidentStatusId ? { depsIncidentStatusId: item.depsIncidentStatusId } : {}),
                    ...(item.incidentLocation ? { incidentLocation: item.incidentLocation } : {}),
                    ...(item.incidentEvent ? { incidentEvent: item.incidentEvent } : {}),
                    ...(item.tripId !== undefined ? { tripId: item.tripId } : {}),
                    ...(item.vehicleId !== undefined ? { vehicleId: item.vehicleId } : {}),
                    ...(item.driverId !== undefined ? { driverId: item.driverId } : {}),
                    ...(item.incidentDateTime ? { incidentDateTime: new Date(item.incidentDateTime) } : {}),
                    ...(item.incidentReportingDateTime ? { incidentReportingDateTime: new Date(item.incidentReportingDateTime) } : {}),
                    ...(item.reportDate ? { reportDate: new Date(item.reportDate) } : {}),
                    ...(item.incidentDescription !== undefined ? { incidentDescription: item.incidentDescription } : {}),
                    ...(item.damageType !== undefined ? { damageType: item.damageType } : {}),
                    ...(item.damageSeverity !== undefined ? { damageSeverity: item.damageSeverity } : {}),
                    ...(item.damageRemark !== undefined ? { damageRemark: item.damageRemark } : {}),
                    ...(item.incidentReportedBy ? { incidentReportedBy: item.incidentReportedBy } : {}),
                    ...(item.customerRefNo !== undefined ? { customerRefNo: item.customerRefNo } : {}),
                    ...(item.incidentClaimAmount !== undefined ? { incidentClaimAmount: Number(item.incidentClaimAmount) } : {}),
                    depsType: resolvedDepsType,
                    ...(item.depsReasonId !== undefined ? { depsReasonId: item.depsReasonId } : {}),
                    ...(item.incidentPkgQty !== undefined ? { incidentPkgQty: incPkgQty } : {}),
                    ...(incPkgNos !== undefined ? { packageNumbers: incPkgNos } : {}),
                    ...(item.cnInvoiceQty !== undefined ? { cnInvoiceQty: item.cnInvoiceQty ? Number(item.cnInvoiceQty) : null } : {}),
                    ...(item.cnInvoiceValue !== undefined ? { cnInvoiceValue: item.cnInvoiceValue ? Number(item.cnInvoiceValue) : null } : {}),
                    ...(item.sealStatus !== undefined ? { sealStatus: item.sealStatus } : {}),
                    ...(item.insurance !== undefined ? { insurance: Boolean(item.insurance) } : {}),
                    ...(item.customerEvidence !== undefined ? { customerEvidence: item.customerEvidence } : {}),
                    ...(item.photosVideos !== undefined ? { photosVideos: item.photosVideos } : {}),
                    ...(item.podAttachmentUrl !== undefined ? { podAttachmentUrl: item.podAttachmentUrl } : {}),
                    ...(item.customerSignatureUrl !== undefined ? { customerSignatureUrl: item.customerSignatureUrl } : {}),
                    ...(item.driverRemarks !== undefined ? { driverRemarks: item.driverRemarks } : {}),
                    ...(item.supervisorRemarks !== undefined ? { supervisorRemarks: item.supervisorRemarks } : {}),
                    ...(item.gpsLocation !== undefined ? { gpsLocation: item.gpsLocation } : {}),
                    ...(item.assessedClaimAmount !== undefined ? { assessedClaimAmount: Number(item.assessedClaimAmount) } : {}),
                    ...(item.recoverySettledAmount !== undefined ? { recoverySettledAmount: Number(item.recoverySettledAmount) } : {}),
                    updateBy: createdBy,
                    updateAt: new Date(),
                }
            });
            processedIncidents.push(updated);
        } else {
            const depsIncidentNumber = await commonUtil.autoGenerateCode(
                'OM_DEPS_Incident',
                'INC',
                'depsIncidentNumber',
                clientId,
                companyId,
                tx
            );

            const created = await tx.OM_DEPS_Incident.create({
                data: {
                    depsCaseId: depsHeader.id,
                    depsIncidentNumber,
                    depsIncidentStatusId: incStatusId,
                    incidentLocation: item.incidentLocation || fallbackPayload.incidentLocation || 'Hub',
                    incidentEvent: item.incidentEvent || fallbackPayload.incidentEvent || 'Hub Inventory',
                    tripId: item.tripId || fallbackPayload.tripId || null,
                    vehicleId: item.vehicleId || fallbackPayload.vehicleId || null,
                    driverId: item.driverId || fallbackPayload.driverId || null,
                    incidentDateTime: item.incidentDateTime ? new Date(item.incidentDateTime) : (fallbackPayload.incidentDateTime ? new Date(fallbackPayload.incidentDateTime) : new Date()),
                    incidentReportingDateTime: item.incidentReportingDateTime ? new Date(item.incidentReportingDateTime) : new Date(),
                    reportDate: item.reportDate ? new Date(item.reportDate) : new Date(),
                    incidentDescription: item.incidentDescription || fallbackPayload.incidentDescription || 'Incident reported',
                    damageType: item.damageType || fallbackPayload.damageType || null,
                    damageSeverity: item.damageSeverity || fallbackPayload.damageSeverity || null,
                    damageRemark: item.damageRemark || fallbackPayload.damageRemark || null,
                    incidentReportedBy: item.incidentReportedBy || fallbackPayload.incidentReportedBy || 'Internal',
                    customerRefNo: item.customerRefNo || fallbackPayload.customerRefNo || null,
                    incidentClaimAmount: Number(item.incidentClaimAmount || 0),
                    depsType: resolvedDepsType,
                    depsReasonId: item.depsReasonId || fallbackPayload.depsReasonId || null,
                    incidentPkgQty: incPkgQty,
                    packageNumbers: incPkgNos,
                    cnInvoiceQty: item.cnInvoiceQty ? Number(item.cnInvoiceQty) : null,
                    cnInvoiceValue: item.cnInvoiceValue ? Number(item.cnInvoiceValue) : null,
                    sealStatus: item.sealStatus || null,
                    insurance: Boolean(item.insurance),
                    customerEvidence: item.customerEvidence || null,
                    photosVideos: item.photosVideos || null,
                    podAttachmentUrl: item.podAttachmentUrl || null,
                    customerSignatureUrl: item.customerSignatureUrl || null,
                    driverRemarks: item.driverRemarks || null,
                    supervisorRemarks: item.supervisorRemarks || null,
                    gpsLocation: item.gpsLocation || null,
                    companyId: companyId || depsHeader.companyId,
                    clientId: clientId || depsHeader.clientId,
                    createdBy,
                    createdById,
                    createdByRole,
                }
            });
            processedIncidents.push(created);
            newlyCreatedIncidents.push({ ...created, ...item, ...fallbackPayload });
        }
    }

    // Recalculate totals on header
    const agg = await tx.OM_DEPS_Incident.aggregate({
        where: { depsCaseId: depsHeader.id },
        _count: { id: true },
        _sum: { incidentClaimAmount: true }
    });

    const updatedHeader = await tx.OM_DEPS_Header.update({
        where: { id: depsHeader.id },
        data: {
            totalIncidents: agg._count.id || 0,
            totalClaimAmount: agg._sum.incidentClaimAmount || 0,
            ...(fallbackPayload.remarks !== undefined ? { remarks: fallbackPayload.remarks } : {}),
            ...(fallbackPayload.depsCaseStatusId ? { depsCaseStatusId: fallbackPayload.depsCaseStatusId } : {}),
            ...(fallbackPayload.bookingRequestId ? { bookingRequestId: fallbackPayload.bookingRequestId } : {}),
            ...(fallbackPayload.bookingBranchId ? { bookingBranchId: fallbackPayload.bookingBranchId } : {}),
            ...(fallbackPayload.deliveryBranchId ? { deliveryBranchId: fallbackPayload.deliveryBranchId } : {}),
            ...(fallbackPayload.customerId ? { customerId: fallbackPayload.customerId } : {}),
            ...(fallbackPayload.consignorId ? { consignorId: fallbackPayload.consignorId } : {}),
            ...(fallbackPayload.consignorName ? { consignorName: fallbackPayload.consignorName } : {}),
            ...(fallbackPayload.consigneeId ? { consigneeId: fallbackPayload.consigneeId } : {}),
            ...(fallbackPayload.consigneeName ? { consigneeName: fallbackPayload.consigneeName } : {}),
            ...(fallbackPayload.totalSettledAmount !== undefined ? { totalSettledAmount: Number(fallbackPayload.totalSettledAmount) } : {}),
            updateBy: createdBy,
            updateAt: new Date(),
        },
        include: {
            incidents: true,
        }
    });

    // Update depsCount on CN Header and OM_CN_Goods_Label_Serial (GHU label serials)
    if (depsHeader.cnId && (processedIncidents.length > 0 || replaceIncidents)) {
        await updateDepsCountsOnCnAndLabelSerials(tx, depsHeader.cnId, newlyCreatedIncidents.length > 0 ? newlyCreatedIncidents : processedIncidents);
    }

    return {
        depsHeader: updatedHeader,
        incidents: updatedHeader.incidents || processedIncidents,
        processedIncidents,
        incident: processedIncidents[0] || (updatedHeader.incidents && updatedHeader.incidents[0]) || null,
    };
}

/**
 * Updates depsCount on OM_CN_Goods_Label_Serial (the GHU label serial record) and OM_CN_Header
 */
async function updateDepsCountsOnCnAndLabelSerials(tx, cnId, incidents = []) {
    if (!cnId) return;
    const db = tx || prisma;

    try {
        // 1. Fetch goods with labelSerials and item serials under this CN for canonical GHU linking
        const goodsList = await db.OM_BR_Goods.findMany({
            where: { gcId: cnId },
            orderBy: { id: 'asc' },
            select: {
                id: true,
                ghuid: true,
                ghuCode: true,
                labelSerials: {
                    orderBy: { createdAt: 'asc' },
                    select: { id: true, serialNo: true, ghuid: true, shipmentDetailId: true, depsCount: true }
                },
                serials: {
                    orderBy: { createdAt: 'asc' },
                    select: { id: true, serialNo: true, ghuid: true, shipmentDetailId: true }
                }
            }
        });

        const labelSerials = (goodsList || []).flatMap(g => g.labelSerials || []);
        const itemSerialToLabelSerialMap = new Map();
        for (const g of (goodsList || [])) {
            const lsArr = g.labelSerials || [];
            const srArr = g.serials || [];
            srArr.forEach((sr, idx) => {
                const srKey = String(sr?.serialNo || '').trim().toLowerCase();
                if (srKey && lsArr[idx]?.id) {
                    itemSerialToLabelSerialMap.set(srKey, lsArr[idx].id);
                }
            });
        }

        // 2. Fetch all incidents under this CN from DB to ensure 100% accurate count
        const allDbIncidents = await db.OM_DEPS_Incident.findMany({
            where: { depsCase: { cnId } },
            select: { id: true, packageNumbers: true, depsType: true }
        });

        const effectiveIncidents = allDbIncidents && allDbIncidents.length > 0 ? allDbIncidents : (incidents || []);

        if (labelSerials && labelSerials.length > 0) {
            const targetCounts = new Map();
            for (const ls of labelSerials) {
                targetCounts.set(ls.id, 0);
            }

            for (const inc of effectiveIncidents) {
                const rawPkgNos = [];
                const explicitIds = [];

                if (inc.labelSerialId) explicitIds.push(String(inc.labelSerialId).trim());
                if (inc.labelSerial_id) explicitIds.push(String(inc.labelSerial_id).trim());
                if (inc.goodsLabelSerialId) explicitIds.push(String(inc.goodsLabelSerialId).trim());
                if (inc.labelId) explicitIds.push(String(inc.labelId).trim());

                const candidateValues = [
                    ...(Array.isArray(inc.packageNumbers) ? inc.packageNumbers : (inc.packageNumbers ? [inc.packageNumbers] : [])),
                    ...(inc.packageNumber ? [inc.packageNumber] : []),
                    ...(inc.serialNo ? [inc.serialNo] : []),
                    ...(inc.labelSerialNo ? [inc.labelSerialNo] : []),
                    ...(inc.labelSerial ? [inc.labelSerial] : []),
                    ...(inc.ghuSerialNo ? [inc.ghuSerialNo] : []),
                    ...(inc.ghuNumber ? [inc.ghuNumber] : []),
                    ...(inc.barcode ? [inc.barcode] : []),
                    ...(Array.isArray(inc.ghus) ? inc.ghus.flatMap(g => [
                        g.id,
                        g.labelSerialId,
                        g.serialNo,
                        g.labelSerialNo,
                        g.ghuNumber,
                        g.ghuId,
                        g.ghuid
                    ]) : []),
                    ...(Array.isArray(inc.labels) ? inc.labels.flatMap(l => [
                        l.id,
                        l.labelSerialId,
                        l.serialNo,
                        l.labelSerialNo
                    ]) : [])
                ].filter(Boolean);

                for (const raw of candidateValues) {
                    if (typeof raw === 'string' && (raw.includes(',') || raw.startsWith('['))) {
                        try {
                            const parsed = JSON.parse(raw);
                            if (Array.isArray(parsed)) {
                                rawPkgNos.push(...parsed.map(p => String(p).trim().toLowerCase()));
                                continue;
                            }
                        } catch (_) {
                            rawPkgNos.push(...raw.split(',').map(p => p.trim().toLowerCase()).filter(Boolean));
                            continue;
                        }
                    }
                    const str = String(raw).trim();
                    if (str.length > 30 && str.includes('-')) {
                        explicitIds.push(str);
                    }
                    rawPkgNos.push(str.toLowerCase());
                }

                let matchedLabelSerialIds = [];

                // Match by explicit labelSerialId
                for (const ls of labelSerials) {
                    if (explicitIds.includes(ls.id)) {
                        matchedLabelSerialIds.push(ls.id);
                    }
                }

                // Match by labelSerial.serialNo or mapped item serialNo
                if (rawPkgNos.length > 0) {
                    for (const ls of labelSerials) {
                        const lsSerial = String(ls.serialNo || '').trim().toLowerCase();
                        if (lsSerial && rawPkgNos.includes(lsSerial)) {
                            if (!matchedLabelSerialIds.includes(ls.id)) {
                                matchedLabelSerialIds.push(ls.id);
                            }
                        }
                    }
                    for (const token of rawPkgNos) {
                        const pairedLabelId = itemSerialToLabelSerialMap.get(token);
                        if (pairedLabelId && !matchedLabelSerialIds.includes(pairedLabelId)) {
                            matchedLabelSerialIds.push(pairedLabelId);
                        }
                    }
                }

                // Match by ghuid or shipmentDetailId if explicitly provided
                if (matchedLabelSerialIds.length === 0 && (inc.ghuid || inc.ghuId)) {
                    const targetGhuId = inc.ghuid || inc.ghuId;
                    for (const ls of labelSerials) {
                        if (ls.ghuid === targetGhuId && !matchedLabelSerialIds.includes(ls.id)) {
                            matchedLabelSerialIds.push(ls.id);
                        }
                    }
                }
                if (matchedLabelSerialIds.length === 0 && (inc.shipmentDetailId || inc.goodsId)) {
                    const targetGoodsId = inc.shipmentDetailId || inc.goodsId;
                    for (const ls of labelSerials) {
                        if (ls.shipmentDetailId === targetGoodsId && !matchedLabelSerialIds.includes(ls.id)) {
                            matchedLabelSerialIds.push(ls.id);
                        }
                    }
                }

                // If no direct label serial matched, but only 1 label serial exists for the CN
                if (matchedLabelSerialIds.length === 0 && labelSerials.length === 1) {
                    matchedLabelSerialIds.push(labelSerials[0].id);
                }

                matchedLabelSerialIds.forEach((lsId) => {
                    targetCounts.set(lsId, (targetCounts.get(lsId) || 0) + 1);
                });
            }

            // Update depsCount on all OM_CN_Goods_Label_Serial records
            for (const [labelSerialId, totalCount] of targetCounts.entries()) {
                await db.$executeRawUnsafe(`
                    UPDATE "OM_CN_Goods_Label_Serial"
                    SET "depsCount" = $1
                    WHERE "id" = $2
                `, totalCount, labelSerialId);
            }
        }

        // 3. Update depsCount on OM_CN_Header (accurate total count of incidents/cases)
        const countRes = await db.$queryRawUnsafe(`
            SELECT 
                (SELECT COUNT(*)::int FROM "OM_DEPS_Incident" inc JOIN "OM_DEPS_Header" h ON inc."depsCaseId" = h.id WHERE h."cnId" = $1) AS incident_count,
                (SELECT COUNT(*)::int FROM "OM_DEPS_Header" WHERE "cnId" = $1) AS case_count
        `, cnId);

        const totalIncidents = countRes[0]?.incident_count || countRes[0]?.case_count || (effectiveIncidents.length || 0);

        await db.$executeRawUnsafe(`
            UPDATE "OM_CN_Header"
            SET "depsCount" = $1
            WHERE "id" = $2
        `, totalIncidents, cnId);
    } catch (err) {
        console.warn(`[depsService] Failed to update depsCount on CN/LabelSerial:`, err.message);
    }
}

depsService.updateDepsCountsOnCnAndLabelSerials = updateDepsCountsOnCnAndLabelSerials;
depsService.updateDepsCountsOnCnAndGoods = updateDepsCountsOnCnAndLabelSerials;

/**
 * Creates a new DEPS Header or appends a DEPS Incident to an existing DEPS Header for a CN
 */
depsService.createOrAddDepsIncident = async (db, params, user) => {
    const tx = db || prisma;
    const payload = params || {};
    const {
        cnId,
        gcId,
        bookingRequestId,
        branchId,
    } = payload;

    const targetCnId = cnId || gcId;
    if (!targetCnId) {
        throw AppError.badRequest('cnId is required for DEPS Case Creation');
    }

    // 1. Fetch CN / GC details
    const cn = await tx.OM_CN_Header.findUnique({
        where: { id: targetCnId },
        select: {
            id: true,
            gcNumber: true,
            bookingId: true,
            bookingBranchId: true,
            deliveryBranchId: true,
            customerId: true,
            consignorId: true,
            consignorName: true,
            consigneeId: true,
            consigneeName: true,
            clientId: true,
            companyId: true,
        }
    });

    if (!cn) {
        throw AppError.notFound(`CN with ID ${targetCnId} not found`);
    }

    const clientId = user?.clientId || cn.clientId || 1000;
    const companyId = user?.companyId || cn.companyId;
    const createdBy = user?.name || 'System';
    const createdById = user?.id || 'System';
    const createdByRole = user?.role || 'System';

    // 2. Check if DEPS Header already exists for this CN
    let depsHeader = await tx.OM_DEPS_Header.findFirst({
        where: {
            cnId: cn.id,
            ...(clientId ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId } : {}),
        }
    });

    if (!depsHeader) {
        depsHeader = await tx.OM_DEPS_Header.findFirst({
            where: { cnId: cn.id }
        });
    }

    const hasExplicitIncidentsArray = Array.isArray(payload.incidents);
    const incidentItems = hasExplicitIncidentsArray
        ? payload.incidents
        : [payload];

    const sumClaimAmount = incidentItems.reduce((acc, item) => acc + Number(item.incidentClaimAmount || 0), 0);

    const caseStatusId = await resolveDepsGeneralCode(tx, { clientId, companyId, codeType: 'DepsCaseStatus', preferredValue: 'Open' });

    if (!depsHeader) {
        // Create new DEPS Header
        const depsCaseNumber = await commonUtil.autoGenerateCode('OM_DEPS_Header', 'DEPS', 'depsCaseNumber', clientId, companyId, tx);

        depsHeader = await tx.OM_DEPS_Header.create({
            data: {
                depsCaseNumber,
                cnId: cn.id,
                bookingRequestId: payload.bookingRequestId || cn.bookingId || null,
                depsCaseStatusId: caseStatusId,
                bookingBranchId: payload.bookingBranchId || cn.bookingBranchId || branchId || user?.branchId,
                deliveryBranchId: payload.deliveryBranchId || cn.deliveryBranchId || branchId || user?.branchId,
                customerId: payload.customerId || cn.customerId || null,
                consignorId: payload.consignorId || cn.consignorId || null,
                consignorName: payload.consignorName || cn.consignorName || null,
                consigneeId: payload.consigneeId || cn.consigneeId || null,
                consigneeName: payload.consigneeName || cn.consigneeName || null,
                remarks: payload.remarks || null,
                totalClaimAmount: sumClaimAmount,
                totalIncidents: incidentItems.length,
                companyId: companyId || cn.companyId,
                clientId: clientId || cn.clientId,
                createdBy,
                createdById,
                createdByRole,
            }
        });
    }

    return await upsertDepsIncidents(tx, depsHeader, incidentItems, {
        clientId,
        companyId,
        user,
        fallbackPayload: payload,
        replaceIncidents: hasExplicitIncidentsArray,
    });
};

/**
 * Automatically checks for Shortage (LOAD & UNLOAD) and Excess (UNLOAD) during route segment events
 */
depsService.checkAndCreateRouteSegmentDeps = async (db, { segment, eventType, operationItems, tripId, user, unloadAllocationsByCn = null }) => {
    const tx = db || prisma;
    if (!Array.isArray(operationItems) || operationItems.length === 0) return { createdIncidents: [] };

    const isLoad = ["LOAD", "LOAD_START", "LOAD_END"].includes(eventType);
    const isUnload = ["UNLOAD", "UNLOAD_START", "UNLOAD_END"].includes(eventType);
    if (!isLoad && !isUnload) return { createdIncidents: [] };

    const createdUnloadIncidents = [];

    const cnNumbersList = [...new Set(operationItems.map((i) => (i?.cnNumber ? String(i.cnNumber).trim() : '')).filter(Boolean))];
    const tripTxSnapMap = tripId && cnNumbersList.length > 0
        ? await fetchTripHubTransactionSnapshots(tx, { tripIds: [tripId], docNumbers: cnNumbersList })
        : new Map();

    for (const item of operationItems) {
        if (!item.cnNumber) continue;

        const cn = await tx.OM_CN_Header.findFirst({
            where: {
                gcNumber: String(item.cnNumber).trim(),
                ...(user?.clientId ? { clientId: Number(user.clientId) } : {}),
            },
            select: {
                id: true,
                gcNumber: true,
                bookingId: true,
                totalPackages: true,
                shipmentDetails: {
                    orderBy: { id: 'asc' },
                    select: {
                        id: true,
                        ghuid: true,
                        ghuCode: true,
                        ghuSrNo: true,
                        quantity: true,
                        totalPackages: true,
                        serials: {
                            orderBy: { createdAt: 'asc' },
                            select: {
                                id: true,
                                ghuid: true,
                                serialNo: true,
                                ghu: { select: { id: true, code: true } }
                            }
                        },
                        labelSerials: {
                            orderBy: { createdAt: 'asc' },
                            select: {
                                id: true,
                                ghuid: true,
                                serialNo: true,
                                ghu: { select: { id: true, code: true } }
                            }
                        }
                    }
                }
            }
        });

        if (!cn) {
            throw AppError.notFound(`CN record not found for CN number '${item.cnNumber}'`);
        }

        const docKey = normalizeInventoryToken(cn.gcNumber);
        const loadSnap = tripId ? tripTxSnapMap.get(`${tripId}::trip-load::${docKey}`) : null;
        const unloadSnap = tripId ? tripTxSnapMap.get(`${tripId}::trip-unload::${docKey}`) : null;

        let baselineState = null;
        if (isUnload && loadSnap) {
            baselineState = loadSnap;
        } else if (isUnload && unloadSnap && unloadSnap.expectedPackages > 0) {
            baselineState = {
                activePackageCount: unloadSnap.expectedPackages,
                activeTokenSet: unloadSnap.activeTokenSet,
                shortageTokenSet: new Set(),
            };
        } else if (isLoad && loadSnap && loadSnap.expectedPackages > 0) {
            const branchShortageHolder = segment?.branchId && tx.HUB_INV_CN_Header?.findFirst
                ? await tx.HUB_INV_CN_Header.findFirst({
                    where: { gcId: cn.id, branchId: segment.branchId, status: 'received' },
                    orderBy: { createdAt: 'desc' },
                    include: { transactions: true },
                })
                : null;
            const holderSnap = summarizeHubCnInvActiveState(branchShortageHolder);
            baselineState = {
                activePackageCount: loadSnap.expectedPackages,
                activeTokenSet: loadSnap.activeTokenSet,
                shortageTokenSet: holderSnap?.shortageTokenSet || new Set(),
            };
        }

        if (baselineState && baselineState.activePackageCount < Number(cn.totalPackages || 0) && (!baselineState.shortageTokenSet || baselineState.shortageTokenSet.size === 0)) {
            const activeTripNumber = segment?.trip?.tripNumber || null;
            const priorShortageRows = await tx.HUB_INV_CN_Detail.findMany({
                where: {
                    activityType: 'shortage',
                    hub_CNInv: {
                        gcId: cn.id,
                        ...(isUnload && !loadSnap && activeTripNumber ? { receiveByDocNumber: { not: activeTripNumber } } : {}),
                    },
                },
                select: { packageNumber: true },
            });
            if (priorShortageRows.length > 0) {
                const shortageTokenSet = new Set(priorShortageRows.map((r) => normalizeInventoryToken(r.packageNumber)).filter(Boolean));
                baselineState = { ...baselineState, shortageTokenSet };
            }
        }

        const effectiveCn = baselineState ? filterCnGoodsByInventoryState(cn, baselineState) : cn;

        const providedGhus = Array.isArray(item.ghus) ? item.ghus : [];
        const providedGhuNumbers = providedGhus
            .map((g) => {
                if (typeof g === 'string' || typeof g === 'number') return String(g);
                if (g && typeof g === 'object') {
                    return String(g.labelSerialNo || g.serialNo || g.packageNumber || g.ghuNumber || g.ghu || g.ghuSerialNo || g.ghuCode || g.ghuId || g.ghuid || g.id || '');
                }
                return '';
            })
            .map(s => s.trim())
            .filter(Boolean);

        const providedTokenSet = new Set(providedGhuNumbers.map(s => s.toLowerCase()));
        const expectedTokenSet = new Set();
        const packageSlots = [];
        let goodsPkgSum = 0;

        if (Array.isArray(effectiveCn.shipmentDetails) && effectiveCn.shipmentDetails.length > 0) {
            for (const detail of effectiveCn.shipmentDetails) {
                const labelSerialsList = Array.isArray(detail.labelSerials) ? detail.labelSerials : [];
                const serialsList = Array.isArray(detail.serials) ? detail.serials : [];
                const declaredQty = Number(detail.totalPackages ?? detail.quantity ?? 0) || 0;
                const slotCount = Math.max(declaredQty, labelSerialsList.length, serialsList.length, 1);
                goodsPkgSum += declaredQty > 0 ? declaredQty : slotCount;

                const rowTokens = [detail.ghuSrNo, detail.ghuCode, detail.ghuid, detail.id]
                    .filter(Boolean)
                    .map(v => String(v).trim().toLowerCase());
                rowTokens.forEach(t => expectedTokenSet.add(t));
                const rowMatched = providedTokenSet.size > 0 && rowTokens.some(t => providedTokenSet.has(t));

                for (let idx = 0; idx < slotCount; idx += 1) {
                    const ls = labelSerialsList[idx] || null;
                    const sr = serialsList[idx] || null;
                    const labelNo = ls?.serialNo ? String(ls.serialNo).trim() : null;
                    const itemNo = sr?.serialNo ? String(sr.serialNo).trim() : null;
                    const canonicalKey = labelNo || itemNo || String(detail.ghuSrNo || detail.ghuCode || detail.id).trim();

                    const slotTokens = [labelNo, ls?.id, itemNo, sr?.id]
                        .filter(Boolean)
                        .map(v => String(v).trim().toLowerCase());
                    slotTokens.forEach(t => expectedTokenSet.add(t));

                    const slotMatched = providedTokenSet.size > 0 && slotTokens.some(t => providedTokenSet.has(t));
                    packageSlots.push({
                        canonicalKey,
                        labelNo,
                        itemNo,
                        slotMatched,
                        rowMatched,
                        isPresent: slotMatched || rowMatched,
                    });
                }
            }
        }

        const expectedPackageCount = goodsPkgSum > 0 ? goodsPkgSum : Number(effectiveCn.totalPackages || 0);
        const unloadAlloc = isUnload && unloadAllocationsByCn?.get ? unloadAllocationsByCn.get(cn.gcNumber) : null;
        const expectedCount = unloadAlloc
            ? unloadAlloc.expectedCount
            : (Number(effectiveCn.totalPackages || 0) > 0 ? Number(effectiveCn.totalPackages) : (packageSlots.length || expectedPackageCount));

        const rawQty = item.qty !== null && item.qty !== undefined
            ? item.qty
            : (item.unloadQty !== undefined ? item.unloadQty : (item.loadQty !== undefined ? item.loadQty : null));
        const numericRawQty = rawQty !== null && rawQty !== undefined && rawQty !== '' ? Number(rawQty) : null;

        const hasSlotMatches = packageSlots.some(s => s.slotMatched);
        const hasRowOnlyMatches = packageSlots.some(s => s.rowMatched && !s.slotMatched);
        const useRawQtyOverRowTokens = numericRawQty !== null
            && !Number.isNaN(numericRawQty)
            && providedGhuNumbers.length > 0
            && !hasSlotMatches
            && hasRowOnlyMatches;

        const actualCount = unloadAlloc
            ? unloadAlloc.actualCount
            : ((providedGhuNumbers.length > 0 && !useRawQtyOverRowTokens)
                ? providedGhuNumbers.length
                : (numericRawQty !== null && !Number.isNaN(numericRawQty) ? numericRawQty : 0));

        const resolveMissingGhus = (missingQty) => {
            if (unloadAlloc && Array.isArray(unloadAlloc.shortPackageNumbers) && unloadAlloc.shortPackageNumbers.length > 0) {
                return unloadAlloc.shortPackageNumbers.slice(0, missingQty);
            }
            if (packageSlots.length === 0 || missingQty <= 0) return [];
            const matchedSlots = packageSlots.filter(s => s.slotMatched);
            if (matchedSlots.length > 0) {
                return packageSlots
                    .filter(s => !s.slotMatched)
                    .slice(0, missingQty)
                    .map(s => s.canonicalKey)
                    .filter(Boolean);
            }
            return packageSlots
                .slice(Math.max(0, packageSlots.length - missingQty))
                .map(s => s.canonicalKey)
                .filter(Boolean);
        };

        const resolveExcessGhus = () => {
            if (unloadAlloc && Array.isArray(unloadAlloc.excessPackageNumbers) && unloadAlloc.excessPackageNumbers.length > 0) {
                return unloadAlloc.excessPackageNumbers;
            }
            if (providedGhuNumbers.length === 0) return [];
            return providedGhuNumbers.filter(k => !expectedTokenSet.has(k.toLowerCase()));
        };

        if (isLoad) {
            // LOAD event: check for SHORTAGE or EXCESS
            if (expectedCount > 0 && actualCount < expectedCount) {
                const missingQty = expectedCount - actualCount;
                const missingGHUs = resolveMissingGhus(missingQty);

                await depsService.createOrAddDepsIncident(tx, {
                    cnId: cn.id,
                    bookingRequestId: cn.bookingId,
                    incidentLocation: 'Trip',
                    incidentEvent: 'Loading',
                    tripId,
                    depsType: 'Shortage',
                    incidentPkgQty: missingQty,
                    packageNumbers: missingGHUs.length ? missingGHUs : null,
                    incidentDescription: `Automatic Shortage detected during Load event (Expected: ${expectedCount}, Loaded: ${actualCount})`,
                    incidentDateTime: item.eventDateTime || item.loadDateTime || new Date(),
                    branchId: segment?.branchId || user?.branchId,
                }, user);
            } else if (actualCount > expectedCount) {
                const excessQty = actualCount - expectedCount;
                const excessGHUs = resolveExcessGhus();

                await depsService.createOrAddDepsIncident(tx, {
                    cnId: cn.id,
                    bookingRequestId: cn.bookingId,
                    incidentLocation: 'Trip',
                    incidentEvent: 'Loading',
                    tripId,
                    depsType: 'Excess',
                    incidentPkgQty: excessQty,
                    packageNumbers: excessGHUs.length ? excessGHUs : null,
                    incidentDescription: `Automatic Excess detected during Load event (Expected: ${expectedCount}, Loaded: ${actualCount})`,
                    incidentDateTime: item.eventDateTime || item.loadDateTime || new Date(),
                    branchId: segment?.branchId || user?.branchId,
                }, user);
            }
        } else if (isUnload) {
            const incidentBranchId = segment?.branchId || user?.branchId;
            const excessGHUs = resolveExcessGhus();
            const isUnloadShortage = unloadAlloc
                ? unloadAlloc.missingQty > 0
                : (expectedCount > 0 && actualCount < expectedCount);
            const isUnloadExcess = unloadAlloc
                ? unloadAlloc.excessQty > 0
                : (actualCount > expectedCount || excessGHUs.length > 0);

            // UNLOAD event: check BOTH SHORTAGE and EXCESS independently
            if (isUnloadShortage) {
                const missingQty = unloadAlloc ? unloadAlloc.missingQty : (expectedCount - actualCount);
                const missingGHUs = resolveMissingGhus(missingQty);

                const depsRes = await depsService.createOrAddDepsIncident(tx, {
                    cnId: cn.id,
                    bookingRequestId: cn.bookingId,
                    incidentLocation: 'Trip',
                    incidentEvent: 'Unloading',
                    tripId,
                    depsType: 'Shortage',
                    incidentPkgQty: missingQty,
                    packageNumbers: missingGHUs.length ? missingGHUs : null,
                    incidentDescription: `Automatic Shortage detected during Unload event (Expected: ${expectedCount}, Unloaded: ${actualCount})`,
                    incidentDateTime: item.eventDateTime || item.unloadDateTime || new Date(),
                    branchId: incidentBranchId,
                }, user);

                const createdIncident = depsRes?.processedIncidents?.[0] || depsRes?.incident;
                if (createdIncident) {
                    createdUnloadIncidents.push({
                        incident: createdIncident,
                        depsHeader: depsRes?.depsHeader,
                        cnNumber: cn.gcNumber,
                        depsType: 'Shortage',
                        branchId: incidentBranchId,
                    });
                }
            }

            if (isUnloadExcess) {
                const excessQty = unloadAlloc
                    ? unloadAlloc.excessQty
                    : Math.max(actualCount - expectedCount, excessGHUs.length);

                const depsRes = await depsService.createOrAddDepsIncident(tx, {
                    cnId: cn.id,
                    bookingRequestId: cn.bookingId,
                    incidentLocation: 'Trip',
                    incidentEvent: 'Unloading',
                    tripId,
                    depsType: 'Excess',
                    incidentPkgQty: excessQty,
                    packageNumbers: excessGHUs.length ? excessGHUs : null,
                    incidentDescription: `Automatic Excess detected during Unload event (Expected: ${expectedCount}, Unloaded: ${actualCount})`,
                    incidentDateTime: item.eventDateTime || item.unloadDateTime || new Date(),
                    branchId: incidentBranchId,
                }, user);

                const createdIncident = depsRes?.processedIncidents?.[0] || depsRes?.incident;
                if (createdIncident) {
                    createdUnloadIncidents.push({
                        incident: createdIncident,
                        depsHeader: depsRes?.depsHeader,
                        cnNumber: cn.gcNumber,
                        depsType: 'Excess',
                        branchId: incidentBranchId,
                    });
                }
            }
        }
    }

    return { createdIncidents: createdUnloadIncidents };
};

/**
 * Updates an existing DEPS Incident or Header
 */
depsService.updateDepsIncident = async (db, id, updatePayload, user) => {
    const tx = db || prisma;
    const payload = updatePayload || {};
    const targetId = id || payload.id || payload.depsCaseId || payload.depsHeaderId || payload.cnId;
    if (!targetId) throw AppError.badRequest('id or cnId is required to update DEPS record');

    const clientId = user?.clientId || 1000;
    const companyId = user?.companyId;

    // 1. If payload has incidents array, sync all incidents on the DEPS case
    if (Array.isArray(payload.incidents)) {
        let depsHeader = await tx.OM_DEPS_Header.findUnique({
            where: { id: targetId }
        });

        if (!depsHeader) {
            const inc = await tx.OM_DEPS_Incident.findUnique({
                where: { id: targetId },
                include: { depsCase: true }
            });
            if (inc?.depsCase) {
                depsHeader = inc.depsCase;
            }
        }

        if (!depsHeader) {
            depsHeader = await tx.OM_DEPS_Header.findFirst({
                where: {
                    OR: [
                        { cnId: targetId },
                        ...(payload.cnId ? [{ cnId: payload.cnId }] : [])
                    ]
                }
            });
        }

        if (depsHeader) {
            return await upsertDepsIncidents(tx, depsHeader, payload.incidents, {
                clientId: depsHeader.clientId || clientId,
                companyId: depsHeader.companyId || companyId,
                user,
                fallbackPayload: payload,
                replaceIncidents: true,
            });
        }

        // If no DEPS header found at all, create it!
        if (payload.cnId || targetId) {
            return await depsService.createOrAddDepsIncident(tx, { ...payload, cnId: payload.cnId || targetId }, user);
        }
    }

    // 2. Single incident update
    const incident = await tx.OM_DEPS_Incident.findUnique({
        where: { id: targetId },
        include: { depsCase: true }
    });

    if (incident) {
        const {
            incidentDescription,
            damageType,
            damageSeverity,
            damageRemark,
            incidentClaimAmount,
            depsType,
            depsIncidentStatusId,
            depsReasonId,
            incidentPkgQty,
            packageNumbers,
            photosVideos,
            customerEvidence,
            assessedClaimAmount,
            recoverySettledAmount,
            driverRemarks,
            supervisorRemarks,
            investigatorId,
            investigatorName,
            investigationFindingId,
            investigationFindingRemarks,
            recoverySettlementModeId,
            responsiblePersons,
        } = payload;

        let resolvedFindingId = investigationFindingId;
        if (resolvedFindingId && String(resolvedFindingId).trim().length < 25) {
            resolvedFindingId = await resolveDepsGeneralCode(tx, {
                clientId: incident.clientId,
                companyId: incident.companyId,
                codeType: 'DepsInvestigationFinding',
                preferredValue: resolvedFindingId
            });
        }

        let resolvedModeId = recoverySettlementModeId;
        if (resolvedModeId && String(resolvedModeId).trim().length < 25) {
            resolvedModeId = await resolveDepsGeneralCode(tx, {
                clientId: incident.clientId,
                companyId: incident.companyId,
                codeType: 'DepsSettlementMode',
                preferredValue: resolvedModeId
            });
        }

        let resolvedInvestigatorName = investigatorName;
        if (investigatorId && !resolvedInvestigatorName) {
            const u = await tx.MST_ADM_User.findFirst({ where: { id: investigatorId }, select: { name: true } });
            if (u) resolvedInvestigatorName = u.name;
        }

        const updatedIncident = await tx.OM_DEPS_Incident.update({
            where: { id: targetId },
            data: {
                ...(incidentDescription ? { incidentDescription } : {}),
                ...(damageType ? { damageType } : {}),
                ...(damageSeverity ? { damageSeverity } : {}),
                ...(damageRemark ? { damageRemark } : {}),
                ...(incidentClaimAmount !== undefined ? { incidentClaimAmount: Number(incidentClaimAmount) } : {}),
                ...(depsType ? { depsType } : {}),
                ...(depsIncidentStatusId ? { depsIncidentStatusId } : {}),
                ...(depsReasonId ? { depsReasonId } : {}),
                ...(incidentPkgQty !== undefined ? { incidentPkgQty: Number(incidentPkgQty) } : {}),
                ...(packageNumbers ? { packageNumbers } : {}),
                ...(photosVideos ? { photosVideos } : {}),
                ...(customerEvidence ? { customerEvidence } : {}),
                ...(assessedClaimAmount !== undefined ? { assessedClaimAmount: Number(assessedClaimAmount) } : {}),
                ...(recoverySettledAmount !== undefined ? { recoverySettledAmount: Number(recoverySettledAmount) } : {}),
                ...(driverRemarks ? { driverRemarks } : {}),
                ...(supervisorRemarks ? { supervisorRemarks } : {}),
                ...(investigatorId !== undefined ? { investigatorId: investigatorId || null } : {}),
                ...(resolvedInvestigatorName !== undefined ? { investigatorName: resolvedInvestigatorName || null } : {}),
                ...(resolvedFindingId !== undefined ? { investigationFindingId: resolvedFindingId || null } : {}),
                ...(investigationFindingRemarks !== undefined ? { investigationFindingRemarks } : {}),
                ...(resolvedModeId !== undefined ? { recoverySettlementModeId: resolvedModeId || null } : {}),
                updateBy: user?.name || 'System',
                updateAt: new Date(),
            }
        });

        // Sync responsible persons if provided
        if (Array.isArray(responsiblePersons)) {
            const incomingIds = responsiblePersons.map(r => r && r.id).filter(Boolean);
            await tx.OM_DEPS_Incident_Responsible_Person.deleteMany({
                where: {
                    depsIncidentId: incident.id,
                    ...(incomingIds.length > 0 ? { id: { notIn: incomingIds } } : {})
                }
            });

            for (const rp of responsiblePersons) {
                let roleName = rp.roleName;
                if (!roleName && rp.roleId) {
                    const r = await tx.MST_GBL_Role.findFirst({ where: { id: rp.roleId }, select: { roleName: true } });
                    roleName = r?.roleName || null;
                }
                let userName = rp.userName;
                if (!userName && rp.userId) {
                    const u = await tx.MST_ADM_User.findFirst({ where: { id: rp.userId }, select: { name: true } });
                    userName = u?.name || null;
                }

                const recPercentage = Number(rp.recoveryPercentage || 0);
                let recAmount = Number(rp.recoveryAmount || 0);
                if (!recAmount && recPercentage > 0 && recoverySettledAmount) {
                    recAmount = (Number(recoverySettledAmount) * recPercentage) / 100;
                }

                const rpData = {
                    roleId: rp.roleId || null,
                    roleName: roleName || null,
                    userId: rp.userId || null,
                    userName: userName || null,
                    recoveryPercentage: recPercentage,
                    recoveryAmount: recAmount,
                    remarks: rp.remarks || null,
                    updateBy: user?.name || 'System',
                    updateAt: new Date(),
                };

                let existingRow = null;
                if (rp.id) {
                    existingRow = await tx.OM_DEPS_Incident_Responsible_Person.findFirst({
                        where: { id: rp.id, depsIncidentId: incident.id }
                    });
                }

                if (existingRow) {
                    await tx.OM_DEPS_Incident_Responsible_Person.update({
                        where: { id: existingRow.id },
                        data: rpData
                    });
                } else {
                    await tx.OM_DEPS_Incident_Responsible_Person.create({
                        data: {
                            depsIncidentId: incident.id,
                            ...rpData,
                            companyId: incident.companyId,
                            clientId: incident.clientId,
                            createdBy: user?.name || 'System',
                            createdById: user?.id || 'System',
                            createdByRole: user?.role || 'System',
                        }
                    });
                }
            }
        }

        if (incidentClaimAmount !== undefined || recoverySettledAmount !== undefined) {
            const agg = await tx.OM_DEPS_Incident.aggregate({
                where: { depsCaseId: incident.depsCaseId },
                _sum: { incidentClaimAmount: true, recoverySettledAmount: true }
            });

            await tx.OM_DEPS_Header.update({
                where: { id: incident.depsCaseId },
                data: {
                    ...(incidentClaimAmount !== undefined ? { totalClaimAmount: agg._sum.incidentClaimAmount || 0 } : {}),
                    ...(recoverySettledAmount !== undefined ? { totalSettledAmount: agg._sum.recoverySettledAmount || 0 } : {}),
                    updateBy: user?.name || 'System',
                    updateAt: new Date(),
                }
            });
        }

        if (packageNumbers !== undefined || depsType !== undefined) {
            await updateDepsCountsOnCnAndLabelSerials(tx, incident.depsCase.cnId);
        }

        return { incident: updatedIncident };
    }

    // 3. Single header update
    let depsHeader = await tx.OM_DEPS_Header.findUnique({
        where: { id: targetId }
    });

    if (!depsHeader && payload.cnId) {
        depsHeader = await tx.OM_DEPS_Header.findFirst({
            where: { cnId: payload.cnId }
        });
    }

    if (depsHeader) {
        const { depsCaseStatusId, remarks, totalSettledAmount } = payload;

        const updatedHeader = await tx.OM_DEPS_Header.update({
            where: { id: depsHeader.id },
            data: {
                ...(depsCaseStatusId ? { depsCaseStatusId } : {}),
                ...(remarks ? { remarks } : {}),
                ...(totalSettledAmount !== undefined ? { totalSettledAmount: Number(totalSettledAmount) } : {}),
                updateBy: user?.name || 'System',
                updateAt: new Date(),
            }
        });

        return { depsHeader: updatedHeader };
    }

    throw AppError.notFound(`DEPS Record with ID ${targetId} not found`);
};

/**
 * Fetches DEPS Header & selected Incident details for Incident Investigation
 * Display:
 * - DEPS Incident#
 * - DEPS Case#
 * - CN#
 * - BR#
 * - Customer
 * - Investigator Name & User id
 * - Investigation Finding (Quick Code)
 * - Incident or Claim Amount
 * - Recovery / Settled Amount
 * - Recovery / Customer Settlement Mode (Quick Code)
 * - Responsible Persons (Multiple row table)
 */
depsService.getInvestigationDetails = async (db, params = {}, user = {}) => {
    const tx = db || prisma;
    const clientId = user?.clientId;
    const companyId = user?.companyId;

    const rawId = params.depsIncidentId || params.incidentId || params.depsCaseId || params.caseId || params.id || params.depsIncidentNumber || params.depsCaseNumber || params.cnId || params.cnNumber;

    if (!rawId) {
        throw AppError.badRequest('Incident ID/Number, Case ID/Number, or CN is required');
    }

    const targetStr = String(rawId).trim();

    // 1. Try finding by incident ID or depsIncidentNumber
    let incident = await tx.OM_DEPS_Incident.findFirst({
        where: {
            OR: [
                { id: targetStr },
                { depsIncidentNumber: targetStr },
                { depsIncidentNumber: { equals: targetStr, mode: 'insensitive' } }
            ],
            ...(clientId ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId } : {}),
        },
        include: {
            depsCase: {
                include: {
                    cn: true,
                    bookingRequest: true,
                    customer: true,
                    bookingBranch: true,
                    deliveryBranch: true,
                    depsCaseStatus: true,
                    consignor: true,
                    consignee: true,
                }
            },
            investigationFinding: true,
            recoverySettlementMode: true,
            depsIncidentStatus: true,
            depsReason: true,
            trip: { select: { id: true, tripNumber: true } },
            vehicle: { select: { id: true, vehicleNumber: true } },
            driver: { select: { id: true, name: true, code: true, mobile: true } },
            responsiblePersons: {
                orderBy: { createdAt: 'asc' }
            }
        }
    });

    let depsHeader = null;

    if (incident) {
        depsHeader = incident.depsCase;
    } else {
        // 2. Try finding by DEPS Case ID or Case Number
        depsHeader = await tx.OM_DEPS_Header.findFirst({
            where: {
                OR: [
                    { id: targetStr },
                    { depsCaseNumber: targetStr },
                    { depsCaseNumber: { equals: targetStr, mode: 'insensitive' } }
                ],
                ...(clientId ? { clientId: Number(clientId) } : {}),
                ...(companyId ? { companyId } : {}),
            },
            include: {
                cn: true,
                bookingRequest: true,
                customer: true,
                bookingBranch: true,
                deliveryBranch: true,
                depsCaseStatus: true,
                consignor: true,
                consignee: true,
                incidents: {
                    include: {
                        investigationFinding: true,
                        recoverySettlementMode: true,
                        depsIncidentStatus: true,
                        depsReason: true,
                        responsiblePersons: {
                            orderBy: { createdAt: 'asc' }
                        }
                    },
                    orderBy: { createdAt: 'asc' }
                }
            }
        });

        // 3. Try finding by CN ID or GC Number
        if (!depsHeader) {
            const cn = await tx.OM_CN_Header.findFirst({
                where: {
                    OR: [
                        { id: targetStr },
                        { gcNumber: targetStr },
                        { gcNumber: { equals: targetStr, mode: 'insensitive' } }
                    ],
                    ...(clientId ? { clientId: Number(clientId) } : {}),
                },
                select: { id: true }
            });

            if (cn) {
                depsHeader = await tx.OM_DEPS_Header.findFirst({
                    where: {
                        cnId: cn.id,
                        ...(clientId ? { clientId: Number(clientId) } : {}),
                        ...(companyId ? { companyId } : {}),
                    },
                    include: {
                        cn: true,
                        bookingRequest: true,
                        customer: true,
                        bookingBranch: true,
                        deliveryBranch: true,
                        depsCaseStatus: true,
                        consignor: true,
                        consignee: true,
                        incidents: {
                            include: {
                                investigationFinding: true,
                                recoverySettlementMode: true,
                                depsIncidentStatus: true,
                                depsReason: true,
                                responsiblePersons: {
                                    orderBy: { createdAt: 'asc' }
                                }
                            },
                            orderBy: { createdAt: 'asc' }
                        }
                    }
                });
            }
        }

        if (!depsHeader) {
            throw AppError.notFound(`DEPS Record not found for '${targetStr}'`);
        }

        // If specific incident requested, find it in incidents list
        const subIncidentId = params.depsIncidentId || params.incidentId || params.depsIncidentNumber;
        if (subIncidentId && Array.isArray(depsHeader.incidents)) {
            const subStr = String(subIncidentId).trim().toLowerCase();
            incident = depsHeader.incidents.find(i =>
                String(i.id).toLowerCase() === subStr ||
                String(i.depsIncidentNumber).toLowerCase() === subStr
            );
        }

        // Otherwise default to first incident
        if (!incident && Array.isArray(depsHeader.incidents) && depsHeader.incidents.length > 0) {
            incident = depsHeader.incidents[0];
        }
    }

    // Fetch sibling incidents list for selection dropdown
    let incidentsList = [];
    if (depsHeader) {
        incidentsList = await tx.OM_DEPS_Incident.findMany({
            where: { depsCaseId: depsHeader.id },
            select: {
                id: true,
                depsIncidentNumber: true,
                depsType: true,
                incidentClaimAmount: true,
                assessedClaimAmount: true,
                recoverySettledAmount: true,
                depsIncidentStatusId: true,
                depsIncidentStatus: {
                    select: { id: true, codeValue: true, description: true }
                },
                investigatorId: true,
                investigatorName: true,
                createdAt: true,
            },
            orderBy: { createdAt: 'asc' }
        });
    }

    const selectedIncidentFormatted = incident ? {
        id: incident.id,
        depsIncidentNumber: incident.depsIncidentNumber,
        depsCaseId: depsHeader?.id || incident.depsCaseId,
        depsCaseNumber: depsHeader?.depsCaseNumber || null,
        cnId: depsHeader?.cnId || null,
        cnNumber: depsHeader?.cn?.gcNumber || null,
        bookingRequestId: depsHeader?.bookingRequestId || null,
        brNumber: depsHeader?.bookingRequest?.bookingNo || null,
        customerId: depsHeader?.customerId || null,
        customerName: depsHeader?.customer?.customerName || depsHeader?.consignorName || null,
        investigatorId: incident.investigatorId || null,
        investigatorName: incident.investigatorName || null,
        investigationFindingId: incident.investigationFindingId || null,
        investigationFinding: incident.investigationFinding || null,
        investigationFindingRemarks: incident.investigationFindingRemarks || null,
        incidentClaimAmount: Number(incident.incidentClaimAmount || 0),
        assessedClaimAmount: incident.assessedClaimAmount !== null && incident.assessedClaimAmount !== undefined ? Number(incident.assessedClaimAmount) : null,
        recoverySettledAmount: incident.recoverySettledAmount !== null && incident.recoverySettledAmount !== undefined ? Number(incident.recoverySettledAmount) : null,
        recoverySettlementModeId: incident.recoverySettlementModeId || null,
        recoverySettlementMode: incident.recoverySettlementMode || null,
        depsIncidentStatusId: incident.depsIncidentStatusId || null,
        depsIncidentStatus: incident.depsIncidentStatus || null,
        depsType: incident.depsType,
        incidentLocation: incident.incidentLocation,
        incidentEvent: incident.incidentEvent,
        incidentDateTime: incident.incidentDateTime,
        incidentReportingDateTime: incident.incidentReportingDateTime,
        reportDate: incident.reportDate,
        incidentDescription: incident.incidentDescription,
        damageType: incident.damageType,
        damageSeverity: incident.damageSeverity,
        damageRemark: incident.damageRemark,
        incidentReportedBy: incident.incidentReportedBy,
        customerRefNo: incident.customerRefNo,
        incidentPkgQty: incident.incidentPkgQty,
        packageNumbers: incident.packageNumbers,
        cnInvoiceQty: incident.cnInvoiceQty,
        cnInvoiceValue: incident.cnInvoiceValue,
        sealStatus: incident.sealStatus,
        insurance: incident.insurance,
        customerEvidence: incident.customerEvidence,
        photosVideos: incident.photosVideos,
        podAttachmentUrl: incident.podAttachmentUrl,
        customerSignatureUrl: incident.customerSignatureUrl,
        driverRemarks: incident.driverRemarks,
        supervisorRemarks: incident.supervisorRemarks,
        gpsLocation: incident.gpsLocation,
        trip: incident.trip || null,
        vehicle: incident.vehicle || null,
        driver: incident.driver ? {
            id: incident.driver.id,
            name: incident.driver.name,
            code: incident.driver.code,
            mobile: incident.driver.mobile,
            driverName: incident.driver.name,
            mobileNo: incident.driver.mobile,
        } : null,
        responsiblePersons: Array.isArray(incident.responsiblePersons) ? incident.responsiblePersons : [],
        createdAt: incident.createdAt,
        updateAt: incident.updateAt,
    } : null;

    const depsHeaderFormatted = depsHeader ? {
        id: depsHeader.id,
        depsCaseNumber: depsHeader.depsCaseNumber,
        cnId: depsHeader.cnId,
        cnNumber: depsHeader.cn?.gcNumber || null,
        bookingRequestId: depsHeader.bookingRequestId || null,
        brNumber: depsHeader.bookingRequest?.bookingNo || null,
        customerId: depsHeader.customerId || null,
        customerName: depsHeader.customer?.customerName || depsHeader.consignorName || null,
        consignorId: depsHeader.consignorId,
        consignorName: depsHeader.consignorName,
        consigneeId: depsHeader.consigneeId,
        consigneeName: depsHeader.consigneeName,
        bookingBranchId: depsHeader.bookingBranchId,
        bookingBranch: depsHeader.bookingBranch || null,
        deliveryBranchId: depsHeader.deliveryBranchId,
        deliveryBranch: depsHeader.deliveryBranch || null,
        depsCaseStatusId: depsHeader.depsCaseStatusId,
        depsCaseStatus: depsHeader.depsCaseStatus || null,
        totalClaimAmount: Number(depsHeader.totalClaimAmount || 0),
        totalSettledAmount: Number(depsHeader.totalSettledAmount || 0),
        totalIncidents: depsHeader.totalIncidents || 0,
        remarks: depsHeader.remarks,
        companyId: depsHeader.companyId,
        clientId: depsHeader.clientId,
        createdAt: depsHeader.createdAt,
        updateAt: depsHeader.updateAt,
    } : null;

    return {
        depsHeader: depsHeaderFormatted,
        incidentsList,
        selectedIncident: selectedIncidentFormatted,
    };
};

/**
 * Saves or updates investigation for a DEPS incident, syncs responsible persons,
 * and updates totalSettledAmount on DEPS Header.
 */
depsService.saveInvestigation = async (db, incidentId, params = {}, user = {}) => {
    const tx = db || prisma;
    const targetIncidentId = incidentId || params.depsIncidentId || params.incidentId || params.id;
    if (!targetIncidentId) {
        throw AppError.badRequest('Incident ID is required to save investigation');
    }

    const clientId = user?.clientId;
    const companyId = user?.companyId;

    const incident = await tx.OM_DEPS_Incident.findFirst({
        where: {
            OR: [
                { id: targetIncidentId },
                { depsIncidentNumber: targetIncidentId }
            ],
            ...(clientId ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId } : {}),
        },
        include: { depsCase: true }
    });

    if (!incident) {
        throw AppError.notFound(`DEPS Incident with ID/Number '${targetIncidentId}' not found`);
    }

    let investigatorName = params.investigatorName;
    if (params.investigatorId && !investigatorName) {
        const u = await tx.MST_ADM_User.findFirst({ where: { id: params.investigatorId }, select: { name: true } });
        if (u) investigatorName = u.name;
    }

    let investigationFindingId = params.investigationFindingId;
    if (investigationFindingId && String(investigationFindingId).trim().length < 25) {
        investigationFindingId = await resolveDepsGeneralCode(tx, {
            clientId: clientId || incident.clientId,
            companyId: companyId || incident.companyId,
            codeType: 'DepsInvestigationFinding',
            preferredValue: investigationFindingId
        });
    }

    let recoverySettlementModeId = params.recoverySettlementModeId;
    if (recoverySettlementModeId && String(recoverySettlementModeId).trim().length < 25) {
        recoverySettlementModeId = await resolveDepsGeneralCode(tx, {
            clientId: clientId || incident.clientId,
            companyId: companyId || incident.companyId,
            codeType: 'DepsSettlementMode',
            preferredValue: recoverySettlementModeId
        });
    }

    await tx.OM_DEPS_Incident.update({
        where: { id: incident.id },
        data: {
            ...(params.investigatorId !== undefined ? { investigatorId: params.investigatorId || null } : {}),
            ...(investigatorName !== undefined ? { investigatorName: investigatorName || null } : {}),
            ...(investigationFindingId !== undefined ? { investigationFindingId: investigationFindingId || null } : {}),
            ...(params.investigationFindingRemarks !== undefined ? { investigationFindingRemarks: params.investigationFindingRemarks || null } : {}),
            ...(params.assessedClaimAmount !== undefined ? { assessedClaimAmount: Number(params.assessedClaimAmount) } : {}),
            ...(params.recoverySettledAmount !== undefined ? { recoverySettledAmount: Number(params.recoverySettledAmount) } : {}),
            ...(recoverySettlementModeId !== undefined ? { recoverySettlementModeId: recoverySettlementModeId || null } : {}),
            ...(params.depsIncidentStatusId ? { depsIncidentStatusId: params.depsIncidentStatusId } : {}),
            ...(params.supervisorRemarks !== undefined ? { supervisorRemarks: params.supervisorRemarks } : {}),
            updateBy: user?.name || 'System',
            updateAt: new Date(),
        }
    });

    // Sync Responsible Persons table
    if (Array.isArray(params.responsiblePersons)) {
        const incomingIds = params.responsiblePersons
            .map(r => r && r.id)
            .filter(id => id && id !== 'null' && id !== 'undefined');

        await tx.OM_DEPS_Incident_Responsible_Person.deleteMany({
            where: {
                depsIncidentId: incident.id,
                ...(incomingIds.length > 0 ? { id: { notIn: incomingIds } } : {})
            }
        });

        for (const rp of params.responsiblePersons) {
            let roleName = rp.roleName;
            if (!roleName && rp.roleId) {
                const r = await tx.MST_GBL_Role.findFirst({ where: { id: rp.roleId }, select: { roleName: true } });
                roleName = r?.roleName || null;
            }

            let userName = rp.userName;
            if (!userName && rp.userId) {
                const u = await tx.MST_ADM_User.findFirst({ where: { id: rp.userId }, select: { name: true } });
                userName = u?.name || null;
            }

            const recPercentage = Number(rp.recoveryPercentage || 0);
            let recAmount = Number(rp.recoveryAmount || 0);
            if (!recAmount && recPercentage > 0 && params.recoverySettledAmount) {
                recAmount = (Number(params.recoverySettledAmount) * recPercentage) / 100;
            }

            const personData = {
                roleId: rp.roleId || null,
                roleName: roleName || null,
                userId: rp.userId || null,
                userName: userName || null,
                recoveryPercentage: recPercentage,
                recoveryAmount: recAmount,
                remarks: rp.remarks || null,
                updateBy: user?.name || 'System',
                updateAt: new Date(),
            };

            let existingRow = null;
            if (rp.id && rp.id !== 'null' && rp.id !== 'undefined') {
                existingRow = await tx.OM_DEPS_Incident_Responsible_Person.findFirst({
                    where: { id: rp.id, depsIncidentId: incident.id }
                });
            }

            if (existingRow) {
                await tx.OM_DEPS_Incident_Responsible_Person.update({
                    where: { id: existingRow.id },
                    data: personData
                });
            } else {
                await tx.OM_DEPS_Incident_Responsible_Person.create({
                    data: {
                        depsIncidentId: incident.id,
                        ...personData,
                        companyId: incident.companyId,
                        clientId: incident.clientId,
                        createdBy: user?.name || 'System',
                        createdById: user?.id || 'System',
                        createdByRole: user?.role || 'System',
                    }
                });
            }
        }
    }

    // Recalculate totals on DEPS Header (sum of recovery settled amounts across all incidents)
    const agg = await tx.OM_DEPS_Incident.aggregate({
        where: { depsCaseId: incident.depsCaseId },
        _sum: { recoverySettledAmount: true, incidentClaimAmount: true }
    });

    const totalSettledAmount = Number(agg._sum.recoverySettledAmount || 0);
    const totalClaimAmount = Number(agg._sum.incidentClaimAmount || 0);

    await tx.OM_DEPS_Header.update({
        where: { id: incident.depsCaseId },
        data: {
            totalSettledAmount,
            totalClaimAmount,
            updateBy: user?.name || 'System',
            updateAt: new Date(),
        }
    });

    return await depsService.getInvestigationDetails(tx, { depsIncidentId: incident.id }, user);
};

/**
 * Creates a responsible person row for an incident
 */
depsService.addResponsiblePerson = async (db, params = {}, user = {}) => {
    const tx = db || prisma;
    const { depsIncidentId, roleId, roleName: rawRoleName, userId, userName: rawUserName, recoveryPercentage, recoveryAmount: rawRecAmount, remarks } = params;
    if (!depsIncidentId) {
        throw AppError.badRequest('depsIncidentId is required');
    }

    const incident = await tx.OM_DEPS_Incident.findUnique({
        where: { id: depsIncidentId }
    });
    if (!incident) {
        throw AppError.notFound(`Incident with ID '${depsIncidentId}' not found`);
    }

    let roleName = rawRoleName;
    if (!roleName && roleId) {
        const r = await tx.MST_GBL_Role.findFirst({ where: { id: roleId }, select: { roleName: true } });
        roleName = r?.roleName || null;
    }

    let userName = rawUserName;
    if (!userName && userId) {
        const u = await tx.MST_ADM_User.findFirst({ where: { id: userId }, select: { name: true } });
        userName = u?.name || null;
    }

    const recPct = Number(recoveryPercentage || 0);
    let recAmt = Number(rawRecAmount || 0);
    if (!recAmt && recPct > 0 && incident.recoverySettledAmount) {
        recAmt = (Number(incident.recoverySettledAmount) * recPct) / 100;
    }

    return await tx.OM_DEPS_Incident_Responsible_Person.create({
        data: {
            depsIncidentId: incident.id,
            roleId: roleId || null,
            roleName: roleName || null,
            userId: userId || null,
            userName: userName || null,
            recoveryPercentage: recPct,
            recoveryAmount: recAmt,
            remarks: remarks || null,
            companyId: incident.companyId,
            clientId: incident.clientId,
            createdBy: user?.name || 'System',
            createdById: user?.id || 'System',
            createdByRole: user?.role || 'System',
        }
    });
};

/**
 * Updates an existing responsible person row
 */
depsService.updateResponsiblePerson = async (db, id, params = {}, user = {}) => {
    const tx = db || prisma;
    const targetId = id || params.id;
    if (!targetId) throw AppError.badRequest('id is required');

    const existing = await tx.OM_DEPS_Incident_Responsible_Person.findUnique({
        where: { id: targetId }
    });
    if (!existing) {
        throw AppError.notFound(`Responsible person record '${targetId}' not found`);
    }

    let roleName = params.roleName;
    if (!roleName && params.roleId) {
        const r = await tx.MST_GBL_Role.findFirst({ where: { id: params.roleId }, select: { roleName: true } });
        roleName = r?.roleName || null;
    }

    let userName = params.userName;
    if (!userName && params.userId) {
        const u = await tx.MST_ADM_User.findFirst({ where: { id: params.userId }, select: { name: true } });
        userName = u?.name || null;
    }

    return await tx.OM_DEPS_Incident_Responsible_Person.update({
        where: { id: targetId },
        data: {
            ...(params.roleId !== undefined ? { roleId: params.roleId || null } : {}),
            ...(roleName !== undefined ? { roleName: roleName || null } : {}),
            ...(params.userId !== undefined ? { userId: params.userId || null } : {}),
            ...(userName !== undefined ? { userName: userName || null } : {}),
            ...(params.recoveryPercentage !== undefined ? { recoveryPercentage: Number(params.recoveryPercentage) } : {}),
            ...(params.recoveryAmount !== undefined ? { recoveryAmount: Number(params.recoveryAmount) } : {}),
            ...(params.remarks !== undefined ? { remarks: params.remarks || null } : {}),
            updateBy: user?.name || 'System',
            updateAt: new Date(),
        }
    });
};

/**
 * Deletes a responsible person row
 */
depsService.deleteResponsiblePerson = async (db, id, user = {}) => {
    const tx = db || prisma;
    const targetId = id;
    if (!targetId) throw AppError.badRequest('id is required');

    const existing = await tx.OM_DEPS_Incident_Responsible_Person.findUnique({
        where: { id: targetId }
    });
    if (!existing) {
        throw AppError.notFound(`Responsible person record '${targetId}' not found`);
    }

    const deleted = await tx.OM_DEPS_Incident_Responsible_Person.delete({
        where: { id: targetId }
    });

    return {
        message: 'Responsible person deleted successfully',
        data: deleted
    };
};

/**
 * Lists responsible persons for an incident
 */
depsService.listResponsiblePersons = async (db, depsIncidentId) => {
    const tx = db || prisma;
    if (!depsIncidentId) throw AppError.badRequest('depsIncidentId is required');

    return await tx.OM_DEPS_Incident_Responsible_Person.findMany({
        where: { depsIncidentId },
        orderBy: { createdAt: 'asc' }
    });
};

/**
 * Fetches Quick Code options for DEPS Incident Investigation
 */
depsService.getInvestigationConfig = async (db, { clientId, companyId } = {}) => {
    const tx = db || prisma;

    let findings = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: 'DepsInvestigationFinding',
            deleted: false,
            isActive: true,
            ...(clientId ? { clientId: { in: [Number(clientId), 1000] } } : {})
        },
        select: { id: true, codeValue: true, description: true }
    });

    if (findings.length === 0) {
        const defaultFindings = [
            'Packaging Defect',
            'Transit Rough Handling',
            'Loading / Unloading Negligence',
            'Theft / Pilferage',
            'Shortage at Hub',
            'Vehicle Accident',
            'Water / Rain Damage',
            'Human Error',
            'Other'
        ];
        for (const f of defaultFindings) {
            await resolveDepsGeneralCode(tx, {
                clientId,
                companyId,
                codeType: 'DepsInvestigationFinding',
                preferredValue: f
            });
        }
        findings = await tx.MST_GBL_GeneralCode.findMany({
            where: { codeType: 'DepsInvestigationFinding', deleted: false, isActive: true },
            select: { id: true, codeValue: true, description: true }
        });
    }

    let settlementModes = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: 'DepsSettlementMode',
            deleted: false,
            isActive: true,
            ...(clientId ? { clientId: { in: [Number(clientId), 1000] } } : {})
        },
        select: { id: true, codeValue: true, description: true }
    });

    if (settlementModes.length === 0) {
        const defaultModes = ['Credit Note', 'Insurance', 'Bank Transfer'];
        for (const m of defaultModes) {
            await resolveDepsGeneralCode(tx, {
                clientId,
                companyId,
                codeType: 'DepsSettlementMode',
                preferredValue: m
            });
        }
        settlementModes = await tx.MST_GBL_GeneralCode.findMany({
            where: { codeType: 'DepsSettlementMode', deleted: false, isActive: true },
            select: { id: true, codeValue: true, description: true }
        });
    }

    const statuses = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: 'DepsIncidentStatus',
            deleted: false,
            isActive: true,
            ...(clientId ? { clientId: { in: [Number(clientId), 1000] } } : {})
        },
        select: { id: true, codeValue: true, description: true }
    });

    return {
        investigationFindings: findings,
        settlementModes,
        incidentStatuses: statuses
    };
};

module.exports = depsService;
