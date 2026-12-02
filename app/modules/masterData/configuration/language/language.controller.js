const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CFG_Language'});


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
 *     Language:
 *       type: object
 *       required:
 *         - code
 *         - name
 *         - nativeName
 *         - isActive
 *       properties:
 *         code:
 *           type: string
 *           description: ISO language code (e.g., "en", "hi", "fr")
 *         name:
 *           type: string
 *           description: English name of the language
 *         nativeName:
 *           type: string
 *           description: Native name of the language
 *         isActive:
 *           type: boolean
 *           description: Whether the language is active
 *       example:
 *         code: "hi"
 *         name: "Hindi"
 *         nativeName: "Hindi"
 *         isActive: true
 *     LanguageCreate:
 *       type: object
 *       required:
 *         - code
 *         - name
 *         - nativeName
 *         - isActive
 *       properties:
 *         code:
 *           type: string
 *         name:
 *           type: string
 *         nativeName:
 *           type: string
 *         isActive:
 *           type: boolean
 *
 *     LanguageUpdate:
 *       type: object
 *       required:
 *         - code
 *         - name
 *         - nativeName
 *         - isActive
 *       properties:
 *         code:
 *           type: string
 *         name:
 *           type: string
 *         nativeName:
 *           type: string
 *         isActive:
 *           type: boolean
 *         updatedBy:
 *           type: string
 */

/**
 * @swagger
 * tags:
 *   name: Language
 *   description: Language management APIs
 */

/**
 * @swagger
 * paths:
 *   /language/search-language:
 *     post:
 *       summary: Get all languages
 *       tags: [Language]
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
 *           description: List of all languages
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/Language'
 *
 *   /language/details-language/{id}:
 *     post:
 *       summary: Get language by code
 *       tags: [Language]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Language id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Language details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Language'
 *
 *   /language/add-language:
 *     post:
 *       summary: Add a new language
 *       tags: [Language]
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
 *               $ref: '#/components/schemas/LanguageCreate'
 *       responses:
 *         201:
 *           description: Language created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Language'
 *
 *   /language/update-language/{id}:
 *     put:
 *       summary: Update an existing language by code
 *       tags: [Language]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Language id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LanguageUpdate'
 *       responses:
 *         200:
 *           description: Language updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Language'
 *
 *   /language/delete-language/{id}:
 *     delete:
 *       summary: Soft delete a language by code
 *       tags: [Language]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Language id to delete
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
 *           description: Language deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Language'
 */


router.all('*',authService.validate);

router.post('/search-language' ,   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-language/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-language', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    req.body.nameCode = req.body.name + "(" + req.body.code + ")";
    return requestHandler(addData)(req, res, next);
});

router.put('/update-language/:id',requestHandler(updateData));

router.delete('/delete-language/:id?',requestHandler(softDeleteData));


module.exports = router;

