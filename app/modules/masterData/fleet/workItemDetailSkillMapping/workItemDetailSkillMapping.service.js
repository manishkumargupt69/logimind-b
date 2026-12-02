const workItemService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const normalizeSkillIds = (skills = []) => {
    if (!Array.isArray(skills)) return [];
    return [
        ...new Set(
            skills
                .map((skill) => (typeof skill === "string" ? skill : skill?.skillId))
                .filter(Boolean)
        ),
    ];
};

async function prepareWorkItemData(tx, req, existing = null) {
    const { skills, ...workItemData } = req.body || {};
    const isEdit = Boolean(existing);
    const id = existing?.id;


    //  Duplicate Check — same work item under same work group
    const duplicate = await tx.MST_FLT_Work_Item_Skill_Mapping_Detail.findFirst({
        where: {
            maintenanceWorkGroupId: workItemData.maintenanceWorkGroupId ?? existing?.maintenanceWorkGroupId,
            workSubGroupId: workItemData.workSubGroupId ?? existing?.workSubGroupId,
            workItemId: workItemData.workItemId ?? existing?.workItemId,
            ...(isEdit ? { id: { not: id } } : {}),
        },
    });

    if (duplicate) {
        throw AppError.badRequest("This work item is already mapped under the selected work group");
    }

    const payload = {
        ...workItemData,
        maintenanceWorkGroupId: workItemData.maintenanceWorkGroupId ?? existing?.maintenanceWorkGroupId,
        workSubGroupId: workItemData.workSubGroupId ?? existing?.workSubGroupId,
        workItemId: workItemData.workItemId ?? existing?.workItemId,
        workItemDescription: workItemData.workItemDescription ?? existing?.workItemDescription ?? null,
    };

    const skillsRelation = skills !== undefined
        ? {
            ...(isEdit ? { deleteMany: {} } : {}),
            create: normalizeSkillIds(skills).map((skillId) => ({ skillId })),
        }
        : undefined;

    return { payload, skillsRelation };
}

workItemService.addWorkItem = async (req) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const { payload, skillsRelation } = await prepareWorkItemData(tx, req, null);

            const created = await tx.MST_FLT_Work_Item_Skill_Mapping_Detail.create({
                data: {
                    ...payload,
                    ...(skillsRelation ? { skills: skillsRelation } : {}),
                }
            });

            return { message: "Work item added successfully", data: created };
        });
    } catch (err) {
        throw commonErrorHandler(err, "WorkItem", "addWorkItem");
    }
};

workItemService.updateWorkItem = async (req) => {
    try {
        const id = req.params.id;

        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_FLT_Work_Item_Skill_Mapping_Detail.findUnique({
                where: { id },
            });

            if (!existing) throw AppError.notFound("Work item mapping not found");

            const { payload, skillsRelation } = await prepareWorkItemData(tx, req, existing);

            const updated = await tx.MST_FLT_Work_Item_Skill_Mapping_Detail.update({
                where: { id },
                data: {
                    ...payload,
                    ...(skillsRelation ? { skills: skillsRelation } : {}),
                }
            });

            return { message: "Work item updated successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, "WorkItem", "updateWorkItem");
    }
};

module.exports = workItemService;