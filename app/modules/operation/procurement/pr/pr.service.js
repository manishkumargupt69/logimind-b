const prService = {};
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const prisma = require("../../../../shared/prisma/prisma");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const prRepository = require("./pr.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const {
    mapPrDetails,
    mapGroupedApprovedPrs,
    mapUniqueItemGroups,
} = require("./pr.mapper");

prService.addPR = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const prefixType = await prRepository.findPrefixType(tx);
            if (!prefixType) {
                throw AppError.notFound("Prefix type for PR not found");
            }

            body.prNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "PR",
                    currentStatus: "Draft",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });

                const submittedStatus = await prRepository.findStatus(tx, "PRStatus", "Submitted");
                if (!submittedStatus) throw AppError.notFound("Submitted status not found");
                body.statusId = submittedStatus.id;
            } else {
                const draftStatus = await prRepository.findStatus(tx, "PRStatus", "Draft");
                if (!draftStatus) throw AppError.notFound("Draft status not found");
                body.statusId = draftStatus.id;
            }

            if (Array.isArray(body.prDetails)) {
                body.prDetails = mapPrDetails(body.prDetails);
            }

            const createdPR = await prRepository.createPr(tx, body);

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "PR",
                    documentDate: new Date(),
                    amount: body.totalAmount || 0,
                    documentId: createdPR.id,
                    clientId: body.clientId,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId,
                    tx,
                });
            }

            return {
                status: "success",
                message: "PR added successfully with approval flow",
                data: {
                    pr: createdPR,
                    approvalLevels: approvalFlow,
                },
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Pr", "addPR");
    }
};

prService.updatePR = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const pr = await prRepository.findPrById(tx, id);

            if (!pr) {
                throw AppError.notFound("PR not found");
            }

            const finalStatus = await CommonUtility.getFinalStatusId(
                tx,
                pr.statusId,
                body.submit,
                body.statusId,
                { allowedUpdateInApproval: true, codeType: "PRStatus" },
            );

            if (finalStatus && finalStatus !== pr.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "PR",
                    currentStatus: pr.statusId,
                    nextStatus: finalStatus,
                    clientId: pr.clientId,
                    companyId: body.companyId || pr.companyId,
                    tx,
                });
            }

            if (body.clientId !== pr.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            if (Array.isArray(body.prDetails)) {
                body.prDetails = {
                    deleteMany: {},
                    ...mapPrDetails(body.prDetails),
                };
            }

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "PR",
                    documentDate: new Date(),
                    amount: body.totalAmount || 0,
                    documentId: id,
                    clientId: pr.clientId,
                    createdById: pr.createdById,
                    createdByRole: pr.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId || pr.branchId,
                    tx,
                });
            }

            const updatePR = await prRepository.updatePr(tx, id, { ...body, statusId: finalStatus });

            return {
                message: "PR updated successfully",
                data: {
                    pr: updatePR,
                    approvalLevels: approvalFlow,
                },
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Pr", "updatePR");
    }
};

prService.fetchApprovedPRs = async (filters = {}) => {
    try {
        const approvedStatus = await prRepository.findStatus(prisma, "PRStatus", "Approved");
        const partialRfqStatus = await prRepository.findStatus(prisma, "PRStatus", "Partially RFQ Created");

        if (!approvedStatus || !partialRfqStatus) {
            throw AppError.notFound("Required PR statuses not found");
        }

        const approvedPRs = await prRepository.findApprovedPrs({
            statusId: { in: [approvedStatus.id, partialRfqStatus.id] },
            ...filters,
            prDetails: {
                some: {
                    lineStatusId: null,
                },
            },
        });

        return {
            status: "success",
            data: mapGroupedApprovedPrs(approvedPRs),
        };
    } catch (err) {
        throw commonHandler(err, "Procurement_Pr", "fetchApprovedPRs");
    }
};

prService.UniqueItemGroup = async (filters = {}) => {
    try {
        const approvedStatus = await prRepository.findStatus(prisma, "PRStatus", "Approved");
        const partialRfqStatus = await prRepository.findStatus(prisma, "PRStatus", "Partially RFQ Created");

        if (!approvedStatus || !partialRfqStatus) {
            throw AppError.notFound("Required PR statuses not found");
        }

        const uniqueItemGroups = await prRepository.findUniqueItemGroups({
            statusId: { in: [approvedStatus.id, partialRfqStatus.id] },
            itemGroupId: { not: null },
            ...filters,
        });

        return {
            status: "success",
            data: mapUniqueItemGroups(uniqueItemGroups),
        };
    } catch (err) {
        throw commonHandler(err, "Procurement_Pr", "fetchApprovedUniqueItemGroups");
    }
};

prService.getProcurementFlowCount = async (filters = {}) => {
    try {
        const prWhere = {};

        if (filters.clientId !== undefined && filters.clientId !== null) {
            prWhere.clientId = Number(filters.clientId);
        }
        if (filters.companyId) {
            prWhere.companyId = filters.companyId;
        }
        if (filters.branchId) {
            prWhere.branchId = filters.branchId;
        }
        if (filters.prId || filters.id) {
            prWhere.id = filters.prId || filters.id;
        }
        if (filters.prNumber) {
            prWhere.prNumber = filters.prNumber;
        }

        const start = filters.startDate || filters.fromDate;
        const end = filters.endDate || filters.toDate;
        if (start || end) {
            prWhere.prDate = {};
            if (start) prWhere.prDate.gte = new Date(start);
            if (end) prWhere.prDate.lte = new Date(end);
        }

        const rfqWhere = {
            prRfqLinks: {
                some: {
                    pr: prWhere,
                },
            },
        };
        if (prWhere.clientId) rfqWhere.clientId = prWhere.clientId;
        if (prWhere.companyId) rfqWhere.companyId = prWhere.companyId;

        const poWhere = {
            rfq: {
                prRfqLinks: {
                    some: {
                        pr: prWhere,
                    },
                },
            },
        };
        if (prWhere.clientId) poWhere.clientId = prWhere.clientId;
        if (prWhere.companyId) poWhere.companyId = prWhere.companyId;

        const gsrnWhere = {
            po: {
                rfq: {
                    prRfqLinks: {
                        some: {
                            pr: prWhere,
                        },
                    },
                },
            },
        };
        if (prWhere.clientId) gsrnWhere.clientId = prWhere.clientId;
        if (prWhere.companyId) gsrnWhere.companyId = prWhere.companyId;

        const [prCount, rfqCount, poCount, gsrnCount] = await Promise.all([
            prisma.PRC_PR_Header.count({ where: prWhere }),
            prisma.PRC_RFQ_Header.count({ where: rfqWhere }),
            prisma.PRC_PO_Header.count({ where: poWhere }),
            prisma.PRC_GSRN_Header.count({ where: gsrnWhere }),
        ]);

        return {
            prCount,
            rfqCount,
            poCount,
            gsrnCount,
        };
    } catch (err) {
        throw commonHandler(err, "Procurement_Pr", "getProcurementFlowCount");
    }
};

module.exports = prService;

