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

function buildGcData(istn, user, gcNumber, gcTypeId, customer, consignorShipPoint, consigneeShipPoint, extra = {}) {
    return {
        gcNumber,
        gcDate: new Date(),
        gcTypeId,
        gcStatusId: istn.statusId,
        remarks: `Auto-generated from ISTN: ${istn.stnNo}`,
        clientId: istn.clientId,
        companyId: istn.companyId,
        createdBy: user?.name || istn.createdBy,
        createdById: user?.id || istn.createdById,
        createdByRole: user?.role || istn.createdByRole,
        bookingBranchId: istn.fromLocationId,
        servingBranchId: istn.fromLocationId,
        deliveryBranchId: istn.toLocationId,
        customerId: customer ? customer.id : null,
        customerName: customer ? customer.nameCode : "INTERNAL",
        customerCode: customer ? customer.code : "INTERNAL",
        consignorId: consignorShipPoint.id,
        consignorName: consignorShipPoint.name,
        consignorCode: consignorShipPoint.code,
        consignorMobile: consignorShipPoint.contactPhone,
        consignorEmail: consignorShipPoint.contactEmail,
        consignorAddress: consignorShipPoint.address1,
        consigneeId: consigneeShipPoint.id,
        consigneeName: consigneeShipPoint.name,
        consigneeCode: consigneeShipPoint.code,
        consigneeMobile: consigneeShipPoint.contactPhone,
        consigneeEmail: consigneeShipPoint.contactEmail,
        consigneeAddress: consigneeShipPoint.address1,
        rdd: new Date(),
        pickupDateTime: new Date(),
        source: istn.source || "WEB",
        ...(extra.serviceNetworkId ? { serviceNetworkId: extra.serviceNetworkId } : {}),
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
};
