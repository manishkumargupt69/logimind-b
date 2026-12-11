function buildAutoBookingData(gcBody, bookingNo, statusId) {
    return {
        bookingNo,
        brStatusId: statusId,
        submit: Boolean(gcBody.submit),
        riskCoverId: gcBody.riskCoverId,
        dropByConsignor: true,
        pickupByConsignee: Boolean(gcBody.pickupByConsignee),
        brDateTime: gcBody.gcDate,
        customerId: gcBody.customerId,
        billingPartyId: gcBody.billingPartyId,
        customerName: gcBody.customerName,
        customerCode: gcBody.customerCode,
        consignorId: gcBody.consignorId,
        consignorName: gcBody.consignorName,
        consignorCode: gcBody.consignorCode,
        consignorMobile: gcBody.consignorMobile,
        consignorEmail: gcBody.consignorEmail,
        consignorAddress: gcBody.consignorAddress,
        consigneeId: gcBody.consigneeId,
        consigneeName: gcBody.consigneeName,
        consigneeCode: gcBody.consigneeCode,
        consigneeMobile: gcBody.consigneeMobile,
        consigneeEmail: gcBody.consigneeEmail,
        consigneeAddress: gcBody.consigneeAddress,
        rdd: gcBody.rdd || gcBody.edd || gcBody.gcDate || new Date(),
        edd: gcBody.edd || gcBody.rdd || gcBody.gcDate || new Date(),
        pickupDateTime: gcBody.pickupDateTime || gcBody.gcDate || new Date(),
        transportServiceTypeId: gcBody.transportServiceTypeId,
        vehicleTypeId: gcBody.vehicleTypeId || null,
        customerContractId: gcBody.customerContractId,
        bookingBranchId: gcBody.bookingBranchId,
        servingBranchId: gcBody.servingBranchId,
        deliveryBranchId: gcBody.deliveryBranchId,
        clientId: gcBody.clientId,
        companyId: gcBody.companyId,
        createdBy: gcBody.createdBy,
        createdById: gcBody.createdById,
        createdByRole: gcBody.createdByRole,
        serviceNetworkId: gcBody.serviceNetworkId,
        loadWeight: gcBody.loadWeight ?? gcBody.totalWeight ?? 0,
        loadWeightUom: "Ton",
        totalWeight: gcBody.totalWeight ?? gcBody.loadWeight ?? 0,
        totalVolume: gcBody.totalVolume || 0,
        totalPackages: gcBody.totalPackages || 0,
        source: gcBody.source || "WEB",
    };
}

function mapGcStatusCounts(grouped, statuses) {
    return grouped.map((group) => {
        const status = statuses.find((row) => row.id === group.gcStatusId);
        return {
            statusId: group.gcStatusId,
            statusName: status?.codeValue || null,
            count: group._count._all,
        };
    });
}

function buildCnInvData(existing, options = {}) {
    const { isDropByConsignor = false, tripNumber = null, branchId = null } = options;
    const hubBranchId = branchId || (isDropByConsignor
        ? (existing.booking?.bookingBranchId || existing.bookingBranchId || existing.servingBranchId)
        : existing.servingBranchId);
    return {
        docType: "GC",
        gcId: existing.id,
        docNumber: existing.gcNumber,
        branchId: hubBranchId,
        status: "received",
        receiptDate: new Date(),
        nextLocationId: existing.deliveryBranchId,
        damage: false,
        receiveByDocType: tripNumber ? "TRIP" : (isDropByConsignor ? "BOOKING" : null),
        receiveByDocNumber: tripNumber || null,
        clientId: existing.clientId || null,
        companyId: existing.companyId || null,
        // Source / Destination
        sourceBranchId: existing.servingBranchId || null,
        sourceBranchName: existing.servingBranch?.branchName || null,
        destinationBranchId: existing.deliveryBranchId || null,
        destinationBranchName: existing.deliveryBranch?.branchName || null,
        // Customer
        customerId: existing.customerId || null,
        customerName: existing.customerName || null,
        customerCode: existing.customerCode || null,
        // Consignor
        consignorId: existing.consignorId || null,
        consignorName: existing.consignorName || null,
        consignorMobile: existing.consignorMobile || null,
        consignorEmail: existing.consignorEmail || null,
        consignorAddress: existing.consignorAddress || null,
        // Consignee
        consigneeId: existing.consigneeId || null,
        consigneeName: existing.consigneeName || null,
        consigneeMobile: existing.consigneeMobile || null,
        consigneeEmail: existing.consigneeEmail || null,
        consigneeAddress: existing.consigneeAddress || null,
        // Totals
        totalPackages: existing.totalPackages || null,
        totalWeight: existing.totalWeight || null,
        totalVolume: existing.totalVolume || null,
        // Audit
        createdBy: existing.createdBy || null,
        createdById: existing.createdById || null,
        createdByRole: existing.createdByRole || null,
        transactions: {
            create: (existing.shipmentDetails || []).flatMap((shipment) => {
                const labelSerials = Array.isArray(shipment.labelSerials)
                    ? shipment.labelSerials.map((ls) => ls?.serialNo && String(ls.serialNo).trim()).filter(Boolean)
                    : [];
                const pkgNumbers = labelSerials.length > 0
                    ? labelSerials
                    : [shipment.ghuSrNo || shipment.ghuCode || shipment.id];
                const unitWeight = Math.round((Number(shipment.totalWeight ?? shipment.weight ?? 0) / pkgNumbers.length) * 1000) / 1000;
                const unitVolume = Math.round((Number(shipment.totalVolume ?? 0) / pkgNumbers.length) * 1000) / 1000;

                return pkgNumbers.map((packageNumber) => ({
                    packageNumber,
                    weight: unitWeight,
                    volume: unitVolume,
                    activityType: "receipt",
                    remarks: shipment.ghuDescription,
                }));
            }),
        },
    };
}

module.exports = {
    buildAutoBookingData,
    mapGcStatusCounts,
    buildCnInvData,
};
