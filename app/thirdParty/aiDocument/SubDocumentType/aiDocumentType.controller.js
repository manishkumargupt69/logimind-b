const router = require('express').Router();
const {requestHandler} = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../shared/helpers/masterCreator")({table:'AI_Document_Type'});

/**
 * @swagger
 * components:
 *   schemas:
 *     DocumentTypeBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of Document Type
 *         name:
 *           type: string
 *           description: Document Type Name
 *         code:
 *           type: string
 *           description: Document Type Code
 *         nameCode:
 *           type: string
 *           description: Unique Name Code
 *         description:
 *           type: string
 *           description: Description
 *         categoryId:
 *           type: string
 *           format: uuid
 *           description: Category ID (GeneralCode reference)
 *         category:
 *           type: object
 *           description: Category GeneralCode object
 *         clientId:
 *           type: integer
 *           description: Client ID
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
 *         id: "7e52d7fd-efdc-43e4-92a4-88953f827f22"
 *         name: "Invoice"
 *         code: "INV"
 *         nameCode: "INV001"
 *         description: "Invoice Document"
 *         categoryId: "c1b2a3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d"
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-001"
 *         createdBy: "Super Admin"
 *         createdAt: "2026-01-01T10:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2026-01-02T10:00:00Z"
 *
 *     DocumentTypeCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         description:
 *           type: string
 *         categoryId:
 *           type: string
 *           format: uuid
 *           description: Category ID (GeneralCode reference)
 *       example:
 *         name: "Invoice"
 *         code: "INV"
 *         description: "Invoice Document"
 *         categoryId: "c1b2a3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d"
 *
 *     DocumentTypeUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         nameCode:
 *           type: string
 *         description:
 *           type: string
 *         categoryId:
 *           type: string
 *           format: uuid
 *           description: Category ID (GeneralCode reference)
 *       example:
 *         name: "Invoice Updated"
 *         code: "INV"
 *         description: "Updated Description"
 *         categoryId: "c1b2a3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d"
 */

/**
 * @swagger
 * tags:
 *   - name: DocumentType
 *     description: AI Document Type Master Management
 */

/**
 * @swagger
 * paths:
 *   /aiDocumentType/search-documentType:
 *     post:
 *       summary: Search Document Types
 *       tags: [DocumentType]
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
 *                 limit:
 *                   type: integer
 *                 sortBy:
 *                   type: string
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                 search:
 *                   type: object
 *                 filters:
 *                   type: object
 *       responses:
 *         200:
 *           description: Document Type List
 *           content:
 *             application/json:
 *               schema:
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/DocumentTypeBase'
 *
 *   /aiDocumentType/details-documentType/{id}:
 *     post:
 *       summary: Get Document Type Details
 *       tags: [DocumentType]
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
 *           description: Document Type Details
 *           content:
 *             application/json:
 *               schema:
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/DocumentTypeBase'
 *
 *   /aiDocumentType/add-documentType:
 *     post:
 *       summary: Add Document Type
 *       tags: [DocumentType]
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
 *               $ref: '#/components/schemas/DocumentTypeCreate'
 *       responses:
 *         201:
 *           description: Document Type Created
 *
 *   /aiDocumentType/update-documentType/{id}:
 *     put:
 *       summary: Update Document Type
 *       tags: [DocumentType]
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
 *               $ref: '#/components/schemas/DocumentTypeUpdate'
 *       responses:
 *         200:
 *           description: Document Type Updated
 *
 *   /aiDocumentType/delete-documentType/{id}:
 *     delete:
 *       summary: Delete Document Type
 *       tags: [DocumentType]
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
 *           description: Document Type Deleted
 */

router.all('*', authService.validate);

router.post('/search-documentType', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-documentType/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    return requestHandler(fetchById)(req, res, next);
});

const aiDocumentTypeService = require("./aiDocumentType.service");

router.post('/add-documentType', requestHandler(async (req) => {
    return aiDocumentTypeService.addAiDocumentType(req);
}));

router.put('/update-documentType/:id', requestHandler(async (req) => {
    return aiDocumentTypeService.updateAiDocumentType(req);
}));

router.delete('/delete-documentType/:id?', requestHandler(async (req) => {
    return aiDocumentTypeService.deleteAiDocumentType(req);
}));

module.exports = router;

