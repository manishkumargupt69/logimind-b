const tripSheetService = {};
const commonUtility = require("../../../../shared/helpers/commonUtility");
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const tripSheetRepository = require("./tripSheet.repository");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");

const CLOSED_TRIP_STATUS_VALUES = [
    "Closed", "closed",
    "Ended", "ended",
    "Completed", "completed",
    "Cancelled", "cancelled",
    "Canceled", "canceled"
];

const validateTripsForTripSheet = async (tx, tripIds, targetTripSheetId = null) => {
    if (!Array.isArray(tripIds) || tripIds.length === 0) return;

    const trips = await tx.OPS_PE_TRIP_HEADER.findMany({
        where: { id: { in: tripIds } },
        select: {
            id: true,
            tripNumber: true,
            isCancelled: true,
            status: { select: { codeValue: true } },
            startDate: true,
            endDate: true,
            tripSheetId: true,
            loadStatus: true,
        },
    });

    if (trips.length !== tripIds.length) {
        throw AppError.notFound("One or more trips to link were not found");
    }

    const alreadyLinked = trips.find(t => t.tripSheetId && t.tripSheetId !== targetTripSheetId);
    if (alreadyLinked) {
        throw AppError.unprocessable(`Trip ${alreadyLinked.tripNumber || alreadyLinked.id} is already linked to another trip sheet`);
    }

    // At most 1 open trip allowed per trip sheet
    const openTrips = trips.filter(
        t => !t.isCancelled && !CLOSED_TRIP_STATUS_VALUES.includes(t.status?.codeValue)
    );
    if (openTrips.length > 1) {
        throw AppError.unprocessable(
            `Cannot link multiple open trips to a single trip sheet. Found open trips: ${openTrips.map(t => t.tripNumber || t.id).join(", ")}. A trip sheet can have at most one open trip at a time.`
        );
    }

    // Trips within a trip sheet cannot overlap in time
    const timedTrips = trips
        .filter(t => t.startDate && !t.isCancelled)
        .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

    for (let i = 0; i < timedTrips.length - 1; i++) {
        const current = timedTrips[i];
        const next = timedTrips[i + 1];
        const currentEnd = current.endDate ? new Date(current.endDate) : null;
        const nextStart = new Date(next.startDate);
        if (!currentEnd || currentEnd > nextStart) {
            throw AppError.unprocessable(
                `Trips ${current.tripNumber || current.id} and ${next.tripNumber || next.id} overlap in time. Trips within a trip sheet cannot overlap.`
            );
        }
    }
};

tripSheetService.checkOverlap = async ({ vehicleId, driverId, fromDate, toDate, excludeId }) => {
    if (fromDate > toDate) {
        throw AppError.badRequest("From Date cannot be greater than To Date");
    }

    const where = {
        AND: [
            {
                OR: [
                    { vehicleId },
                    { driverId },
                ],
            },
            {
                OR: [
                    {
                        toDate: null,
                        fromDate: { lte: toDate ?? fromDate },
                    },
                    {
                        fromDate: { lte: toDate ?? fromDate },
                        toDate: { gte: fromDate },
                    },
                ],
            },
        ],
    };

    if (excludeId) {
        where.AND.push({ id: { not: excludeId } });
    }

    const overlap = await tripSheetRepository.findOverlap(where);
    return !!overlap;
};

function mapTripSheetHelpers(helpers = [], isUpdate = false) {
    if (helpers === undefined) return undefined;
    if (helpers === null) {
        return isUpdate ? { deleteMany: {} } : undefined;
    }
    if (!Array.isArray(helpers)) {
        throw AppError.badRequest("helpers must be an array");
    }

    const uniqueHelpers = new Map();
    for (const item of helpers) {
        const driverId = String(item?.driverId || item?.id || "").trim();
        const driverName = String(item?.driverName || item?.name || "").trim();
        if (!driverId) {
            throw AppError.badRequest("Each helper must include a valid driverId");
        }
        if (!driverName) {
            throw AppError.badRequest("Each helper must include a valid driverName");
        }
        if (!uniqueHelpers.has(driverId)) {
            uniqueHelpers.set(driverId, { driverId, driverName });
        }
    }

    const mappedHelpers = Array.from(uniqueHelpers.values());
    if (isUpdate) {
        return {
            deleteMany: {},
            ...(mappedHelpers.length > 0 ? { create: mappedHelpers } : {}),
        };
    }

    return mappedHelpers.length > 0 ? { create: mappedHelpers } : undefined;
}

