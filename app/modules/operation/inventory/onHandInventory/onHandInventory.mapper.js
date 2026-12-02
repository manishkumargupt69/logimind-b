function getOrderBy(sortBy, sortOrder) {
    const order = sortOrder === "desc" ? "desc" : "asc";

    const orderByMap = {
        locationName: { locationId: order },
        storeName: { store: { storeName: order } },
        inventoryStatus: { inventoryStatus: { code: order } },
        stockStatus: { stockStatus: { status: order } },
        stockQty: { stockQty: order },
        createdAt: { createdAt: order },
        updatedAt: { updatedAt: order },
    };

    return orderByMap[sortBy] || { createdAt: "desc" };
}

function mapInventoryRecord(record) {
    const totalValue = record.onHandInventoryLot?.reduce(
        (sum, lot) => sum + Number(lot.totalValue || 0),
        0,
    ) || 0;

    return {
        id: record.id,
        itemId: record.itemId,
        nameCode: record.item?.nameCode,
        itemCode: record.item?.itemCode,
        itemDescription: record.item?.itemDescription,
        itemGroupName: record.itemGroup?.itemGroupName,
        itemSubGroupName: record.itemSubGroup?.itemSubGroupName,
        serialNumber: record.item?.serialNumber || false,
        locationId: record.locationId,
        locationName: record.location?.locationName,
        locationCode: record.location?.locationCode,
        storeId: record.storeId,
        storeName: record.store?.storeName,
        storeCode: record.store?.storeCode,
        inventoryStatusId: record.inventoryStatusId,
        inventoryStatus: record.inventoryStatus?.code,
        inventoryStatusDesc: record.inventoryStatus?.description,
        stockStatusId: record.stockStatusId,
        stockStatus: record.stockStatus?.status || record.stockStatus?.code,
        stockStatusDesc: record.stockStatus?.description,
        stockQty: record.stockQty,
        uom: record.uom,
        totalValue,
        lotCount: record.onHandInventoryLot?.length || 0,
        lots: record.onHandInventoryLot || [],
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

function buildInventorySummary(recordsWithValue, records) {
    const summary = {
        totalStockQty: recordsWithValue.reduce((sum, row) => sum + Number(row.stockQty || 0), 0),
        totalValue: recordsWithValue.reduce((sum, row) => sum + Number(row.totalValue || 0), 0),
        uniqueLocations: [...new Set(records.map((row) => row.locationId))].length,
        uniqueStores: [...new Set(records.map((row) => row.storeId))].length,
        byInventoryStatus: {},
    };

    recordsWithValue.forEach((record) => {
        const status = record.inventoryStatus;
        if (!summary.byInventoryStatus[status]) {
            summary.byInventoryStatus[status] = { qty: 0, value: 0, count: 0 };
        }
        summary.byInventoryStatus[status].qty += Number(record.stockQty || 0);
        summary.byInventoryStatus[status].value += Number(record.totalValue || 0);
        summary.byInventoryStatus[status].count += 1;
    });

    return summary;
}

function buildInventoryResponse(records, recordsWithValue, summary, total, page, limit, merged, storeId) {
    if (merged === false) {
        return {
            status: "success",
            data: {
                itemInfo: {
                    itemId: records[0]?.itemId,
                    nameCode: records[0]?.item?.nameCode,
                    itemCode: records[0]?.item?.itemCode,
                    itemGroupName: records[0]?.itemGroup?.itemGroupName,
                    itemSubGroupName: records[0]?.itemSubGroup?.itemSubGroupName,
                },
                summary,
                records: recordsWithValue,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / limit),
                },
            },
        };
    }

    if (!storeId) {
        const mergedRecord = {
            itemId: recordsWithValue[0]?.itemId,
            nameCode: recordsWithValue[0]?.nameCode,
            itemCode: recordsWithValue[0]?.itemCode,
            itemGroupName: recordsWithValue[0]?.itemGroupName,
            itemSubGroupName: recordsWithValue[0]?.itemSubGroupName,
            serialNumber: recordsWithValue[0]?.serialNumber,
            stockQty: summary.totalStockQty,
            totalValue: summary.totalValue,
            lotCount: recordsWithValue.reduce((sum, row) => sum + (row.lotCount || 0), 0),
            lots: recordsWithValue.flatMap((row) => row.lots || []),
            uom: recordsWithValue[0]?.uom,
        };

        return {
            status: "success",
            data: {
                itemInfo: {
                    itemId: mergedRecord.itemId,
                    nameCode: mergedRecord.nameCode,
                    itemCode: mergedRecord.itemCode,
                    itemGroupName: mergedRecord.itemGroupName,
                    itemSubGroupName: mergedRecord.itemSubGroupName,
                },
                summary,
                records: [mergedRecord],
                pagination: { total: 1, page: 1, limit: 1, totalPages: 1 },
            },
        };
    }

    return {
        status: "success",
        data: {
            itemInfo: {
                itemId: records[0]?.itemId,
                nameCode: records[0]?.item?.nameCode,
                itemCode: records[0]?.item?.itemCode,
                itemGroupName: records[0]?.itemGroup?.itemGroupName,
                itemSubGroupName: records[0]?.itemSubGroup?.itemSubGroupName,
            },
            summary,
            records: recordsWithValue,
            pagination: {
                total,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages: Math.ceil(total / limit),
            },
        },
    };
}

module.exports = {
    getOrderBy,
    mapInventoryRecord,
    buildInventorySummary,
    buildInventoryResponse,
};
