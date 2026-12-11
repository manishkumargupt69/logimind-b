const prisma = require("../../../shared/prisma/prisma");
const router = require('express').Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");
const AppError = require('../../../shared/errors/AppError');
const gsrnService = require("../../operation/procurement/gsrn/gsrn.service");
const statusHandlerService = require("../../masterData/configuration/statusHandler/statusHandler.service");
const { createMaterialAgainstJobSheet } = require("../../operation/fleet/jobSheet/jobSheet.service");
const mrService = require("../../operation/procurement/materialRequest/materialRequest.service");
const ormService = require("../../operation/fleet/onRoadMaintenance/onRoadMaintenance.service");
const repairOrderService = require("../../operation/repairOrderManagement/repairOrder.service");
const cycleCountService = require("../../operation/inventory/cycleCount/cycleCount.service");
// ✅ Add transaction timeout constant
const TRANSACTION_TIMEOUT = 2 * 60 * 1000; // 2 minutes

const { fetchAllData, fetchById } = require("../../../shared/helpers/masterCreator")({ table: "MA_WF_Approval" });

const getApprovedAmountUpdate = (body = {}) => {
    if (body.approvedAmount === undefined || body.approvedAmount === null || body.approvedAmount === '') {
        return {};
    }

    const approvedAmount = Number(body.approvedAmount);
    if (!Number.isFinite(approvedAmount)) {
        throw AppError.badRequest('approvedAmount must be a valid number.');
    }

    if (approvedAmount < 0) {
        throw AppError.badRequest('approvedAmount cannot be negative.');
    }

    return { approvedAmount };
};

const parseJobSheetMaterialApprovals = (body = {}) => {
    const raw = body.materialApprovals ?? body.materialRequirements;
    if (raw === undefined || raw === null) return [];

    if (!Array.isArray(raw)) {
        throw AppError.badRequest('materialApprovals must be an array');
    }

    return raw.map((item, index) => {
        if (!item?.id) {
            throw AppError.badRequest(`materialApprovals[${index}].id is required`);
        }

        const approvedQty = Number(item.approvedQty ?? item.qty);

        if (!Number.isFinite(approvedQty) || approvedQty < 0) {
            throw AppError.badRequest(
                `materialApprovals[${index}].approvedQty must be 0 or greater`
            );
        }

        return {
            id: item.id,
            approvedQty,
        };
    });
};

const applyJobSheetMaterialApproval = async (tx, jobSheetId, materialApprovals = [], forceZero = false) => {
    if (!jobSheetId) return;

    if (forceZero) {
        if (materialApprovals && materialApprovals.length) {
            const rowIds = materialApprovals.map((item) => item.id);
            const rows = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                where: {
                    jobSheetId,
                    id: { in: rowIds },
                },
                select: { id: true, mrDetailId: true },
            });
            for (const row of rows) {
                await tx.FLT_Jobsheet_Material_Requirement.update({
                    where: { id: row.id },
                    data: {
                        approvedQty: 0,
                        pendingQty: 0,
                        status: 'Rejected',
                    },
                });
                if (row.mrDetailId) {
                    await tx.INV_Material_Request_Detail.update({
                        where: { id: row.mrDetailId },
                        data: {
                            approvedQty: 0,
                            balanceQty: 0,
                        },
                    });
                }
            }
        } else {
            // Reject ONLY requirements awaiting approval; never touch already Approved / Partially Approved rows
            const pendingRows = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                where: {
                    jobSheetId,
                    status: { in: ['Pending', 'Created'] },
                    issuedQty: 0,
                },
                select: { id: true, mrDetailId: true },
            });
            for (const row of pendingRows) {
                await tx.FLT_Jobsheet_Material_Requirement.update({
                    where: { id: row.id },
                    data: {
                        approvedQty: 0,
                        pendingQty: 0,
                        status: 'Rejected',
                    },
                });
                if (row.mrDetailId) {
                    await tx.INV_Material_Request_Detail.update({
                        where: { id: row.mrDetailId },
                        data: {
                            approvedQty: 0,
                            balanceQty: 0,
                        },
                    });
                }
            }
        }
        return;
    }

    if (!materialApprovals || !materialApprovals.length) {
        // Approve ONLY requirements that are currently pending/created!
        // DO NOT overwrite previously Approved or Rejected requirements!
        const reqs = await tx.FLT_Jobsheet_Material_Requirement.findMany({
            where: {
                jobSheetId,
                status: { in: ['Pending', 'Created'] },
            },
            select: { id: true, requiredQty: true, mrDetailId: true },
        });
        for (const req of reqs) {
            const approvedQty = Number(req.requiredQty) || 0;
            await tx.FLT_Jobsheet_Material_Requirement.update({
                where: { id: req.id },
                data: {
                    approvedQty,
                    pendingQty: approvedQty,
                    status: approvedQty > 0 ? 'Approved' : 'Rejected',
                },
            });
            if (req.mrDetailId) {
                await tx.INV_Material_Request_Detail.update({
                    where: { id: req.mrDetailId },
                    data: {
                        approvedQty,
                        balanceQty: approvedQty,
                    },
                });
            }
        }
        return;
    }

    const rowIds = materialApprovals.map((item) => item.id);
    const rows = await tx.FLT_Jobsheet_Material_Requirement.findMany({
        where: {
            jobSheetId,
            id: { in: rowIds },
        },
        select: {
            id: true,
            requiredQty: true,
            mrDetailId: true,
        },
    });

    if (rows.length !== rowIds.length) {
        throw AppError.badRequest('One or more materialApprovals rows are invalid for this JobSheet');
    }

    const rowMap = new Map(rows.map((row) => [row.id, row]));

    for (const item of materialApprovals) {
        const row = rowMap.get(item.id);
        const requiredQty = Number(row?.requiredQty) || 0;
        const approvedQty = item.approvedQty;

        if (approvedQty > requiredQty) {
            throw AppError.badRequest(`approvedQty cannot exceed requiredQty for material row ${item.id}`);
        }

        let status;
        if (approvedQty === 0) {
            status = 'Rejected';
        } else if (approvedQty === requiredQty) {
            status = 'Approved';
        } else {
            status = 'Partially Approved';
        }

        await tx.FLT_Jobsheet_Material_Requirement.update({
            where: { id: item.id },
            data: {
                approvedQty,
                pendingQty: approvedQty,
                status,
            },
        });

        if (row.mrDetailId) {
            await tx.INV_Material_Request_Detail.update({
                where: { id: row.mrDetailId },
                data: {
                    approvedQty,
                    balanceQty: approvedQty,
                },
            });
        }
    }
};

