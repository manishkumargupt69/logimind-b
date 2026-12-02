const router = require('express').Router();
const { requestHandler } = require('../../shared/http/reqHandler');
const authService = require('../../auth/auth.service');
const voiceCallLogService = require('./voiceCallLog.service');
const { fetchAllData, fetchById } = require('../../shared/helpers/masterCreator')({
    table: 'VoiceData_CallLog',
});

router.all('*', authService.validate);

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

/**
 * @swagger
 * tags:
 *   name: VoiceCallLog
 *   description: Voice Call Log management and analytics dashboard APIs
 */

/**
 * @swagger
 * /voiceCallLog/search-voice-call-logs:
 *   post:
 *     summary: Search voice call logs with pagination, filtering, and sorting
 *     tags: [VoiceCallLog]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: false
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
 *                 example: 20
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: string
 *                 example: "INBOUND"
 *     responses:
 *       200:
 *         description: List of voice call logs
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /voiceCallLog/details-voice-call-log/{id}:
 *   post:
 *     summary: Get details of a specific voice call log by ID
 *     tags: [VoiceCallLog]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Voice Call Log UUID
 *     responses:
 *       200:
 *         description: Voice call log details
 *       404:
 *         description: Voice call log not found
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /voiceCallLog/voice-call-log-summary-dashboard:
 *   post:
 *     summary: Get Voice Call Log Summary Dashboard Analytics
 *     tags: [VoiceCallLog]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               startDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-07-11 00:00:00"
 *               endDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-08-11 23:59:59"
 *               agent:
 *                 type: string
 *                 example: "AGT-101"
 *               campaign:
 *                 type: string
 *                 example: "CMP-FEST26"
 *               callTypeCategory:
 *                 type: string
 *                 example: "INBOUND"
 *               freshRepeat:
 *                 type: string
 *                 example: "Fresh"
 *     responses:
 *       200:
 *         description: Voice Call Analytics Dashboard summary widgets array
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: string
 *                     example: "top_positive_words"
 *                   title:
 *                     type: string
 *                     example: "Top Positive Words"
 *                   chartType:
 *                     type: string
 *                     example: "bar"
 *                   data:
 *                     type: array
 *                     items:
 *                       type: object
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /voiceCallLog/update-voice-call-log-feedback/{id}:
 *   put:
 *     summary: Update feedback for a specific voice call log by ID
 *     tags: [VoiceCallLog]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Voice Call Log UUID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - feedback
 *             properties:
 *               feedback:
 *                 type: string
 *                 example: "Customer reported excellent response tone and quick resolution."
 *     responses:
 *       200:
 *         description: Feedback updated successfully
 *       400:
 *         description: Bad request
 *       404:
 *         description: Voice call log not found
 *       401:
 *         description: Unauthorized
 *   post:
 *     summary: Update feedback for a specific voice call log by ID (POST method alias)
 *     tags: [VoiceCallLog]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Voice Call Log UUID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - feedback
 *             properties:
 *               feedback:
 *                 type: string
 *                 example: "Customer reported excellent response tone and quick resolution."
 *     responses:
 *       200:
 *         description: Feedback updated successfully
 */

router.post('/search-voice-call-logs', (req, res, next) => {
    req.body.sortBy = req.body.sortBy || 'createdAt';
    req.body.sortOrder = req.body.sortOrder || 'desc';
    if (!isSuperAdmin(req.user)) {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-voice-call-log/:id', (req, res, next) => {
    if (!isSuperAdmin(req.user)) {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/voice-call-log-summary-dashboard', async (req, res, next) => {
    try {
        const widgets = await voiceCallLogService.getVoiceCallLogSummaryDashboard(req, res);
        if (req.query.envelope === 'true' || req.body?.envelope === true) {
            return res.status(200).json({
                status: 'success',
                message: 'Voice call log summary dashboard fetched successfully',
                data: widgets,
            });
        }
        return res.status(200).json(widgets);
    } catch (err) {
        next(err);
    }
});

router.put('/update-voice-call-log-feedback/:id', requestHandler(voiceCallLogService.updateVoiceCallLogFeedback));

module.exports = router;
