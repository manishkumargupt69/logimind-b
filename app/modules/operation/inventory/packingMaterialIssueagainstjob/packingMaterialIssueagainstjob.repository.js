const prisma = require("../../../../shared/prisma/prisma");

const HEADER_INCLUDE = {
    details: {
        orderBy: { lineNo: "asc" },
    },
};

const getDb = (tx) => tx || prisma;

const findBookingForPackingIssue = (tx, bookingRequestId) => getDb(tx).OM_BR_Header.findUnique({
    where: { id: bookingRequestId },
    include: {
        bookingBranch: {
            select: { id: true, branchName: true, branchCode: true, branchAddress1: true, branchAddress2: true },
        },
        servingBranch: {
            select: { id: true, branchName: true, branchCode: true, branchAddress1: true, branchAddress2: true },
        },
        instructions: {
            select: { instructionName: true, instructionType: true, description: true },
        },
        articles: {
            where: { packingRequired: true },
            include: {
                article: {
                    include: {
                        packingMaterials: {
                            include: {
                                item: {
                                    include: {
                                        itemType: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
});

const findBookingJob = (tx, { bookingRequestId, bookingJobId }) => getDb(tx).OPS_BR_Job.findFirst({
    where: {
        bookingRequestId,
        ...(bookingJobId ? { id: bookingJobId } : {}),
        ...(bookingJobId ? {} : { jobName: "Issue Packing Material" }),
    },
    orderBy: { sequence: "asc" },
});

const countIssuesForBooking = (tx, { bookingRequestId, clientId, companyId }) => (
    getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Header.count({
        where: {
            bookingRequestId,
            clientId,
            companyId,
            deleted: false,
        },
    })
);

const findIssueById = (tx, id) => getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Header.findFirst({
    where: { id, deleted: false },
    include: HEADER_INCLUDE,
});

const findIssueByBooking = (tx, { bookingRequestId, clientId, companyId }) => (
    getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Header.findFirst({
        where: {
            bookingRequestId,
            clientId,
            companyId,
            deleted: false,
            reissueOfId: null,
        },
        include: HEADER_INCLUDE,
        orderBy: { createdAt: "desc" },
    })
);

const createIssue = (tx, data) => getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Header.create({
    data,
    include: HEADER_INCLUDE,
});

const updateIssue = (tx, id, data) => getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Header.update({
    where: { id },
    data,
    include: HEADER_INCLUDE,
});

const deleteIssueDetails = (tx, packingMaterialIssueId) => (
    getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Detail.deleteMany({
        where: { packingMaterialIssueId },
    })
);

const createIssueDetails = (tx, details) => getDb(tx).OPS_INV_Packing_Material_Issue_Against_Job_Detail.createMany({
    data: details,
});

const sumStockByItem = (tx, { itemIds, locationId, clientId, companyId }) => (
    getDb(tx).INV_OnHand_Header.groupBy({
        by: ["itemId"],
        where: {
            itemId: { in: itemIds },
            ...(locationId ? { locationId } : {}),
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        _sum: { stockQty: true },
    })
);

const searchIssues = ({ where, skip, take, orderBy }) => prisma.OPS_INV_Packing_Material_Issue_Against_Job_Header.findMany({
    where,
    skip,
    take,
    orderBy,
    include: HEADER_INCLUDE,
});

const countIssues = (where) => prisma.OPS_INV_Packing_Material_Issue_Against_Job_Header.count({ where });

module.exports = {
    findBookingForPackingIssue,
    findBookingJob,
    countIssuesForBooking,
    findIssueById,
    findIssueByBooking,
    createIssue,
    updateIssue,
    deleteIssueDetails,
    createIssueDetails,
    sumStockByItem,
    searchIssues,
    countIssues,
};
