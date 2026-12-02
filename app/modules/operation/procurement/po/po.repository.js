function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue },
    });
}

function findPrefixType(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "PO" },
    });
}

function createPo(tx, data) {
    return tx.PRC_PO_Header.create({
        data,
    });
}

function updateRfqDetailVendor(tx, rfqId, itemId, vendorId) {
    return tx.PRC_RFQ_Detail.updateMany({
        where: {
            rfqId,
            itemId,
        },
        data: {
            vendorId,
        },
    });
}

function findPoById(tx, id) {
    return tx.PRC_PO_Header.findUnique({
        where: { id },
    });
}

function updatePo(tx, id, data) {
    return tx.PRC_PO_Header.update({
        where: { id },
        data,
    });
}

module.exports = {
    findStatus,
    findPrefixType,
    createPo,
    updateRfqDetailVendor,
    findPoById,
    updatePo,
};
