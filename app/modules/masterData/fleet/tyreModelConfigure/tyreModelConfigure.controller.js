const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');
const tyreModelConfigureService = require('./tyreModelConfigure.service');

const {
    fetchAllData,
    fetchById,
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_FLT_Tyre_Model_Configure' });

/**
 * @swagger
 * tags:
 *   - name: Tyre Model Configure
 *     description: Fleet Tyre Model Configuration master management APIs
 *
 * components:
 *   schemas:
 *     TyreModelConfigureDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         tyreModelConfigureId:
 *           type: string
 *           format: uuid
 *         productModelId:
 *           type: string
 *           format: uuid
 *         productModel:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *
 *     TyreModelConfigurePositionDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         tyreModelConfigureId:
 *           type: string
 *           format: uuid
 *         wheelPositionId:
 *           type: string
 *           format: uuid
 *         wheelPosition:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *
 *     TyreModelConfigureBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         productModelId:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["24f46cab-906a-4d6c-acfe-1cec0badc44c"]
 *         wheelPositionId:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["550e8400-e29b-41d4-a716-446655440000"]
 *         noOfTyresWithoutStephne:
 *           type: integer
 *           example: 10
 *         productModelDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TyreModelConfigureDetail'
 *         positionDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TyreModelConfigurePositionDetail'
 *         companyId:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *
 *     TyreModelConfigureCreate:
 *       type: object
 *       required:
 *         - productModelDetails
 *         - noOfTyresWithoutStephne
 *         - positionDetails
 *       properties:
 *         productModelDetails:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["e9981dad-bf8c-4083-a3ff-0862ab14e9e5"]
 *         noOfTyresWithoutStephne:
 *           type: integer
 *           example: 6
 *         positionDetails:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["400d6dc2-2905-4c06-bf32-2661963e6cb9", "4d4b3230-f2fc-45fd-a484-0bdf8f7387c1"]
 *
 *     TyreModelConfigureUpdate:
 *       type: object
 *       properties:
 *         productModelDetails:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["e9981dad-bf8c-4083-a3ff-0862ab14e9e5"]
 *         noOfTyresWithoutStephne:
 *           type: integer
 *           example: 6
 *         positionDetails:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["400d6dc2-2905-4c06-bf32-2661963e6cb9", "4d4b3230-f2fc-45fd-a484-0bdf8f7387c1"]
 *
 * paths:
 *   /tyreModelConfigure/search-tyreModelConfigure:
 *     post:
 *       summary: Search Tyre Model Configuration records using masterCreator
 *       tags: [Tyre Model Configure]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   default: 1
 *                 limit:
 *                   type: integer
 *                   default: 10
 *                 search:
 *                   type: object
 *                 filters:
 *                   type: object
 *                 include:
 *                   type: object
 *       responses:
 *         200:
 *           description: Tyre Model Configuration records fetched successfully
 *
 *   /tyreModelConfigure/details-tyreModelConfigure/{id}:
 *     post:
 *       summary: Get Tyre Model Configuration by ID using masterCreator
 *       tags: [Tyre Model Configure]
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
 *       responses:
 *         200:
 *           description: Tyre Model Configuration details fetched successfully
 *
 *   /tyreModelConfigure/add-tyreModelConfigure:
 *     post:
 *       summary: Add new Tyre Model Configuration
 *       tags: [Tyre Model Configure]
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
 *               $ref: '#/components/schemas/TyreModelConfigureCreate'
 *       responses:
 *         201:
 *           description: Tyre Model Configuration created successfully
 *
 *   /tyreModelConfigure/update-tyreModelConfigure/{id}:
 *     put:
 *       summary: Update Tyre Model Configuration by ID
 *       tags: [Tyre Model Configure]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreModelConfigureUpdate'
 *       responses:
 *         200:
 *           description: Tyre Model Configuration updated successfully
 *
 *   /tyreModelConfigure/delete-tyreModelConfigure/{id}:
 *     delete:
 *       summary: Soft delete Tyre Model Configuration by ID
 *       tags: [Tyre Model Configure]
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
 *       responses:
 *         200:
 *           description: Tyre Model Configuration deleted successfully
 */

router.all('*', authService.validate);

router.post('/search-tyreModelConfigure', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ''];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-tyreModelConfigure/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ''];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-tyreModelConfigure', (req, res, next) => {
    const companyHeader = req.headers['company'];
    return requestHandler(() => tyreModelConfigureService.addTyreModelConfigure(req.body, req.user, companyHeader))(req, res, next);
});

router.put('/update-tyreModelConfigure/:id', (req, res, next) => {
    const companyHeader = req.headers['company'];
    return requestHandler(() => tyreModelConfigureService.updateTyreModelConfigure(req.params.id, req.body, req.user, companyHeader))(req, res, next);
});

router.delete('/delete-tyreModelConfigure/:id', (req, res, next) => {
    return requestHandler(() => tyreModelConfigureService.deleteTyreModelConfigure(req.params.id, req.user))(req, res, next);
});

module.exports = router;
