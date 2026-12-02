const prisma = require('../../shared/prisma/prisma');
const AppError = require('../../shared/errors/AppError');
const commonHandler = require('../../shared/errors/commonErrorHandler');
const { getMessaging } = require('../../shared/integrations/firebaseAdmin');

const MAX_RETRY_COUNT = 3;
const MULTICAST_BATCH_LIMIT = 500;

const normalizeTokens = ({ token, tokens }) => {
    const normalized = [
        token,
        ...(Array.isArray(tokens) ? tokens : []),
    ]
        .filter((value) => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean);

    return [...new Set(normalized)];
};

const buildNotificationMeta = (meta, tokens) => ({
    ...(meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {}),
    tokens,
    token: tokens[0] || null,
    retryTokens: tokens,
});

const buildResponsePayload = (response) => {
    if (typeof response === 'string') {
        return response;
    }

    return JSON.stringify({
        successCount: response.successCount,
        failureCount: response.failureCount,
        responses: response.responses?.map((item) => ({
            success: item.success,
            messageId: item.messageId || null,
            error: item.error?.message || null,
        })) || [],
    });
};

const sendToFirebase = async ({ title, body, tokens }) => {
    const messaging = getMessaging();

    if (tokens.length === 1) {
        const response = await messaging.send({
            notification: { title, body },
            token: tokens[0],
        });

        return {
            status: 'Sent',
            response,
            failedTokens: [],
            successCount: 1,
            failureCount: 0,
        };
    }

    if (tokens.length > MULTICAST_BATCH_LIMIT) {
        throw AppError.badRequest(`Only ${MULTICAST_BATCH_LIMIT} tokens are allowed`);
    }

    const response = await messaging.sendEachForMulticast({
        notification: { title, body },
        tokens,
    });

    const failedTokens = response.responses
        .map((item, index) => (!item.success ? tokens[index] : null))
        .filter(Boolean);

    return {
        status: failedTokens.length > 0 ? 'Failed' : 'Sent',
        response,
        failedTokens,
        successCount: response.successCount,
        failureCount: response.failureCount,
    };
};

async function sendPushNotification(payload) {
    const {
        token,
        tokens,
        title,
        body,
        userId = null,
        mobile = null,
        email = null,
        createdByRole,
        createdById,
        createdBy = null,
        clientId = null,
        meta = null,
    } = payload;

    try {
        const targetTokens = normalizeTokens({ token, tokens });
        if (targetTokens.length === 0) {
            throw AppError.badRequest('token is required');
        }

        if (!title) throw AppError.badRequest('title is required');
        if (!body) throw AppError.badRequest('body is required');

        const msgRecord = await prisma.SU_MNA_Msg.create({
            data: {
                mode: 'FCM',
                subject: title,
                message: body,
                status: 'Pending',
                userId,
                mobile,
                email,
                createdByRole,
                createdById,
                createdBy,
                clientId,
                meta: buildNotificationMeta(meta, targetTokens),
            },
        });

        try {
            const firebaseResponse = await sendToFirebase({ title, body, tokens: targetTokens });
            const nextMeta = {
                ...(msgRecord.meta && typeof msgRecord.meta === 'object' ? msgRecord.meta : {}),
                retryTokens: firebaseResponse.failedTokens,
                deliveryStats: {
                    totalTokens: targetTokens.length,
                    successCount: firebaseResponse.successCount,
                    failureCount: firebaseResponse.failureCount,
                },
            };

            await prisma.SU_MNA_Msg.update({
                where: { id: msgRecord.id },
                data: {
                    status: firebaseResponse.status,
                    msgid: buildResponsePayload(firebaseResponse.response),
                    sendAt: firebaseResponse.successCount > 0 ? new Date() : null,
                    sendBy: createdBy,
                    errorAt: firebaseResponse.failureCount > 0 ? new Date() : null,
                    errorMessage: firebaseResponse.failureCount > 0
                        ? `${firebaseResponse.failureCount} token(s) failed`
                        : null,
                    meta: nextMeta,
                },
            });

            return {
                success: firebaseResponse.failureCount === 0,
                message: firebaseResponse.failureCount === 0
                    ? 'Push notification sent successfully'
                    : 'Push notification partially failed',
                data: {
                    msgId: msgRecord.id,
                    successCount: firebaseResponse.successCount,
                    failureCount: firebaseResponse.failureCount,
                },
            };
        } catch (error) {
            await prisma.SU_MNA_Msg.update({
                where: { id: msgRecord.id },
                data: {
                    status: 'Failed',
                    errorMessage: error.message,
                    errorAt: new Date(),
                },
            });

            throw error;
        }
    } catch (error) {
        throw commonHandler(error, 'Notification', 'sendPushNotification');
    }
}

