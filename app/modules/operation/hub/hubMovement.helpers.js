const AppError = require("../../../shared/errors/AppError");
const commonUtility = require("../../../shared/helpers/commonUtility");

const buildHubMovementNumber = (prefix) => {
    const stamp = Date.now();
    const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    return `${prefix}-${stamp}-${rand}`;
};

const getCompanyIdFromRequest = (req) => req.headers['company'] || req.headers['companyId'] || null;

const getMovementContext = async (tx, {
    tripId,
    branchId,
    vehicleId,
    driverId,
    clientId,
    companyId
}) => {
    if (!tripId) throw AppError.badRequest('Trip ID is required.');
    if (!branchId) throw AppError.badRequest('Branch ID is required.');

    const trip = await tx.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            id: tripId,
            clientId,
            ...(companyId ? { companyId } : {})
        },
        select: {
            id: true,
            tripNumber: true,
            source: true,
            destination: true,
            vehicleId: true,
            driverId: true,
            vehicleNumber: true,
            driverName: true,
            clientId: true,
            companyId: true,
        }
    });

    if (!trip) throw AppError.notFound('Trip not found.');

    return {
        trip,
        vehicleId: vehicleId || trip.vehicleId,
        driverId: driverId || trip.driverId,
        vehicleNumber: trip.vehicleNumber || null,
        driverName: trip.driverName || null,
        branchId
    };
};

const getInventoryForMovement = async (tx, {
    docNumber,
    clientId,
    branchId = null,
    status = null,
}) => {
    let cnInv = null;

    if (branchId) {
        cnInv = await tx.HUB_INV_CN_Header.findFirst({
            where: {
                docNumber,
                branchId,
                ...(status ? { status } : {}),
                gc: {
                    is: {
                        clientId
                    }
                }
            },
            include: {
                gc: {
                    select: {
                        id: true,
                        bookingId: true,
                        clientId: true,
                        companyId: true,
                        shipmentDetails: {
                            include: {
                                labelSerials: true,
                            }
                        }
                    }
                },
                transactions: true,
                movementTransactions: {
                    select: {
                        id: true,
                        movementType: true,
                        action: true,
                        packageNumber: true,
                        hubCNInvDetailId: true,
                        eventDate: true,
                        createdAt: true,
                    }
                }
            }
        });
    }

    if (!cnInv) {
        cnInv = await tx.HUB_INV_CN_Header.findFirst({
            where: {
                docNumber,
                ...(status ? { status } : {}),
                gc: {
                    is: {
                        clientId
                    }
                }
            },
            include: {
                gc: {
                    select: {
                        id: true,
                        bookingId: true,
                        clientId: true,
                        companyId: true,
                        shipmentDetails: {
                            include: {
                                labelSerials: true,
                            }
                        }
                    }
                },
                transactions: true,
                movementTransactions: {
                    select: {
                        id: true,
                        movementType: true,
                        action: true,
                        packageNumber: true,
                        hubCNInvDetailId: true,
                        eventDate: true,
                        createdAt: true,
                    }
                }
            }
        });
    }

    if (!cnInv) {
        throw AppError.notFound(`CN Document not found for ${docNumber}.`);
    }

    return cnInv;
};

const getHubScanSession = async (tx, {
    sessionId,
    movementType,
    clientId,
    companyId = null,
    status = 'completed',
}) => {
    if (!sessionId) {
        throw AppError.badRequest('sessionId is required.');
    }

    const session = await tx.HUB_INV_Scan_Session_Header.findFirst({
        where: {
            id: sessionId,
            movementType,
            clientId,
            ...(companyId ? { companyId } : {}),
            ...(status ? { status } : {}),
        },
        include: {
            details: {
                where: { isRemoved: false },
                orderBy: { scannedAt: 'asc' },
            },
            trip: true,
            fcHeader: {
                include: {
                    details: true,
                }
            },
        }
    });

    if (!session) {
        throw AppError.notFound('Hub scan session not found.');
    }

    return session;
};

const getActiveSessionDetails = (session, {
    includeMissing = false,
} = {}) => {
    const details = Array.isArray(session?.details) ? session.details : [];
    return details.filter((item) => {
        if (item.isRemoved) return false;
        if (!includeMissing && item.status === 'missing') return false;
        return true;
    });
};

