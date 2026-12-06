const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const { assertHubInventoryState, recordHubInventoryMovement } = require("../hubMovement.helpers");
const depsService = require("../../orderManagement/deps/deps.service");
const { uploadImage } = require("../../../../shared/files/multerUploader");
const GCSUploader = require("../../../../shared/files/GCSUploader");


const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'HUB_INV_CN_Header' });


/**
 * @swagger
 * components:
 *   schemas:
 *     HubCNInv:
 *       type: object
 *       required:
 *         - id
 *         - docNumber
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique ID of the Hub CN Inventory record
 *         docNumber:
 *           type: string
 *           description: Document number
 *         status:
 *           type: string
 *           description: Status of the inventory (Pending, Completed, etc.)
 *         branchId:
 *           type: string
 *           format: uuid
 *           description: Branch associated with the inventory
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Record creation timestamp
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Last update timestamp
 *       example:
 *         id: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         docNumber: "GC12345"
 *         status: "Pending"
 *         branchId: "b1c2d3e4-5678-1234-9876-abcdef123456"
 *         createdAt: "2025-10-31T12:34:56Z"
 *         updatedAt: "2025-10-31T12:34:56Z"
 */

/**
 * @swagger
 * tags:
 *   name: HubCNInv
 *   description: Hub CN Inventory management
 */

/**
 * @swagger
 * paths:
 *   /hubCNInv/search-HubCNInv:
 *     post:
 *       summary: Search or directly resolve Hub CN Inventory records
 *       tags: [HubCNInv]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       description: Supports normal paginated search and a direct lookup mode. When `searchValue` is provided, the endpoint attempts CN-number, FC-number, and package-number resolution for the current branch and client scope.
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     docNumber: "GC12345"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     status: "Pending"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     branch: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     docNumber: true
 *                 searchValue:
 *                   type: string
 *                   description: Optional direct lookup value. When present, the endpoint tries CN number, FC number, and package number matching before falling back to paginated search.
 *                   example: "GC12345"
 *                 branchId:
 *                   type: string
 *                   format: uuid
 *                   description: Optional explicit branch scope for direct lookup mode. Defaults to the authenticated user's branch.
 *       responses:
 *         200:
 *           description: Either paginated Hub CN Inventory results or direct lookup rows for the matched CN, FC, or package
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/HubCNInv'
 *
 *   /hubCNInv/details-HubCNInv/{id}:
 *     post:
 *       summary: Get a Hub CN Inventory record by ID
 *       tags: [HubCNInv]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Hub CN Inventory record
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Hub CN Inventory details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/HubCNInv'
 *
 *   /hubCNInv/scan:
 *     post:
 *       summary: Scan Hub CN record or package
 *       tags: [HubCNInv]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       description: Supports header-level and package-level scans. Each item can override the default scan purpose. The flow validates current hub inventory state and writes tracking and movement-side-effect records.
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 scanPurpose:
 *                   type: string
 *                   enum: [receipt, loading, consolidation, deconsolidation]
 *                   default: receipt
 *                   description: Optional default scan purpose applied to all items when item-level scanPurpose is omitted.
 *                 items:
 *                   type: array
 *                   items:
 *                     type: object
 *                     required:
 *                       - docNumber
 *                     properties:
 *                       docNumber:
 *                         type: string
 *                         example: "GC003"
 *                       packageNumber:
 *                         type: string
 *                         example: "1234"
 *                       scanPurpose:
 *                         type: string
 *                         enum: [receipt, loading, consolidation, deconsolidation]
 *                         default: receipt
 *       responses:
 *         200:
 *           description: Scan operation completed for one or more CN or package items
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   message:
 *                     type: string
 *                   data:
 *                     type: object
 *
 *   /hubCNInv/damage:
 *     post:
 *       summary: Mark Hub CN or package as damaged
 *       tags: [HubCNInv]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       description: Supports CN-level and package-level damage updates. When `damagePurpose` is omitted for a consolidated FC-linked record, the purpose is inferred automatically.
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 docNumber:
 *                   type: string
 *                   example: "GHU001"
 *                 cnNumber:
 *                   type: string
 *                   example: "CN1001"
 *                 gcNumber:
 *                   type: string
 *                   example: "CN1001"
 *                 packageNumber:
 *                   type: string
 *                   example: "CN1001-P1"
 *                 tripId:
 *                   type: string
 *                   example: "uuid-trip-id"
 *                 tripNumber:
 *                   type: string
 *                   example: "TRIP1001"
 *                 damagePurpose:
 *                   type: string
 *                   enum: [inventory, receipt, loading, consolidation, deconsolidation]
 *                   default: inventory
 *                   description: Optional damage purpose. If omitted for an FC-consolidated CN/package, deconsolidation is inferred automatically.
 *                 damageType:
 *                   type: string
 *                   enum: [Damage, Pilferage, prefilage]
 *                   example: "Damage"
 *                   description: DEPS case type (Damage or Pilferage/prefilage)
 *                 damageSeverity:
 *                   type: string
 *                   enum: [Minor, Moderate, Major, Critical]
 *                   example: "Major"
 *                   description: Damage severity level
 *                 damageRemark:
 *                   type: string
 *                   example: "Package torn during handling"
 *       responses:
 *         200:
 *           description: Damage marked successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   message:
 *                     type: string
 *                   data:
 *                     type: object
 *                     properties:
 *                       damagePurpose:
 *                         type: string
 *                       data:
 *                         type: object
 */

