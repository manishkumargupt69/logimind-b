function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue },
    });
}

function findStatusByCodeValue(tx, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeValue },
    });
}

function findPrefixType(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "RFQ" },
    });
}

function createRfq(tx, data) {
    return tx.PRC_RFQ_Header.create({
        data,
    });
}

function updateRfq(tx, id, data) {
    return tx.PRC_RFQ_Header.update({
        where: { id },
        data,
    });
}

function findRfqById(tx, id) {
    return tx.PRC_RFQ_Header.findUnique({
        where: { id },
    });
}

function findRfqWithSuppliers(tx, id) {
    return tx.PRC_RFQ_Header.findUnique({
        where: { id },
        include: { rfqSupplier: true },
    });
}

function createBidHeader(tx, data) {
    return tx.OPS_BID_Header.create({
        data,
    });
}

function createBidSuppliers(tx, data) {
    return tx.OPS_BID_Supplier.createMany({
        data,
    });
}

function deleteBidSuppliers(tx, bidId) {
    return tx.OPS_BID_Supplier.deleteMany({
        where: { bidId },
    });
}

function deleteBidHeader(tx, bidId) {
    return tx.OPS_BID_Header.delete({
        where: { id: bidId },
    });
}

function updatePrDetailsStatus(tx, prIds, itemId, lineStatusId) {
    return tx.PRC_PR_Detail.updateMany({
        where: {
            prId: { in: prIds },
            itemId,
        },
        data: { lineStatusId },
    });
}

function createPrRfqLinks(tx, data) {
    return tx.PRC_PR_Rfq_Link.createMany({
        data,
        skipDuplicates: true,
    });
}

function countPrDetails(tx, prId) {
    return tx.PRC_PR_Detail.count({ where: { prId } });
}

function countPrDetailsByStatus(tx, prId, lineStatusId) {
    return tx.PRC_PR_Detail.count({
        where: { prId, lineStatusId },
    });
}

function updatePrHeader(tx, prId, statusId) {
    return tx.PRC_PR_Header.update({
        where: { id: prId },
        data: { statusId },
    });
}

function createRfqSuppliers(tx, data) {
    return tx.PRC_RFQ_Supplier.createMany({ data, skipDuplicates: true });
}

function deleteRfqSuppliers(tx, rfqId) {
    return tx.PRC_RFQ_Supplier.deleteMany({ where: { RFQId: rfqId } });
}

function updateRfqSupplier(tx, id, data) {
    return tx.PRC_RFQ_Supplier.update({
        where: { id },
        data,
    });
}

function deleteSupplierResponses(tx, rfqSupplierId) {
    return tx.PRC_RFQ_Supplier_Response.deleteMany({
        where: { rfqSupplierId },
    });
}

function createSupplierResponses(tx, data) {
    return tx.PRC_RFQ_Supplier_Response.createMany({
        data,
    });
}

function findResponsesForRanking(tx, rfqId, itemId) {
    return tx.PRC_RFQ_Supplier_Response.findMany({
        where: {
            itemId,
            rfqSupplier: {
                RFQId: rfqId,
            },
        },
        select: {
            id: true,
            price: true,
        },
        orderBy: { price: "asc" },
    });
}

function updateSupplierResponseRanking(tx, id, data) {
    return tx.PRC_RFQ_Supplier_Response.update({
        where: { id },
        data,
    });
}

function findPrById(tx, id) {
    return tx.PRC_PR_Header.findUnique({
        where: { id },
        select: {
            requiredBranchId: true,
        },
    });
}

module.exports = {
    findStatus,
    findStatusByCodeValue,
    findPrefixType,
    createRfq,
    updateRfq,
    findRfqById,
    findRfqWithSuppliers,
    createBidHeader,
    createBidSuppliers,
    deleteBidSuppliers,
    deleteBidHeader,
    updatePrDetailsStatus,
    createPrRfqLinks,
    countPrDetails,
    countPrDetailsByStatus,
    updatePrHeader,
    createRfqSuppliers,
    deleteRfqSuppliers,
    updateRfqSupplier,
    deleteSupplierResponses,
    createSupplierResponses,
    findResponsesForRanking,
    updateSupplierResponseRanking,
    findPrById,
};