const getSessionDocNumbers = (session, options = {}) => {
    const details = getActiveSessionDetails(session, options);
    return [...new Set(details.map((item) => item.docNumber).filter(Boolean))];
};

const assertHubInventoryState = (cnInv, {
    branchId,
    allowedStatuses,
    expectedNextLocationId,
    requireScan = false,
    forbidConsolidated = false,
    requireConsolidated = false,
    consolidatedNumber,
} = {}) => {
    if (!cnInv) {
        throw AppError.notFound('Hub inventory not found.');
    }

    if (branchId && cnInv.branchId !== branchId) {
        throw AppError.unprocessable('Document does not belong to the current hub branch.');
    }

    if (Array.isArray(allowedStatuses) && allowedStatuses.length && !allowedStatuses.includes(cnInv.status)) {
        throw AppError.unprocessable(`Document is not in a valid status. Expected: ${allowedStatuses.join(', ')}`);
    }

    if (expectedNextLocationId && cnInv.nextLocationId !== expectedNextLocationId) {
        throw AppError.unprocessable('Document is not expected at this hub.');
    }

    if (requireScan && !hasHubInventoryScan(cnInv)) {
        throw AppError.unprocessable('Document must be scanned in hub inventory before this action.');
    }

    const isConsolidated = cnInv.receiveByDocType === 'FC' && !!cnInv.receiveByDocNumber;

    if (forbidConsolidated && isConsolidated) {
        throw AppError.unprocessable(`Document is already consolidated in ${cnInv.receiveByDocNumber}.`);
    }

    if (requireConsolidated) {
        if (!isConsolidated) {
            throw AppError.unprocessable('Document is not consolidated.');
        }

        if (consolidatedNumber && cnInv.receiveByDocNumber !== consolidatedNumber) {
            throw AppError.unprocessable(`Document is linked to another FC number: ${cnInv.receiveByDocNumber}.`);
        }
    }
};

const hasHubInventoryScan = (cnInv) => {
    if (cnInv?.scan) {
        return true;
    }

    const transactions = Array.isArray(cnInv?.transactions) ? cnInv.transactions : [];
    if (transactions.length > 0 && transactions.every((item) => item?.packageNumber && item?.scan === true)) {
        return true;
    }

    const movementTransactions = Array.isArray(cnInv?.movementTransactions) ? cnInv.movementTransactions : [];
    const hasReceiptHeaderScan = movementTransactions.some((item) => item?.movementType === 'receipt' && item?.action === 'scan-cn-receipt');
    if (hasReceiptHeaderScan) {
        return true;
    }

    const receiptScannedPackages = new Set(
        movementTransactions
            .filter((item) => item?.movementType === 'receipt')
            .filter((item) => typeof item?.action === 'string' && item.action.startsWith('scan-package-'))
            .filter((item) => item?.packageNumber)
            .map((item) => item.packageNumber)
    );

    return transactions.length > 0 && transactions.every((item) => item?.packageNumber && receiptScannedPackages.has(item.packageNumber));
};

const summarizeInventory = (cnInv) => {
    const totalWeight = (cnInv.transactions || []).reduce((sum, item) => sum + (Number(item.weight) || 0), 0);
    const totalVolume = (cnInv.transactions || []).reduce((sum, item) => sum + (Number(item.volume) || 0), 0);
    return { totalWeight, totalVolume };
};

const hasAllPackagesScanned = (cnInv) => {
    if (cnInv?.scan) return true;
    const transactions = Array.isArray(cnInv?.transactions) ? cnInv.transactions : [];
    return transactions.length > 0 && transactions.every((item) => item?.scan === true);
};

const getItemTime = (item) => {
    const raw = item?.eventDate || item?.createdAt;
    if (!raw) return 0;
    const time = new Date(raw).getTime();
    return Number.isNaN(time) ? 0 : time;
};

