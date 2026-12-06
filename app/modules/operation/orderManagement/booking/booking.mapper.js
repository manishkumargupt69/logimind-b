function buildGcCreateData(booking, gcNumber, gcTypeId, gcStatusId) {
    return {
        gcNumber,
        gcTypeId,
        gcStatusId,
        bookingId: booking.id,
        dropByConsignor: booking.dropByConsignor ?? false,
        pickupByConsignee: booking.pickupByConsignee ?? false,
        source: booking.source ? String(booking.source).trim().toUpperCase() : null,
        transportServiceTypeId: booking.transportServiceTypeId,
        customerId: booking.customerId,
        billingPartyId: booking.billingPartyId,
        customerCode: booking.customerCode,
        customerName: booking.customerName,
        consignorId: booking.consignorId,
        consignorName: booking.consignorName,
        consignorCode: booking.consignorCode,
        consignorMobile: booking.consignorMobile,
        consignorEmail: booking.consignorEmail,
        consignorAddress: booking.consignorAddress,
        consigneeId: booking.consigneeId,
        consigneeName: booking.consigneeName,
        consigneeCode: booking.consigneeCode,
        consigneeMobile: booking.consigneeMobile,
        consigneeEmail: booking.consigneeEmail,
        consigneeAddress: booking.consigneeAddress,
        rdd: booking.rdd,
        edd: booking.edd,
        pickupDateTime: booking.pickupDateTime,
        serviceNetworkId: booking.serviceNetworkId,
        riskCoverId: booking.riskCoverId,
        riskCoverAmount: booking.riskCoverAmount,
        vehicleTypeId: booking.vehicleTypeId,
        bookingBranchId: booking.bookingBranchId,
        servingBranchId: booking.servingBranchId,
        deliveryBranchId: booking.deliveryBranchId,
        customerContractId: booking.customerContractId,
        remarks: "Auto-generated from Booking",
        clientId: booking.clientId,
        companyId: booking.companyId,
        createdBy: booking.createdBy,
        createdById: booking.createdById,
        createdByRole: booking.createdByRole,
        loadWeight: booking.loadWeight ?? booking.totalWeight ?? 0,
        loadWeightUom: booking.loadWeightUom ?? booking.weightUom ?? null,
        totalWeight: booking.totalWeight ?? booking.loadWeight ?? 0,
        totalVolume: booking.totalVolume || 0,
        totalPackages: booking.totalPackages || 0,
        totalDistance : booking.totalDistance || 0,
    };
}

function buildHubInventoryHeader(booking, gc) {
    return {
        docType: "GC",
        docNumber: gc.gcNumber,
        gcId: gc.id,
        branchId: booking.bookingBranchId,
        nextLocationId: booking.deliveryBranchId,
        scan: false,
        status: "received",
        receiptDate: new Date(),
        clientId: booking.clientId || null,
        companyId: booking.companyId || null,
        // Source / Destination
        sourceBranchId: booking.servingBranchId || null,
        sourceBranchName: booking.sourceBranchName || null,
        destinationBranchId: booking.deliveryBranchId || null,
        destinationBranchName: booking.destinationBranchName || null,
        // Customer
        customerId: booking.customerId || null,
        customerName: booking.customerName || null,
        customerCode: booking.customerCode || null,
        // Consignor
        consignorId: booking.consignorId || null,
        consignorName: booking.consignorName || null,
        consignorMobile: booking.consignorMobile || null,
        consignorEmail: booking.consignorEmail || null,
        consignorAddress: booking.consignorAddress || null,
        // Consignee
        consigneeId: booking.consigneeId || null,
        consigneeName: booking.consigneeName || null,
        consigneeMobile: booking.consigneeMobile || null,
        consigneeEmail: booking.consigneeEmail || null,
        consigneeAddress: booking.consigneeAddress || null,
        // Totals
        totalPackages: booking.totalPackages || null,
        totalWeight: booking.totalWeight || null,
        totalVolume: booking.totalVolume || null,
        // Audit
        createdBy: booking.createdBy || null,
        createdById: booking.createdById || null,
        createdByRole: booking.createdByRole || null,
    };
}

function buildHubInventoryDetail(hubInvId, article) {
    return {
        hubCNInvId: hubInvId,
        packageNumber: article.ghuSrNo || article.ghuCode || article.id,
        weight: article.weight || 0,
        volume: article.volume || 0,
        scan: false,
        activityType: "receipt",
        remarks: "Auto received",
    };
}

module.exports = {
    buildGcCreateData,
    buildHubInventoryHeader,
    buildHubInventoryDetail,
};
