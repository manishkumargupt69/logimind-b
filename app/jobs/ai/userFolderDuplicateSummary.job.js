const { CronJob } = require('cron');
const aiRepository = require('../../thirdParty/ai/ai.repository');
const logger = require('../../shared/logging/winstonLogger')('[AiDuplicateSummaryScheduler]');

const TIMEZONE = process.env.AI_DUPLICATE_SUMMARY_TIMEZONE || 'Asia/Kolkata';
const CRON_EXPRESSION = process.env.AI_DUPLICATE_SUMMARY_CRON || '0 3 * * *';

let job = null;
let tickRunning = false;

const rebuildUserFolderDuplicateSummarySnapshot = async () => {
    const snapshotDate = new Date();
    const summaryRows = await aiRepository.getUserFolderDuplicateSummary({});
    const summaryReplaceResult = await aiRepository.replaceUserFolderDuplicateSummarySnapshot(summaryRows, snapshotDate);

    logger.info(
        `Duplicate summary snapshot rebuilt. summarySourceRows=${summaryRows.length} summaryInsertedRows=${summaryReplaceResult.insertedCount}`
    );

    return {
        success: true,
        summarySourceRows: summaryRows.length,
        summaryInsertedRows: summaryReplaceResult.insertedCount,
        snapshotDate,
    };
};

module.exports.start = () => {
    if (job) return;

    logger.info(`Initializing AI duplicate summary scheduler with cron ${CRON_EXPRESSION}`);

    job = new CronJob(
        CRON_EXPRESSION,
        async () => {
            if (tickRunning) {
                logger.warn('AI duplicate summary tick skipped because previous tick is still running');
                return;
            }

            tickRunning = true;
            try {
                await rebuildUserFolderDuplicateSummarySnapshot();
            } catch (error) {
                logger.error(`AI duplicate summary scheduler failed: ${error.message}`);
            } finally {
                tickRunning = false;
            }
        },
        null,
        false,
        TIMEZONE
    );

    job.start();
    logger.info(`AI duplicate summary scheduler started with cron ${CRON_EXPRESSION}`);
};

module.exports.stop = () => {
    if (!job) return;

    job.stop();
    job = null;
    tickRunning = false;
    logger.info('AI duplicate summary scheduler stopped');
};

module.exports.rebuildUserFolderDuplicateSummarySnapshot = rebuildUserFolderDuplicateSummarySnapshot;
