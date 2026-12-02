const router = require('express').Router();
const { requestHandler } = require('../../shared/http/reqHandler');
const authService = require('../../auth/auth.service');
const service = require('./apiExecutionLog.service');

/**
 * @swagger
 * tags:
 *   - name: API Execution Log
 *     description: View runtime execution history of assigned APIs
 *
 * /apiExecutionLog/search-apiExecutionLog:
 *   post:
 *     summary: Search API execution logs
 *     tags: [API Execution Log]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               apiName:
 *                 type: string
 *               clientId:
 *                 type: integer
 *                 description: Reference to Billing Party
 *     responses:
 *       200: { description: API execution logs fetched successfully }
 *
 * /apiExecutionLog/details-apiExecutionLog/{id}:
 *   post:
 *     summary: Get API execution log by id
 *     tags: [API Execution Log]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: API execution log fetched successfully }
 */

router.all('*', authService.validate);

router.post('/search-apiExecutionLog', requestHandler(async (req) => service.searchLogs(req.body || {}, req.user)));
router.post('/details-apiExecutionLog/:id', requestHandler(async (req) => service.getLogById(req.params.id, req.user)));

module.exports = router;
