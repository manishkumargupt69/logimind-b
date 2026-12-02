const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");
const regionService = require("./region.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table:'MST_OPS_GEO_Region'})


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
 *     RegionBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of the region
 *         code:
 *           type: string
 *           description: Unique region code
 *         name:
 *           type: string
 *           description: Region name
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *           description: Type of geographical unit the region is based on
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           description: Array of geo identifiers based on geoType
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: integer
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
 *         id: "56fd4ddc-3849-437b-a7f3-5a1478e5e123"
 *         code: "REG001"
 *         name: "North Region"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         clientId: 1000
 *         createdByRole: "admin"
 *         createdById: 1
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T12:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-04-17T12:30:00Z"

 *     RegionCreate:
 *       type: object
 *       required:
 *         - code
 *         - name
 *         - geoType
 *         - geo
 *       properties:
 *         code:
 *           type: string
 *         name:
 *           type: string
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         code: "REG001"
 *         name: "North Region"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"

 *     RegionUpdate:
 *       type: object
 *       properties:
 *         code:
 *           type: string
 *         name:
 *           type: string
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         code: "REG001"
 *         name: "North Region Updated"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"
 */

/**
 * @swagger
 * tags:
 *   name: Region
 *   description: Region management
 */

/**
 * @swagger
 * paths:
 *   /region/search-region:
 *     post:
 *       summary: Get all regions
 *       tags: [Region]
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
 *           description: List of regions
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
 *                       $ref: '#/components/schemas/RegionBase'
 *         401:
 *           description: Unauthorized
 *
 *   /region/details-region/{id}:
 *     post:
 *       summary: Get region by ID
 *       tags: [Region]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Region ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Region details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/RegionBase'
 *         401:
 *           description: Unauthorized
 *
 *   /region/add-region:
 *     post:
 *       summary: Add a new region
 *       tags: [Region]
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
 *               $ref: '#/components/schemas/RegionCreate'
 *       responses:
 *         201:
 *           description: Region created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/RegionBase'
 *         401:
 *           description: Unauthorized
 *
 *   /region/update-region/{id}:
 *     put:
 *       summary: Update region by ID
 *       tags: [Region]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Region ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RegionUpdate'
 *       responses:
 *         200:
 *           description: Region updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/RegionBase'
 *         401:
 *           description: Unauthorized
 *
 *   /region/delete-region/{id}:
 *     delete:
 *       summary: Soft delete region by ID
 *       tags: [Region]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Region ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Region deleted successfully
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

router.all('*',authService.validate);

router.post('/search-region' ,   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-region/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-region',requestHandler(async (req, res) => {
    const {body} = req;
    if(req.user.role !== "Super Admin"){
        body.companyId = req.headers['company'];
    }
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.nameCode = body.name + " (" + body.code + ")";
    return regionService.addRegion(body)
}));
router.put('/update-region/:id',requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return regionService.updateRegion(body,id)
}));

router.delete('/delete-region/:id?',requestHandler(softDeleteData));

module.exports = router;

