const bayMasterService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const CommonUtility = require('../../../../shared/helpers/commonUtility');

const TABLE_HEADER = "MST_HUB_BayMaster_Header";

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

        const existing = await prisma[TABLE_HEADER].findFirst({
            where: {
                id: masterId,
                deleted: false,
                ...(body.role !== 'Super Admin' && body.clientId ? { clientId: body.clientId } : {}),
            },
        });

        if (!existing) {
            throw AppError.notFound(`BayMaster not found with id ${masterId}`);
        }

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

        const result = await prisma[TABLE_HEADER].update({
            where: { id: existing.id },
            data: updateData,
        });

        return {
            message: 'BayMaster updated successfully',
            data: result,
        };
    } catch (err) {
        throw commonErrorHandler(err, TABLE_HEADER, 'updateBayMaster');
    }
};

// Bay to Bay Transfer of GHU(s)
bayMasterService.transferBayInventory = async (body, user = {}) => {
    try {
        const { toBayId, ghuList, cnNumber, remarks } = body;

        if (!toBayId) {
            throw AppError.badRequest('Destination Bay (toBayId) is required');
        }

        if (!Array.isArray(ghuList) || ghuList.length === 0) {
            throw AppError.badRequest('ghuList (array of GHU numbers) is required and cannot be empty');
        }

        const normalizedGhuList = ghuList
            .map((item) => String(item || '').trim())
            .filter(Boolean);

        if (normalizedGhuList.length === 0) {
            throw AppError.badRequest('ghuList must contain at least one valid GHU number');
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
                            BayMasterDetail: true
                        }
                    }
                }
            });

            if (!packages.length) {
                throw AppError.notFound('No matching GHU records found for the given ghuList');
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

            const eligibleIds = eligiblePackages.map((p) => p.id);

            // 4. Update bayNumberId on eligible packages
            await tx.HUB_INV_CN_Detail.updateMany({
                where: { id: { in: eligibleIds } },
                data: {
                    bayNumberId: toBayId
                }
            });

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
