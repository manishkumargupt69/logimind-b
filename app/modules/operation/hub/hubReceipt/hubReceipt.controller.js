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
    getPurposePackageState,
    recordHubInventoryMovement,
    summarizeInventory,
    trackInventoryPackages,
} = require("../hubMovement.helpers");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'HUB_INV_CN_Receiving_Header' });

/**
 * @swagger
 * components:
 *   schemas:
 *     HubReceiptDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         hubReceivingId:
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
 *         damaged:
 *           type: boolean
 *           default: false
 *         status:
 *           type: string
 *           example: ok
 *
 *     HubReceipt:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         hubReceivingNumber:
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
 *         receivingDate:
 *           type: string
 *           format: date-time
 *         totalWeight:
 *           type: number
 *           format: float
 *         totalVolume:
 *           type: number
 *           format: float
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
 *             $ref: '#/components/schemas/HubReceiptDetail'
 *
 *     HubReceiptCreate:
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
 *         receivingDate:
 *           type: string
 *           format: date-time
 *         hubReceivingNumber:
 *           type: string
 *         nextLocationId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         totalWeight:
 *           type: number
 *           format: float
 *           nullable: true
 *         totalVolume:
 *           type: number
 *           format: float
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
 *               damaged:
 *                 type: boolean
 *               status:
 *                 type: string
 *                 example: ok
 *
 *     HubReceiptTripGcRequest:
 *       type: object
 *       required:
 *         - tripId
 *       properties:
 *         tripId:
 *           type: string
 *           format: uuid
 *         nextLocationIds:
 *           type: array
 *           description: Optional branch ids. When provided, only GCs/GHUs for these next locations are returned.
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         tripId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         nextLocationIds:
 *           - "11111111-1111-1111-1111-111111111111"
 *           - "22222222-2222-2222-2222-222222222222"
 *
 *     HubReceiptTripGcItem:
 *       type: object
 *       properties:
 *         gcId:
 *           type: string
 *           format: uuid
 *         gcNumber:
 *           type: string
 *         nextLocationId:
 *           type: string
 *           format: uuid
 *         nextLocationName:
 *           type: string
 *           nullable: true
 *         nextLocationCode:
 *           type: string
 *           nullable: true
 *         totalPackages:
 *           type: integer
 *           nullable: true
 *         totalWeight:
 *           type: number
 *           format: float
 *           nullable: true
 *         totalVolume:
 *           type: number
 *           format: float
 *           nullable: true
 *         customerName:
 *           type: string
 *         consignorName:
 *           type: string
 *         consigneeName:
 *           type: string
 *         details:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               ghuid:
 *                 type: string
 *                 format: uuid
 *               ghuCode:
 *                 type: string
 *               ghuName:
 *                 type: string
 *               ghuDescription:
 *                 type: string
 *                 nullable: true
 *               ghuSrNo:
 *                 type: string
 *                 nullable: true
 *               quantity:
 *                 type: integer
 *               weight:
 *                 type: number
 *                 format: float
 *               totalWeight:
 *                 type: number
 *                 format: float
 *                 nullable: true
 *               totalVolume:
 *                 type: number
 *                 format: float
 *                 nullable: true
 *               scan:
 *                 type: boolean
 *                 default: false
 *               damage:
 *                 type: boolean
 *                 default: false
 *
 *     HubReceiptTripGcResponse:
 *       type: object
 *       properties:
 *         trip:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             tripNumber:
 *               type: string
 *             source:
 *               type: string
 *             destination:
 *               type: string
 *             vehicleNumber:
 *               type: string
 *               nullable: true
 *             driverName:
 *               type: string
 *               nullable: true
 *         availableNextLocations:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               branchName:
 *                 type: string
 *               branchCode:
 *                 type: string
 *         gcs:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubReceiptTripGcItem'
 *
 * tags:
 *   - name: HubReceipt
 *     description: Hub receipt management APIs
 *
 * /hubReceipt/search-receipt:
 *   post:
 *     summary: Search hub receipt records
 *     description: Returns paginated hub receipt records scoped to the authenticated user's client context.
 *     tags: [HubReceipt]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     responses:
 *       200:
 *         description: Hub receipt list
 *
 * /hubReceipt/details-receipt/{id}:
 *   post:
 *     summary: Get hub receipt details by ID
 *     description: This endpoint uses POST in the current API design and applies client scoping from the authenticated user.
 *     tags: [HubReceipt]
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
 *         description: Hub receipt details
 *
 * /hubReceipt/trip-gcs:
 *   post:
 *     summary: Get trip GC list with GHU details for hub receipt
 *     description: Resolves the selected trip and returns receipt-eligible GCs with next-location grouping and package-level scan or damage state for receipt operations.
 *     tags: [HubReceipt]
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
 *             $ref: '#/components/schemas/HubReceiptTripGcRequest'
 *     responses:
 *       200:
 *         description: Trip GC list with next location wise filtered GHU details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/HubReceiptTripGcResponse'
 *
 * /hubReceipt/receipt:
 *   post:
 *     summary: Create a hub receipt entry
 *     description: Creates a hub receipt, validates the current hub inventory state of each document, moves eligible CN inventory rows into received state, and writes CN, package, and trip tracking side effects.
 *     tags: [HubReceipt]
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
 *             $ref: '#/components/schemas/HubReceiptCreate'
 *     responses:
 *       200:
 *         description: Hub receipt created successfully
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
 *                   example: Hub receipt created successfully.
 *                 data:
 *                   $ref: '#/components/schemas/HubReceipt'
 */

