'use strict';

const AppError = require('../../../../shared/errors/AppError');

/**
 * Normalizes any Date input into UTC midnight date
 */
function toUtcDay(value) {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Returns UTC day bounds for querying
 */
function dayBoundsUtc(value) {
    const start = toUtcDay(value);
    if (!start) return null;
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    return { gte: start, lt: end };
}

/**
 * Creates initial daily KM record for a new vehicle on its initialKmDate
 */
async function createInitialDailyKmEntry(tx, vehicle, user = {}) {
    if (!vehicle || !vehicle.id) return null;

    const initialDate = vehicle.initialKmDate || vehicle.registrationDate || new Date();
    const targetDate = toUtcDay(initialDate);
    const initialKm = Number(vehicle.initialKm || 0);

    const dateBounds = dayBoundsUtc(targetDate);
    const existing = await tx.FLT_Vehicle_Daily_Kilometer.findFirst({
        where: {
            clientId: vehicle.clientId,
            vehicleId: vehicle.id,
            ...(dateBounds ? { date: dateBounds } : {}),
        },
    });

    let dailyKmRecord = existing;

    if (!existing) {
        dailyKmRecord = await tx.FLT_Vehicle_Daily_Kilometer.create({
            data: {
                vehicleId: vehicle.id,
                vehicleNumber: vehicle.vehicleNumber,
                date: targetDate,
                opKilometer: initialKm,
                runKilometer: 0,
                cbKilometer: initialKm,
                clientId: vehicle.clientId,
                companyId: vehicle.companyId || null,
                createdBy: user?.name || user?.createdBy || 'System',
                createdById: user?.id || user?.createdById || 'System',
                createdByRole: user?.role || user?.createdByRole || 'System',
            },
        });
    }

    // Sync vehicle totalKilometer & totalKilometerDate
    await tx.MST_FLT_Vehicle.update({
        where: { id: vehicle.id },
        data: {
            totalKilometer: initialKm,
            totalKilometerDate: targetDate,
            updateBy: user?.name || user?.createdBy || 'System',
            updateAt: new Date(),
        },
    });

    return dailyKmRecord;
}

/**
 * Synchronizes initial KM or initial KM Date updates to daily KM records and downstream chain
 */
async function syncVehicleInitialKmUpdate(tx, { vehicleId, oldVehicle, newPayload, user = {} }) {
    if (!vehicleId || !oldVehicle) return;

    const hasInitialKmChanged = newPayload.initialKm !== undefined &&
        Number(newPayload.initialKm) !== Number(oldVehicle.initialKm || 0);

    const oldDateKey = oldVehicle.initialKmDate ? toUtcDay(oldVehicle.initialKmDate)?.getTime() : null;
    const newDateKey = newPayload.initialKmDate ? toUtcDay(newPayload.initialKmDate)?.getTime() : null;
    const hasDateChanged = newPayload.initialKmDate !== undefined && oldDateKey !== newDateKey;

    if (!hasInitialKmChanged && !hasDateChanged) {
        return;
    }

    const effectiveInitialKm = newPayload.initialKm !== undefined
        ? Number(newPayload.initialKm)
        : Number(oldVehicle.initialKm || 0);

    const effectiveInitialDate = newPayload.initialKmDate !== undefined
        ? toUtcDay(newPayload.initialKmDate)
        : (oldVehicle.initialKmDate ? toUtcDay(oldVehicle.initialKmDate) : toUtcDay(new Date()));

    const dailyRecords = await tx.FLT_Vehicle_Daily_Kilometer.findMany({
        where: {
            vehicleId,
            clientId: oldVehicle.clientId,
        },
        orderBy: { date: 'asc' },
    });

    if (!dailyRecords.length) {
        await createInitialDailyKmEntry(tx, {
            ...oldVehicle,
            ...newPayload,
            id: vehicleId,
            initialKm: effectiveInitialKm,
            initialKmDate: effectiveInitialDate,
        }, user);
        return;
    }

    // Adjust earliest record date if initialKmDate changed
    if (hasDateChanged && effectiveInitialDate) {
        dailyRecords[0].date = effectiveInitialDate;
    }

    // Rechain from record 0
    let runningClosing = effectiveInitialKm;
    for (let i = 0; i < dailyRecords.length; i++) {
        const rec = dailyRecords[i];
        const runKm = Number(rec.runKilometer || 0);
        const opKm = i === 0 ? effectiveInitialKm : runningClosing;
        const cbKm = opKm + runKm;

        rec.opKilometer = opKm;
        rec.cbKilometer = cbKm;
        runningClosing = cbKm;

        await tx.FLT_Vehicle_Daily_Kilometer.update({
            where: { id: rec.id },
            data: {
                date: rec.date,
                opKilometer: rec.opKilometer,
                cbKilometer: rec.cbKilometer,
                updateBy: user?.name || user?.createdBy || 'System',
                updateAt: new Date(),
            },
        });
    }

    // Sync vehicle totalKilometer to latest closing
    const latestRec = dailyRecords[dailyRecords.length - 1];
    await tx.MST_FLT_Vehicle.update({
        where: { id: vehicleId },
        data: {
            totalKilometer: latestRec.cbKilometer,
            totalKilometerDate: latestRec.date,
            updateBy: user?.name || user?.createdBy || 'System',
            updateAt: new Date(),
        },
    });

    // If initial KM changed, sync vehicleStartKms on active initial tyre histories (without further operations)
    if (hasInitialKmChanged) {
        const activeInitialHistories = await tx.MST_FLT_Tyre_History.findMany({
            where: {
                vehicleId,
                receiveDate: null,
                vehicleStartKms: Number(oldVehicle.initialKm || 0),
            },
            select: { id: true },
        });

        if (activeInitialHistories.length) {
            await tx.MST_FLT_Tyre_History.updateMany({
                where: { id: { in: activeInitialHistories.map((h) => h.id) } },
                data: { vehicleStartKms: effectiveInitialKm },
            });
        }
    }
}

/**
 * Upserts work items into FLT_WorkItem_Against_Jobsheet for a vehicle
 */
async function upsertVehicleWorkItemsAgainstJobSheet(tx, vehicle, workItemsPayload, user = {}) {
    if (!vehicle || !Array.isArray(workItemsPayload) || !workItemsPayload.length) {
        return [];
    }

    const results = [];
    for (const item of workItemsPayload) {
        if (!item || !item.workItemId) continue;

        const kmReading = item.kmReading !== undefined && item.kmReading !== null && item.kmReading !== ''
            ? Number(item.kmReading)
            : (vehicle.initialKm !== undefined ? Number(vehicle.initialKm) : null);

        const currentDate = item.currentDate
            ? new Date(item.currentDate)
            : (vehicle.initialKmDate ? new Date(vehicle.initialKmDate) : new Date());

        const workShopType = item.workShopType || 'Own';
        const workShopVendor = item.workShopVendor || null;
        const nextServiceKm = item.nextServiceKm !== undefined && item.nextServiceKm !== null && item.nextServiceKm !== ''
            ? Number(item.nextServiceKm)
            : null;
        const remarks = item.remarks || null;

        if (item.id) {
            const existing = await tx.FLT_WorkItem_Against_Jobsheet.findUnique({
                where: { id: item.id },
            });

            if (existing) {
                const updated = await tx.FLT_WorkItem_Against_Jobsheet.update({
                    where: { id: item.id },
                    data: {
                        workItemId: item.workItemId,
                        kmReading,
                        currentDate,
                        workShopType,
                        workShopVendor,
                        nextServiceKm,
                        remarks,
                        vehicleNumber: vehicle.vehicleNumber || existing.vehicleNumber,
                    },
                });
                results.push(updated);
                continue;
            }
        }

        const created = await tx.FLT_WorkItem_Against_Jobsheet.create({
            data: {
                vehicleId: vehicle.id,
                vehicleNumber: vehicle.vehicleNumber,
                workItemId: item.workItemId,
                kmReading,
                currentDate,
                workShopType,
                workShopVendor,
                nextServiceKm,
                remarks,
            },
        });
        results.push(created);
    }

    return results;
}

module.exports = {
    toUtcDay,
    dayBoundsUtc,
    createInitialDailyKmEntry,
    syncVehicleInitialKmUpdate,
    upsertVehicleWorkItemsAgainstJobSheet,
};