const getPurposeCutoffTime = (movementTransactions, purpose) => {
    const normalizedPurpose = String(purpose || 'inventory').toLowerCase();
    if (!Array.isArray(movementTransactions) || !movementTransactions.length) {
        return 0;
    }

    if (normalizedPurpose === 'consolidation') {
        let cutoff = 0;
        for (const item of movementTransactions) {
            if (item?.action === 'hub-freight-consolidate' || item?.action === 'hub-freight-deconsolidate') {
                const t = getItemTime(item);
                if (t > cutoff) cutoff = t;
            }
        }
        return cutoff;
    }

    if (normalizedPurpose === 'deconsolidation') {
        let latestConsolidate = 0;
        let latestDeconsolidate = 0;
        for (const item of movementTransactions) {
            if (item?.action === 'hub-freight-consolidate') {
                const t = getItemTime(item);
                if (t > latestConsolidate) latestConsolidate = t;
            }
            if (item?.action === 'hub-freight-deconsolidate') {
                const t = getItemTime(item);
                if (t > latestDeconsolidate) latestDeconsolidate = t;
            }
        }
        return Math.max(latestConsolidate, latestDeconsolidate);
    }

    return 0;
};

const hasAllPackagesScannedForPurpose = (cnInv, purpose = 'inventory') => {
    const normalizedPurpose = String(purpose || 'inventory').toLowerCase();
    if ((normalizedPurpose === 'inventory' || normalizedPurpose === 'consolidation') && (cnInv?.scan || hasHubInventoryScan(cnInv))) return true;
    const transactions = Array.isArray(cnInv?.transactions) ? cnInv.transactions : [];
    const movementTransactions = Array.isArray(cnInv?.movementTransactions) ? cnInv.movementTransactions : [];

    if (!transactions.length) {
        return false;
    }

    const cutoffTime = getPurposeCutoffTime(movementTransactions, normalizedPurpose);

    const hasHeaderScan = movementTransactions.some(
        (item) => item?.movementType === normalizedPurpose &&
            typeof item?.action === 'string' &&
            item.action.startsWith('scan-cn-') &&
            (cutoffTime === 0 || getItemTime(item) > cutoffTime)
    );
    if (hasHeaderScan) return true;

    const { scannedPackages } = getPurposePackageState(cnInv, purpose);
    return transactions.every((item) => {
        if (!item?.packageNumber) return false;
        const normKey = String(item.packageNumber).trim().toUpperCase();
        if (scannedPackages.has(item.packageNumber) || scannedPackages.has(normKey)) {
            return true;
        }
        const matchingSd = (cnInv.gc?.shipmentDetails || []).find((sd) => [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean).includes(item.packageNumber));
        const hasLabels = Array.isArray(matchingSd?.labelSerials) && matchingSd.labelSerials.length > 0;
        return Boolean(hasLabels && matchingSd.labelSerials.every((ls) => ls.serialNo && (scannedPackages.has(ls.serialNo) || scannedPackages.has(String(ls.serialNo).trim().toUpperCase()))));
    });
};

const getPurposePackageState = (cnInv, purpose = 'inventory') => {
    const normalizedPurpose = String(purpose || 'inventory').toLowerCase();
    const movementTransactions = Array.isArray(cnInv?.movementTransactions) ? cnInv.movementTransactions : [];
    const transactions = Array.isArray(cnInv?.transactions) ? cnInv.transactions : [];

    const scannedPackages = new Set();
    const damagedPackages = new Set();

    const cutoffTime = getPurposeCutoffTime(movementTransactions, normalizedPurpose);

    for (const item of movementTransactions) {
        if (item?.movementType === normalizedPurpose) {
            if (cutoffTime > 0 && getItemTime(item) <= cutoffTime) {
                continue;
            }
            if (typeof item?.action === 'string' && item.action.startsWith('scan-package-') && item?.packageNumber) {
                scannedPackages.add(item.packageNumber);
                scannedPackages.add(String(item.packageNumber).trim().toUpperCase());
            }
            if (typeof item?.action === 'string' && item.action.startsWith('damage-package-') && item?.packageNumber && item?.damaged === true) {
                damagedPackages.add(item.packageNumber);
                damagedPackages.add(String(item.packageNumber).trim().toUpperCase());
            }
        }
    }

    if (normalizedPurpose === 'inventory' || normalizedPurpose === 'consolidation') {
        for (const item of transactions) {
            if (item?.scan && item?.packageNumber) {
                scannedPackages.add(item.packageNumber);
                scannedPackages.add(String(item.packageNumber).trim().toUpperCase());
            }
            if (item?.damage && item?.packageNumber) {
                damagedPackages.add(item.packageNumber);
                damagedPackages.add(String(item.packageNumber).trim().toUpperCase());
            }
        }
    }

    return { scannedPackages, damagedPackages };
};

