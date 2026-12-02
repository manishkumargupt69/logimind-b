const router = require('express').Router();
const { requestHandler, ok } = require('../../shared/http/reqHandler');
const authService = require('../../auth/auth.service');
const AppError = require('../../shared/errors/AppError');
const {
    sendPushNotification,
    retryFailedNotifications,
    markPushNotificationRead,
    getPushNotificationCount,
} = require('./notification.service');

const {
    fetchAllData,
} = require('../../shared/helpers/masterCreator')({ table: 'SU_MNA_Msg' });


/**
 * @swagger
 * tags:
 *   - name: Push Notification
 *     description: Firebase push notification management APIs
 */

router.all('*', authService.validate);

/**
 * @swagger
 * /pushNotification/send-push:
 *   post:
 *     tags:
 *       - Push Notification
 *     summary: Send a push notification
 *     description: Sends a Firebase push notification to a user or multiple users.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               token:
 *                 type: string
 *                 description: FCM token of the recipient (optional if tokens array is provided)
 *               tokens:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Array of FCM tokens (optional if token is provided)
 *               title:
 *                 type: string
 *               body:
 *                 type: string
 *               userId:
 *                 type: integer
 *               clientId:
 *                 type: integer
 *             required:
 *               - title
 *               - body
 *     responses:
 *       200:
 *         description: Notification sent successfully
 *       400:
 *         description: Bad request
 *       401:
 *         description: Unauthorized
 */
router.post('/send-push', requestHandler(async (req) => {
    const body = req.body || {};
    if (!req.user) {
        throw AppError.unauthorized('Invalid Token');
    }

    const normalizedBody = {
        ...body,
        createdByRole: req.user.role,
        createdById: req.user.id,
        createdBy: body.createdBy || req.user.name || req.user.userName || req.user.id,
        clientId: req.user.role === 'Super Admin'
            ? (body.clientId ?? null)
            : req.user.clientId,
        userId: body.userId ||  req.user.id,
    };

    if (!normalizedBody.token && !Array.isArray(normalizedBody.tokens)) {
        throw AppError.badRequest('token is required');
    }

    const result = await sendPushNotification(normalizedBody);
    return ok({ data: result.data }, result.message);
}));

router.post('/retry-failed', requestHandler(async (req) => {
    if (!req.user) {
        throw AppError.unauthorized('Invalid Token');
    }

    const retrySummary = await retryFailedNotifications({
        ids: req.body?.ids || [],
        user: req.user,
    });

    return ok({ data: retrySummary }, 'Push notification retry completed successfully');
}));

/**
 * @swagger
 * /pushNotification/search-push:
 *   post:
 *     tags:
 *       - Push Notification
 *     summary: Search push notifications
 *     description: Search and filter push notifications for the authenticated user.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               filters:
 *                 type: object
 *                 description: Filter criteria (status, read, etc.)
 *               status:
 *                 type: string
 *                 description: Notification status
 *               read:
 *                 type: boolean
 *                 description: Read status
 *               clientId:
 *                 type: integer
 *               userId:
 *                 type: integer
 *     responses:
 *       200:
 *         description: List of push notifications
 *       401:
 *         description: Unauthorized
 */
router.post('/search-push', requestHandler(async (req) => {
    const body = { ...(req.body || {}) };
    const filters = { ...(body.filters || {}) };

    filters.mode = 'FCM';
    filters.deleted = false;

    if (body.status) {
        filters.status = body.status;
        delete body.status;
    }

    if (typeof body.read === 'boolean') {
        filters.read = body.read;
        delete body.read;
    }

    if (req.user.role !== 'Super Admin') {
        body.clientId = req.user.clientId;
        body.userId = req.user.id;

    } else if (body.clientId !== undefined && body.clientId !== null && body.clientId !== '') {
        body.clientId = Number(body.clientId);
    }

    req.body = {
        ...body,
        filters,
    };

    return fetchAllData(req);
}));

/**
 * @swagger
 * /pushNotification/count-push:
 *   post:
 *     tags:
 *       - Push Notification
 *     summary: Get push notification count
 *     description: Returns the count of push notifications for the authenticated user.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               filters:
 *                 type: object
 *                 description: Filter criteria (optional)
 *     responses:
 *       200:
 *         description: Push notification count
 *       401:
 *         description: Unauthorized
 */
router.post('/count-push', requestHandler(async (req) => {
    if (!req.user) {
        throw AppError.unauthorized('Invalid Token');
    }

    const result = await getPushNotificationCount({
        body: req.body || {},
        user: req.user,
    });

    return ok({ data: result }, 'Push notification count fetched successfully');
}));

/**
 * @swagger
 * /pushNotification/mark-read:
 *   put:
 *     tags:
 *       - Push Notification
 *     summary: Mark push notifications as read
 *     description: Marks one or more push notifications as read for the authenticated user.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ids:
 *                 type: array
 *                 items:
 *                   type: integer
 *                 description: Array of notification IDs to mark as read
 *     responses:
 *       200:
 *         description: Notifications marked as read
 *       401:
 *         description: Unauthorized
 */
router.put('/mark-read', requestHandler(async (req) => {
    if (!req.user) {
        throw AppError.unauthorized('Invalid Token');
    }

    const updatedNotification = await markPushNotificationRead({
        ids: req.body?.ids || [],
        user: req.user,
    });

    return ok({ data: updatedNotification }, 'Push notifications marked as read successfully');
}));

module.exports = router;