router.all('*', authService.validate);

async function attachWeightUomToHubCnInvResult(result) {
    const records = Array.isArray(result?.data?.data)
        ? result.data.data
        : (result?.data?.data && typeof result.data.data === 'object' ? [result.data.data] : []);

    if (records.length === 0) return result;

    const gcIds = [...new Set(records.map((r) => r?.gcId || r?.gc?.id).filter(Boolean))];
    if (gcIds.length === 0) return result;

    const gcs = await prisma.OM_CN_Header.findMany({
        where: { id: { in: gcIds } },
        select: {
            id: true,
            loadWeightUom: true,
            shipmentDetails: {
                select: {
                    id: true,
                    ghuSrNo: true,
                    ghuCode: true,
                    weightUom: true,
                    labelSerials: { select: { serialNo: true } },
                    serials: { select: { serialNo: true } },
                },
            },
        },
    });

    const gcUomMap = new Map();
    const pkgUomMap = new Map();
    for (const gc of gcs) {
        if (gc.loadWeightUom) gcUomMap.set(gc.id, gc.loadWeightUom);
        for (const sd of (gc.shipmentDetails || [])) {
            const uom = sd.weightUom || gc.loadWeightUom || null;
            if (!uom) continue;
            const keys = [
                sd.ghuSrNo,
                sd.ghuCode,
                sd.id,
                ...(sd.labelSerials || []).map((ls) => ls.serialNo),
                ...(sd.serials || []).map((sr) => sr.serialNo),
            ].filter(Boolean);
            for (const key of keys) {
                pkgUomMap.set(`${gc.id}::${String(key).trim()}`, uom);
            }
        }
    }

    for (const rec of records) {
        const recGcId = rec?.gcId || rec?.gc?.id;
        if (!rec || !recGcId) continue;
        const fallbackUom = gcUomMap.get(recGcId) || null;
        if (!rec.weightUom && fallbackUom) {
            rec.weightUom = fallbackUom;
        }
        if (Array.isArray(rec.transactions)) {
            rec.transactions = rec.transactions.map((t) => ({
                ...t,
                weightUom: t.weightUom || pkgUomMap.get(`${recGcId}::${String(t.packageNumber || '').trim()}`) || fallbackUom,
            }));
        }
    }

    return result;
}