const applyMRMaterialApproval = async (tx, materialRequestId, materialApprovals = [], forceZero = false) => {
    if (!materialRequestId) return;

    if (forceZero) {
        if (materialApprovals && materialApprovals.length) {
            const rowIds = materialApprovals.map((item) => item.id);
            await tx.INV_Material_Request_Detail.updateMany({
                where: {
                    materialRequestId,
                    id: { in: rowIds },
                },
                data: { approvedQty: 0, balanceQty: 0 },
            });
        } else {
            await tx.INV_Material_Request_Detail.updateMany({
                where: {
                    materialRequestId,
                    issuedQty: 0,
                    approvedQty: 0,
                },
                data: { approvedQty: 0, balanceQty: 0 },
            });
        }
        return;
    }

    if (!materialApprovals.length) {
        const details = await tx.INV_Material_Request_Detail.findMany({
            where: {
                materialRequestId,
                approvedQty: 0,
                issuedQty: 0,
            },
            select: { id: true, requestedQty: true },
        });
        for (const detail of details) {
            await tx.INV_Material_Request_Detail.update({
                where: { id: detail.id },
                data: {
                    approvedQty: detail.requestedQty,
                    balanceQty: detail.requestedQty,
                },
            });
        }
        return;
    }

    const rowIds = materialApprovals.map((item) => item.id);
    const rows = await tx.INV_Material_Request_Detail.findMany({
        where: {
            materialRequestId,
            id: { in: rowIds },
        },
        select: {
            id: true,
            requestedQty: true,
        },
    });

    const rowMap = new Map(rows.map((row) => [row.id, row]));

    for (const item of materialApprovals) {
        const row = rowMap.get(item.id);
        const requestedQty = Number(row?.requestedQty) || 0;
        const approvedQty = item.approvedQty;

        if (approvedQty > requestedQty) {
            throw AppError.badRequest(`approvedQty cannot exceed requestedQty for material row ${item.id}`);
        }

        await tx.INV_Material_Request_Detail.update({
            where: { id: item.id },
            data: {
                approvedQty,
                balanceQty: approvedQty,
            },
        });
    }
};

/**
 * @swagger
 * tags:
 *   - name: Approval
 *     description: Approval workflow management APIs
 *
 * components:
 *   schemas:
 *     Approval:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         documentTypeId:
 *           type: string
 *         workEngineId:
 *           type: string
 *         level:
 *           type: string
 *         status:
 *           type: string
 *         approvedBy:
 *           type: string
 *         approvedById:
 *           type: string
 *         approvedAt:
 *           type: string
 *           format: date-time
 *         approvedAmount:
 *           type: number
 *         rejectedBy:
 *           type: string
 *         rejectedById:
 *           type: string
 *         rejectedAt:
 *           type: string
 *           format: date-time
 *         remarks:
 *           type: string
 *         prId:
 *           type: string
 *         poId:
 *           type: string
 *         gsrnId:
 *           type: string
 *         ormId:
 *           type: string
 *         contractId:
 *           type: string
 *         vendorId:
 *           type: string
 *
 * paths:
 *   /approval/search-approval:
 *     post:
 *       summary: Search approvals
 *       tags: [Approval]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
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
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *       responses:
 *         200:
 *           description: List of approvals
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/Approval'
 *         401:
 *           description: Unauthorized
 *
 *   /approval/details-approval/{id}:
 *     post:
 *       summary: Get approval details by ID
 *       tags: [Approval]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Approval details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Approval'
 *         404:
 *           description: Not found
 *
 *   /approval/approve/{id}:
 *     put:
 *       summary: Approve a workflow level
 *       tags: [Approval]
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 remarks:
 *                   type: string
 *                 approvedAmount:
 *                   type: number
 *       responses:
 *         200:
 *           description: Approval completed successfully
 *         422:
 *           description: Unprocessable (e.g. previous level not approved)
 *         404:
 *           description: Not found
 *
 *   /approval/reject/{id}:
 *     put:
 *       summary: Reject a workflow level
 *       tags: [Approval]
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 remarks:
 *                   type: string
 *                 approvedAmount:
 *                   type: number
 *       responses:
 *         200:
 *           description: Level rejected successfully
 *         422:
 *           description: Unprocessable (already approved/rejected)
 *         404:
 *           description: Not found
 */

