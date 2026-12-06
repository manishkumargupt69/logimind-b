const { CronJob } = require('cron');
const cycleCountService = require('../../modules/operation/inventory/cycleCount/cycleCount.service');
const logger = require('../../shared/logging/winstonLogger')('[ItemClassificationScheduler]');

const TIMEZONE = process.env.ITEM_CLASSIFICATION_TIMEZONE || 'Asia/Kolkata';
const CRON_EXPRESSION = process.env.ITEM_CLASSIFICATION_CRON || '0 5 * * *';
const LOOKBACK_DAYS = Number(process.env.ITEM_CLASSIFICATION_LOOKBACK_DAYS || 90);

let job = null;
let tickRunning = false;

const runClassificationSync = async (lookbackDays = LOOKBACK_DAYS) => {
    logger.info(`Starting daily item FSN/ABC classification job (lookbackDays: ${lookbackDays})...`);
    const result = await cycleCountService.recalculateAllClientsClassification({ lookbackDays });
    logger.info(`Item FSN/ABC classification job finished: ${JSON.stringify(result)}`);
    return result;
};

module.exports.start = () => {
    if (job) return;

    job = new CronJob(
        CRON_EXPRESSION,
        async () => {
            if (tickRunning) {
                logger.warn('Item FSN/ABC classification tick skipped because previous tick is still running');
                return;
            }

            tickRunning = true;
            try {
                await runClassificationSync();
            } catch (error) {
                logger.error(`Item FSN/ABC classification job failed: ${error.message}`, error);
            } finally {
                tickRunning = false;
            }
        },
        null,
        false,
        TIMEZONE
    );

    job.start();
    logger.info(`Item FSN/ABC classification scheduler started with cron ${CRON_EXPRESSION} (${TIMEZONE})`);
};

module.exports.stop = () => {
    if (!job) return;
    job.stop();
    job = null;
    tickRunning = false;
    logger.info('Item FSN/ABC classification scheduler stopped');
};

module.exports.runClassificationSync = runClassificationSync;
