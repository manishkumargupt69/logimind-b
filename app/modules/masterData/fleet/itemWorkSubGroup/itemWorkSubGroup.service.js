const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const itemWorkSubGroupService = {};

async function ensureParentItemWorkGroup(tx, body) {
    const itemWorkGroup = await tx.MST_FLT_Item_Work_Group.findFirst({
        where: {
            id: body.itemWorkGroupMasterId,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
        select: { id: true },
    });

    if (!itemWorkGroup) {
        throw AppError.notFound("Item work group not found");
    }
}

async function ensureQuickCodeExists(tx, itemWorkSubGroupId) {
    const quickCode = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            id: itemWorkSubGroupId,
            deleted: false,
        },
        select: { id: true, codeValue: true },
    });

    if (!quickCode) {
        throw AppError.notFound("Item work sub group quick code not found");
    }

    return quickCode;
}

async function ensureItemWorkSubGroupIsUnique(tx, body, excludeId = null) {
    const duplicate = await tx.MST_FLT_Item_Work_Sub_Group.findFirst({
        where: {
            ...(excludeId ? { id: { not: excludeId } } : {}),
            itemWorkGroupMasterId: body.itemWorkGroupMasterId,
            itemWorkSubGroupId: body.itemWorkSubGroupId,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
    });

    if (duplicate) {
        throw AppError.badRequest("Item work sub group already exists");
    }
}

itemWorkSubGroupService.addItemWorkSubGroup = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            await ensureParentItemWorkGroup(tx, body);
            const quickCode = await ensureQuickCodeExists(tx, body.itemWorkSubGroupId);
            if (!body.itemWorkSubGroupName && quickCode?.codeValue) {
                body.itemWorkSubGroupName = quickCode.codeValue;
            }
            await ensureItemWorkSubGroupIsUnique(tx, body);

            const createdItemWorkSubGroup = await tx.MST_FLT_Item_Work_Sub_Group.create({
                data: body,
                include: {
                    itemWorkGroupMaster: true,
                    itemWorkSubGroup: true,
                },
            });

            return {
                message: "Item work sub group added successfully",
                data: createdItemWorkSubGroup,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "ItemWorkSubGroup", "addItemWorkSubGroup");
    }
};

itemWorkSubGroupService.updateItemWorkSubGroup = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingItemWorkSubGroup = await tx.MST_FLT_Item_Work_Sub_Group.findUnique({
                where: { id },
            });

            if (!existingItemWorkSubGroup || existingItemWorkSubGroup.deleted) {
                throw AppError.notFound("Item work sub group not found");
            }

            const requestedByRole = body.requestedByRole;
            delete body.requestedByRole;

            if (requestedByRole !== "Super Admin" && body.clientId !== existingItemWorkSubGroup.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            const effectiveData = { ...existingItemWorkSubGroup, ...body };
            await ensureParentItemWorkGroup(tx, effectiveData);
            const quickCode = await ensureQuickCodeExists(tx, effectiveData.itemWorkSubGroupId);
            if (!effectiveData.itemWorkSubGroupName && quickCode?.codeValue) {
                effectiveData.itemWorkSubGroupName = quickCode.codeValue;
                body.itemWorkSubGroupName = quickCode.codeValue;
            }
            await ensureItemWorkSubGroupIsUnique(tx, effectiveData, id);

            const updatedItemWorkSubGroup = await tx.MST_FLT_Item_Work_Sub_Group.update({
                where: { id },
                data: {
                    ...body,
                    updateAt: new Date(),
                },
                include: {
                    itemWorkGroupMaster: true,
                    itemWorkSubGroup: true,
                },
            });

            return {
                message: "Item work sub group updated successfully",
                data: updatedItemWorkSubGroup,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "ItemWorkSubGroup", "updateItemWorkSubGroup");
    }
};

module.exports = itemWorkSubGroupService;
