function findDuplicates(values = []) {
    const seen = new Set();
    const dup = new Set();
    for (const value of values) {
        if (seen.has(value)) dup.add(value);
        else seen.add(value);
    }
    return [...dup];
}

function prepareIstnLines(lines = []) {
    return lines.map((line) => ({
        itemId: line.itemId,
        itemSubGroupId: line.itemSubGroupId,
        requestedQty: line.requestedQty,
        availableQty: line.requestedQty,
        uom: line.uom,
        stockStatusId: line.stockStatusId,
        inventoryStatusId : line.inventoryStatusId,
        remarks: line.remarks,
    }));
}

function buildIstnSerialRows(transferId, lines, bodyLines = []) {
    const allSerialData = [];

    for (const [index, line] of bodyLines.entries()) {
        if (Array.isArray(line.serialNo) && line.serialNo.length) {
            const lineId = lines[index].id;
            const serialBatch = line.serialNo.map((serialNo) => ({
                internalStockTransferId: transferId,
                internalStockLineId: lineId,
                itemId: line.itemId,
                serialNo,
            }));
            allSerialData.push(...serialBatch);
        }
    }

    return allSerialData;
}

function formatShipPointAddress(shipPoint) {
    if (!shipPoint) return null;
    return [shipPoint.address1, shipPoint.address2].filter(Boolean).join(", ") || null;
}

function buildGcData(istn, user, gcNumber, gcTypeId, customer, consignorShipPoint, consigneeShipPoint, extra = {}) {
    return {
        gcNumber,
        gcDate: new Date(),
        gcTypeId,
        gcStatusId: extra.gcStatusId,
        submit: Boolean(extra.submit),
        remarks: `Auto-generated from ISTN: ${istn.stnNo}`,
        clientId: istn.clientId,
        companyId: istn.companyId,
        createdBy: user?.name || istn.createdBy,
        createdById: user?.id || istn.createdById,
        createdByRole: user?.role || istn.createdByRole,
        bookingBranchId: istn.branchId,
        servingBranchId: consignorShipPoint.branchId,
        deliveryBranchId: consigneeShipPoint.branchId,
        customerId: customer.id,
        customerName: customer.nameCode || customer.name,
        customerCode: customer.code,
        billingPartyId: extra.billingPartyId,
        customerContractId: extra.customerContractId,
        transportServiceTypeId: extra.transportServiceTypeId,
        riskCoverId: extra.riskCoverId,
        dropByConsignor: true,
        pickupByConsignee: true,
        consignorId: consignorShipPoint.id,
        consignorName: consignorShipPoint.name,
        consignorCode: consignorShipPoint.code,
        consignorMobile: consignorShipPoint.contactPhone,
        consignorEmail: consignorShipPoint.contactEmail,
        consignorAddress: formatShipPointAddress(consignorShipPoint),
        consigneeId: consigneeShipPoint.id,
        consigneeName: consigneeShipPoint.name,
        consigneeCode: consigneeShipPoint.code,
        consigneeMobile: consigneeShipPoint.contactPhone,
        consigneeEmail: consigneeShipPoint.contactEmail,
        consigneeAddress: formatShipPointAddress(consigneeShipPoint),
        rdd: new Date(),
        pickupDateTime: new Date(),
        source: istn.source || "WEB",
        serviceNetworkId: extra.serviceNetworkId,
    };
}

function buildGcShipmentDetail({
    gcId,
    ghu,
    item,
    matchedMaterial,
    quantity,
    ghuDescription = null,
    ghuSrNo = null,
    totalPackages = 1,
}) {
    const qty = Number(quantity || 0);
    const unitWeight = Number(item?.weightKg || 0);
    const unitVolume = Number(item?.volume || 0);
    const totalWeight = Number((unitWeight * qty).toFixed(3));
    const totalVolume = Number((unitVolume * qty).toFixed(3));
    const goodsValue = Number((Number(item?.purchasePrice || 0) * qty).toFixed(2));

    return {
        payload: {
            gcId,
            ghuid: ghu.id,
            ghuCode: ghu.code,
            ghuName: ghu.nameCode || ghu.description || ghu.code,
            ghuDescription: ghuDescription || ghu.description || null,
            ghuSrNo,
            materialId: matchedMaterial?.id || null,
            materialGroup:
                item?.itemName ||
                matchedMaterial?.materialGroup?.codeValue ||
                item?.itemGroup?.itemGroupName ||
                null,
            quantity: Math.round(qty),
            weight: unitWeight,
            totalWeight,
            totalVolume,
            weightUom: item?.weightuom || null,
            volumeUom: item?.volumeUom || null,
            hsnCode: item?.hsnSacCode?.hsnSacCode || null,
            totalPackages,
            goodsValue,
            isHazardous: false,
        },
        totalWeight,
        totalVolume,
    };
}

function buildIstnDispatchSerialRows(transferId, payloadLines = [], istnLines = []) {
    const allSerialData = [];
    for (const line of payloadLines) {
        if (Array.isArray(line.serialNo) && line.serialNo.length) {
            const istnLine = istnLines.find((l) => l.id === line.id) || {};
            const itemId = line.itemId || istnLine.itemId;
            const serialBatch = line.serialNo.map((serialNo) => ({
                internalStockTransferId: transferId,
                internalStockLineId: line.id,
                itemId,
                serialNo,
            }));
            allSerialData.push(...serialBatch);
        }
    }
    return allSerialData;
}

function buildIstnReceiveSerialRows(transferId, payloadLines = [], istnLines = []) {
    const allSerialData = [];
    for (const line of payloadLines) {
        if (Array.isArray(line.serialNo) && line.serialNo.length) {
            const istnLine = istnLines.find((l) => l.id === line.id) || {};
            const itemId = line.itemId || istnLine.itemId;
            const serialBatch = line.serialNo.map((serialNo) => ({
                internalStockTransferId: transferId,
                internalStockLineId: line.id,
                itemId,
                serialNo,
            }));
            allSerialData.push(...serialBatch);
        }
    }
    return allSerialData;
}

module.exports = {
    findDuplicates,
    prepareIstnLines,
    buildIstnSerialRows,
    buildIstnDispatchSerialRows,
    buildIstnReceiveSerialRows,
    buildGcData,
    buildGcShipmentDetail,
};
