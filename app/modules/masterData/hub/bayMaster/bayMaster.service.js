const bayMasterService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const CommonUtility = require('../../../../shared/helpers/commonUtility');
const approvalFlowService = require('../../../../shared/helpers/approvalFlowService');

const TABLE_HEADER = "MST_HUB_BayMaster_Header";

const SINGLETON_BAY_TYPE_GROUPS = [
    {
        label: 'Shortage',
        codeValues: ['Shortage', 'Short'],
    },
    {
        label: 'Excess',
        codeValues: ['Excess'],
    },
];

function getSingletonBayTypeGroup(codeValue) {
    const normalized = String(codeValue || '').trim().toLowerCase();
    if (!normalized) return null;
    return SINGLETON_BAY_TYPE_GROUPS.find((group) =>
        group.codeValues.some((val) => val.toLowerCase() === normalized)
    ) || null;
}

/**
 * Ensures a branch can have at most one active/pending bay for each singleton bay type (Shortage, Excess).
 * Returns the matched singleton group (or null for normal bay types).
 */
async function ensureUniqueSingletonBayPerBranch(tx, { branchId, typeId, clientId, excludeBayId = null }) {
    const typeRecord = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            id: typeId,
            deleted: false,
        },
        select: {
            id: true,
            codeValue: true,
        },
    });

    if (!typeRecord) {
        throw AppError.badRequest(`Invalid bay typeId: ${typeId}`);
    }

    const singletonGroup = getSingletonBayTypeGroup(typeRecord.codeValue);
    if (!singletonGroup) {
        return null;
    }

    const existingBay = await tx[TABLE_HEADER].findFirst({
        where: {
            branchId,
            deleted: false,
            status: { not: 'Rejected' },
            ...(clientId ? { clientId } : {}),
            ...(excludeBayId ? { id: { not: excludeBayId } } : {}),
            type: {
                OR: singletonGroup.codeValues.map((val) => ({
                    codeValue: { equals: val, mode: 'insensitive' },
                })),
            },
        },
        select: {
            id: true,
            bayNumber: true,
            branch: { select: { branchName: true } },
        },
    });

    if (existingBay) {
        const branchLabel = existingBay.branch?.branchName || branchId;
        throw AppError.badRequest(
            `Only one ${singletonGroup.label} bay is allowed per branch. Branch '${branchLabel}' already has ${singletonGroup.label} bay (${existingBay.bayNumber || existingBay.id}).`
        );
    }

    return singletonGroup;
}

function calculateTotalSlots(detail) {
    if (detail.totalSlots !== undefined && detail.totalSlots !== null && String(detail.totalSlots).trim() !== '') {
        return String(detail.totalSlots).trim();
    }
    try {
        const rowFrom = String(detail.rowFrom || detail.rawFrom || '').trim().toUpperCase();
        const rowTo = String(detail.rowTo || detail.rawTo || '').trim().toUpperCase();
        const colFrom = parseInt(detail.columnFrom ?? detail.colFrom, 10);
        const colTo = parseInt(detail.columnTo ?? detail.colTo, 10);
        const htFrom = parseInt(detail.heightFrom ?? detail.htFrom, 10);
        const htTo = parseInt(detail.heightTo ?? detail.htTo, 10);

        let rowCount = 1;
        if (rowFrom && rowTo) {
            if (/^[A-Z]$/.test(rowFrom) && /^[A-Z]$/.test(rowTo)) {
                rowCount = Math.abs(rowTo.charCodeAt(0) - rowFrom.charCodeAt(0)) + 1;
            } else if (!isNaN(Number(rowFrom)) && !isNaN(Number(rowTo))) {
                rowCount = Math.abs(Number(rowTo) - Number(rowFrom)) + 1;
            }
        }

        const colCount = (!isNaN(colFrom) && !isNaN(colTo)) ? Math.abs(colTo - colFrom) + 1 : 1;
        const htCount = (!isNaN(htFrom) && !isNaN(htTo)) ? Math.abs(htTo - htFrom) + 1 : 1;

        const total = rowCount * colCount * htCount;
        return isNaN(total) ? "0" : String(total);
    } catch {
        return "0";
    }
}

