const prisma = require('../../../shared/prisma/prisma');
const AppError = require('../../../shared/errors/AppError');
const DynamicApiSchedulerJob = require('../../../jobs/apiRuntime/dynamicApiScheduler.job');

const service = {};

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const buildWhere = (body, user) => {
    const { search = {}, filters = {} } = body;
    const where = {};

    if (!isSuperAdmin(user)) {
        where.clientId = user.clientId;
    } else if (filters.clientId !== undefined) {
        where.clientId = filters.clientId;
    }

    if (filters.status) where.status = filters.status;
    if (filters.apiId) where.apiId = filters.apiId;

    if (search.name) {
        where.OR = [
            { api: { apiName: { contains: search.name, mode: 'insensitive' } } },
            { api: { apiCode: { contains: search.name, mode: 'insensitive' } } },
        ];
    }

    return where;
};

const normalizeApiIds = (body = {}) => {
    const apiIds = Array.isArray(body.apiIds) ? body.apiIds : [];

    const normalizedApiIds = Array.from(new Set(
        apiIds
            .map((apiId) => String(apiId || '').trim())
            .filter(Boolean)
    ));

    return normalizedApiIds;
};

service.searchAssignments = async (body, user) => {
    const page = Number(body.page || 1);
    const limit = Number(body.limit || 50);
    const where = buildWhere(body, user);

    const [data, totalRecords] = await Promise.all([
        prisma.TRN_Client_API_Assignment.findMany({
            where,
            include: {
                client: { select: { clientId: true, name: true, displayName: true } },
                api: { select: { id: true, apiCode: true, apiName: true, handlerKey: true, providerType: true, isSchedulable: true } },
                configs: true,
                schedules: true,
            },
            orderBy: { grantedAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.TRN_Client_API_Assignment.count({ where }),
    ]);

    return {
        message: 'Client API assignments fetched successfully',
        data: {
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

service.getAssignmentById = async (id, user) => {
    const data = await prisma.TRN_Client_API_Assignment.findUnique({
        where: { id },
        include: {
            client: { select: { clientId: true, name: true, displayName: true } },
            api: true,
            configs: true,
            schedules: true,
        },
    });

    if (!data) throw AppError.notFound('Client API assignment not found');
    if (!isSuperAdmin(user) && data.clientId !== user.clientId) throw AppError.forbidden('Access denied.');

    return {
        message: 'Client API assignment fetched successfully',
        data,
    };
};

service.addAssignment = async (body, user) => {
    if (!isSuperAdmin(user)) throw AppError.forbidden('Access denied. Only Super Admin can perform this action.');
    if (!body.clientId) throw AppError.badRequest('clientId is required');
    const apiIds = normalizeApiIds(body);
    if (!apiIds.length) throw AppError.badRequest('apiIds is required');

    const assignmentRows = apiIds.map((apiId) => ({
        clientId: body.clientId,
        apiId,
        status: body.status || 'ACTIVE',
        isCustomConfigAllowed: body.isCustomConfigAllowed ?? true,
        remarks: body.remarks || null,
        grantedBy: user.name,
        grantedById: user.id,
        grantedByRole: user.role,
    }));

    await prisma.TRN_Client_API_Assignment.createMany({
        data: assignmentRows,
        skipDuplicates: true,
    });

    const created = await prisma.TRN_Client_API_Assignment.findMany({
        where: {
            clientId: body.clientId,
            apiId: { in: apiIds },
        },
        include: {
            client: { select: { clientId: true, name: true, displayName: true } },
            api: { select: { id: true, apiCode: true, apiName: true } },
        },
        orderBy: { grantedAt: 'desc' },
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: apiIds.length > 1
            ? 'Client API assignments created successfully'
            : 'Client API assignment created successfully',
        data: {
            assignments: created,
            requestedCount: apiIds.length,
            assignedCount: created.length,
        },
    };
};

service.updateAssignment = async (id, body, user) => {
    if (!isSuperAdmin(user)) throw AppError.forbidden('Access denied. Only Super Admin can perform this action.');

    const existing = await prisma.TRN_Client_API_Assignment.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Client API assignment not found');

    const updated = await prisma.TRN_Client_API_Assignment.update({
        where: { id },
        data: {
            status: body.status || existing.status,
            isCustomConfigAllowed: body.isCustomConfigAllowed ?? existing.isCustomConfigAllowed,
            remarks: body.remarks ?? existing.remarks,
            updateBy: user.id,
            updateAt: new Date(),
        },
        include: {
            client: { select: { clientId: true, name: true, displayName: true } },
            api: { select: { id: true, apiCode: true, apiName: true } },
        },
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API assignment updated successfully',
        data: updated,
    };
};

service.deleteAssignment = async (id, user) => {
    if (!isSuperAdmin(user)) throw AppError.forbidden('Access denied. Only Super Admin can perform this action.');

    const existing = await prisma.TRN_Client_API_Assignment.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Client API assignment not found');

    await prisma.TRN_Client_API_Assignment.delete({ where: { id } });
    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API assignment deleted successfully',
        data: { id },
    };
};

service.triggerAssignment = async (id, user) => {
    const existing = await prisma.TRN_Client_API_Assignment.findUnique({
        where: { id },
        include: {
            api: true,
            client: { select: { clientId: true, name: true, displayName: true } },
        },
    });

    if (!existing) throw AppError.notFound('Client API assignment not found');
    if (!isSuperAdmin(user) && existing.clientId !== user.clientId) throw AppError.forbidden('Access denied.');

    const log = await DynamicApiSchedulerJob.runAssignmentNow(id);

    return {
        message: 'Client API assignment triggered successfully',
        data: log,
    };
};

module.exports = service;
