const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");
const subZoneService = require("./subZone.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table:'MST_OPS_GEO_SubZone'})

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
 *     SubZoneBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: The unique identifier for the SubZone
 *         type:
 *           type: string
 *           description: SubZone type (e.g., Country, State, City)
 *         code:
 *           type: string
 *           description: Unique code of the SubZone
 *         name:
 *           type: string
 *           description: Name of the SubZone
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *           description: The geo category the SubZone is based on
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           description: Array of geo references (UUIDs) based on geoType
 *         clientId:
 *           type: integer
 *           description: The ID of the client
 *         createdBy:
 *           type: string
 *           description: Who created the SubZone
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: integer
 *         updateBy:
 *           type: string
 *           description: Who last updated the SubZone
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Creation timestamp
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: Last updated timestamp
 *       example:
 *         id: "a7d5d9bc-4811-4f8f-bc9a-37b6aef74a88"
 *         type: "Country"
 *         code: "ZC001"
 *         name: "National Zone"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdByRole: "admin"
 *         createdById: 1
 *         updateBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updateAt: "2025-04-17T12:00:00Z"

 *     SubZoneCreate:
 *       type: object
 *       required:
 *         - type
 *         - code
 *         - name
 *         - geoType
 *         - geo
 *       properties:
 *         type:
 *           type: string
 *           description: SubZone type (e.g., Country, Region)
 *         code:
 *           type: string
 *           description: Unique SubZone code
 *         name:
 *           type: string
 *           description: Name of the SubZone
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         type: "Country"
 *         code: "ZC001"
 *         name: "National Zone"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"

 *     SubZoneUpdate:
 *       type: object
 *       properties:
 *         type:
 *           type: string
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
 *         type: "State"
 *         code: "ZC002"
 *         name: "Updated SubZone Name"
 *         geoType: "City"
 *         geo:
 *           - "8fa5c4c2-4b3c-442e-8e61-8d87989d5823"
 */

/**
 * @swagger
 * tags:
 *   name: SubZone
 *   description: SubZone management
 */

/**
 * @swagger
 * paths:
 *   /subzone/search-subZone:
 *     post:
 *       summary: Get all SubZones
 *       tags: [SubZone]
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
 *           description: List of SubZones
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
 *                       $ref: '#/components/schemas/SubZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /subzone/details-subZone/{id}:
 *     post:
 *       summary: Get SubZone by ID
 *       tags: [SubZone]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the SubZone
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: SubZone details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /subzone/add-subZone:
 *     post:
 *       summary: Create a new SubZone
 *       tags: [SubZone]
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
 *               $ref: '#/components/schemas/SubZoneCreate'
 *       responses:
 *         201:
 *           description: SubZone created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /subzone/update-subZone/{id}:
 *     put:
 *       summary: Update SubZone by ID
 *       tags: [SubZone]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the SubZone
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubZoneUpdate'
 *       responses:
 *         200:
 *           description: SubZone updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /subzone/delete-subZone/{id}:
 *     delete:
 *       summary: Soft delete SubZone by ID
 *       tags: [SubZone]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ID of the SubZone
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
 *           description: SubZone deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubZoneBase'
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-subZone' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-subZone/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-subZone',requestHandler(async (req, res) => {
    const {body} = req;
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.nameCode = body.name + " (" + body.code + ")";
    return subZoneService.addSubZone(body)
}));
router.put('/update-subZone/:id',requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return subZoneService.updateSubZone(body,id)
}));


router.delete('/delete-subZone/:id?',requestHandler(softDeleteData));

module.exports = router;

