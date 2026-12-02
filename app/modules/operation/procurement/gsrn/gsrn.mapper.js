function prepareGsrnDetails(details) {
    return details?.map((detail, index) => {
        const gsrnQty  = Number(detail.gsrnQty)  || 0;
        const gsrnRate = Number(detail.gsrnRate) || 0;
        const igst     = Number(detail.igst)     || 0;
        const cgst     = Number(detail.cgst)     || 0;
        const sgst     = Number(detail.sgst)     || 0;

        const amountWithoutTax = Number(detail.amountWithoutTax) > 0
            ? Number(detail.amountWithoutTax)
            : gsrnQty * gsrnRate;

        const amount = Number(detail.amount) > 0
            ? Number(detail.amount)
            : amountWithoutTax + igst + cgst + sgst;

        return {
            srNo: detail.srNo || (index + 1),
            itemSubGroupId: detail.itemSubGroupId,
            itemId: detail.itemId,
            itemCode: detail.itemCode,
            itemDescription: detail.itemDescription,
            poQuantity: detail.poQuantity,
            poUom: detail.poUom,
            receivedQty: detail.receivedQty,
            balanceQty: detail.balanceQty,
            gsrnQty,
            gsrnUom: detail.gsrnUom,
            tyreId: detail.tyreId || null,
            claimAmount: detail.claimAmount || 0,
            gsrnRate,
            amountWithoutTax,
            igst,
            cgst,
            sgst,
            amount,
            itemStatusId: detail.itemStatusId,
            invStatusId: detail.invStatusId,
            remarks: detail.remarks,
            make: detail.make,
        };
    });
}

function buildGsrnSerialRows(gsrnId, gsrnDetails, bodyDetails) {
    const allSerialData = [];

    for (const [index, detail] of bodyDetails.entries()) {
        if (Array.isArray(detail.serialNo) && detail.serialNo.length) {
            const gsrnDetailId = gsrnDetails[index].id;
            const serialBatch = detail.serialNo.map((serialNo) => ({
                gsrnId,
                gsrnDetailId,
                itemId: detail.itemId,
                serialNo,
            }));
            allSerialData.push(...serialBatch);
        }
    }

    return allSerialData;
}

function calculateTotalAmount(details = []) {
    return details.reduce((sum, detail) => sum + (detail.amount || 0), 0);
}

function buildInventoryDetailRow(transactionId, detail) {
    return {
        transactionId,
        itemSubGroupId: detail.itemSubGroupId,
        itemId: detail.itemId,
        itemCode: detail.itemCode,
        qty: detail.gsrnQty,
        uom: detail.gsrnUom,
        inventoryStatusId: detail.invStatusId,
        stockStatusId: detail.itemStatusId,
    };
}

function buildGsrnLotRow(gsrnId, gsrnNumber, detail, index) {
    const srNo = detail.srNo || (index !== undefined ? index + 1 : 1);
    return {
        gsrnId,
        itemId: detail.itemId,
        lotNo: `LOT-${gsrnNumber}-${srNo}`,
        qty: detail.gsrnQty,
        uom: detail.gsrnUom,
        rate: detail.gsrnRate,
    };
}

function buildTransactionLotRow(transactionId, gsrnNumber, detail, index) {
    const srNo = detail.srNo || (index !== undefined ? index + 1 : 1);
    return {
        transactionId,
        itemId: detail.itemId,
        lotNum: `LOT-${gsrnNumber}-${srNo}`,
        qty: detail.gsrnQty,
        rate: detail.gsrnRate,
    };
}

function buildDayWiseMovement(gsrn, detail) {
    return {
        itemId: detail.itemId,
        itemGroupId: gsrn.itemGroupId,
        itemSubGroupId: detail.itemSubGroupId,
        locationId: gsrn.branchId,
        storeId: gsrn.storeId,
        inventoryStatusId: detail.invStatusId,
        stockStatusId: detail.itemStatusId,
        qty: detail.gsrnQty,
        date: gsrn.gsrnDate,
        companyId: gsrn.companyId,
        clientId: gsrn.clientId,
    };
}

function buildTransactionSerialRow(transactionId, itemId, serialNo) {
    return {
        transactionId,
        itemId,
        serialNo,
    };
}

function buildOnHandSerialRow(gsrn, detail, serialNo, onHandInventoryId, onHandInventoryLotId) {
    return {
        itemId: detail.itemId,
        serialNo,
        locationId: gsrn.branchId,
        storeId: gsrn.storeId,
        inventoryStatusId: detail.invStatusId,
        stockStatusId: detail.itemStatusId,
        onHandInventoryId,
        onHandInventoryLotId,
    };
}

function buildTyreMasterRow(gsrn, detail, itemData, repairableTypeId) {
    const make = detail.make || itemData?.make?.name;
    const model = itemData?.model?.modelName || itemData?.partModel;
    const size = itemData?.model?.size;
    const depthVal = detail.initialDepth ?? detail.currentDepth ?? detail.nsd ?? itemData?.model?.nsd ?? null;
    const currentDepth = depthVal !== null && depthVal !== undefined && depthVal !== "" ? Number(depthVal) : null;
    const initialDepth = currentDepth;

    return {
        tyreItemId: detail.itemId,
        tyreTypeId: repairableTypeId,
        make,
        model,
        size,
        currentDepth,
        initialDepth,
        purchaseDate: gsrn.gsrnDate,
        purchaseBillNo: gsrn.gsrnNumber || gsrn.invoice || null,
        purchaseCost: detail.gsrnRate || null,
        currentCost: detail.gsrnRate || null,
        vendorId: gsrn.vendorId || gsrn.vendor?.id || gsrn.po?.vendorId || detail.vendorId || null,
        currentLocationId: gsrn.branchId,
        currentStoreId: gsrn.storeId,
        totalKms: 0,
        currentKms: 0,
        life: 0,
        stepney: false,
        companyId: gsrn.companyId,
        clientId: gsrn.clientId,
        createdByRole: gsrn.createdByRole,
        createdById: gsrn.createdById,
        createdBy: gsrn.createdBy,
    };
}


module.exports = {
    prepareGsrnDetails,
    buildGsrnSerialRows,
    calculateTotalAmount,
    buildInventoryDetailRow,
    buildGsrnLotRow,
    buildTransactionLotRow,
    buildDayWiseMovement,
    buildTransactionSerialRow,
    buildOnHandSerialRow,
    buildTyreMasterRow,
};
