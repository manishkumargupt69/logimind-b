const { CronJob } = require('cron');
const prisma = require('../../shared/prisma/prisma');
const logger = require('../../shared/logging/winstonLogger')('[DynamicApiScheduler]');
const { getApiHandler, getApiHandlerMeta } = require('./apiHandlerRegistry');

const jobs = new Map();
const runningSchedules = new Set();
const toSingleLine = (value) => String(value || '').replace(/\s+/g, ' ').trim();

const buildScheduleLabel = (schedule) => `${schedule.id}:${schedule.assignment?.api?.handlerKey || 'unknown'}`;

const buildExecutionPayload = async (schedule) => {
    const assignment = schedule.assignment;
    const api = assignment?.api;

    return {
        clientId: assignment.clientId,
        apiId: api.id,
        assignmentId: assignment.id,
        scheduleId: schedule.id,
        handlerKey: api.handlerKey || null,
    };
};

const markScheduleRun = async (scheduleId, data) => {
    await prisma.TRN_Client_API_Schedule.update({
        where: { id: scheduleId },
        data,
    });
};

const runScheduledApi = async (schedule) => {
    const label = buildScheduleLabel(schedule);
    if (runningSchedules.has(schedule.id)) {
        logger.warn(`Skipping ${label} because previous run is still active`);
        return;
    }

    const handlerKey = schedule.assignment?.api?.handlerKey;
    const handler = getApiHandler(handlerKey);
    if (!handler) {
        logger.warn(`No handler registered for ${handlerKey || 'missing-handler-key'}`);
        return;
    }

    runningSchedules.add(schedule.id);
    const startedAt = new Date();
    let logEntry = null;

    try {
        const executionPayload = await buildExecutionPayload(schedule);
        logEntry = await prisma.TRN_API_Execution_Log.create({
            data: {
                ...executionPayload,
                status: 'RUNNING',
                startedAt,
                requestMeta: {
                    scheduleName: schedule.scheduleName,
                    cronExpression: schedule.cronExpression,
                    intervalMinutes: schedule.intervalMinutes,
                    timezone: schedule.timezone,
                },
            },
        });

        await markScheduleRun(schedule.id, {
            lastRunAt: startedAt,
            lastStatus: 'RUNNING',
        });

        await handler({
            schedule,
            assignment: schedule.assignment,
            api: schedule.assignment.api,
            activeConfig: schedule.assignment.configs?.find((item) => item.isActive) || null,
        });

        const endedAt = new Date();
        await prisma.TRN_API_Execution_Log.update({
            where: { id: logEntry.id },
            data: {
                status: 'SUCCESS',
                endedAt,
                durationMs: endedAt.getTime() - startedAt.getTime(),
            },
        });

        await markScheduleRun(schedule.id, {
            lastStatus: 'SUCCESS',
        });
    } catch (error) {
        const endedAt = new Date();
        logger.error(`Dynamic API schedule failed: ${error.message}`);

        if (logEntry) {
            await prisma.TRN_API_Execution_Log.update({
                where: { id: logEntry.id },
                data: {
                    status: 'FAILED',
                    errorMessage: error.message || 'Unknown error',
                    endedAt,
                    durationMs: endedAt.getTime() - startedAt.getTime(),
                    responseMeta: {
                        message: error.message || 'Unknown error',
                    },
                },
            });
        }

        await markScheduleRun(schedule.id, {
            lastStatus: 'FAILED',
        });
    } finally {
        runningSchedules.delete(schedule.id);
    }
};

const loadAssignmentForExecution = async (assignmentId) => {
    return prisma.TRN_Client_API_Assignment.findUnique({
        where: { id: assignmentId },
        include: {
            api: true,
            configs: true,
            schedules: true,
            client: {
                select: { clientId: true, name: true, displayName: true },
            },
        },
    });
};

