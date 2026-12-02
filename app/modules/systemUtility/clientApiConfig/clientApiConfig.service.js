const prisma = require('../../../shared/prisma/prisma');
const AppError = require('../../../shared/errors/AppError');
const DynamicApiSchedulerJob = require('../../../jobs/apiRuntime/dynamicApiScheduler.job');
const { validateHandlerConfig } = require('../../../jobs/apiRuntime/apiRuntimeUtils');

const service = {};
const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const toObjectOrNull = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value;
};

const getAssignment = async (assignmentId) => prisma.TRN_Client_API_Assignment.findUnique({
    where: { id: assignmentId },
    include: {
        api: {
            select: {
                id: true,
                apiCode: true,
                apiName: true,
                ownerType: true,
                allowClientOverride: true,
                handlerKey: true,
            },
        },
    },
});

const assertConfigAccess = (assignment, user) => {
    if (!assignment) throw AppError.notFound('Client API assignment not found');
    if (isSuperAdmin(user)) return;
    if (assignment.clientId !== user.clientId) throw AppError.forbidden('Access denied.');
    if (assignment.api?.ownerType !== 'CLIENT' && !assignment.isCustomConfigAllowed) {
        throw AppError.forbidden('Client config override is not allowed for this API.');
    }
};

service.searchConfigs = async (body, user) => {
    const page = Number(body.page || 1);
    const limit = Number(body.limit || 50);
    const where = {};

    if (body.filters?.assignmentId) where.assignmentId = body.filters.assignmentId;
    if (body.filters?.isActive !== undefined) where.isActive = Boolean(body.filters.isActive);
    if (!isSuperAdmin(user)) {
        where.assignment = {
            clientId: user.clientId,
            OR: [
                {
                    api: {
                        ownerType: 'CLIENT',
                    },
                },
                {
                    isCustomConfigAllowed: true,
                },
            ],
        };
    }

    const [data, totalRecords] = await Promise.all([
        prisma.TRN_Client_API_Config.findMany({
            where,
            include: {
                assignment: {
                    include: {
                        client: { select: { clientId: true, name: true, displayName: true } },
                        api: { select: { id: true, apiCode: true, apiName: true, ownerType: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.TRN_Client_API_Config.count({ where }),
    ]);

    return {
        message: 'Client API configs fetched successfully',
        data: {
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

service.getConfigById = async (id, user) => {
    const data = await prisma.TRN_Client_API_Config.findUnique({
        where: { id },
        include: {
                assignment: {
                    include: {
                        client: { select: { clientId: true, name: true, displayName: true } },
                        api: { select: { id: true, apiCode: true, apiName: true, ownerType: true } },
                    },
                },
            },
    });

    if (!data) throw AppError.notFound('Client API config not found');
    assertConfigAccess(data.assignment, user);

    return {
        message: 'Client API config fetched successfully',
        data,
    };
};

service.addConfig = async (body, user) => {
    if (!body.assignmentId) throw AppError.badRequest('assignmentId is required');
    const assignment = await getAssignment(body.assignmentId);
    assertConfigAccess(assignment, user);
    const validationPayload = {
        baseUrlOverride: body.baseUrlOverride || null,
        secretConfig: toObjectOrNull(body.secretConfig),
    };
    validateHandlerConfig(assignment, validationPayload);
    const secretConfig = toObjectOrNull(body.secretConfig);

    const created = await prisma.$transaction(async (tx) => {
        if (body.isActive ?? true) {
            await tx.TRN_Client_API_Config.updateMany({
                where: { assignmentId: body.assignmentId, isActive: true },
                data: { isActive: false, updateBy: user.id, updateAt: new Date() },
            });
        }

        return tx.TRN_Client_API_Config.create({
            data: {
                assignmentId: body.assignmentId,
                configName: body.configName || 'default',
                baseUrlOverride: body.baseUrlOverride || null,
                secretConfig,
                isActive: body.isActive ?? true,
                createdBy: user.name,
                createdById: user.id,
                createdByRole: user.role,
            },
        });
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API config created successfully',
        data: created,
    };
};

service.updateConfig = async (id, body, user) => {
    const existing = await prisma.TRN_Client_API_Config.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Client API config not found');

    const assignment = await getAssignment(existing.assignmentId);
    assertConfigAccess(assignment, user);
    const validationPayload = {
        baseUrlOverride: body.baseUrlOverride ?? existing.baseUrlOverride ?? null,
        secretConfig: body.secretConfig !== undefined
            ? toObjectOrNull(body.secretConfig)
            : toObjectOrNull(existing.secretConfig),
    };
    validateHandlerConfig(assignment, validationPayload);
    const secretConfig = body.secretConfig !== undefined
        ? toObjectOrNull(body.secretConfig)
        : existing.secretConfig;

    const updated = await prisma.$transaction(async (tx) => {
        if (body.isActive === true) {
            await tx.TRN_Client_API_Config.updateMany({
                where: { assignmentId: existing.assignmentId, isActive: true, id: { not: id } },
                data: { isActive: false, updateBy: user.id, updateAt: new Date() },
            });
        }

        return tx.TRN_Client_API_Config.update({
            where: { id },
            data: {
                configName: body.configName ?? existing.configName,
                baseUrlOverride: body.baseUrlOverride ?? existing.baseUrlOverride,
                secretConfig,
                isActive: body.isActive ?? existing.isActive,
                updateBy: user.id,
                updateAt: new Date(),
            },
        });
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API config updated successfully',
        data: updated,
    };
};

service.deleteConfig = async (id, user) => {
    const existing = await prisma.TRN_Client_API_Config.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Client API config not found');

    const assignment = await getAssignment(existing.assignmentId);
    assertConfigAccess(assignment, user);

    await prisma.TRN_Client_API_Config.delete({ where: { id } });
    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API config deleted successfully',
        data: { id },
    };
};

module.exports = service;