tripSheetService.addTripSheet = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const prefixType = await tripSheetRepository.findPrefixType(tx);
            if (!prefixType) {
                throw AppError.notFound("Prefix type for TripSheet not found");
            }

            const createdStatus = await tripSheetRepository.findCreatedStatus(tx);
            if (!createdStatus) {
                throw AppError.notFound("TripSheet status 'Created' not found");
            }

            const availableVehicleStatus = await tripSheetRepository.findAvailableVehicleStatus(tx);
            if (!availableVehicleStatus) throw AppError.notFound("Vehicle status 'Available' not found");

            body.tripSheetNumber = await commonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });
            body.statusId = createdStatus.id;
            delete body.shipPointId;

            const overlap = await tripSheetService.checkOverlap({
                vehicleId: body.vehicleId,
                driverId: body.driverId,
                fromDate: body.fromDate,
                toDate: body.toDate,
            });

            if (overlap) {
                throw AppError.unprocessable("Selected driver or vehicle is already assigned to another trip sheet in this time range");
            }

            // ── Require previous trip sheet to be operationally closed before creating a new one ────────────
            if (body.vehicleId) {
                const openCount = await tripSheetRepository.countOpenOperationalTripSheets(tx, {
                    vehicleId: body.vehicleId,
                    clientId:  body.clientId,
                    companyId: body.companyId,
                });
                if (openCount >= 1) {
                    throw AppError.unprocessable(
                        "Cannot create new trip sheet — vehicle already has an operationally open trip sheet. Please operationally close the previous trip sheet first."
                    );
                }
            }

            const tripIds = body.tripIds || [];
            delete body.tripIds;

            await validateTripsForTripSheet(tx, tripIds);

            const mappedHelpers = mapTripSheetHelpers(body.helpers, false);
            if (mappedHelpers) {
                body.helpers = mappedHelpers;
            } else {
                delete body.helpers;
            }

            const created = await tripSheetRepository.createTripSheet(tx, body);

            if (body.vehicleId) {
                const vehicleForLog = await tx.MST_FLT_Vehicle.findUnique({
                    where: { id: body.vehicleId },
                    select: { vehicleStatus: { select: { codeValue: true } } },
                });
                await commonUtility.logVehicleEvent(tx, {
                    vehicleId: body.vehicleId,
                    oldStatus: vehicleForLog?.vehicleStatus?.codeValue,
                    newStatus: 'Available',
                    remarks: `TripSheet created`,
                    createdBy: body.createdBy || null,
                    tripSheetId: created.id,
                    documentType: 'TripSheet',
                    documentNumber: created.tripSheetNumber,
                });
            }

            if (body.driverId && body.vehicleId) {
                const [driver, vehicle] = await Promise.all([
                    tx.MST_FLT_Driver.findUnique({
                        where: { id: body.driverId },
                        select: { id: true, name: true, code: true, mobile: true },
                    }),
                    tx.MST_FLT_Vehicle.findUnique({
                        where: { id: body.vehicleId },
                        select: { id: true, vehicleNumber: true },
                    }),
                ]);

                const driverData = {
                        assignedVehicleId: body.vehicleId,
                        assignedVehicleNumber: vehicle?.vehicleNumber || null,
                    };

                const vehicleData = {
                        currentDriverId: body.driverId,
                        currentDriverName: driver?.name || null,
                        currentDriverCode: driver?.code || null,
                        currentDriverMobile: driver?.mobile || null,
                        vehicleStatusId: availableVehicleStatus.id,
                    };

                await Promise.all([
                    tx.MST_FLT_Driver.update({ where: { id: body.driverId }, data: driverData }),
                    tx.MST_FLT_Vehicle.update({ where: { id: body.vehicleId }, data: vehicleData }),
                ]);
            } else if (body.vehicleId) {
                await tx.MST_FLT_Vehicle.update({
                    where: { id: body.vehicleId },
                    data: { vehicleStatusId: availableVehicleStatus.id },
                });
            }

            if (Array.isArray(tripIds) && tripIds.length > 0) {
                await tripSheetRepository.updateTripLinks(tx, tripIds, created.id);
            }

            return { message: "TripSheet created successfully", data: created };
        });
    } catch (err) {
        throw commonErrorHandler(err, "TripSheet", "addTripSheet");
    }
};

