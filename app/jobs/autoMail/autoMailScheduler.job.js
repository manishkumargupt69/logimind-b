const { CronJob } = require('cron');
const moment = require('moment-timezone');
const prisma = require('../../shared/prisma/prisma');
const logger = require('../../shared/logging/winstonLogger')('[AutoMailScheduler]');

const TIMEZONE = process.env.AUTO_MAIL_TIMEZONE || 'Asia/Kolkata';
const runningConfigs = new Set();
let job = null;
let tickRunning = false;

const normalizeTime = (value) => String(value || '').trim();

const getReportLabel = (config) => (
    config.reportName?.codeValue
    || config.reportName?.description
    || config.reportName?.moduleName
    || 'Report'
);

const isSameRunWindow = (lastRunAt, now) => {
    if (!lastRunAt) return false;
    return moment(lastRunAt).tz(TIMEZONE).format('YYYY-MM-DD HH:mm') === now.format('YYYY-MM-DD HH:mm');
};

const isDueNow = (config, now) => {
    if (normalizeTime(config.sendTime) !== now.format('HH:mm')) {
        return false;
    }

    if (isSameRunWindow(config.lastRunAt, now)) {
        return false;
    }

    if (config.frequency === 'DAILY') {
        return true;
    }

    if (config.frequency === 'WEEKLY') {
        return Number(config.dayOfWeek) === now.day();
    }

    if (config.frequency === 'MONTHLY') {
        return Number(config.dayOfMonth) === now.date();
    }

    return false;
};

const buildSubject = (config) => {
    if (config.mailType === 'REPORT') {
        return `${getReportLabel(config)} report`;
    }

    return 'Scheduled notification';
};

const buildMessage = (config) => {
    if (config.mailType === 'REPORT') {
        return `Scheduled report "${getReportLabel(config)}" is due.`;
    }

    return 'Scheduled notification is due.';
};

const fetchRecipients = async (config) => {
    const roleIds = config.roles.map((item) => item.roleId);
    if (!roleIds.length) return [];

    const users = await prisma.MST_ADM_User.findMany({
        where: {
            clientId: config.clientId,
            isActive: true,
            email: { not: '' },
            userCompany: {
                some: {
                    companyId: config.companyId,
                    userRole: {
                        some: {
                            roleId: { in: roleIds },
                        },
                    },
                },
            },
        },
        select: {
            id: true,
            name: true,
            email: true,
            clientId: true,
        },
    });

    return users.filter((user) => user.email);
};

const queueEmailMessages = async (config, recipients) => {
    if (!recipients.length) return 0;

    const subject = buildSubject(config);
    const message = buildMessage(config);

    await prisma.SU_MNA_Msg.createMany({
        data: recipients.map((recipient) => ({
            mode: 'email',
            subject,
            message,
            email: recipient.email,
            userId: recipient.id,
            clientId: recipient.clientId,
            status: 'Pending',
            createdByRole: 'System',
            createdById: 'AutoMailScheduler',
            createdBy: 'AutoMailScheduler',
            meta: {
                autoMailConfigId: config.id,
                mailType: config.mailType,
                reportNameId: config.reportNameId,
                reportName: config.mailType === 'REPORT' ? getReportLabel(config) : null,
                companyId: config.companyId,
                frequency: config.frequency,
                sendTime: config.sendTime,
            },
        })),
    });

    return recipients.length;
};

const executeConfig = async (config) => {
    if (runningConfigs.has(config.id)) {
        logger.warn(`Skipping ${config.id}; previous run is still active`);
        return;
    }

    runningConfigs.add(config.id);
    const startedAt = new Date();

    try {
        await prisma.MST_CFG_AutoMailConfig.update({
            where: { id: config.id },
            data: {
                lastRunAt: startedAt,
                lastStatus: 'RUNNING',
                lastError: null,
            },
        });

        const recipients = await fetchRecipients(config);
        const queuedCount = await queueEmailMessages(config, recipients);

        await prisma.MST_CFG_AutoMailConfig.update({
            where: { id: config.id },
            data: {
                lastStatus: 'SUCCESS',
                lastError: null,
            },
        });

        await prisma.SU_ApiLog.create({
            data: {
                clientId: config.clientId || null,
                apiName: 'AutoMailScheduler',
                apiKey: 'CRON_JOB',
                contextType: 'AUTO_MAIL',
                requestBody: {
                    autoMailConfigId: config.id,
                    mailType: config.mailType,
                    reportNameId: config.reportNameId,
                },
                responseBody: { queuedCount },
                status: 'SUCCESS',
                errorMessage: null,
            },
        });

        logger.info(`Auto mail config ${config.id} queued ${queuedCount} email(s)`);
    } catch (error) {
        logger.error(`Auto mail config ${config.id} failed: ${error.message}`);

        await prisma.MST_CFG_AutoMailConfig.update({
            where: { id: config.id },
            data: {
                lastStatus: 'FAILED',
                lastError: error.message || 'Unknown error',
            },
        });

        await prisma.SU_ApiLog.create({
            data: {
                clientId: config.clientId || null,
                apiName: 'AutoMailScheduler',
                apiKey: 'CRON_JOB',
                contextType: 'AUTO_MAIL',
                requestBody: { autoMailConfigId: config.id },
                responseBody: null,
                status: 'FAILED',
                errorMessage: error.message || 'Unknown error',
            },
        });
    } finally {
        runningConfigs.delete(config.id);
    }
};

const runDueConfigs = async () => {
    if (tickRunning) {
        logger.warn('Auto mail scheduler tick skipped because previous tick is still running');
        return;
    }

    tickRunning = true;
    const now = moment().tz(TIMEZONE);

    try {
        const configs = await prisma.MST_CFG_AutoMailConfig.findMany({
            where: { isActive: true },
            include: {
                reportName: true,
                roles: true,
            },
        });

        const dueConfigs = configs.filter((config) => isDueNow(config, now));

        for (const config of dueConfigs) {
            await executeConfig(config);
        }
    } finally {
        tickRunning = false;
    }
};

module.exports.start = () => {
    if (job) return;

    job = new CronJob(
        '* * * * *',
        async () => {
            try {
                await runDueConfigs();
            } catch (error) {
                logger.error(`Auto mail scheduler tick failed: ${error.message}`);
            }
        },
        null,
        false,
        TIMEZONE
    );

    job.start();
    logger.info('Auto mail scheduler started');
};

module.exports.stop = () => {
    if (!job) return;
    job.stop();
    job = null;
    tickRunning = false;
    runningConfigs.clear();
    logger.info('Auto mail scheduler stopped');
};

module.exports.runDueConfigs = runDueConfigs;
