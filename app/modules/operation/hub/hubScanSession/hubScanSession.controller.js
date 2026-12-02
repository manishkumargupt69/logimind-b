const router = require('express').Router();
const authService = require('../../../../auth/auth.service');
const AppError = require('../../../../shared/errors/AppError');
const prisma = require('../../../../shared/prisma/prisma');
const { requestHandler } = require('../../../../shared/http/reqHandler');
const {
    buildHubMovementNumber,
    getCompanyIdFromRequest,
    getInventoryForMovement,
    summarizeInventory,
} = require('../hubMovement.helpers');

const {
    fetchAllData,
    fetchById,
} = require('../../../../shared/helpers/masterCreator')({ table: 'HUB_INV_Scan_Session_Header' });

const sessionInclude = {
    branch: true,
    trip: true,
    fcHeader: true,
    hubReceiving: true,
    hubLoading: true,
    details: {
        orderBy: { scannedAt: 'asc' },
        include: {
            hubCNInv: {
                include: {
                    transactions: true,
                }
            }
        }
    }
};

const sessionPrefixMap = {
    receipt: 'HREC-SCAN',
    loading: 'HLOAD-SCAN',
    consolidation: 'HFC-SCAN',
    deconsolidation: 'HDCON-SCAN',
};

const buildSessionNumber = (movementType) => {
    const normalized = String(movementType || '').toLowerCase();
    return buildHubMovementNumber(sessionPrefixMap[normalized] || 'HUB-SCAN');
};

const recalculateSessionCounts = async (tx, sessionId) => {
    const details = await tx.HUB_INV_Scan_Session_Detail.findMany({
        where: { sessionId },
        select: {
            id: true,
            docNumber: true,
            packageNumber: true,
            expectedPackageCount: true,
            scannedPackageCount: true,
            weight: true,
            volume: true,
            damaged: true,
            status: true,
            isRemoved: true,
        }
    });

    const activeDetails = details.filter((item) => !item.isRemoved);
    const removedDetails = details.filter((item) => item.isRemoved);
    const countedActiveDetails = activeDetails.filter((item) => item.status !== 'missing');

    const distinctDocs = new Set(activeDetails.map((item) => item.docNumber).filter(Boolean)).size;
    const distinctPackages = new Set(activeDetails.map((item) => item.packageNumber).filter(Boolean)).size;
    const removedDocs = new Set(removedDetails.map((item) => item.docNumber).filter(Boolean)).size;
    const removedPackages = new Set(removedDetails.map((item) => item.packageNumber).filter(Boolean)).size;

    await tx.HUB_INV_Scan_Session_Header.update({
        where: { id: sessionId },
        data: {
            scannedDocCount: distinctDocs,
            scannedPackageCount: activeDetails.reduce((sum, item) => sum + Number(item.scannedPackageCount || 0), 0) || distinctPackages,
            removedDocCount: removedDocs,
            removedPackageCount: removedDetails.reduce((sum, item) => sum + Number(item.scannedPackageCount || 0), 0) || removedPackages,
            missingPackageCount: activeDetails.filter((item) => item.status === 'missing').length,
            extraPackageCount: activeDetails.filter((item) => item.status === 'extra').length,
            damagedPackageCount: activeDetails.filter((item) => item.damaged).length,
            actualWeight: countedActiveDetails.reduce((sum, item) => sum + Number(item.weight || 0), 0),
            actualVolume: countedActiveDetails.reduce((sum, item) => sum + Number(item.volume || 0), 0),
            updateAt: new Date(),
        }
    });
};

const validateSessionCapacity = (session, nextWeight, nextVolume) => {
    if (session.movementType !== 'consolidation') return;

    if (session.ghuCapacityWeight !== null && session.ghuCapacityWeight !== undefined && nextWeight > Number(session.ghuCapacityWeight)) {
        throw AppError.unprocessable('GHU weight capacity exceeded.');
    }

    if (session.ghuCapacityVolume !== null && session.ghuCapacityVolume !== undefined && nextVolume > Number(session.ghuCapacityVolume)) {
        throw AppError.unprocessable('GHU volume capacity exceeded.');
    }
};

const mapInventoryToPendingItem = (item) => ({
    packageType: item.docType,
    docNumber: item.docNumber,
    packageCount: Array.isArray(item.transactions) ? item.transactions.length : 0,
    weight: (item.transactions || []).reduce((sum, row) => sum + Number(row.weight || 0), 0),
    volume: (item.transactions || []).reduce((sum, row) => sum + Number(row.volume || 0), 0),
    destination: item.nextLocationId,
    origin: item.branchId,
});

const mapManifestDetailToPendingItem = (item) => ({
    packageType: item.docType || item.inputType || null,
    docNumber: item.docNumber || item.ghuNumber || null,
    packageCount: Number(item.packageCount || item.expectedPackageCount || 1),
    weight: Number(item.weight || 0),
    volume: Number(item.volume || 0),
    destination: item.destination || null,
    origin: item.origin || null,
});

