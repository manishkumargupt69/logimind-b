const activityService = {};
const prisma = require('../../../../shared/prisma/prisma');
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const ACTIVITY_CODE_PREFIX = 'A';

function extractActivitySequence(code) {
    const match = String(code || '').match(/A(\d+)\)?$/);
    return match ? Number(match[1]) : 0;
}

async function generateActivityBaseCode(tx, clientId, companyId) {
    const rows = await tx.MST_OPS_Activity.findMany({
        where: {
            clientId,
            ...(companyId !== undefined && companyId !== null && { companyId }),
            OR: [
                { code: { startsWith: ACTIVITY_CODE_PREFIX } },
                { code: { contains: `-(${ACTIVITY_CODE_PREFIX}` } },
            ],
        },
        select: { code: true },
    });

    const maxSequence = rows.reduce((max, row) => Math.max(max, extractActivitySequence(row.code)), 0);
    return `${ACTIVITY_CODE_PREFIX}${String(maxSequence + 1).padStart(3, '0')}`;
}

function formatActivityCode(linkCode, baseCode) {
    return linkCode ? `${linkCode}-(${baseCode})` : baseCode;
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

const resolveSuperJobMasterLink = async (tx, body) => {
    if (body.jobMasterId) {
        throw AppError.badRequest("jobMasterId is only allowed for client job activity links");
    }

    if (!body.jobMasterDataId) {
        return null;
    }

    const jobMasterData = await tx.MST_OPS_Job_Master.findFirst({
        where: { id: body.jobMasterDataId, deleted: false },
        select: { id: true, jobCode: true }
    });

    if (!jobMasterData) throw AppError.notFound("Job Master not found");
    return jobMasterData.jobCode;
};

const resolveClientJobLink = async (tx, body) => {
    if (body.jobMasterDataId) {
        throw AppError.badRequest("jobMasterDataId is only allowed for Super Admin activity templates");
    }

    if (!body.companyId) {
        throw AppError.badRequest("companyId is required");
    }

    if (!body.jobMasterId) {
        throw AppError.badRequest("jobMasterId is required for client activity links");
    }

    const job = await tx.MST_OPS_Job.findFirst({
        where: {
            id: body.jobMasterId,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
        include: {
            service: {
                select: { serviceCode: true }
            }
        }
    });

    if (!job) throw AppError.notFound("Job not found");
    if (!job.service?.serviceCode) throw AppError.notFound("Service code not found");
    return job.service.serviceCode;
};

const resolveActivityLink = async (tx, body, userRole) => {
    if (userRole === "Super Admin") {
        return resolveSuperJobMasterLink(tx, body);
    }

    return resolveClientJobLink(tx, body);
};

activityService.addTask = async (body, userRole) => {
    try {
        return prisma.$transaction(async (tx) => {

            const statusQuick = await tx.MST_GBL_GeneralCode.findFirst({ where: { codeType: "TaskStatus", codeValue: "Not Due" } });
            if (!statusQuick) throw AppError.notFound("Status 'Not Due' not defined in Quick Codes");

            body.statusId = statusQuick.id;

            const linkCode = await resolveActivityLink(tx, body, userRole);

            delete body.code;
            delete body.nameCode;

            const baseActivityCode = await generateActivityBaseCode(
                tx,
                body.clientId ?? 1000,
                body.companyId
            );
            body.code = formatActivityCode(linkCode, baseActivityCode);
            body.nameCode = body.code;

            body.taskInstructions = buildNestedWrite(
                body.taskInstructions,
                v => ({
                    instructionId: v.instructionId,
                    remarks: v.remarks
                })
            );

            body.taskActions = buildNestedWrite(
                body.taskActions,
                v => ({
                    actionType: v.actionType,
                    actionText: v.actionText,
                    mandatory : v.mandatory
                })
            );

            const duplicateWhere = userRole === "Super Admin"
                ? { name: body.name, clientId: body.clientId, jobMasterId: null, deleted: false }
                : { name: body.name, clientId: body.clientId, jobMasterId: body.jobMasterId, deleted: false };

            const duplicate = await tx.MST_OPS_Activity.findFirst({
                where: duplicateWhere,
                select: { id: true },
            });
            if (duplicate) throw AppError.badRequest(`Task "${body.name}" already exists`);

            const created = await tx.MST_OPS_Activity.create({ data: body });

            return {
                message: 'Task Master added successfully',
                data: created
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'TaskMaster', 'addJob');
    }
};

activityService.updateTask = async (body, id, userRole) => {
    try {
        return prisma.$transaction(async (tx) => {
            const existing = await tx.MST_OPS_Activity.findFirst({
                where: {
                    id,
                    deleted: false,
                    ...(userRole !== "Super Admin" && { clientId: body.clientId, companyId: body.companyId }),
                },
            });

            if (!existing) throw AppError.notFound("Task Master not found");

            const candidate = { ...existing, ...body };
            const linkCode = await resolveActivityLink(tx, candidate, userRole);
            const baseActivityCode = extractActivitySequence(existing.code)
                ? `${ACTIVITY_CODE_PREFIX}${String(extractActivitySequence(existing.code)).padStart(3, '0')}`
                : existing.code;

            delete body.code;
            delete body.nameCode;

            body.code = formatActivityCode(linkCode, baseActivityCode);
            body.nameCode = body.code;

            body.taskInstructions = buildNestedWrite(
                body.taskInstructions,
                v => ({
                    instructionId: v.instructionId,
                    remarks: v.remarks
                }),
                true
            );

            body.taskActions = buildNestedWrite(
                body.taskActions,
                v => ({
                    actionType: v.actionType,
                    actionText: v.actionText,
                    mandatory : v.mandatory
                }),
                true
            );

            const updated = await tx.MST_OPS_Activity.update({
                where: { id: existing.id },
                data: body
            });

            return {
                message: 'Task Master updated successfully',
                data: updated
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'TaskMaster', 'updateJob');
    }
};

function normalizeDeleteIds(id, body = {}) {
    const ids = [];

    if (id) ids.push(id);
    if (body.id) ids.push(body.id);
    if (Array.isArray(body.ids)) ids.push(...body.ids);

    return [...new Set(ids.filter(Boolean))];
}

activityService.deleteTask = async (req) => {
    try {
        return prisma.$transaction(async (tx) => {
            const ids = normalizeDeleteIds(req.params.id, req.body);
            if (!ids.length) throw AppError.badRequest("Invalid id list");

            const userRole = req.user?.role;
            const companyId = req.headers?.company;

            const records = await tx.MST_OPS_Activity.findMany({
                where: {
                    id: { in: ids },
                    deleted: false,
                    ...(userRole !== "Super Admin" && {
                        clientId: req.user.clientId,
                        companyId,
                    }),
                },
                select: {
                    id: true,
                    jobMasterId: true,
                    jobMasterDataId: true,
                },
            });

            if (!records.length) throw AppError.notFound("Task Master not found");

            const foundIds = new Set(records.map((record) => record.id));
            const missingIds = ids.filter((deleteId) => !foundIds.has(deleteId));
            if (missingIds.length) throw AppError.notFound("Task Master not found");

            const permanentDeleteIds = records
                .filter((record) => record.jobMasterId || record.jobMasterDataId)
                .map((record) => record.id);

            const softDeleteIds = records
                .filter((record) => !record.jobMasterId && !record.jobMasterDataId)
                .map((record) => record.id);

            if (softDeleteIds.length && userRole !== "Super Admin") {
                throw AppError.forbidden("Only Super Admin can soft delete Activity Master records");
            }

            let permanentDeleteResult = { count: 0 };
            let softDeleteResult = { count: 0 };

            if (permanentDeleteIds.length) {
                permanentDeleteResult = await tx.MST_OPS_Activity.deleteMany({
                    where: { id: { in: permanentDeleteIds } },
                });
            }

            if (softDeleteIds.length) {
                softDeleteResult = await tx.MST_OPS_Activity.updateMany({
                    where: { id: { in: softDeleteIds } },
                    data: {
                        deleted: true,
                        deletedBy: req.user?.name || "System",
                        deletedAt: new Date(),
                        isActive: false,
                    },
                });
            }

            return {
                message: "Task Master deleted successfully",
                data: {
                    permanentDeleted: permanentDeleteResult.count,
                    softDeleted: softDeleteResult.count,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'TaskMaster', 'deleteTask');
    }
};

module.exports = activityService;