router.all('*', authService.validate);

router.post('/search-receipt', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.sortBy = req.body.sortBy || 'receivingDate';
    req.body.sortOrder = req.body.sortOrder || 'desc';
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-receipt/:id', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchById)(req, res, next);
});

router.post('/trip-gcs', requestHandler(async (req) => {
    const clientId = req.user.clientId;
    const companyId = getCompanyIdFromRequest(req);
    const { tripId, nextLocationIds = [] } = req.body || {};

    if (!tripId) {
        throw AppError.badRequest('tripId is required.');
    }

    const normalizedNextLocationIds = Array.isArray(nextLocationIds)
        ? [...new Set(nextLocationIds.filter(Boolean))]
        : [];

    const trip = await prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            id: tripId,
            clientId,
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            tripNumber: true,
            source: true,
            destination: true,
            vehicleNumber: true,
            driverName: true,
        }
    });

    if (!trip) {
        throw AppError.notFound('Trip not found.');
    }

    const gcs = await prisma.OM_CN_Header.findMany({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            bookingJobs: {
                some: {
                    tripId,
                }
            }
        },
        orderBy: {
            gcDate: 'asc'
        },
        select: {
            id: true,
            gcNumber: true,
            totalPackages: true,
            totalWeight: true,
            totalVolume: true,
            customerName: true,
            consignorName: true,
            consigneeName: true,
            deliveryBranchId: true,
            deliveryBranch: {
                select: {
                    id: true,
                    branchName: true,
                    branchCode: true,
                }
            },
            shipmentDetails: {
                orderBy: {
                    ghuCode: 'asc'
                },
                select: {
                    id: true,
                    ghuid: true,
                    ghuCode: true,
                    ghuName: true,
                    ghuDescription: true,
                    ghuSrNo: true,
                    quantity: true,
                    weight: true,
                    totalWeight: true,
                    totalVolume: true,
                }
            },
            hub_CNInv: {
                orderBy: {
                    receiptDate: 'desc'
                },
                take: 1,
                select: {
                    id: true,
                    nextLocationId: true,
                    status: true,
                    scan: true,
                    receiptDate: true,
                    transactions: {
                        select: {
                            packageNumber: true,
                            scan: true,
                            damage: true,
                        }
                    },
                    movementTransactions: {
                        select: {
                            movementType: true,
                            action: true,
                            packageNumber: true,
                        }
                    },
                    nextLocation: {
                        select: {
                            id: true,
                            branchName: true,
                            branchCode: true,
                        }
                    }
                }
            }
        }
    });

    const mappedGcs = gcs.map((gc) => {
        const latestInventory = Array.isArray(gc.hub_CNInv) && gc.hub_CNInv.length ? gc.hub_CNInv[0] : null;
        const nextLocation = latestInventory?.nextLocation || gc.deliveryBranch || null;
        const nextLocationId = latestInventory?.nextLocationId || gc.deliveryBranchId || null;
        const { scannedPackages, damagedPackages } = getPurposePackageState(latestInventory, 'receipt');
        const isReceiptHeaderScanned = Array.isArray(latestInventory?.movementTransactions)
            && latestInventory.movementTransactions.some((item) => item?.movementType === 'receipt' && item?.action === 'scan-cn-receipt');
        const directScannedPackages = new Set(
            Array.isArray(latestInventory?.transactions)
                ? latestInventory.transactions
                    .filter((item) => item?.packageNumber && item?.scan === true)
                    .map((item) => item.packageNumber)
                : []
        );
        const directDamagedPackages = new Set(
            Array.isArray(latestInventory?.transactions)
                ? latestInventory.transactions
                    .filter((item) => item?.packageNumber && item?.damage === true)
                    .map((item) => item.packageNumber)
                : []
        );
        const details = (gc.shipmentDetails || []).map((detail) => {
            const packageKey = detail.ghuSrNo || detail.ghuCode || null;
            return {
            id: detail.id,
            ghuid: detail.ghuid,
            ghuCode: detail.ghuCode,
            ghuName: detail.ghuName,
            ghuDescription: detail.ghuDescription,
            ghuSrNo: detail.ghuSrNo,
            quantity: detail.quantity,
            weight: detail.weight,
            totalWeight: detail.totalWeight,
            totalVolume: detail.totalVolume,
            scan: isReceiptHeaderScanned || (packageKey ? (scannedPackages.has(packageKey) || directScannedPackages.has(packageKey)) : false),
            damage: packageKey ? (damagedPackages.has(packageKey) || directDamagedPackages.has(packageKey)) : false,
            };
        });

        return {
            gcId: gc.id,
            gcNumber: gc.gcNumber,
            totalPackages: gc.totalPackages,
            totalWeight: gc.totalWeight,
            totalVolume: gc.totalVolume,
            customerName: gc.customerName,
            consignorName: gc.consignorName,
            consigneeName: gc.consigneeName,
            nextLocationId,
            nextLocationName: nextLocation?.branchName || null,
            nextLocationCode: nextLocation?.branchCode || null,
            details,
        };
    }).filter((gc) => gc.details.length > 0);

    const availableNextLocations = [...new Map(
        mappedGcs
            .filter((item) => item.nextLocationId)
            .map((item) => [item.nextLocationId, {
                id: item.nextLocationId,
                branchName: item.nextLocationName,
                branchCode: item.nextLocationCode,
            }])
    ).values()];

    const filteredGcs = normalizedNextLocationIds.length
        ? mappedGcs.filter((item) => normalizedNextLocationIds.includes(item.nextLocationId))
        : mappedGcs;

    return {
        status: 'success',
        data: {
            trip,
            availableNextLocations,
            gcs: filteredGcs,
        }
    };
}));

