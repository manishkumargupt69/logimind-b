const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");
const zoneService = require("./zone.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table:'MST_OPS_GEO_Zone'})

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
 *     ZoneBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier for the Zone
 *         typeId:
 *           type: string
 *           format: uuid
 *           description: Quick code reference for zone type
 *         type:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             codeValue:
 *               type: string
 *             codeName:
 *               type: string
 *         code:
 *           type: string
 *           description: Unique code for the Zone
 *         name:
 *           type: string
 *           description: Name of the Zone
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *           description: Type of geographic data used
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           description: Array of geo identifiers based on geoType
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: integer
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "a3f21cbb-b0c4-4c78-bc4d-2a7e6cfdbf91"
 *         typeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         code: "ZC001"
 *         name: "National Zone"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdByRole: "admin"
 *         createdById: 1
 *         createdAt: "2025-10-01T12:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-10-02T12:30:00Z"

 *     ZoneCreate:
 *       type: object
 *       required:
 *         - typeId
 *         - code
 *         - name
 *         - geoType
 *         - geo
 *       properties:
 *         typeId:
 *           type: string
 *           format: uuid
 *           description: Quick code reference for zone type
 *         code:
 *           type: string
 *           description: Unique code for the Zone
 *         name:
 *           type: string
 *           description: Name of the Zone
 *         geoType:
 *           type: string
 *           enum: [Country, State, City, Suburb, PostalCode]
 *           description: Geographic type of the zone
 *         geo:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           description: Array of geographic references
 *       example:
 *         typeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         code: "ZC001"
 *         name: "National Zone"
 *         geoType: "State"
 *         geo:
 *           - "2be5053c-e62d-4247-a0c6-3e79e853a966"

 *     ZoneUpdate:
 *       type: object
 *       properties:
 *         typeId:
 *           type: string
 *           format: uuid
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
 *         typeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         code: "ZC002"
 *         name: "Updated Zone Name"
 *         geoType: "City"
 *         geo:
 *           - "b3c1f842-8abc-4561-9e23-ffbb7cb0e8f5"
 */

/**
 * @swagger
 * tags:
 *   name: Zone
 *   description: Zone management
 */

/**
 * @swagger
 * paths:
 *   /zone/search-zone:
 *     post:
 *       summary: Get all Zones
 *       tags: [Zone]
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
 *           description: List of Zones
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
 *                       $ref: '#/components/schemas/ZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /zone/details-zone/{id}:
 *     post:
 *       summary: Get Zone by ID
 *       tags: [Zone]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Zone
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Zone details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /zone/add-zone:
 *     post:
 *       summary: Add a new Zone
 *       tags: [Zone]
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
 *               $ref: '#/components/schemas/ZoneCreate'
 *       responses:
 *         201:
 *           description: Zone created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /zone/update-zone/{id}:
 *     put:
 *       summary: Update Zone by ID
 *       tags: [Zone]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Zone
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ZoneUpdate'
 *       responses:
 *         200:
 *           description: Zone updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ZoneBase'
 *         401:
 *           description: Unauthorized
 *
 *   /zone/delete-zone/{id}:
 *     delete:
 *       summary: Soft delete Zone by ID
 *       tags: [Zone]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ID of the Zone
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
 *           description: Zone deleted successfully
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
 *                     example: Zone deleted
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-zone' ,   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-zone/:id' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});


router.post('/add-zone', requestHandler(async (req, res) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    body.nameCode = body.name + " (" + body.code + ")";
    return zoneService.addZone(body)
}));

router.put('/update-zone/:id',requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return zoneService.updateZone(body,id)
}));

router.delete('/delete-zone/:id?',requestHandler(softDeleteData));

module.exports = router;