const getPurposeDocumentState = (cnInv, purpose = 'inventory') => {
    const normalizedPurpose = String(purpose || 'inventory').toLowerCase();
    const transactions = Array.isArray(cnInv?.transactions) ? cnInv.transactions : [];
    const movementTransactions = Array.isArray(cnInv?.movementTransactions) ? cnInv.movementTransactions : [];
    const { scannedPackages, damagedPackages } = getPurposePackageState(cnInv, purpose);
    const cutoffTime = getPurposeCutoffTime(movementTransactions, normalizedPurpose);

    const isHeaderScanned = Boolean(
        ((normalizedPurpose === 'inventory' || normalizedPurpose === 'consolidation') && cnInv?.scan) ||
        movementTransactions.some(
            (item) => item?.movementType === normalizedPurpose &&
                typeof item?.action === 'string' &&
                item.action.startsWith('scan-cn-') &&
                (cutoffTime === 0 || getItemTime(item) > cutoffTime)
        )
    );

    return {
        scan: isHeaderScanned || (transactions.length > 0 && transactions.every((item) => {
            if (!item?.packageNumber) return false;
            const normKey = String(item.packageNumber).trim().toUpperCase();
            if (scannedPackages.has(item.packageNumber) || scannedPackages.has(normKey)) {
                return true;
            }
            const matchingSd = (cnInv.gc?.shipmentDetails || []).find((sd) => [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean).includes(item.packageNumber));
            const hasLabels = Array.isArray(matchingSd?.labelSerials) && matchingSd.labelSerials.length > 0;
            return Boolean(hasLabels && matchingSd.labelSerials.every((ls) => ls.serialNo && (scannedPackages.has(ls.serialNo) || scannedPackages.has(String(ls.serialNo).trim().toUpperCase()))));
        })),
        damage: Boolean(cnInv?.damage) || transactions.some((item) => {
            if (!item?.packageNumber) return false;
            const normKey = String(item.packageNumber).trim().toUpperCase();
            if (damagedPackages.has(item.packageNumber) || damagedPackages.has(normKey)) {
                return true;
            }
            const matchingSd = (cnInv.gc?.shipmentDetails || []).find((sd) => [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean).includes(item.packageNumber));
            const hasLabels = Array.isArray(matchingSd?.labelSerials) && matchingSd.labelSerials.length > 0;
            return Boolean(hasLabels && matchingSd.labelSerials.some((ls) => ls.serialNo && (damagedPackages.has(ls.serialNo) || damagedPackages.has(String(ls.serialNo).trim().toUpperCase()))));
        }),
        scannedPackages,
        damagedPackages,
    };
};

const trackInventoryPackages = async (tx, cnInv, trackingPayload) => {
    for (const item of (cnInv.transactions || [])) {
        await commonUtility.packageTracking({
            packageNumber: item.packageNumber,
            bookingId: cnInv.gc?.bookingId,
            gcId: cnInv.gcId,
            clientId: cnInv.clientId ?? cnInv.gc?.clientId,
            companyId: cnInv.companyId ?? cnInv.gc?.companyId,
            tx,
            ...trackingPayload
        });
    }
};

const createHubInventoryTransaction = async (tx, payload) => {
    return tx.HUB_INV_CN_Transaction.create({
        data: payload
    });
};

