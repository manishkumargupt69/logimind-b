const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const {
    assertHubInventoryState,
    buildHubMovementNumber,
    getCompanyIdFromRequest,
    getHubScanSession,
    getActiveSessionDetails,
    getMovementContext,
    getInventoryForMovement,
    recordHubInventoryMovement,
    summarizeInventory,
    trackInventoryPackages,
} = require("../hubMovement.helpers");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'HUB_INV_CN_Loading_Header' });

/**
 * @swagger
 * components:
 *   schemas:
 *     HubLoadingDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         hubLoadingId:
 *           type: string
 *           format: uuid
 *         gcId:
 *           type: string
 *           format: uuid
 *         docType:
 *           type: string
 *         docNumber:
 *           type: string
 *         weight:
 *           type: number
 *           format: float
 *         volume:
 *           type: number
 *           format: float
 *         destination:
 *           type: string
 *         damaged:
 *           type: boolean
 *           default: false
 *
 *     HubLoading:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         hubLoadingNumber:
 *           type: string
 *         vehicleNumber:
 *           type: string
 *         branchId:
 *           type: string
 *           format: uuid
 *         tripId:
 *           type: string
 *           format: uuid
 *         driverName:
 *           type: string
 *         loadingDate:
 *           type: string
 *           format: date-time
 *         totalWeight:
 *           type: number
 *           format: float
 *         totalVolume:
 *           type: integer
 *         scheduleId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         updateBy:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubLoadingDetail'
 *
 *     HubLoadingCreate:
 *       type: object
 *       required:
 *         - tripId
 *         - details
 *       properties:
 *         tripId:
 *           type: string
 *           format: uuid
 *         branchId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *         driverName:
 *           type: string
 *           nullable: true
 *         scheduleId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         loadingDate:
 *           type: string
 *           format: date-time
 *         hubLoadingNumber:
 *           type: string
 *         totalWeight:
 *           type: number
 *           format: float
 *           nullable: true
 *         totalVolume:
 *           type: integer
 *           nullable: true
 *         details:
 *           type: array
 *           items:
 *             type: object
 *             required:
 *               - gcId
 *               - docType
 *               - docNumber
 *               - weight
 *               - volume
 *               - destination
 *             properties:
 *               gcId:
 *                 type: string
 *                 format: uuid
 *               docType:
 *                 type: string
 *               docNumber:
 *                 type: string
 *               weight:
 *                 type: number
 *                 format: float
 *               volume:
 *                 type: number
 *                 format: float
 *               destination:
 *                 type: string
 *               damaged:
 *                 type: boolean
 *
 * tags:
 *   - name: HubLoading
 *     description: Hub loading management APIs
 *
 * /hubLoading/search-loading:
 *   post:
 *     summary: Search hub loading records
 *     tags: [HubLoading]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     responses:
 *       200:
 *         description: Hub loading list
 *
 * /hubLoading/details-loading/{id}:
 *   post:
 *     summary: Get hub loading details by ID
 *     tags: [HubLoading]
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
 *     responses:
 *       200:
 *         description: Hub loading details
 *
 * /hubLoading/loading:
 *   post:
 *     summary: Create a hub loading entry
 *     tags: [HubLoading]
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
 *             $ref: '#/components/schemas/HubLoadingCreate'
 *     responses:
 *       200:
 *         description: Hub loading created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Hub loading created successfully.
 *                 data:
 *                   $ref: '#/components/schemas/HubLoading'
 */

router.all('*', authService.validate);

router.post('/search-loading', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.sortBy = req.body.sortBy || 'loadingDate';
    req.body.sortOrder = req.body.sortOrder || 'desc';
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-loading/:id', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchById)(req, res, next);
});