async function retryFailedNotifications({ ids = [], user }) {
    try {
        const where = {
            mode: 'FCM',
            status: 'Failed',
            retryCount: { lt: MAX_RETRY_COUNT },
            deleted: false,
        };

        if (Array.isArray(ids) && ids.length > 0) {
            where.id = { in: ids };
        }

        if (user?.role !== 'Super Admin' && user?.clientId) {
            where.clientId = user.clientId;
        }

        const failedMsgs = await prisma.SU_MNA_Msg.findMany({
            where,
            orderBy: { createdAt: 'desc' },
        });

        if (failedMsgs.length === 0) {
            throw AppError.notFound('Notification not found');
        }

        let retriedCount = 0;

        for (const msg of failedMsgs) {
            const retryTokens = normalizeTokens({
                tokens: msg.meta?.retryTokens || msg.meta?.tokens,
                token: msg.meta?.token,
            });

            if (retryTokens.length === 0) {
                await prisma.SU_MNA_Msg.update({
                    where: { id: msg.id },
                    data: {
                        retryCount: { increment: 1 },
                        errorAt: new Date(),
                        errorMessage: 'No retry token available',
                    },
                });
                continue;
            }

            await prisma.SU_MNA_Msg.update({
                where: { id: msg.id },
                data: {
                    status: 'Retrying',
                    retryCount: { increment: 1 },
                },
            });

            try {
                const firebaseResponse = await sendToFirebase({
                    title: msg.subject,
                    body: msg.message,
                    tokens: retryTokens,
                });

                const nextMeta = {
                    ...(msg.meta && typeof msg.meta === 'object' ? msg.meta : {}),
                    retryTokens: firebaseResponse.failedTokens,
                    deliveryStats: {
                        totalTokens: retryTokens.length,
                        successCount: firebaseResponse.successCount,
                        failureCount: firebaseResponse.failureCount,
                    },
                };

                await prisma.SU_MNA_Msg.update({
                    where: { id: msg.id },
                    data: {
                        status: firebaseResponse.status,
                        msgid: buildResponsePayload(firebaseResponse.response),
                        sendAt: firebaseResponse.successCount > 0 ? new Date() : msg.sendAt,
                        sendBy: msg.createdBy,
                        errorMessage: firebaseResponse.failureCount > 0
                            ? `${firebaseResponse.failureCount} token(s) failed`
                        : null,
                        errorAt: firebaseResponse.failureCount > 0 ? new Date() : null,
                        meta: nextMeta,
                    },
                });

                retriedCount += 1;
            } catch (error) {
                await prisma.SU_MNA_Msg.update({
                    where: { id: msg.id },
                    data: {
                        status: 'Failed',
                        errorMessage: error.message,
                        errorAt: new Date(),
                    },
                });
            }
        }

        return {
            retriedCount,
            total: failedMsgs.length,
        };
    } catch (error) {
        throw commonHandler(error, 'Notification', 'retryFailedNotifications');
    }
}

async function markPushNotificationRead({ ids = [], user }) {
    try {
        const normalizedIds = [...new Set(
            (Array.isArray(ids) ? ids : [])
                .filter((id) => typeof id === 'string')
                .map((id) => id.trim())
                .filter(Boolean)
        )];

        if (normalizedIds.length === 0) {
            throw AppError.badRequest('ids must be a non-empty array');
        }

        const notifications = await prisma.SU_MNA_Msg.findMany({
            where: {
                id: { in: normalizedIds },
                mode: 'FCM',
                deleted: false,
            },
            select: {
                id: true,
                userId: true,
                clientId: true,
                read: true,
            },
        });

        if (notifications.length === 0) {
            throw AppError.notFound('Notification not found');
        }

        const foundIds = new Set(notifications.map((notification) => notification.id));
        const missingIds = normalizedIds.filter((id) => !foundIds.has(id));
        if (missingIds.length > 0) {
            throw AppError.notFound(`Notification not found for id(s): ${missingIds.join(', ')}`);
        }

        if (user?.role !== 'Super Admin') {
            const unauthorizedNotification = notifications.find((notification) => (
                (notification.userId && notification.userId !== user?.id)
                || (user?.clientId && notification.clientId && notification.clientId !== user.clientId)
            ));

            if (unauthorizedNotification) {
                throw AppError.forbidden('You are not authorized to update this notification');
            }
        }

        const unreadIds = notifications
            .filter((notification) => !notification.read)
            .map((notification) => notification.id);

        if (unreadIds.length > 0) {
            await prisma.SU_MNA_Msg.updateMany({
                where: {
                    id: { in: unreadIds },
                },
                data: {
                    read: true,
                },
            });
        }

        return {
            ids: normalizedIds,
            markedCount: unreadIds.length,
            alreadyReadCount: notifications.length - unreadIds.length,
            total: notifications.length,
        };
    } catch (error) {
        throw commonHandler(error, 'Notification', 'markPushNotificationRead');
    }
}

async function getPushNotificationCount({ body = {}, user }) {
    try {
        const where = {
            mode: 'FCM',
            deleted: false,
            ...(body.status ? { status: body.status } : {}),
            ...(body.userId ? { userId: body.userId } : {}),
            ...(typeof body.read === 'boolean' ? { read: body.read } : {}),
        };

        if (user?.role !== 'Super Admin' && user?.clientId) {
            where.clientId = user.clientId;
            where.userId = user.id;

        } else if (body.clientId !== undefined && body.clientId !== null && body.clientId !== '') {
            const parsedClientId = Number(body.clientId);
            if (Number.isNaN(parsedClientId)) {
                throw AppError.badRequest('Invalid clientId');
            }
            where.clientId = parsedClientId;
        }

        const [total, read, unread] = await Promise.all([
            prisma.SU_MNA_Msg.count({ where }),
            prisma.SU_MNA_Msg.count({ where: { ...where, read: true } }),
            prisma.SU_MNA_Msg.count({ where: { ...where, read: false } }),
        ]);

        return {
            total,
            read,
            unread,
        };
    } catch (error) {
        throw commonHandler(error, 'Notification', 'getPushNotificationCount');
    }
}

module.exports = {
    sendPushNotification,
    retryFailedNotifications,
    markPushNotificationRead,
    getPushNotificationCount,
};
