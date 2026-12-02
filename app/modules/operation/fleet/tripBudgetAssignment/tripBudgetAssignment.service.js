const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { resolveBudgetMatrix } = require('../trip/trip.service');

const refreshBudget = async (id, user) => {
    return prisma.$transaction(async (tx) => {
        const assignment = await tx.FLT_Trip_Budget_Assignment.findUnique({
            where: { id },
            select: { id: true, tripId: true, clientId: true, companyId: true, budgetMatrixId: true, routeKm: true },
        });
        if (!assignment) throw AppError.notFound('Budget assignment not found');

        const trip = await tx.OPS_PE_TRIP_HEADER.findUnique({
            where: { id: assignment.tripId },
            select: {
                id: true,
                vehicleId: true,
                vehicleTypeId: true,
                routeKm: true,
                createdAt: true,
                vehicle: { select: { vehicleNumber: true } },
            },
        });
        if (!trip) throw AppError.notFound('Trip not found');

        // Use stored routeKm from assignment (historical snapshot); fall back to trip
        const routeKm = Number(assignment.routeKm || trip.routeKm || 0);

        // If assignment already has a budgetMatrixId, use it directly.
        // Otherwise run the same lookup logic as create-time.
        let budgetMatrix = null;
        if (assignment.budgetMatrixId) {
            budgetMatrix = await tx.MST_FLT_Budget_Matrix.findUnique({
                where: { id: assignment.budgetMatrixId },
            });
        }

        if (!budgetMatrix) {
            budgetMatrix = await resolveBudgetMatrix(tx, {
                clientId: assignment.clientId,
                companyId: assignment.companyId,
                vehicleNumber: trip.vehicle?.vehicleNumber || null,
                vehicleTypeId: trip.vehicleTypeId,
                effectiveDate: trip.createdAt,
            });
        }

        const hasBudget       = Boolean(budgetMatrix);
        const cashPerKm       = hasBudget ? Number(budgetMatrix.cashPerKm || 0) : 0;
        const fuelAvgKmPerLtr = hasBudget ? Number(budgetMatrix.fuelAvgKmPerLtr || 0) : 0;
        const budgetedHSD     = parseFloat((routeKm / fuelAvgKmPerLtr).toFixed(2));       
        const budgetAmount    = cashPerKm * routeKm;

        const updated = await tx.FLT_Trip_Budget_Assignment.update({
            where: { id },
            data: {
                budgetedHSD,
                budgetedAdvCash: budgetAmount,
                budgetAmount,
                routeKm,
                budgetMatrixId: hasBudget ? budgetMatrix.id : null,
                remarks: hasBudget
                    ? 'Budget recalculated on manual refresh'
                    : 'No budget matrix found on manual refresh',
                lastUpdatedBy: user.name,
                updateBy: user.name,
                updateAt: new Date(),
            },
        });

        await tx.OPS_PE_TRIP_HEADER.update({
            where: { id: assignment.tripId },
            data: { advanceBudgetMatrixId: hasBudget ? budgetMatrix.id : null },
        });

        return {
            message: hasBudget ? 'Budget refreshed successfully' : 'No budget matrix found; budgets unchanged',
            data: updated,
        };
    });
};

module.exports = { refreshBudget };
