const jobMasterService = {};
const prisma = require('../../../../shared/prisma/prisma');
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const AppError = require('../../../../shared/errors/AppError');

const JOB_MASTER_CODE_PREFIX = 'JOB';

function buildNestedWrite(array, mapper, isUpdate = false) {
    if (!Array.isArray(array)) return undefined;

    if (array.length === 0) {
        return isUpdate ? { deleteMany: {} } : undefined;
    }

    return {
        ...(isUpdate ? { deleteMany: {} } : {}),
        create: array.map(mapper)
    };
}

function extractActivityBaseCode(code) {
    const match = String(code || '').match(/A\d+\)?$/);
    return match ? match[0].replace(')', '') : code;
}

async function syncLinkedActivityCodes(tx, jobMasterDataId, jobCode) {
    if (!jobCode) return;

    const activities = await tx.MST_OPS_Activity.findMany({
        where: {
            jobMasterDataId,
            deleted: false,
        },
        select: {
            id: true,
            code: true,
        },
    });

    for (const activity of activities) {
        const baseCode = extractActivityBaseCode(activity.code);
        const syncedCode = `${jobCode}-(${baseCode})`;

        await tx.MST_OPS_Activity.update({
            where: { id: activity.id },
            data: {
                code: syncedCode,
                nameCode: syncedCode,
            },
        });
    }
}

jobMasterService.addJobMaster = async (body) => {
    try {
        return prisma.$transaction(async (tx) => {
            const jobName = await tx.MST_GBL_GeneralCode.findFirst({
                where: { id: body.jobNameId }
            });

            if (!jobName) throw AppError.notFound("Job name not found");

            delete body.nameCode;

            body.jobCode = await commonUtil.autoGenerateCode(
                'MST_OPS_Job_Master',
                JOB_MASTER_CODE_PREFIX,
                'jobCode',
                body.clientId ?? 1000,
                undefined,
                tx
            );

            body.nameCode = `${jobName.codeValue} (${body.jobCode})`;

            body.jobEquipment = buildNestedWrite(
                body.jobEquipment,
                (value) => ({
                    equipmentId: value.equipmentId,
                    remark: value.remark,
                    locationId: value.locationId,
                    quantity: value.quantity
                })
            );

            body.jobInstruction = buildNestedWrite(
                body.jobInstruction,
                (value) => ({
                    instructionId: value.instructionId,
                    description: value.description
                })
            );

            body.jobResources = buildNestedWrite(
                body.jobResources,
                (value) => ({
                    resourceType: value.resourceType,
                    baseUom: value.baseUom,
                    baseQty: value.baseQty,
                    roleId: value.roleId,
                    qty: value.qty,
                    remark: value.remark
                })
            );

            body.materialIssues = buildNestedWrite(
                body.materialIssues,
                (value) => ({
                    itemId: value.itemId,
                    buildingConfigurationId: value.buildingConfigurationId || undefined,
                    articleId: value.articleId || undefined,
                    uom: value.uom,
                    quantity: value.quantity
                })
            );

            const created = await tx.MST_OPS_Job_Master.create({ data: body });

            return {
                message: 'Job Master added successfully',
                data: created
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'JobMaster', 'addJobMaster');
    }
};

jobMasterService.updateJobMaster = async (body, id) => {
    try {
        return prisma.$transaction(async (tx) => {
            const existing = await tx.MST_OPS_Job_Master.findFirst({
                where: {
                    id,
                    clientId: body.clientId,
                    deleted: false,
                },
                select: {
                    id: true,
                    jobCode: true,
                    jobNameId: true,
                },
            });

            if (!existing) throw AppError.notFound("Job Master not found");

            delete body.jobCode;
            delete body.nameCode;

            const jobName = await tx.MST_GBL_GeneralCode.findFirst({
                where: { id: body.jobNameId || existing.jobNameId },
                select: { codeValue: true },
            });

            if (!jobName) throw AppError.notFound("Job name not found");
            body.nameCode = `${jobName.codeValue} (${existing.jobCode})`;

            body.jobEquipment = buildNestedWrite(
                body.jobEquipment,
                (value) => ({
                    equipmentId: value.equipmentId,
                    remark: value.remark,
                    locationId: value.locationId,
                    quantity: value.quantity
                }),
                true
            );

            body.jobInstruction = buildNestedWrite(
                body.jobInstruction,
                (value) => ({
                    instructionId: value.instructionId,
                    description: value.description
                }),
                true
            );

            body.jobResources = buildNestedWrite(
                body.jobResources,
                (value) => ({
                    resourceType: value.resourceType,
                    baseUom: value.baseUom,
                    baseQty: value.baseQty,
                    roleId: value.roleId,
                    qty: value.qty,
                    remark: value.remark
                }),
                true
            );

            body.materialIssues = buildNestedWrite(
                body.materialIssues,
                (value) => ({
                    itemId: value.itemId,
                    buildingConfigurationId: value.buildingConfigurationId || undefined,
                    articleId: value.articleId || undefined,
                    uom: value.uom,
                    quantity: value.quantity
                }),
                true
            );

            const updated = await tx.MST_OPS_Job_Master.update({
                where: { id: existing.id },
                data: body
            });

            await syncLinkedActivityCodes(tx, updated.id, updated.jobCode);

            return {
                message: 'Job Master updated successfully',
                data: updated
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'JobMaster', 'updateJobMaster');
    }
};

module.exports = jobMasterService;
