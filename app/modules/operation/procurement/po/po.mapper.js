function groupByVendor(details = []) {
    return details.reduce((acc, item) => {
        if (!acc[item.vendorId]) {
            acc[item.vendorId] = [];
        }
        acc[item.vendorId].push(item);
        return acc;
    }, {});
}

function calculatePoAmount(items = []) {
    return items.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0);
}

function mapPoDetail(item, lineStatusId) {
    return {
        srNumber: item.srNumber,
        itemSubGroupId: item.itemSubGroupId,
        itemId: item.itemId,
        itemCode: item.itemCode,
        itemName: item.itemName,
        hsnCode: item.hsnCode,
        orderedQuantity: item.orderedQuantity,
        make: item.make || null,
        Uom: item.Uom,
        unitRate: item.unitRate,
        amountWithoutTax: item.amountWithoutTax,
        igst: item.igst || 0,
        cgst: item.cgst || 0,
        sgst: item.sgst || 0,
        taxRate: item.taxRate || 0,
        totalAmount: item.totalAmount || 0,
        lineStatusId,
        receivedQuantity: 0,
        balanceQuantity: item.orderedQuantity,
    };
}

function mapPoDetailsCreate(details, lineStatusId) {
    return {
        create: (details || []).map((item) => mapPoDetail(item, lineStatusId)),
    };
}

function mapPoDetailsUpdate(details) {
    return {
        deleteMany: {},
        create: (details || []).map((item) => ({
            ...mapPoDetail(item, item.lineStatusId),
            make: item.make,
        })),
    };
}

module.exports = {
    groupByVendor,
    calculatePoAmount,
    mapPoDetailsCreate,
    mapPoDetailsUpdate,
};
