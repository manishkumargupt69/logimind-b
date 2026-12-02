const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const ghuService = {};

ghuService.addGHU = async (body) => {
    try {
        return prisma.$transaction(async (tx) => {

            const item = await tx.MST_INV_Item.findUnique({
                where: { id: body.ghuCodeId },
            });

            if (!item || item.ghu !== true) {
                throw AppError.badRequest("Selected GHU Code must be an item where GHU = Yes");
            }

            body.code = await commonUtil.autoGenerateCode(
                "MST_OPS_GHU",
                "GHU",
                "code",
                body.clientId,
                body.companyId
            );

            body.nameCode = item.itemName + " (" + body.code + ")";

            if (Array.isArray(body.equipment) && ( body.equipment.length > 0 || body.equipment.length === 0))  {
                body.equipment = {
                    create: body.equipment.map((e) => ({
                        equipmentId: e.equipmentId,
                        quantity: e.quantity || 1,
                        instruction : e.instruction || ""
                    })),
                }
            }

            const incompatibility = body.incompatibility || body.compatibilitiesFrom;
            delete body.incompatibility;
            delete body.compatibilitiesFrom;
            delete body.compatibilitiesTo;

            const ghu = await tx.MST_OPS_GHU.create({
                data: {
                    ...body,
                },
            });

            if (Array.isArray(incompatibility) && (incompatibility.length > 0 || incompatibility.length === 0)) {

                for (const incompatibilityItem of incompatibility) {
                    const otherId = incompatibilityItem.toId;

                    // Save (A → B)
                    await tx.MST_OPS_GHU_Compatbile.create({
                        data: {
                            fromId: ghu.id,
                            toId: otherId,
                            description: incompatibilityItem.description || '',
                        },
                    });

                    // Save reverse (B → A)
                    await tx.MST_OPS_GHU_Compatbile.create({
                        data: {
                            fromId: otherId,
                            toId: ghu.id,
                            description: incompatibilityItem.description || '',
                        },
                    });
                }
            }

            return {
                message: "GHU added successfully",
                data: ghu,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "GHU", "addGHU");
    }
};

ghuService.updateGHU = async (body, id) => {
    try {
        return prisma.$transaction(async (tx) => {
            const existing = await tx.MST_OPS_GHU.findUnique({ where: { id } });

            if (!existing) {
                throw AppError.notFound("GHU not found");
            }

            if (existing.clientId !== body.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            const item = await tx.MST_INV_Item.findUnique({
                where: { id: body.ghuCodeId },
            });

            if (!item || item.ghu !== true) {
                throw AppError.badRequest("Selected GHU Code must be an item where GHU = Yes");
            }

            body.nameCode = item.itemName + " (" + existing.code + ")";

            if (Array.isArray(body.equipment) &&  (body.equipment.length === 0 || body.equipment.length > 0)) {
                body.equipment = {
                    deleteMany: {},
                    create: body.equipment.map((e) => ({
                        equipmentId: e.equipmentId,
                        quantity: e.quantity || 1,
                        instruction : e.instruction || ""
                    })),
                }
            }

            delete body.id;

            const incompatibility = body.incompatibility || body.compatibilitiesFrom;
            delete body.incompatibility;
            delete body.compatibilitiesFrom;
            delete body.compatibilitiesTo;

            const updated = await tx.MST_OPS_GHU.update({
                where: { id },
                data: {
                    ...body,
                },
            });

            if (Array.isArray(incompatibility)) {
                // Delete existing relationships
                await tx.MST_OPS_GHU_Compatbile.deleteMany({
                    where: {
                        OR: [
                            { fromId: id },
                            { toId: id },
                        ],
                    }
                });

                // Create new relationships (if any)
                if (incompatibility.length > 0) {
                    const recordsToCreate = [];

                    for (const incompatibilityItem of incompatibility) {
                        if (!incompatibilityItem.toId) continue;  // Skip invalid records

                        // Forward (A → B)
                        recordsToCreate.push({
                            fromId: id,
                            toId: incompatibilityItem.toId,
                            description: incompatibilityItem.description || '',
                        });

                        // Reverse (B → A)
                        recordsToCreate.push({
                            fromId: incompatibilityItem.toId,
                            toId: id,
                            description: incompatibilityItem.description || '',
                        });
                    }

                    // Bulk insert
                    if (recordsToCreate.length > 0) {
                        await tx.MST_OPS_GHU_Compatbile.createMany({
                            data: recordsToCreate,
                            skipDuplicates: true,
                        });
                    }
                }
            }

            return {
                message: "GHU updated successfully",
                data: updated,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "GHU", "updateGHU");
    }
};

module.exports = ghuService;