router.post('/receipt', requestHandler(async (req) => {
    try {
        const {
            tripId,
            sessionId,
            branchId = req.user.branchId,
            vehicleNumber,
            driverName,
            receivingDate,
            hubReceivingNumber,
            nextLocationId,
            details = []
        } = req.body;

        const companyId = getCompanyIdFromRequest(req);

        const result = await prisma.$transaction(async (tx) => {
            const session = sessionId
                ? await getHubScanSession(tx, {
                    sessionId,
                    movementType: 'receipt',
                    clientId: req.user.clientId,
                    companyId,
                })
                : null;

            const sessionDetails = session ? getActiveSessionDetails(session, { includeMissing: true }) : [];
            const effectiveDetails = session
                ? sessionDetails.map((item) => ({
                    docNumber: item.docNumber,
                    docType: item.docType,
                    weight: item.weight,
                    volume: item.volume,
                    damaged: item.damaged,
                    status: item.status || 'ok',
                }))
                : details;

            if (!Array.isArray(effectiveDetails) || effectiveDetails.length === 0) {
                throw AppError.badRequest('Receipt details are required.');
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
                if (!row?.docNumber) throw AppError.badRequest('docNumber is required in receipt details.');

                const cnInv = await getInventoryForMovement(tx, {
                    docNumber: row.docNumber,
                    clientId: req.user.clientId
                });
                const isExtra = row.status === 'extra';
                assertHubInventoryState(cnInv, {
                    allowedStatuses: ['in-transit', 'received'],
                    forbidConsolidated: true,
                });
                const summary = summarizeInventory(cnInv);

                totalWeight += Number(row.weight ?? summary.totalWeight ?? 0);
                totalVolume += Number(row.volume ?? summary.totalVolume ?? 0);

                preparedDetails.push({
                    cnInv,
                    detail: {
                        gcId: row.gcId || cnInv.gcId,
                        docType: row.docType || cnInv.docType || 'GC',
                        docNumber: cnInv.docNumber,
                        weight: row.weight ?? summary.totalWeight,
                        volume: row.volume ?? summary.totalVolume,
                        damaged: Boolean(row.damaged),
                        status: row.status || 'ok'
                    }
                });
            }

            const resolvedCompanyId = companyId || movement.trip.companyId || preparedDetails[0]?.cnInv?.gc?.companyId;
            if (!resolvedCompanyId) throw AppError.badRequest('Company ID is required.');

            const receivingHeader = await tx.HUB_INV_CN_Receiving_Header.create({
                data: {
                    hubReceivingNumber: hubReceivingNumber || buildHubMovementNumber('HREC'),
                    vehicleNumber: resolvedVehicleNumber,
                    branchId: movement.branchId,
                    tripId: movement.trip.id,
                    driverName: resolvedDriverName,
                    receivingDate: receivingDate ? new Date(receivingDate) : new Date(),
                    totalWeight,
                    totalVolume,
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
                const isMissing = item.detail.status === 'missing';
                const isExtra = item.detail.status === 'extra';

                if (isMissing) {
                    await recordHubInventoryMovement(tx, {
                        cnInv: item.cnInv,
                        movementType: 'receipt',
                        action: 'hub-receipt-missing',
                        scanType: item.cnInv.docType,
                        sourceLocationId: item.cnInv.branchId,
                        targetLocationId: movement.branchId,
                        statusBefore: item.cnInv.status,
                        statusAfter: item.cnInv.status,
                        scanSessionId: session?.id || null,
                        hubReceivingId: receivingHeader.id,
                        tripId: movement.trip.id,
                        missingPackages: Number(item.cnInv.transactions?.length || 0),
                        remarks: session?.missingRemarks || `Missing in ${receivingHeader.hubReceivingNumber}`,
                        eventDate: receivingDate ? new Date(receivingDate) : new Date(),
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                        includePackageRows: false,
                    });
                    continue;
                }

                await tx.HUB_INV_CN_Header.update({
                    where: { id: item.cnInv.id },
                    data: {
                        branchId: movement.branchId,
                        status: 'received',
                        receiptDate: receivingDate ? new Date(receivingDate) : new Date(),
                        nextLocationId: nextLocationId || item.cnInv.nextLocationId,
                        receiveByDocType: 'TRIP',
                        receiveByDocNumber: movement.trip.tripNumber,
                        damage: item.detail.damaged || item.cnInv.damage
                    }
                });

                if (item.detail.damaged) {
                    await tx.HUB_INV_CN_Detail.updateMany({
                        where: { hubCNInvId: item.cnInv.id },
                        data: {
                            activityType: 'receipt',
                            damage: true
                        }
                    });
                } else {
                    await tx.HUB_INV_CN_Detail.updateMany({
                        where: { hubCNInvId: item.cnInv.id },
                        data: {
                            activityType: 'receipt',
                        }
                    });
                }

                await commonUtility.CNTracking({
                    cnNumber: item.cnInv.docNumber,
                    status: isExtra ? 'Extra Received at Hub' : 'Received at Hub',
                    fromBranchId: item.cnInv.branchId,
                    toBranchId: movement.branchId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: isExtra ? `Extra received in ${receivingHeader.hubReceivingNumber}` : `Received in ${receivingHeader.hubReceivingNumber}`,
                    gcId: item.cnInv.gcId,
                    bookingId: item.cnInv.gc?.bookingId,
                    tripId: movement.trip.id,
                    clientId: item.cnInv.gc?.clientId,
                    companyId: item.cnInv.gc?.companyId,
                    tx
                });

                await trackInventoryPackages(tx, item.cnInv, {
                    status: isExtra ? 'Extra Received at Hub' : 'Received at Hub',
                    fromBranchId: item.cnInv.branchId,
                    toBranchId: movement.branchId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: isExtra ? `Extra received in ${receivingHeader.hubReceivingNumber}` : `Received in ${receivingHeader.hubReceivingNumber}`,
                    tripId: movement.trip.id
                });

                await recordHubInventoryMovement(tx, {
                    cnInv: item.cnInv,
                    movementType: 'receipt',
                    action: 'hub-receipt',
                    scanType: item.cnInv.docType,
                    sourceLocationId: item.cnInv.branchId,
                    targetLocationId: movement.branchId,
                    statusBefore: item.cnInv.status,
                    statusAfter: 'received',
                    scanSessionId: session?.id || null,
                    hubReceivingId: receivingHeader.id,
                    tripId: movement.trip.id,
                    damaged: item.detail.damaged,
                    extraPackages: isExtra ? Number(item.cnInv.transactions?.length || 0) : 0,
                    remarks: isExtra ? `Extra received in ${receivingHeader.hubReceivingNumber}` : `Received in ${receivingHeader.hubReceivingNumber}`,
                    eventDate: receivingDate ? new Date(receivingDate) : new Date(),
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                });
            }

            await commonUtility.tripTracking({
                tripId: movement.trip.id,
                tripNumber: movement.trip.tripNumber,
                status: 'Hub Receipt Completed',
                source: movement.trip.source,
                destination: movement.trip.destination,
                currentLocation: movement.branchId,
                remarks: `Hub receipt completed with ${receivingHeader.hubReceivingNumber}`,
                createdBy: req.user.name,
                createdById: req.user.id,
                createdByRole: req.user.role,
                clientId: req.user.clientId,
                companyId: resolvedCompanyId,
                tx,
            });

            return receivingHeader;
        });

        return {
            status: 'success',
            message: 'Hub receipt created successfully.',
            data: result
        };
    } catch (error) {
        throw commonErrorHandler(error, 'HubReceipt', 'receipt', 'Hub receipt failed. Please try again.');
    }
}));

module.exports = router;
