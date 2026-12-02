const router = require('express').Router();
const { requestHandler } = require('../../../shared/http/reqHandler');
const authService = require('../../../auth/auth.service');
const service = require('./clientApiAssignment.service');

/**
 * @swagger
 * tags:
 *   - name: Client API Assignment
 *     description: Assign API definitions to clients and trigger them manually
 *
 * components:
 *   schemas:
 *     ClientApiAssignmentInput:
 *       type: object
 *       required: [clientId, apiIds]
 *       properties:
 *         clientId: { type: integer, example: 1025 }
 *         apiIds:
 *           type: array
 *           items: { type: string }
 *           example: [9a9f6f16-6ef7-4c5b-8bfd-63e920655001, 7b0a65ad-3a89-4ce5-8c85-7b2eb60a1020]
 *         status: { type: string, enum: [ACTIVE, INACTIVE, BLOCKED], example: ACTIVE }
 *         isCustomConfigAllowed: { type: boolean, example: true }
 *         remarks: { type: string, nullable: true }
 *
 * /clientApiAssignment/search-clientApiAssignment:
 *   post:
 *     summary: Search client API assignments
 *     tags: [Client API Assignment]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     responses:
 *       200: { description: Client API assignments fetched successfully }
 *
 * /clientApiAssignment/details-clientApiAssignment/{id}:
 *   post:
 *     summary: Get client API assignment by id
 *     tags: [Client API Assignment]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API assignment fetched successfully }
 *
 * /clientApiAssignment/add-clientApiAssignment:
 *   post:
 *     summary: Assign one or multiple APIs to client
 *     tags: [Client API Assignment]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ClientApiAssignmentInput'
 *     responses:
 *       200: { description: Client API assignment created successfully }
 *
 * /clientApiAssignment/update-clientApiAssignment/{id}:
 *   put:
 *     summary: Update client API assignment
 *     tags: [Client API Assignment]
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
 *             $ref: '#/components/schemas/ClientApiAssignmentInput'
 *     responses:
 *       200: { description: Client API assignment updated successfully }
 *
 * /clientApiAssignment/trigger-clientApiAssignment/{id}:
 *   post:
 *     summary: Trigger assigned API manually
 *     tags: [Client API Assignment]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API assignment triggered successfully }
 *
 * /clientApiAssignment/delete-clientApiAssignment/{id}:
 *   delete:
 *     summary: Delete client API assignment
 *     tags: [Client API Assignment]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API assignment deleted successfully }
 */

router.all('*', authService.validate);

router.post('/search-clientApiAssignment', requestHandler(async (req) => service.searchAssignments(req.body || {}, req.user)));
router.post('/details-clientApiAssignment/:id', requestHandler(async (req) => service.getAssignmentById(req.params.id, req.user)));
router.post('/add-clientApiAssignment', requestHandler(async (req) => service.addAssignment(req.body || {}, req.user)));
router.put('/update-clientApiAssignment/:id', requestHandler(async (req) => service.updateAssignment(req.params.id, req.body || {}, req.user)));
router.post('/trigger-clientApiAssignment/:id', requestHandler(async (req) => service.triggerAssignment(req.params.id, req.user)));
router.delete('/delete-clientApiAssignment/:id', requestHandler(async (req) => service.deleteAssignment(req.params.id, req.user)));

module.exports = router;
