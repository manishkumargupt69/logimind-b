const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const itemWorkGroupService = {};

async function ensureItemWorkGroupIsUnique(tx, body, excludeId = null) {
    const duplicate = await tx.MST_FLT_Item_Work_Group.findFirst({
        where: {
            ...(excludeId ? { id: { not: excludeId } } : {}),
            itemWorkGroupId: body.itemWorkGroupId,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
    });

    if (duplicate) {
        throw AppError.badRequest("Item work group already exists");
    }
}

async function ensureQuickCodeExists(tx, itemWorkGroupId) {
    const quickCode = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            id: itemWorkGroupId,
            deleted: false,
        },
        select: { id: true, codeValue: true },
    });

    if (!quickCode) {
        throw AppError.notFound("Item work group quick code not found");
    }

    return quickCode;
}

itemWorkGroupService.addItemWorkGroup = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const quickCode = await ensureQuickCodeExists(tx, body.itemWorkGroupId);
            if (!body.itemWorkGroupName && quickCode?.codeValue) {
                body.itemWorkGroupName = quickCode.codeValue;
            }
            await ensureItemWorkGroupIsUnique(tx, body);

            const createdItemWorkGroup = await tx.MST_FLT_Item_Work_Group.create({
                data: body,
                include: { itemWorkGroup: true },
            });

            return {
                message: "Item work group added successfully",
                data: createdItemWorkGroup,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "ItemWorkGroup", "addItemWorkGroup");
    }
};

itemWorkGroupService.updateItemWorkGroup = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingItemWorkGroup = await tx.MST_FLT_Item_Work_Group.findUnique({
                where: { id },
            });

            if (!existingItemWorkGroup || existingItemWorkGroup.deleted) {
                throw AppError.notFound("Item work group not found");
            }

            const requestedByRole = body.requestedByRole;
            delete body.requestedByRole;

            if (requestedByRole !== "Super Admin" && body.clientId !== existingItemWorkGroup.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            const effectiveData = { ...existingItemWorkGroup, ...body };
            const quickCode = await ensureQuickCodeExists(tx, effectiveData.itemWorkGroupId);
            if (!effectiveData.itemWorkGroupName && quickCode?.codeValue) {
                effectiveData.itemWorkGroupName = quickCode.codeValue;
                body.itemWorkGroupName = quickCode.codeValue;
            }
            await ensureItemWorkGroupIsUnique(tx, effectiveData, id);

            const updatedItemWorkGroup = await tx.MST_FLT_Item_Work_Group.update({
                where: { id },
                data: {
                    ...body,
                    updateAt: new Date(),
                },
                include: { itemWorkGroup: true },
            });

            return {
                message: "Item work group updated successfully",
                data: updatedItemWorkGroup,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "ItemWorkGroup", "updateItemWorkGroup");
    }
};

module.exports = itemWorkGroupService;