module.exports.runAssignmentNow = async (assignmentId) => {
    const assignment = await loadAssignmentForExecution(assignmentId);
    if (!assignment) {
        throw new Error('Client API assignment not found');
    }

    if (assignment.status !== 'ACTIVE') {
        throw new Error('Client API assignment is not active');
    }

    if (!assignment.api?.isActive) {
        throw new Error('Assigned API is not active');
    }

    const handler = getApiHandler(assignment.api.handlerKey);
    const handlerMeta = getApiHandlerMeta(assignment.api.handlerKey);
    if (!handler) {
        throw new Error(`No handler registered for ${assignment.api.handlerKey || 'missing-handler-key'}`);
    }
    if (!handlerMeta?.supportsManualTrigger) {
        throw new Error(`Manual trigger is not supported for ${assignment.api.handlerKey}`);
    }

    const activeConfig = assignment.configs?.find((item) => item.isActive) || null;
    const startedAt = new Date();
    const logEntry = await prisma.TRN_API_Execution_Log.create({
        data: {
            clientId: assignment.clientId,
            apiId: assignment.apiId,
            assignmentId: assignment.id,
            scheduleId: null,
            handlerKey: assignment.api.handlerKey || null,
            status: 'RUNNING',
            startedAt,
            requestMeta: {
                triggerType: 'MANUAL',
            },
        },
    });

    try {
        await handler({
            schedule: null,
            assignment,
            api: assignment.api,
            activeConfig,
            triggerType: 'MANUAL',
        });

        const endedAt = new Date();
        await prisma.TRN_API_Execution_Log.update({
            where: { id: logEntry.id },
            data: {
                status: 'SUCCESS',
                endedAt,
                durationMs: endedAt.getTime() - startedAt.getTime(),
            },
        });

        return await prisma.TRN_API_Execution_Log.findUnique({
            where: { id: logEntry.id },
            include: {
                api: { select: { id: true, apiCode: true, apiName: true, handlerKey: true } },
                client: { select: { clientId: true, name: true, displayName: true } },
            },
        });
    } catch (error) {
        const endedAt = new Date();
        await prisma.TRN_API_Execution_Log.update({
            where: { id: logEntry.id },
            data: {
                status: 'FAILED',
                errorMessage: error.message || 'Unknown error',
                endedAt,
                durationMs: endedAt.getTime() - startedAt.getTime(),
                responseMeta: {
                    triggerType: 'MANUAL',
                    message: error.message || 'Unknown error',
                },
            },
        });
        throw error;
    }
};

const createJobForSchedule = (schedule) => {
    const handlerMeta = getApiHandlerMeta(schedule.assignment?.api?.handlerKey);
    if (!handlerMeta?.supportsSchedule) {
        logger.warn(`Handler ${schedule.assignment?.api?.handlerKey || 'unknown'} does not support schedule execution`);
        return null;
    }

    if (schedule.scheduleType === 'CRON') {
        if (!schedule.cronExpression) {
            logger.warn(`Missing cronExpression for ${schedule.id}`);
            return null;
        }

        return new CronJob(
            schedule.cronExpression,
            async () => runScheduledApi(schedule),
            null,
            false,
            schedule.timezone || 'Asia/Kolkata'
        );
    }

    if (schedule.scheduleType === 'INTERVAL') {
        if (!schedule.intervalMinutes || Number(schedule.intervalMinutes) <= 0) {
            logger.warn(`Missing intervalMinutes for ${schedule.id}`);
            return null;
        }

        let timer = null;
        return {
            start() {
                timer = setInterval(() => {
                    runScheduledApi(schedule).catch((error) => {
                        logger.error(`Interval schedule failed for ${schedule.id}: ${error.message}`);
                    });
                }, Number(schedule.intervalMinutes) * 60 * 1000);
            },
            stop() {
                if (timer) clearInterval(timer);
            },
        };
    }

    logger.warn(`Unsupported schedule type for ${schedule.id}`);
    return null;
};

module.exports.start = async () => {
    try {
        const schedules = await prisma.TRN_Client_API_Schedule.findMany({
            where: {
                isActive: true,
                assignment: {
                    status: 'ACTIVE',
                    api: {
                        isActive: true,
                    },
                },
            },
            include: {
                assignment: {
                    include: {
                        api: true,
                        configs: true,
                    },
                },
            },
        });

        schedules.forEach((schedule) => {
            const job = createJobForSchedule(schedule);
            if (!job) return;
            job.start();
            jobs.set(schedule.id, job);
            logger.info(`Registered dynamic API schedule ${buildScheduleLabel(schedule)} with ${schedule.scheduleType}`);
        });
    } catch (error) {
        logger.warn(`Dynamic API scheduler startup skipped: ${toSingleLine(error.message)}`);
    }
};

module.exports.reload = async () => {
    module.exports.stop();
    await module.exports.start();
};

module.exports.stop = () => {
    jobs.forEach((job) => job.stop());
    jobs.clear();
    runningSchedules.clear();
    logger.info('Stopped all dynamic API schedules');
};
