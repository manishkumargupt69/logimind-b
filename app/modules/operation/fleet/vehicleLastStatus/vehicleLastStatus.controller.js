const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: 'GPS_Vehicle_Current_Status' });

/**
 * @swagger
 * components:
 *   schemas:
 *     GpsVehicleStatusBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         vehicleNumber:
 *           type: string
 *         vehicleCode:
 *           type: string
 *         vehicleType:
 *           type: string
 *         segment:
 *           type: string
 *         fleetTraffic:
 *           type: string
 *         gpsProvider:
 *           type: string
 *         vehicleStatus:
 *           type: string
 *         ownershipType:
 *           type: string
 *           enum: [OWNED, HIRED, LEASED]
 *         tripId:
 *           type: string
 *         tripNumber:
 *           type: string
 *         tripSheetNumber:
 *           type: string
 *         tripSource:
 *           type: string
 *         tripDest:
 *           type: string
 *         tripStatus:
 *           type: string
 *         driverName:
 *           type: string
 *         driverContact:
 *           type: string
 *         lat:
 *           type: number
 *           format: float
 *         lng:
 *           type: number
 *           format: float
 *         speed:
 *           type: number
 *           format: float
 *         address:
 *           type: string
 *         city:
 *           type: string
 *         gpsStatus:
 *           type: string
 *         mainPower:
 *           type: boolean
 *         odometer:
 *           type: integer
 *         trackingTime:
 *           type: string
 *           format: date-time
 *         createdTime:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         clientId: 1001
 *         vehicleId: "v1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         vehicleNumber: "HR55AB1234"
 *         vehicleCode: "VH001"
 *         vehicleType: "Truck"
 *         segment: "Heavy"
 *         fleetTraffic: "Interstate"
 *         gpsProvider: "TrackPoint"
 *         vehicleStatus: "Running"
 *         ownershipType: "OWNED"
 *         tripId: "t1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         tripNumber: "TRP-2025-001"
 *         tripSheetNumber: "TS-001"
 *         tripSource: "Delhi"
 *         tripDest: "Mumbai"
 *         tripStatus: "In Transit"
 *         driverName: "Ramesh Kumar"
 *         driverContact: "9876543210"
 *         lat: 28.6139
 *         lng: 77.2090
 *         speed: 65.5
 *         address: "NH-48, Gurugram"
 *         city: "Gurugram"
 *         gpsStatus: "Active"
 *         mainPower: true
 *         odometer: 45230
 *         trackingTime: "2025-06-26T10:30:00Z"
 *         createdTime: "2025-01-01T00:00:00Z"
 *         updatedAt: "2025-06-26T10:30:00Z"
 */

/**
 * @swagger
 * tags:
 *   name: Vehicle Last Status
 *   description: GPS Vehicle Last Status management
 */

/**
 * @swagger
 * paths:
 *   /gpsVehicleStatus/search-vehicleLastStatus:
 *     post:
 *       summary: Get all GPS vehicle last statuses with pagination, filter and search
 *       tags: [Vehicle Last Status]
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
 *                   example: updatedAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   example:
 *                     vehicleNumber: "HR55AB1234"
 *                 filters:
 *                   type: object
 *                   example:
 *                     vehicleStatus: "Running"
 *                     mainPower: true
 *                     trackingTime: ["2025-01-01", "2025-06-30"]
 *       responses:
 *         200:
 *           description: List of GPS vehicle statuses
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
 *                       $ref: '#/components/schemas/GpsVehicleStatusBase'
 *                   pagination:
 *                     type: object
 *                     properties:
 *                       total:
 *                         type: integer
 *                       page:
 *                         type: integer
 *                       limit:
 *                         type: integer
 *                       totalPages:
 *                         type: integer
 *
 *   /gpsVehicleStatus/details-vehicleLastStatus/{id}:
 *     post:
 *       summary: Get GPS vehicle last status by ID
 *       tags: [Vehicle Last Status]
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
 *             format: uuid
 *           description: GPS Vehicle Status record ID
 *       responses:
 *         200:
 *           description: GPS vehicle status details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/GpsVehicleStatusBase'
 *         404:
 *           description: Record not found
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: error
 *                   message:
 *                     type: string
 *                     example: Vehicle Last Status record not found
 */

router.all('*', authService.validate);

router.post('/search-vehicleLastStatus', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-vehicleLastStatus/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;