const recordHubInventoryMovement = async (tx, {
    cnInv,
    movementType,
    action,
    scanType = null,
    sourceLocationId = null,
    targetLocationId = null,
    statusBefore = null,
    statusAfter = null,
    expectedPackages = null,
    processedPackages = null,
    missingPackages = 0,
    extraPackages = 0,
    damaged = false,
    remarks = null,
    eventDate = new Date(),
    hubCNInvDetailId = null,
    scanSessionId = null,
    hubReceivingId = null,
    hubLoadingId = null,
    fcId = null,
    tripId = null,
    includePackageRows = true,
    includeItemDamageInPackageRows = true,
    createdBy,
    createdById,
    createdByRole,
}) => {
    if (!cnInv?.id) {
        throw AppError.badRequest('Hub inventory is required for movement transaction.');
    }

    const resolvedClientId = cnInv.clientId ?? cnInv.gc?.clientId;
    const resolvedCompanyId = cnInv.companyId ?? cnInv.gc?.companyId;
    if (resolvedClientId === undefined || resolvedClientId === null) {
        throw AppError.badRequest('Client ID is required for hub movement transaction.');
    }

    const packageRows = Array.isArray(cnInv.transactions) ? cnInv.transactions : [];
    const resolvedExpectedPackages = expectedPackages ?? packageRows.length;
    const resolvedProcessedPackages = processedPackages ?? packageRows.length;

    await createHubInventoryTransaction(tx, {
        hubCNInvId: cnInv.id,
        hubCNInvDetailId,
        scanSessionId,
        hubReceivingId,
        hubLoadingId,
        fcId,
        tripId,
        movementType,
        action,
        scanType,
        docType: cnInv.docType,
        docNumber: cnInv.docNumber,
        sourceLocationId: sourceLocationId ?? cnInv.branchId ?? null,
        targetLocationId: targetLocationId ?? cnInv.nextLocationId ?? null,
        statusBefore,
        statusAfter,
        expectedPackages: Number(resolvedExpectedPackages || 0),
        processedPackages: Number(resolvedProcessedPackages || 0),
        missingPackages: Number(missingPackages || 0),
        extraPackages: Number(extraPackages || 0),
        damaged: Boolean(damaged),
        remarks,
        eventDate,
        clientId: resolvedClientId,
        companyId: resolvedCompanyId,
        createdBy,
        createdById,
        createdByRole,
    });

    if (!includePackageRows) {
        return;
    }

    for (const item of packageRows) {
        const isShortageItem = item.activityType === 'shortage';
        const isExcessItem = item.activityType === 'excess';
        await createHubInventoryTransaction(tx, {
            hubCNInvId: cnInv.id,
            hubCNInvDetailId: item.id,
            scanSessionId,
            hubReceivingId,
            hubLoadingId,
            fcId,
            tripId,
            movementType,
            action,
            scanType: 'package',
            docType: cnInv.docType,
            docNumber: cnInv.docNumber,
            packageNumber: item.packageNumber,
            sourceLocationId: sourceLocationId ?? cnInv.branchId ?? null,
            targetLocationId: targetLocationId ?? cnInv.nextLocationId ?? null,
            statusBefore,
            statusAfter,
            expectedPackages: isExcessItem ? 0 : 1,
            processedPackages: isShortageItem ? 0 : 1,
            missingPackages: isShortageItem ? 1 : 0,
            extraPackages: isExcessItem ? 1 : 0,
            damaged: Boolean(damaged || (includeItemDamageInPackageRows && item.damage)),
            remarks,
            eventDate,
            clientId: resolvedClientId,
            companyId: resolvedCompanyId,
            createdBy,
            createdById,
            createdByRole,
        });
    }
};

const normalizeInventoryToken = (val) => (val === undefined || val === null ? "" : String(val).trim().toLowerCase());

/**
 * Summarizes physical non-shortage/non-excess inventory currently held in a HUB_INV_CN_Header record.
 */
