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
    getInventoryForMovement,
    getPurposeDocumentState,
    getPurposePackageState,
    hasAllPackagesScannedForPurpose,
    recordHubInventoryMovement,
    summarizeInventory,
    trackInventoryPackages,
} = require("../hubMovement.helpers");

const {
    fetchAllData,
} = require("../../../../shared/helpers/masterCreator")({ table: 'HUB_INV_CN_FC_Header' });

const mapInventoryToConsolidationItem = (cnInv, purpose = 'consolidation', scanStateMap = null) => {
    const resolvedPurpose = typeof purpose === 'string' ? purpose : 'consolidation';
    const isDeconsolidation = resolvedPurpose === 'deconsolidation';
    const { scan, damage, scannedPackages, damagedPackages } = getPurposeDocumentState(cnInv, resolvedPurpose);
    const normalizeScanKey = (value) => String(value || '').trim().toUpperCase();
    const stateMap = scanStateMap && typeof scanStateMap.get === 'function' ? scanStateMap : null;

    const mappedDetails = (cnInv.gc?.shipmentDetails || []).map((detail) => {
        const detailKeys = [detail.ghuSrNo, detail.ghuCode, detail.id].filter(Boolean);
        const matchedInvDetail = (cnInv.transactions || []).find((t) => t.packageNumber && detailKeys.includes(t.packageNumber));

        const isParentPkgScanned = Boolean(
            scan ||
            detailKeys.some((k) => scannedPackages.has(k) || scannedPackages.has(normalizeScanKey(k))) ||
            (stateMap && detailKeys.some((k) => stateMap.get(normalizeScanKey(k))?.scan))
        );
        const isParentPkgDamaged = Boolean(
            damage ||
            detailKeys.some((k) => damagedPackages.has(k) || damagedPackages.has(normalizeScanKey(k))) ||
            (stateMap && detailKeys.some((k) => stateMap.get(normalizeScanKey(k))?.damage))
        );

        const labelSerials = (detail.labelSerials || []).map((ls) => {
            const lsScanState = stateMap?.get(normalizeScanKey(ls.serialNo));
            const isLsScanned = Boolean(
                isParentPkgScanned ||
                (ls.serialNo && (scannedPackages.has(ls.serialNo) || scannedPackages.has(normalizeScanKey(ls.serialNo)))) ||
                lsScanState?.scan
            );
            const isLsDamaged = Boolean(
                isParentPkgDamaged ||
                (ls.serialNo && (damagedPackages.has(ls.serialNo) || damagedPackages.has(normalizeScanKey(ls.serialNo)))) ||
                lsScanState?.damage
            );
            return {
                id: ls.id,
                serialNo: ls.serialNo,
                packageNumber: ls.serialNo,
                ghuid: ls.ghuid,
                depsCount: ls.depsCount || 0,
                scan: isLsScanned,
                damage: isLsDamaged,
            };
        });

        const hasLabelSerials = labelSerials.length > 0;
        const isScanned = hasLabelSerials
            ? labelSerials.every((ls) => ls.scan)
            : isParentPkgScanned;
        const isDamaged = hasLabelSerials
            ? labelSerials.some((ls) => ls.damage)
            : isParentPkgDamaged;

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
            weightUom: detail.weightUom || cnInv.gc?.loadWeightUom || 'KG',
            totalVolume: detail.totalVolume,
            volumeUom: detail.volumeUom || 'CFT',
            scan: isScanned,
            damage: isDamaged,
            labelSerials,
        };
    });

    const isDocScanned = Boolean(
        scan ||
        (mappedDetails.length > 0 && mappedDetails.every((d) => d.scan))
    );
    const isDocDamaged = Boolean(
        damage ||
        (mappedDetails.length > 0 && mappedDetails.some((d) => d.damage))
    );

    const firstDetail = mappedDetails[0] || {};
    const headerWeightUom = cnInv.gc?.loadWeightUom || firstDetail.weightUom || 'KG';
    const headerVolumeUom = firstDetail.volumeUom || 'CFT';

    const totalPackages = Number(
        cnInv.gc?.totalPackages ??
        cnInv.totalPackages ??
        (cnInv.transactions?.length || 0)
    );
    const totalWeight = Number(
        cnInv.gc?.totalWeight ??
        cnInv.totalWeight ??
        cnInv.gc?.loadWeight ??
        (cnInv.transactions?.reduce((sum, item) => sum + Number(item.weight || 0), 0) || 0)
    );
    const totalVolume = Number(
        cnInv.gc?.totalVolume ??
        cnInv.totalVolume ??
        (cnInv.transactions?.reduce((sum, item) => sum + Number(item.volume || 0), 0) || 0)
    );

    return {
        gcId: cnInv.gcId,
        gcNumber: cnInv.gc?.gcNumber || cnInv.docNumber,
        docType: cnInv.docType,
        docNumber: cnInv.docNumber,
        branchId: cnInv.branchId,
        nextLocationId: cnInv.nextLocationId,
        nextLocationName: cnInv.nextLocation?.branchName || null,
        nextLocationCode: cnInv.nextLocation?.branchCode || null,
        status: cnInv.status,
        totalPackages,
        totalWeight,
        weightUom: headerWeightUom,
        totalVolume,
        volumeUom: headerVolumeUom,
        customerName: cnInv.gc?.customerName || null,
        consignorName: cnInv.gc?.consignorName || null,
        consigneeName: cnInv.gc?.consigneeName || null,
        scan: isDocScanned,
        damage: isDocDamaged,
        details: mappedDetails,
    };
};

