const router = require('express').Router();
const { requestHandler } = require('../../../shared/http/reqHandler');
const authService = require('../../../auth/auth.service');
const service = require('./clientApiSchedule.service');

/**
 * @swagger
 * tags:
 *   - name: Client API Schedule
 *     description: Manage client API schedules for interval execution
 *
 * components:
 *   schemas:
 *     ClientApiScheduleInput:
 *       type: object
 *       required: [assignmentId, intervalMinutes]
 *       properties:
 *         assignmentId: { type: string, example: 9a9f6f16-6ef7-4c5b-8bfd-63e920655001 }
 *         scheduleName: { type: string, example: default }
 *         intervalMinutes:
 *           type: integer
 *           minimum: 1
 *           example: 30
 *
 * /clientApiSchedule/search-clientApiSchedule:
 *   post:
 *     summary: Search client API schedules
 *     tags: [Client API Schedule]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     responses:
 *       200: { description: Client API schedules fetched successfully }
 *
 * /clientApiSchedule/details-clientApiSchedule/{id}:
 *   post:
 *     summary: Get client API schedule by id
 *     tags: [Client API Schedule]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API schedule fetched successfully }
 *
 * /clientApiSchedule/add-clientApiSchedule:
 *   post:
 *     summary: Add client API schedule
 *     tags: [Client API Schedule]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ClientApiScheduleInput'
 *     responses:
 *       200: { description: Client API schedule created successfully }
 *
 * /clientApiSchedule/update-clientApiSchedule/{id}:
 *   put:
 *     summary: Update client API schedule
 *     tags: [Client API Schedule]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ClientApiScheduleInput'
 *     responses:
 *       200: { description: Client API schedule updated successfully }
 *
 * /clientApiSchedule/delete-clientApiSchedule/{id}:
 *   delete:
 *     summary: Delete client API schedule
 *     tags: [Client API Schedule]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API schedule deleted successfully }
 */

router.all('*', authService.validate);

router.post('/search-clientApiSchedule', requestHandler(async (req) => service.searchSchedules(req.body || {}, req.user)));
router.post('/details-clientApiSchedule/:id', requestHandler(async (req) => service.getScheduleById(req.params.id, req.user)));
router.post('/add-clientApiSchedule', requestHandler(async (req) => service.addSchedule(req.body || {}, req.user)));
router.put('/update-clientApiSchedule/:id', requestHandler(async (req) => service.updateSchedule(req.params.id, req.body || {}, req.user)));
router.delete('/delete-clientApiSchedule/:id', requestHandler(async (req) => service.deleteSchedule(req.params.id, req.user)));

module.exports = router;