tripSheetService.updateTripSheet = async (body, id) => {
    return prisma.$transaction(async (tx) => {
        const linkedTrip = await tripSheetRepository.findLinkedTripsForTripSheet(tx, id);
        if (linkedTrip) {
            throw AppError.unprocessable(`TripSheet cannot be edited as trip ${linkedTrip.tripNumber || linkedTrip.id} is already linked to it`);
        }

        const overlap = await tripSheetService.checkOverlap({
            vehicleId: body.vehicleId,
            driverId: body.driverId,
            fromDate: body.fromDate,
            toDate: body.toDate,
            excludeId: id,
        });

        if (overlap) {
            throw AppError.unprocessable("Selected driver or vehicle is already assigned to another trip sheet in this time range");
        }

        const [existing, dnaVehicleStatus, availableVehicleStatus, availableDriverStatus] = await Promise.all([
            tripSheetRepository.findTripSheetById(tx, id),
            tripSheetRepository.findDNAVehicleStatus(tx),
            tripSheetRepository.findAvailableVehicleStatus(tx),
            tripSheetRepository.findAvailableDriverStatus(tx),
        ]);

        if (!dnaVehicleStatus) throw AppError.notFound("Vehicle status 'DNA' not found");
        if (!availableVehicleStatus) throw AppError.notFound("Vehicle status 'Available' not found");

        const vehicleChanged = body.vehicleId && existing.vehicleId && body.vehicleId !== existing.vehicleId;
        const driverChanged = body.driverId && existing.driverId && body.driverId !== existing.driverId;

        const tripIds = body.tripIds || [];
        delete body.tripIds;
        delete body.shipPointId;

        if (body.helpers !== undefined) {
            body.helpers = mapTripSheetHelpers(body.helpers, true);
        }

        const updated = await tripSheetRepository.updateTripSheet(tx, id, body);

        if (vehicleChanged || driverChanged) {
            const [newDriver, newVehicle] = await Promise.all([
                body.driverId ? tx.MST_FLT_Driver.findUnique({
                    where: { id: body.driverId },
                    select: { id: true, name: true, code: true, mobile: true },
                }) : Promise.resolve(null),
                body.vehicleId ? tx.MST_FLT_Vehicle.findUnique({
                    where: { id: body.vehicleId },
                    select: { id: true, vehicleNumber: true, vehicleStatus: { select: { codeValue: true } } },
                }) : Promise.resolve(null),
            ]);

            const newVehicleCurrentStatus = newVehicle?.vehicleStatus?.codeValue || null;

            const ops = [];

            if (vehicleChanged) {
                // revert old vehicle to DNA
                ops.push(tx.MST_FLT_Vehicle.update({
                    where: { id: existing.vehicleId },
                    data: {
                        vehicleStatusId: dnaVehicleStatus.id,
                        currentDriverId: null,
                        currentDriverName: null,
                        currentDriverCode: null,
                        currentDriverMobile: null,
                    },
                }));
                ops.push(commonUtility.logVehicleEvent(tx, {
                    vehicleId: existing.vehicleId,
                    oldStatus: 'Available',
                    newStatus: 'DNA',
                    remarks: `Removed from TripSheet`,
                    createdBy: body.updateBy || null,
                    tripSheetId: id,
                    documentType: 'TripSheet',
                    documentNumber: updated.tripSheetNumber,
                }));
                // set new vehicle to Available
                ops.push(tx.MST_FLT_Vehicle.update({
                    where: { id: body.vehicleId },
                    data: {
                        vehicleStatusId: availableVehicleStatus.id,
                        currentDriverId: body.driverId || null,
                        currentDriverName: newDriver?.name || null,
                        currentDriverCode: newDriver?.code || null,
                        currentDriverMobile: newDriver?.mobile || null,
                    },
                }));
                ops.push(commonUtility.logVehicleEvent(tx, {
                    vehicleId: body.vehicleId,
                    oldStatus: newVehicleCurrentStatus,
                    newStatus: 'Available',
                    remarks: `Assigned to TripSheet`,
                    createdBy: body.updateBy || null,
                    tripSheetId: id,
                    documentType: 'TripSheet',
                    documentNumber: updated.tripSheetNumber,
                }));
            }

            if (driverChanged) {
                // revert old driver cross-reference
                ops.push(tx.MST_FLT_Driver.update({
                    where: { id: existing.driverId },
                    data: {
                        assignedVehicleId: null,
                        assignedVehicleNumber: null,
                    },
                }));
                // update new driver cross-reference
                ops.push(tx.MST_FLT_Driver.update({
                    where: { id: body.driverId },
                    data: {
                        assignedVehicleId: body.vehicleId || null,
                        assignedVehicleNumber: newVehicle?.vehicleNumber || null,
                    },
                }));
            }

            await Promise.all(ops);
        }

        if (Array.isArray(tripIds) && tripIds.length > 0) {
            await tripSheetRepository.updateTripLinks(tx, tripIds, id);
        }

        return { message: "TripSheet updated successfully", data: updated };
    });
};

