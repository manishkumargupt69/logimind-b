const router          = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService     = require("../../../auth/auth.service");
const trackingService = require("./tracking.service");

/**
 * @swagger
 * tags:
 *   name: GPS Tracking
 *   description: Vehicle live tracking and history APIs
 *
 * @swagger
 * /tracking/live-path/{vehicleNumber}:
 *   get:
 *     summary: Get live trip path for a vehicle (10-minute interval)
 *     description: Returns start point lat/lng, current point lat/lng, and path points between them spaced by at least 10 minutes for an active live trip.
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - in: path
 *         name: vehicleNumber
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Live trip path retrieved successfully
 *       404:
 *         description: Vehicle or active live trip not found
 *
 * @swagger
 * /tracking/live:
 *   get:
 *     summary: Get live status of all vehicles
 *     description: >
 *       Single table query — returns all vehicles with GPS status, trip info, and summary counts.
 *       Filters by vehicleNumber, segment, fleetTraffic, gpsStatus, vehicleStatus.
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - in: query
 *         name: vehicleNumber
 *         schema: { type: string }
 *         description: Partial vehicle number search
 *       - in: query
 *         name: segment
 *         schema: { type: string }
 *         description: Segment name (e.g. MSIL-OWN)
 *       - in: query
 *         name: fleetTraffic
 *         schema: { type: string }
 *       - in: query
 *         name: gpsStatus
 *         schema:
 *           type: string
 *           enum: [Running, Stopped, Idle]
 *         description: Filter by GPS running status
 *       - in: query
 *         name: vehicleStatus
 *         schema: { type: string }
 *         description: Vehicle master status (e.g. Active)
 *     responses:
 *       200:
 *         description: Live tracking data
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message: { type: string, example: "Live tracking" }
 *                 data:
 *                   type: object
 *                   properties:
 *                     summary:
 *                       type: object
 *                       properties:
 *                         total:      { type: integer, example: 3172 }
 *                         withGPS:    { type: integer, example: 2462 }
 *                         withoutGPS: { type: integer, example: 710 }
 *                         running:    { type: integer, example: 1214 }
 *                         stopped:    { type: integer, example: 1289 }
 *                         idle:       { type: integer, example: 353 }
 *                         offline:    { type: integer, example: 606 }
 *                     vehicles:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           vehicleId:     { type: string }
 *                           vehicleNumber: { type: string, example: "MH04JU5257" }
 *                           vehicleCode:   { type: string }
 *                           vehicleType:   { type: string }
 *                           segment:       { type: string }
 *                           fleetTraffic:  { type: string }
 *                           vehicleStatus: { type: string }
 *                           ownershipType: { type: string }
 *                           gpsProvider:   { type: string, example: "Axestrack" }
 *                           trip:
 *                             type: object
 *                             nullable: true
 *                             properties:
 *                               tripId:        { type: string }
 *                               tripNumber:    { type: string }
 *                               source:        { type: string }
 *                               destination:   { type: string }
 *                               status:        { type: string }
 *                               driverName:    { type: string }
 *                               driverContact: { type: string }
 *                           gps:
 *                             type: object
 *                             nullable: true
 *                             properties:
 *                               lat:          { type: number }
 *                               lng:          { type: number }
 *                               speed:        { type: number }
 *                               address:      { type: string }
 *                               city:         { type: string }
 *                               status:       { type: string, enum: [Running, Stopped, Idle] }
 *                               mainPower:    { type: boolean }
 *                               odometer:     { type: integer }
 *                               trackingTime: { type: string, format: date-time }
 *                               isOnline:     { type: boolean }
 *
 * @swagger
 * /tracking/vehicle/{vehicleNumber}:
 *   get:
 *     summary: Get single vehicle detail with current GPS and trip
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - in: path
 *         name: vehicleNumber
 *         required: true
 *         schema: { type: string }
 *         example: "MH04JU5257"
 *     responses:
 *       200:
 *         description: Vehicle detail with GPS
 *       404:
 *         description: Vehicle not found
 *
 * @swagger
 * /tracking/history/{vehicleNumber}:
 *   get:
 *     summary: Get vehicle movement history for a date range
 *     description: >
 *       Returns route coordinates, movements, stoppages, and summary
 *       (running time, stopped time, total distance) from GPSData table.
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - in: path
 *         name: vehicleNumber
 *         required: true
 *         schema: { type: string }
 *         example: "MH04JU5257"
 *       - in: query
 *         name: startDate
 *         required: true
 *         schema: { type: string, format: date-time }
 *         example: "2026-03-19T00:00:00Z"
 *       - in: query
 *         name: endDate
 *         required: true
 *         schema: { type: string, format: date-time }
 *         example: "2026-03-19T23:59:59Z"
 *     responses:
 *       200:
 *         description: History data
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     summary:
 *                       type: object
 *                       properties:
 *                         totalDistanceKm: { type: number, example: 113.9 }
 *                         runningTime:     { type: string, example: "3h 18m" }
 *                         stoppedTime:     { type: string, example: "20h 41m" }
 *                         idleTime:        { type: string, example: "0h 1m" }
 *                         totalPoints:     { type: integer }
 *                     route:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           lat:   { type: number }
 *                           lng:   { type: number }
 *                           speed: { type: number }
 *                           time:  { type: string, format: date-time }
 *                     movements:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           status:       { type: string, example: "Running" }
 *                           startTime:    { type: string, format: date-time }
 *                           endTime:      { type: string, format: date-time }
 *                           startAddress: { type: string }
 *                           endAddress:   { type: string }
 *                           distanceKm:   { type: number }
 *                           duration:     { type: string, example: "1h 23m" }
 *                     stoppages:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           status:       { type: string, example: "Stopped" }
 *                           startTime:    { type: string, format: date-time }
 *                           endTime:      { type: string, format: date-time }
 *                           startAddress: { type: string }
 *                           endAddress:   { type: string }
 *                           duration:     { type: string, example: "2h 58m" }
 *
 * @swagger
 * /tracking/trip/{tripId}:
 *   get:
 *     summary: Get tracking history for a specific trip
 *     description: >
 *       Uses trip start/end dates by default.
 *       User can override with custom date range via query params.
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - in: path
 *         name: tripId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: startDate
 *         schema: { type: string, format: date-time }
 *         description: Override trip start date
 *       - in: query
 *         name: endDate
 *         schema: { type: string, format: date-time }
 *         description: Override trip end date
 *     responses:
 *       200:
 *         description: Trip tracking history with trip info + route + movements + stoppages
 *       404:
 *         description: Trip not found
 *
 * @swagger
 * /tracking/playback:
 *   post:
 *     summary: Get vehicle playback history for map animation
 *     description: >
 *       Returns comprehensive playback details including summary (total distance,
 *       running/stopped/idle duration, max/avg speed, start/end locations),
 *       route coordinates array (with lat, lng, speed, address, odometer), movements,
 *       and stoppages.
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fromDate
 *               - toDate
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 example: "1"
 *               vehicleNo:
 *                 type: string
 *                 example: "WB03C4589"
 *               fromDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-10-13T05:48:00.000Z"
 *               toDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-10-14T05:48:00.000Z"
 *     responses:
 *       200:
 *         description: Playback history data
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status: { type: string, example: "success" }
 *                 message: { type: string, example: "Playback data retrieved successfully" }
 *                 data:
 *                   type: object
 *                   properties:
 *                     vehicleId: { type: string, example: "1" }
 *                     vehicleNo: { type: string, example: "WB03C4589" }
 *                     fromDate: { type: string, format: date-time }
 *                     toDate: { type: string, format: date-time }
 *                     summary:
 *                       type: object
 *                       properties:
 *                         totalDistanceKm: { type: number, example: 113.9 }
 *                         runningTime: { type: string, example: "3h 18m" }
 *                         stoppedTime: { type: string, example: "20h 41m" }
 *                         idleTime: { type: string, example: "0h 1m" }
 *                         maxSpeed: { type: number, example: 72.5 }
 *                         avgSpeed: { type: number, example: 34.3 }
 *                         totalPoints: { type: integer, example: 120 }
 *                         startLocation:
 *                           type: object
 *                           properties:
 *                             lat: { type: number }
 *                             lng: { type: number }
 *                             address: { type: string }
 *                             time: { type: string, format: date-time }
 *                         endLocation:
 *                           type: object
 *                           properties:
 *                             lat: { type: number }
 *                             lng: { type: number }
 *                             address: { type: string }
 *                             time: { type: string, format: date-time }
 *                         startTime: { type: string, format: date-time }
 *                         endTime: { type: string, format: date-time }
 *                     route:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           lat: { type: number }
 *                           lng: { type: number }
 *                           speed: { type: number }
 *                           time: { type: string, format: date-time }
 *                           address: { type: string }
 *                           odometer: { type: integer }
 *                     movements:
 *                       type: array
 *                       items:
 *                         type: object
 *                     stoppages:
 *                       type: array
 *                       items:
 *                         type: object
 *       400:
 *         description: Validation error
 *       404:
 *         description: Vehicle not found
 *
 * @swagger
 * /tracking/playback-detail:
 *   post:
 *     summary: Get vehicle journey details (movements, stoppages, alerts) for playback
 *     description: >
 *       Returns chronological timeline items (movements, stoppages, overspeed/GPS offline alerts)
 *       and summary counts for a vehicle in a specified date range.
 *     tags: [GPS Tracking]
 *     security:
 *       - TokenAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fromDate
 *               - toDate
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 example: "1"
 *               vehicleNo:
 *                 type: string
 *                 example: "WB03C4589"
 *               fromDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-10-13T05:48:00.000Z"
 *               toDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-10-14T05:48:00.000Z"
 *     responses:
 *       200:
 *         description: Journey details fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status: { type: string, example: "success" }
 *                 message: { type: string, example: "Journey details fetched successfully" }
 *                 data:
 *                   type: object
 *                   properties:
 *                     vehicleId: { type: string, example: "1" }
 *                     vehicleNo: { type: string, example: "WB03C4589" }
 *                     fromDate: { type: string, format: date-time }
 *                     toDate: { type: string, format: date-time }
 *                     summary:
 *                       type: object
 *                       properties:
 *                         runningTime: { type: string, example: "3h 18m" }
 *                         stoppedTime: { type: string, example: "20h 41m" }
 *                         totalDistance: { type: string, example: "113.9 KM" }
 *                         alertCount: { type: integer, example: 2 }
 *                         movementCount: { type: integer, example: 2 }
 *                         stoppageCount: { type: integer, example: 1 }
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id: { type: integer, example: 1 }
 *                           type: { type: string, enum: [movement, stoppage, alert], example: "movement" }
 *                           title: { type: string, example: "Ran for 1 Hour 23 Mins" }
 *                           subtitle: { type: string, example: "Dhulagori Truck Terminal to Kona Expressway" }
 *                           timestamp: { type: string, example: "13-Oct-2026 06:10 AM" }
 *                           duration: { type: string, example: "1h 23m" }
 *                           distance: { type: string, example: "55 KM" }
 *                           location: { type: string, example: "National Highway 6, Dhulagori, Howrah" }
 *       400:
 *         description: Validation error
 *       404:
 *         description: Vehicle not found
 */