function summarizeHubCnInvActiveState(cnInv) {
    if (!cnInv || typeof cnInv !== "object") {
        return null;
    }

    const details = Array.isArray(cnInv.transactions) ? cnInv.transactions : [];
    const activeDetails = [];
    const shortageDetails = [];
    const excessDetails = [];
    const activeTokenSet = new Set();
    const shortageTokenSet = new Set();
    const excessTokenSet = new Set();

    for (const d of details) {
        const activityType = normalizeInventoryToken(d?.activityType);
        const token = normalizeInventoryToken(d?.packageNumber);
        if (activityType === "shortage") {
            shortageDetails.push(d);
            if (token) shortageTokenSet.add(token);
        } else if (activityType === "excess") {
            excessDetails.push(d);
            if (token) excessTokenSet.add(token);
        } else {
            activeDetails.push(d);
            if (token) activeTokenSet.add(token);
        }
    }

    const headerPackages = Number(cnInv.totalPackages ?? 0);
    let activePackageCount = 0;
    if (details.length === 0) {
        activePackageCount = headerPackages > 0 ? headerPackages : 0;
    } else if (activeDetails.length === 0) {
        activePackageCount = 0;
    } else if (headerPackages > 0) {
        activePackageCount = Math.max(0, headerPackages - shortageDetails.length);
    } else {
        activePackageCount = activeDetails.length;
    }

    const detailWeightSum = activeDetails.reduce((sum, d) => sum + Number(d?.weight || 0), 0);
    const detailVolumeSum = activeDetails.reduce((sum, d) => sum + Number(d?.volume || 0), 0);
    const ratio = headerPackages > 0 ? activePackageCount / headerPackages : (activePackageCount > 0 ? 1 : 0);

    const activeWeight = detailWeightSum > 0
        ? Math.round(detailWeightSum * 1000) / 1000
        : Math.round(Number(cnInv.totalWeight || 0) * ratio * 1000) / 1000;
    const activeVolume = detailVolumeSum > 0
        ? Math.round(detailVolumeSum * 1000) / 1000
        : Math.round(Number(cnInv.totalVolume || 0) * ratio * 1000) / 1000;

    return {
        cnInv,
        activeDetails,
        shortageDetails,
        excessDetails,
        activeTokenSet,
        shortageTokenSet,
        excessTokenSet,
        activePackageCount,
        shortageCount: shortageDetails.length,
        excessCount: excessDetails.length,
        activeWeight,
        activeVolume,
    };
}

/**
 * Filters a CN's shipmentDetails (OM_BR_Goods + serials/labelSerials) down to the packages
 * actually present in the supplied inventory snapshot (excluding shortages / partial remainders).
 */