router.all("*", authService.validate);

router.post('/search-approval', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-approval/:id', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchById)(req, res, next);
});

// ✅ FIXED: Added proper transaction timeout
router.put('/approve/:id', requestHandler(async (req) => {
    try {
        const approvalId = req.params.id;
        const approvedBy = req.user?.name;
        const approvedById = req.user?.id;
        const approvedAmountUpdate = getApprovedAmountUpdate(req.body);
        const materialApprovals = parseJobSheetMaterialApprovals(req.body);

        // ✅ Add timeout configuration to prevent timeout errors
        const result = await prisma.$transaction(async (tx) => {
            // 1️⃣ Fetch current approval (LOCKED in transaction)
            const approval = await tx.MA_WF_Approval.findUnique({
                where: { id: approvalId },
            });

            if (!approval) throw AppError.notFound('Approval record not found.');
            if (approval.status === 'APPROVED')
                throw AppError.unprocessable('This level has already been approved.');

            // 2️⃣ Build mandatory condition
            let mandatoryCondition = {};

            if (approval.prId) mandatoryCondition = { prId: approval.prId };
            else if (approval.poId) mandatoryCondition = { poId: approval.poId };
            else if (approval.gsrnId) mandatoryCondition = { gsrnId: approval.gsrnId };
            else if (approval.ormId) mandatoryCondition = { ormId: approval.ormId };
            else if (approval.jobSheetId) mandatoryCondition = { jobSheetId: approval.jobSheetId };
            else if (approval.contractId)
                mandatoryCondition = { contractId: approval.contractId };
            else if (approval.vendorId)
                mandatoryCondition = { vendorId: approval.vendorId };
            else if (approval.tripExpenseId) mandatoryCondition = { tripExpenseId: approval.tripExpenseId };
            else if (approval.tripId) mandatoryCondition = { tripId: approval.tripId };
            else if (approval.tripAdvanceRequestId) mandatoryCondition = { tripAdvanceRequestId: approval.tripAdvanceRequestId };
            else if (approval.repairOrderId) mandatoryCondition = { repairOrderId: approval.repairOrderId };
            else if (approval.gatePassId) mandatoryCondition = { gatePassId: approval.gatePassId };
            else if (approval.orderTyreId) mandatoryCondition = { orderTyreId: approval.orderTyreId };
            else if (approval.materialRequestId) mandatoryCondition = { materialRequestId: approval.materialRequestId };
            else if (approval.tripDealId) mandatoryCondition = { tripDealId: approval.tripDealId };
            else if (approval.depsIncidentId) mandatoryCondition = { depsIncidentId: approval.depsIncidentId };
            else if (approval.bayMasterId) mandatoryCondition = { bayMasterId: approval.bayMasterId };
            else if (approval.cycleCountId) mandatoryCondition = { cycleCountId: approval.cycleCountId };
            else
                throw AppError.badRequest(
                    'One mandatory reference is required (PR / PO / GSRN / ORM / JobSheet / Contract / Vendor /TripExpense / Trip / TripAdvanceRequest / RepairOrder/ GatePass / OrderTyre/ MaterialRequest / TripDeal / DepsIncident / BayMaster / CycleCount)'
                );

            // 3️⃣ Validate previous level
            const levelNum = parseInt(approval.level.replace(/[^0-9]/g, ''), 10);

            if (levelNum > 1) {
                const previousLevel = `L${levelNum - 1}`;

                const previousApproval = await tx.MA_WF_Approval.findFirst({
                    where: {
                        documentTypeId: approval.documentTypeId,
                        workEngineId: approval.workEngineId,
                        level: previousLevel,
                        ...mandatoryCondition,
                    },
                    ...((approval.bayMasterId || approval.depsIncidentId) ? { orderBy: { createdAt: 'desc' } } : {}),
                });

                if (!previousApproval || previousApproval.status !== 'APPROVED') {
                    throw AppError.unprocessable(
                        `You cannot approve Level ${approval.level} before Level ${previousLevel} is approved.`
                    );
                }
            }

            // 3.1️⃣ Validate level max amount limit from WorkEngine
            if (approval.workEngineId && approvedAmountUpdate.approvedAmount !== undefined) {
                const workEngine = await tx.MST_CFG_Work_Engine.findUnique({
                    where: { id: approval.workEngineId },
                    select: { valueBase: true },
                });

                if (workEngine?.valueBase) {
                    let workEngineLevel = await tx.MST_CFG_Work_Engine_Level.findFirst({
                        where: {
                            workEngineId: approval.workEngineId,
                            level: { codeValue: { equals: approval.level, mode: 'insensitive' } },
                            ...(approval.departmentId ? { departmentId: approval.departmentId } : {}),
                        },
                        select: { toValue: true, fromValue: true },
                    });

                    if (!workEngineLevel) {
                        workEngineLevel = await tx.MST_CFG_Work_Engine_Level.findFirst({
                            where: {
                                workEngineId: approval.workEngineId,
                                level: { codeValue: { equals: approval.level, mode: 'insensitive' } },
                            },
                            select: { toValue: true, fromValue: true },
                        });
                    }

                    if (
                        workEngineLevel &&
                        Number.isFinite(workEngineLevel.toValue) &&
                        approvedAmountUpdate.approvedAmount > workEngineLevel.toValue
                    ) {
                        throw AppError.unprocessable(
                            `Approved amount (${approvedAmountUpdate.approvedAmount}) cannot exceed the maximum allowed limit of ${workEngineLevel.toValue} for level ${approval.level}.`
                        );
                    }
                }
            }

            // 4️⃣ Approve current level
            const updatedApproval = await tx.MA_WF_Approval.update({
                where: { id: approvalId },
                data: {
                    status: 'APPROVED',
                    approvedBy,
                    approvedById,
                    approvedAt: new Date(),
                    ...approvedAmountUpdate,
                    remarks: req.body?.remarks ?? null,
                },
            });

            if (approval.jobSheetId) {
                await applyJobSheetMaterialApproval(tx, approval.jobSheetId, materialApprovals, false);
            }
            if (approval.materialRequestId) {
                await applyMRMaterialApproval(tx, approval.materialRequestId, materialApprovals, false);
            }

            // 5️⃣ Check next level
            const nextLevel = `L${levelNum + 1}`;

            const nextApproval = await tx.MA_WF_Approval.findFirst({
                where: {
                    documentTypeId: approval.documentTypeId,
                    workEngineId: approval.workEngineId,
                    level: nextLevel,
                    ...mandatoryCondition,
                    ...((approval.bayMasterId || approval.depsIncidentId) ? { status: { in: ['Pending', 'PENDING'] } } : {}),
                },
            });

            // 6️⃣ Set document status based on next level
            const approvalOptions = approvedAmountUpdate.approvedAmount !== undefined
                ? { approvedAmount: approvedAmountUpdate.approvedAmount }
                : {};

            if (nextApproval) {
                await updateDocumentStatusCommon(updatedApproval, 'Partially Approved', tx, approvalOptions);
            } else {
                await updateDocumentStatusCommon(updatedApproval, 'Approved', tx, approvalOptions);

                // ✅ CRITICAL: Pass tx to finalSubmitGsrn to avoid nested transactions
                if (approval.gsrnId) {
                    await gsrnService.finalSubmitGsrn(approval.gsrnId, req.user, tx, 'Approved');
                }
                if (approval.jobSheetId) {
                    await createMaterialAgainstJobSheet(tx, approval.jobSheetId);

                    const linkedMRs = await tx.INV_Material_Request.findMany({
                        where: { jobSheetId: approval.jobSheetId },
                        select: { id: true, status: { select: { codeValue: true } } },
                    });
                    for (const lmr of linkedMRs) {
                        if (lmr.status?.codeValue !== "Approved") {
                            const approvedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                                where: {
                                    codeType: "MaterialRequestStatus",
                                    codeValue: "Approved",
                                    deleted: false,
                                    OR: [
                                        { clientId: approval.clientId },
                                        { clientId: 1000 },
                                        { clientId: null },
                                    ],
                                },
                                orderBy: [
                                    { clientId: "desc" },
                                    { createdAt: "desc" },
                                ],
                                select: { id: true },
                            });
                            if (approvedStatus) {
                                await tx.INV_Material_Request.update({
                                    where: { id: lmr.id },
                                    data: { statusId: approvedStatus.id },
                                });
                            }
                        }
                        await mrService.createMRIssueRecords(tx, lmr.id);
                    }
                }
                if (approval.materialRequestId) {
                    await mrService.createMRIssueRecords(tx, approval.materialRequestId);
                }
                if (approval.ormId) {
                    await ormService.createTripAdvanceForOrm(tx, approval.ormId);
                    await ormService.createMaterialRequestForOrm(tx, approval.ormId, req.user);
                }
                if (approval.repairOrderId) {
                    await repairOrderService.allocateInventoryOnApproval(tx, approval.repairOrderId, req.user);
                }
            }

            return updatedApproval;
        }, {
            // ✅ CRITICAL: Add timeout configuration
            maxWait: TRANSACTION_TIMEOUT,
            timeout: TRANSACTION_TIMEOUT
        });

        return {
            status: 'success',
            message: 'Approval completed successfully.',
            data: result,
        };
    } catch (err) {
        throw commonErrorHandler(err, 'Approval', 'approve');
    }
})
);