const pickBestConsolidationMatch = (candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId) => {
    if (!candidates || candidates.length === 0) return null;

    const matchesParent = (p) => {
        if (parentHubCNInvId && p.hub_CNInv?.id !== parentHubCNInvId) return false;
        if (parentDocNumber && p.hub_CNInv?.docNumber !== parentDocNumber) return false;
        if (parentGcId && p.hub_CNInv?.gcId !== parentGcId) return false;
        return true;
    };

    // Priority 1: status received + expectedDestination + parent
    let match = candidates.find((p) => p.hub_CNInv?.status === 'received' && (!expectedDestination || p.hub_CNInv?.nextLocationId === expectedDestination) && matchesParent(p));
    if (match) return match;

    // Priority 2: expectedDestination + parent
    if (expectedDestination) {
        match = candidates.find((p) => p.hub_CNInv?.nextLocationId === expectedDestination && matchesParent(p));
        if (match) return match;
    }

    // Priority 3: status received + parent
    match = candidates.find((p) => p.hub_CNInv?.status === 'received' && matchesParent(p));
    if (match) return match;

    // Priority 4: parent only
    match = candidates.find((p) => matchesParent(p));
    if (match) return match;

    // Priority 5: status received + expectedDestination
    match = candidates.find((p) => p.hub_CNInv?.status === 'received' && (!expectedDestination || p.hub_CNInv?.nextLocationId === expectedDestination));
    if (match) return match;

    // Fallback: first candidate
    return candidates[0];
};

const resolveConsolidationInventory = async (tx, clientId, row = {}, branchId = null, targetDestination = null) => {
    const rawInputType = String(row?.inputType || '').toUpperCase();
    const isExplicitLabel = rawInputType === 'LABEL' || String(row?.docNumber || '').startsWith('GHUL-');
    const isPackageLikeInput = ['GHU', 'PACKAGE', 'LABEL'].includes(rawInputType) || isExplicitLabel;

    if (isPackageLikeInput) {
        let packageRow = null;
        const expectedDestination = row.destination || row.destnation || targetDestination || null;
        let parentDocNumber = row.gcNumber || row.cnNumber || row.gcDocNumber || row.parentDocNumber || null;
        const parentGcId = row.gcId || null;
        const parentHubCNInvId = row.hubCNInvId || row.cnInvId || null;

        const packageInclude = {
            hub_CNInv: {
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
            }
        };

        const fetchCandidates = async (packageNumberCondition, extraWhere = {}) => {
            return tx.HUB_INV_CN_Detail.findMany({
                where: {
                    packageNumber: packageNumberCondition,
                    hub_CNInv: {
                        gc: {
                            is: {
                                clientId,
                            }
                        },
                        ...extraWhere,
                    }
                },
                include: packageInclude
            });
        };

        // If explicit label type or GHUL- prefix, resolve serial first
        if (isExplicitLabel) {
            const labelRow = await tx.OM_CN_Goods_Label_Serial.findFirst({
                where: {
                    serialNo: row.docNumber,
                    shipmentDetail: {
                        bookingRequest: {
                            clientId,
                        }
                    }
                },
                include: {
                    shipmentDetail: {
                        include: {
                            bookingRequest: {
                                select: {
                                    gcNumber: true,
                                }
                            }
                        }
                    }
                }
            });

            if (labelRow?.shipmentDetail) {
                const sd = labelRow.shipmentDetail;
                if (!parentDocNumber && sd.bookingRequest?.gcNumber) {
                    parentDocNumber = sd.bookingRequest.gcNumber;
                }
                const candidateKeys = [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean);

                if (branchId && candidateKeys.length > 0) {
                    const candidates = await fetchCandidates({ in: candidateKeys }, { branchId });
                    packageRow = pickBestConsolidationMatch(candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId);
                }

                if (!packageRow && candidateKeys.length > 0) {
                    const candidates = await fetchCandidates({ in: candidateKeys });
                    packageRow = pickBestConsolidationMatch(candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId);
                }
            }
        }

        // Query by row.docNumber at branchId
        if (!packageRow && branchId) {
            const candidates = await fetchCandidates(row.docNumber, { branchId });
            packageRow = pickBestConsolidationMatch(candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId);
        }

        // If not found yet and wasn't checked as explicit label, check OM_CN_Goods_Label_Serial
        if (!packageRow && !isExplicitLabel) {
            const labelRow = await tx.OM_CN_Goods_Label_Serial.findFirst({
                where: {
                    serialNo: row.docNumber,
                    shipmentDetail: {
                        bookingRequest: {
                            clientId,
                        }
                    }
                },
                include: {
                    shipmentDetail: {
                        include: {
                            bookingRequest: {
                                select: {
                                    gcNumber: true,
                                }
                            }
                        }
                    }
                }
            });

            if (labelRow?.shipmentDetail) {
                const sd = labelRow.shipmentDetail;
                if (!parentDocNumber && sd.bookingRequest?.gcNumber) {
                    parentDocNumber = sd.bookingRequest.gcNumber;
                }
                const candidateKeys = [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean);

                if (branchId && candidateKeys.length > 0) {
                    const candidates = await fetchCandidates({ in: candidateKeys }, { branchId });
                    packageRow = pickBestConsolidationMatch(candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId);
                }

                if (!packageRow && candidateKeys.length > 0) {
                    const candidates = await fetchCandidates({ in: candidateKeys });
                    packageRow = pickBestConsolidationMatch(candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId);
                }
            }
        }

        // Fallback without branchId only if still not found
        if (!packageRow) {
            const candidates = await fetchCandidates(row.docNumber);
            packageRow = pickBestConsolidationMatch(candidates, expectedDestination, parentDocNumber, parentHubCNInvId, parentGcId);
        }

        if (!packageRow?.hub_CNInv) {
            throw AppError.notFound(`${rawInputType || 'Package'} Document not found for ${row.docNumber}.`);
        }

        return {
            cnInv: packageRow.hub_CNInv,
            packageRow,
        };
    }

    return {
        cnInv: await getInventoryForMovement(tx, {
            docNumber: row.docNumber,
            clientId,
            branchId,
        }),
        packageRow: null,
    };
};

