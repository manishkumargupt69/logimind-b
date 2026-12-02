const prisma = require('../../shared/prisma/prisma');
const AppError = require('../../shared/errors/AppError');

const service = {};

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

service.searchLogs = async (body, user) => {
    const page = Number(body.page || 1);
    const limit = Number(body.limit || 50);
    const where = {};
    const { filters = {}, search = {} } = body;

    if (!isSuperAdmin(user)) {
        where.clientId = user.clientId;
    } else if (filters.clientId !== undefined) {
        where.clientId = filters.clientId;
    }

    if (filters.apiId) where.apiId = filters.apiId;
    if (filters.assignmentId) where.assignmentId = filters.assignmentId;
    if (filters.scheduleId) where.scheduleId = filters.scheduleId;
    if (filters.status) where.status = filters.status;
    if (filters.createdAt && Array.isArray(filters.createdAt) && filters.createdAt.length === 2) {
        where.createdAt = {
            gte: new Date(filters.createdAt[0]),
            lte: new Date(filters.createdAt[1]),
        };
    }

    if (search.name) {
        where.OR = [
            { handlerKey: { contains: search.name, mode: 'insensitive' } },
            { api: { apiName: { contains: search.name, mode: 'insensitive' } } },
            { api: { apiCode: { contains: search.name, mode: 'insensitive' } } },
        ];
    }

    const [data, totalRecords] = await Promise.all([
        prisma.TRN_API_Execution_Log.findMany({
            where,
            include: {
                client: { select: { clientId: true, name: true, displayName: true } },
                api: { select: { id: true, apiCode: true, apiName: true, handlerKey: true, providerType: true } },
                assignment: { select: { id: true, status: true } },
                schedule: { select: { id: true, scheduleName: true, cronExpression: true, intervalMinutes: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.TRN_API_Execution_Log.count({ where }),
    ]);

    return {
        message: 'API execution logs fetched successfully',
        data: {
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

service.getLogById = async (id, user) => {
    const data = await prisma.TRN_API_Execution_Log.findUnique({
        where: { id },
        include: {
            client: { select: { clientId: true, name: true, displayName: true } },
            api: true,
            assignment: true,
            schedule: true,
        },
    });

    if (!data) throw AppError.notFound('API execution log not found');
    if (!isSuperAdmin(user) && data.clientId !== user.clientId) {
        throw AppError.forbidden('Access denied.');
    }

    return {
        message: 'API execution log fetched successfully',
        data,
    };
};

module.exports = service;