tripSheetService.operationalClose = async (id, body = {}) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const targetId = id || body.id || body.tripSheetId;
            if (!targetId) throw AppError.badRequest("Trip sheet ID is required");

            const existing = await tx.FLT_TripSheet_Header.findUnique({
                where: { id: targetId },
                select: { id: true, clientId: true, operationalClosedAt: true, financialClosedAt: true },
            });
            if (!existing) throw AppError.notFound("Trip sheet not found");
            if (existing.operationalClosedAt) throw AppError.unprocessable("Trip sheet is already operationally closed");

            // Check if any linked trip inside this tripsheet is still open
            const openTrips = await tx.OPS_PE_TRIP_HEADER.findMany({
                where: {
                    tripSheetId: targetId,
                    isCancelled: false,
                    status: {
                        codeValue: {
                            notIn: CLOSED_TRIP_STATUS_VALUES,
                        },
                    },
                },
                select: { id: true, tripNumber: true, status: { select: { codeValue: true } } },
            });

            if (openTrips.length > 0) {
                const openTripNumbers = openTrips.map((t) => t.tripNumber || t.id).join(", ");
                throw AppError.badRequest(
                    `Cannot operationally close trip sheet. All linked trips must be closed first. Open trip(s) found: ${openTripNumbers}`
                );
            }

            const status = await tripSheetRepository.findOperationalClosedStatus(tx);
            if (!status) {
                throw AppError.notFound("TripSheet status 'Operational Close' not found in General Codes");
            }

            const updated = await tx.FLT_TripSheet_Header.update({
                where: { id: targetId },
                data: {
                    statusId:             status.id,
                    operationalClosedAt:  new Date(),
                    updateBy:             body.updateBy || body.createdBy || "System",
                    updateAt:             new Date(),
                },
            });

            return { message: "Trip sheet operationally closed successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, "TripSheet", "operationalClose");
    }
};

// =========================================================================
// TripSheet Settlement Helpers
// =========================================================================

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;

const toNum = (val, defaultVal = 0) => {
    const n = Number(val);
    return isNaN(n) ? defaultVal : n;
};

/**
 * Group advances, expenses, and ORMs by tripId into O(1) Maps
 */
function groupTripEntities(advances = [], expenses = [], orms = []) {
    const advancesByTrip = new Map();
    for (const adv of advances) {
        if (!adv.tripId) continue;
        if (!advancesByTrip.has(adv.tripId)) advancesByTrip.set(adv.tripId, []);
        advancesByTrip.get(adv.tripId).push(adv);
    }

    const expensesByTrip = new Map();
    for (const exp of expenses) {
        if (!exp.tripId) continue;
        if (!expensesByTrip.has(exp.tripId)) expensesByTrip.set(exp.tripId, []);
        expensesByTrip.get(exp.tripId).push(exp);
    }

    const ormByTrip = new Map();
    const unassignedOrms = [];
    for (const orm of orms) {
        if (orm.tripId) {
            if (!ormByTrip.has(orm.tripId)) ormByTrip.set(orm.tripId, []);
            ormByTrip.get(orm.tripId).push(orm);
        } else {
            unassignedOrms.push(orm);
        }
    }

    return { advancesByTrip, expensesByTrip, ormByTrip, unassignedOrms };
}

/**
 * Compute trip-level financial breakdown and aggregate totals
 */
