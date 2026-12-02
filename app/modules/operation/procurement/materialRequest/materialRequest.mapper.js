function mapMrDetails(details) {
    return {
        create: details.map((detail) => ({
            itemId: detail.itemId,
            itemName: detail.itemName,
            itemDescription: detail.itemDescription,
            itemGroupId: detail.itemGroupId,
            itemSubGroupId: detail.itemSubGroupId,
            requestedQty: Number(detail.requestedQty) || 0,
            approvedQty: Number(detail.approvedQty) || 0,
            issuedQty: Number(detail.issuedQty) || 0,
            consumedQty: Number(detail.consumedQty) || 0,
            returnedQty: Number(detail.returnedQty) || 0,
            stockStatusId: detail.stockStatusId,
            inventoryStatusId: detail.inventoryStatusId,
            uom: detail.uom,
            remarks: detail.remarks,
            needDate: detail.needDate,
        })),
    };
}

function calculateMrTotals(details = []) {
    return details.reduce((acc, d) => ({
        totalRequestedQty: acc.totalRequestedQty + (Number(d.requestedQty) || 0),
        totalApprovedQty: acc.totalApprovedQty + (Number(d.approvedQty) || 0),
        totalIssuedQty: acc.totalIssuedQty + (Number(d.issuedQty) || 0),
        totalConsumedQty: acc.totalConsumedQty + (Number(d.consumedQty) || 0),
        totalReturnedQty: acc.totalReturnedQty + (Number(d.returnedQty) || 0),
    }), {
        totalRequestedQty: 0,
        totalApprovedQty: 0,
        totalIssuedQty: 0,
        totalConsumedQty: 0,
        totalReturnedQty: 0,
    });
}

module.exports = {
    mapMrDetails,
    calculateMrTotals,
};