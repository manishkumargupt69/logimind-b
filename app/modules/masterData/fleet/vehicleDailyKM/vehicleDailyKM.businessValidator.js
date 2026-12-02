'use strict';

const maxGapDays = 60; // this is the maximum no of days i can back fill in the db for 1 excel row 


function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function parseStrictDate(value) {
    if (isBlank(value)) return null;
    const parsed = value instanceof Date ? value : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addDays(date, days) {
    const d = new Date(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d;
}

function dateKeyOf(date) {
    return date.toISOString().slice(0, 10);
}

// Normalize date to UTC midnight
function toUtcDay(date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function daysBetween(from, to) { // basically this convert to no of days
    return Math.round((to - from) / 86400000); //here 86400000 is the number of millisecond
}

function lastIndexBefore(timeline, date) {
    for (let i = timeline.length - 1; i >= 0; i -= 1) {
        if (timeline[i].date < date) return i;
    }
    return -1;
}

// Rechain from startIndex without changing runKm; skip unchanged records.
function rechainFrom(timeline, startIndex, previousClosing, records) {
    let runningClosing = previousClosing;

    for (let i = startIndex; i < timeline.length; i += 1) {
        const rec = timeline[i];
        const newOpening = runningClosing;
        const newClosing = newOpening + rec.runKilometer;

        if (newOpening !== rec.opKilometer || newClosing !== rec.cbKilometer) {
            records.push({
                id: rec.id,
                date: rec.date,
                opKilometer: newOpening,
                runKilometer: rec.runKilometer,
                cbKilometer: newClosing
            });
        }

        runningClosing = newClosing;
    }
}

// Pure chain planner; no DB access.Keeps openingKm = previous closingKm and closingKm = openingKm + runKm.
function buildChainPlan({ history, excelDate, runKm, initialKm, vehicleNumber, mode = 'create', expectedId }) {
    const errors = [];
    const records = [];
    const target = toUtcDay(excelDate);

    // update mode always targets an existing record — there must be history to update.
    if (mode === 'update' && !history.length) {
        errors.push(`Vehicle "${vehicleNumber}" has no existing daily kilometer record to update`);
        return { records, errors };
    }

    // if no history at all a single record openikm = initialKm.
    if (!history.length) {
        records.push({
            id: null,
            date: target,
            opKilometer: initialKm,
            runKilometer: runKm,
            cbKilometer: initialKm + runKm
        });
        return { records, errors };
    }

    const timeline = history
        .map((rec) => ({
            id: rec.id,
            date: toUtcDay(rec.date),
            opKilometer: rec.opKilometer,
            runKilometer: rec.runKilometer,
            cbKilometer: rec.cbKilometer
        }))
        .sort((a, b) => a.date - b.date);

    const earliest = timeline[0];
    const latest = timeline[timeline.length - 1];

    //Case D : after the latest record date
    if (target > latest.date) {
        const gapDays = daysBetween(latest.date, target);
        if (gapDays > maxGapDays) {
            errors.push(
                `Date ${dateKeyOf(target)} is more than ${maxGapDays} days after the latest recorded date (${dateKeyOf(latest.date)}) for vehicle "${vehicleNumber}"`
            );
            return { records, errors };
        }

        let runningClosing = latest.cbKilometer;
        let cursor = addDays(latest.date, 1);

        while (cursor <= target) {
            const dayRunKm = dateKeyOf(cursor) === dateKeyOf(target) ? runKm : 0;
            const opKm = runningClosing;
            const cbKm = opKm + dayRunKm;

            records.push({
                id: null,
                date: new Date(cursor),
                opKilometer: opKm,
                runKilometer: dayRunKm,
                cbKilometer: cbKm
            });

            runningClosing = cbKm;
            cursor = addDays(cursor, 1);
        }

        return { records, errors };
    }

    // Case B: before the earlist record date ( prepend and maintain the chain)
    if (target < earliest.date) {
        const gapDays = daysBetween(target, earliest.date);
        if (gapDays > maxGapDays) {
            errors.push(
                `Date ${dateKeyOf(target)} is more than ${maxGapDays} days before the earliest recorded date (${dateKeyOf(earliest.date)}) for vehicle "${vehicleNumber}"`
            );
            return { records, errors };
        }

        let runningClosing = initialKm;
        let cursor = new Date(target);

        while (cursor < earliest.date) {
            const dayRunKm = dateKeyOf(cursor) === dateKeyOf(target) ? runKm : 0;
            const opKm = runningClosing;
            const cbKm = opKm + dayRunKm;

            records.push({
                id: null,
                date: new Date(cursor),
                opKilometer: opKm,
                runKilometer: dayRunKm,
                cbKilometer: cbKm
            });

            runningClosing = cbKm;
            cursor = addDays(cursor, 1);
        }

        rechainFrom(timeline, 0, runningClosing, records);
        return { records, errors };
    }

    // Case C:inside the date range
    const targetKey = dateKeyOf(target);
    const existingIndex = timeline.findIndex((rec) => dateKeyOf(rec.date) === targetKey);

    if (existingIndex >= 0) {
        const existing = timeline[existingIndex];

      
        if (mode === 'create') {
            errors.push(
                `Vehicle "${vehicleNumber}" already has a daily kilometer record for date ${dateKeyOf(target)}`
            );
            return { records, errors };
        }

        // update mode must be updating the exact record it was called for.
        if (mode === 'update' && expectedId && existing.id !== expectedId) {
            errors.push(
                `Vehicle "${vehicleNumber}" record for date ${dateKeyOf(target)} does not match the record being updated`
            );
            return { records, errors };
        }

        // if record already there — update the runKm from the excel
        const newClosing = existing.opKilometer + runKm; //this will be openingKM + runKM

        records.push({
            id: existing.id,
            date: existing.date,
            opKilometer: existing.opKilometer,
            runKilometer: runKm,
            cbKilometer: newClosing
        });

        rechainFrom(timeline, existingIndex + 1, newClosing, records);
        return { records, errors };
    }

    // if gap inside the range , then insert the missing records and rechain after that
    const previousIndex = lastIndexBefore(timeline, target);
    const opKm = timeline[previousIndex].cbKilometer;
    const cbKm = opKm + runKm;

    records.push({
        id: null,
        date: target,
        opKilometer: opKm,
        runKilometer: runKm,
        cbKilometer: cbKm
    });

    rechainFrom(timeline, previousIndex + 1, cbKm, records);
    return { records, errors };
}

async function validateVehicleDailyKm(rows, context, prisma) {
    if (!rows?.length) return [];

    const clientId = context?.clientId;
    const companyId = context?.companyId;
    const createdById = context?.createdById || 'BulkUpload';
    const createdBy = context?.createdBy || createdById;
    const createdByRole = context?.createdByRole || 'SYSTEM';

    const clientWhere = clientId === 1000
        ? { clientId }
        : { clientId: { in: [clientId, 1000] } };

    // check 1: basic row validation + parsing
    const parsedRows = rows.map((row) => {
        const data = row.data || {};
        const errors = [];

        const vehicleNumber = isBlank(data.vehicleNumber) ? null : String(data.vehicleNumber).trim();
        const date = parseStrictDate(data.date);
        const runKilometer = isBlank(data.runKilometer) ? null : Number(data.runKilometer);

        if (isBlank(data.vehicleNumber)) errors.push('Vehicle Number is required');

        if (isBlank(data.date)) {
            errors.push('Date is required');
        } else if (!date) {
            errors.push(`Date "${data.date}" is not a valid date`);
        }

        if (isBlank(data.runKilometer)) {
            errors.push('Run KM is required');
        } else if (Number.isNaN(runKilometer)) {
            errors.push('Run KM must be a number');
        } else if (runKilometer < 0) {
            errors.push('Run KM cannot be negative');
        }

        return {
            rowIndex: row.rowIndex,
            originalRow: row,
            vehicleNumber,
            vehicleKey: normalizeKey(vehicleNumber),
            date,
            runKilometer,
            errors
        };
    });

    const vehicleNumbers = [...new Set(
        parsedRows.map((r) => r.vehicleNumber).filter((v) => !isBlank(v))
    )];

    // Fetch existing daily-KM history for the exact client. DB call 1
    const recordsByVehicleKey = new Map();

    if (vehicleNumbers.length) {
        const existingRecords = await prisma.FLT_Vehicle_Daily_Kilometer.findMany({
            where: {
                clientId,
                ...(companyId ? { companyId } : {}),
                vehicleNumber: { in: vehicleNumbers }
            },
            select: {
                id: true, vehicleId: true, vehicleNumber: true,
                date: true, opKilometer: true, runKilometer: true, cbKilometer: true
            },
            orderBy: { date: 'asc' }
        });

        existingRecords.forEach((rec) => {
            const key = normalizeKey(rec.vehicleNumber);
            if (!recordsByVehicleKey.has(key)) recordsByVehicleKey.set(key, []);
            recordsByVehicleKey.get(key).push(rec);
        });
    }

// Fetch vehicles and validate their initialKmDate.DB call 2 : from vehicle master date
    const vehicleByKey = new Map();

    if (vehicleNumbers.length) {
        const vehicles = await prisma.MST_FLT_Vehicle.findMany({
            where: {
                ...clientWhere,
                ...(companyId ? { companyId } : {}),
                vehicleNumber: { in: vehicleNumbers }
            },
            select: {
                id: true, vehicleNumber: true,
                initialKm: true, initialKmDate: true, registrationDate: true
            }
        });

        vehicles.forEach((v) => vehicleByKey.set(normalizeKey(v.vehicleNumber), v));
    }

    const groups = new Map();
    parsedRows.forEach((r) => {
        if (!r.vehicleKey) return;
        if (!groups.has(r.vehicleKey)) groups.set(r.vehicleKey, []);
        groups.get(r.vehicleKey).push(r);
    });

    const resultsByRowIndex = new Map();

    parsedRows.forEach((r) => {
        if (r.errors.length) {
            resultsByRowIndex.set(r.rowIndex, { rowIndex: r.rowIndex, errors: r.errors, proceedData: null });
        }
    });

    for (const [vehicleKey, groupRows] of groups) {
        const usableRows = groupRows.filter((r) => r.date && !r.errors.length);
        if (!usableRows.length) continue;

        const rowsByDateKey = new Map();
        usableRows.forEach((r) => {
            const key = dateKeyOf(toUtcDay(r.date));
            if (!rowsByDateKey.has(key)) rowsByDateKey.set(key, []);
            rowsByDateKey.get(key).push(r);
        });

        const rowsToProcess = [];
        for (const [dateKey, rowsForDate] of rowsByDateKey) {
            if (rowsForDate.length > 1) {
                rowsForDate.forEach((r) => {
                    resultsByRowIndex.set(r.rowIndex, {
                        rowIndex: r.rowIndex,
                        errors: [`Vehicle "${r.vehicleNumber}" has more than one row for date ${dateKey} in this file`],
                        proceedData: null
                    });
                });
            } else {
                rowsToProcess.push(rowsForDate[0]);
            }
        }

        if (!rowsToProcess.length) continue;

        rowsToProcess.sort((a, b) => a.date - b.date);

        const vehicleMaster = vehicleByKey.get(vehicleKey);

        if (!vehicleMaster) {
            rowsToProcess.forEach((r) => {
                resultsByRowIndex.set(r.rowIndex, {
                    rowIndex: r.rowIndex,
                    errors: [`Vehicle "${r.vehicleNumber}" is not present in the master data`],
                    proceedData: null
                });
            });
            continue;
        }

        const dbHistory = recordsByVehicleKey.get(vehicleKey) || [];
        const vehicleId = dbHistory[0]?.vehicleId ?? vehicleMaster.id;

        // Anchor date: take initialKmDate if present , else fall back to registrationDate
        const anchorDate = vehicleMaster.initialKmDate
            ? toUtcDay(new Date(vehicleMaster.initialKmDate))
            : (vehicleMaster.registrationDate ? toUtcDay(new Date(vehicleMaster.registrationDate)) : null);

        const workingHistory = dbHistory.map((rec) => ({ ...rec }));
        const rowErrorsByIndex = new Map();
        const recordsToPersistByDateKey = new Map();
        const plannedRowIndexes = [];

        for (const r of rowsToProcess) {
            const excelDateKey = dateKeyOf(toUtcDay(r.date));
            const errors = [];

            if (!anchorDate) {
                errors.push(`Vehicle "${r.vehicleNumber}" has no Initial KM Date or Registration Date on record`);
            } else if (toUtcDay(r.date) < anchorDate) {
                errors.push(
                    `Date ${excelDateKey} is before vehicle "${r.vehicleNumber}"'s Initial KM date (${dateKeyOf(anchorDate)})`
                );
            }

            if (errors.length) {
                rowErrorsByIndex.set(r.rowIndex, errors);
                continue;
            }

            const plan = buildChainPlan({
                history: workingHistory,
                excelDate: r.date,
                runKm: r.runKilometer,
                initialKm: vehicleMaster.initialKm ?? 0,
                vehicleNumber: r.vehicleNumber,
                mode: context?.mode,
                expectedId: context?.expectedId
            });

            if (plan.errors.length) {
                rowErrorsByIndex.set(r.rowIndex, plan.errors);
                continue;
            }

            plan.records.forEach((rec) => {
                const recKey = dateKeyOf(rec.date);
                recordsToPersistByDateKey.set(recKey, rec);

                const idx = workingHistory.findIndex((h) => dateKeyOf(h.date) === recKey);
                if (idx >= 0) {
                    workingHistory[idx] = { ...workingHistory[idx], ...rec };
                } else {
                    workingHistory.push({ ...rec });
                }
            });
            workingHistory.sort((a, b) => a.date - b.date);

            plannedRowIndexes.push(r.rowIndex);
        }

        if (recordsToPersistByDateKey.size) {
            try {
                await prisma.$transaction(
                    [...recordsToPersistByDateKey.values()].map((rec) => {
                        if (rec.id) {
                            return prisma.FLT_Vehicle_Daily_Kilometer.update({
                                where: { id: rec.id },
                                data: {
                                    opKilometer: rec.opKilometer,
                                    runKilometer: rec.runKilometer,
                                    cbKilometer: rec.cbKilometer,
                                    updateBy: createdById,
                                    updateAt: new Date()
                                }
                            });
                        }

                        return prisma.FLT_Vehicle_Daily_Kilometer.upsert({
                            where: {
                                clientId_vehicleId_vehicleNumber_date: {
                                    clientId,
                                    vehicleId,
                                    vehicleNumber: vehicleMaster.vehicleNumber,
                                    date: rec.date
                                }
                            },
                            create: {
                                vehicleId,
                                vehicleNumber: vehicleMaster.vehicleNumber,
                                date: rec.date,
                                opKilometer: rec.opKilometer,
                                runKilometer: rec.runKilometer,
                                cbKilometer: rec.cbKilometer,
                                clientId,
                                companyId: companyId ?? null,
                                createdBy,
                                createdById,
                                createdByRole
                            },
                            update: {
                                opKilometer: rec.opKilometer,
                                runKilometer: rec.runKilometer,
                                cbKilometer: rec.cbKilometer,
                                updateBy: createdById,
                                updateAt: new Date()
                            }
                        });
                    })
                );
            } catch (err) {
                plannedRowIndexes.forEach((rowIndex) => rowErrorsByIndex.set(rowIndex, [err.message]));
                plannedRowIndexes.length = 0;
            }
        }

        const plannedSet = new Set(plannedRowIndexes);
        rowsToProcess.forEach((r) => {
            if (plannedSet.has(r.rowIndex)) {
                r.originalRow.processed = true;
            }

            resultsByRowIndex.set(r.rowIndex, {
                rowIndex: r.rowIndex,
                errors: rowErrorsByIndex.get(r.rowIndex) || [],
                proceedData: null
            });
        });
    }

    return rows.map((row) => resultsByRowIndex.get(row.rowIndex) || {
        rowIndex: row.rowIndex,
        errors: [],
        proceedData: null
    });
}
module.exports = {
    validateVehicleDailyKm
};