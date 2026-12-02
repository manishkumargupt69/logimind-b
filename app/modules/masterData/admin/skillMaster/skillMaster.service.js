const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const skillMasterService = {};

const SKILL_MASTER_INCLUDE = {
    workGroup: true,
    details: {
        include: {
            workSubGroup: true,
            skillSets: {
                include: {
                    skillSet: true,
                },
            },
        },
    },
};

const normalizeSkillSetIds = (skillSets = []) => {
    if (!Array.isArray(skillSets)) {
        return [];
    }

    return [...new Set(
        skillSets
            .map((item) => (typeof item === "string" ? item : item?.skillSetId))
            .filter(Boolean)
    )];
};

const buildDetailCreatePayload = (details = []) => {
    if (!Array.isArray(details)) {
        return undefined;
    }

    const create = details
        .filter((detail) => detail?.workSubGroupId)
        .map((detail) => {
            const payload = {
                workSubGroupId: detail.workSubGroupId,
                skillDescription: detail.skillDescription ?? null,
            };

            const skillSetIds = normalizeSkillSetIds(detail.skillSets);
            if (skillSetIds.length > 0) {
                payload.skillSets = {
                    create: skillSetIds.map((skillSetId) => ({ skillSetId })),
                };
            }

            return payload;
        });

    return { create };
};

skillMasterService.addSkillMaster = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_ADM_Skill_Master_Header.findFirst({
                where: {
                    workGroupId: body.workGroupId,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    deleted: false,
                },
            });

            if (existing) {
                throw AppError.badRequest("Skill master already exists for this work group");
            }

            const data = {
                workGroupId: body.workGroupId,
                companyId: body.companyId,
                clientId: body.clientId,
                createdByRole: body.createdByRole,
                createdById: body.createdById,
                createdBy: body.createdBy,
            };

            if (body.details !== undefined) {
                data.details = buildDetailCreatePayload(body.details);
            }

            const created = await tx.MST_ADM_Skill_Master_Header.create({
                data
            });

            return {
                message: "Skill master added successfully",
                data: created,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "SkillMaster", "addSkillMaster");
    }
};

skillMasterService.updateSkillMaster = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_ADM_Skill_Master_Header.findUnique({ where: { id } });

            if (!existing || existing.deleted) {
                throw AppError.notFound("Skill master not found");
            }

            const workGroupId = body.workGroupId || existing.workGroupId;
            const companyId = body.companyId || existing.companyId;
            const clientId = body.clientId || existing.clientId;

            const duplicate = await tx.MST_ADM_Skill_Master_Header.findFirst({
                where: {
                    id: { not: id },
                    workGroupId,
                    companyId,
                    clientId,
                    deleted: false,
                },
            });

            if (duplicate) {
                throw AppError.badRequest("Skill master already exists for this work group");
            }

            const data = {
                ...(body.workGroupId !== undefined ? { workGroupId: body.workGroupId } : {}),
                ...(body.companyId !== undefined ? { companyId: body.companyId } : {}),
                ...(body.clientId !== undefined ? { clientId: body.clientId } : {}),
                updateBy: body.updateBy,
                updateAt: new Date(),
            };

            if (body.details !== undefined) {
                data.details = {
                    deleteMany: {},
                    ...buildDetailCreatePayload(body.details),
                };
            }

            const updated = await tx.MST_ADM_Skill_Master_Header.update({
                where: { id },
                data,
                include: SKILL_MASTER_INCLUDE,
            });

            return {
                message: "Skill master updated successfully",
                data: updated,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "SkillMaster", "updateSkillMaster");
    }
};

module.exports = skillMasterService;
