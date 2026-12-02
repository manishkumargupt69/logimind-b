const router = require('express').Router();
const {requestHandler} = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const commonUtil = require("../../../shared/helpers/commonUtil");
const commonHandler = require('../../../shared/errors/commonErrorHandler');
const prisma = require('../../../shared/prisma/prisma');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    deleteData
} = require("../../../shared/helpers/masterCreator")({table:'SU_MNA_Msg'})

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     Notification:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier for the notification
 *         mode:
 *           type: string
 *           enum: [email, sms, whatsapp, push]
 *           description: Mode of the notification
 *         subject:
 *           type: string
 *           nullable: true
 *           description: Subject of the notification (for email)
 *         message:
 *           type: string
 *           description: Notification message content
 *         status:
 *           type: string
 *           enum: [Pending, Sent, Failed, Retrying]
 *           description: Current status of the notification
 *         errorMessage:
 *           type: string
 *           nullable: true
 *           description: Error message if sending failed
 *         mobile:
 *           type: string
 *           nullable: true
 *           description: Mobile number for SMS/WhatsApp notifications
 *         email:
 *           type: string
 *           nullable: true
 *           description: Email address for email notifications
 *         userId:
 *           type: string
 *           nullable: true
 *           description: Associated user ID if any
 *         meta:
 *           type: object
 *           nullable: true
 *           description: Additional metadata as JSON
 *         retryCount:
 *           type: integer
 *           default: 0
 *           description: Number of retry attempts
 *         msgid:
 *           type: string
 *           nullable: true
 *           description: External message ID if available
 *         createdByRole:
 *           type: string
 *           description: Role of the creator
 *         createdById:
 *           type: string
 *           description: ID of the creator
 *         createdBy:
 *           type: string
 *           nullable: true
 *           description: Name of the creator
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when created
 *         sendAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Scheduled send time
 *         sendBy:
 *           type: string
 *           nullable: true
 *           description: Who sent the notification
 *         errorAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Timestamp of error occurrence
 *         deleted:
 *           type: boolean
 *           default: false
 *           description: Soft delete flag
 *         clientId:
 *           type: integer
 *           nullable: true
 *           description: Client identifier
 *       required:
 *         - mode
 *         - message
 *         - createdByRole
 *         - createdById
 *
 *     NotificationCreate:
 *       type: object
 *       required:
 *         - mode
 *         - message
 *       properties:
 *         mode:
 *           type: string
 *           enum: [email, sms, whatsapp, push]
 *         subject:
 *           type: string
 *         message:
 *           type: string
 *         mobile:
 *           type: string
 *         email:
 *           type: string
 *         userId:
 *           type: string
 *         meta:
 *           type: object
 *       example:
 *         mode: sms
 *         message: "Your OTP code is 123456"
 *         mobile: "+919876543210"
 *
 *     NotificationUpdate:
 *       type: object
 *       properties:
 *         mode:
 *           type: string
 *           enum: [email, sms, whatsapp, push]
 *         subject:
 *           type: string
 *         message:
 *           type: string
 *         mobile:
 *           type: string
 *         email:
 *           type: string
 *         userId:
 *           type: string
 *         meta:
 *           type: object
 *         status:
 *           type: string
 *           enum: [Pending, Sent, Failed, Retrying]
 *         retryCount:
 *           type: integer
 *         errorMessage:
 *           type: string
 *       example:
 *         status: "Sent"
 *         message: "Updated message content"
 *
 *   responses:
 *     ValidationError:
 *       description: Validation error
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 example: error
 *               message:
 *                 type: string
 *                 example: "Validation failed: message is required"
 *
 *     NotFound:
 *       description: Resource not found
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 example: error
 *               message:
 *                 type: string
 *                 example: "Notification not found"
 */

/**
 * @swagger
 * tags:
 *   - name: Notification
 *     description: Notification management
 */

/**
 * @swagger
 * paths:
 *   /notification/search-notification:
 *     post:
 *       summary: Retrieve a list of notifications
 *       tags: [Notification]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     mode: "sms"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     status: "Pending"
 *                     createdAt: ["2024-01-01T00:00:00Z", "2025-01-01T00:00:00Z"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     user: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     mode: true
 *       responses:
 *         200:
 *           description: A list of notifications
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/Notification'
 *         401:
 *           description: Unauthorized
 *
 *   /notification/details-notification/{id}:
 *     post:
 *       summary: Retrieve a single notification by ID
 *       tags: [Notification]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: Notification ID
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     user: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     mode: true
 *       responses:
 *         200:
 *           description: Notification details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Notification'
 *         401:
 *           description: Unauthorized
 *         404:
 *           $ref: '#/components/responses/NotFound'
 *
 *   /notification/add-notification:
 *     post:
 *       summary: Add a new notification
 *       tags: [Notification]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/NotificationCreate'
 *       responses:
 *         201:
 *           description: Notification created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Notification'
 *         400:
 *           $ref: '#/components/responses/ValidationError'
 *
 *   /notification/update-notification/{id}:
 *     put:
 *       summary: Update an existing notification
 *       tags: [Notification]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: Notification ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/NotificationUpdate'
 *       responses:
 *         200:
 *           description: Notification updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Notification'
 *         400:
 *           $ref: '#/components/responses/ValidationError'
 *         404:
 *           $ref: '#/components/responses/NotFound'
 *
 *   /notification/delete-notification/{id}:
 *     delete:
 *       summary: Delete a notification
 *       tags: [Notification]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: Notification ID
 *       responses:
 *         200:
 *           description: Notification deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *         404:
 *           $ref: '#/components/responses/NotFound'
 *
 *   /notification/retry:
 *     post:
 *       summary: Retry sending failed or pending notifications
 *       tags: [Notification]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - ids
 *               properties:
 *                 ids:
 *                   type: array
 *                   description: Array of notification IDs to retry
 *                   items:
 *                     type: string
 *                     format: uuid
 *               example:
 *                 ids:
 *                   - "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                   - "f1e2d3c4-b5a6-7890-cdef-ab9876543210"
 *       responses:
 *         200:
 *           description: Notifications retried successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Notifications retried successfully
 *         400:
 *           $ref: '#/components/responses/ValidationError'
 *         404:
 *           description: Notifications not found or already sent
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: error
 *                   message:
 *                     type: string
 *                     example: Notifications not found or already sent
*/


router.all('*',authService.validate);

router.post('/search-notification' ,  (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-notification/:id' , requestHandler(fetchById));
router.post('/add-notification', requestHandler(addData));
router.put('/update-notification/:id',requestHandler(updateData));
router.delete('/delete-notification/:id',requestHandler(deleteData));

router.post('/retry', requestHandler(async (req, res) => {
    try {
        const { ids } = req.body;  // expecting ids: array of notification IDs

        if (!Array.isArray(ids) || ids.length === 0) {
            throw AppError.badRequest('No Data selected');
        }

        // Fetch notifications with status pending or failed and matching ids
        const notificationData = await prisma.SU_MNA_Msg.findMany({
            where: {
                id: { in: ids },
                status: { in: ['Pending', 'Failed'] }
            }
        });

        if (notificationData.length === 0) {
            throw AppError.notFound('Notification not found or already sent');
        }

        if (!config.mtalk) {
            // mtalk sms and whatsapp
            await commonUtil.sendNotificationMtalk(notificationData);
        } else {
            // mtalk sms and interakt whatsapp
            await commonUtil.sendNotificationInterakt(notificationData);
        }

        return 'Notification retried successfully';
    } catch (error) {
        throw commonHandler(error , 'Notification' , 'retryNotification');
    }
}));


module.exports = router;