const resolveOutputGhu = async (tx, {
    clientId,
    companyId = null,
    outputGHUNumber,
}) => {
    if (!outputGHUNumber) return null;

    const ghu = await tx.MST_OPS_GHU.findFirst({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            deleted: false,
            OR: [
                { id: outputGHUNumber },
                { code: outputGHUNumber },
                {
                    customerGHUmap: {
                        some: {
                            customerGHUCode: outputGHUNumber,
                            clientId,
                            deleted: false,
                        }
                    }
                }
            ]
        },
        include: {
            customerGHUmap: {
                where: {
                    customerGHUCode: outputGHUNumber,
                    clientId,
                    deleted: false,
                },
                select: {
                    customerGHUCode: true,
                }
            }
        }
    });

    if (!ghu) {
        throw AppError.notFound(`GHU not found for ${outputGHUNumber}.`);
    }

    return ghu;
};

const buildPendingListFromRecords = (records, scannedKeys) => records
    .filter((item) => !scannedKeys.has(item.docNumber))
    .map(mapInventoryToPendingItem);

const findInventoryByScanInput = async (tx, clientId, { docNumber, packageNumber, scanType = null, scanValue = null }) => {
    const normalizedScanType = String(scanType || '').toUpperCase();
    const resolvedDocNumber = docNumber || ((normalizedScanType === 'CN' || normalizedScanType === 'GC' || normalizedScanType === 'FC') ? scanValue : null);
    const resolvedPackageNumber = packageNumber || ((normalizedScanType === 'PACKAGE' || normalizedScanType === 'GHU') ? scanValue : null);

    if (resolvedDocNumber) {
        return {
            cnInv: await getInventoryForMovement(tx, { docNumber: resolvedDocNumber, clientId }),
            packageRow: null,
        };
    }

    if (!resolvedPackageNumber && scanValue) {
        try {
            return {
                cnInv: await getInventoryForMovement(tx, { docNumber: scanValue, clientId }),
                packageRow: null,
            };
        } catch (error) {
            if (!(error instanceof AppError) || error.statusCode !== 404) {
                throw error;
            }
        }
    }

    if (!resolvedPackageNumber) {
        throw AppError.badRequest('docNumber or packageNumber is required.');
    }

    const packageRow = await tx.HUB_INV_CN_Detail.findFirst({
        where: {
            packageNumber: resolvedPackageNumber,
            hub_CNInv: {
                gc: {
                    is: { clientId }
                }
            }
        },
        include: {
            hub_CNInv: {
                include: {
                    gc: {
                        select: {
                            id: true,
                            bookingId: true,
                            clientId: true,
                            companyId: true,
                        }
                    },
                    transactions: true,
                }
            }
        }
    });

    if (!packageRow?.hub_CNInv) {
        throw AppError.notFound('Package not found in hub inventory.');
    }

    return {
        cnInv: packageRow.hub_CNInv,
        packageRow,
    };
};

const getPendingItemsForSession = async (tx, session) => {
    const scannedKeys = new Set(
        (session.details || [])
            .filter((item) => !item.isRemoved)
            .map((item) => item.packageNumber || item.docNumber)
            .filter(Boolean)
    );

    if (session.movementType === 'receipt') {
        if (session.trip?.tripNumber) {
            const manifestRecords = await tx.HUB_INV_CN_Header.findMany({
                where: {
                    receiveByDocType: 'TRIP',
                    receiveByDocNumber: session.trip.tripNumber,
                    gc: { is: { clientId: session.clientId } }
                },
                include: { transactions: true }
            });

            if (manifestRecords.length) {
                return buildPendingListFromRecords(manifestRecords, scannedKeys);
            }
        }

        const records = await tx.HUB_INV_CN_Header.findMany({
            where: {
                nextLocationId: session.branchId,
                status: { in: ['in-transit', 'received'] },
                gc: { is: { clientId: session.clientId } }
            },
            include: { transactions: true }
        });

        return buildPendingListFromRecords(records, scannedKeys);
    }

    if (session.movementType === 'loading' || session.movementType === 'consolidation') {
        if (session.hubLoading?.details?.length) {
            return session.hubLoading.details
                .filter((item) => !scannedKeys.has(item.docNumber))
                .map(mapManifestDetailToPendingItem);
        }

        const records = await tx.HUB_INV_CN_Header.findMany({
            where: {
                branchId: session.branchId,
                status: 'received',
                ...(session.trip?.destination ? { nextLocationId: session.trip.destination } : {}),
                ...(session.toLocation ? { nextLocationId: session.toLocation } : {}),
                gc: { is: { clientId: session.clientId } }
            },
            include: { transactions: true }
        });

        return buildPendingListFromRecords(records, scannedKeys);
    }

    if (session.movementType === 'deconsolidation' && session.fcHeader) {
        return (session.fcHeader.details || [])
            .filter((item) => !scannedKeys.has(item.ghuNumber))
            .map((item) => ({
                packageType: item.inputType,
                docNumber: item.ghuNumber,
                packageCount: 1,
                weight: item.weight,
                volume: item.volume,
                destination: item.destination,
                origin: item.origin,
            }));
    }

    return [];
};

