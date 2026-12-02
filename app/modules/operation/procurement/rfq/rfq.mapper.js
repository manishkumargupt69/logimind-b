function mapRfqItems(items = []) {
    return {
        create: items.map((item) => ({
            itemSubGroupId: item.itemSubGroupId,
            itemCode: item.itemCode,
            itemId: item.itemId,
            itemDescription: item.itemDescription,
            quantity: item.quantity,
            uom: item.uom,
            specifications: item.specifications,
            expectedDeliveryDate: item.expectedDeliveryDate || null,
            remarks: item.remarks || "",
        })),
    };
}

function mapBidSuppliers(bidId, suppliers = [], statusId) {
    return suppliers.map((supplier) => ({
        bidId,
        vendorId: supplier.vendorId,
        bidSupplierName: supplier.rfqSupplierName || null,
        bidSupplierEmail: supplier.rfqSupplierEmail || null,
        bidSupplierPhone: supplier.rfqSupplierPhone || null,
        interested: false,
        statusId,
    }));
}

function mapPrRfqLinks(prIds = [], rfqId) {
    return prIds.map((prId) => ({ prId, rfqId }));
}

function mapRfqSuppliers(rfqId, suppliers = []) {
    return suppliers.map((supplier) => ({
        RFQId: rfqId,
        vendorId: supplier.vendorId,
        vendorCode: supplier.vendorCode || '',
        vendorName: supplier.vendorName || '',
        vendorAddress: supplier.vendorAddress || '',
        rfqSupplierName: supplier.rfqSupplierName || '',
        rfqSupplierEmail: supplier.rfqSupplierEmail || '',
        rfqSupplierPhone: supplier.rfqSupplierPhone || '',
        rfqSentDate: supplier.rfqSentDate ? new Date(supplier.rfqSentDate) : new Date(),
        interested: supplier.interested || false,
        remark: supplier.remark || null,
    }));
}

function mapSupplierResponses(rfqSupplierId, body) {
    return (body.responseParty || []).map((response) => ({
        rfqSupplierId,
        itemId: response.itemId,
        price: response.price || 0,
        remarks: response.remarks || "",
        uom: response.uom,
        responseBy: body.createdBy,
        responseByID: body.createdById,
    }));
}

module.exports = {
    mapRfqItems,
    mapBidSuppliers,
    mapRfqSuppliers,
    mapPrRfqLinks,
    mapSupplierResponses,
};
