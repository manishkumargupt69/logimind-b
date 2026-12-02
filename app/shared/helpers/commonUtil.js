const prisma = require('../prisma/prisma');
const sms = require('../integrations/sms');
const whatsApp = require('../integrations/whatsApp');
const email = require('../integrations/email');
const crypto = require("crypto");
const CryptoJS = require('crypto-js');
const config = require('../config/config');
const logger = require('../logging/winstonLogger')('[CommonUtil]');
const AppError = require('../errors/AppError');
const { getModelFieldNames } = require('./dmmfHelper');
if (!config.passwordKey) {
    throw AppError.internal('PASSWORD_KEY is not configured');
}
const AES_KEY = Buffer.from(config.passwordKey.padEnd(32, '0'), 'utf8'); // must be 32 bytes

const parseJsonConfig = (value) => {
    if (!value) return null;
    if (typeof value === 'object') return value;

    try {
        return JSON.parse(value);
    } catch (error) {
        throw AppError.badRequest('Invalid SMTP_CONFIG JSON in systemLevel');
    }
};

const getCompanySmtpConfig = async (notification) => {
    const isAutoMail = Boolean(notification.meta?.autoMailConfigId);
    const companyId = notification.meta?.companyId;
    const clientId = notification.clientId;

    if (!isAutoMail && (!companyId || !clientId)) {
        return null;
    }

    if (!companyId || !clientId) {
        throw AppError.internal('Company SMTP_CONFIG is missing');
    }

    const companyConfig = await prisma.MST_CFG_SystemLevel.findFirst({
        where: {
            clientId,
            companyId,
            level: 'MAIL',
            parameterName: 'SMTP_CONFIG',
            deleted: false,
        },
        orderBy: { createdAt: 'desc' },
        select: { parameterValue: true },
    });

    if (companyConfig) {
        return parseJsonConfig(companyConfig.parameterValue);
    }

    if (isAutoMail) {
        throw AppError.internal('Company SMTP_CONFIG is missing');
    }

    return null;
};

const logEmailFailure = async (notification, error) => {
    try {
        await prisma.SU_ApiLog.create({
            data: {
                clientId: notification.clientId || null,
                apiName: 'EmailNotificationSend',
                apiKey: 'SMTP',
                contextType: notification.meta?.autoMailConfigId ? 'AUTO_MAIL_EMAIL' : 'EMAIL_NOTIFICATION',
                requestBody: {
                    notificationId: notification.id,
                    autoMailConfigId: notification.meta?.autoMailConfigId || null,
                    clientId: notification.clientId || null,
                    companyId: notification.meta?.companyId || null,
                    email: notification.email || null,
                },
                responseBody: null,
                status: 'FAILED',
                errorMessage: error.message,
            },
        });
    } catch (logError) {
        logger.error(`Email failure log failed: ${logError.message}`);
    }
};

const sendEmailNotification = async (notification) => {
    try {
        const smtpConfig = await getCompanySmtpConfig(notification);
        const mailResponse = await email.sendEmail({
            to: notification.email,
            subject: notification.subject,
            text: notification.message,
            html: notification.meta?.html,
            smtpConfig,
        });

        await prisma.SU_MNA_Msg.update({
            where: { id: notification.id },
            data: {
                status: 'Sent',
                msgid: mailResponse.messageId || null,
                sendAt: new Date(),
                sendBy: 'SMTP'
            }
        });
    } catch (error) {
        await prisma.SU_MNA_Msg.update({
            where: { id: notification.id },
            data: {
                status: 'Failed',
                errorMessage: error.message,
                errorAt: new Date(),
                retryCount: notification.retryCount + 1
            }
        });

        await logEmailFailure(notification, error);
    }
};