/**
 * @swagger
 * components:
 *   schemas:
 *     HubScanSession:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         sessionNumber:
 *           type: string
 *         movementType:
 *           type: string
 *           example: receipt
 *         branchId:
 *           type: string
 *           format: uuid
 *         tripId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         fcId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         status:
 *           type: string
 *           example: open
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *         fromLocation:
 *           type: string
 *           nullable: true
 *         toLocation:
 *           type: string
 *           nullable: true
 *         outputGHUType:
 *           type: string
 *           nullable: true
 *         outputGHUNumber:
 *           type: string
 *           nullable: true
 *         scannedDocCount:
 *           type: integer
 *         scannedPackageCount:
 *           type: integer
 *         missingPackageCount:
 *           type: integer
 *         damagedPackageCount:
 *           type: integer
 *         missingRemarks:
 *           type: string
 *           nullable: true
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubScanSessionDetail'
 *     HubScanSessionDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         scanType:
 *           type: string
 *           example: package
 *         scanValue:
 *           type: string
 *         docNumber:
 *           type: string
 *           nullable: true
 *         packageNumber:
 *           type: string
 *           nullable: true
 *         packageType:
 *           type: string
 *           nullable: true
 *         origin:
 *           type: string
 *           nullable: true
 *         destination:
 *           type: string
 *           nullable: true
 *         weight:
 *           type: number
 *           format: float
 *         volume:
 *           type: number
 *           format: float
 *         damaged:
 *           type: boolean
 *         damageRemarks:
 *           type: string
 *           nullable: true
 *         expectedPackageCount:
 *           type: integer
 *         consolidatedPackageCount:
 *           type: integer
 *         deconsolidatedPackageCount:
 *           type: integer
 *         status:
 *           type: string
 *           example: scanned
 *         isRemoved:
 *           type: boolean
 *     HubScanSessionPendingItem:
 *       type: object
 *       properties:
 *         packageType:
 *           type: string
 *           nullable: true
 *         docNumber:
 *           type: string
 *           nullable: true
 *         packageCount:
 *           type: integer
 *         weight:
 *           type: number
 *           format: float
 *         volume:
 *           type: number
 *           format: float
 *         destination:
 *           type: string
 *           nullable: true
 *         origin:
 *           type: string
 *           nullable: true
 *     HubScanSessionStart:
 *       type: object
 *       required:
 *         - movementType
 *       properties:
 *         movementType:
 *           type: string
 *           enum: [receipt, loading, consolidation, deconsolidation]
 *         branchId:
 *           type: string
 *           format: uuid
 *         tripId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         fcId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         hubReceivingId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         hubLoadingId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vehicleNumber:
 *           type: string
 *         vehicleType:
 *           type: string
 *         driverName:
 *           type: string
 *         fromLocation:
 *           type: string
 *         toLocation:
 *           type: string
 *         dockId:
 *           type: string
 *         bayId:
 *           type: string
 *         outputGHUType:
 *           type: string
 *         outputGHUNumber:
 *           type: string
 *         ghuCapacityWeight:
 *           type: number
 *           format: float
 *         ghuCapacityVolume:
 *           type: number
 *           format: float
 *         expectedDocCount:
 *           type: integer
 *         expectedPackageCount:
 *           type: integer
 *         remarks:
 *           type: string
 *     HubScanSessionScanItem:
 *       type: object
 *       required:
 *         - sessionId
 *         - scanType
 *       properties:
 *         sessionId:
 *           type: string
 *           format: uuid
 *         scanType:
 *           type: string
 *           description: Case-insensitive scan type. Supported values are GHU, CN, PACKAGE, GC, and FC.
 *         scanValue:
 *           type: string
 *           description: For CN/GC/FC provide document-level code. For PACKAGE/GHU provide package-style alias/code.
 *         docNumber:
 *           type: string
 *           description: Optional explicit doc number. If omitted, CN/GC/FC scanType can resolve from scanValue.
 *         packageNumber:
 *           type: string
 *           description: Optional explicit package number. If omitted, PACKAGE/GHU scanType can resolve from scanValue.
 *         packageType:
 *           type: string
 *         status:
 *           type: string
 *           enum: [scanned, missing, extra]
 *           example: scanned
 *         remarks:
 *           type: string
 *         damaged:
 *           type: boolean
 *         damageRemarks:
 *           type: string
 *     HubScanSessionMarkMissingItem:
 *       type: object
 *       required:
 *         - docNumber
 *       properties:
 *         docNumber:
 *           type: string
 *         packageNumber:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *     HubScanSessionMarkMissingRequest:
 *       type: object
 *       required:
 *         - sessionId
 *         - items
 *       properties:
 *         sessionId:
 *           type: string
 *           format: uuid
 *         missingRemarks:
 *           type: string
 *           nullable: true
 *         items:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubScanSessionMarkMissingItem'
 *     HubScanSessionRemoveItem:
 *       type: object
 *       required:
 *         - sessionId
 *       properties:
 *         sessionId:
 *           type: string
 *           format: uuid
 *         detailId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         scanType:
 *           type: string
 *           description: Optional when detailId is supplied. Case-insensitive values such as GHU, CN, PACKAGE, GC, and FC are supported.
 *           nullable: true
 *         scanValue:
 *           type: string
 *           nullable: true
 *         removedReason:
 *           type: string
 *           nullable: true
 *     HubScanSessionFinalize:
 *       type: object
 *       required:
 *         - sessionId
 *       properties:
 *         sessionId:
 *           type: string
 *           format: uuid
 *         missingRemarks:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *     HubScanSessionListResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *         data:
 *           type: object
 *           properties:
 *             data:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/HubScanSession'
 *             totalRecords:
 *               type: integer
 *             totalPages:
 *               type: integer
 *             currentPage:
 *               type: integer
 *     HubScanSessionResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *         data:
 *           type: object
 *           properties:
 *             data:
 *               $ref: '#/components/schemas/HubScanSession'
 *     HubScanSessionDetailListResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *         data:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubScanSessionDetail'
 *     HubScanSessionPendingListResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *         data:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubScanSessionPendingItem'
 *
 * tags:
 *   - name: HubScanSession
 *     description: Common scan session APIs for hub receipt, loading, consolidation, and deconsolidation
 *
 * /hubScanSession/search-scan-session:
 *   post:
 *     summary: Search hub scan sessions
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               branchId:
 *                 type: string
 *                 format: uuid
 *               movementType:
 *                 type: string
 *                 enum: [receipt, loading, consolidation, deconsolidation]
 *               status:
 *                 type: string
 *               sessionNumber:
 *                 type: string
 *               page:
 *                 type: integer
 *               limit:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Hub scan session list
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionListResponse'
 *
 * /hubScanSession/details-scan-session/{id}:
 *   post:
 *     summary: Get hub scan session details
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Hub scan session details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionResponse'
 *
 * /hubScanSession/start-session:
 *   post:
 *     summary: Start a new hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HubScanSessionStart'
 *     responses:
 *       200:
 *         description: Hub scan session started successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionResponse'
 *
 * /hubScanSession/scan-item:
 *   post:
 *     summary: Add or rescan an item in hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HubScanSessionScanItem'
 *     responses:
 *       200:
 *         description: Hub scan item recorded successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionResponse'
 *
 * /hubScanSession/mark-missing-items:
 *   post:
 *     summary: Mark pending items as missing for an open hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HubScanSessionMarkMissingRequest'
 *     responses:
 *       200:
 *         description: Missing items marked successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionResponse'
 *
 * /hubScanSession/remove-scan-item:
 *   post:
 *     summary: Remove a scanned item from hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HubScanSessionRemoveItem'
 *     responses:
 *       200:
 *         description: Hub scan item removed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionResponse'
 *
 * /hubScanSession/pending-items/{id}:
 *   post:
 *     summary: Get pending left-side items for hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Pending left-side items for the session
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionPendingListResponse'
 *
 * /hubScanSession/scanned-items/{id}:
 *   post:
 *     summary: Get scanned right-side items for hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Active scanned items for the session
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionDetailListResponse'
 *
 * /hubScanSession/exception-items/{id}:
 *   post:
 *     summary: Get exception right-side items for hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Missing, extra, or damaged session items
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionDetailListResponse'
 *
 * /hubScanSession/finalize-session:
 *   post:
 *     summary: Finalize hub scan session
 *     tags: [HubScanSession]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HubScanSessionFinalize'
 *     responses:
 *       200:
 *         description: Hub scan session completed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HubScanSessionResponse'
 */

