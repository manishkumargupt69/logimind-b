const prisma = require('../../../shared/prisma/prisma');
const AppError = require('../../../shared/errors/AppError');
const DynamicApiSchedulerJob = require('../../../jobs/apiRuntime/dynamicApiScheduler.job');
const { validateCronOrInterval, buildCronExpressionFromInterval } = require('../../../jobs/apiRuntime/apiRuntimeUtils');

const service = {};
const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const resolvePersistedCronExpression = (intervalMinutes, fallbackCronExpression = null) => {
    const generatedCronExpression = buildCronExpressionFromInterval(intervalMinutes);

    if (!generatedCronExpression || generatedCronExpression.startsWith('INTERVAL:')) {
        return fallbackCronExpression;
    }

    return generatedCronExpression;
};

const resolveIntervalScheduleType = (value) => {
    const scheduleType = value || 'INTERVAL';
    if (scheduleType !== 'INTERVAL') {
        throw AppError.badRequest('Only INTERVAL scheduleType is supported');
    }
    return scheduleType;
};

const getAssignment = async (assignmentId) => prisma.TRN_Client_API_Assignment.findUnique({
    where: { id: assignmentId },
    include: {
        api: {
            select: {
                id: true,
                apiCode: true,
                apiName: true,
                isSchedulable: true,
                ownerType: true,
            },
        },
    },
});

const assertScheduleAccess = (assignment, user) => {
    if (!assignment) throw AppError.notFound('Client API assignment not found');
    if (isSuperAdmin(user)) return;
    if (assignment.clientId !== user.clientId) throw AppError.forbidden('Access denied.');
    if (assignment.api?.ownerType !== 'CLIENT') {
        throw AppError.forbidden('Scheduler is allowed only for client-owned APIs.');
    }
};

const resolveExistingSchedule = async (id, body = {}) => {
    const existingById = await prisma.TRN_Client_API_Schedule.findUnique({ where: { id } });
    if (existingById) {
        return existingById;
    }

    if (!body.assignmentId) {
        return null;
    }

    const existingByAssignmentAndName = await prisma.TRN_Client_API_Schedule.findFirst({
        where: {
            assignmentId: body.assignmentId,
            scheduleName: body.scheduleName || 'default',
        },
        orderBy: [
            { isActive: 'desc' },
            { createdAt: 'desc' },
        ],
    });

    if (existingByAssignmentAndName) {
        return existingByAssignmentAndName;
    }

    return prisma.TRN_Client_API_Schedule.findFirst({
        where: {
            assignmentId: body.assignmentId,
        },
        orderBy: [
            { isActive: 'desc' },
            { createdAt: 'desc' },
        ],
    });
};

