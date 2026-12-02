const prisma = require('../../shared/prisma/prisma');
const commonUtil = require('../../shared/helpers/commonUtil');
const config = require('../../shared/config/config');

module.exports = class NotificationSendJob {
    static async exec() {
        console.log('Cron jobs are running');
        await this.notificationSendQuery();
    }

    static async notificationSendQuery() {
        let notificationData = [];
        let apiResponse = null;

        try {
            console.log('Notification send cron job started at ', new Date());

            notificationData = await prisma.SU_MNA_Msg.findMany({
                where: { status: 'Pending' },
                take: 10,
            });

            if (notificationData.length === 0) {
                const activeClients = await prisma.MST_GBL_Client.findMany({
                    where: { active: true },
                    select: { clientId: true },
                });
                await Promise.all(activeClients.map((client) =>
                    prisma.SU_ApiLog.create({
                        data: {
                            clientId: client.clientId,
                            apiName: 'NotificationSendCron',
                            apiKey: 'CRON_JOB',
                            contextType: 'NOTIFICATION_SEND',
                            requestBody: {},
                            responseBody: null,
                            status: 'NO_PENDING',
                            errorMessage: null,
                        },
                    })
                ));
                console.log('No pending notifications found.');
                return;
            }

            if (config.mtalk) {
                apiResponse = await commonUtil.sendNotificationMtalk(notificationData);
            } else {
                apiResponse = await commonUtil.sendNotificationInterakt(notificationData);
            }

            console.log('Notification send cron job end at ', new Date());
        } catch (error) {
            console.error('Error in notification send cron job:', error);

            await prisma.SU_ApiLog.create({
                data: {
                    clientId: null,
                    apiName: 'NotificationSendCron',
                    apiKey: 'CRON_JOB',
                    contextType: 'NOTIFICATION_SEND',
                    requestBody: JSON.stringify(notificationData),
                    responseBody: null,
                    status: 'FAILED',
                    errorMessage: error.message,
                },
            });
        }
    }
};
