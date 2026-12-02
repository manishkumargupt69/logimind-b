const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({table: 'MST_GBL_Translation'})

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     TranslationBase:
 *       type: object
 *       required:
 *         - key
 *         - languageCode
 *         - value
 *       properties:
 *         id:
 *           type: integer
 *         key:
 *           type: string
 *         languageCode:
 *           type: string
 *         value:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *         updatedAt:
 *           type: string
 *           format: date-time
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: integer
 *       example:
 *         id: 1
 *         key: "welcome_message"
 *         languageCode: "en"
 *         value: "Welcome to our service!"
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updatedBy: "admin"
 *         updatedAt: "2025-04-17T12:00:00Z"
 *         createdByRole: "admin"
 *         createdById: 1
 *     TranslationCreate:
 *       type: object
 *       required:
 *         - key
 *         - languageCode
 *         - value
 *       properties:
 *         key:
 *           type: string
 *         languageCode:
 *           type: string
 *         value:
 *           type: string
 *       example:
 *         key: "welcome_message"
 *         languageCode: "en"
 *         value: "Welcome to our service!"
 *     TranslationUpdate:
 *       type: object
 *       required:
 *         - key
 *         - languageCode
 *         - value
 *       properties:
 *         key:
 *           type: string
 *         languageCode:
 *           type: string
 *         value:
 *           type: string
 *       example:
 *         key: "welcome_message"
 *         languageCode: "en"
 *         value: "Welcome to our updated service!"
 */

/**
 * @swagger
 * tags:
 *   name: Translation
 *   description: Translation management
 */

/**
 * @swagger
 * paths:
 *   /translation/search-translation:
 *     post:
 *       summary: Get all translations
 *       tags: [Translation]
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of translations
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
 *                       $ref: '#/components/schemas/TranslationBase'
 *         401:
 *           description: Unauthorized
 *
 *   /translation/details-translation/{id}:
 *     post:
 *       summary: Get translation by ID
 *       tags: [Translation]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Translation ID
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
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: Translation details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TranslationBase'
 *         401:
 *           description: Unauthorized
 *
 *   /translation/add-translation:
 *     post:
 *       summary: Add a new translation
 *       tags: [Translation]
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
 *               $ref: '#/components/schemas/TranslationCreate'
 *       responses:
 *         201:
 *           description: Translation created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TranslationBase'
 *         401:
 *           description: Unauthorized
 *
 *   /translation/update-translation/{id}:
 *     put:
 *       summary: Update translation by ID
 *       tags: [Translation]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Translation ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TranslationUpdate'
 *       responses:
 *         200:
 *           description: Translation updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TranslationBase'
 *         401:
 *           description: Unauthorized
 *
 *   /translation/delete-translation/{id}:
 *     delete:
 *       summary: Delete translation by ID
 *       tags: [Translation]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Translation ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Translation deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *         401:
 *           description: Unauthorized
 */


router.all('*', authService.validate);

router.post('/search-translation', requestHandler(fetchAllData));
router.post('/details-translation/:id', requestHandler(fetchById));
router.post('/add-translation', requestHandler(addData));
router.put('/update-translation/:id', requestHandler(updateData));
router.delete('/delete-translation/:id', requestHandler(deleteData));

module.exports = router;

