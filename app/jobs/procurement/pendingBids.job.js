const { CronJob } = require('cron');
const got = require('got'); 
const bidService = require('../../modules/operation/procurement/bid/bid.service');
const logger = require('../../shared/logging/winstonLogger')('[PendingBidDigest]');
const AI_BASE_URL = process.env.AI_SERVICE_URL;
const TIMEZONE = process.env.PENDING_BID_TIMEZONE || 'Asia/Kolkata';
const CRON_EXPRESSION = process.env.PENDING_BID_CRON || '*/1 * * * *';

let job = null;
let tickRunning = false;

const runPendingBids = async () => {
    const payload = await bidService.getPendingTripBids();
    logger.info(`Pending bids fetched: ${JSON.stringify(payload)}`);

    const trips = payload?.data?.data || [];

    if (trips.length > 0) {
        await sendToThirdParty(trips);
    } else {
        logger.info('No pending bids to send');
    }

    return payload;
};

const sendToThirdParty = async (trips) => {
    for (const trip of trips) { 
        console.log(trip);
        try {
            const response = await got.post(
                `${AI_BASE_URL}/vendor-call/collect`,
                {
                    json: trip,
                    responseType: 'json',
                    timeout: 10000,
                }
            );
            logger.info(`Trip ${trip.bidId} sent successfully: ${response.statusCode}`);
            
        } catch (error) {
            logger.error(`Failed to send trip ${trip.bidId}: ${error.message}`);
            logger.error(`Status: ${error.response?.statusCode}`);
        }
    }
};

module.exports.start = () => {
    if (job) return;

    job = new CronJob(
        CRON_EXPRESSION,
        async () => {
            if (tickRunning) {
                logger.warn('Pending bids tick skipped because previous tick is still running');
                return;
            }

            tickRunning = true;
            try {
                await runPendingBids();
            } catch (error) {
                logger.error(`Pending bids failed: ${error.message}`);
            } finally {
                tickRunning = false;
            }
        },
        null,
        false,
        TIMEZONE
    );

    job.start();
    logger.info(`Pending bids scheduler started with cron ${CRON_EXPRESSION}`);
};

module.exports.stop = () => {
    if (!job) return;
    job.stop();
    job = null;
    tickRunning = false;
    logger.info('Pending bids scheduler stopped');
};

module.exports.runPendingBids = runPendingBids;