router.all('*', authService.validate);

router.post('/search-scan-session', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.include = sessionInclude;
    req.body.sortBy = req.body.sortBy || 'sessionDate';
    req.body.sortOrder = req.body.sortOrder || 'desc';
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-scan-session/:id', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.include = sessionInclude;
    return requestHandler(fetchById)(req, res, next);
});

router.post('/pending-items/:id', requestHandler(async (req) => {
    const session = await prisma.HUB_INV_Scan_Session_Header.findFirst({
        where: {
            id: req.params.id,
            clientId: req.user.clientId,
        },
        include: {
            details: true,
            trip: true,
            hubLoading: {
                include: { details: true }
            },
            fcHeader: {
                include: { details: true }
            }
        }
    });

    if (!session) throw AppError.notFound('Hub scan session not found.');

    const data = await prisma.$transaction((tx) => getPendingItemsForSession(tx, session));

    return {
        message: 'Hub scan session pending items fetched successfully.',
        data,
    };
}));

router.post('/scanned-items/:id', requestHandler(async (req) => {
    const session = await prisma.HUB_INV_Scan_Session_Header.findFirst({
        where: {
            id: req.params.id,
            clientId: req.user.clientId,
        },
        include: {
            details: {
                where: {
                    isRemoved: false,
                    status: { not: 'missing' },
                },
                orderBy: { scannedAt: 'asc' },
            }
        }
    });

    if (!session) throw AppError.notFound('Hub scan session not found.');

    return {
        message: 'Hub scan session items fetched successfully.',
        data: session.details,
    };
}));

