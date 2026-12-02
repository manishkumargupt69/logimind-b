const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const { validateVehicleDailyKm } = require("./vehicleDailyKM.businessValidator");

const TABLE = "FLT_Vehicle_Daily_Kilometer";

const buildUpdateAuditFields = (user = {}) => ({
    updateBy: user.name || "System",
    updateAt: new Date(),
});

const getCompanyId = (req) => req.headers?.company || req.body?.companyId || null;

const buildValidationRows = (body) => ([{
    rowIndex: 1,
    data: {
        vehicleNumber: body.vehicleNumber,
        date: body.date,
        runKilometer: body.runKilometer,
    },
}]);

const toDayKey = (value) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

const dayBoundsUtc = (value) => {
    const date = value instanceof Date ? value : new Date(value);
    const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())); //if start = 2026-08-13 00:00:00 UTC then 
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1); // end will be 2026-08-14 00:00:00 UTC 
    return { gte: start, lt: end };
};

const buildContext = (req) => ({
    clientId: req.user?.clientId ?? 1000,
    companyId: getCompanyId(req),
});

const buildValidationContext = (context, user, extra = {}) => ({
    ...context,
    createdBy: user.name || "System",
    createdById: user.id || "System",
    createdByRole: user.role || "System",
    ...extra,
});

const refreshVehicleLatestKilometer = async (tx, vehicleId, user) => {
    const latest = await tx[TABLE].findFirst({
        where: { vehicleId },
        orderBy: { date: "desc" },
        select: {
            cbKilometer: true,
            date: true,
        },
    });

    if (!latest) return;

    await tx.MST_FLT_Vehicle.update({
        where: { id: vehicleId },
        data: {
            totalKilometer: latest.cbKilometer,
            totalKilometerDate: latest.date,
            ...buildUpdateAuditFields(user),
        },
    });
};

const runSingleRowValidation = async (body, context, user, extra = {}) => {
    const validationRows = buildValidationRows(body);
    const validationContext = buildValidationContext(context, user, extra);
    const [rowResult] = await validateVehicleDailyKm(validationRows, validationContext, prisma);

    if (!rowResult || rowResult.errors?.length) {
        throw AppError.badRequest((rowResult?.errors || ["Invalid vehicle daily kilometer data"]).join("; "));
    }

    return rowResult;
};

const service = {};

service.addVehicleDailyKilometer = async (req) => {
    try {
        const context = buildContext(req);
        const user = req.user || {};
        const body = req.body || {};

        await runSingleRowValidation(body, context, user, { mode: 'create' });

        const vehicle = await prisma.MST_FLT_Vehicle.findFirst({
            where: {
                clientId: context.clientId === 1000 ? context.clientId : { in: [context.clientId, 1000] },
                ...(context.companyId ? { companyId: context.companyId } : {}),
                vehicleNumber: body.vehicleNumber,
            },
            select: { id: true },
        });

        let saved = null;

        if (vehicle) {
            await prisma.$transaction(async (tx) => {
                await refreshVehicleLatestKilometer(tx, vehicle.id, user);
            });

            saved = await prisma[TABLE].findFirst({
                where: {
                    clientId: context.clientId,
                    ...(context.companyId ? { companyId: context.companyId } : {}),
                    vehicleId: vehicle.id,
                    date: dayBoundsUtc(body.date),
                },
            });
        }

        return {
            message: "Vehicle daily kilometer saved successfully",
            data: saved,
        };
    } catch (err) {
        throw commonErrorHandler(err, "VehicleDailyKilometer", "addVehicleDailyKilometer");
    }
};


service.updateVehicleDailyKilometer = async (req) => {
    try {
        const id = req.params?.id || req.body?.id;
        if (!id) throw AppError.badRequest("id is required");

        const context = buildContext(req);
        const user = req.user || {};

        const existing = await prisma[TABLE].findUnique({
            where: { id },
        });

        if (!existing) throw AppError.notFound("Vehicle daily kilometer not found");
        if (user.role !== "Super Admin" && existing.clientId !== user.clientId) {
            throw AppError.forbidden("You are not authorized to update this record");
        }

        if (req.body?.vehicleNumber && String(req.body.vehicleNumber).trim().toUpperCase() !== String(existing.vehicleNumber).trim().toUpperCase()) {
            throw AppError.badRequest("Vehicle number cannot be changed while updating daily kilometer");
        }

        if (req.body?.date && toDayKey(req.body.date) !== toDayKey(existing.date)) {
            throw AppError.badRequest("Date cannot be changed while updating daily kilometer");
        }

        const effectiveBody = {
            vehicleNumber: existing.vehicleNumber,
            date: existing.date,
            runKilometer: req.body?.runKilometer ?? existing.runKilometer,
        };

        await runSingleRowValidation(effectiveBody, context, user, { mode: 'update', expectedId: id });

        const saved = await prisma[TABLE].findUnique({ where: { id } });
        await prisma.$transaction(async (tx) => {
            await refreshVehicleLatestKilometer(tx, saved.vehicleId, user);
        });

        return {
            message: "Vehicle daily kilometer updated successfully",
            data: saved,
        };
    } catch (err) {
        throw commonErrorHandler(err, "VehicleDailyKilometer", "updateVehicleDailyKilometer");
    }
};

module.exports = service;