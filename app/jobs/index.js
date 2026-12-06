const { CronJob } = require('cron');
const DynamicApiSchedulerJob = require('./apiRuntime/dynamicApiScheduler.job');
const AutoMailSchedulerJob = require('./autoMail/autoMailScheduler.job');
const NotificationSendJob = require('./notifications/notificationSend.job');
const PendingBidsJob = require('./procurement/pendingBids.job');
const UserFolderDuplicateSummaryJob = require('./ai/userFolderDuplicateSummary.job');
const VehicleDailyKilometerJob = require('./gps/vehicleDailyKilometer.job');
const FetchCfrEventJob = require('./operation/fetchCfrEvent.job');
const OnHandDayWiseInventoryJob = require('./inventory/onHandDayWiseInventory.job');
const ItemClassificationJob = require('./inventory/itemClassification.job');
const logger = require('../shared/logging/winstonLogger')('[Scheduler]');

const shouldRunScheduler = () => process.env.RUN_SCHEDULER === 'true';
const NOTIFICATION_SEND_CRON = '* * * * *';
let notificationSendCron = null;

module.exports.startAll = () => {
    if (!shouldRunScheduler()) {
        logger.info('Scheduler startup skipped');
        return;
    }

    logger.info('Starting cron jobs...');
    startDynamicApiScheduler();
    startAutoMailScheduler();
    startNotificationSendScheduler();
    startPendingBidsScheduler();
    startUserFolderDuplicateSummaryScheduler();
    startVehicleDailyKilometerScheduler();
    startCfrEventScheduler();
    startOnHandDayWiseInventoryScheduler();
    startItemClassificationScheduler();
};

module.exports.stopAll = () => {
    if (!shouldRunScheduler()) {
        return;
    }

    DynamicApiSchedulerJob.stop();
    AutoMailSchedulerJob.stop();
    stopNotificationSendScheduler();
    PendingBidsJob.stop();
    UserFolderDuplicateSummaryJob.stop();
    VehicleDailyKilometerJob.stop();
    FetchCfrEventJob.stop();
    OnHandDayWiseInventoryJob.stop();
    ItemClassificationJob.stop();
    logger.info('All cron jobs stopped');
};

function startDynamicApiScheduler() {
    DynamicApiSchedulerJob.start();
}

function startAutoMailScheduler() {
    AutoMailSchedulerJob.start();
}

function startNotificationSendScheduler() {
    if (notificationSendCron) return;
    notificationSendCron = new CronJob(
        NOTIFICATION_SEND_CRON,
        () => NotificationSendJob.exec(),
        null,
        false,
        process.env.AUTO_MAIL_TIMEZONE || 'Asia/Kolkata'
    );
    notificationSendCron.start();
}

function stopNotificationSendScheduler() {
    if (!notificationSendCron) return;
    notificationSendCron.stop();
    notificationSendCron = null;
}

function startPendingBidsScheduler() {
    PendingBidsJob.start();
}

function startUserFolderDuplicateSummaryScheduler() {
    UserFolderDuplicateSummaryJob.start();
}

function startVehicleDailyKilometerScheduler() {
    VehicleDailyKilometerJob.start();
}

function startCfrEventScheduler() {
    FetchCfrEventJob.start();
}

function startOnHandDayWiseInventoryScheduler() {
    OnHandDayWiseInventoryJob.start();
}

function startItemClassificationScheduler() {
    ItemClassificationJob.start();
}
