const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const shipPointService = require("./shipPoint.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_ShipPoint'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ShipPoint:
 *       type: object
 *       required:
 *         - name
 *         - typeId
 *         - cityId
 *         - stateId
 *         - postalCodeId
 *         - contactPerson
 *         - contactPhone
 *         - contactEmail
 *         - latitude
 *         - longitude
 *         - geofencingStatus
 *         - clientId
 *         - createdByRole
 *         - createdById
 *         - createdBy
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         code:
 *           type: string
 *           description: "Manual code for ShipPoint (required when autoCodeGenerated is false)"
 *         autoCodeGenerated:
 *           type: boolean
 *           default: true
 *           description: "Set to false to provide manual code (allowed only when type is Consignor-Consignee)"
 *         typeId:
 *           type: string
 *           format: uuid
 *           description: Reference to type master (CONSIGNOR, CONSIGNEE, etc.)
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         cityId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         postalCodeId:
 *           type: string
 *           format: uuid
 *         contactPerson:
 *           type: string
 *         contactPhone:
 *           type: string
 *         contactEmail:
 *           type: string
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         geofencingStatus:
 *           type: string
 *           enum: [YES, NO, NOT_REQUIRED]
 *         geofenceType:
 *           type: string
 *           description: Geofence type (e.g. CIRCLE, POLYGON)
 *           example: "CIRCLE"
 *         geofenceShape:
 *           type: string
 *           description: Shape of geofence (e.g. circle, polygon)
 *           example: "circle"
 *         geofencePolygon:
 *           type: object
 *           description: GeoJSON feature or coordinates object
 *         googleLocation:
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
 *         id: "b1d51a22-9e64-4899-b8fb-74ff86dc3ea9"
 *         name: "ABC Logistics"
 *         typeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         address1: "Plot 21, Industrial Area"
 *         address2: "Phase 2"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         contactPerson: "Raj Sharma"
 *         contactPhone: "+91-8888888888"
 *         contactEmail: "raj@abclogistics.in"
 *         latitude: 28.4595
 *         longitude: 77.0266
 *         geofencingStatus: "YES"
 *         geofenceType: "CIRCLE"
 *         geofenceShape: "circle"
 *         geofencePolygon: {"type": "Feature", "properties": {"radius": 435.3}, "geometry": {"type": "Point", "coordinates": [77.091495, 28.704924]}}
 *         googleLocation: "https://maps.google.com/?q=28.4595,77.0266"
 *         clientId: 1000
 *         createdByRole: "admin"
 *         createdById: "b1d51a22-9e64-4899-b8fb-74ff86dc3ea9"
 *         createdBy: "admin"
 *         createdAt: "2025-04-28T10:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-04-28T10:30:00Z"
 *
 *     ShipPointCreate:
 *       type: object
 *       required:
 *         - name
 *         - typeId
 *         - cityId
 *         - stateId
 *         - postalCodeId
 *         - contactPerson
 *         - contactPhone
 *         - contactEmail
 *         - latitude
 *         - longitude
 *         - geofencingStatus
 *       properties:
 *         name:
 *           type: string
 *         typeId:
 *           type: string
 *           format: uuid
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         cityId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         postalCodeId:
 *           type: string
 *           format: uuid
 *         contactPerson:
 *           type: string
 *         contactPhone:
 *           type: string
 *         contactEmail:
 *           type: string
 *         latitude:
 *           type: number
 *         longitude:
 *           type: number
 *         geofencingStatus:
 *           type: string
 *           enum: [YES, NO, NOT_REQUIRED]
 *         geofenceType:
 *           type: string
 *           description: Geofence type (e.g. CIRCLE, POLYGON)
 *           example: "CIRCLE"
 *         geofenceShape:
 *           type: string
 *           description: Shape of geofence (e.g. circle, polygon)
 *           example: "circle"
 *         geofencePolygon:
 *           type: object
 *           description: GeoJSON feature or coordinates object
 *         googleLocation:
 *           type: string
 *       example:
 *         name: "ABC Logistics"
 *         typeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         address1: "Plot 21, Industrial Area"
 *         address2: "Phase 2"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         contactPerson: "Raj Sharma"
 *         contactPhone: "+91-8888888888"
 *         contactEmail: "raj@abclogistics.in"
 *         latitude: 28.4595
 *         longitude: 77.0266
 *         geofencingStatus: "YES"
 *         geofenceType: "CIRCLE"
 *         geofenceShape: "circle"
 *         geofencePolygon: {"type": "Feature", "properties": {"radius": 435.3}, "geometry": {"type": "Point", "coordinates": [77.091495, 28.704924]}}
 *         googleLocation: "https://maps.google.com/?q=28.4595,77.0266"
 *
 *     ShipPointUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         typeId:
 *           type: string
 *           format: uuid
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         cityId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         postalCodeId:
 *           type: string
 *           format: uuid
 *         contactPerson:
 *           type: string
 *         contactPhone:
 *           type: string
 *         contactEmail:
 *           type: string
 *         latitude:
 *           type: number
 *         longitude:
 *           type: number
 *         geofencingStatus:
 *           type: string
 *           enum: [YES, NO, NOT_REQUIRED]
 *         geofenceType:
 *           type: string
 *           description: Geofence type (e.g. CIRCLE, POLYGON)
 *         geofenceShape:
 *           type: string
 *           description: Shape of geofence (e.g. circle, polygon)
 *         geofencePolygon:
 *           type: object
 *           description: GeoJSON feature or coordinates object
 *         googleLocation:
 *           type: string
 *       example:
 *         name: "XYZ Freight"
 *         typeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         contactPhone: "+91-7777777777"
 *         contactEmail: "info@xyzfreight.com"
 *         geofenceType: "CIRCLE"
 *         geofenceShape: "circle"
 *         geofencePolygon: {"type": "Feature", "properties": {"radius": 435.3}, "geometry": {"type": "Point", "coordinates": [77.091495, 28.704924]}}
 */

/**
 * @swagger
 * tags:
 *   name: ShipPoint
 *   description: Ship point master (Consignor, Consignee, Airport, CHA, Railway Station, etc.)
 */

/**
 * @swagger
 * paths:
 *   /shipPoint/search-shipPoint:
 *     post:
 *       summary: Get all ShipPoint
 *       tags: [ShipPoint]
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
 *           description: List of ShipPoint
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
 *                       $ref: '#/components/schemas/shipPoint'
 *         401:
 *           description: Unauthorized
 *
 *   /shipPoint/details-shipPoint/{id}:
 *     post:
 *       summary: Get ShipPoint by ID
 *       tags: [ShipPoint]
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
 *           description: ShipPoint details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/shipPoint'
 *         401:
 *           description: Unauthorized
 *
 *
 *   /shipPoint/add-shipPoint:
 *     post:
 *       summary: Add a new ship point
 *       tags: [ShipPoint]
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
 *               $ref: '#/components/schemas/ShipPointCreate'
 *       responses:
 *         201:
 *           description: Ship point created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ShipPoint'
 *         401:
 *           description: Unauthorized

 *   /shipPoint/update-shipPoint/{id}:
 *     put:
 *       summary: Update ship point by ID
 *       tags: [ShipPoint]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ShipPoint ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ShipPointUpdate'
 *       responses:
 *         200:
 *           description: Ship point updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ShipPoint'
 *         401:
 *           description: Unauthorized

 *   /shipPoint/delete-shipPoint/{id}:
 *     delete:
 *       summary: Soft delete ship point by ID
 *       tags: [ShipPoint]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ShipPoint ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Ship point deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ShipPoint'
 *         401:
 *           description: Unauthorized
 */

router.all('*',authService.validate);

router.post('/search-shipPoint' , (req, res, next) => {
    req.body = req.body || {};
    if(!req.body.companyId && (req.headers['company'] || req.headers['companyid'])){
        req.body.companyId = req.headers['company'] || req.headers['companyid'];
    }
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-shipPoint/:id' , (req, res, next) => {
    req.body = req.body || {};
    if(!req.body.companyId && (req.headers['company'] || req.headers['companyid'])){
        req.body.companyId = req.headers['company'] || req.headers['companyid'];
    }
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-shipPoint', requestHandler(async (req, res) => {
    const {body} = req;
    body.companyId = req.headers['company'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return shipPointService.addShipPoint(body);
}));

router.put('/update-shipPoint/:id',requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return shipPointService.updateShipPoint(body,id);
}));

router.delete('/delete-shipPoint/:id?',requestHandler(softDeleteData));

module.exports = router;

