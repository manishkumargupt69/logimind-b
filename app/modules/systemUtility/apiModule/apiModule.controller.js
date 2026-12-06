const router = require('express').Router();
const { requestHandler } = require('../../../shared/http/reqHandler');
const authService = require('../../../auth/auth.service');
const apiModuleService = require('./apiModule.service');
const AppError = require('../../../shared/errors/AppError');

/**
 * @swagger
 * tags:
 *   - name: API Module
 *     description: API module and API definition management
 *
 * components:
 *   schemas:
 *     ApiDefinitionInput:
 *       type: object
 *       properties:
 *         apiCode: { type: string, example: GPS_DGFC_LATEST_DATA }
 *         apiName: { type: string, example: DGFC Latest Vehicle Data }
 *         path: { type: string, nullable: true, example: /api/GPS/GetLatestVehicleData }
 *         fullUrl: { type: string, nullable: true, example: https://wsapi.dgfcerp.in/api/GPS/GetLatestVehicleData }
 *         method: { type: string, enum: [GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS], example: GET }
 *         apiType: { type: string, enum: [INBOUND, OUTBOUND, SYNC, AI, WEBHOOK], example: SYNC }
 *         providerType: { type: string, enum: [GPS, AI, EWAY_BILL, CUSTOM], example: GPS }
 *         handlerKey: { type: string, nullable: true, example: gps.dgfc.latest.sync }
 *         authType: { type: string, enum: [BEARER, BASIC, API_KEY, OAUTH2, JWT, NONE], example: API_KEY }
 *         authPlacement: { type: string, enum: [HEADER, QUERY, BODY, BASIC, NONE], example: QUERY }
 *         isSchedulable: { type: boolean, example: true }
 *         allowClientOverride: { type: boolean, example: true }
 *         requestSample: { type: object, nullable: true }
 *         responseSample: { type: object, nullable: true }
 *         description: { type: string, nullable: true }
 *         remarks: { type: string, nullable: true }
 *     ApiModuleInput:
 *       type: object
 *       required: [category, apis]
 *       properties:
 *         category: { type: string, example: GPS }
 *         moduleCode: { type: string, nullable: true, example: GPS_MODULE }
 *         description: { type: string, nullable: true }
 *         baseUrl: { type: string, nullable: true, example: https://wsapi.dgfcerp.in }
 *         ownerType: { type: string, enum: [GLOBAL, CLIENT], example: GLOBAL }
 *         clientId: { type: integer, nullable: true, example: 1025 }
 *         isSystem: { type: boolean, example: false }
 *         isActive: { type: boolean, example: true }
 *         displayOrder: { type: integer, nullable: true, example: 1 }
 *         apis:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ApiDefinitionInput'
 *     ApiModuleDashboardRequest:
 *       type: object
 *       properties:
 *         mode:
 *           type: string
 *           enum: [GLOBAL, CLIENT]
 *           example: GLOBAL
 *         clientId:
 *           type: integer
 *           nullable: true
 *           example: 1001
 *         filters:
 *           type: object
 *           properties:
 *             apiId:
 *               type: string
 *             assignmentId:
 *               type: string
 *             scheduleId:
 *               type: string
 *             status:
 *               type: string
 *               enum: [PENDING, RUNNING, SUCCESS, FAILED, SKIPPED]
 *             providerType:
 *               type: string
 *               enum: [GPS, AI, EWAY_BILL, CUSTOM]
 *             categoryId:
 *               type: string
 *             dateFrom:
 *               type: string
 *               format: date-time
 *             dateTo:
 *               type: string
 *               format: date-time
 *
 * /apiModule/search-apiModule:
 *   post:
 *     summary: Search API modules
 *     tags: [API Module]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     responses:
 *       200: { description: API modules fetched successfully }
 *
 * /apiModule/details-apiModule/{id}:
 *   post:
 *     summary: Get API module by id
 *     tags: [API Module]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: API module fetched successfully }
 *
 * /apiModule/dashboard-apiModule:
 *   post:
 *     summary: Get API module dashboard
 *     tags: [API Module]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ApiModuleDashboardRequest'
 *     responses:
 *       200: { description: API module dashboard fetched successfully }
 *
 * /apiModule/add-apiModule:
 *   post:
 *     summary: Create API module with nested API definitions
 *     tags: [API Module]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ApiModuleInput'
 *     responses:
 *       200: { description: API module created successfully }
 *
 * /apiModule/update-apiModule/{id}:
 *   put:
 *     summary: Update API module with nested API definitions
 *     tags: [API Module]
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
 *             $ref: '#/components/schemas/ApiModuleInput'
 *     responses:
 *       200: { description: API module updated successfully }
 *
 * /apiModule/delete-apiModule/{id}:
 *   delete:
 *     summary: Delete API module
 *     tags: [API Module]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: API module deleted successfully }
 */

router.all('*', authService.validate);

router.post('/search-apiModule', requestHandler(async (req) => {
    const body = req.body || {};

    if (req.user?.role === 'Super Admin' || req.user?.isSuperAdmin === true) {
        body.filters = {
            ...(body.filters || {}),
            createdById: req.user.id,
        };
    }

    return apiModuleService.searchApiModule(body, req.user);
}));

router.post('/details-apiModule/:id', requestHandler(async (req) => {
    const response = await apiModuleService.getApiModuleById(req.params.id, req.user);

    if ((req.user?.role === 'Super Admin' || req.user?.isSuperAdmin === true) && response?.data?.data?.createdById !== req.user.id) {
        throw AppError.forbidden('Access denied.');
    }

    return response;
}));

router.post('/dashboard-apiModule', requestHandler(async (req) => {
    return apiModuleService.getApiModuleDashboard(req.body || {}, req.user);
}));

router.post('/add-apiModule', requestHandler(async (req) => {
    return apiModuleService.addApiModule(req.body || {}, req.user);
}));

router.put('/update-apiModule/:id', requestHandler(async (req) => {
    return apiModuleService.updateApiModule(req.params.id, req.body || {}, req.user);
}));

router.delete('/delete-apiModule/:id', requestHandler(async (req) => {
    return apiModuleService.deleteApiModule(req.params.id, req.user);
}));

module.exports = router;
