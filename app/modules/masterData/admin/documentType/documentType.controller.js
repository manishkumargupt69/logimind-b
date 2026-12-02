const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_GBL_DocumentType' });

/**
 * @swagger
 * components:
 *   schemas:
 *     DocumentType:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         documentTypeId:
 *           type: string
 *         category:
 *           type: object
 *           description: JSON object for category
 *         description:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updateBy:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         documentTypeId: "DOC001"
 *         category: { "type": "Invoice" }
 *         description: "Invoice Document"
 *         clientId: 1
 *         companyId: "b7b7b7f0-09a0-4f0c-a005-8e0315a072c9"
 *         createdBy: "admin"
 *         createdAt: "2026-02-04T10:00:00.000Z"
 *         createdById: "user-uuid"
 *         createdByRole: "ADMIN"
 *         updateAt: "2026-02-05T10:00:00.000Z"
 *         updateBy: "admin"
 *
 *     DocumentTypeCreate:
 *       type: object
 *       properties:
 *         documentTypeId:
 *           type: string
 *         category:
 *           type: object
 *         description:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *       example:
 *         documentTypeId: "DOC001"
 *         category: ["Receipt", "Invoice" ]
 *         description: "Invoice Document"
 *
 *     DocumentTypeUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/DocumentTypeCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Document Type
 *     description: Document Type management APIs
 */

/**
 * @swagger
 * paths:
 *   /documentType/search-documentType:
 *     post:
 *       summary: Get all document types
 *       tags: [Document Type]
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
 *                   example: 50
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
 *                     documentTypeId: "DOC001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                     createdAt: ["2026-01-01", "2026-12-31"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     documentTypeId: true
 *       responses:
 *         200:
 *           description: List of document types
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
 *                       $ref: '#/components/schemas/DocumentType'
 *         401:
 *           description: Unauthorized
 *
 *   /documentType/details-documentType/{id}:
 *     post:
 *       summary: Get document type by ID
 *       tags: [Document Type]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Document Type ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     documentTypeId: true
 *       responses:
 *         200:
 *           description: Document type details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DocumentType'
 *         401:
 *           description: Unauthorized
 *
 *   /documentType/add-documentType:
 *     post:
 *       summary: Add a new document type
 *       tags: [Document Type]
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
 *           description: Document type created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DocumentType'
 *         401:
 *           description: Unauthorized
 *
 *   /documentType/update-documentType/{id}:
 *     put:
 *       summary: Update document type by ID
 *       tags: [Document Type]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Document Type ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DocumentTypeUpdate'
 *       responses:
 *         200:
 *           description: Document type updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DocumentType'
 *         401:
 *           description: Unauthorized
 *
 *   /documentType/delete-documentType/{id}:
 *     delete:
 *       summary: Soft delete document type by ID
 *       tags: [Document Type]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Document Type ID. Optional for single delete via path; for bulk delete send ids in request body.
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: Document type deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Document type deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-documentType', async (req, res, next) => {
    try {
        if (req.user.role !== "Super Admin") {
            req.body.clientId = req.user.clientId;
            req.body.companyId = req.headers['company'];
        }

        const result = await fetchAllData(req);

        result?.data?.data?.length && result?.data?.data?.forEach(element => {
            element.category.sort((a, b) => a.localeCompare(b));
        });
        
        return res.status(200).json({
            success: true,
            data: result.data,
        });  

    } catch (error) {
        next(error);
    }
});

router.post('/details-documentType/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-documentType', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-documentType/:id', requestHandler(updateData));

router.delete('/delete-documentType/:id?', requestHandler(softDeleteData));

module.exports = router;