service.searchSchedules = async (body, user) => {
    const page = Number(body.page || 1);
    const limit = Number(body.limit || 50);
    const where = {};

    if (body.filters?.assignmentId) where.assignmentId = body.filters.assignmentId;
    if (body.filters?.isActive !== undefined) where.isActive = Boolean(body.filters.isActive);
    if (!isSuperAdmin(user)) {
        where.assignment = {
            clientId: user.clientId,
            api: {
                ownerType: 'CLIENT',
            },
        };
    }

    const [data, totalRecords] = await Promise.all([
        prisma.TRN_Client_API_Schedule.findMany({
            where,
            include: {
                assignment: {
                    include: {
                        client: { select: { clientId: true, name: true, displayName: true } },
                        api: { select: { id: true, apiCode: true, apiName: true, isSchedulable: true, ownerType: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.TRN_Client_API_Schedule.count({ where }),
    ]);

    return {
        message: 'Client API schedules fetched successfully',
        data: {
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

service.getScheduleById = async (id, user) => {
    const data = await prisma.TRN_Client_API_Schedule.findUnique({
        where: { id },
        include: {
                assignment: {
                    include: {
                        client: { select: { clientId: true, name: true, displayName: true } },
                        api: { select: { id: true, apiCode: true, apiName: true, isSchedulable: true, ownerType: true } },
                    },
                },
            },
    });

    if (!data) throw AppError.notFound('Client API schedule not found');
    assertScheduleAccess(data.assignment, user);

    return {
        message: 'Client API schedule fetched successfully',
        data,
    };
};

service.addSchedule = async (body, user) => {
    if (!body.assignmentId) throw AppError.badRequest('assignmentId is required');
    const assignment = await getAssignment(body.assignmentId);
    assertScheduleAccess(assignment, user);
    const scheduleType = resolveIntervalScheduleType(body.scheduleType);
    const intervalMinutes = body.intervalMinutes ? Number(body.intervalMinutes) : null;
    validateCronOrInterval({ ...body, scheduleType, intervalMinutes });
    const cronExpression = resolvePersistedCronExpression(intervalMinutes);
    const isActive = true;

    const created = await prisma.$transaction(async (tx) => {
        if (isActive) {
            await tx.TRN_Client_API_Schedule.updateMany({
                where: { assignmentId: body.assignmentId, isActive: true },
                data: { isActive: false, updateBy: user.id, updateAt: new Date() },
            });
        }

        return tx.TRN_Client_API_Schedule.create({
            data: {
                assignmentId: body.assignmentId,
                scheduleName: body.scheduleName || 'default',
                scheduleType,
                cronExpression,
                intervalMinutes,
                timezone: body.timezone || 'Asia/Kolkata',
                startAt: body.startAt ? new Date(body.startAt) : null,
                endAt: body.endAt ? new Date(body.endAt) : null,
                retryLimit: body.retryLimit ?? 0,
                retryDelaySeconds: body.retryDelaySeconds ?? 0,
                isActive,
                createdBy: user.name,
                createdById: user.id,
                createdByRole: user.role,
            },
        });
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API schedule created successfully',
        data: created,
    };
};

service.updateSchedule = async (id, body, user) => {
    const existing = await resolveExistingSchedule(id, body);
    if (!existing) {
        if (!body.assignmentId) {
            throw AppError.notFound('Client API schedule not found');
        }

        return service.addSchedule({
            assignmentId: body.assignmentId,
            scheduleName: body.scheduleName || 'default',
            intervalMinutes: body.intervalMinutes,
        }, user);
    }

    const assignment = await getAssignment(existing.assignmentId);
    assertScheduleAccess(assignment, user);
    const scheduleType = resolveIntervalScheduleType(body.scheduleType ?? existing.scheduleType);
    const hasIncomingInterval = body.intervalMinutes !== undefined;
    const intervalMinutes = hasIncomingInterval
        ? Number(body.intervalMinutes)
        : existing.intervalMinutes;
    const nextIsActive = body.isActive ?? existing.isActive;
    const cronExpression = hasIncomingInterval
        ? resolvePersistedCronExpression(intervalMinutes, existing.cronExpression)
        : existing.cronExpression;

    const updated = await prisma.$transaction(async (tx) => {
        if (nextIsActive) {
            await tx.TRN_Client_API_Schedule.updateMany({
                where: { assignmentId: existing.assignmentId, isActive: true, id: { not: id } },
                data: { isActive: false, updateBy: user.id, updateAt: new Date() },
            });
        }

        return tx.TRN_Client_API_Schedule.update({
            where: { id },
            data: {
                scheduleName: body.scheduleName ?? existing.scheduleName,
                scheduleType,
                cronExpression,
                intervalMinutes,
                timezone: body.timezone ?? existing.timezone,
                startAt: body.startAt ? new Date(body.startAt) : existing.startAt,
                endAt: body.endAt ? new Date(body.endAt) : existing.endAt,
                retryLimit: body.retryLimit ?? existing.retryLimit,
                retryDelaySeconds: body.retryDelaySeconds ?? existing.retryDelaySeconds,
                isActive: nextIsActive,
                lastRunAt: body.lastRunAt ? new Date(body.lastRunAt) : existing.lastRunAt,
                nextRunAt: body.nextRunAt ? new Date(body.nextRunAt) : existing.nextRunAt,
                lastStatus: body.lastStatus ?? existing.lastStatus,
                updateBy: user.id,
                updateAt: new Date(),
            },
        });
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API schedule updated successfully',
        data: updated,
    };
};

service.deleteSchedule = async (id, user) => {
    const existing = await prisma.TRN_Client_API_Schedule.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Client API schedule not found');

    const assignment = await getAssignment(existing.assignmentId);
    assertScheduleAccess(assignment, user);

    await prisma.TRN_Client_API_Schedule.delete({ where: { id } });
    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'Client API schedule deleted successfully',
        data: { id },
    };
};

module.exports = service;