function applyBayFilterToHubCnInvRequest(body) {
    if (!body || !body.filters || body.filters.bayId === undefined) {
        return;
    }

    const rawBayFilter = body.filters.bayId;
    delete body.filters.bayId;

    if (rawBayFilter === null || rawBayFilter === '') {
        return;
    }

    let bayCondition = null;
    if (typeof rawBayFilter === 'string') {
        bayCondition = rawBayFilter.trim();
    } else if (Array.isArray(rawBayFilter)) {
        const ids = rawBayFilter.map((v) => String(v || '').trim()).filter(Boolean);
        if (ids.length) bayCondition = { in: ids };
    } else if (typeof rawBayFilter === 'object') {
        if (rawBayFilter.equals !== undefined) {
            bayCondition = String(rawBayFilter.equals).trim();
        } else if (Array.isArray(rawBayFilter.in)) {
            bayCondition = { in: rawBayFilter.in.map((v) => String(v || '').trim()).filter(Boolean) };
        } else {
            bayCondition = rawBayFilter;
        }
    }

    if (!bayCondition || (typeof bayCondition === 'string' && !bayCondition)) {
        return;
    }

    const existingTransactionsFilter = body.filters.transactions;
    if (existingTransactionsFilter && typeof existingTransactionsFilter === 'object' && existingTransactionsFilter.some) {
        body.filters.transactions = {
            ...existingTransactionsFilter,
            some: {
                ...existingTransactionsFilter.some,
                bayNumberId: bayCondition,
            },
        };
    } else {
        body.filters.transactions = {
            some: {
                bayNumberId: bayCondition,
            },
        };
    }

    if (body.select?.transactions) {
        if (body.select.transactions === true) {
            body.select.transactions = { where: { bayNumberId: bayCondition } };
        } else if (typeof body.select.transactions === 'object') {
            body.select.transactions = {
                ...body.select.transactions,
                where: {
                    ...(body.select.transactions.where || {}),
                    bayNumberId: bayCondition,
                },
            };
        }
    }

    if (body.include?.transactions) {
        if (body.include.transactions === true) {
            body.include.transactions = { where: { bayNumberId: bayCondition } };
        } else if (typeof body.include.transactions === 'object') {
            body.include.transactions = {
                ...body.include.transactions,
                where: {
                    ...(body.include.transactions.where || {}),
                    bayNumberId: bayCondition,
                },
            };
        }
    }
}

router.post('/search-HubCNInv', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        if (!req.body.filters?.branchId && !req.body.filters?.bayId) {
            req.body.branchId = req.headers['branch'];
        }
        req.body.companyId = req.headers['company'];
    }
    applyBayFilterToHubCnInvRequest(req.body);
    const result = await fetchAllData(req);
    return attachWeightUomToHubCnInvResult(result);
}));

router.post('/details-HubCNInv/:id', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.branchId = req.headers['branch'];
        req.body.companyId = req.headers['company'];
    }
    const result = await fetchById(req, req.params.id);
    return attachWeightUomToHubCnInvResult(result);
}));

