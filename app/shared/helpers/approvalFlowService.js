const prisma = require('../prisma/prisma');
const AppError = require('../errors/AppError');
const commonErrorHandler = require('../errors/commonErrorHandler');
const logger = require('../logging/winstonLogger')('[ApprovalFlowService]');

const DOCUMENT_NAME_RESOLVERS = {
    Contract: async (db, documentId) => {
        const contract = await db.CNB_Contract_Header.findUnique({ where: { id: documentId }, select: { nameCode: true } });
        return contract?.nameCode || '';
    },
    PR: async (db, documentId) => {
        const pr = await db.PRC_PR_Header.findUnique({ where: { id: documentId }, select: { prNumber: true } });
        return pr?.prNumber || '';
    },
    PO: async (db, documentId) => {
        const po = await db.PRC_PO_Header.findUnique({ where: { id: documentId }, select: { poNumber: true } });
        return po?.poNumber || '';
    },
    GSRN: async (db, documentId) => {
        const gsrn = await db.PRC_GSRN_Header.findUnique({ where: { id: documentId }, select: { gsrnNumber: true } });
        return gsrn?.gsrnNumber || '';
    },
    ORM: async (db, documentId) => {
        const orm = await db.FLT_ORM_Header.findUnique({ where: { id: documentId }, select: { ormNumber: true } });
        return orm?.ormNumber || '';
    },
    JobSheet: async (db, documentId) => {
        const jobSheet = await db.FLT_JobSheet_Header.findUnique({ where: { id: documentId }, select: { jobSheetNumber: true } });
        return jobSheet?.jobSheetNumber || '';
    },
    Vendor: async (db, documentId) => {
        const vendor = await db.MST_ACT_Vendor.findUnique({ where: { id: documentId }, select: { nameCode: true } });
        return vendor?.nameCode || '';
    },
    TripExpenseRequest: async (db, documentId) => {
      const expense = await db.FLT_Trip_Expense_Request.findUnique({ where: { id: documentId }, select: { expenseRequestNo: true } });
      return expense?.expenseRequestNo || '';
  },
    Trip: async (db, documentId) => {
        const trip = await db.OPS_PE_TRIP_HEADER.findUnique({ where: { id: documentId }, select: { tripNumber: true } });
        return trip?.tripNumber || '';
    },
    TripAdvanceRequest: async (db, documentId) => {
        const tripAdvanceRequest = await db.FLT_Trip_Advance_Request.findUnique({ where: { id: documentId }, select: { advanceRequestNo: true } });
        return tripAdvanceRequest?.advanceRequestNo || '';
    },
    RepairOrder: async (db, documentId) => {
        const repairOrder = await db.MST_Repair_Order.findUnique({ where: { id: documentId }, select: { roNumber: true } });
        return repairOrder?.roNumber || '';
    },
    GatePass: async (db, documentId) => {
        const gatePass = await db.MST_Gate_Pass.findUnique({ where: { id: documentId }, select: { gpNumber: true } });
        return gatePass?.gpNumber || '';
    },
    TyreOrder: async (db, documentId) => {
        const orderTyre = await db.FLT_Tyre_Order_Transaction.findUnique({ where: { id: documentId }, select: { billNo: true } });
        return orderTyre?.billNo || '';
    },
    MaterialRequest: async (db, documentId) => {
        const materialRequest = await db.INV_Material_Request.findUnique({ where: { id: documentId }, select: { mrNumber: true } });
        return materialRequest?.mrNumber || '';
    },
    TripDeal: async (db, documentId) => {
        const tripDeal = await db.FLT_Trip_Deal_Header.findUnique({ where: { id: documentId }, select: { dealNumber: true } });
        return tripDeal?.dealNumber || '';
    }
};

const resolveDocumentName = async (db, documentTypeName, documentId) => {
    const resolver = DOCUMENT_NAME_RESOLVERS[documentTypeName];
    if (!resolver) return '';
    return resolver(db, documentId);
};

const getUtcDayRange = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw AppError.badRequest('documentDate must be a valid date.');
    }

    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();

    return {
        start: new Date(Date.UTC(year, month, day, 0, 0, 0, 0)),
        end: new Date(Date.UTC(year, month, day, 23, 59, 59, 999)),
    };
};

const getLevelNumber = (levelCode) => {
    const number = Number(String(levelCode || '').replace(/[^0-9]/g, ''));
    return Number.isFinite(number) ? number : 0;
};