router.all("*", authService.validate);

router.get("/live", requestHandler(async (req) => {
    return trackingService.getLive({
        clientId: req.user.clientId,
        filters:  req.query
    });
}));

router.get("/live-path/:vehicleNumber", requestHandler(async (req) => {
    return trackingService.getLiveTripPath({
        clientId: req.user.clientId,
        vehicleNumber: req.params.vehicleNumber,
    });
}));

router.get("/vehicle/:vehicleNumber", requestHandler(async (req) => {
    return trackingService.getVehicleDetail({
        vehicleNumber: req.params.vehicleNumber,
        clientId:      req.user.clientId
    });
}));

router.get("/history/:vehicleNumber", requestHandler(async (req) => {
    return trackingService.getHistory({
        clientId:      req.user.clientId,
        vehicleNumber: req.params.vehicleNumber,
        startDate:     req.query.startDate,
        endDate:       req.query.endDate
    });
}));

router.get("/trip/:tripId", requestHandler(async (req) => {
    return trackingService.getTripTracking({
        clientId:  req.user.clientId,
        tripId:    req.params.tripId,
        startDate: req.query.startDate,
        endDate:   req.query.endDate
    });
}));

router.post("/playback", requestHandler(async (req) => {
    return trackingService.getPlayback({
        clientId: req.user.clientId,
        payload:  req.body,
    });
}));

router.post("/playback-detail", requestHandler(async (req) => {
    return trackingService.getPlaybackDetail({
        clientId: req.user.clientId,
        payload:  req.body,
    });
}));

module.exports = router;