function computeTripBreakdown(trips = [], { advancesByTrip, expensesByTrip, ormByTrip }) {
    let totalBudget = 0;
    let budgetedCash = 0;
    let budgetedHsdLtr = 0;

    let totalRequestedCash = 0;
    let totalApprovedCash = 0;
    let totalCashAdvance = 0;
    let totalHsdLitre = 0;
    let totalHsdCost = 0;

    let totalApprovedTripExpenses = 0;
    let totalApprovedOrmByDriver = 0;

    const tripsBreakdown = trips.map((trip) => {
        // 1. Budget Assignment
        const budgetItem = trip.budgetAssignments?.[0] || trip.tripBudgetAssignments?.[0] || null;
        const bCash = round2(budgetItem?.budgetedAdvCash || 0);
        const bHsd = round2(budgetItem?.budgetedHSD || 0);
        const bTotal = round2(budgetItem?.budgetAmount || (bCash + bHsd * 90));

        totalBudget += bTotal;
        budgetedCash += bCash;
        budgetedHsdLtr += bHsd;

        // 2. Advances (Separating Cash vs Fuel)
        const tripAdvs = advancesByTrip.get(trip.id) || [];
        let tripReqCash = 0;
        let tripApprCash = 0;
        let tripCashAdv = 0;
        let tripHsdLtr = 0;
        let tripHsdCost = 0;

        for (const adv of tripAdvs) {
            const advType = String(adv.advanceType?.advanceType?.codeValue || "").toLowerCase();
            const isFuel = advType.includes("diesel") || advType.includes("hsd") || advType.includes("fuel");

            if (isFuel || (adv.hsdLtr && adv.hsdLtr > 0)) {
                const ltr = toNum(adv.hsdLtr);
                const rate = toNum(adv.hsdRatePerLitre, 90);
                const cost = toNum(adv.disburseAmount, ltr * rate);
                tripHsdLtr += ltr;
                tripHsdCost += cost;
            } else {
                const req = toNum(adv.advanceAmount);
                const appr = toNum(adv.approvedAmount || adv.advanceAmount);
                const disb = toNum(adv.disburseAmount || adv.advanceAmount);
                tripReqCash += req;
                tripApprCash += appr;
                tripCashAdv += disb;
            }
        }

        totalRequestedCash += tripReqCash;
        totalApprovedCash += tripApprCash;
        totalCashAdvance += tripCashAdv;
        totalHsdLitre += tripHsdLtr;
        totalHsdCost += tripHsdCost;

        // 3. Approved Expenses (Separate general trip expenses from auto-generated ORM expenses)
        const tripExps = expensesByTrip.get(trip.id) || [];
        let tripApprovedExp = 0;
        let autoGeneratedOrmExp = 0;
        for (const exp of tripExps) {
            const status = String(exp.approvalStatus || "").toLowerCase();
            if (status === "approved" || (!exp.approvalStatus && exp.expenseAmount)) {
                const amt = toNum(exp.approvedAmount || exp.expenseAmount);
                const isOrmExp = String(exp.expenseType?.codeValue || "").toUpperCase() === "ORM" ||
                                 String(exp.remarks || "").toLowerCase().includes("auto-generated from orm");
                if (isOrmExp) {
                    autoGeneratedOrmExp += amt;
                } else {
                    tripApprovedExp += amt;
                }
            }
        }

        // 4. Approved ORM (only where paidByDriver === true)
        const tripOrms = ormByTrip.get(trip.id) || [];
        let tripOrmPaidByDriver = 0;
        for (const orm of tripOrms) {
            if (orm.paidByDriver === true) {
                tripOrmPaidByDriver += toNum(orm.approvedAmount || orm.paidAmount || orm.approxAmount);
            }
        }

        // De-duplicate: If ORM was already auto-generated into Trip Expense Request, use max to prevent double-counting
        const effectiveOrmPaidByDriver = Math.max(tripOrmPaidByDriver, autoGeneratedOrmExp);

        totalApprovedTripExpenses += tripApprovedExp;
        totalApprovedOrmByDriver += effectiveOrmPaidByDriver;

        const totalExpenditure = round2(tripApprovedExp + effectiveOrmPaidByDriver);
        const tripNetBalance = round2(tripCashAdv - totalExpenditure);

        return {
            tripId: trip.id,
            tripNumber: trip.tripNumber,
            source: trip.source || "N/A",
            destination: trip.destination || "N/A",
            routeName: trip.routeName || null,
            routeKm: round2(trip.routeKm || 0),
            loadStatus: trip.loadStatus || "EMPTY",
            tripStatus: trip.status?.codeValue || "Unknown",
            budget: {
                budgetedCash: round2(bCash),
                budgetedHsdLtr: round2(bHsd),
                budgetTotal: round2(bTotal),
            },
            advances: {
                requestedCash: round2(tripReqCash),
                approvedCash: round2(tripApprCash),
                cashAdvance: round2(tripCashAdv),
                disbursedCash: round2(tripCashAdv),
                balanceCash: round2(Math.max(0, tripApprCash - tripCashAdv)),
                hsdLitre: round2(tripHsdLtr),
                hsdCost: round2(tripHsdCost),
            },
            expenses: {
                tripExpensesApproved: round2(tripApprovedExp),
                ormPaidByDriverApproved: round2(effectiveOrmPaidByDriver),
                totalExpenditure,
            },
            tripNetBalance,
        };
    });

    return {
        tripsBreakdown,
        totals: {
            totalBudget: round2(totalBudget),
            budgetedCash: round2(budgetedCash),
            budgetedHsdLtr: round2(budgetedHsdLtr),
            totalRequestedCash: round2(totalRequestedCash),
            totalApprovedCash: round2(totalApprovedCash),
            totalCashAdvance: round2(totalCashAdvance),
            totalPendingAdvanceDisbursement: round2(Math.max(0, totalApprovedCash - totalCashAdvance)),
            totalHsdLitre: round2(totalHsdLitre),
            totalHsdCost: round2(totalHsdCost),
            totalApprovedTripExpenses: round2(totalApprovedTripExpenses),
            totalApprovedOrmByDriver: round2(totalApprovedOrmByDriver),
        },
    };
}