const getFcDetails = async (req) => {
    const clientId = req.user.clientId;
    const id = req.params?.id || req.body?.id || null;
    const fcNumber = req.body?.fcNumber || null;
    const sessionId = req.body?.sessionId || req.query?.sessionId || null;

    if (!id && !fcNumber) {
        throw AppError.badRequest('FC id or fcNumber is required.');
    }

    const fcHeader = await prisma.HUB_INV_CN_FC_Header.findFirst({
        where: {
            ...(id ? { id } : { fcNumber }),
            clientId,
        },
        include: {
            details: true,
        }
    });

    if (!fcHeader) {
        throw AppError.notFound('FC details not found.');
    }

    const isFcClosed = fcHeader.deconsolidationStatus === 'closed' || Number(fcHeader.remainingPackageCount) === 0;
    const consolidatedDocuments = await prisma.HUB_INV_CN_Header.findMany({
        where: {
            gc: {
                is: {
                    clientId,
                }
            },
            ...(isFcClosed
                ? {
                    OR: [
                        {
                            receiveByDocType: 'FC',
                            receiveByDocNumber: fcHeader.fcNumber,
                        },
                        {
                            movementTransactions: {
                                some: {
                                    fcId: fcHeader.id,
                                }
                            }
                        }
                    ]
                }
                : {
                    status: 'consolidated',
                    receiveByDocType: 'FC',
                    receiveByDocNumber: fcHeader.fcNumber,
                }
            ),
        },
        include: {
            nextLocation: {
                select: {
                    id: true,
                    branchName: true,
                    branchCode: true,
                }
            },
            branch: {
                select: {
                    id: true,
                    branchName: true,
                    branchCode: true,
                }
            },
            transactions: {
                orderBy: {
                    packageNumber: 'asc',
                },
            },
            movementTransactions: {
                where: {
                    OR: [
                        {
                            fcId: fcHeader.id,
                            action: { in: ['hub-freight-consolidate', 'hub-freight-deconsolidate'] },
                        },
                        {
                            movementType: 'deconsolidation',
                            action: { in: ['scan-package-deconsolidation', 'scan-cn-deconsolidation', 'damage-package-deconsolidation', 'damage-cn-deconsolidation'] },
                        },
                    ],
                },
                select: {
                    id: true,
                    movementType: true,
                    action: true,
                    packageNumber: true,
                    docNumber: true,
                    damaged: true,
                    eventDate: true,
                    createdAt: true,
                },
                orderBy: { eventDate: 'desc' },
            },
            gc: {
                select: {
                    id: true,
                    gcNumber: true,
                    totalPackages: true,
                    totalWeight: true,
                    totalVolume: true,
                    loadWeight: true,
                    customerName: true,
                    consignorName: true,
                    consigneeName: true,
                    loadWeightUom: true,
                    shipmentDetails: {
                        orderBy: {
                            ghuCode: 'asc',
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
                            weightUom: true,
                            totalVolume: true,
                            volumeUom: true,
                            labelSerials: {
                                orderBy: {
                                    serialNo: 'asc',
                                },
                                select: {
                                    id: true,
                                    serialNo: true,
                                    ghuid: true,
                                    depsCount: true,
                                }
                            }
                        }
                    }
                }
            }
        }
    });

    const deconsolidationSession = sessionId
        ? await prisma.HUB_INV_Scan_Session_Header.findFirst({
            where: {
                id: sessionId,
                fcId: fcHeader.id,
                movementType: 'deconsolidation',
                clientId,
            },
            include: {
                details: {
                    where: { isRemoved: false },
                    orderBy: { scannedAt: 'desc' },
                }
            }
        })
        : await prisma.HUB_INV_Scan_Session_Header.findFirst({
            where: {
                fcId: fcHeader.id,
                movementType: 'deconsolidation',
                status: 'open',
                clientId,
            },
            include: {
                details: {
                    where: { isRemoved: false },
                    orderBy: { scannedAt: 'desc' },
                }
            },
            orderBy: { createdAt: 'desc' },
        });

    const normalizeScanKey = (value) => String(value || '').trim().toUpperCase();

    const scanStateMap = new Map();
    for (const item of (deconsolidationSession?.details || [])) {
        const scanKey = normalizeScanKey(item?.scanValue);
        if (!scanKey || scanStateMap.has(scanKey)) continue;
        scanStateMap.set(scanKey, {
            scan: item.status === 'scanned',
            damage: Boolean(item.damaged),
        });
    }

    const mappedGcs = consolidatedDocuments
        .map((cnInv) => mapInventoryToConsolidationItem(cnInv, 'deconsolidation', scanStateMap))
        .filter((item) => item.details.length > 0);

    const availableNextLocations = [...new Map(
        consolidatedDocuments
            .filter((item) => item.nextLocationId)
            .map((item) => [item.nextLocationId, {
                id: item.nextLocationId,
                branchName: item.nextLocation?.branchName || null,
                branchCode: item.nextLocation?.branchCode || null,
            }])
    ).values()];

    return {
        status: 'success',
        data: {
            branchId: fcHeader.branchId,
            nextLocationId: fcHeader.destnation || null,
            availableNextLocations,
            gcs: mappedGcs,
        },
    };
};