function filterCnGoodsByInventoryState(cn, state) {
    if (!cn || !state) return cn;

    const shipmentDetails = Array.isArray(cn.shipmentDetails) ? cn.shipmentDetails : [];
    const targetCount = (state.activePackageCount !== null && state.activePackageCount !== undefined)
        ? Math.max(0, Number(state.activePackageCount))
        : null;
    const activeTokenSet = state.activeTokenSet instanceof Set ? state.activeTokenSet : new Set();
    const shortageTokenSet = state.shortageTokenSet instanceof Set ? state.shortageTokenSet : new Set();

    if (shipmentDetails.length === 0) {
        const basePkgs = Number(cn.totalPackages || 0);
        if (targetCount === null || targetCount >= basePkgs) return cn;
        const ratio = basePkgs > 0 ? targetCount / basePkgs : 0;
        return {
            ...cn,
            totalPackages: targetCount,
            totalWeight: Math.round(Number(cn.totalWeight ?? cn.loadWeight ?? 0) * ratio * 1000) / 1000,
            totalVolume: Math.round(Number(cn.totalVolume || 0) * ratio * 1000) / 1000,
        };
    }

    const rowSlotGroups = shipmentDetails.map((detail) => {
        const labelSerials = Array.isArray(detail.labelSerials) ? detail.labelSerials : [];
        const serials = Array.isArray(detail.serials) ? detail.serials : [];
        const declaredQty = Number(detail.totalPackages ?? detail.quantity ?? 0) || 0;
        const slotCount = Math.max(declaredQty, labelSerials.length, serials.length, 1);

        const rowMatched = activeTokenSet.size > 0 && [
            detail.ghuSrNo,
            detail.ghuCode,
            detail.ghuid,
            detail.id,
        ].some((val) => {
            const tok = normalizeInventoryToken(val);
            return tok && activeTokenSet.has(tok);
        });

        const slots = [];
        for (let i = 0; i < slotCount; i += 1) {
            const ls = labelSerials[i] || null;
            const sr = serials[i] || null;
            const slotTokens = [ls?.serialNo, ls?.id, sr?.serialNo, sr?.id]
                .map(normalizeInventoryToken)
                .filter(Boolean);
            const isShortage = shortageTokenSet.size > 0 && slotTokens.some((tok) => shortageTokenSet.has(tok));
            if (isShortage) continue;

            const slotMatched = activeTokenSet.size > 0 && slotTokens.some((tok) => activeTokenSet.has(tok));
            slots.push({ ls, sr, slotMatched, rowMatched, keep: false });
        }

        return { detail, totalSlotCount: slotCount, slots };
    });

    const candidateSlots = rowSlotGroups.flatMap((g) => g.slots);
    const effectiveCap = targetCount !== null ? Math.min(targetCount, candidateSlots.length) : candidateSlots.length;
    const hasAnySlotMatch = candidateSlots.some((s) => s.slotMatched);

    let picked = 0;
    if (hasAnySlotMatch) {
        for (const s of candidateSlots) {
            if (picked >= effectiveCap) break;
            if (s.slotMatched) {
                s.keep = true;
                picked += 1;
            }
        }
    }
    for (const s of candidateSlots) {
        if (picked >= effectiveCap) break;
        if (!s.keep && s.rowMatched) {
            s.keep = true;
            picked += 1;
        }
    }
    for (const s of candidateSlots) {
        if (picked >= effectiveCap) break;
        if (!s.keep) {
            s.keep = true;
            picked += 1;
        }
    }

    const filteredDetails = [];
    for (const group of rowSlotGroups) {
        const keptSlots = group.slots.filter((s) => s.keep);
        if (keptSlots.length === 0) continue;

        const ratio = group.totalSlotCount > 0 ? keptSlots.length / group.totalSlotCount : 1;
        const origWeight = Number(group.detail.totalWeight ?? group.detail.weight ?? 0);
        const origVolume = Number(group.detail.totalVolume ?? 0);
        const keptLabelSerials = keptSlots.map((s) => s.ls).filter(Boolean);
        const keptSerials = keptSlots.map((s) => s.sr).filter(Boolean);

        filteredDetails.push({
            ...group.detail,
            quantity: keptSlots.length,
            ...(group.detail.totalPackages !== null && group.detail.totalPackages !== undefined
                ? { totalPackages: keptSlots.length }
                : {}),
            totalWeight: ratio === 1 ? origWeight : Math.round(origWeight * ratio * 1000) / 1000,
            totalVolume: ratio === 1 ? origVolume : Math.round(origVolume * ratio * 1000) / 1000,
            labelSerials: keptLabelSerials,
            serials: keptSerials,
        });
    }

    const totalBefore = Number(cn.totalPackages || 0) || rowSlotGroups.reduce((sum, g) => sum + g.totalSlotCount, 0);
    const totalKept = targetCount !== null ? targetCount : picked;
    const cnRatio = totalBefore > 0 ? totalKept / totalBefore : 1;

    return {
        ...cn,
        shipmentDetails: filteredDetails,
        totalPackages: totalKept,
        totalWeight: cnRatio >= 1
            ? (cn.totalWeight ?? cn.loadWeight ?? 0)
            : (state.activeWeight > 0 ? state.activeWeight : Math.round(Number(cn.totalWeight ?? cn.loadWeight ?? 0) * cnRatio * 1000) / 1000),
        totalVolume: cnRatio >= 1
            ? (cn.totalVolume || 0)
            : (state.activeVolume > 0 ? state.activeVolume : Math.round(Number(cn.totalVolume || 0) * cnRatio * 1000) / 1000),
    };
}

/**
 * Batch-fetches trip-load and trip-unload movement snapshots from HUB_INV_CN_Transaction
 * keyed by `${tripId}::${action}::${docNumber.toLowerCase()}` (and branch-scoped variants).
 */