router.post('/loading', requestHandler(async (req) => {
    try {
        const {
            tripId,
            sessionId,
            branchId = req.user.branchId,
            vehicleNumber,
            driverName,
            scheduleId,
            loadingDate,
            hubLoadingNumber,
            details = []
        } = req.body;

        const companyId = getCompanyIdFromRequest(req);

        const result = await prisma.$transaction(async (tx) => {
            const session = sessionId
                ? await getHubScanSession(tx, {
                    sessionId,
                    movementType: 'loading',
                    clientId: req.user.clientId,
                    companyId,
                })
                : null;

            const sessionDetails = session ? getActiveSessionDetails(session) : [];
            const effectiveDetails = session
                ? sessionDetails.map((item) => ({
                    docNumber: item.docNumber,
                    docType: item.docType,
                    weight: item.weight,
                    volume: item.volume,
                    destination: item.destination,
                    damaged: item.damaged,
                }))
                : details;

            if (!Array.isArray(effectiveDetails) || effectiveDetails.length === 0) {
                throw AppError.badRequest('Loading details are required.');
            }

            const movement = await getMovementContext(tx, {
                tripId: tripId || session?.tripId,
                branchId: branchId || session?.branchId,
                vehicleId: null,
                driverId: null,
                clientId: req.user.clientId,
                companyId
            });

            const resolvedVehicleNumber = vehicleNumber || session?.vehicleNumber || movement.vehicleNumber;
            const resolvedDriverName = driverName || session?.driverName || movement.driverName;

            if (!resolvedVehicleNumber) throw AppError.badRequest('Vehicle number is required.');
            if (!resolvedDriverName) throw AppError.badRequest('Driver name is required.');

            const preparedDetails = [];
            let totalWeight = 0;
            let totalVolume = 0;

            for (const row of effectiveDetails) {
                if (!row?.docNumber) throw AppError.badRequest('docNumber is required in loading details.');

                const cnInv = await getInventoryForMovement(tx, {
                    docNumber: row.docNumber,
                    clientId: req.user.clientId,
                    branchId: movement.branchId,
                });
                assertHubInventoryState(cnInv, {
                    branchId: movement.branchId,
                    allowedStatuses: ['received'],
                    requireScan: true,
                    forbidConsolidated: true,
                });
                const summary = summarizeInventory(cnInv);

                totalWeight += Number(row.weight ?? summary.totalWeight ?? 0);
                totalVolume += Number(row.volume ?? summary.totalVolume ?? 0);

                preparedDetails.push({
                    cnInv,
                    detail: {
                        gcId: cnInv.gcId || row.gcId,
                        docType: row.docType || cnInv.docType || 'GC',
                        docNumber: cnInv.docNumber,
                        weight: row.weight ?? summary.totalWeight,
                        volume: row.volume ?? summary.totalVolume,
                        destination: row.destination || cnInv.nextLocationId,
                        damaged: Boolean(row.damaged)
                    }
                });
            }

            const resolvedCompanyId = companyId || movement.trip.companyId || preparedDetails[0]?.cnInv?.gc?.companyId;
            if (!resolvedCompanyId) throw AppError.badRequest('Company ID is required.');

            const loadingHeader = await tx.HUB_INV_CN_Loading_Header.create({
                data: {
                    hubLoadingNumber: hubLoadingNumber || buildHubMovementNumber('HLOAD'),
                    vehicleNumber: resolvedVehicleNumber,
                    branchId: movement.branchId,
                    tripId: movement.trip.id,
                    driverName: resolvedDriverName,
                    loadingDate: loadingDate ? new Date(loadingDate) : new Date(),
                    totalWeight,
                    totalVolume,
                    scheduleId: scheduleId || null,
                    clientId: req.user.clientId,
                    createdByRole: req.user.role,
                    createdById: req.user.id,
                    createdBy: req.user.name,
                    details: {
                        create: preparedDetails.map((item) => item.detail)
                    }
                },
                include: {
                    details: true
                }
            });

            for (const item of preparedDetails) {
                await tx.HUB_INV_CN_Header.update({
                    where: { id: item.cnInv.id },
                    data: {
                        status: 'in-transit',
                        scan: true,
                        receiveByDocType: 'TRIP',
                        receiveByDocNumber: movement.trip.tripNumber
                    }
                });

                await tx.HUB_INV_CN_Detail.updateMany({
                    where: { hubCNInvId: item.cnInv.id },
                    data: {
                        activityType: 'loading'
                    }
                });

                await commonUtility.CNTracking({
                    cnNumber: item.cnInv.docNumber,
                    status: 'Loaded at Hub',
                    fromBranchId: movement.branchId,
                    toBranchId: item.cnInv.nextLocationId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: `Loaded in ${loadingHeader.hubLoadingNumber}`,
                    gcId: item.cnInv.gcId,
                    bookingId: item.cnInv.gc?.bookingId,
                    tripId: movement.trip.id,
                    clientId: item.cnInv.gc?.clientId,
                    companyId: item.cnInv.gc?.companyId,
                    tx
                });

                await trackInventoryPackages(tx, item.cnInv, {
                    status: 'Loaded at Hub',
                    fromBranchId: movement.branchId,
                    toBranchId: item.cnInv.nextLocationId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: `Loaded in ${loadingHeader.hubLoadingNumber}`,
                    tripId: movement.trip.id
                });

                await recordHubInventoryMovement(tx, {
                    cnInv: item.cnInv,
                    movementType: 'loading',
                    action: 'hub-loading',
                    scanType: item.cnInv.docType,
                    sourceLocationId: movement.branchId,
                    targetLocationId: item.cnInv.nextLocationId,
                    statusBefore: item.cnInv.status,
                    statusAfter: 'in-transit',
                    scanSessionId: session?.id || null,
                    hubLoadingId: loadingHeader.id,
                    tripId: movement.trip.id,
                    damaged: item.detail.damaged,
                    remarks: `Loaded in ${loadingHeader.hubLoadingNumber}`,
                    eventDate: loadingDate ? new Date(loadingDate) : new Date(),
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                });
            }

            await commonUtility.tripTracking({
                tripId: movement.trip.id,
                tripNumber: movement.trip.tripNumber,
                status: 'Hub Loading Completed',
                source: movement.trip.source,
                destination: movement.trip.destination,
                currentLocation: movement.branchId,
                remarks: `Hub loading completed with ${loadingHeader.hubLoadingNumber}`,
                createdBy: req.user.name,
                createdById: req.user.id,
                createdByRole: req.user.role,
                clientId: req.user.clientId,
                companyId: resolvedCompanyId,
                tx,
            });

            return loadingHeader;
        });

        return {
            status: 'success',
            message: 'Hub loading created successfully.',
            data: result
        };
    } catch (error) {
        throw commonErrorHandler(error, 'HubLoading', 'loading', 'Hub loading failed. Please try again.');
    }
}));

module.exports = router;
