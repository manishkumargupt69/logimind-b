function mapRepairOrderItems(items = []) {
    return {
        create: items.map((item) => ({
            itemId: item.itemId || null,
            itemName: item.itemName,
            inventoryStatusId: item.inventoryStatusId || null,
            stockStatusId: item.stockStatusId || null,
            stockQuantity: item.stockQuantity || 0,
            uom: item.uom,
            plannedQty: item.plannedQty || 0,
            reason: item.reason,
            remark: item.remark,
        })),
    };
}

function buildRepairOrderSerialRows(repairOrderId, repairOrderItems = [], rawBodyItems = []) {
    const roSerialRows = [];
    for (let i = 0; i < rawBodyItems.length; i++) {
        const bodyItem = rawBodyItems[i];
        const dbItem = repairOrderItems[i];
        if (!dbItem) continue;

        if (Array.isArray(bodyItem.serialNo) && bodyItem.serialNo.length) {
            const serialNos = bodyItem.serialNo
                .map((sn) => String(sn || "").trim())
                .filter(Boolean);

            for (const sn of serialNos) {
                roSerialRows.push({
                    repairOrderId,
                    repairOrderItemId: dbItem.id,
                    itemId: dbItem.itemId || bodyItem.itemId,
                    serialNo: sn,
                });
            }
        }
    }
    return roSerialRows;
}

module.exports = {
    mapRepairOrderItems,
    buildRepairOrderSerialRows,
};