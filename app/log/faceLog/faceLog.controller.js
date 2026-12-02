const router = require("express").Router();
const { requestHandler } = require("../../shared/http/reqHandler");
const authService = require("../../auth/auth.service");
const AppError = require('../../shared/errors/AppError');
const { assignSignedUrl } = require('../../shared/files/signedUrlResolver');
const { fetchById, fetchAllData } = require("../../shared/helpers/masterCreator")({ table: 'MST_FACE_Log' });
const logger = require('../../shared/logging/winstonLogger')('[FaceLogController]');

/**
 * @swagger
 * components:
 *   schemas:
 *     FaceLog:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           example: "uuid-xxxx-xxxx"
 *         clientId:
 *           type: integer
 *           example: 1
 *         companyId:
 *           type: string
 *           nullable: true
 *           example: "company-uuid"
 *         entityId:
 *           type: string
 *           example: "entity-uuid"
 *         entityType:
 *           type: string
 *           example: "EMPLOYEE"
 *         userId:
 *           type: string
 *           example: "user-uuid"
 *         userName:
 *           type: string
 *           nullable: true
 *           example: "Admin User"
 *         userRole:
 *           type: string
 *           nullable: true
 *           example: "Super Admin"
 *         action:
 *           type: string
 *           enum: [REGISTER, VERIFY, RE_REGISTER]
 *           example: "REGISTER"
 *         status:
 *           type: string
 *           enum: [SUCCESS, FAILED, DUPLICATE]
 *           example: "SUCCESS"
 *         name:
 *           type: string
 *           example: "John Doe"
 *         code:
 *           type: string
 *           example: "EMP001"
 *         registeredUrl:
 *           type: string
 *           example: "production/face/registered_image.jpg"
 *         registeredLeftUrl:
 *           type: string
 *           example: "production/face/registered_left_image.jpg"
 *         registeredRightUrl:
 *           type: string
 *           example: "production/face/registered_right_image.jpg"
 *         verifyUrl:
 *           type: string
 *           example: "production/face/verify_image.jpg"
 *         registeredSignedUrl:
 *           type: string
 *           description: Temporary signed URL for registeredUrl (only in detail API)
 *           example: "https://storage.googleapis.com/signed-url..."
 *         registeredLeftSignedUrl:
 *           type: string
 *           description: Temporary signed URL for registeredLeftUrl (only in detail API)
 *           example: "https://storage.googleapis.com/signed-url..."
 *         registeredRightSignedUrl:
 *           type: string
 *           description: Temporary signed URL for registeredRightUrl (only in detail API)
 *           example: "https://storage.googleapis.com/signed-url..."
 *         verifySignedUrl:
 *           type: string
 *           description: Temporary signed URL for verifyUrl (only in detail API)
 *           example: "https://storage.googleapis.com/signed-url..."
 *         confidence:
 *           type: number
 *           example: 0.98
 *         oneToOne:
 *           type: boolean
 *           nullable: true
 *           example: true
 *         ipAddress:
 *           type: string
 *           example: "192.168.1.1"
 *         deviceInfo:
 *           type: string
 *           example: "Mozilla/5.0"
 *         errorMsg:
 *           type: string
 *           example: null
 *         createdAt:
 *           type: string
 *           format: date-time
 *           example: "2024-01-01T00:00:00.000Z"
 */

/**
 * @swagger
 * tags:
 *   name: FaceLog
 *   description: Face recognition log management
 */

/**
 * @swagger
 * /faceLog/search-faceLog:
 *   post:
 *     summary: Search face logs
 *     tags: [FaceLog]
 *     security:
 *       - TokenAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   name: "John"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   action: "REGISTER"
 *                   status: "SUCCESS"
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *               select:
 *                 type: object
 *                 additionalProperties:
 *                   type: boolean
 *                 example:
 *                   id: true
 *                   name: true
 *                   action: true
 *                   status: true
 *     responses:
 *       200:
 *         description: List of face logs
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/FaceLog'
 *       401:
 *         description: Unauthorized
 *
 * /faceLog/details-faceLog/{id}:
 *   post:
 *     summary: Get face log detail by ID (includes signed URLs for images)
 *     tags: [FaceLog]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Face Log ID
 *         schema:
 *           type: string
 *           example: "uuid-xxxx-xxxx"
 *     responses:
 *       200:
 *         description: Face log detail with signed URLs
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/FaceLog'
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Face log not found
 *       500:
 *         description: Error processing face log URLs
 */

router.all("*", authService.validate);

// Search Face Logs
router.post('/search-faceLog', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

// Detail Face Log with Signed URLs
router.post('/details-faceLog/:id', requestHandler(async (req, res) => {
    const { id } = req.params;
    const faceLog = await fetchById(req, id);

    if (!faceLog) {
        throw AppError.notFound('Face log not found');
    }

    try {
        const faceLogDetails = faceLog.data.data;

        await assignSignedUrl(faceLogDetails, 'registeredUrl', 'registeredSignedUrl');
        await assignSignedUrl(faceLogDetails, 'registeredLeftUrl', 'registeredLeftSignedUrl');
        await assignSignedUrl(faceLogDetails, 'registeredRightUrl', 'registeredRightSignedUrl');
        await assignSignedUrl(faceLogDetails, 'verifyUrl', 'verifySignedUrl');

        return faceLog;
    } catch (error) {
        logger.error(`Error generating signed URLs for face log: ${error.message}`);
        throw AppError.internal('Error processing face log URLs', { cause: error });
    }
}));

module.exports = router;