router.post('/exception-items/:id', requestHandler(async (req) => {
    const session = await prisma.HUB_INV_Scan_Session_Header.findFirst({
        where: {
            id: req.params.id,
            clientId: req.user.clientId,
        },
        include: {
            details: {
                where: {
                    isRemoved: false,
                    OR: [
                        { status: 'missing' },
                        { status: 'extra' },
                        { damaged: true },
                    ]
                },
                orderBy: { scannedAt: 'asc' },
            }
        }
    });

    if (!session) throw AppError.notFound('Hub scan session not found.');

    return {
        message: 'Hub scan session exception items fetched successfully.',
        data: session.details,
    };
}));

router.post('/start-session', requestHandler(async (req) => {
    const companyId = getCompanyIdFromRequest(req);
    const {
        movementType,
        branchId = req.user.branchId,
        tripId = null,
        fcId = null,
        hubReceivingId = null,
        hubLoadingId = null,
        vehicleNumber = null,
        vehicleType = null,
        driverName = null,
        fromLocation = null,
        toLocation = null,
        dockId = null,
        bayId = null,
        outputGHUType = null,
        outputGHUNumber = null,
        ghuCapacityWeight = null,
        ghuCapacityVolume = null,
        expectedDocCount = 0,
        expectedPackageCount = 0,
        remarks = null,
    } = req.body;

    if (!movementType) {
        throw AppError.badRequest('movementType is required');
    }

    const normalizedMovementType = String(movementType || '').toLowerCase();

    const session = await prisma.$transaction(async (tx) => {
        let resolvedBranchId = branchId;
        let resolvedTripId = tripId;
        let resolvedFcId = fcId;
        let resolvedHubReceivingId = hubReceivingId;
        let resolvedHubLoadingId = hubLoadingId;
        let resolvedVehicleNumber = vehicleNumber;
        let resolvedDriverName = driverName;
        let resolvedFromLocation = fromLocation;
        let resolvedToLocation = toLocation;
        let resolvedOutputGHUType = outputGHUType;
        let resolvedOutputGHUNumber = outputGHUNumber;
        let resolvedCapacityWeight = ghuCapacityWeight !== null ? Number(ghuCapacityWeight) : null;
        let resolvedCapacityVolume = ghuCapacityVolume !== null ? Number(ghuCapacityVolume) : null;

        if (resolvedHubReceivingId) {
            const receivingHeader = await tx.HUB_INV_CN_Receiving_Header.findFirst({
                where: {
                    id: resolvedHubReceivingId,
                    clientId: req.user.clientId,
                }
            });

            if (!receivingHeader) {
                throw AppError.notFound('Hub receiving record not found.');
            }

            resolvedBranchId = receivingHeader.branchId || resolvedBranchId;
            resolvedTripId = receivingHeader.tripId || resolvedTripId;
            resolvedVehicleNumber = resolvedVehicleNumber || receivingHeader.vehicleNumber;
            resolvedDriverName = resolvedDriverName || receivingHeader.driverName;
        }

        if (resolvedHubLoadingId) {
            const loadingHeader = await tx.HUB_INV_CN_Loading_Header.findFirst({
                where: {
                    id: resolvedHubLoadingId,
                    clientId: req.user.clientId,
                },
                include: {
                    tripMaster: {
                        select: {
                            id: true,
                            source: true,
                            destination: true,
                        }
                    }
                }
            });

            if (!loadingHeader) {
                throw AppError.notFound('Hub loading record not found.');
            }

            resolvedBranchId = loadingHeader.branchId || resolvedBranchId;
            resolvedTripId = loadingHeader.tripId || resolvedTripId;
            resolvedVehicleNumber = resolvedVehicleNumber || loadingHeader.vehicleNumber;
            resolvedDriverName = resolvedDriverName || loadingHeader.driverName;
            resolvedFromLocation = resolvedFromLocation || loadingHeader.tripMaster?.source || null;
            resolvedToLocation = resolvedToLocation || loadingHeader.tripMaster?.destination || null;
        }

        if (resolvedFcId) {
            const fcHeader = await tx.HUB_INV_CN_FC_Header.findFirst({
                where: {
                    id: resolvedFcId,
                    clientId: req.user.clientId,
                }
            });

            if (!fcHeader) {
                throw AppError.notFound('Freight consolidation record not found.');
            }

            resolvedBranchId = fcHeader.branchId || resolvedBranchId;
            resolvedToLocation = resolvedToLocation || fcHeader.destnation;
            resolvedOutputGHUType = resolvedOutputGHUType || fcHeader.outputGHUType;
            resolvedOutputGHUNumber = resolvedOutputGHUNumber || fcHeader.outputGHUNumber;
        }

        if (resolvedTripId) {
            const trip = await tx.OPS_PE_TRIP_HEADER.findFirst({
                where: {
                    id: resolvedTripId,
                    clientId: req.user.clientId,
                    ...(companyId ? { companyId } : {}),
                },
                select: {
                    id: true,
                    source: true,
                    destination: true,
                    vehicleNumber: true,
                    driverName: true,
                }
            });

            if (!trip) {
                throw AppError.notFound('Trip not found.');
            }

            resolvedFromLocation = resolvedFromLocation || trip.source || null;
            resolvedToLocation = resolvedToLocation || trip.destination || null;
            resolvedVehicleNumber = resolvedVehicleNumber || trip.vehicleNumber || null;
            resolvedDriverName = resolvedDriverName || trip.driverName || null;
        }

        if (resolvedOutputGHUNumber && String(resolvedOutputGHUType || '').toUpperCase() !== 'FC') {
            const ghu = await resolveOutputGhu(tx, {
                clientId: req.user.clientId,
                companyId,
                outputGHUNumber: resolvedOutputGHUNumber,
            });

            resolvedOutputGHUType = resolvedOutputGHUType || 'GHU';
            resolvedOutputGHUNumber = ghu.code;
            resolvedCapacityWeight = resolvedCapacityWeight ?? (Number(ghu.maxWeight || 0) || null);
            resolvedCapacityVolume = resolvedCapacityVolume ?? (Number(ghu.internalVolume || ghu.externalVolume || 0) || null);
        }

        return tx.HUB_INV_Scan_Session_Header.create({
            data: {
                sessionNumber: buildSessionNumber(normalizedMovementType),
                movementType: normalizedMovementType,
                branchId: resolvedBranchId,
                tripId: resolvedTripId,
                fcId: resolvedFcId,
                hubReceivingId: resolvedHubReceivingId,
                hubLoadingId: resolvedHubLoadingId,
                vehicleNumber: resolvedVehicleNumber,
                vehicleType,
                driverName: resolvedDriverName,
                fromLocation: resolvedFromLocation,
                toLocation: resolvedToLocation,
                dockId,
                bayId,
                outputGHUType: resolvedOutputGHUType,
                outputGHUNumber: resolvedOutputGHUNumber,
                ghuCapacityWeight: resolvedCapacityWeight,
                ghuCapacityVolume: resolvedCapacityVolume,
                expectedDocCount: Number(expectedDocCount || 0),
                expectedPackageCount: Number(expectedPackageCount || 0),
                remarks,
                clientId: req.user.clientId,
                companyId,
                createdByRole: req.user.role,
                createdById: req.user.id,
                createdBy: req.user.name,
            },
            include: sessionInclude,
        });
    });

    return {
        message: 'Hub scan session started successfully.',
        data: session,
    };
}));

