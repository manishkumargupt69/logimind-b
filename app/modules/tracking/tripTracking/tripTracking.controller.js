const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const tripTrackingService = require("./tripTracking.service");

/**
 * @swagger
 * components:
 *   schemas:
 *     TripTracking:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier for trip tracking record
 *           example: "b6b4c9b7-f77e-4a17-b9d7-4a89fc8b734d"
 *         tripId:
 *           type: string
 *           format: uuid
 *           description: Trip ID associated with the tracking record
 *         tripNumber:
 *           type: string
 *           description: Trip number associated with the tracking
 *           example: "TRIP-2025-001"
 *         status:
 *           type: string
 *           description: Current trip tracking status
 *           example: "Released"
 *         source:
 *           type: string
 *         destination:
 *           type: string
 *         currentLocation:
 *           type: string
 *         remarks:
 *           type: string
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *     TripTrackingTimelineResponse:
 *       type: object
 *       properties:
 *         basicInfo:
 *           type: object
 *           properties:
 *             tripNumber:
 *               type: string
 *               example: "TRIP-2025-001"
 *             vehicleNumber:
 *               type: string
 *               example: "HR55AB1234"
 *             driverName:
 *               type: string
 *               example: "Rajesh Kumar"
 *             totalWeight:
 *               type: string
 *               example: "1250.00 KG"
 *             packageCount:
 *               type: string
 *               example: "25"
 *             totalCns:
 *               type: string
 *               example: "3"
 *             depsCount:
 *               type: integer
 *               example: 0
 *             fcaNumbers:
 *               type: array
 *               items:
 *                 type: string
 *             bookingNumbers:
 *               type: array
 *               items:
 *                 type: string
 *             cnNumbers:
 *               type: array
 *               items:
 *                 type: string
 *             routeInfo:
 *               type: string
 *               example: "Delhi -> Mumbai"
 *         milestoneEvents:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 example: "Trip Released"
 *               timeStamp:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-10-27T10:30:00.000Z"
 *
 * tags:
 *   - name: TripTracking
 *     description: Trip Tracking management APIs
 *
 * /tripTracking/search-tripTracking:
 *   post:
 *     summary: Search Trip tracking timeline
 *     description: Returns trip tracking timeline by trip number, scoped to the authenticated user's client context.
 *     tags: [TripTracking]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [tripNumber]
 *             properties:
 *               tripNumber:
 *                 type: string
 *                 example: "TRIP-2025-001"
 *     responses:
 *       200:
 *         description: Trip tracking details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "Trip tracking details retrieved successfully"
 *                 data:
 *                   $ref: '#/components/schemas/TripTrackingTimelineResponse'
 *       400:
 *         description: Validation error or missing tripNumber
 *       404:
 *         description: Trip tracking details not found
 *
 * /tripTracking/details-tripTracking/{id}:
 *   post:
 *     summary: Get Trip Tracking details by ID or Trip Number
 *     description: Returns trip tracking timeline by trip ID (UUID) or trip number, scoped to the authenticated user's client context.
 *     tags: [TripTracking]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Trip ID (UUID) or Trip Number
 *         schema:
 *           type: string
 *           example: "TRIP-2025-001"
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               tripNumber:
 *                 type: string
 *                 example: "TRIP-2025-001"
 *     responses:
 *       200:
 *         description: Trip tracking timeline details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "Trip tracking details retrieved successfully"
 *                 data:
 *                   $ref: '#/components/schemas/TripTrackingTimelineResponse'
 *       400:
 *         description: Validation error or missing tripNumber
 *       404:
 *         description: Trip tracking details not found
 */

router.all("*", authService.validate);

router.post("/search-tripTracking", requestHandler(async (req) => {
    const companyId = req.user.role !== "Super Admin" ? req.headers.company : req.body?.companyId;
    const clientId = req.user.role !== "Super Admin" ? req.user.clientId : req.body?.clientId;

    return tripTrackingService.getTripTrackingDetails({
        tripNumber: req.body?.tripNumber,
        clientId,
        companyId,
    });
}));

router.post("/details-tripTracking/:id", requestHandler(async (req) => {
    const companyId = req.user.role !== "Super Admin" ? req.headers.company : req.body?.companyId;
    const clientId = req.user.role !== "Super Admin" ? req.user.clientId : req.body?.clientId;
    const tripIdentifier = req.body?.tripNumber || req.params?.id;

    return tripTrackingService.getTripTrackingDetails({
        tripNumber: tripIdentifier,
        tripId: req.params?.id,
        clientId,
        companyId,
    });
}));

module.exports = router;