/**
 * Determine settlement net amount, action, and human-readable description
 */
function resolveSettlementAction(netSettlementAmount) {
    if (netSettlementAmount > 0) {
        return {
            settlementAction: "RECOVER_FROM_DRIVER",
            description: `Driver has excess cash advance of ₹${netSettlementAmount.toLocaleString("en-IN")} to return to the company.`,
        };
    }
    if (netSettlementAmount < 0) {
        const absAmt = Math.abs(netSettlementAmount);
        return {
            settlementAction: "PAYABLE_TO_DRIVER",
            description: `Company has to reimburse ₹${absAmt.toLocaleString("en-IN")} to driver for out-of-pocket expenses.`,
        };
    }
    return {
        settlementAction: "NIL_SETTLEMENT",
        description: "All advances and approved expenses are balanced.",
    };
}

/**
 * Fetch and compute full settlement preview and financial breakdown for a TripSheet
 */
tripSheetService.getTripSheetSettlementDetails = async (id, context = {}) => {
    try {
        const targetId = id;
        if (!targetId) throw AppError.badRequest("Trip sheet ID is required");

        // 1. Fetch TripSheet with Relations
        const tripSheet = await tripSheetRepository.fetchTripSheetWithRelations(prisma, targetId);
        if (!tripSheet) {
            throw AppError.notFound("Trip sheet not found");
        }

        // 2. Fetch Linked Trips
        const trips = await tripSheetRepository.fetchTripsForTripSheet(prisma, targetId);
        const tripIds = trips.map((t) => t.id);

        // 3. Fetch Advances, Expenses, and ORMs concurrently
        const [advances, expenses, orms] = await Promise.all([
            tripSheetRepository.fetchAdvancesForTrips(prisma, tripIds),
            tripSheetRepository.fetchExpensesForTrips(prisma, tripIds),
            tripSheetRepository.fetchOrmForTripSheet(prisma, { tripSheetId: targetId, tripIds }),
        ]);

        // 4. Group data into O(1) Maps
        const tripGroups = groupTripEntities(advances, expenses, orms);

        // 5. Compute Trip-level Breakdown & Totals
        const { tripsBreakdown, totals } = computeTripBreakdown(trips, tripGroups);

        // Account for any unassigned ORMs (linked to TripSheet directly)
        let unassignedOrmTotal = 0;
        for (const orm of tripGroups.unassignedOrms) {
            if (orm.paidByDriver === true) {
                unassignedOrmTotal += toNum(orm.approvedAmount || orm.paidAmount || orm.approxAmount);
            }
        }
        const totalOrmPaidByDriver = round2(totals.totalApprovedOrmByDriver + unassignedOrmTotal);

        // 6. Net Financial Settlement Summary
        const totalDriverExpenditure = round2(totals.totalApprovedTripExpenses + totalOrmPaidByDriver);
        const netSettlementAmount = round2(totals.totalCashAdvance - totalDriverExpenditure);
        const { settlementAction, description } = resolveSettlementAction(netSettlementAmount);
        const hsdVarianceLitre = round2(totals.totalHsdLitre - totals.budgetedHsdLtr);

        // 7. Format Detailed Advance, Expense & ORM lists with signed URLs
        const detailedAdvanceList = advances.map((a) => {
            const isOrm = String(a.remarks || "").toLowerCase().includes("auto-generated from orm") ||
                          String(a.advancePurpose?.subAdvType || "").toUpperCase() === "ORM";
            const advType = String(a.advanceType?.advanceType?.codeValue || "").toLowerCase();
            const isFuel = advType.includes("diesel") || advType.includes("hsd") || advType.includes("fuel");
            const requested = toNum(a.advanceAmount);
            const approved = toNum(a.approvedAmount || a.advanceAmount);
            const disbursed = toNum(a.disburseAmount || (isOrm ? a.advanceAmount : 0));
            const balance = toNum(a.balanceAmount, Math.max(0, approved - disbursed));

            return {
                id: a.id,
                advanceRequestNo: a.advanceRequestNo,
                requestDate: a.requestDate,
                tripId: a.tripId,
                advanceType: a.advanceType?.advanceType?.codeValue || "Route Advance",
                advancePurpose: a.advancePurpose?.subAdvType || (isFuel ? "Diesel" : "Cash"),
                isFuelAdvance: isFuel,
                isOrmAdvance: isOrm,
                requestedAmount: round2(requested),
                approvedAmount: round2(approved),
                disbursedAmount: round2(disbursed),
                balanceAmount: round2(balance),
                status: a.status?.codeValue || "Approved",
                remarks: a.remarks || null,
            };
        });

        const detailedExpenseList = expenses.map((e) => ({
            id: e.id,
            expenseRequestNo: e.expenseRequestNo,
            expenseDate: e.expenseDate,
            tripId: e.tripId,
            expenseType: e.expenseType?.codeValue || "General Expense",
            claimedAmount: round2(e.expenseAmount),
            approvedAmount: round2(e.approvedAmount || e.expenseAmount),
            approvalStatus: e.approvalStatus || "Pending",
            expenseStatus: e.expenseStatus || "Suspense",
            remarks: e.remarks || null,
            attachments: mapAttachmentsWithSignedUrl(e.attachments || []),
        }));

        const detailedOrmList = orms.map((o) => ({
            id: o.id,
            ormNumber: o.ormNumber,
            ormDate: o.ormDate,
            tripId: o.tripId,
            tripSheetId: o.tripSheetId,
            ormType: o.ormType?.codeValue || "General Maintenance",
            ormNature: o.ormNature?.codeValue || null,
            ormPlace: o.ormPlace || null,
            approxAmount: round2(o.approxAmount),
            approvedAmount: round2(o.approvedAmount || o.paidAmount || o.approxAmount),
            paidByDriver: Boolean(o.paidByDriver),
            vendorName: o.vendorName || null,
            status: o.status?.codeValue || "Unknown",
            attachments: mapAttachmentsWithSignedUrl(o.attachments || []),
        }));

        const isOperationallyClosed = Boolean(tripSheet.operationalClosedAt);
        const isFinanciallyClosed = Boolean(tripSheet.financialClosedAt);

        return {
            tripSheetId: tripSheet.id,
            tripSheetNumber: tripSheet.tripSheetNumber,
            tripSheetStatus: tripSheet.status?.codeValue || "Unknown",
            isOperationallyClosed,
            isFinanciallyClosed,
            isReadyForFinancialClose: isOperationallyClosed && !isFinanciallyClosed,
            vehicle: {
                id: tripSheet.vehicle?.id || tripSheet.vehicleId,
                vehicleNumber: tripSheet.vehicle?.vehicleNumber || "N/A",
                vehicleType: tripSheet.vehicle?.vehicleType?.codeValue || null,
            },
            driver: {
                id: tripSheet.driver?.id || tripSheet.driverId,
                driverName: tripSheet.driver?.name || "N/A",
                driverCode: tripSheet.driver?.code || null,
                mobile: tripSheet.driver?.mobile || null,
                licenseNumber: tripSheet.driver?.licenseNumber || null,
            },
            branch: {
                id: tripSheet.branch?.id || tripSheet.branchId,
                name: tripSheet.branch?.name || null,
                code: tripSheet.branch?.branchCode || null,
            },
            timeline: {
                fromDate: tripSheet.fromDate,
                toDate: tripSheet.toDate,
                operationalClosedAt: tripSheet.operationalClosedAt,
                financialClosedAt: tripSheet.financialClosedAt,
            },
            financialSummary: {
                totalBudgetAmount: totals.totalBudget,
                totalCashAdvanceGiven: totals.totalCashAdvance,
                advancesSummary: {
                    totalRequestedCash: totals.totalRequestedCash,
                    totalApprovedCash: totals.totalApprovedCash,
                    totalDisbursedCash: totals.totalCashAdvance,
                    pendingDisbursementCash: totals.totalPendingAdvanceDisbursement,
                },
                expensesBreakdown: {
                    tripExpensesApproved: totals.totalApprovedTripExpenses,
                    ormPaidByDriverApproved: totalOrmPaidByDriver,
                    totalDriverExpenditure,
                },
                dieselSummary: {
                    budgetedHsdLitre: totals.budgetedHsdLtr,
                    actualHsdLitreGiven: totals.totalHsdLitre,
                    varianceLitre: hsdVarianceLitre,
                    totalHsdCost: totals.totalHsdCost,
                },
                settlementCalculation: {
                    totalCashAdvance: totals.totalCashAdvance,
                    totalApprovedExpenses: totalDriverExpenditure,
                    netAmount: Math.abs(netSettlementAmount),
                    signedNetAmount: netSettlementAmount,
                    settlementAction,
                    description,
                },
            },
            tripsBreakdown,
            detailedAdvanceList,
            detailedExpenseList,
            detailedOrmList,
        };
    } catch (err) {
        throw commonErrorHandler(err, "TripSheet", "getTripSheetSettlementDetails");
    }
};

