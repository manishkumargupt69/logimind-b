const jobService = {};
const prisma = require('../../../../shared/prisma/prisma');
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

function stripDisplayCodeFields(body) {
    delete body.code;
    delete body.jobCode;
    delete body.name;
    delete body.nameCode;
}

function buildNestedWrite(array, mapper, isUpdate = false) {
    if (!Array.isArray(array)) return undefined;

    if (array.length === 0) {
        // Explicit empty array → delete all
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

async function syncLinkedActivityCodes(tx, jobId, serviceCode) {
    if (!serviceCode) return;

    const activities = await tx.MST_OPS_Activity.findMany({
        where: {
            jobMasterId: jobId,
            deleted: false,
        },
        select: {
            id: true,
            code: true,
        },
    });

    for (const activity of activities) {
        const baseCode = extractActivityBaseCode(activity.code);
        const syncedCode = `${serviceCode}-(${baseCode})`;

        await tx.MST_OPS_Activity.update({
            where: { id: activity.id },
            data: {
                code: syncedCode,
                nameCode: syncedCode,
            },
        });
    }
}

jobService.addJob = async (body) => {
    try {
        return prisma.$transaction(async (tx) => {
            stripDisplayCodeFields(body);
            await validateClientJobPayload(tx, body);

            body.jobEquipment = buildNestedWrite(
                body.jobEquipment,
                v => ({
                    equipmentId: v.equipmentId,
                    remark: v.remark,
                    locationId: v.locationId,
                    quantity: v.quantity
                })
            );

            body.jobInstruction = buildNestedWrite(
                body.jobInstruction,
                v => ({
                    instructionId: v.instructionId,
                    description: v.description
                })
            );

            body.jobResources = buildNestedWrite(
                body.jobResources,
                v => ({
                    resourceType: v.resourceType,
                    baseUom: v.baseUom,
                    baseQty: v.baseQty,
                    roleId: v.roleId,
                    qty: v.qty,
                    remark: v.remark
                })
            );

            body.materialIssues = buildNestedWrite(
                body.materialIssues,
                v => ({
                    itemId: v.itemId,
                    buildingConfigurationId : v.buildingConfigurationId ? v.buildingConfigurationId : undefined,
                    articleId: v.articleId ? v.articleId : undefined,
                    uom: v.uom,
                    quantity: v.quantity
                })
            );

            const existing = await tx.MST_OPS_Job.findFirst({
                where: {
                    clientId: body.clientId,
                    jobNameId: body.jobNameId,
                    companyId: body.companyId,
                    serviceId: body.serviceId,
                    subServiceId: body.subServiceId,
                },
            });

            if (existing) {
                if (!existing.deleted) {
                    throw AppError.badRequest("Job with this Service and Sub-Service already exists");
                }

                await tx.MST_OPS_Job_Equipment.deleteMany({ where: { jobId: existing.id } });
                await tx.MST_OPS_Job_Resource.deleteMany({ where: { jobId: existing.id } });
                await tx.MST_OPS_Job_Material_Issue.deleteMany({ where: { jobId: existing.id } });
                await tx.MST_OPS_Job_Instruction.deleteMany({ where: { jobId: existing.id } });

                body.deleted = false;
                body.deletedAt = null;
                body.deletedBy = null;
                body.isActive = true;

                const updated = await tx.MST_OPS_Job.update({
                    where: { id: existing.id },
                    data: body,
                    include: {
                        service: {
                            select: { serviceCode: true },
                        },
                    },
                });

                await syncLinkedActivityCodes(tx, updated.id, updated.service?.serviceCode);

                return {
                    message: "Job Master added successfully",
                    data: updated,
                };
            }

            const created = await tx.MST_OPS_Job.create({ data: body });

            return {
                message: 'Job Master added successfully',
                data: created
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'JobMaster', 'addJob');
    }
};

jobService.updateJob = async (body, id) => {
    try {
        return prisma.$transaction(async (tx) => {
            stripDisplayCodeFields(body);

            const existing = await tx.MST_OPS_Job.findFirst({
                where: {
                    id,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    deleted: false,
                },
            });

            if (!existing) throw AppError.notFound("Job not found");

            await validateClientJobPayload(tx, body, existing);

            body.jobEquipment = buildNestedWrite(
                body.jobEquipment,
                v => ({
                    equipmentId: v.equipmentId,
                    remark: v.remark,
                    locationId: v.locationId,
                    quantity: v.quantity
                }),
                true
            );

            body.jobInstruction = buildNestedWrite(
                body.jobInstruction,
                v => ({
                    instructionId: v.instructionId,
                    description: v.description
                }),
                true
            );

            body.jobResources = buildNestedWrite(
                body.jobResources,
                v => ({
                    resourceType: v.resourceType,
                    baseUom: v.baseUom,
                    baseQty: v.baseQty,
                    roleId: v.roleId,
                    qty: v.qty,
                    remark: v.remark
                }),
                true
            );

            body.materialIssues = buildNestedWrite(
                body.materialIssues,
                v => ({
                    itemId: v.itemId,
                    buildingConfigurationId : v.buildingConfigurationId ? v.buildingConfigurationId : undefined,
                    articleId: v.articleId ? v.articleId : undefined,
                    uom: v.uom,
                    quantity: v.quantity
                }),
                true
            );

            const updated = await tx.MST_OPS_Job.update({
                where: { id: existing.id },
                data: body,
                include: {
                    service: {
                        select: { serviceCode: true },
                    },
                },
            });

            await syncLinkedActivityCodes(tx, updated.id, updated.service?.serviceCode);

            return {
                message: 'Job Master updated successfully',
                data: updated
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'JobMaster', 'updateJob');
    }
};

async function validateClientJobPayload(tx, body, existing = null) {
    const candidate = { ...(existing || {}), ...body };

    if (!candidate.companyId) {
        throw AppError.badRequest("companyId is required");
    }

    if (!candidate.jobNameId) {
        throw AppError.badRequest("jobNameId is required");
    }

    const jobMaster = await tx.MST_OPS_Job_Master.findFirst({
        where: {
            id: candidate.jobNameId,
            deleted: false,
            isActive: true,
        },
        select: {
            id: true,
            purposeId: true,
            timeDuration: true,
            jobType: true,
            resources: true,
            materials: true,
            equipments: true,
            instructions: true,
        },
    });

    if (!jobMaster) throw AppError.notFound("Job Master not found");

    if (body.purposeId === undefined) body.purposeId = jobMaster.purposeId;
    if (body.timeDuration === undefined) body.timeDuration = jobMaster.timeDuration;
    if (body.jobType === undefined) body.jobType = jobMaster.jobType;
    if (body.resources === undefined) body.resources = jobMaster.resources;
    if (body.materials === undefined) body.materials = jobMaster.materials;
    if (body.equipments === undefined) body.equipments = jobMaster.equipments;
    if (body.instructions === undefined) body.instructions = jobMaster.instructions;
}

function normalizeDeleteIds(id, body = {}) {
    const ids = [];

    if (id) ids.push(id);
    if (body.id) ids.push(body.id);
    if (Array.isArray(body.ids)) ids.push(...body.ids);

    return [...new Set(ids.map((item) => (typeof item === 'string' ? item.trim() : item)).filter(Boolean))];
}

jobService.deleteJob = async (req) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const ids = normalizeDeleteIds(req.params?.id, req.body);
            if (!ids.length) throw AppError.badRequest("Invalid id list");

            const userRole = req.user?.role;
            const companyId = req.headers?.company;

            const records = await tx.MST_OPS_Job.findMany({
                where: {
                    id: { in: ids },
                    ...(userRole !== "Super Admin" && {
                        clientId: req.user.clientId,
                        ...(companyId && { companyId }),
                    }),
                },
                select: {
                    id: true,
                    clientId: true,
                },
            });

            if (!records.length) throw AppError.notFound("Job not found");

            const foundIds = new Set(records.map((r) => r.id));
            const missingIds = ids.filter((id) => !foundIds.has(id));
            if (missingIds.length && userRole !== "Super Admin") {
                const otherClient = await tx.MST_OPS_Job.findFirst({
                    where: { id: { in: missingIds } },
                    select: { id: true, clientId: true },
                });
                if (otherClient && otherClient.clientId !== req.user.clientId) {
                    throw AppError.forbidden("You are not authorized to delete this record");
                }
                throw AppError.notFound("Job not found");
            }

            const validIds = records.map((r) => r.id);

            // Check if any job is linked to bookings
            const linkedBookingServiceJob = await tx.OM_BR_Service_Job.findFirst({
                where: { jobId: { in: validIds } },
            });
            const linkedBookingJob = await tx.OPS_BR_Job.findFirst({
                where: { jobId: { in: validIds } },
            });

            // If referenced by booking, soft delete so foreign keys remain intact
            if (linkedBookingServiceJob || linkedBookingJob) {
                await tx.MST_OPS_Job.updateMany({
                    where: { id: { in: validIds } },
                    data: {
                        deleted: true,
                        deletedBy: req.user?.name || "System",
                        deletedAt: new Date(),
                        isActive: false,
                    },
                });

                return {
                    message: "Job deleted successfully",
                    data: { count: validIds.length },
                };
            }

            // Remove linked activities and their action/instructions
            const linkedActivities = await tx.MST_OPS_Activity.findMany({
                where: { jobMasterId: { in: validIds } },
                select: { id: true },
            });
            const activityIds = linkedActivities.map((a) => a.id);
            if (activityIds.length > 0) {
                await tx.MST_OPS_Activity_Action.deleteMany({
                    where: { taskId: { in: activityIds } },
                });
                await tx.MST_OPS_Activity_Instruction.deleteMany({
                    where: { taskId: { in: activityIds } },
                });
                await tx.MST_OPS_Activity.deleteMany({
                    where: { id: { in: activityIds } },
                });
            }

            // Remove nested job details
            await tx.MST_OPS_Job_Equipment.deleteMany({
                where: { jobId: { in: validIds } },
            });
            await tx.MST_OPS_Job_Resource.deleteMany({
                where: { jobId: { in: validIds } },
            });
            await tx.MST_OPS_Job_Material_Issue.deleteMany({
                where: { jobId: { in: validIds } },
            });
            await tx.MST_OPS_Job_Instruction.deleteMany({
                where: { jobId: { in: validIds } },
            });

            // Hard delete the job record(s)
            const result = await tx.MST_OPS_Job.deleteMany({
                where: { id: { in: validIds } },
            });

            return {
                message: "Job deleted successfully",
                data: {
                    count: result.count,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "JobMaster", "deleteJob");
    }
};

module.exports = jobService;