/**
 * @swagger
 * components:
 *   schemas:
 *     HubFreightConsolidateDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         fcId:
 *           type: string
 *           format: uuid
 *         inputType:
 *           type: string
 *         ghuNumber:
 *           type: string
 *         weight:
 *           type: number
 *           format: float
 *         volume:
 *           type: number
 *           format: float
 *         origin:
 *           type: string
 *         destination:
 *           type: string
 *
 *     HubFreightConsolidate:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         fcNumber:
 *           type: string
 *         branchId:
 *           type: string
 *           format: uuid
 *         destnation:
 *           type: string
 *           format: uuid
 *         outputGHUType:
 *           type: string
 *         outputGHUNumber:
 *           type: string
 *         fcDate:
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
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updateBy:
 *           type: string
 *           nullable: true
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/HubFreightConsolidateDetail'
 *
 *     HubFreightConsolidateCreate:
 *       type: object
 *       required:
 *         - branchId
 *         - destination
 *         - details
 *       properties:
 *         branchId:
 *           type: string
 *           format: uuid
 *         fcDate:
 *           type: string
 *           format: date-time
 *         fcNumber:
 *           type: string
 *           description: Optional. Auto-generated when omitted.
 *         outputGHUType:
 *           type: string
 *           example: FC
 *         outputGHUNumber:
 *           type: string
 *           description: Optional. Defaults to fcNumber.
 *         destination:
 *           type: string
 *           format: uuid
 *           description: Must match selected CN nextLocationId for all rows.
 *         details:
 *           type: array
 *           items:
 *             type: object
 *             required:
 *               - docNumber
 *             properties:
 *               docNumber:
 *                 type: string
 *               inputType:
 *                 type: string
 *               weight:
 *                 type: number
 *                 format: float
 *               volume:
 *                 type: number
 *                 format: float
 *               origin:
 *                 type: string
 *               destination:
 *                 type: string
 *
 *     HubFreightConsolidateBranchGcRequest:
 *       type: object
 *       required:
 *         - branchId
 *       properties:
 *         branchId:
 *           type: string
 *           format: uuid
 *         nextLocationId:
 *           type: string
 *           format: uuid
 *           description: Optional single next location filter. Kept for backward compatibility.
 *         nextLocationIds:
 *           type: array
 *           description: Optional multiple next location filter. When omitted, all branch records are returned.
 *           items:
 *             type: string
 *             format: uuid
 *
 *     HubFreightConsolidateBranchGcItem:
 *       type: object
 *       properties:
 *         gcId:
 *           type: string
 *           format: uuid
 *         gcNumber:
 *           type: string
 *         docType:
 *           type: string
 *         docNumber:
 *           type: string
 *         branchId:
 *           type: string
 *           format: uuid
 *         nextLocationId:
 *           type: string
 *           format: uuid
 *         nextLocationName:
 *           type: string
 *           nullable: true
 *         nextLocationCode:
 *           type: string
 *           nullable: true
 *         status:
 *           type: string
 *         totalPackages:
 *           type: integer
 *         totalWeight:
 *           type: number
 *           format: float
 *         weightUom:
 *           type: string
 *           nullable: true
 *         totalVolume:
 *           type: number
 *           format: float
 *         volumeUom:
 *           type: string
 *           nullable: true
 *         customerName:
 *           type: string
 *           nullable: true
 *         consignorName:
 *           type: string
 *           nullable: true
 *         consigneeName:
 *           type: string
 *           nullable: true
 *         scan:
 *           type: boolean
 *           description: True only when all GHU/package rows are scanned for consolidation.
 *         damage:
 *           type: boolean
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
 *               weightUom:
 *                 type: string
 *                 nullable: true
 *               totalVolume:
 *                 type: number
 *                 format: float
 *                 nullable: true
 *               volumeUom:
 *                 type: string
 *                 nullable: true
 *               scan:
 *                 type: boolean
 *                 default: false
 *               damage:
 *                 type: boolean
 *                 default: false
 *               labelSerials:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                       format: uuid
 *                     serialNo:
 *                       type: string
 *                     packageNumber:
 *                       type: string
 *                     ghuid:
 *                       type: string
 *                       format: uuid
 *                     depsCount:
 *                       type: integer
 *                     scan:
 *                       type: boolean
 *                     damage:
 *                       type: boolean
 *
 *     HubFreightDeconsolidate:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         fcNumber:
 *           type: string
 *         branchId:
 *           type: string
 *           format: uuid
 *         docNumbers:
 *           type: array
 *           description: Optional. When omitted, all documents under the FC are deconsolidated.
 *           items:
 *             type: string
 *
 * tags:
 *   - name: HubFreightConsolidate
 *     description: Hub freight consolidation and deconsolidation APIs
 *
 * /hubFreightConsolidate/search-fc:
 *   post:
 *     summary: Search hub freight consolidation records
 *     description: Returns paginated freight consolidation records scoped to the authenticated user's client context.
 *     tags: [HubFreightConsolidate]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     responses:
 *       200:
 *         description: Hub freight consolidation list
 *
 * /hubFreightConsolidate/details-fc/{id}:
 *   post:
 *     summary: Get hub freight consolidation details by ID
 *     description: This endpoint uses POST in the current API design. It also resolves branch labels and deconsolidation scan state for FC detail rows.
 *     tags: [HubFreightConsolidate]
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
 *         description: Hub freight consolidation details
 *
 * /hubFreightConsolidate/branch-gcs:
 *   post:
 *     summary: Get consolidation-eligible branch GCs
 *     description: Returns branch-scoped received CN inventory that is eligible for freight consolidation, including next-location grouping and package-level scan or damage state for consolidation.
 *     tags: [HubFreightConsolidate]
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
 *             $ref: '#/components/schemas/HubFreightConsolidateBranchGcRequest'
 *     responses:
 *       200:
 *         description: Branch and next-location wise GC/GHU list for consolidation
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: object
 *                   properties:
 *                     branchId:
 *                       type: string
 *                       format: uuid
 *                     nextLocationId:
 *                       type: string
 *                       format: uuid
 *                       nullable: true
 *                     availableNextLocations:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: string
 *                             format: uuid
 *                           branchName:
 *                             type: string
 *                             nullable: true
 *                           branchCode:
 *                             type: string
 *                             nullable: true
 *                     gcs:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/HubFreightConsolidateBranchGcItem'
 *
 * /hubFreightConsolidate/consolidate:
 *   post:
 *     summary: Create a freight consolidation
 *     description: Validates branch, next-location, scan completeness, and consolidation state before creating an FC header, marking selected CN inventory as consolidated, and writing CN and package tracking side effects. Selected CNs must belong to the same branch, have the same next location, and all package or GHU rows must already be scanned.
 *     tags: [HubFreightConsolidate]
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
 *             $ref: '#/components/schemas/HubFreightConsolidateCreate'
 *     responses:
 *       200:
 *         description: Hub freight consolidation created successfully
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
 *                   example: Hub freight consolidation created successfully.
 *                 data:
 *                   $ref: '#/components/schemas/HubFreightConsolidate'
 * /hubFreightConsolidate/deconsolidate:
 *   post:
 *     summary: Deconsolidate a freight consolidation
 *     description: Validates that FC items are scanned for deconsolidation, returns linked CN inventory from consolidated to received state, updates FC package counts, and writes CN and package tracking side effects.
 *     tags: [HubFreightConsolidate]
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
 *             $ref: '#/components/schemas/HubFreightDeconsolidate'
 *     responses:
 *       200:
 *         description: Hub freight deconsolidation completed successfully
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
 *                   example: Hub freight deconsolidation completed successfully.
 */