router.post('/scan', requestHandler(async (req) => {
    try {
        const { items, scanPurpose: defaultScanPurpose = 'receipt' } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
            throw AppError.badRequest('items (array of {docNumber, packageNumber}) is required.');
        }

        const allowedScanPurposes = ['receipt', 'loading', 'consolidation', 'deconsolidation'];
        const resolvedDefaultScanPurpose = String(defaultScanPurpose || 'receipt').toLowerCase();
        if (!allowedScanPurposes.includes(resolvedDefaultScanPurpose)) {
            throw AppError.badRequest(`scanPurpose must be one of: ${allowedScanPurposes.join(', ')}`);
        }

        const results = await prisma.$transaction(async (tx) => {
            const scanned = [];
            for (const item of items) {
                const { docNumber, packageNumber } = item;
                const scanPurpose = String(item?.scanPurpose || resolvedDefaultScanPurpose || 'receipt').toLowerCase();
                if (!docNumber) {
                    scanned.push({ error: 'docNumber is required in each item.' });
                    continue;
                }
                if (!allowedScanPurposes.includes(scanPurpose)) {
                    scanned.push({ docNumber, packageNumber, error: `scanPurpose must be one of: ${allowedScanPurposes.join(', ')}` });
                    continue;
                }

                const purposeLabel = `${scanPurpose.charAt(0).toUpperCase()}${scanPurpose.slice(1)}`;
                const packageScanStatus = `Scanned for ${purposeLabel}`;
                const packageScanRemarks = `Package ${packageNumber} scanned for ${purposeLabel}`;
                const headerScanRemarks = `Scanned for ${purposeLabel}`;
                const effectiveBranchId = req.body?.branchId || req.headers?.branch || req.headers?.['branch'] || req.user?.branchId || req.user?.defaultBranchId;
                const allowedStatuses = ['received', 'consolidated'];
                let cnInv = await tx.HUB_INV_CN_Header.findFirst({
                    where: {
                        docNumber,
                        clientId: req.user.clientId,
                        ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
                        status: { in: allowedStatuses },
                    },
                    orderBy: {
                        createdAt: 'desc',
                    },
                    include: {
                        transactions: true,
                        gc: {
                            select: {
                                id: true,
                                bookingId: true,
                                clientId: true,
                                companyId: true,
                            }
                        }
                    }
                });

                if (!cnInv) {
                    cnInv = await tx.HUB_INV_CN_Header.findFirst({
                        where: {
                            docNumber,
                            clientId: req.user.clientId,
                            ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
                        },
                        orderBy: {
                            createdAt: 'desc',
                        },
                        include: {
                            transactions: true,
                            gc: {
                                select: {
                                    id: true,
                                    bookingId: true,
                                    clientId: true,
                                    companyId: true,
                                }
                            }
                        }
                    });
                }

                if (!cnInv) {
                    cnInv = await tx.HUB_INV_CN_Header.findFirst({
                        where: {
                            docNumber,
                            clientId: req.user.clientId,
                        },
                        orderBy: {
                            createdAt: 'desc',
                        },
                        include: {
                            transactions: true,
                            gc: {
                                select: {
                                    id: true,
                                    bookingId: true,
                                    clientId: true,
                                    companyId: true,
                                }
                            }
                        }
                    });
                }

                if (!cnInv) {
                    scanned.push({ docNumber, error: 'CN Document not found.' });
                    continue;
                }
                try {
                    assertHubInventoryState(cnInv, {
                        branchId: effectiveBranchId,
                        allowedStatuses: ['received', 'consolidated'],
                    });
                } catch (error) {
                    scanned.push({ docNumber, packageNumber, error: error.message });
                    continue;
                }

                let resolvedFcId = null;
                if (cnInv.receiveByDocType === 'FC' && cnInv.receiveByDocNumber) {
                    const fcHeaderRow = await tx.HUB_INV_CN_FC_Header.findFirst({
                        where: {
                            fcNumber: cnInv.receiveByDocNumber,
                            clientId: req.user.clientId,
                        },
                        select: { id: true },
                    });
                    resolvedFcId = fcHeaderRow?.id || null;
                }

                if (packageNumber) {
                    let detail = await tx.HUB_INV_CN_Detail.findFirst({
                        where: { hubCNInvId: cnInv.id, packageNumber },
                    });

                    if (!detail) {
                        const matchedLabelSerial = await tx.OM_CN_Goods_Label_Serial.findFirst({
                            where: {
                                serialNo: packageNumber,
                                shipmentDetail: {
                                    OR: [
                                        { gcId: cnInv.gcId },
                                        ...(cnInv.gc?.bookingId ? [{ bookingRequestId: cnInv.gc.bookingId }] : [])
                                    ]
                                }
                            },
                            include: {
                                shipmentDetail: true,
                            }
                        });

                        if (matchedLabelSerial?.shipmentDetail) {
                            const sd = matchedLabelSerial.shipmentDetail;
                            const candidateKeys = [sd.ghuSrNo, sd.ghuCode, sd.id].filter(Boolean);
                            detail = await tx.HUB_INV_CN_Detail.findFirst({
                                where: {
                                    hubCNInvId: cnInv.id,
                                    packageNumber: { in: candidateKeys }
                                }
                            });
                        }
                    }

                    if (!detail) {
                        scanned.push({ docNumber, packageNumber, error: 'Package not found in this CN.' });
                        continue;
                    }
                    const updatedDetail = await tx.HUB_INV_CN_Detail.update({
                        where: { id: detail.id },
                        data: { scan: true },
                    });

                    await commonUtility.packageTracking({
                        packageNumber,
                        status: packageScanStatus,
                        fromBranchId: cnInv.branchId,
                        toBranchId: cnInv.branchId,
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                        bookingId: cnInv.gc?.bookingId,
                        gcId: cnInv.gcId,
                        clientId: cnInv.gc?.clientId,
                        companyId: cnInv.gc?.companyId,
                        tx
                    });
                    await recordHubInventoryMovement(tx, {
                        cnInv: {
                            ...cnInv,
                            transactions: [
                                {
                                    ...updatedDetail,
                                    packageNumber,
                                }
                            ],
                        },
                        movementType: scanPurpose,
                        action: `scan-package-${scanPurpose}`,
                        scanType: 'package',
                        sourceLocationId: cnInv.branchId,
                        targetLocationId: cnInv.branchId,
                        statusBefore: cnInv.status,
                        statusAfter: cnInv.status,
                        hubCNInvDetailId: updatedDetail.id,
                        fcId: resolvedFcId,
                        includeItemDamageInPackageRows: false,
                        remarks: packageScanRemarks,
                        eventDate: new Date(),
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                    });

                    const remainingUnscanned = await tx.HUB_INV_CN_Detail.count({
                        where: { hubCNInvId: cnInv.id, scan: false },
                    });
                    if (remainingUnscanned === 0) {
                        await tx.HUB_INV_CN_Header.update({
                            where: { id: cnInv.id },
                            data: { scan: true },
                        });
                    }

                    scanned.push({ docNumber, packageNumber, scanPurpose, data: updatedDetail });
                    continue;
                }

                // Otherwise, scan the header
                const updatedHeader = await tx.HUB_INV_CN_Header.update({
                    where: { id: cnInv.id },
                    data: { scan: true }
                });

                await tx.HUB_INV_CN_Detail.updateMany({
                    where: { hubCNInvId: cnInv.id },
                    data: { scan: true }
                });

                const gcStatus = await tx.MST_GBL_GeneralCode.findFirst({
                    where: { codeType: 'BookingStatus', codeValue: 'Scanned' }
                });

                if (gcStatus?.id) {
                    await tx.OM_CN_Header.update({
                        where: { id: cnInv.gcId },
                        data: { gcStatusId: gcStatus.id }
                    });
                }

                await commonUtility.CNTracking({
                    cnNumber: docNumber,
                    status: headerScanRemarks,
                    fromBranchId: cnInv.branchId,
                    toBranchId: cnInv.branchId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    gcId: cnInv.gcId,
                    bookingId: cnInv.gc?.bookingId,
                    clientId: cnInv.gc?.clientId,
                    companyId: cnInv.gc?.companyId,
                    tx
                });

                await recordHubInventoryMovement(tx, {
                    cnInv,
                    movementType: scanPurpose,
                    action: `scan-cn-${scanPurpose}`,
                    scanType: cnInv.docType,
                    sourceLocationId: cnInv.branchId,
                    targetLocationId: cnInv.branchId,
                    statusBefore: cnInv.status,
                    statusAfter: cnInv.status,
                    fcId: resolvedFcId,
                    remarks: headerScanRemarks,
                    eventDate: new Date(),
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                });

                scanned.push({ docNumber, scanPurpose, data: updatedHeader });
            }
            return scanned;
        });

        return {
            status: 'success',
            message: 'Scan completed.',
            data: results
        };
    } catch (error) {
        throw commonErrorHandler(error , 'HubCNInv', 'scan', 'Scan operation failed. Please try again.');
    }
}));