// ✅ FIXED: Added proper transaction timeout for reject
router.put('/reject/:id', requestHandler(async (req) => {
    try {
        const approvalId = req.params.id;
        const rejectedBy = req.user?.name;
        const rejectedById = req.user?.id;
        const approvedAmountUpdate = getApprovedAmountUpdate(req.body);
        const materialApprovals = parseJobSheetMaterialApprovals(req.body);

        // ✅ Add timeout configuration
        await prisma.$transaction(async (tx) => {
            // 1️⃣ Fetch approval record (inside transaction)
            const approval = await tx.MA_WF_Approval.findUnique({
                where: { id: approvalId },
            });

            if (!approval) throw AppError.notFound('Approval record not found.');

            if (approval.status === 'APPROVED')
                throw AppError.unprocessable(
                    'This level has already been approved and cannot be rejected.'
                );

            if (approval.status === 'REJECTED')
                throw AppError.unprocessable('This level is already rejected.');

            // 2️⃣ Build mandatory condition
            let mandatoryCondition = {};

            if (approval.prId) mandatoryCondition = { prId: approval.prId };
            else if (approval.poId) mandatoryCondition = { poId: approval.poId };
            else if (approval.gsrnId) mandatoryCondition = { gsrnId: approval.gsrnId };
            else if (approval.ormId) mandatoryCondition = { ormId: approval.ormId };
            else if (approval.jobSheetId) mandatoryCondition = { jobSheetId: approval.jobSheetId };
            else if (approval.contractId)
                mandatoryCondition = { contractId: approval.contractId };
            else if (approval.vendorId)
                mandatoryCondition = { vendorId: approval.vendorId };
            else if (approval.tripExpenseId) mandatoryCondition = { tripExpenseId: approval.tripExpenseId };
            else if (approval.tripId) mandatoryCondition = { tripId: approval.tripId };
            else if (approval.tripAdvanceRequestId) mandatoryCondition = { tripAdvanceRequestId: approval.tripAdvanceRequestId };
            else if (approval.repairOrderId) mandatoryCondition = { repairOrderId: approval.repairOrderId };
            else if (approval.gatePassId) mandatoryCondition = { gatePassId: approval.gatePassId };
            else if (approval.orderTyreId) mandatoryCondition = { orderTyreId: approval.orderTyreId };
            else if (approval.materialRequestId) mandatoryCondition = { materialRequestId: approval.materialRequestId };
            else if (approval.tripDealId) mandatoryCondition = { tripDealId: approval.tripDealId };
            else if (approval.depsIncidentId) mandatoryCondition = { depsIncidentId: approval.depsIncidentId };
            else if (approval.bayMasterId) mandatoryCondition = { bayMasterId: approval.bayMasterId };
            else if (approval.cycleCountId) mandatoryCondition = { cycleCountId: approval.cycleCountId };
            else
                throw AppError.badRequest(
                    'One mandatory reference is required (PR / PO / GSRN / ORM / JobSheet / Contract / Vendor /TripExpense / Trip / TripAdvanceRequest / RepairOrder / GatePass / MaterialRequest / TripDeal / DepsIncident / BayMaster / CycleCount)'
                );

            const remarks = req.body?.remarks ?? null;
            const rejectedAt = new Date();

            // 3️⃣ Reject current level
            const updatedApproval = await tx.MA_WF_Approval.update({
                where: { id: approvalId },
                data: {
                    status: 'REJECTED',
                    rejectedBy,
                    rejectedById,
                    rejectedAt,
                    ...approvedAmountUpdate,
                    remarks,
                },
            });

            // 4️⃣ Reject ALL other pending levels for same document
            await tx.MA_WF_Approval.updateMany({
                where: {
                    documentTypeId: approval.documentTypeId,
                    workEngineId: approval.workEngineId,
                    ...mandatoryCondition,
                    NOT: { id: approvalId },
                    status: { in: ['Pending', 'PENDING'] }
                },
                data: {
                    status: 'REJECTED',
                    rejectedBy,
                    rejectedById,
                    rejectedAt,
                    remarks,
                },
            });

            // 5️⃣ Update document status → Rejected
            await updateDocumentStatusCommon(updatedApproval, 'Rejected', tx);
            if (approval.materialRequestId) {
                await applyMRMaterialApproval(tx, approval.materialRequestId, materialApprovals, true);
            }

            // reverting the budget for trip advance request if rejected over there...
            if (approval.tripAdvanceRequestId) {
                const advanceRequest = await tx.FLT_Trip_Advance_Request.findUnique({
                    where: { id: approval.tripAdvanceRequestId },
                    include: {
                        advanceType: { select: { advanceType: { select: { codeValue: true } } } },
                        advancePurpose: true,
                    },
                });

                if (advanceRequest && advanceRequest.tripId) {
                    const isHsd = String(advanceRequest.advanceType?.advanceType?.codeValue || "") === "Fuel"
                        && String(advanceRequest.advancePurpose?.subAdvType || "") === "HSD";
                    const isOther = String(advanceRequest.advanceType?.advanceType?.codeValue || "") === "Other";


                    const budgetAssignment = await tx.FLT_Trip_Budget_Assignment.findFirst({
                        where: { tripId: advanceRequest.tripId, clientId: advanceRequest.clientId, companyId: advanceRequest.companyId },
                        select: { id: true, advReqHSD: true, advReqHSDAmount: true, advReqAmount: true, advReqOtherAmount: true },
                    });

                    if (budgetAssignment) {
                        if (isHsd) {
                            const revertLtr = advanceRequest.hsdLtr || 0;
                            const revertAmount = advanceRequest.advanceAmount || 0;

                            await tx.FLT_Trip_Budget_Assignment.update({
                                where: { id: budgetAssignment.id },
                                data: {
                                    advReqHSD: parseFloat(((budgetAssignment.advReqHSD || 0) - revertLtr).toFixed(2)),
                                    advReqHSDAmount: parseFloat(((budgetAssignment.advReqHSDAmount || 0) - revertAmount).toFixed(2)),
                                },
                            });
                        } else if (isOther) {
                            await tx.FLT_Trip_Budget_Assignment.update({
                                where: { id: budgetAssignment.id },
                                data: {
                                    advReqOtherAmount: parseFloat(((budgetAssignment.advReqOtherAmount || 0) - (advanceRequest.advanceAmount || 0)).toFixed(2)),
                                },
                            });
                        } else {
                            await tx.FLT_Trip_Budget_Assignment.update({
                                where: { id: budgetAssignment.id },
                                data: {
                                    advReqAmount: parseFloat(((budgetAssignment.advReqAmount || 0) - (advanceRequest.advanceAmount || 0)).toFixed(2)),
                                },
                            });
                        }
                    }
                }
            }

            if (approval.jobSheetId) {
                await applyJobSheetMaterialApproval(tx, approval.jobSheetId, materialApprovals, true);
            }
        }, {
            // ✅ Add timeout configuration
            maxWait: TRANSACTION_TIMEOUT,
            timeout: TRANSACTION_TIMEOUT
        });

        return {
            status: 'success',
            message:
                'Level rejected successfully. All other pending levels were also rejected.',
        };
    } catch (err) {
        throw commonErrorHandler(err, 'Approval', 'reject');
    }
})
);