/**
 * Execute atomic financial settlement and close the TripSheet
 */
tripSheetService.financialClose = async (id, body = {}) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const targetId = id || body.id || body.tripSheetId;
            if (!targetId) throw AppError.badRequest("Trip sheet ID is required");

            const existing = await tx.FLT_TripSheet_Header.findUnique({
                where: { id: targetId },
                select: { id: true, clientId: true, operationalClosedAt: true, financialClosedAt: true },
            });
            if (!existing) throw AppError.notFound("Trip sheet not found");
            if (!existing.operationalClosedAt) {
                throw AppError.unprocessable("Trip sheet must be operationally closed before financial close");
            }
            if (existing.financialClosedAt) {
                throw AppError.unprocessable("Trip sheet is already financially closed");
            }

            // Fetch linked trips and status concurrently
            const [linkedTrips, status] = await Promise.all([
                tx.OPS_PE_TRIP_HEADER.findMany({
                    where: { tripSheetId: targetId, isCancelled: false },
                    select: { id: true },
                }),
                tripSheetRepository.findFinancialClosedStatus(tx),
            ]);

            if (!status) {
                throw AppError.notFound("TripSheet status 'Financial Close' not found in General Codes");
            }

            const tripIds = linkedTrips.map((t) => t.id);
            const updateBy = body.updateBy || body.createdBy || "System";

            // Settle all linked Trip Expense Requests in batch
            if (tripIds.length > 0) {
                await tripSheetRepository.settleTripExpenses(tx, tripIds, updateBy);
            }

            const updated = await tx.FLT_TripSheet_Header.update({
                where: { id: targetId },
                data: {
                    statusId:           status.id,
                    financialClosedAt:  new Date(),
                    updateBy,
                    updateAt:           new Date(),
                },
            });

            return {
                message: "Trip sheet settled and financially closed successfully",
                data: updated,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "TripSheet", "financialClose");
    }
};

module.exports = tripSheetService;

