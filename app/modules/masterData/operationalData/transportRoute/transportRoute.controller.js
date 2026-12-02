const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const transportRouteService = require('./transportRoute.service');

const {
     fetchById, softDeleteData, fetchAllData
} = require("../../../../shared/helpers/masterCreator")({table: 'MST_OPS_Route'})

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
 *     TransportRoute:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - transportMode
 *         - routeKm
 *         - t_hrs
 *         - t_days
 *         - fromGeoType
 *         - toGeoType
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         fromGoogleLoc:
 *           type: object
 *           nullable: true
 *         to:
 *           type: string
 *         toGoogleLoc:
 *           type: object
 *           nullable: true
 *         transportMode:
 *           type: string
 *         googleKm:
 *           type: number
 *           format: float
 *           nullable: true
 *         routeKm:
 *           type: number
 *           format: float
 *         t_hrs:
 *           type: integer
 *         t_days:
 *           type: integer
 *         fromGeoType:
 *           type: string
 *         toGeoType:
 *           type: string
 *         status:
 *           type: string
 *           default: "active"
 *         via:
 *           type: object
 *           nullable: true
 *         clientId:
 *           type: integer
 *           nullable: true
 *         createdBy:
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
 *       example:
 *         id: "e3d07cfb-e0d8-4378-ae35-52cda00384c7"
 *         name: "Route 1"
 *         from: "Delhi"
 *         fromGoogleLoc:
 *             "latitude": 28.6448,
 *             "longitude": 77.216721
 *         to: "Mumbai"
 *         toGoogleLoc:
 *            "latitude": 19.0760,
 *            "longitude": 72.8777
 *         transportMode: "Road"
 *         googleKm: 1400.5
 *         routeKm: 1450.3
 *         t_hrs: 24
 *         t_days: 2
 *         fromGeoType: "Gurgaon"
 *         toGeoType: "Noida"
 *         status: "active"
 *         via: [{"from":"Delhi","to":"Vadodara","kilometers":500},{"from":"Vadodara","to":"Mumbai","kilometers":400}]
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-04-17T12:00:00Z"

 *     TransportRouteCreate:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - transportMode
 *         - routeKm
 *         - t_hrs
 *         - t_days
 *         - fromGeoType
 *         - toGeoType
 *       properties:
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         fromGoogleLoc:
 *           type: object
 *           nullable: true
 *         to:
 *           type: string
 *         toGoogleLoc:
 *           type: object
 *           nullable: true
 *         transportMode:
 *           type: string
 *         googleKm:
 *           type: number
 *           format: float
 *           nullable: true
 *         routeKm:
 *           type: number
 *           format: float
 *         t_hrs:
 *           type: integer
 *         t_days:
 *           type: integer
 *         fromGeoType:
 *           type: string
 *         toGeoType:
 *           type: string
 *         via:
 *           type: object
 *           nullable: true
 *       example:
 *         name: "Route 1"
 *         from: "Delhi"
 *         fromGoogleLoc: {"latitude": 28.6448, "longitude": 77.216721}
 *         to: "Mumbai"
 *         toGoogleLoc: {"latitude": 19.0760, "longitude": 72.8777}
 *         transportMode: "Truck"
 *         googleKm: 1400.5
 *         routeKm: 1450.3
 *         t_hrs: 24
 *         t_days: 2
 *         fromGeoType: "Gurgaon"
 *         toGeoType: "Noida"
 *         via: [{"from":"Delhi","to":"Vadodara","kilometers":500},{"from":"Vadodara","to":"Mumbai","kilometers":400}]

 *     TransportRouteUpdate:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - transportMode
 *         - routeKm
 *         - t_hrs
 *         - t_days
 *         - fromGeoType
 *         - toGeoType
 *       properties:
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         fromGoogleLoc:
 *           type: object
 *           nullable: true
 *         to:
 *           type: string
 *         toGoogleLoc:
 *           type: object
 *           nullable: true
 *         transportMode:
 *           type: string
 *         googleKm:
 *           type: number
 *           format: float
 *           nullable: true
 *         routeKm:
 *           type: number
 *           format: float
 *         t_hrs:
 *           type: integer
 *         t_days:
 *           type: integer
 *         fromGeoType:
 *           type: string
 *         toGeoType:
 *           type: string
 *         via:
 *           type: object
 *           nullable: true
 *       example:
 *         name: "Updated Route"
 *         from: "Delhi"
 *         fromGoogleLoc: {"latitude": 28.6448, "longitude": 77.216721}
 *         to: "Bangalore"
 *         toGoogleLoc: {"latitude": 12.9716, "longitude": 77.5946}
 *         transportMode: "Truck"
 *         googleKm: 1800.5
 *         routeKm: 1900.3
 *         t_hrs: 30
 *         t_days: 3
 *         fromGeoType: "Gurgaon"
 *         toGeoType: "Noida"
 *         via: [{"from":"Delhi","to":"Vadodara","kilometers":500},{"from":"Vadodara","to":"Mumbai","kilometers":400}]
 */

/**
 * @swagger
 * tags:
 *   name: TransportRoute
 *   description: Transport route management operations
 */

/**
 * @swagger
 * paths:
 *   /transportRoute/search-transport:
 *     post:
 *       summary: Get all transport routes
 *       tags: [TransportRoute]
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
 *           description: List of transportRoutes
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
 *                       $ref: '#/components/schemas/TransportRoute'
 *         401:
 *           description: Unauthorized
 *
 *   /transportRoute/details-transport/{id}:
 *     post:
 *       summary: Get transportRoute by ID
 *       tags: [TransportRoute]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: State ID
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
 *           description: Transport Route details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TransportRoute'
 *         401:
 *           description: Unauthorized
 *
 *   /transportRoute/add-transport:
 *     post:
 *       summary: Add a new transport route
 *       tags: [TransportRoute]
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
 *               $ref: '#/components/schemas/TransportRouteCreate'
 *       responses:
 *         201:
 *           description: Transport route created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TransportRoute'
 *         401:
 *           description: Unauthorized
 *
 *   /transportRoute/update-transport/{id}:
 *     put:
 *       summary: Update transport route by ID
 *       tags: [TransportRoute]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: TransportRoute ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransportRouteUpdate'
 *       responses:
 *         200:
 *           description: Transport route updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TransportRoute'
 *         401:
 *           description: Unauthorized
 *
 *   /transportRoute/delete-transport/{id}:
 *     delete:
 *       summary: Soft delete transport route by ID
 *       tags: [TransportRoute]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: TransportRoute ID. Optional for single delete via path; for bulk delete send ids in request body.
 *           schema:
 *             type: string
 *             format: uuid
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
 *           description: Transport route deleted successfully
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
 *                     example: Transport route deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-transport', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/add-transport', requestHandler(async (req, res) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.createdById = req.user.id;
    return transportRouteService.addTransport(body)

}));

router.put('/update-transport/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return transportRouteService.updateTransport(body,id)
}));

router.post('/details-transport/:id', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-transport/:id?', requestHandler(softDeleteData));

module.exports = router;
