const workGroupService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

async function prepareWorkGroupData(tx, req, existing = null) {
    const workGroupData = req.body || {};
    const isEdit = Boolean(existing);
    const id = existing?.id;

    //  Work Group (master) Validation
    const workGroupId = workGroupData.workGroupId ?? existing?.workGroupId;

    //  Duplicate Check (same workGroup + company + client, not deleted)
    const clientId = workGroupData.clientId ?? existing?.clientId;
    const duplicateWhere = {
        workGroupId: workGroupId,
        companyId: workGroupData.companyId ?? existing?.companyId,
        clientId,
        deleted: false,
        ...(isEdit ? { id: { not: id } } : {}),
    };

    const duplicate = await tx.MST_FLT_Work_Item_Skill_Mapping_Header.findFirst({
        where: duplicateWhere,
    });

    if (duplicate) {
        throw AppError.badRequest("Maintenance work group already exists");
    }

    let payload;
    if (isEdit) {
        const { requestedByRole, updateById, ...restBody } = workGroupData;
        payload = {
            ...restBody,
            updateBy: workGroupData.updateBy || req.user?.name,
            updateAt: new Date(),
        };
    } else {
        payload = {
            ...workGroupData,
            createdBy: workGroupData.createdBy || req.user?.name,
            createdById: workGroupData.createdById || req.user?.id,
            createdByRole: workGroupData.createdByRole || req.user?.role,
        };
    }

    return { payload };
}

workGroupService.addMaintenanceWorkGroup = async (req) => {
    try {
        return await prisma.$transaction(async (tx) => {
            if (!req.body.workGroupId) {
                throw AppError.badRequest("Work group is required");
            }

            const { payload } = await prepareWorkGroupData(tx, req, null);

            const created = await tx.MST_FLT_Work_Item_Skill_Mapping_Header.create({
                data: payload,
            });

            return { message: "Work group added successfully", data: created };
        });
    } catch (err) {
        throw commonErrorHandler(err, "WorkGroup", "addMaintenanceWorkGroup");
    }
};

workGroupService.updateMaintenanceWorkGroup = async (req) => {
    try {
        const id = req.params.id;
        
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_FLT_Work_Item_Skill_Mapping_Header.findUnique({
                where: { id },
            }); 

            if (!existing || existing.deleted) {
                throw AppError.notFound("Maintenance work group not found");
            }

            if (req.user.role !== "Super Admin" && existing.clientId !== req.user.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            const { payload } = await prepareWorkGroupData(tx, req, existing);

            const updated = await tx.MST_FLT_Work_Item_Skill_Mapping_Header.update({
                where: { id },
                data: payload,
            });

            return { message: "Work group updated successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, "WorkGroup", "updateMaintenanceWorkGroup");
    }
};

module.exports = workGroupService;