router.post('/scan-item', requestHandler(async (req) => {
    const companyId = req.headers['company'] || null;
    const {
        sessionId,
        scanType,
        scanValue,
        docNumber = null,
        packageNumber = null,
        packageType = null,
        status = 'scanned',
        remarks = null,
        damaged = false,
        damageRemarks = null,
    } = req.body;

    if (!sessionId) throw AppError.badRequest('sessionId is required');
    if (!scanType) throw AppError.badRequest('scanType is required');

    const result = await prisma.$transaction(async (tx) => {
        const session = await tx.HUB_INV_Scan_Session_Header.findFirst({
            where: {
                id: sessionId,
                clientId: req.user.clientId,
                ...(companyId ? { companyId } : {}),
            }
        });

        if (!session) throw AppError.notFound('Hub scan session not found.');
        if (session.status !== 'open') throw AppError.unprocessable('Hub scan session is not open.');

        const { cnInv, packageRow } = await findInventoryByScanInput(tx, req.user.clientId, { docNumber, packageNumber, scanType, scanValue });
        const summary = summarizeInventory(cnInv);
        const effectiveScanValue = scanValue || packageNumber || docNumber || cnInv.docNumber;
        const effectivePackageCount = packageNumber ? 1 : (cnInv.transactions || []).length;
        const effectiveWeight = packageRow ? Number(packageRow.weight || 0) : Number(summary.totalWeight || 0);
        const effectiveVolume = packageRow ? Number(packageRow.volume || 0) : Number(summary.totalVolume || 0);

        const existing = await tx.HUB_INV_Scan_Session_Detail.findFirst({
            where: {
                sessionId,
                scanType,
                scanValue: effectiveScanValue,
            }
        });

        let detail;
        const currentWeight = Number(session.actualWeight || 0);
        const currentVolume = Number(session.actualVolume || 0);

        if (existing) {
            const previousWeight = existing.isRemoved || existing.status === 'missing' ? 0 : Number(existing.weight || 0);
            const previousVolume = existing.isRemoved || existing.status === 'missing' ? 0 : Number(existing.volume || 0);
            const proposedWeight = currentWeight - previousWeight + (status === 'missing' ? 0 : effectiveWeight);
            const proposedVolume = currentVolume - previousVolume + (status === 'missing' ? 0 : effectiveVolume);
            validateSessionCapacity(session, proposedWeight, proposedVolume);

            detail = await tx.HUB_INV_Scan_Session_Detail.update({
                where: { id: existing.id },
                data: {
                    hubCNInvId: cnInv.id,
                    docType: cnInv.docType,
                    docNumber: cnInv.docNumber,
                    packageNumber: packageNumber || existing.packageNumber,
                    packageType: packageType || existing.packageType || cnInv.docType,
                    origin: cnInv.branchId,
                    destination: cnInv.nextLocationId,
                    weight: effectiveWeight,
                    volume: effectiveVolume,
                    movementStatusBefore: cnInv.status,
                    movementStatusAfter: session.movementType,
                    expectedPackageCount: effectivePackageCount,
                    consolidatedPackageCount: session.movementType === 'consolidation' ? effectivePackageCount : existing.consolidatedPackageCount,
                    deconsolidatedPackageCount: session.movementType === 'deconsolidation' ? effectivePackageCount : existing.deconsolidatedPackageCount,
                    scannedPackageCount: effectivePackageCount,
                    status,
                    damaged: Boolean(damaged),
                    damageRemarks: damageRemarks || null,
                    remarks,
                    isRemoved: false,
                    removedAt: null,
                    removedReason: null,
                    scannedAt: new Date(),
                    updateBy: req.user.id,
                    updateAt: new Date(),
                }
            });
        } else {
            const proposedWeight = currentWeight + (status === 'missing' ? 0 : effectiveWeight);
            const proposedVolume = currentVolume + (status === 'missing' ? 0 : effectiveVolume);
            validateSessionCapacity(session, proposedWeight, proposedVolume);

            detail = await tx.HUB_INV_Scan_Session_Detail.create({
                data: {
                    sessionId,
                    hubCNInvId: cnInv.id,
                    scanType,
                    scanValue: effectiveScanValue,
                    docType: cnInv.docType,
                    docNumber: cnInv.docNumber,
                    packageNumber,
                    packageType: packageType || cnInv.docType,
                    origin: cnInv.branchId,
                    destination: cnInv.nextLocationId,
                    weight: effectiveWeight,
                    volume: effectiveVolume,
                    sourceDocType: cnInv.receiveByDocType || null,
                    sourceDocNumber: cnInv.receiveByDocNumber || null,
                    movementStatusBefore: cnInv.status,
                    movementStatusAfter: session.movementType,
                    expectedPackageCount: effectivePackageCount,
                    consolidatedPackageCount: session.movementType === 'consolidation' ? effectivePackageCount : 0,
                    deconsolidatedPackageCount: session.movementType === 'deconsolidation' ? effectivePackageCount : 0,
                    scannedPackageCount: effectivePackageCount,
                    status,
                    damaged: Boolean(damaged),
                    damageRemarks: damageRemarks || null,
                    remarks,
                    clientId: req.user.clientId,
                    companyId,
                    createdByRole: req.user.role,
                    createdById: req.user.id,
                    createdBy: req.user.name,
                }
            });
        }

        await recalculateSessionCounts(tx, sessionId);

        return tx.HUB_INV_Scan_Session_Header.findFirst({
            where: { id: sessionId },
            include: sessionInclude,
        });
    });

    return {
        message: 'Hub scan item recorded successfully.',
        data: result,
    };
}));

