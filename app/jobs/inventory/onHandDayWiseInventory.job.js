const { CronJob } = require('cron');
const onHandInventoryDayWiseService = require('../../modules/operation/inventory/onHandInventoryDayWise/onHandInventoryDayWise.service');
const logger = require('../../shared/logging/winstonLogger')('[OnHandDayWiseScheduler]');

const TIMEZONE = process.env.ONHAND_DAYWISE_TIMEZONE || 'Asia/Kolkata';
const CRON_EXPRESSION = process.env.ONHAND_DAYWISE_CRON || '0 4 * * *';
const TARGET_DATE = process.env.ONHAND_DAYWISE_TARGET_DATE || 'yesterday';

let job = null;
let tickRunning = false;

const runDayWiseSync = async (date = TARGET_DATE) => {
    logger.info(`Starting OnHand DayWise inventory sync job for target date: ${date}...`);
    const result = await onHandInventoryDayWiseService.processDayWiseInventory(date);
    logger.info(`OnHand DayWise inventory sync finished: ${JSON.stringify(result)}`);
    return result;
};

module.exports.start = () => {
    if (job) return;

    job = new CronJob(
        CRON_EXPRESSION,
        async () => {
            if (tickRunning) {
                logger.warn('OnHand DayWise inventory tick skipped because previous tick is still running');
                return;
            }

            tickRunning = true;
            try {
                await runDayWiseSync();
            } catch (error) {
                logger.error(`OnHand DayWise inventory job failed: ${error.message}`, error);
            } finally {
                tickRunning = false;
            }
        },
        null,
        false,
        TIMEZONE
    );

    job.start();
    logger.info(`OnHand DayWise inventory scheduler started with cron ${CRON_EXPRESSION} (${TIMEZONE})`);
};

module.exports.stop = () => {
    if (!job) return;
    job.stop();
    job = null;
    tickRunning = false;
    logger.info('OnHand DayWise inventory scheduler stopped');
};

module.exports.runDayWiseSync = runDayWiseSync;
