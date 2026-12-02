const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table: 'MST_ADM_GEO_Country',fieldsToTranslate:['name', 'currency', 'continent']});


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
 *     CountryBase:
 *       type: object
 *       required:
 *         - name
 *         - code
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         currency:
 *           type: string
 *         callingCode:
 *           type: string
 *         continent:
 *           type: string
 *         timezone:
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
 *         id: 1
 *         name: "India"
 *         code: "IND"
 *         currency: "INR"
 *         callingCode: "+91"
 *         continent: "Asia"
 *         timezone: "IST"
 *         clientId: 123
 *         createdByRole: "admin"
 *         createdById: "456"
 *         createdBy: "John Doe"
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updateBy: "Jane Doe"
 *         updateAt: "2023-01-02T00:00:00Z"
 *     CountryCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         currency:
 *           type: string
 *         callingCode:
 *           type: string
 *         continent:
 *           type: string
 *         timezone:
 *           type: string
 *       example:
 *         name: "India"
 *         code: "IND"
 *         currency: "INR"
 *         callingCode: "+91"
 *         continent: "Asia"
 *         timezone: "IST"
 *     CountryUpdate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         currency:
 *           type: string
 *         callingCode:
 *           type: string
 *         continent:
 *           type: string
 *         timezone:
 *           type: string
 *       example:
 *         name: "India"
 *         code: "IND"
 *         currency: "INR"
 *         callingCode: "+91"
 *         continent: "Asia"
 *
 */

/**
 * @swagger
 * tags:
 *   name: Country
 *   description: Country management
 */

/**
 * @swagger
 * paths:
 *   /country/search-country:
 *     post:
 *       summary: Get all country
 *       tags: [Country]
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
 *           description: List of countries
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
 *                       $ref: '#/components/schemas/CountryBase'
 *         401:
 *           description: Unauthorized
 *
 *   /country/details-country/{id}:
 *     post:
 *       summary: Get country by ID
 *       tags: [Country]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Country ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Country details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CountryBase'
 *         401:
 *           description: Unauthorized
 *
 *   /country/add-country:
 *     post:
 *       summary: Add a new country
 *       tags: [Country]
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
 *               $ref: '#/components/schemas/CountryCreate'
 *       responses:
 *         201:
 *           description: Country created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CountryBase'
 *         401:
 *           description: Unauthorized
 *
 *   /country/update-country/{id}:
 *     put:
 *       summary: Update country by ID
 *       tags: [Country]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Country ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CountryUpdate'
 *       responses:
 *         200:
 *           description: Country updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CountryBase'
 *         401:
 *           description: Unauthorized
 *
 *   /country/delete-country/{id}:
 *     delete:
 *       summary: Soft delete country by ID
 *       tags: [Country]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Country ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Country deleted successfully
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

router.post('/search-country',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-country/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});


router.post('/add-country', (req, res) => {
    req.body.nameCode = req.body.name + " (" + req.body.code + ")";
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(addData)(req, res);
});

router.put('/update-country/:id', requestHandler(updateData));

router.delete('/delete-country/:id?', requestHandler(softDeleteData));

module.exports = router;


