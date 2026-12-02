const router = require('express').Router();
const {requestHandler} = require("../../shared/http/reqHandler");
const authService = require("../../auth/auth.service");
const { fetchAllData, fetchById } = require("../../shared/helpers/masterCreator")({ table: 'SU_ApiLog' })


/**
 * @swagger
 * tags:
 *   - name: ApiLog
 *     description: API log audit and tracking
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     ApiLog:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: 9d3c4b7a-4d22-4a92-9f4c-2a0a8b6b4d12
 *         apiName:
 *           type: string
 *           example: Add Notification API
 *         apiKey:
 *           type: string
 *           nullable: true
 *           example: NOTIFICATION_ADD
 *         contextType:
 *           type: string
 *           nullable: true
 *           example: NOTIFICATION
 *         requestBody:
 *           type: object
 *           description: API request payload
 *           example:
 *             mode: sms
 *             message: Hello World
 *         responseBody:
 *           type: object
 *           nullable: true
 *           description: API response payload
 *           example:
 *             status: success
 *             message: Sent
 *         status:
 *           type: string
 *           enum: [SUCCESS, ERROR]
 *           example: SUCCESS
 *         errorMessage:
 *           type: string
 *           nullable: true
 *           example: Invalid mobile number
 *         createdAt:
 *           type: string
 *           format: date-time
 *           example: 2025-01-10T12:45:30.000Z
 */

/**
 * @swagger
 * paths:
 *   /apiLog/search-apiLog:
 *     post:
 *       summary: Search API logs
 *       tags: [ApiLog]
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
 *                   example: 20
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
 *                     apiName: Notification
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     status: SUCCESS
 *                     contextType: NOTIFICATION
 *                     createdAt:
 *                       - "2025-01-01T00:00:00Z"
 *                       - "2025-12-31T23:59:59Z"
 *       responses:
 *         200:
 *           description: API log list fetched successfully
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
 *                       $ref: '#/components/schemas/ApiLog'
 *         401:
 *           description: Unauthorized
 */

/**
 * @swagger
 * /apiLog/details-apiLog/{id}:
 *   post:
 *     summary: Get API log details by ID
 *     tags: [ApiLog]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: API log record ID
 *     responses:
 *       200:
 *         description: API log details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ApiLog'
 *       404:
 *         description: Log not found
 *       401:
 *         description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-apiLog', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    // req.body.companyId = req.headers['company'];
    req.body.select = { id: true, apiName: true, apiKey: true, contextType: true, status: true, errorMessage: true, createdAt: true };
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-apiLog/:id', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;

