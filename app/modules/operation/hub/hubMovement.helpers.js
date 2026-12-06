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
    if (normalizedPurpose === 'inventory' && (cnInv?.scan || hasHubInventoryScan(cnInv))) return true;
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

    if (normalizedPurpose === 'inventory') {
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
        (normalizedPurpose === 'inventory' && cnInv?.scan) ||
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
            clientId: cnInv.gc?.clientId,
            companyId: cnInv.gc?.companyId,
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
        clientId: cnInv.gc?.clientId,
        companyId: cnInv.gc?.companyId,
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
            clientId: cnInv.gc?.clientId,
            companyId: cnInv.gc?.companyId,
            createdBy,
            createdById,
            createdByRole,
        });
    }
};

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
};