router.all('*', authService.validate);

router.post('/search-fc', requestHandler(async (req) => {
    req.body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) ? req.body : {};
    req.body.clientId = req.user.clientId;
    req.body.sortBy = req.body.sortBy || 'fcDate';
    req.body.sortOrder = req.body.sortOrder || 'desc';

    const branchId = req.body.branchId || req.body.filters?.branchId || req.headers?.branch || req.headers?.['branch'];
    const explicitDestination = req.body.destnation || req.body.filters?.destnation || req.body.destination || req.body.filters?.destination;
    const explicitSource = req.body.sourceBranchId || req.body.filters?.sourceBranchId;

    if (branchId) {
        delete req.body.branchId;
        if (req.body.filters && typeof req.body.filters === 'object') {
            delete req.body.filters.branchId;
        }

        const branchCondition = explicitDestination
            ? { destnation: explicitDestination }
            : explicitSource
                ? { branchId: explicitSource }
                : {
                    OR: [
                        { branchId },
                        { destnation: branchId }
                    ]
                };

        const existingRawAnd = req.body._rawWhere?.AND || [];
        req.body._rawWhere = {
            ...(req.body._rawWhere || {}),
            AND: [
                ...(Array.isArray(existingRawAnd) ? existingRawAnd : [existingRawAnd]),
                branchCondition
            ]
        };
    }

    req.body.filters = {
        ...(req.body.filters || {}),
        remainingPackageCount: req.body.filters?.remainingPackageCount !== undefined
            ? req.body.filters.remainingPackageCount
            : { gt: 0 },
    };

    if (!req.body.include && !req.body.select) {
        req.body.include = {
            branch: {
                select: {
                    id: true,
                    branchName: true,
                    branchCode: true,
                }
            }
        };
    }

    const result = await fetchAllData(req);

    // Enrich destination branch details for rows
    const rows = result?.data?.data;
    if (Array.isArray(rows) && rows.length > 0) {
        const destinationIds = [...new Set(rows.map((r) => r.destnation).filter(Boolean))];
        if (destinationIds.length > 0) {
            const destBranches = await prisma.MST_ADM_Branch.findMany({
                where: { id: { in: destinationIds } },
                select: { id: true, branchName: true, branchCode: true, nameCode: true }
            });
            const destBranchMap = new Map(destBranches.map((b) => [b.id, b]));
            for (const row of rows) {
                const destBranch = destBranchMap.get(row.destnation);
                row.destinationBranch = destBranch || null;
                row.destinationBranchName = destBranch?.branchName || null;
                row.destinationBranchCode = destBranch?.branchCode || null;
            }
        }
    }

    return result;
}));

router.post('/details-fc', requestHandler(getFcDetails));

router.post('/details-fc/:id', requestHandler(getFcDetails));

router.post('/branch-gcs', requestHandler(async (req) => {
    const branchId = req.body?.branchId || req.headers?.branch || req.headers?.['branch'] || req.user?.branchId || req.user?.defaultBranchId;
    const { nextLocationId, nextLocationIds = [] } = req.body || {};

    if (!branchId) {
        throw AppError.badRequest('Branch ID is required.');
    }

    const normalizedNextLocationIds = Array.isArray(nextLocationIds)
        ? [...new Set(nextLocationIds.filter(Boolean))]
        : [];
    const effectiveNextLocationIds = [...new Set([
        ...normalizedNextLocationIds,
        ...(nextLocationId ? [nextLocationId] : []),
    ])];

    const records = await prisma.HUB_INV_CN_Header.findMany({
        where: {
            branchId,
            status: 'received',
            OR: [
                { receiveByDocNumber: null },
                { receiveByDocType: null },
                { NOT: { receiveByDocType: 'FC' } },
            ],
            ...(effectiveNextLocationIds.length ? { nextLocationId: { in: effectiveNextLocationIds } } : {}),
            gc: {
                is: {
                    clientId: req.user.clientId,
                }
            }
        },
        orderBy: {
            receiptDate: 'asc',
        },
        include: {
            nextLocation: {
                select: {
                    id: true,
                    branchName: true,
                    branchCode: true,
                }
            },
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
            },
            transactions: {
                orderBy: {
                    packageNumber: 'asc',
                }
            },
            gc: {
                select: {
                    id: true,
                    gcNumber: true,
                    totalPackages: true,
                    totalWeight: true,
                    totalVolume: true,
                    loadWeight: true,
                    customerName: true,
                    consignorName: true,
                    consigneeName: true,
                    loadWeightUom: true,
                    shipmentDetails: {
                        orderBy: {
                            ghuCode: 'asc',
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
                            weightUom: true,
                            totalVolume: true,
                            volumeUom: true,
                            labelSerials: {
                                orderBy: {
                                    serialNo: 'asc',
                                },
                                select: {
                                    id: true,
                                    serialNo: true,
                                    ghuid: true,
                                    depsCount: true,
                                }
                            }
                        }
                    }
                }
            }
        }
    });

    const mappedGcs = records
        .map((cnInv) => mapInventoryToConsolidationItem(cnInv, 'consolidation'))
        .filter((item) => item.details.length > 0);
    const availableNextLocations = [...new Map(
        records
            .filter((item) => item.nextLocationId)
            .map((item) => [item.nextLocationId, {
                id: item.nextLocationId,
                branchName: item.nextLocation?.branchName || null,
                branchCode: item.nextLocation?.branchCode || null,
            }])
    ).values()];

    return {
        status: 'success',
        data: {
            branchId,
            nextLocationId: nextLocationId || null,
            availableNextLocations,
            gcs: mappedGcs,
        }
    };
}));