function extractPayloadBody(req) {
    let body = req.body || {};

    if (typeof body === 'string') {
        try { return JSON.parse(body); } catch (e) {}
    }

    const keys = Object.keys(body);
    if (keys.length > 0) {
        const firstKey = keys[0].trim();
        if (firstKey.startsWith('{') && firstKey.endsWith('}')) {
            try { return JSON.parse(firstKey); } catch (e) {}
        }
    }

    if (body.data) {
        if (typeof body.data === 'string') {
            try { return JSON.parse(body.data); } catch (e) {}
        } else if (typeof body.data === 'object') {
            return body.data;
        }
    }

    if (body.payload) {
        if (typeof body.payload === 'string') {
            try { return JSON.parse(body.payload); } catch (e) {}
        } else if (typeof body.payload === 'object') {
            return body.payload;
        }
    }

    return body;
}

const handleDamageRequest = async (req) => {
    try {
        let uploadedFileUrls = [];
        if (req.files && Array.isArray(req.files) && req.files.length > 0) {
            const uploadResults = await GCSUploader.uploadMultipleToGCS(
                req.files.map(f => f.path),
                `${req.user?.clientId || 'General'}/DEPS/Damage`
            );
            uploadedFileUrls = uploadResults.map(r => r.gcsPath);
        }

        const body = extractPayloadBody(req);

        const {
            docNumber,
            cnNumber,
            gcNumber,
            docNo,
            cnNo,
            cnId,
            gcId,
            id,
            packageNumber,
            tripId,
            tripNumber,
            damageRemark,
            damageType,
            damageSeverity,
            depsType,
            damagePurpose = null,
            incidentDateTime = null,
        } = body;

        const targetDocNumber = (docNumber || cnNumber || gcNumber || docNo || cnNo)
            ? String(docNumber || cnNumber || gcNumber || docNo || cnNo).trim()
            : null;

        const targetCnId = (cnId || gcId || id)
            ? String(cnId || gcId || id).trim()
            : null;

        if (!targetDocNumber && !targetCnId) {
            throw AppError.badRequest('docNumber, cnNumber, or cnId is required.');
        }

        const allowedDamagePurposes = ['inventory', 'receipt', 'loading', 'consolidation', 'deconsolidation'];
        const updated = await prisma.$transaction(async (tx) => {
            let resolvedTrip = null;
            if (tripId || tripNumber) {
                resolvedTrip = await tx.OPS_PE_TRIP_HEADER.findFirst({
                    where: {
                        ...(tripId ? { id: tripId } : { tripNumber: String(tripNumber).trim() }),
                        clientId: req.user.clientId,
                    },
                    select: { id: true, tripNumber: true }
                });
            }
            const resolvedTripId = resolvedTrip?.id || (tripId || null);

            // 1. Search in OM_CN_Header (by docNumber or ID)
            const cn = await tx.OM_CN_Header.findFirst({
                where: {
                    ...(req.user?.clientId ? { clientId: Number(req.user.clientId) } : {}),
                    OR: [
                        ...(targetDocNumber ? [
                            { gcNumber: targetDocNumber },
                            { gcNumber: { equals: targetDocNumber, mode: 'insensitive' } }
                        ] : []),
                        ...(targetCnId ? [{ id: targetCnId }] : []),
                    ]
                },
                select: {
                    id: true,
                    gcNumber: true,
                    bookingId: true,
                    bookingBranchId: true,
                    clientId: true,
                    companyId: true,
                }
            });

            const docLabel = targetDocNumber || targetCnId || 'specified';
            if (!cn) {
                throw AppError.notFound(`CN Document ${docLabel} not found.`);
            }

            // 2. Search in HUB_INV_CN_Header (optional)
            const cnInv = await tx.HUB_INV_CN_Header.findFirst({
                where: {
                    clientId: req.user.clientId,
                    gcId: cn.id,
                }
            });

            const branchId = cnInv?.branchId || cn.bookingBranchId || req.user.branchId;

            const inferredDamagePurpose = damagePurpose
                ? String(damagePurpose).toLowerCase()
                : (cnInv?.receiveByDocType === 'FC' && cnInv?.status === 'consolidated' ? 'deconsolidation' : 'inventory');

            if (!allowedDamagePurposes.includes(inferredDamagePurpose)) {
                throw AppError.badRequest(`damagePurpose must be one of: ${allowedDamagePurposes.join(', ')}`);
            }

            const inputDepsType = String(depsType || 'Damage').trim();
            const resolvedDepsType = ['prefilage', 'pilferage'].includes(inputDepsType.toLowerCase())
                ? 'Pilferage'
                : 'Damage';

            const descParts = [];
            if (packageNumber) descParts.push(`Package: ${packageNumber}`);
            if (damageType) descParts.push(`Type: ${damageType}`);
            if (damageSeverity) descParts.push(`Severity: ${damageSeverity}`);
            if (damageRemark) descParts.push(`Remark: ${damageRemark}`);

            const resolvedDescription = descParts.length > 0 ? descParts.join(' | ') : 'Damage reported';

            // 3. Create or append to DEPS Case & Incident
            const depsCaseResult = await depsService.createOrAddDepsIncident(tx, {
                cnId: cn.id,
                gcId: cn.id,
                bookingRequestId: cn.bookingId,
                incidentLocation: 'Hub',
                incidentEvent: inferredDamagePurpose === 'receipt' ? 'Unloading' : (inferredDamagePurpose === 'loading' ? 'Loading' : 'Hub Inventory'),
                tripId: resolvedTripId,
                incidentDateTime: incidentDateTime ? new Date(incidentDateTime) : new Date(),
                incidentDescription: resolvedDescription,
                damageType: damageType || null,
                damageSeverity: damageSeverity || null,
                damageRemark: damageRemark || null,
                incidentReportedBy: 'Internal',
                depsType: resolvedDepsType,
                incidentPkgQty: 1,
                packageNumbers: packageNumber ? [packageNumber] : null,
                photosVideos: uploadedFileUrls.length > 0 ? uploadedFileUrls : null,
                branchId,
            }, req.user);

            let updatedDetail = null;
            if (packageNumber && cnInv) {
                const targetPkgNo = String(packageNumber).trim();
                const detail = await tx.HUB_INV_CN_Detail.findFirst({
                    where: {
                        hubCNInvId: cnInv.id,
                        packageNumber: targetPkgNo,
                    },
                });

                if (detail) {
                    updatedDetail = await tx.HUB_INV_CN_Detail.update({
                        where: { id: detail.id },
                        data: {
                            damage: true,
                            damageRemarks: damageRemark
                        },
                    });

                    await recordHubInventoryMovement(tx, {
                        cnInv: {
                            ...cnInv,
                            transactions: [updatedDetail],
                        },
                        movementType: inferredDamagePurpose,
                        action: `damage-package-${inferredDamagePurpose}`,
                        scanType: 'package',
                        sourceLocationId: branchId,
                        targetLocationId: branchId,
                        statusBefore: cnInv.status,
                        statusAfter: cnInv.status,
                        hubCNInvDetailId: updatedDetail.id,
                        tripId: resolvedTripId,
                        damaged: true,
                        remarks: damageRemark || 'Damage reported',
                        eventDate: new Date(),
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                    });
                }
            }

            if (packageNumber) {
                await commonUtility.packageTracking({
                    packageNumber,
                    status: "Damage Reported",
                    fromBranchId: branchId,
                    toBranchId: branchId,
                    createdBy: req.user.name,
                    createdById: req.user.id,
                    createdByRole: req.user.role,
                    remarks: damageRemark,
                    bookingId: cn.bookingId,
                    gcId: cn.id,
                    tripId: resolvedTripId,
                    clientId: cn.clientId,
                    companyId: cn.companyId,
                    tx
                });
            }

            if (cnInv) {
                await tx.HUB_INV_CN_Header.update({
                    where: { id: cnInv.id },
                    data: {
                        damage: true,
                        damageRemarks: damageRemark
                    }
                });

                if (!packageNumber) {
                    await recordHubInventoryMovement(tx, {
                        cnInv,
                        movementType: inferredDamagePurpose,
                        action: `damage-cn-${inferredDamagePurpose}`,
                        scanType: cnInv.docType,
                        sourceLocationId: branchId,
                        targetLocationId: branchId,
                        statusBefore: cnInv.status,
                        statusAfter: cnInv.status,
                        tripId: resolvedTripId,
                        damaged: true,
                        remarks: damageRemark || 'Damage reported',
                        eventDate: new Date(),
                        createdBy: req.user.name,
                        createdById: req.user.id,
                        createdByRole: req.user.role,
                    });
                }
            }

            await tx.OM_CN_Damage.create({
                data: {
                    docType: cnInv?.docType || 'GC',
                    docNumber: cn.gcNumber,
                    branchId,
                    damageType: damageType || (packageNumber ? 'Package' : 'CN'),
                    damageSeverity: damageSeverity || 'Moderate',
                    description: resolvedDescription,
                    reportedBy: req.user.name,
                }
            });

            await commonUtility.CNTracking({
                cnNumber: cn.gcNumber,
                status: "Damage Reported",
                fromBranchId: branchId,
                toBranchId: branchId,
                createdBy: req.user.name,
                createdById: req.user.id,
                createdByRole: req.user.role,
                remarks: damageRemark,
                gcId: cn.id,
                bookingId: cn.bookingId,
                tripId: resolvedTripId,
                clientId: cn.clientId,
                companyId: cn.companyId,
                tx
            });

            const labelSerial = packageNumber ? await tx.OM_CN_Goods_Label_Serial.findFirst({
                where: {
                    shipmentDetail: { gcId: cn.id },
                    serialNo: String(packageNumber).trim()
                },
                select: { id: true, serialNo: true, depsCount: true }
            }) : null;

            const updatedCn = await tx.OM_CN_Header.findUnique({
                where: { id: cn.id },
                select: { id: true, gcNumber: true, depsCount: true }
            });

            return {
                id: cn.id,
                docNumber: cn.gcNumber,
                tripId: resolvedTripId,
                tripNumber: resolvedTrip?.tripNumber || null,
                damagePurpose: inferredDamagePurpose,
                packageNumber: packageNumber || null,
                packageDepsCount: labelSerial?.depsCount || 0,
                depsCount: updatedCn?.depsCount || 0,
                labelSerial: labelSerial ? { ...labelSerial, packageNumber: labelSerial.serialNo } : null,
                depsCase: depsCaseResult?.depsHeader || null,
                depsIncident: depsCaseResult?.incident || null,
            };
        });

        return {
            status: 'success',
            message: 'Document Damage Mark successfully.',
            data: updated
        };

    } catch (error) {
        throw commonErrorHandler(error , 'HubCNInv', 'Damage', 'Damage operation failed. Please try again.');
    }
};

router.put('/damage', uploadImage.any(), requestHandler(handleDamageRequest));

module.exports = router;



