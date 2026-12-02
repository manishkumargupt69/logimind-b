const prisma = require("../../../../shared/prisma/prisma");

function findPrefixType(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "PR" },
    });
}

function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue },
    });
}

function createPr(tx, data) {
    return tx.PRC_PR_Header.create({
        data,
    });
}

function findPrById(tx, id) {
    return tx.PRC_PR_Header.findUnique({
        where: { id },
    });
}

function updatePr(tx, id, data) {
    return tx.PRC_PR_Header.update({
        where: { id },
        data,
    });
}

function findApprovedPrs(where) {
    return prisma.PRC_PR_Header.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
            itemGroup: { select: { id: true, nameCode: true } },
            prDetails: {
                where: {
                    lineStatusId: null,
                },
                select: {
                    item: { select: { id: true, nameCode: true, description: true } },
                    itemSubGroup: { select: { id: true, nameCode: true } },
                    qty: true,
                    uom: true,
                    specifications: true,
                    preferredVendorId: true,
                    estimatedCost: true,
                    totalEstimatedCost: true,
                    justification: true,
                    remarks: true,
                    itemCode: true,
                },
            },
        },
    });
}

function findUniqueItemGroups(where) {
    return prisma.PRC_PR_Header.findMany({
        where,
        distinct: ["itemGroupId"],
        select: {
            itemGroup: {
                select: {
                    id: true,
                    nameCode: true,
                },
            },
        },
    });
}

module.exports = {
    findPrefixType,
    findStatus,
    createPr,
    findPrById,
    updatePr,
    findApprovedPrs,
    findUniqueItemGroups,
};
