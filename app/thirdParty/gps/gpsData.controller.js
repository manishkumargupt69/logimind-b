const router = require('express').Router();
const {requestHandler} = require("../../shared/http/reqHandler");
const authService = require("../../auth/auth.service");

const {fetchAllData} = require("../../shared/helpers/masterCreator")({table:'GPSData'})

/**
 * @swagger
 * tags:
 *   - name: GPSData
 *     description: GPS tracking and telemetry data
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     GPSData:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: 3b7a9c21-5d62-4a87-9c1a-8e9f7b4e1234
 *         externalId:
 *           type: integer
 *           nullable: true
 *           example: 100234
 *         city:
 *           type: string
 *           nullable: true
 *           example: Bangalore
 *         speed:
 *           type: number
 *           format: float
 *           nullable: true
 *           example: 62.5
 *         tripId:
 *           type: string
 *           nullable: true
 *           example: TRIP-2025-001
 *         address:
 *           type: string
 *           nullable: true
 *           example: Hosur Road, Bangalore
 *         battery:
 *           type: integer
 *           nullable: true
 *           example: 78
 *         pincode:
 *           type: string
 *           nullable: true
 *           example: "560068"
 *         latitude:
 *           type: number
 *           format: float
 *           nullable: true
 *           example: 12.9352
 *         longitude:
 *           type: number
 *           format: float
 *           nullable: true
 *           example: 77.6245
 *         odometer:
 *           type: integer
 *           nullable: true
 *           example: 125430
 *         mainPower:
 *           type: boolean
 *           nullable: true
 *           example: true
 *         satellite:
 *           type: integer
 *           nullable: true
 *           example: 8
 *         documentNo:
 *           type: string
 *           nullable: true
 *           example: INV-10234
 *         createdDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: 2025-01-15T10:20:30Z
 *         yesterdayKm:
 *           type: integer
 *           nullable: true
 *           example: 320
 *         trackingTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: 2025-01-15T10:19:00Z
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *           example: KA01AB1234
 *         vehicleStatus:
 *           type: string
 *           nullable: true
 *           example: MOVING
 *         signalStrength:
 *           type: integer
 *           nullable: true
 *           example: 4
 *         statusProvider:
 *           type: string
 *           nullable: true
 *           example: GPS_PROVIDER_X
 *         distanceCovered:
 *           type: string
 *           nullable: true
 *           example: 245 km
 *         distanceRemaining:
 *           type: string
 *           nullable: true
 *           example: 120 km
 */

/**
 * @swagger
 * paths:
 *   /gpsData/search-gpsData:
 *     post:
 *       summary: Search GPS tracking data
 *       tags: [GPSData]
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
 *                   example: trackingTime
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     vehicleNumber: KA01
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     city: Bangalore
 *                     vehicleStatus: MOVING
 *                     trackingTime:
 *                       - "2025-01-01T00:00:00Z"
 *                       - "2025-01-31T23:59:59Z"
 *       responses:
 *         200:
 *           description: GPS data fetched successfully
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
 *                       $ref: '#/components/schemas/GPSData'
 *         401:
 *           description: Unauthorized
 */

/**
 * @swagger
 * paths:
 *   /gpsData/search-point-of-interest:
 *     post:
 *       summary: Search GPS location analysis data
 *       tags: [GPSData]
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
 *                   example: locationId
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     address: Bangalore
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     totalVehicles: 10
 *       responses:
 *         200:
 *           description: Location analysis data fetched successfully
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
 *                       type: object
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-gpsData' ,  (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.filters  = req.body.filters || {};

    // ── vehicleNumber: convert contains → startsWith so B-tree index is usable ──
    // LIKE '%MH04MR0592%' cannot use the index; LIKE 'MH04MR0592%' can.
    if (req.body.filters.vehicleNumber?.contains !== undefined) {
        req.body.filters.vehicleNumber = {
            startsWith: req.body.filters.vehicleNumber.contains,
            mode: 'insensitive',
        };
    }

    // ── Force sort by trackingTime to use composite index (vehicleNumber, trackingTime) ──
    // createdAt sort requires a separate full sort; trackingTime has a dedicated index.
    if (!req.body.sortBy || req.body.sortBy === 'createdAt') {
        req.body.sortBy    = 'trackingTime';
        req.body.sortOrder = req.body.sortOrder || 'desc';
    }

    // ── Default date window: last 7 days unless caller provides a trackingTime filter ──
    // Without a time cap the table scan covers millions of rows.
    if (!req.body.filters.trackingTime && !req.body.filters.createdAt) {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        req.body.filters.trackingTime = { gte: sevenDaysAgo.toISOString() };
    }

    // ── global search.name: limit to meaningful fields only (avoid full-table OR scan) ──
    if (req.body.search?.name) {
        const keyword = req.body.search.name;
        delete req.body.search.name;
        req.body._rawWhere = req.body._rawWhere || {};
        req.body._rawWhere.OR = [
            { vehicleNumber: { startsWith: keyword, mode: 'insensitive' } },
            { address:       { contains:   keyword, mode: 'insensitive' } },
            { documentNo:    { contains:   keyword, mode: 'insensitive' } },
            { city:          { contains:   keyword, mode: 'insensitive' } },
        ];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

const {fetchAllData: fetchAllLocationAnalysis} = require("../../shared/helpers/masterCreator")({table:'GPSData_Location_Analysis'});

router.post('/search-point-of-interest', (req, res, next) => {
    return requestHandler(fetchAllLocationAnalysis)(req, res, next);
});

module.exports = router;

