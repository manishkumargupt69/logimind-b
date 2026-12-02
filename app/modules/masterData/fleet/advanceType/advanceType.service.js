const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const advanceTypeService = {};

async function ensureAdvanceTypeIsUnique(tx, body, excludeId = null) {
    const duplicate = await tx.MST_FLT_Advance_Type.findFirst({
        where: {
            ...(excludeId ? { id: { not: excludeId } } : {}),
            advanceTypeId: body.advanceTypeId,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false
        },
    });

    if (duplicate) {
        throw AppError.badRequest("Advance type already exists");
    }
}

advanceTypeService.addAdvanceType = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            await ensureAdvanceTypeIsUnique(tx, body);

            const createdAdvanceType = await tx.MST_FLT_Advance_Type.create({
                data: body,
            });

            return {
                message: "Advance type added successfully",
                data: createdAdvanceType,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "AdvanceType", "addAdvanceType");
    }
};

advanceTypeService.updateAdvanceType = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingAdvanceType = await tx.MST_FLT_Advance_Type.findUnique({
                where: { id },
            });

            if (!existingAdvanceType || existingAdvanceType.deleted) {
                throw AppError.notFound("Advance type not found");
            }

            const requestedByRole = body.requestedByRole;
            delete body.requestedByRole;

            if (requestedByRole !== "Super Admin" && body.clientId !== existingAdvanceType.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            if (body.advanceTypeId !== undefined) {
                await ensureAdvanceTypeIsUnique(tx, { ...existingAdvanceType, ...body }, id);
            }

            const updatedAdvanceType = await tx.MST_FLT_Advance_Type.update({
                where: { id },
                data: {
                    ...body,
                    updateAt: new Date(),
                },
            });

            return {
                message: "Advance type updated successfully",
                data: updatedAdvanceType,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "AdvanceType", "updateAdvanceType");
    }
};

module.exports = advanceTypeService;