async function fetchTripHubTransactionSnapshots(db, { tripIds = [], docNumbers = [] } = {}) {
    const cleanTripIds = [...new Set((tripIds || []).filter(Boolean).map((v) => String(v).trim()))];
    const cleanDocNumbers = [...new Set((docNumbers || []).filter(Boolean).map((v) => String(v).trim()))];
    const snapshotMap = new Map();
    if (cleanTripIds.length === 0 || !db?.HUB_INV_CN_Transaction?.findMany) {
        return snapshotMap;
    }

    const rows = await db.HUB_INV_CN_Transaction.findMany({
        where: {
            tripId: { in: cleanTripIds },
            action: { in: ["trip-load", "trip-unload"] },
            ...(cleanDocNumbers.length > 0 ? { docNumber: { in: cleanDocNumbers } } : {}),
        },
        select: {
            hubCNInvId: true,
            tripId: true,
            action: true,
            scanType: true,
            docNumber: true,
            packageNumber: true,
            sourceLocationId: true,
            targetLocationId: true,
            expectedPackages: true,
            processedPackages: true,
            missingPackages: true,
            extraPackages: true,
            eventDate: true,
            createdAt: true,
        },
        orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
    });

    const groups = new Map();
    for (const r of rows) {
        const docKey = normalizeInventoryToken(r.docNumber);
        if (!r.tripId || !r.action || !docKey) continue;
        // Skip standalone separate excess-only entries when building primary trip load/unload state
        if (r.scanType !== "package" && Number(r.expectedPackages || 0) === 0 && Number(r.extraPackages || 0) > 0) {
            continue;
        }
        const batchKey = `${r.tripId}::${r.action}::${docKey}::${r.hubCNInvId}`;
        if (!groups.has(batchKey)) {
            groups.set(batchKey, {
                tripId: r.tripId,
                action: r.action,
                docKey,
                hubCNInvId: r.hubCNInvId,
                header: null,
                packageRows: [],
                latestAt: new Date(r.eventDate || r.createdAt || 0).getTime(),
            });
        }
        const grp = groups.get(batchKey);
        if (r.scanType === "package") {
            grp.packageRows.push(r);
        } else if (!grp.header) {
            grp.header = r;
        }
    }

    for (const grp of groups.values()) {
        if (!grp.header) continue;
        const baseKey = `${grp.tripId}::${grp.action}::${grp.docKey}`;
        const branchId = grp.action === "trip-load"
            ? grp.header.sourceLocationId
            : grp.header.targetLocationId;
        const branchKey = branchId ? `${baseKey}::${branchId}` : null;

        const activeTokenSet = new Set();
        const shortageTokenSet = new Set();
        const headerTs = new Date(grp.header.eventDate || grp.header.createdAt || 0).getTime();

        for (const p of grp.packageRows) {
            const pTs = new Date(p.eventDate || p.createdAt || 0).getTime();
            // Pair package rows emitted in the same movement write (within 5s of latest header eventDate)
            if (Math.abs(headerTs - pTs) > 5000) continue;
            const tok = normalizeInventoryToken(p.packageNumber);
            if (!tok) continue;
            if (Number(p.missingPackages || 0) > 0) {
                shortageTokenSet.add(tok);
            } else if (Number(p.processedPackages || 0) > 0) {
                activeTokenSet.add(tok);
            }
        }

        const entry = {
            activePackageCount: Number(grp.header.processedPackages ?? 0),
            expectedPackages: Number(grp.header.expectedPackages ?? 0),
            missingPackages: Number(grp.header.missingPackages ?? 0),
            extraPackages: Number(grp.header.extraPackages ?? 0),
            activeTokenSet,
            shortageTokenSet,
            latestAt: grp.latestAt,
        };

        const existingBase = snapshotMap.get(baseKey);
        if (!existingBase || entry.latestAt > existingBase.latestAt) {
            snapshotMap.set(baseKey, entry);
        }
        if (branchKey) {
            const existingBranch = snapshotMap.get(branchKey);
            if (!existingBranch || entry.latestAt > existingBranch.latestAt) {
                snapshotMap.set(branchKey, entry);
            }
        }
    }

    return snapshotMap;
}

module.exports = {
    buildHubMovementNumber,
    getCompanyIdFromRequest,
    getMovementContext,
    getInventoryForMovement,
    getHubScanSession,
    getActiveSessionDetails,
    getSessionDocNumbers,
    assertHubInventoryState,
    summarizeInventory,
    hasAllPackagesScanned,
    hasAllPackagesScannedForPurpose,
    getPurposePackageState,
    getPurposeDocumentState,
    trackInventoryPackages,
    recordHubInventoryMovement,
    normalizeInventoryToken,
    summarizeHubCnInvActiveState,
    filterCnGoodsByInventoryState,
    fetchTripHubTransactionSnapshots,
};