const generateApprovalFlow = async ({
    documentTypeName,
    amount,
    documentDate,
    clientId,
    createdById,
    createdByRole,
    documentId,
    companyId,
    branchId,
    tx,
}) => {
    try {
        const prismaClient = tx || prisma;
        if (!branchId || String(branchId).trim() === '') {
            throw AppError.badRequest('branchId is required to generate approval workflow.');
        }

        const documentDay = getUtcDayRange(documentDate);

        const documentType = await prismaClient.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: 'DocumentType',
                codeValue: documentTypeName,
                clientId: { in: [clientId, 1000] },
            },
        });

        if (!documentType) {
            throw AppError.notFound('Document type not found.');
        }

        const workEngine = await prismaClient.MST_CFG_Work_Engine.findFirst({
            where: {
                clientId,
                companyId,
                documentTypeId: documentType.id,
                fromDate: { lte: documentDay.end },
                toDate: { gte: documentDay.start },
            },
            include: {
                WorkEngineLevel: {
                    include: {
                        level: true,
                        department: true,
                        role: { include: { role: true } },
                    },
                },
            },
        });

        if (!workEngine) {
            throw AppError.notFound('No approval workflow found for this document type. Please configure the workflow first.');
        }

        const levels = workEngine.WorkEngineLevel.sort((a, b) => {
            const levelDiff = getLevelNumber(a.level.codeValue) - getLevelNumber(b.level.codeValue);
            return levelDiff || String(a.level.codeValue || '').localeCompare(String(b.level.codeValue || ''));
        });

        let applicableLevels = levels;
        if (workEngine.valueBase) {
            const targetLevel = levels.find((lvl) => amount >= lvl.fromValue && amount <= lvl.toValue);
            if (!targetLevel) {
                throw AppError.badRequest('No matching approval level found for given amount.');
            }
            const targetIndex = levels.findIndex((lvl) => lvl.id === targetLevel.id);
            applicableLevels = levels.slice(0, targetIndex + 1);
        }

        const documentName = await resolveDocumentName(prismaClient, documentTypeName, documentId);
        const createdApprovals = [];

        for (const lvl of applicableLevels) {
            const approval = await prismaClient.MA_WF_Approval.create({
                data: {
                    documentTypeId: documentType.id,
                    departmentId: lvl.department.id,
                    amount: workEngine.valueBase ? amount : 0,
                    level: lvl.level.codeValue,
                    clientId,
                    branchId,
                    createdByRole,
                    createdById,
                    createdBy: createdById,
                    workEngineId: workEngine.id,
                    ...(documentTypeName === 'PR' ? { prId: documentId } : {}),
                    ...(documentTypeName === 'PO' ? { poId: documentId } : {}),
                    ...(documentTypeName === 'GSRN' ? { gsrnId: documentId } : {}),
                    ...(documentTypeName === 'ORM' ? { ormId: documentId } : {}),
                    ...(documentTypeName === 'JobSheet' ? { jobSheetId: documentId } : {}),
                    ...(documentTypeName === 'Contract' ? { contractId: documentId } : {}),
                    ...(documentTypeName === 'Vendor' ? { vendorId: documentId } : {}),
                    ...(documentTypeName === 'Trip Expense Request' ? {tripExpenseId: documentId} : {}),
                    ...(documentTypeName === 'Trip' ? {tripId: documentId} : {}),
                    ...(documentTypeName === 'Trip Advance Request' ? {tripAdvanceRequestId: documentId} : {}),
                    ...(documentTypeName === 'RepairOrder' ? {repairOrderId: documentId} : {}),
                    ...(documentTypeName === 'GatePass' ? {gatePassId: documentId} : {}),
                    ...(documentTypeName === 'TyreOrder' ? {orderTyreId: documentId} : {}),
                    ...(documentTypeName === 'MaterialRequest' ? {materialRequestId: documentId} : {}),
                    ...(documentTypeName === 'TripDeal' ? {tripDealId: documentId} : {}),
                    documentName,
                    role: {
                        create: lvl.role.map((role) => ({
                            roleId: role.roleId,
                        })),
                    },
                },
                include: { role: true },
            });

            createdApprovals.push(approval);
        }

        return createdApprovals;
    } catch (err) {
        throw commonErrorHandler(err, 'Approval', 'generateApprovalFlow');
    }
};

module.exports = {
    generateApprovalFlow,
};


