const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const articleService = require("./article.service");

const {
    fetchById,
    softDeleteData,
    fetchAllData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Article'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ArticleMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         articleCode:
 *           type: string
 *           example: "ART-1001"
 *         articleCategoryId:
 *           type: string
 *           format: uuid
 *           example: "f4c97f88-5d6a-4d9a-91d5-7e1e53d2d7aa"
 *         articleName:
 *           type: string
 *           example: "Wooden Dining Table"
 *         articleDescription:
 *           type: string
 *           nullable: true
 *           example: "6-seater dining table with glass top"
 *         articleLocationId:
 *           type: string
 *           format: uuid
 *           example: "2a7e6e52-94de-4b4a-9fa8-4a9f02a65bd4"
 *         fragile:
 *           type: boolean
 *           example: true
 *         cratingRequired:
 *           type: boolean
 *           example: true
 *         weightKg:
 *           type: number
 *           format: float
 *           example: 75.5
 *         pieces:
 *           type: integer
 *           example: 1
 *         dimensionLength:
 *           type: number
 *           format: float
 *           example: 180.0
 *         dimensionWidth:
 *           type: number
 *           format: float
 *           example: 90.0
 *         dimensionHeight:
 *           type: number
 *           format: float
 *           example: 75.0
 *         dimensionUomId:
 *           type: string
 *           format: uuid
 *           example: "c24ef0cd-8307-41f1-a2f6-8a49a71bdfc9"
 *         volumeUomId:
 *           type: string
 *           format: uuid
 *           example: "bb4a54f1-d58a-4dbd-84d6-74a32a7e6f4d"
 *         volumeWithoutPacking:
 *           type: number
 *           format: float
 *           example: 1.10
 *         volumeWithPacking:
 *           type: number
 *           format: float
 *           example: 1.35
 *         installationRequired:
 *           type: boolean
 *           example: true
 *         deinstallationEffortHrs:
 *           type: number
 *           format: float
 *           example: 2.0
 *         deinstallationCost:
 *           type: number
 *           format: float
 *           example: 1000.0
 *         installationEffortHrs:
 *           type: number
 *           format: float
 *           example: 2.5
 *         installationCostPerUnit:
 *           type: number
 *           format: float
 *           example: 1200.0
 *         remarks:
 *           type: string
 *           nullable: true
 *           example: "Handle with care. Glass is fragile."
 *         packingMaterials:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PackingMaterial'
 *         skills:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example:
 *             - "6e39a4b5-4d9e-43f7-b1ad-27c8c49d2b72"
 *             - "cb9b4cf7-4f39-46a0-8e0a-9c33dd4b9421"
 *         isActive:
 *           type: boolean
 *           example: true
 *         clientId:
 *           type: integer
 *           example: 1001
 *         createdAt:
 *           type: string
 *           format: date-time
 *           example: "2025-05-21T12:00:00Z"
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           example: "2025-05-22T08:30:00Z"
 *         updateBy:
 *           type: string
 *           nullable: true
 *           example: "USR789"
 *         createdBy:
 *           type: string
 *           example: "system"
 *         createdByRole:
 *           type: string
 *           example: "ADMIN"
 *         createdById:
 *           type: string
 *           example: "USR123"
 *
 *     ArticleCreate:
 *       type: object
 *       required:
 *         - articleCategoryId
 *         - articleName
 *         - articleLocationId
 *       properties:
 *         articleCategoryId:
 *           type: string
 *           format: uuid
 *           example: "f4c97f88-5d6a-4d9a-91d5-7e1e53d2d7aa"
 *         articleName:
 *           type: string
 *           example: "Wooden Dining Table"
 *         articleDescription:
 *           type: string
 *           nullable: true
 *           example: "6-seater dining table with glass top"
 *         articleLocationId:
 *           type: string
 *           format: uuid
 *           example: "2a7e6e52-94de-4b4a-9fa8-4a9f02a65bd4"
 *         fragile:
 *           type: boolean
 *           example: true
 *         cratingRequired:
 *           type: boolean
 *           example: true
 *         weightKg:
 *           type: number
 *           format: float
 *           example: 75.5
 *         pieces:
 *           type: integer
 *           example: 1
 *         dimensionLength:
 *           type: number
 *           format: float
 *           example: 180.0
 *         dimensionWidth:
 *           type: number
 *           format: float
 *           example: 90.0
 *         dimensionHeight:
 *           type: number
 *           format: float
 *           example: 75.0
 *         dimensionUomId:
 *           type: string
 *           format: uuid
 *           example: "c24ef0cd-8307-41f1-a2f6-8a49a71bdfc9"
 *         volume:
 *           type: number
 *           format: float
 *           example: 1.22
 *         volumeUomId:
 *           type: string
 *           format: uuid
 *           example: "bb4a54f1-d58a-4dbd-84d6-74a32a7e6f4d"
 *         volumeWithoutPacking:
 *           type: number
 *           format: float
 *           example: 1.10
 *         volumeWithPacking:
 *           type: number
 *           format: float
 *           example: 1.35
 *         installationRequired:
 *           type: boolean
 *           example: true
 *         deinstallationEffortHrs:
 *           type: number
 *           format: float
 *           example: 2.0
 *         deinstallationCost:
 *           type: number
 *           format: float
 *           example: 1000.0
 *         installationEffortHrs:
 *           type: number
 *           format: float
 *           example: 2.5
 *         installationCostPerUnit:
 *           type: number
 *           format: float
 *           example: 1200.0
 *         remarks:
 *           type: string
 *           nullable: true
 *           example: "Handle with care. Glass is fragile."
 *         packingMaterials:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PackingMaterial'
 *         skills:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example:
 *             - "6e39a4b5-4d9e-43f7-b1ad-27c8c49d2b72"
 *             - "cb9b4cf7-4f39-46a0-8e0a-9c33dd4b9421"
 *
 *     ArticleUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/ArticleCreate'
 *       example:
 *         articleCategoryId: "f4c97f88-5d6a-4d9a-91d5-7e1e53d2d7aa"
 *         articleName: "Updated Wooden Dining Table"
 *         articleDescription: "Updated description: 8-seater table"
 *         articleLocationId: "2a7e6e52-94de-4b4a-9fa8-4a9f02a65bd4"
 *         fragile: false
 *         cratingRequired: true
 *         weightKg: 80.0
 *         pieces: 2
 *         dimensionLength: 200.0
 *         dimensionWidth: 100.0
 *         dimensionHeight: 80.0
 *         dimensionUomId: "c24ef0cd-8307-41f1-a2f6-8a49a71bdfc9"
 *         volumeUomId: "bb4a54f1-d58a-4dbd-84d6-74a32a7e6f4d"
 *         volumeWithoutPacking: 1.40
 *         volumeWithPacking: 1.70
 *         installationRequired: true
 *         deinstallationEffortHrs: 2.5
 *         deinstallationCost: 1100.0
 *         installationEffortHrs: 3.0
 *         installationCostPerUnit: 1500.0
 *         remarks: "Updated: Handle carefully, new glass top."
 *         packingMaterials:
 *             itemId: "d2193e1f-77f4-4b33-9441-1b56708a9fa9"
 *             itemCode: "PM-BOX-LARGE"
 *             itemName: "Large Carton Box"
 *             requiredUomId: "d2193e1f-77f4-4b33-9441-1b56708a9fa9"
 *             requiredQty: 3
 *             stockedUomId: "8e719ec9-5b9d-4a1d-a1ff-f6fbe843a1e8"
 *             stockedQty: 12
 *             stockedToRequiredRatio: 1.0
 *             remarks: "Updated packing material"
 *         skills:
 *           - "6e39a4b5-4d9e-43f7-b1ad-27c8c49d2b72"
 *           - "cb9b4cf7-4f39-46a0-8e0a-9c33dd4b9421"
 *
 *     PackingMaterial:
 *       type: object
 *       properties:
 *         itemId:
 *           type: string
 *           example: "d2193e1f-77f4-4b33-9441-1b56708a9fa9"
 *         itemCode:
 *           type: string
 *           example: "PM-BOX-LARGE"
 *         itemName:
 *           type: string
 *           example: "Large Carton Box"
 *         requiredUomId:
 *           type: string
 *           format: uuid
 *           example: "d2193e1f-77f4-4b33-9441-1b56708a9fa9"
 *         requiredQty:
 *           type: number
 *           format: float
 *           example: 2
 *         stockedUomId:
 *           type: string
 *           format: uuid
 *           example: "8e719ec9-5b9d-4a1d-a1ff-f6fbe843a1e8"
 *         stockedQty:
 *           type: number
 *           format: float
 *           example: 10
 *         stockedToRequiredRatio:
 *           type: number
 *           format: float
 *           example: 1.0
 *         remarks:
 *           type: string
 *           nullable: true
 *           example: "Outer packing"
 */

/**
 * @swagger
 * tags:
 *   name: Article
 *   description: Article management
 */

/**
 * @swagger
 * paths:
 *   /article/search-article:
 *     post:
 *       summary: Get all articles
 *       tags: [Article]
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
 *           description: List of articles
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
 *                       $ref: '#/components/schemas/ArticleMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /article/details-article/{id}:
 *     post:
 *       summary: Get article by ID
 *       tags: [Article]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Article ID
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
 *           description: Article details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ArticleMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /article/add-article:
 *     post:
 *       summary: Add a new article
 *       tags: [Article]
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
 *               $ref: '#/components/schemas/ArticleCreate'
 *       responses:
 *         201:
 *           description: Article created successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ArticleMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /article/update-article/{id}:
 *     put:
 *       summary: Update article by ID
 *       tags: [Article]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Article ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ArticleUpdate'
 *       responses:
 *         200:
 *           description: Article updated successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ArticleMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /article/delete-article/{id}:
 *     delete:
 *       summary: Soft delete article by ID
 *       tags: [Article]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Article ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Article deleted successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ArticleMaster'
 *         401:
 *           description: Unauthorized
 */


router.all('*', authService.validate);

router.post('/details-article/:id' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-article/:id?',requestHandler(softDeleteData));

router.post('/search-article', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/add-article', requestHandler(async (req) => {
    const {body} = req;
    body.companyId = req.headers['company'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return articleService.addArticle(body)
}));

router.put('/update-article/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    if(req.body.id){
        delete req.body.id;
    }
    const {body} = req;
    body.updatedAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return articleService.updateArticle(body,id)
}));


module.exports = router;

