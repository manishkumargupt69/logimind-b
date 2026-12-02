const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_FLT_Oem_Product' });

/**
 * @swagger
 * components:
 *   schemas:
 *     OemProductBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         oemId:
 *           type: string
 *         product:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         oem:
 *           type: object
 *           nullable: true
 *       example:
 *         id: "uuid"
 *         oemId: "oem-uuid"
 *         product: "Innova Crysta"
 *         description: "MPV product"
 *         clientId: 1
 *         companyId: "company-uuid"
 *
 *     OemProductCreate:
 *       type: object
 *       required:
 *         - oemId
 *         - product
 *       properties:
 *         oemId:
 *           type: string
 *         product:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *       example:
 *         oemId: "oem-uuid"
 *         product: "Innova Crysta"
 *         description: "MPV product"
 *
 *     OemProductUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/OemProductCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: OEMProduct
 *     description: OEM Product (sub table) management APIs
 */

/**
 * @swagger
 * paths:
 *   /oem-product/search-oem-product:
 *     post:
 *       summary: Get all OEM products
 *       tags: [OEMProduct]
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
 *                     product: "Innova"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     oemId: "oem-uuid"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     oem: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of OEM products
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
 *                       $ref: '#/components/schemas/OemProductBase'
 *         401:
 *           description: Unauthorized
 *
 *   /oem-product/details-oem-product/{id}:
 *     post:
 *       summary: Get OEM product by ID
 *       tags: [OEMProduct]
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
 *                   example:
 *                     oem: true
 *       responses:
 *         200:
 *           description: OEM product details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/OemProductBase'
 *         401:
 *           description: Unauthorized
 *
 *   /oem-product/add-oem-product:
 *     post:
 *       summary: Add a new OEM product
 *       tags: [OEMProduct]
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
 *               $ref: '#/components/schemas/OemProductCreate'
 *       responses:
 *         201:
 *           description: OEM product created
 *         401:
 *           description: Unauthorized
 *
 *   /oem-product/update-oem-product/{id}:
 *     put:
 *       summary: Update OEM product by ID
 *       tags: [OEMProduct]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/OemProductUpdate'
 *       responses:
 *         200:
 *           description: OEM product updated
 *         401:
 *           description: Unauthorized
 *
 *   /oem-product/delete-oem-product/{id}:
 *     delete:
 *       summary: Soft delete OEM product by ID
 *       tags: [OEMProduct]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *       responses:
 *         200:
 *           description: OEM product deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-oem-product', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-oem-product/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-oem-product', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-oem-product/:id', requestHandler(updateData));

router.delete('/delete-oem-product/:id?', requestHandler(softDeleteData));

module.exports = router;
