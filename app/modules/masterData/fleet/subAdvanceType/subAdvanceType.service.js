const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const subAdvanceTypeService = {};

function applyBooleanDefaults(body) {
    body.withoutTripAllow = body.withoutTripAllow === true;
    body.previousTripAdvance = body.previousTripAdvance === true;
    body.nextTripAdv = body.nextTripAdv === true;
}

function ensureSingleTripAdvanceSelection(body) {
    if (body.previousTripAdvance === true && body.nextTripAdv === true) {
        throw AppError.badRequest("Advance can go on either previous trip or next trip, not both");
    }
}

async function ensureParentAdvanceType(tx, body) {
    const advanceType = await tx.MST_FLT_Advance_Type.findFirst({
        where: {
            id: body.advanceTypeId,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
        select: { id: true },
    });

    if (!advanceType) {
        throw AppError.notFound("Advance type not found");
    }
}

async function ensureSubAdvanceTypeIsUnique(tx, body, excludeId = null) {
    const duplicate = await tx.MST_FLT_Sub_Advance_Type.findFirst({
        where: {
            ...(excludeId ? { id: { not: excludeId } } : {}),
            advanceTypeId: body.advanceTypeId,
            subAdvType: body.subAdvType,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
    });

    if (duplicate) {
        throw AppError.badRequest("Sub advance type already exists");
    }
}

subAdvanceTypeService.addSubAdvanceType = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            applyBooleanDefaults(body);
            ensureSingleTripAdvanceSelection(body);
            await ensureParentAdvanceType(tx, body);
            await ensureSubAdvanceTypeIsUnique(tx, body);

            const createdSubAdvanceType = await tx.MST_FLT_Sub_Advance_Type.create({
                data: body,
                include: { advanceType: true },
            });

            return {
                message: "Sub advance type added successfully",
                data: createdSubAdvanceType,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "SubAdvanceType", "addSubAdvanceType");
    }
};

subAdvanceTypeService.updateSubAdvanceType = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingSubAdvanceType = await tx.MST_FLT_Sub_Advance_Type.findUnique({
                where: { id },
            });

            if (!existingSubAdvanceType || existingSubAdvanceType.deleted) {
                throw AppError.notFound("Sub advance type not found");
            }

            const requestedByRole = body.requestedByRole;
            delete body.requestedByRole;

            if (requestedByRole !== "Super Admin" && body.clientId !== existingSubAdvanceType.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            const effectiveData = {
                ...existingSubAdvanceType,
                ...body,
            };

            ensureSingleTripAdvanceSelection(effectiveData);
            await ensureParentAdvanceType(tx, effectiveData);
            await ensureSubAdvanceTypeIsUnique(tx, effectiveData, id);

            if (body.withoutTripAllow !== undefined) {
                body.withoutTripAllow = body.withoutTripAllow === true;
            }
            if (body.previousTripAdvance !== undefined) {
                body.previousTripAdvance = body.previousTripAdvance === true;
            }
            if (body.nextTripAdv !== undefined) {
                body.nextTripAdv = body.nextTripAdv === true;
            }

            const updatedSubAdvanceType = await tx.MST_FLT_Sub_Advance_Type.update({
                where: { id },
                data: {
                    ...body,
                    updateAt: new Date(),
                },
                include: { advanceType: true },
            });

            return {
                message: "Sub advance type updated successfully",
                data: updatedSubAdvanceType,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "SubAdvanceType", "updateSubAdvanceType");
    }
};

subAdvanceTypeService.deleteSubAdvanceType = async (ids, user) => {
    try {
        if (!ids || ids.length === 0) throw AppError.badRequest("No IDs provided for deletion");

        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_FLT_Sub_Advance_Type.findMany({
                where: { id: { in: ids }, deleted: false },
                select: { id: true, clientId: true },
            });

            if (existing.length === 0) throw AppError.notFound("Sub advance type not found");

            if (user.role !== "Super Admin") {
                const unauthorized = existing.find(r => r.clientId !== user.clientId);
                if (unauthorized) throw AppError.forbidden("You are not authorized to delete this record");
            }

            const result = await tx.MST_FLT_Sub_Advance_Type.updateMany({
                where: { id: { in: ids }, deleted: false },
                data: {
                    deleted: true,
                    deletedBy: user.name || "System",
                    deletedAt: new Date(),
                    advanceTypeId: null,
                },
            });

            return { message: "Sub advance type deleted successfully", data: result };
        });
    } catch (err) {
        throw commonErrorHandler(err, "SubAdvanceType", "deleteSubAdvanceType");
    }
};

module.exports = subAdvanceTypeService;