router.post('/mark-missing-items', requestHandler(async (req) => {
    const { sessionId, items = [], missingRemarks = null } = req.body;

    if (!sessionId) throw AppError.badRequest('sessionId is required');
    if (!Array.isArray(items) || items.length === 0) throw AppError.badRequest('items are required');

    const result = await prisma.$transaction(async (tx) => {
        const session = await tx.HUB_INV_Scan_Session_Header.findFirst({
            where: {
                id: sessionId,
                clientId: req.user.clientId,
            }
        });

        if (!session) throw AppError.notFound('Hub scan session not found.');
        if (session.status !== 'open') throw AppError.unprocessable('Hub scan session is not open.');

        for (const row of items) {
            const { docNumber, packageNumber = null, remarks = null } = row || {};
            if (!docNumber) throw AppError.badRequest('docNumber is required for missing item.');

            const existing = await tx.HUB_INV_Scan_Session_Detail.findFirst({
                where: {
                    sessionId,
                    docNumber,
                    ...(packageNumber ? { packageNumber } : {}),
                }
            });

            if (existing) {
                await tx.HUB_INV_Scan_Session_Detail.update({
                    where: { id: existing.id },
                    data: {
                        status: 'missing',
                        remarks: remarks || missingRemarks || existing.remarks,
                        updateBy: req.user.id,
                        updateAt: new Date(),
                    }
                });
                continue;
            }

            await tx.HUB_INV_Scan_Session_Detail.create({
                data: {
                    sessionId,
                    scanType: packageNumber ? 'package' : 'CN',
                    scanValue: packageNumber || docNumber,
                    docNumber,
                    packageNumber,
                    status: 'missing',
                    remarks: remarks || missingRemarks,
                    clientId: req.user.clientId,
                    companyId: req.headers['company'] || null,
                    createdByRole: req.user.role,
                    createdById: req.user.id,
                    createdBy: req.user.name,
                }
            });
        }

        await recalculateSessionCounts(tx, sessionId);

        return tx.HUB_INV_Scan_Session_Header.update({
            where: { id: sessionId },
            data: {
                missingRemarks: missingRemarks || session.missingRemarks,
                updateBy: req.user.id,
                updateAt: new Date(),
            },
            include: sessionInclude,
        });
    });

    return {
        message: 'Missing items marked successfully.',
        data: result,
    };
}));