async function updateDocumentStatusCommon(approval, status, txPrisma = prisma, options = {}) {
    try {
        if (approval.cycleCountId) {
            const cycleCount = await txPrisma.INV_Cycle_Count_Header.findUnique({
                where: { id: approval.cycleCountId },
                select: { id: true, status: true },
            });
            if (!cycleCount) {
                throw AppError.notFound('CycleCount record not found.');
            }
            if (status === 'Approved' && cycleCount.status !== 'Approved') {
                await cycleCountService.applyStockAdjustmentOnApprove(txPrisma, approval.cycleCountId, {
                    id: options?.actionById || approval.approverId,
                    role: options?.actionByRole || approval.approverRole,
                    name: options?.actionBy || approval.approverName,
                });
            }
            await txPrisma.INV_Cycle_Count_Header.update({
                where: { id: approval.cycleCountId },
                data: {
                    status,
                    updateAt: new Date(),
                },
            });
            return;
        }

        if (approval.depsIncidentId) {
            const incident = await txPrisma.OM_DEPS_Incident.findUnique({
                where: { id: approval.depsIncidentId },
                select: { id: true, clientId: true, companyId: true },
            });

            if (!incident) {
                throw AppError.notFound('DEPS incident record not found.');
            }

            const targetStatusMap = {
                Approved: 'Approved',
                'Partially Approved': 'Partially Approved',
                Rejected: 'Rejected',
            };
            const targetStatusValue = targetStatusMap[status];
            if (!targetStatusValue) {
                return;
            }

            let incidentStatus = await txPrisma.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: 'DepsIncidentStatus',
                    codeValue: { equals: targetStatusValue, mode: 'insensitive' },
                    deleted: false,
                },
                select: { id: true },
            });

            if (!incidentStatus) {
                incidentStatus = await txPrisma.MST_GBL_GeneralCode.create({
                    data: {
                        codeType: 'DepsIncidentStatus',
                        codeValue: targetStatusValue,
                        description: `DepsIncidentStatus - ${targetStatusValue}`,
                        clientId: incident.clientId || 1000,
                        companyId: incident.companyId || null,
                        createdBy: 'System',
                        createdById: 'System',
                        createdByRole: 'System',
                        isActive: true,
                    },
                    select: { id: true },
                });
            }

            await txPrisma.OM_DEPS_Incident.update({
                where: { id: approval.depsIncidentId },
                data: {
                    depsIncidentStatusId: incidentStatus.id,
                    updateAt: new Date(),
                },
            });

            return;
        }

        if (approval.bayMasterId) {
            const bay = await txPrisma.MST_HUB_BayMaster_Header.findUnique({
                where: { id: approval.bayMasterId },
                select: { id: true },
            });

            if (!bay) {
                throw AppError.notFound('BayMaster record not found.');
            }

            const bayStatusMap = {
                Approved: 'Active',
                'Partially Approved': 'Partially Approved',
                Rejected: 'Rejected',
            };
            const targetBayStatus = bayStatusMap[status];
            if (!targetBayStatus) {
                return;
            }

            await txPrisma.MST_HUB_BayMaster_Header.update({
                where: { id: approval.bayMasterId },
                data: { status: targetBayStatus },
            });

            return;
        }

        if (approval.tripId) {
            const trip = await txPrisma.OPS_PE_TRIP_HEADER.findUnique({
                where: { id: approval.tripId },
                select: { id: true, previousStatus: true, clientId: true },
            });

            if (!trip) {
                throw AppError.notFound('Trip record not found.');
            }

            let targetCodeValue;

            if (status === 'Rejected') {
                targetCodeValue = 'Rejected';
            } else if (status === 'Approved') {
                if (!trip.previousStatus) {
                    throw AppError.unprocessable('Trip previousStatus is missing; cannot resolve status after approval.');
                }
                targetCodeValue = trip.previousStatus; // e.g. "Created" / "Started" / "Closed"
            } else {
                return;
            }

            const targetStatus = await txPrisma.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: 'TripStatus',
                    codeValue: targetCodeValue,
                    OR: [{ clientId: trip.clientId }, { clientId: 1000 }],
                    deleted: false,
                },
            });

            if (!targetStatus) {
                throw AppError.notFound(`'${targetCodeValue}' status not found under TripStatus.`);
            }

            await txPrisma.OPS_PE_TRIP_HEADER.update({
                where: { id: approval.tripId },
                data: { statusId: targetStatus.id },
            });

            return;
        }

        let docTable = null, docId = null, statusCodeType = 'ApprovalStatus', documentTypeCode = null;
        if (approval.contractId) {
            docTable = 'CNB_Contract_Header';
            docId = approval.contractId;
            statusCodeType = 'ContractStatus';
            documentTypeCode = 'Contract';
        } else if (approval.prId) {
            docTable = 'PRC_PR_Header';
            docId = approval.prId;
            statusCodeType = 'PRStatus';
            documentTypeCode = 'PR';
        } else if (approval.poId) {
            docTable = 'PRC_PO_Header';
            docId = approval.poId;
            statusCodeType = 'POStatus';
            documentTypeCode = 'PO';
        } else if (approval.rfqId) {
            docTable = 'PRC_RFQ_Header';
            docId = approval.rfqId;
            statusCodeType = 'RFQStatus';
            documentTypeCode = 'RFQ';
        } else if (approval.vendorId) {
            docTable = 'MST_ACT_Vendor';
            docId = approval.vendorId;
            statusCodeType = 'VendorStatus';
            documentTypeCode = 'Vendor';
        } else if (approval.gsrnId) {
            // Add GSRN support
            docTable = 'PRC_GSRN_Header';
            docId = approval.gsrnId;
            statusCodeType = 'GSRNStatus';
            documentTypeCode = 'GSRN';
        } else if (approval.ormId) {
            docTable = 'FLT_ORM_Header';
            docId = approval.ormId;
            statusCodeType = 'ORMStatus';
            documentTypeCode = 'ORM';
        } else if (approval.tripExpenseId) {
            docTable = 'FLT_Trip_Expense_Request';
            docId = approval.tripExpenseId;
            statusCodeType = 'ExpenseStatus';
            documentTypeCode = 'Trip Expense Request';
        } else if (approval.repairOrderId) {
            docTable = 'MST_Repair_Order';
            docId = approval.repairOrderId;
            statusCodeType = 'RepairOrderStatus';
            documentTypeCode = 'RepairOrder';
        } else if (approval.tripAdvanceRequestId) {
            docTable = 'FLT_Trip_Advance_Request';
            docId = approval.tripAdvanceRequestId;
            statusCodeType = 'TripAdvanceRequestStatus';
            documentTypeCode = 'Trip Advance Request';
        } else if (approval.gatePassId) {
            docTable = 'MST_Gate_Pass';
            docId = approval.gatePassId;
            statusCodeType = 'GatePassStatus';
            documentTypeCode = 'GatePass';
        } else if (approval.orderTyreId) {
            docTable = 'FLT_Tyre_Order_Transaction';
            docId = approval.orderTyreId;
            statusCodeType = 'TyreOrderStatus';
            documentTypeCode = 'TyreOrder';
        } else if (approval.materialRequestId) {
            docTable = 'INV_Material_Request';
            docId = approval.materialRequestId;
            statusCodeType = 'MaterialRequestStatus';
            documentTypeCode = 'MaterialRequest';
        } else if (approval.tripDealId) {
            docTable = 'FLT_Trip_Deal_Header';
            docId = approval.tripDealId;
            statusCodeType = 'TripDealStatus';
            documentTypeCode = 'TripDeal';
        }

        if (!docTable || !docId) return;

        const currentDocument = await txPrisma[docTable].findUnique({
            where: { id: docId },
            select: {
                id: true,
                statusId: true,
                clientId: true,
                companyId: true,
                ...(approval.tripDealId ? { approvedAmount: true, paidAmount: true, finalDealAmount: true } : {}),
            }
        });

        if (!currentDocument) {
            throw AppError.notFound(`${documentTypeCode || 'Document'} record not found.`);
        }

        if (!currentDocument.statusId) {
            throw AppError.unprocessable(`${documentTypeCode || 'Document'} current status is missing.`);
        }

        const statusWhere = {
            codeValue: status,
            codeType: statusCodeType,
            deleted: false,
        };

        if (currentDocument.clientId) {
            statusWhere.OR = [
                { clientId: currentDocument.clientId },
                { clientId: 1000 },
                { clientId: null },
            ];
        }

        const statusObj = await txPrisma.MST_GBL_GeneralCode.findFirst({
            where: statusWhere,
            orderBy: [
                { clientId: "desc" },
                { createdAt: "desc" },
            ],
        });

        if (!statusObj) throw AppError.notFound(`${status} status not found in GeneralCode`);

        if (documentTypeCode && currentDocument.statusId !== statusObj.id) {
            await statusHandlerService.validateNextStatusTransition({
                documentType: documentTypeCode,
                currentStatus: currentDocument.statusId,
                nextStatus: statusObj.id,
                clientId: currentDocument.clientId,
                companyId: currentDocument.companyId,
                tx: txPrisma,
            });
        }

        const updateData = { statusId: statusObj.id };
        // For trip advance request: whenever an approvedAmount is provided (partial or full),
        // persist it and set balanceAmount accordingly — works for both Approved and Partially Approved.
        if (approval.tripAdvanceRequestId
            && approval.approvedAmount !== undefined && approval.approvedAmount !== null
            && Number(approval.approvedAmount) > 0) {
            updateData.approvedAmount = Number(approval.approvedAmount);
            updateData.balanceAmount = Number(approval.approvedAmount);
        }

        // For PR, PO, GSRN, ORM, and Trip Expense: update approvedAmount on document when provided
        const effectiveApprovedAmount = options.approvedAmount !== undefined && Number.isFinite(Number(options.approvedAmount))
            ? Number(options.approvedAmount)
            : (approval.approvedAmount !== undefined && approval.approvedAmount !== null && Number.isFinite(Number(approval.approvedAmount))
                ? Number(approval.approvedAmount)
                : undefined);

        if (status !== 'Rejected' && (approval.prId || approval.poId || approval.gsrnId || approval.ormId || approval.tripExpenseId || approval.tripDealId) && effectiveApprovedAmount !== undefined) {
            updateData.approvedAmount = effectiveApprovedAmount;
            if (approval.tripDealId) {
                updateData.balanceAmount = Math.max(0, effectiveApprovedAmount - Number(currentDocument.paidAmount || 0));
            }
        } else if (approval.tripDealId && status === 'Approved') {
            const resolvedApprovedAmount = Number(currentDocument.approvedAmount || 0) > 0
                ? Number(currentDocument.approvedAmount)
                : Number(currentDocument.finalDealAmount || 0);
            updateData.approvedAmount = resolvedApprovedAmount;
            updateData.balanceAmount = Math.max(0, resolvedApprovedAmount - Number(currentDocument.paidAmount || 0));
        }

        if (approval.tripExpenseId) {
            updateData.approvalStatus = status;
        }


        await txPrisma[docTable].update({
            where: { id: docId },
            data: updateData
        });

        // Only for contracts: create a new version
        if (approval.contractId && status === 'Approved') {
            const lastVersion = await txPrisma.CNB_Contract_Version.findFirst({
                where: { contractId: approval.contractId },
                orderBy: { versionDate: 'desc' }
            });

            let newVersionNo = '1.0';
            if (lastVersion?.versionNo) {
                newVersionNo = (parseFloat(lastVersion.versionNo) + 0.1).toFixed(1);
            }

            const contract = await txPrisma.CNB_Contract_Header.findUnique({
                where: { id: approval.contractId }
            });
            if (contract) {
                const newVersion = await txPrisma.CNB_Contract_Version.create({
                    data: {
                        type: contract.type,
                        contractId: contract.id,
                        versionNo: newVersionNo,
                        versionDate: new Date(),
                        contractName: contract.contractName,
                        nameCode: contract.nameCode,
                        contractVersion: newVersionNo,
                        contractDescription: contract.contractDescription,
                        customerProjectName: contract.customerProjectName,
                        rfpNumber: contract.rfpNumber,
                        rfpDate: contract.rfpDate,
                        categoryId: contract.categoryId,
                        contractStartDate: contract.contractStartDate,
                        contractEndDate: contract.contractEndDate,
                        minimumChargeUomId: contract.minimumChargeUomId,
                        minimumCharge: contract.minimumCharge,
                        termsAndCondition: contract.termsAndCondition || [],
                        loadingCutOffTime: contract.loadingCutOffTime,
                        arrivalForUnloadingCutOffTime: contract.arrivalForUnloadingCutOffTime,
                        isActive: true,
                        customerId: contract.customerId ? contract.customerId : null,
                        vendorId: contract.vendorId ? contract.vendorId : null,
                        billingPartyId: contract.billingPartyId,
                        companyId: contract.companyId,
                        clientId: contract.clientId,
                        createdByRole: contract.createdByRole,
                        createdById: contract.createdById,
                        createdBy: contract.createdBy,
                        contractCode: contract.contractCode
                    }
                });

                // Contract Rate
                await txPrisma.CNB_Contract_Rate.updateMany({
                    where: { contractId: contract.id },
                    data: { versionId: newVersion.id }
                });

                // liabilityClause
                await txPrisma.CNB_Contract_Liability.updateMany({
                    where: { contractId: contract.id },
                    data: { versionId: newVersion.id }
                });

                // Nt Contract Rate
                await txPrisma.CNB_Contract_NT_Rate.updateMany({
                    where: { contractId: contract.id },
                    data: { versionId: newVersion.id }
                })

                // Document
                await txPrisma.MST_GBL_Document.updateMany({
                    where: { customerContractId: contract.id },
                    data: { versionId: newVersion.id }
                });

                // update contract version
                await txPrisma.CNB_Contract_Header.update({
                    where: { id: contract.id },
                    data: { contractVersion: newVersionNo }
                });
            }
        }
    } catch (err) {
        commonErrorHandler(err, 'Approval', 'updateDocumentStatusCommon');
    }
}

module.exports = router;