function mapDetailItem(bayDetail, index) {
    if (!bayDetail || typeof bayDetail !== 'object') {
        throw AppError.badRequest(`BayMasterDetail row ${index + 1} must be an object`);
    }

    const bayCode = String(bayDetail.bayCode || '').trim();
    if (!bayCode) {
        throw AppError.badRequest(`BayMasterDetail row ${index + 1}: bayCode is required`);
    }

    const rowFrom = String(bayDetail.rowFrom ?? bayDetail.rawFrom ?? '').trim();
    const rowTo = String(bayDetail.rowTo ?? bayDetail.rawTo ?? '').trim();
    const columnFrom = String(bayDetail.columnFrom ?? bayDetail.colFrom ?? '').trim();
    const columnTo = String(bayDetail.columnTo ?? bayDetail.colTo ?? '').trim();
    const heightFrom = String(bayDetail.heightFrom ?? bayDetail.htFrom ?? '').trim();
    const heightTo = String(bayDetail.heightTo ?? bayDetail.htTo ?? '').trim();
    const totalSlots = calculateTotalSlots({
        ...bayDetail,
        rowFrom,
        rowTo,
        columnFrom,
        columnTo,
        heightFrom,
        heightTo
    });

    return {
        bayCode,
        rowFrom,
        rowTo,
        columnFrom,
        columnTo,
        heightFrom,
        heightTo,
        totalSlots,
    };
}

// Add BayMaster
bayMasterService.addBayMaster = async (body) => {
    try {
        if (!body.branchId) {
            throw AppError.badRequest('branchId is required');
        }
        if (!body.typeId) {
            throw AppError.badRequest('typeId is required');
        }

        return await prisma.$transaction(async (tx) => {
            await ensureUniqueSingletonBayPerBranch(tx, {
                branchId: body.branchId,
                typeId: body.typeId,
                clientId: body.clientId,
            });

            const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
                where: { codeType: 'DocumentType', codeValue: 'BAY' },
            });
            if (!prefixType) {
                throw AppError.notFound('Prefix type for BAY not found');
            }

            body.bayNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            const rawDetails = body.BayMasterDetail || body.bayMasterDetail || body.details;
            const createPayload = {
                bayNumber: body.bayNumber,
                branchId: body.branchId,
                typeId: body.typeId,
                restrictionId: body.restrictionId,
                tempRangeId: body.tempRangeId,
                status: body.status || 'Active',
                clientId: body.clientId,
                createdById: body.createdById,
                createdByRole: body.createdByRole,
                createdBy: body.createdBy,
            };

            if (Array.isArray(rawDetails) && rawDetails.length > 0) {
                createPayload.BayMasterDetail = {
                    create: rawDetails.map(mapDetailItem),
                };
            }

            const result = await tx[TABLE_HEADER].create({
                data: createPayload,
            });

            return {
                message: 'BayMaster added successfully',
                data: result,
            };
        });

    } catch (err) {
        throw commonErrorHandler(err, TABLE_HEADER, 'addBayMaster');
    }
};