router.post('/remove-scan-item', requestHandler(async (req) => {
    const { sessionId, detailId, scanType, scanValue, removedReason = null } = req.body;

    if (!sessionId) throw AppError.badRequest('sessionId is required');
    if (!detailId && !(scanType && scanValue)) {
        throw AppError.badRequest('detailId or both scanType and scanValue are required');
    }

    const result = await prisma.$transaction(async (tx) => {
        const session = await tx.HUB_INV_Scan_Session_Header.findFirst({
            where: {
                id: sessionId,
                clientId: req.user.clientId,
            }
        });

        if (!session) throw AppError.notFound('Hub scan session not found.');
        if (session.status !== 'open') throw AppError.unprocessable('Hub scan session is not open.');

        const detail = await tx.HUB_INV_Scan_Session_Detail.findFirst({
            where: {
                sessionId,
                ...(detailId ? { id: detailId } : { scanType, scanValue }),
            }
        });

        if (!detail) throw AppError.notFound('Hub scan detail not found.');

        await tx.HUB_INV_Scan_Session_Detail.update({
            where: { id: detail.id },
            data: {
                isRemoved: true,
                status: 'removed',
                removedAt: new Date(),
                removedReason,
                updateBy: req.user.id,
                updateAt: new Date(),
            }
        });

        await recalculateSessionCounts(tx, sessionId);

        return tx.HUB_INV_Scan_Session_Header.findFirst({
            where: { id: sessionId },
            include: sessionInclude,
        });
    });

    return {
        message: 'Hub scan item removed successfully.',
        data: result,
    };
}));

router.post('/finalize-session', requestHandler(async (req) => {
    const { sessionId, missingRemarks = null, remarks = null } = req.body;

    if (!sessionId) throw AppError.badRequest('sessionId is required');

    const result = await prisma.$transaction(async (tx) => {
        const session = await tx.HUB_INV_Scan_Session_Header.findFirst({
            where: {
                id: sessionId,
                clientId: req.user.clientId,
            }
        });

        if (!session) throw AppError.notFound('Hub scan session not found.');

        await recalculateSessionCounts(tx, sessionId);

        const refreshedSession = await tx.HUB_INV_Scan_Session_Header.findFirst({
            where: { id: sessionId },
        });

        if (Number(refreshedSession?.missingPackageCount || 0) > 0 && !missingRemarks && !session.missingRemarks) {
            throw AppError.badRequest('missingRemarks is required when missing items exist.');
        }

        return tx.HUB_INV_Scan_Session_Header.update({
            where: { id: sessionId },
            data: {
                status: 'completed',
                missingRemarks,
                remarks: remarks || session.remarks,
                updateBy: req.user.id,
                updateAt: new Date(),
            },
            include: sessionInclude,
        });
    });

    return {
        message: 'Hub scan session completed successfully.',
        data: result,
    };
}));

module.exports = router;
