const AppError = require('../../shared/errors/AppError');

const buildCronExpressionFromInterval = (intervalMinutes) => {
    const interval = Number(intervalMinutes);

    if (!Number.isInteger(interval) || interval <= 0) {
        throw AppError.badRequest('intervalMinutes must be a positive integer');
    }

    if (interval < 60 && 60 % interval === 0) {
        return `*/${interval} * * * *`;
    }

    if (interval === 60) {
        return '0 * * * *';
    }

    if (interval < 1440 && interval % 60 === 0) {
        const hours = interval / 60;
        if (24 % hours === 0) {
            return `0 */${hours} * * *`;
        }
    }

    if (interval === 1440) {
        return '0 0 * * *';
    }

    return `INTERVAL:${interval}`;
};

const validateCronOrInterval = (body) => {
    const scheduleType = body.scheduleType || 'INTERVAL';

    if (!['CRON', 'INTERVAL', 'MANUAL', 'WEBHOOK'].includes(scheduleType)) {
        throw AppError.badRequest('Invalid scheduleType');
    }

    if (scheduleType === 'CRON' && !body.cronExpression) {
        throw AppError.badRequest('cronExpression is required for CRON schedule');
    }

    if (scheduleType === 'INTERVAL' && (!body.intervalMinutes || Number(body.intervalMinutes) <= 0)) {
        throw AppError.badRequest('intervalMinutes is required for INTERVAL schedule');
    }

    if (scheduleType === 'INTERVAL') {
        const derivedCronExpression = buildCronExpressionFromInterval(body.intervalMinutes);
        if (!derivedCronExpression || derivedCronExpression.startsWith('INTERVAL:')) {
            throw AppError.badRequest('intervalMinutes must map to a valid cron schedule');
        }
    }
};

const validateHandlerConfig = (assignment, payload = {}) => {
    const handlerKey = assignment?.api?.handlerKey;
    const secretConfig = payload.secretConfig || {};
    const baseUrlOverride = payload.baseUrlOverride || null;

    if (handlerKey === 'gps.apml.latest.sync') {
        const url = baseUrlOverride || secretConfig.url || null;
        const username = secretConfig.username || null;
        const password = secretConfig.password || null;

        if ((username && !password) || (!username && password)) {
            throw AppError.badRequest('Both username and password are required for gps.apml.latest.sync');
        }

        if ((username || password) && !url) {
            throw AppError.badRequest('url is required when APML credentials are configured');
        }
    }

    if (handlerKey === 'gps.dgfc.latest.sync') {
        const url = baseUrlOverride || secretConfig.url || null;
        const vendorKey = secretConfig.vendorKey || null;
        const clientId = assignment?.clientId || null;

        if (vendorKey && !url) {
            throw AppError.badRequest('url is required when vendorKey is configured');
        }

        if ((vendorKey || url) && !clientId) {
            throw AppError.badRequest('clientId is required when DGFC config is configured');
        }
    }

    if (handlerKey === 'fleet.jobOrder.inventory.sync' || handlerKey === 'fleet.jobOrder.insert.sync') {
        const url = baseUrlOverride || secretConfig.url || null;
        const username = secretConfig.username || null;
        const password = secretConfig.password || null;

        if ((username && !password) || (!username && password)) {
            throw AppError.badRequest(`Both username and password are required for ${handlerKey}`);
        }
    }

    if (handlerKey === 'ops.cfr.event.sync') {
        const url = baseUrlOverride || secretConfig.url || null;
        const username = secretConfig.username || null;
        const password = secretConfig.password || null;
        const clientId = assignment?.clientId || null;

        if ((username && !password) || (!username && password)) {
            throw AppError.badRequest('Both username and password are required for ops.cfr.event.sync');
        }

        if ((username || password) && !url) {
            throw AppError.badRequest('url is required when CFR credentials are configured');
        }

        if ((url || username || password) && !clientId) {
            throw AppError.badRequest('clientId is required when CFR config is configured');
        }
    }
};

module.exports = {
    buildCronExpressionFromInterval,
    validateCronOrInterval,
    validateHandlerConfig,
};
