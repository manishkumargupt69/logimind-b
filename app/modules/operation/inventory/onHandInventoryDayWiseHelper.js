// Get all dates between two dates (inclusive)
function getDatesBetween(startDate, endDate) {
    const dates = [];
    const currentDate = new Date(startDate);

    while (currentDate <= endDate) {
        dates.push(new Date(currentDate));
        currentDate.setDate(currentDate.getDate() + 1);
    }

    return dates;
}

// Normalize date to start of day (00:00:00)
function normalizeDate(date) {
    const normalized = new Date(date);
    normalized.setHours(0, 0, 0, 0);
    return normalized;
}

// Fill missing day-wise inventory records between last record and target date
async function fillMissingDayWiseRecords(tx, params) {
    const {
        itemId,
        itemGroupId,
        itemSubGroupId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId,
        targetDate,
        companyId,
        clientId
    } = params;

    const normalizedTargetDate = normalizeDate(targetDate);

    // Find the last existing record before target date
    const lastRecord = await tx.INV_OnHand_DayWise.findFirst({
        where: {
            itemId,
            locationId,
            storeId,
            inventoryStatusId,
            stockStatusId,
            companyId,
            clientId,
            date: { lt: normalizedTargetDate }
        },
        orderBy: { date: 'desc' }
    });

    if (!lastRecord) {
        // No previous records exist, return 0 as opening balance
        return 0;
    }

    const lastRecordDate = normalizeDate(lastRecord.date);
    const daysDifference = Math.floor(
        (normalizedTargetDate - lastRecordDate) / (1000 * 60 * 60 * 24)
    );

    // If there's a gap of more than 1 day, fill the missing days
    if (daysDifference > 1) {
        const nextDay = new Date(lastRecordDate);
        nextDay.setDate(nextDay.getDate() + 1);

        const previousDay = new Date(normalizedTargetDate);
        previousDay.setDate(previousDay.getDate() - 1);

        const missingDates = getDatesBetween(nextDay, previousDay);

        let currentOpeningQty = lastRecord.closingQty;

        // Create records for all missing days
        const missingRecords = missingDates.map(date => ({
            itemId,
            itemGroupId: itemGroupId || lastRecord.itemGroupId,
            itemSubGroupId: itemSubGroupId || lastRecord.itemSubGroupId,
            locationId,
            storeId,
            inventoryStatusId,
            stockStatusId,
            date: normalizeDate(date),
            companyId,
            clientId,
            openingQty: currentOpeningQty,
            receivedQty: 0,
            issuedQty: 0,
            closingQty: currentOpeningQty
        }));

        // Batch insert missing records
        if (missingRecords.length > 0) {
            await tx.INV_OnHand_DayWise.createMany({
                data: missingRecords,
                skipDuplicates: true
            });
        }

        return currentOpeningQty; // Opening qty for target date
    }

    // No gap or only 1 day gap, return last record's closing qty
    return lastRecord.closingQty;
}

// Update or create day-wise inventory record with automatic gap filling
async function updateOnHandInventoryDayWise(tx, params) {
    const {
        itemId,
        itemGroupId,
        itemSubGroupId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId,
        date,
        companyId,
        clientId,
        receivedQty = 0,
        issuedQty = 0
    } = params;

    const normalizedDate = normalizeDate(date);

    // Fill any missing records and get opening balance
    const openingQty = await fillMissingDayWiseRecords(tx, {
        itemId,
        itemGroupId,
        itemSubGroupId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId,
        targetDate: normalizedDate,
        companyId,
        clientId
    });

    // Upsert today's record
    const dayWiseRecord = await tx.INV_OnHand_DayWise.upsert({
        where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_date_companyId_clientId: {
                itemId,
                locationId,
                storeId,
                inventoryStatusId,
                stockStatusId,
                date: normalizedDate,
                companyId,
                clientId
            }
        },
        update: {
            receivedQty: { increment: receivedQty },
            issuedQty: { increment: issuedQty },
            closingQty: { increment: receivedQty - issuedQty }
        },
        create: {
            itemId,
            itemGroupId,
            itemSubGroupId,
            locationId,
            storeId,
            inventoryStatusId,
            stockStatusId,
            date: normalizedDate,
            companyId,
            clientId,
            openingQty,
            receivedQty,
            issuedQty,
            closingQty: openingQty + receivedQty - issuedQty
        }
    });

    // Update future records if they exist (propagate closing balance changes)
    await updateFutureRecords(tx, {
        itemId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId,
        fromDate: normalizedDate,
        companyId,
        clientId,
        balanceChange: receivedQty - issuedQty
    });

    return dayWiseRecord;
}

/**
 * Update future day-wise records when a past date is modified
 * This ensures opening/closing balances remain consistent
 */
async function updateFutureRecords(tx, params) {
    const {
        itemId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId,
        fromDate,
        companyId,
        clientId,
        balanceChange
    } = params;

    // Only update if there's a balance change
    if (balanceChange === 0) return;

    const nextDay = new Date(fromDate);
    nextDay.setDate(nextDay.getDate() + 1);

    // Find all future records
    const futureRecords = await tx.INV_OnHand_DayWise.findMany({
        where: {
            itemId,
            locationId,
            storeId,
            inventoryStatusId,
            stockStatusId,
            companyId,
            clientId,
            date: { gte: nextDay }
        },
        orderBy: { date: 'asc' }
    });

    // Update each future record in sequence
    for (const record of futureRecords) {
        await tx.INV_OnHand_DayWise.update({
            where: { id: record.id },
            data: {
                openingQty: { increment: balanceChange },
                closingQty: { increment: balanceChange }
            }
        });
    }
}

// Record inventory receipt (incoming stock)
async function recordInventoryReceipt(tx, params) {
    return await updateOnHandInventoryDayWise(tx, {
        ...params,
        receivedQty: params.qty,
        issuedQty: 0
    });
}

// Record inventory issue (outgoing stock)
async function recordInventoryIssue(tx, params) {
    return await updateOnHandInventoryDayWise(tx, {
        ...params,
        receivedQty: 0,
        issuedQty: params.qty
    });
}

// Record inventory status change (e.g., Available → Allocated)
async function recordInventoryStatusChange(tx, params) {
    const {
        itemId,
        itemGroupId,
        itemSubGroupId,
        locationId,
        storeId,
        fromStockStatusId,
        toStockStatusId,
        inventoryStatusId,
        companyId,
        clientId,
        qty,
        date
    } = params;

    // Issue from source status
    await recordInventoryIssue(tx, {
        itemId,
        itemGroupId,
        itemSubGroupId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId: fromStockStatusId,
        qty,
        date,
        companyId,
        clientId
    });

    // Receive in destination status
    await recordInventoryReceipt(tx, {
        itemId,
        itemGroupId,
        itemSubGroupId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId: toStockStatusId,
        qty,
        date,
        companyId,
        clientId
    });
}

module.exports = {
    recordInventoryReceipt,
    recordInventoryIssue,
    recordInventoryStatusChange
};