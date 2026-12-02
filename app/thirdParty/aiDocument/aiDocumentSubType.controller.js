const router = require('express').Router();
const {requestHandler} = require("../../shared/http/reqHandler");
const authService = require("../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../shared/helpers/masterCreator")({table:'AI_Document_Sub_Type'});

/**
 * @swagger
 * components:
 *   schemas:
 *     DocumentSubTypeBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         documentTypeId:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         nameCode:
 *           type: string
 *         description:
 *           type: string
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
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "deaa11aa-b111-4444-9999-123456789000"
 *         documentTypeId: "7e52d7fd-efdc-43e4-92a4-88953f827f22"
 *         name: "Sales Invoice"
 *         code: "SINV"
 *         nameCode: "SINV001"
 *         description: "Sales Invoice"
 *         clientId: 1001
 *
 *     DocumentSubTypeCreate:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - name
 *         - code
 *         - nameCode
 *       properties:
 *         documentTypeId:
 *           type: string
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         description:
 *           type: string
 *
 *     DocumentSubTypeUpdate:
 *       type: object
 *       properties:
 *         documentTypeId:
 *           type: string
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         description:
 *           type: string
 */

/**
 * @swagger
 * tags:
 *   - name: DocumentSubType
 *     description: AI Document Sub Type Master Management
 */

/**
 * @swagger
 * paths:
 *   /aiDocumentSubType/search-documentSubType:
 *     post:
 *       summary: Search Document Sub Types
 *       tags: [DocumentSubType]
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
 *       responses:
 *         200:
 *           description: Document Sub Type List
 *
 *   /aiDocumentSubType/details-documentSubType/{id}:
 *     post:
 *       summary: Get Document Sub Type Details
 *       tags: [DocumentSubType]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Document Sub Type Details
 *
 *   /aiDocumentSubType/add-documentSubType:
 *     post:
 *       summary: Add Document Sub Type
 *       tags: [DocumentSubType]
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
 *               $ref: '#/components/schemas/DocumentSubTypeCreate'
 *       responses:
 *         201:
 *           description: Document Sub Type Created
 *
 *   /aiDocumentSubType/update-documentSubType/{id}:
 *     put:
 *       summary: Update Document Sub Type
 *       tags: [DocumentSubType]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DocumentSubTypeUpdate'
 *       responses:
 *         200:
 *           description: Document Sub Type Updated
 *
 *   /aiDocumentSubType/delete-documentSubType/{id}:
 *     delete:
 *       summary: Delete Document Sub Type
 *       tags: [DocumentSubType]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Document Sub Type Deleted
 */

router.all('*', authService.validate);

router.post('/search-documentSubType', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-documentSubType/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    return requestHandler(fetchById)(req, res, next);
});

const aiDocumentSubTypeService = require("./aiDocumentSubType.service");

router.post('/add-documentSubType', requestHandler(async (req) => {
    return aiDocumentSubTypeService.addAiDocumentSubType(req);
}));

router.put('/update-documentSubType/:id', requestHandler(async (req) => {
    return aiDocumentSubTypeService.updateAiDocumentSubType(req);
}));

router.delete('/delete-documentSubType/:id?', requestHandler(async (req) => {
    return aiDocumentSubTypeService.deleteAiDocumentSubType(req);
}));

module.exports = router;