router.post('/consolidate', requestHandler(async (req) => {
    try {
        const {
            fcDate,
            fcNumber,
            outputGHUType = 'FC',
            outputGHUNumber,
            destination,
            destnation,
            details = [],
        } = req.body;
        const branchId = req.body?.branchId || req.headers?.branch || req.headers?.['branch'] || req.user?.branchId || req.user?.defaultBranchId;

        if (!branchId) {
            throw AppError.badRequest('Branch ID is required.');
        }

        const result = await prisma.$transaction(async (tx) => {
            const effectiveDetails = details;

            if (!Array.isArray(effectiveDetails) || effectiveDetails.length === 0) {
                throw AppError.badRequest('Consolidation details are required.');
            }

            const uniqueDocNumbers = [...new Set(effectiveDetails.map((item) => item?.docNumber).filter(Boolean))];
            if (uniqueDocNumbers.length !== effectiveDetails.length) {
                throw AppError.badRequest('Duplicate docNumber found in consolidation details.');
            }

            const preparedDetails = [];
            const destinations = new Set();
            let totalWeight = 0;
            let totalVolume = 0;
            let targetDestination = destination || destnation || effectiveDetails.find((d) => d?.destination || d?.destnation)?.destination || effectiveDetails.find((d) => d?.destination || d?.destnation)?.destnation || null;

            for (const row of effectiveDetails) {
                if (!row?.docNumber) {
                    throw AppError.badRequest('docNumber is required in consolidation details.');
                }

                const { cnInv, packageRow } = await resolveConsolidationInventory(tx, req.user.clientId, row, branchId, targetDestination);

                if (!targetDestination && cnInv?.nextLocationId) {
                    targetDestination = cnInv.nextLocationId;
                }

                assertHubInventoryState(cnInv, {
                    branchId,
                    allowedStatuses: ['received'],
                    forbidConsolidated: true,
                });
                if (packageRow) {
                    const { scannedPackages } = getPurposePackageState(cnInv, 'consolidation');
                    const normPkg = String(packageRow.packageNumber || '').trim().toUpperCase();
                    const rowDoc = String(row.docNumber || '').trim().toUpperCase();
                    const rowPkg = String(row.packageNumber || '').trim().toUpperCase();
                    const rowSerial = String(row.serialNo || '').trim().toUpperCase();

                    const isDirectlyScanned = Boolean(
                        (packageRow.packageNumber && (scannedPackages.has(packageRow.packageNumber) || scannedPackages.has(normPkg))) ||
                        (row.docNumber && (scannedPackages.has(row.docNumber) || scannedPackages.has(rowDoc))) ||
                        (row.packageNumber && (scannedPackages.has(row.packageNumber) || scannedPackages.has(rowPkg))) ||
                        (row.serialNo && (scannedPackages.has(row.serialNo) || scannedPackages.has(rowSerial)))
                    );

                    const matchingSd = (cnInv.gc?.shipmentDetails || []).find((sd) => [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean).includes(packageRow.packageNumber));
                    const hasLabels = Array.isArray(matchingSd?.labelSerials) && matchingSd.labelSerials.length > 0;
                    const areLabelsScanned = hasLabels && matchingSd.labelSerials.every((ls) => ls.serialNo && (scannedPackages.has(ls.serialNo) || scannedPackages.has(String(ls.serialNo).trim().toUpperCase())));

                    const isPkgScanned = Boolean(
                        isDirectlyScanned ||
                        areLabelsScanned ||
                        getPurposeDocumentState(cnInv, 'consolidation').scan
                    );
                    if (!isPkgScanned) {
                        throw AppError.unprocessable(`Package ${row.docNumber} must be scanned before consolidation.`);
                    }
                } else {
                    const isCnScanned = Boolean(
                        hasAllPackagesScannedForPurpose(cnInv, 'consolidation') ||
                        getPurposeDocumentState(cnInv, 'consolidation').scan
                    );
                    if (!isCnScanned) {
                        throw AppError.unprocessable(`All GHU/packages must be scanned before consolidation for ${cnInv.docNumber}.`);
                    }
                }

                const summary = summarizeInventory(cnInv);
                const detailWeight = Number(row.weight ?? packageRow?.weight ?? summary.totalWeight ?? 0);
                const detailVolume = Number(row.volume ?? packageRow?.volume ?? summary.totalVolume ?? 0);

                totalWeight += detailWeight;
                totalVolume += detailVolume;
                destinations.add(cnInv.nextLocationId);

                preparedDetails.push({
                    cnInv,
                    packageRow,
                    detail: {
                        inputType: row.inputType || (packageRow ? 'Package' : (cnInv.docType || 'GC')),
                        ghuNumber: row.docNumber,
                        weight: detailWeight,
                        volume: detailVolume,
                        origin: row.origin || cnInv.branchId,
                        destination: row.destination || cnInv.nextLocationId,
                    }
                });
            }

            const resolvedDestination = destination || destnation || preparedDetails[0]?.detail.destination;
            if (!resolvedDestination) {
                throw AppError.badRequest('Destination is required for freight consolidation.');
            }

            if (destinations.size > 1) {
                throw AppError.unprocessable('All selected CNs must have the same next location for consolidation.');
            }

            if (preparedDetails.some((item) => item.detail.destination !== resolvedDestination)) {
                throw AppError.unprocessable('Destination does not match one or more selected CN next locations.');
            }

            const resolvedFcNumber = fcNumber || buildHubMovementNumber('HFC');
            const resolvedOutputGHUType = outputGHUType;
            const resolvedOutputGHUNumber = outputGHUNumber || resolvedFcNumber;

            const totalPackageCount = preparedDetails.reduce(
                (sum, item) => sum + (item.packageRow ? 1 : Number(item.cnInv.transactions?.length || 1)),
                0
            );

            const fcHeader = await tx.HUB_INV_CN_FC_Header.create({
                data: {
                    fcNumber: resolvedFcNumber,
                    branchId,
                    destnation: resolvedDestination,
                    outputGHUType: resolvedOutputGHUType,
                    outputGHUNumber: resolvedOutputGHUNumber,
                    fcDate: fcDate ? new Date(fcDate) : new Date(),
                    totalWeight,
                    totalVolume,
                    originalPackageCount: totalPackageCount,
                    remainingPackageCount: totalPackageCount,
                    deconsolidationStatus: 'open',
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

            const processedCnIds = new Set();
            for (const item of preparedDetails) {
                if (!processedCnIds.has(item.cnInv.id)) {
                    processedCnIds.add(item.cnInv.id);
                    await tx.HUB_INV_CN_Header.update({
                        where: { id: item.cnInv.id },
                        data: {
                            status: 'consolidated',
                            receiveByDocType: 'FC',
                            receiveByDocNumber: fcHeader.fcNumber,
                            scan: false,
                        }
                    });

                    await tx.HUB_INV_CN_Detail.updateMany({
                        where: { hubCNInvId: item.cnInv.id },
                        data: {
                            scan: false,
                        }
                    });

                    await commonUtility.CNTracking({
                        cnNumber: item.cnInv.docNumber,
                        status: 'Consolidated at Hub',
                        fromBranchId: branchId,
                        toBranchId: item.cnInv.nextLocationId,
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                        remarks: `Consolidated in ${fcHeader.fcNumber}`,
                        gcId: item.cnInv.gcId,
                        bookingId: item.cnInv.gc?.bookingId,
                        clientId: item.cnInv.gc?.clientId,
                        companyId: item.cnInv.gc?.companyId,
                        tx
                    });
                }

                if (item.packageRow) {
                    await tx.HUB_INV_CN_Detail.update({
                        where: { id: item.packageRow.id },
                        data: {
                            activityType: 'consolidate',
                            remarks: `Consolidated in ${fcHeader.fcNumber}`,
                            scan: false,
                        }
                    });

                    await commonUtility.packageTracking({
                        packageNumber: item.packageRow.packageNumber,
                        bookingId: item.cnInv.gc?.bookingId,
                        gcId: item.cnInv.gcId,
                        clientId: item.cnInv.gc?.clientId,
                        companyId: item.cnInv.gc?.companyId,
                        status: 'Consolidated at Hub',
                        fromBranchId: branchId,
                        toBranchId: item.cnInv.nextLocationId,
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                        remarks: `Consolidated in ${fcHeader.fcNumber}`,
                        tx,
                    });

                    if (item.detail.ghuNumber && item.detail.ghuNumber !== item.packageRow.packageNumber) {
                        await commonUtility.packageTracking({
                            packageNumber: item.detail.ghuNumber,
                            bookingId: item.cnInv.gc?.bookingId,
                            gcId: item.cnInv.gcId,
                            clientId: item.cnInv.gc?.clientId,
                            companyId: item.cnInv.gc?.companyId,
                            status: 'Consolidated at Hub',
                            fromBranchId: branchId,
                            toBranchId: item.cnInv.nextLocationId,
                            createdBy: req.user.name,
                            createdById: req.user.id,
                            createdByRole: req.user.role,
                            remarks: `Consolidated in ${fcHeader.fcNumber}`,
                            tx,
                        });
                    }

                    await recordHubInventoryMovement(tx, {
                        cnInv: {
                            ...item.cnInv,
                            transactions: [item.packageRow],
                        },
                        movementType: 'consolidation',
                        action: 'hub-freight-consolidate',
                        scanType: item.detail.inputType,
                        sourceLocationId: branchId,
                        targetLocationId: item.cnInv.nextLocationId,
                        statusBefore: item.cnInv.status,
                        statusAfter: 'consolidated',
                        hubCNInvDetailId: item.packageRow.id,
                        fcId: fcHeader.id,
                        remarks: `Consolidated in ${fcHeader.fcNumber}`,
                        eventDate: fcDate ? new Date(fcDate) : new Date(),
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                    });
                } else {
                    await tx.HUB_INV_CN_Detail.updateMany({
                        where: { hubCNInvId: item.cnInv.id },
                        data: {
                            activityType: 'consolidate',
                            remarks: `Consolidated in ${fcHeader.fcNumber}`,
                        }
                    });

                    await trackInventoryPackages(tx, item.cnInv, {
                        status: 'Consolidated at Hub',
                        fromBranchId: branchId,
                        toBranchId: item.cnInv.nextLocationId,
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                        remarks: `Consolidated in ${fcHeader.fcNumber}`,
                    });

                    await recordHubInventoryMovement(tx, {
                        cnInv: item.cnInv,
                        movementType: 'consolidation',
                        action: 'hub-freight-consolidate',
                        scanType: item.detail.inputType,
                        sourceLocationId: branchId,
                        targetLocationId: item.cnInv.nextLocationId,
                        statusBefore: item.cnInv.status,
                        statusAfter: 'consolidated',
                        fcId: fcHeader.id,
                        remarks: `Consolidated in ${fcHeader.fcNumber}`,
                        eventDate: fcDate ? new Date(fcDate) : new Date(),
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                    });
                }
            }

            return fcHeader;
        }, {
            maxWait: 10000,
            timeout: 30000,
        });

        return {
            status: 'success',
            message: 'Hub freight consolidation created successfully.',
            data: result,
        };
    } catch (error) {
        throw commonErrorHandler(error, 'HubFreightConsolidate', 'consolidate', 'Hub freight consolidation failed. Please try again.');
    }
}));

router.post('/deconsolidate', requestHandler(async (req) => {
    try {
        const {
            id,
            fcNumber,
            sessionId,
        } = req.body;
        const branchId = req.body?.branchId || req.headers?.branch || req.headers?.['branch'] || req.user?.branchId || req.user?.defaultBranchId;

        if (!id && !fcNumber && !sessionId) {
            throw AppError.badRequest('FC id or fcNumber is required.');
        }

        if (!branchId) {
            throw AppError.badRequest('Branch ID is required.');
        }

        const result = await prisma.$transaction(async (tx) => {
            const session = sessionId
                ? await getHubScanSession(tx, {
                    sessionId,
                    movementType: 'deconsolidation',
                    clientId: req.user.clientId,
                })
                : null;

            const effectiveBranchId = branchId || session?.branchId || req.user.branchId;

            const fcHeader = await tx.HUB_INV_CN_FC_Header.findFirst({
            where: {
                ...(id ? { id } : (fcNumber ? { fcNumber } : { id: session?.fcId })),
                clientId: req.user.clientId,
            },
            include: {
                details: true,
            }
        });

        if (!fcHeader) {
            throw AppError.notFound('Freight consolidation record not found.');
        }

        const consolidatedDocuments = await tx.HUB_INV_CN_Header.findMany({
            where: {
                receiveByDocType: 'FC',
                receiveByDocNumber: fcHeader.fcNumber,
                gc: {
                    is: {
                        clientId: req.user.clientId,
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
                        where: {
                            movementType: 'deconsolidation',
                            action: { in: ['scan-package-deconsolidation', 'scan-cn-deconsolidation'] },
                        },
                        select: {
                            movementType: true,
                            action: true,
                            packageNumber: true,
                            docNumber: true,
                        }
                    }
                },
                orderBy: { docNumber: 'asc' }
            });

            if (!consolidatedDocuments.length) {
                throw AppError.notFound('No consolidated CNs found for this FC.');
            }

            const getDetailNumber = (item) => item?.ghuNumber || item?.inputNumber || null;
            const normalizeKey = (value) => String(value || '').trim().toUpperCase();

            const scannedKeys = new Set(session ? getSessionDocNumbers(session).map(normalizeKey) : []);
            const movementKeys = new Set(
                consolidatedDocuments.flatMap((cnInv) => (cnInv.movementTransactions || []).map((movement) => {
                    if (movement.action === 'scan-package-deconsolidation') {
                        return normalizeKey(movement.packageNumber);
                    }
                    if (movement.action === 'scan-cn-deconsolidation') {
                        return normalizeKey(movement.docNumber);
                    }
                    return '';
                })).filter(Boolean)
            );

            for (const cnInv of consolidatedDocuments) {
                if (hasAllPackagesScannedForPurpose(cnInv, 'deconsolidation')) {
                    movementKeys.add(normalizeKey(cnInv.docNumber));
                }
            }

            const unscannedItems = (fcHeader.details || []).filter((item) => {
                const detailNumber = normalizeKey(getDetailNumber(item));
                return detailNumber && !scannedKeys.has(detailNumber) && !movementKeys.has(detailNumber);
            });

            if (unscannedItems.length) {
                throw AppError.unprocessable('All FC items must be scanned for deconsolidation before proceeding.');
            }

            const updatedDocs = [];
            let totalDeconsolidatedPackages = 0;

            for (const cnInv of consolidatedDocuments) {
                assertHubInventoryState(cnInv, {
                    allowedStatuses: ['consolidated'],
                    requireConsolidated: true,
                    consolidatedNumber: fcHeader.fcNumber,
                });

                const onwardNextLocationId = (cnInv.gc?.deliveryBranchId && cnInv.gc.deliveryBranchId !== effectiveBranchId)
                    ? cnInv.gc.deliveryBranchId
                    : (cnInv.nextLocationId !== effectiveBranchId ? cnInv.nextLocationId : null);

                const updatedHeader = await tx.HUB_INV_CN_Header.update({
                    where: { id: cnInv.id },
                    data: {
                        status: 'received',
                        branchId: effectiveBranchId || cnInv.branchId,
                        ...(onwardNextLocationId ? { nextLocationId: onwardNextLocationId } : {}),
                        receiveByDocType: null,
                        receiveByDocNumber: null,
                        scan: false,
                    }
                });

                await tx.HUB_INV_CN_Detail.updateMany({
                    where: { hubCNInvId: cnInv.id },
                    data: {
                        activityType: 'deconsolidate',
                        remarks: `Deconsolidated from ${fcHeader.fcNumber}`,
                        scan: false,
                    }
                });

                await commonUtility.CNTracking({
                    cnNumber: cnInv.docNumber,
                    status: 'Deconsolidated at Hub',
                    fromBranchId: branchId,
                    toBranchId: cnInv.nextLocationId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: `Deconsolidated from ${fcHeader.fcNumber}`,
                    gcId: cnInv.gcId,
                    bookingId: cnInv.gc?.bookingId,
                    clientId: cnInv.gc?.clientId,
                    companyId: cnInv.gc?.companyId,
                    tx
                });

                await trackInventoryPackages(tx, cnInv, {
                    status: 'Deconsolidated at Hub',
                    fromBranchId: branchId,
                    toBranchId: cnInv.nextLocationId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: `Deconsolidated from ${fcHeader.fcNumber}`,
                });

                await recordHubInventoryMovement(tx, {
                    cnInv,
                    movementType: 'deconsolidation',
                    action: 'hub-freight-deconsolidate',
                    scanType: cnInv.docType,
                    sourceLocationId: branchId,
                    targetLocationId: cnInv.nextLocationId,
                    statusBefore: 'consolidated',
                    statusAfter: 'received',
                    scanSessionId: session?.id || null,
                    fcId: fcHeader.id,
                    remarks: `Deconsolidated from ${fcHeader.fcNumber}`,
                    eventDate: new Date(),
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                });

                totalDeconsolidatedPackages += Number(cnInv.transactions?.length || 0);
                updatedDocs.push(updatedHeader);
            }

            const deconsolidatedCount = Math.max(Number(fcHeader.details?.length || 0), totalDeconsolidatedPackages);
            const remainingPackageCount = Math.max(Number(fcHeader.remainingPackageCount ?? fcHeader.originalPackageCount ?? 0) - deconsolidatedCount, 0);

            await tx.HUB_INV_CN_FC_Header.update({
                where: { id: fcHeader.id },
                data: {
                    deconsolidatedPackageCount: Math.min(
                        Number(fcHeader.originalPackageCount || deconsolidatedCount),
                        Number(fcHeader.deconsolidatedPackageCount || 0) + deconsolidatedCount
                    ),
                    remainingPackageCount,
                    deconsolidationStatus: remainingPackageCount === 0 ? 'closed' : 'partial',
                    deconsolidatedAt: remainingPackageCount === 0 ? new Date() : fcHeader.deconsolidatedAt,
                    updateAt: new Date(),
                    updateBy: req.user.id,
                }
            });

            return {
                fcHeader,
                documents: updatedDocs,
            };
        });

        return {
            status: 'success',
            message: 'Hub freight deconsolidation completed successfully.',
            data: result,
        };
    } catch (error) {
        throw commonErrorHandler(error, 'HubFreightConsolidate', 'deconsolidate', 'Hub freight deconsolidation failed. Please try again.');
    }
}));

module.exports = router;
