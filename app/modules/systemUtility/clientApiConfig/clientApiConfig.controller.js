const router = require('express').Router();
const { requestHandler } = require('../../../shared/http/reqHandler');
const authService = require('../../../auth/auth.service');
const service = require('./clientApiConfig.service');

/**
 * @swagger
 * tags:
 *   - name: Client API Config
 *     description: Manage client-specific API runtime configuration
 *
 * components:
 *   schemas:
 *     ClientApiConfigInput:
 *       type: object
 *       required: [assignmentId]
 *       properties:
 *         assignmentId: { type: string, example: 9a9f6f16-6ef7-4c5b-8bfd-63e920655001 }
 *         configName: { type: string, example: default }
 *         baseUrlOverride: { type: string, nullable: true, example: https://wsapi.dgfcerp.in/api/GPS/GetLatestVehicleData }
 *         secretConfig:
 *           type: object
 *           nullable: true
 *           example:
 *             username: LOGIMIND
 *             password: LogiMind@531
 *             vendorKey: sample-key
 *             clientId: 1025
 *         isActive: { type: boolean, example: true }
 *
 * /clientApiConfig/search-clientApiConfig:
 *   post:
 *     summary: Search client API configs
 *     tags: [Client API Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     responses:
 *       200: { description: Client API configs fetched successfully }
 *
 * /clientApiConfig/details-clientApiConfig/{id}:
 *   post:
 *     summary: Get client API config by id
 *     tags: [Client API Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API config fetched successfully }
 *
 * /clientApiConfig/add-clientApiConfig:
 *   post:
 *     summary: Add client API config
 *     tags: [Client API Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ClientApiConfigInput'
 *     responses:
 *       200: { description: Client API config created successfully }
 *
 * /clientApiConfig/update-clientApiConfig/{id}:
 *   put:
 *     summary: Update client API config
 *     tags: [Client API Config]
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
 *             $ref: '#/components/schemas/ClientApiConfigInput'
 *     responses:
 *       200: { description: Client API config updated successfully }
 *
 * /clientApiConfig/delete-clientApiConfig/{id}:
 *   delete:
 *     summary: Delete client API config
 *     tags: [Client API Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Client API config deleted successfully }
 */

router.all('*', authService.validate);

router.post('/search-clientApiConfig', requestHandler(async (req) => service.searchConfigs(req.body || {}, req.user)));
router.post('/details-clientApiConfig/:id', requestHandler(async (req) => service.getConfigById(req.params.id, req.user)));
router.post('/add-clientApiConfig', requestHandler(async (req) => service.addConfig(req.body || {}, req.user)));
router.put('/update-clientApiConfig/:id', requestHandler(async (req) => service.updateConfig(req.params.id, req.body || {}, req.user)));
router.delete('/delete-clientApiConfig/:id', requestHandler(async (req) => service.deleteConfig(req.params.id, req.user)));

module.exports = router;