// Update BayMaster
bayMasterService.updateBayMaster = async (body, id) => {
    try {
        const masterId = id || body.id;
        if (!masterId) {
            throw AppError.badRequest('BayMaster ID is required for update');
        }
        if (body.branchId !== undefined && !body.branchId) {
            throw AppError.badRequest('branchId is required');
        }
        if (body.typeId !== undefined && !body.typeId) {
            throw AppError.badRequest('typeId is required');
        }

        return await prisma.$transaction(async (tx) => {
            const existing = await tx[TABLE_HEADER].findFirst({
                where: {
                    id: masterId,
                    deleted: false,
                    ...(body.role !== 'Super Admin' && body.clientId ? { clientId: body.clientId } : {}),
                },
            });

            if (!existing) {
                throw AppError.notFound(`BayMaster not found with id ${masterId}`);
            }

            const targetBranchId = body.branchId !== undefined ? body.branchId : existing.branchId;
            const targetTypeId = body.typeId !== undefined ? body.typeId : existing.typeId;

            await ensureUniqueSingletonBayPerBranch(tx, {
                branchId: targetBranchId,
                typeId: targetTypeId,
                clientId: existing.clientId || body.clientId,
                excludeBayId: existing.id,
            });

            const updateData = {
                updateAt: body.updateAt || new Date(),
                updateBy: body.updateBy,
            };

            if (body.bayNumber !== undefined) updateData.bayNumber = body.bayNumber ? String(body.bayNumber).trim() : null;
            if (body.branchId !== undefined) updateData.branchId = body.branchId;
            if (body.typeId !== undefined) updateData.typeId = body.typeId;
            if (body.restrictionId !== undefined) updateData.restrictionId = body.restrictionId;
            if (body.tempRangeId !== undefined) updateData.tempRangeId = body.tempRangeId;
            if (body.status !== undefined) updateData.status = body.status;

            const rawDetails = body.BayMasterDetail || body.bayMasterDetail || body.details;
            if (Array.isArray(rawDetails)) {
                updateData.BayMasterDetail = {
                    deleteMany: {},
                    create: rawDetails.map(mapDetailItem),
                };
            }

            const result = await tx[TABLE_HEADER].update({
                where: { id: existing.id },
                data: updateData,
            });

            return {
                message: 'BayMaster updated successfully',
                data: result,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, TABLE_HEADER, 'updateBayMaster');
    }
};

// Bay to Bay Transfer of GHU(s)
bayMasterService.transferBayInventory = async (body, user = {}) => {
    try {
        const { toBayId, ghuLabelSerial, cnNumber, remarks } = body;

        if (!toBayId) {
            throw AppError.badRequest('Destination Bay (toBayId) is required');
        }

        if (!Array.isArray(ghuLabelSerial) || ghuLabelSerial.length === 0) {
            throw AppError.badRequest('ghuLabelSerial (array of GHU label serials) is required and cannot be empty');
        }

        const normalizedGhuList = ghuLabelSerial
            .map((item) => String(item || '').trim())
            .filter(Boolean);

        if (normalizedGhuList.length === 0) {
            throw AppError.badRequest('ghuLabelSerial must contain at least one valid GHU label serial');
        }

        const clientId = user.role !== 'Super Admin' ? user.clientId : body.clientId || user.clientId;
        const companyId = user.companyId || body.companyId || null;

        return await prisma.$transaction(async (tx) => {
            // 1. Fetch Destination Bay
            const toBay = await tx.MST_HUB_BayMaster_Header.findFirst({
                where: {
                    id: toBayId,
                    deleted: false,
                    ...(user.role !== 'Super Admin' && clientId ? { clientId } : {})
                },
                include: {
                    BayMasterDetail: true,
                    type: {
                        select: {
                            codeValue: true,
                        },
                    },
                    branch: {
                        select: {
                            id: true,
                            branchName: true,
                            branchCode: true
                        }
                    }
                }
            });

            if (!toBay) {
                throw AppError.notFound(`Destination Bay not found with ID ${toBayId}`);
            }

            if (['Pending', 'Partially Approved', 'Rejected', 'Inactive'].includes(toBay.status)) {
                throw AppError.badRequest(`Destination Bay (${toBay.bayNumber || toBay.id}) is '${toBay.status}' and cannot be used.`);
            }

            const toBayCode = toBay.bayNumber || toBay.BayMasterDetail?.[0]?.bayCode || toBay.id;

            // 2. Fetch Packages / GHUs
            const packages = await tx.HUB_INV_CN_Detail.findMany({
                where: {
                    packageNumber: { in: normalizedGhuList },
                    ...(cnNumber ? { hub_CNInv: { docNumber: String(cnNumber).trim() } } : {}),
                    ...(user.role !== 'Super Admin' && clientId ? { hub_CNInv: { clientId } } : {})
                },
                include: {
                    hub_CNInv: true,
                    bayNumber: {
                        include: {
                            BayMasterDetail: true,
                            type: {
                                select: {
                                    codeValue: true,
                                },
                            },
                        }
                    }
                }
            });

            if (!packages.length) {
                throw AppError.notFound('No matching GHU records found for the given ghuLabelSerial');
            }

            const foundGhuNumbers = new Set(packages.map((p) => String(p.packageNumber).trim()));
            const missingGhus = normalizedGhuList.filter((ghu) => !foundGhuNumbers.has(ghu));

            // 3. Validate and filter eligible packages
            const eligiblePackages = [];
            const alreadyInTargetGhus = [];
            const branchMismatchGhus = [];

            for (const pkg of packages) {
                const ghuNo = String(pkg.packageNumber).trim();
                const fromBayId = pkg.bayNumberId;

                if (fromBayId === toBayId) {
                    alreadyInTargetGhus.push(ghuNo);
                    continue;
                }

                if (pkg.bayNumber && pkg.bayNumber.branchId !== toBay.branchId) {
                    branchMismatchGhus.push({
                        ghuNumber: ghuNo,
                        sourceBranchId: pkg.bayNumber.branchId,
                        destinationBranchId: toBay.branchId
                    });
                    continue;
                }

                eligiblePackages.push(pkg);
            }

            if (branchMismatchGhus.length > 0) {
                throw AppError.badRequest(
                    'Cannot transfer GHUs across different branches. Source bay and destination bay must belong to the same Hub/Branch.'
                );
            }

            if (eligiblePackages.length === 0) {
                if (alreadyInTargetGhus.length > 0) {
                    throw AppError.badRequest(`Selected GHU(s) [${alreadyInTargetGhus.join(', ')}] are already in target bay`);
                }
                throw AppError.badRequest('No eligible GHUs found to transfer');
            }

            await approvalFlowService.assertBayExceptionPackagesApprovedForMovement(tx, eligiblePackages);

            const eligibleIds = eligiblePackages.map((p) => p.id);
            const isMovingToExceptionBay = approvalFlowService.isExceptionBayType(toBay.type?.codeValue);
            const exceptionPackageIds = isMovingToExceptionBay
                ? []
                : eligiblePackages
                    .filter((p) => ['shortage', 'excess'].includes(String(p.activityType || '').trim().toLowerCase())
                        || approvalFlowService.isExceptionBayType(p.bayNumber?.type?.codeValue))
                    .map((p) => p.id);
            const exceptionPackageIdSet = new Set(exceptionPackageIds);
            const regularPackageIds = eligibleIds.filter((id) => !exceptionPackageIdSet.has(id));

            // 4. Update bayNumberId on eligible packages (approved Shortage/Excess moving to a normal bay become normal receipt stock)
            if (regularPackageIds.length > 0) {
                await tx.HUB_INV_CN_Detail.updateMany({
                    where: { id: { in: regularPackageIds } },
                    data: {
                        bayNumberId: toBayId,
                    },
                });
            }
            if (exceptionPackageIds.length > 0) {
                await tx.HUB_INV_CN_Detail.updateMany({
                    where: { id: { in: exceptionPackageIds } },
                    data: {
                        bayNumberId: toBayId,
                        activityType: 'receipt',
                        scan: true,
                    },
                });
            }

            // 5. Create audit logs in HUB_INV_CN_Transaction (Option A ledger)
            const now = new Date();
            const auditRecords = eligiblePackages.map((pkg) => {
                const fromBayCode = pkg.bayNumber?.bayNumber || pkg.bayNumber?.BayMasterDetail?.[0]?.bayCode || pkg.bayNumberId || 'Unassigned';
                return {
                    hubCNInvId: pkg.hubCNInvId,
                    hubCNInvDetailId: pkg.id,
                    movementType: 'BAY_TRANSFER',
                    action: 'TRANSFER',
                    docType: pkg.hub_CNInv?.docType || 'CN',
                    docNumber: pkg.hub_CNInv?.docNumber || cnNumber || '',
                    packageNumber: pkg.packageNumber,
                    statusBefore: fromBayCode,
                    statusAfter: toBayCode,
                    sourceLocationId: pkg.bayNumber?.branchId || toBay.branchId,
                    targetLocationId: toBay.branchId,
                    remarks: remarks || `Transferred from Bay ${fromBayCode} to Bay ${toBayCode}`,
                    eventDate: now,
                    clientId: clientId || pkg.hub_CNInv?.clientId,
                    companyId: companyId || pkg.hub_CNInv?.companyId,
                    createdBy: user.name || user.id || 'System',
                    createdById: user.id || 'System',
                    createdByRole: user.role || 'User',
                    createdAt: now
                };
            });

            await tx.HUB_INV_CN_Transaction.createMany({
                data: auditRecords
            });

            return {
                message: `${eligibleIds.length} GHU(s) successfully transferred to target bay`,
                data: {
                    transferredCount: eligibleIds.length,
                    toBayId,
                    toBayCode,
                    branchId: toBay.branchId,
                    branchName: toBay.branch?.branchName,
                    transferredGhuList: eligiblePackages.map((p) => ({
                        id: p.id,
                        ghuNumber: p.packageNumber,
                        cnNumber: p.hub_CNInv?.docNumber,
                        previousBayId: p.bayNumberId,
                        previousBayCode: pkgBayCode(p)
                    })),
                    ...(missingGhus.length > 0 ? { notFoundGhus: missingGhus } : {}),
                    ...(alreadyInTargetGhus.length > 0 ? { alreadyInTargetGhus } : {})
                }
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, TABLE_HEADER, 'transferBayInventory');
    }
};

function pkgBayCode(pkg) {
    return pkg.bayNumber?.BayMasterDetail?.[0]?.bayCode || pkg.bayNumberId || 'Unassigned';
}

module.exports = bayMasterService;