module.exports = {
    sendNotificationMtalk : async (notificationData) => {
        for (let notification of notificationData) {
            if (notification.mode === 'sms') {
                let msgSend = await sms.sendSms(notification.mobile);
                if (msgSend.status && msgSend.status === 'OK') {
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Sent' , msgid : msgSend.data[0].msgid ,sendAt: new Date() , sendBy:"Mtalk" }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: { msgid: msgSend.data[0].msgid }, status: 'SUCCESS', errorMessage: null } });
                }else{
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Failed' , errorMessage : msgSend.message ,errorAt: new Date() , retryCount : notification.retryCount + 1 }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: null, status: 'FAILED', errorMessage: msgSend.message || null } });
                }
            } else if (notification.mode === 'whatsapp') {

                // mtalk whatsapp otp start
                let whatsAppOtpSend = await whatsApp.sendWhatsAppMtalkOtp(notification.mobile);
                if (whatsAppOtpSend.statusCode && whatsAppOtpSend.statusCode === '200') {
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Sent' , msgid : whatsAppOtpSend.mid , sendAt: new Date(), sendBy:"Mtalk" }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: { mid: whatsAppOtpSend.mid }, status: 'SUCCESS', errorMessage: null } });
                }
                // mtalk whatsapp otp end

                // mtalk whatsapp message start
                let whatsappMsgSend = await whatsApp.sendWhatsAppMtalkMsg(notification.mobile);
                if (whatsappMsgSend.statusCode && whatsappMsgSend.statusCode === '200') {
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Sent' , msgid : whatsappMsgSend.mid  , sendAt: new Date() , sendBy:"Mtalk" }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: { mid: whatsappMsgSend.mid }, status: 'SUCCESS', errorMessage: null } });
                }
                // mtalk whatsapp message end


            } else if (notification.mode === 'email') {
                await sendEmailNotification(notification);
            } else {
                logger.warn(`Unknown notification type: ${notification.mode}`);
            }
        }
    },
    sendNotificationInterakt: async (notificationData) => {
        for (let notification of notificationData) {
            if (notification.mode === 'sms') {
                let msgSend = await sms.sendSms(notification.mobile);
                if (msgSend.status && msgSend.status === 'OK') {
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Sent' , msgid : msgSend.msgid ,sendAt: new Date() , sendBy:"Mtalk" }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: { msgid: msgSend.msgid }, status: 'SUCCESS', errorMessage: null } });
                }else{
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Failed' , errorMessage : msgSend.message ,errorAt: new Date() , retryCount : notification.retryCount + 1 }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: null, status: 'FAILED', errorMessage: msgSend.message || null } });
                }
            } else if (notification.mode === 'whatsapp') {

                // interakt whatsapp otp start
                let whatsAppOtpSend = await whatsApp.sendWhatsAppInteraktOtp(notification.mobile);
                if (whatsAppOtpSend.result) {
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Sent' , msgid : whatsAppOtpSend.id , sendAt: new Date(), sendBy:"Interakt" }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: { id: whatsAppOtpSend.id }, status: 'SUCCESS', errorMessage: null } });
                }else{
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Failed' , errorMessage : msgSend.message ,errorAt: new Date() , retryCount : notification.retryCount + 1 }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: null, status: 'FAILED', errorMessage: msgSend.message || null } });
                }
                // interakt whatsapp otp end

                // interakt whatsapp message start
                let whatsappMsgSend = await whatsApp.sendWhatsAppInteraktMsg(notification.mobile);
                if (whatsappMsgSend.result) {
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Sent' , msgid : whatsappMsgSend.id  , sendAt: new Date() , sendBy:"Interakt" }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: { id: whatsappMsgSend.id }, status: 'SUCCESS', errorMessage: null } });
                }else{
                    await prisma.SU_MNA_Msg.update({
                        where: { id: notification.id },
                        data: { status: 'Failed' , errorMessage : msgSend.message ,errorAt: new Date() , retryCount : notification.retryCount + 1 }
                    })
                    await prisma.SU_ApiLog.create({ data: { clientId: notification.clientId || null, apiName: 'NotificationSendCron', apiKey: 'CRON_JOB', contextType: 'NOTIFICATION_SEND', requestBody: { id: notification.id, mode: notification.mode, mobile: notification.mobile }, responseBody: null, status: 'FAILED', errorMessage: msgSend.message || null } });
                }
                // interakt whatsapp message end

            } else if (notification.mode === 'email') {
                await sendEmailNotification(notification);
            } else {
                logger.warn(`Unknown notification type: ${notification.mode}`);
            }
        }
    },
    autoGenerateCode: async (table, code, selectedKey, clientId, companyId, tx) => {
        const db = tx ?? prisma;
        const selectObj = {};
        selectObj[selectedKey] = true;
        logger.debug(`Auto-generate code requested for table=${table}, selectedKey=${selectedKey}, clientId=${clientId}, companyId=${companyId}`);
        if (!table || !code || !selectedKey) {
            throw AppError.badRequest("table, code and selectedKey are required");
        }

        const fieldNames = await getModelFieldNames(table);
        let nextNumber = 1;

        try {
            // Use numeric SQL regex to get the TRUE maximum numeric sequence (avoids lexicographical 'ITEM999' > 'ITEM1000' duplicate bug)
            const escapedCode = String(code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const clientCondition = (fieldNames.includes('clientId') && clientId !== undefined && clientId !== null)
                ? ` AND "clientId" = ${Number(clientId)}`
                : '';
            const companyCondition = (fieldNames.includes('companyId') && companyId !== undefined && companyId !== null)
                ? ` AND "companyId" = '${String(companyId).replace(/'/g, "''")}'`
                : '';

            const rawQuery = `
                SELECT COALESCE(MAX(CAST(SUBSTRING("${selectedKey}" FROM '[0-9]+$') AS BIGINT)), 0) AS "maxSeq"
                FROM "${table}"
                WHERE "${selectedKey}" ~ '^${escapedCode}[0-9]+$'${clientCondition}${companyCondition}
            `;
            const result = await db.$queryRawUnsafe(rawQuery);
            if (result && result[0] && result[0].maxSeq != null) {
                const maxSeq = Number(result[0].maxSeq);
                if (maxSeq > 0) {
                    nextNumber = maxSeq + 1;
                }
            }
        } catch (rawErr) {
            logger.warn(`Failed numeric sequence query for ${table}.${selectedKey}, falling back to findFirst: ${rawErr.message}`);
            const where = {
                ...(fieldNames.includes('clientId') && clientId !== undefined && clientId !== null && { clientId }),
                ...(fieldNames.includes('companyId') && companyId !== undefined && companyId !== null && { companyId }),
                [selectedKey]: { startsWith: code }
            };

            const latestCode = await db[table].findFirst({
                where,
                orderBy: fieldNames.includes('createdAt') ? { createdAt: 'desc' } : { [selectedKey]: 'desc' },
                select: selectObj
            });

            if (latestCode?.[selectedKey]) {
                const match = latestCode[selectedKey].match(/\d+$/);
                if (match) {
                    nextNumber = parseInt(match[0], 10) + 1;
                }
            }
        }

        const padded = String(nextNumber).padStart(3, '0'); // e.g., 001, 002, 1000, 1001
        return code + padded;
    },
    decryptPassword :async (encryptedBase64, ivBase64) =>{
        try {
            let resolvedIvBase64 = ivBase64;
            let resolvedEncryptedBase64 = encryptedBase64;

            if (!resolvedIvBase64 && typeof encryptedBase64 === 'string' && encryptedBase64.includes(':')) {
                const [inlineIv, inlineEncrypted] = encryptedBase64.split(':');
                resolvedIvBase64 = inlineIv;
                resolvedEncryptedBase64 = inlineEncrypted;
            }

            if (!resolvedIvBase64) {
                throw AppError.badRequest('IV is required to decrypt password');
            }

            const iv = Buffer.from(resolvedIvBase64, 'base64');
            const encrypted = Buffer.from(resolvedEncryptedBase64, 'base64');

            const decipher = crypto.createDecipheriv('aes-256-cbc', AES_KEY, iv);
            decipher.setAutoPadding(true);

            let decrypted = decipher.update(encrypted, null, 'utf8');
            decrypted += decipher.final('utf8');
            return decrypted;
        } catch (err) {
            logger.error(`Password decryption failed: ${err.message}`);
            throw AppError.badRequest('Failed to decrypt password');
        }
    },
    simulateFrontendEncryption:async (plainText) =>{
        const key = CryptoJS.enc.Utf8.parse(config.passwordKey.padEnd(32, '0'));
        const iv = CryptoJS.lib.WordArray.random(16);

        const encrypted = CryptoJS.AES.encrypt(plainText, key, {
            iv,
            mode: CryptoJS.mode.CBC,
            padding: CryptoJS.pad.Pkcs7
        });

        return {
            password: `${CryptoJS.enc.Base64.stringify(iv)}:${CryptoJS.enc.Base64.stringify(encrypted.ciphertext)}`,
            iv: CryptoJS.enc.Base64.stringify(iv)
        };
    }
}


