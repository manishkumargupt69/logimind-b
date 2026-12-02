const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const orderTrackingService = require("./orderTracking.service");

/**
 * @swagger
 * components:
 *   schemas:
 *     OrderTracking:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier for order tracking record
 *           example: "6fa1fef8-9a14-44cf-b370-c7956b1a7d5a"
 *         bookingId:
 *           type: string
 *           format: uuid
 *           description: Booking ID associated with the tracking record
 *         bookingNo:
 *           type: string
 *           description: Booking number associated with the tracking
 *           example: "BR-2025-001"
 *         status:
 *           type: string
 *           description: Current order tracking status
 *           example: "CONFIRMED"
 *         source:
 *           type: string
 *           description: Source location or branch
 *         destination:
 *           type: string
 *           description: Destination location or branch
 *         currentLocation:
 *           type: string
 *           description: Current order location
 *         remarks:
 *           type: string
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *     TrackingMilestoneEvent:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: "In Transit"
 *         timeStamp:
 *           type: string
 *           format: date-time
 *           example: "2026-06-01T15:30:00.000Z"
 *     TrackingRouteSegment:
 *       type: object
 *       properties:
 *         sequence:
 *           type: integer
 *           example: 1
 *         fromHub:
 *           type: string
 *           nullable: true
 *           example: "Jaipur Hub"
 *         toHub:
 *           type: string
 *           nullable: true
 *           example: "Kota Hub"
 *         departureTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2026-06-01T12:25:00.000Z"
 *         arrivalTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2026-06-01T16:30:00.000Z"
 *         status:
 *           type: string
 *           example: "Completed"
 *     TrackingRouteTrip:
 *       type: object
 *       properties:
 *         tripNumber:
 *           type: string
 *           example: "TRIP-1001"
 *         driverName:
 *           type: string
 *           nullable: true
 *           example: "Ravi Sharma"
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *           example: "RJ14-GC-9088"
 *         startTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2026-06-01T12:25:00.000Z"
 *         endTime:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2026-06-01T16:30:00.000Z"
 *         startHub:
 *           type: string
 *           nullable: true
 *           example: "Jaipur Hub"
 *         endHub:
 *           type: string
 *           nullable: true
 *           example: "Kota Hub"
 *         segments:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TrackingRouteSegment'
 *     OrderTrackingTimelineResponse:
 *       type: object
 *       properties:
 *         bookingBasicInfo:
 *           type: object
 *           properties:
 *             bookingNumber:
 *               type: string
 *               example: "BK-2026-00423"
 *             customerName:
 *               type: string
 *             consignorName:
 *               type: string
 *             consigneeName:
 *               type: string
 *             totalWeight:
 *               type: string
 *               example: "4120 KG"
 *             totalPackages:
 *               type: string
 *               example: "164"
 *             totalCns:
 *               type: string
 *               example: "3"
 *         bookingMilestoneEvents:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TrackingMilestoneEvent'
 *         cnCards:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               heading:
 *                 type: string
 *                 example: "CN-3001"
 *               basicInfo:
 *                 type: object
 *                 properties:
 *                   cnNumber:
 *                     type: string
 *                     example: "CN-3001"
 *                   customerName:
 *                     type: string
 *                   consignorName:
 *                     type: string
 *                   consigneeName:
 *                     type: string
 *                   packageCount:
 *                     type: string
 *                     example: "58"
 *                   totalWeight:
 *                     type: string
 *                     example: "1480 KG"
 *               milestoneEvents:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/TrackingMilestoneEvent'
 *               routeTrips:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/TrackingRouteTrip'
 *
 * tags:
 *   - name: OrderTracking
 *     description: Order Tracking management APIs
 *
 * /orderTracking/search-orderTracking:
 *   post:
 *     summary: Search Order tracking timeline
 *     description: Returns order tracking timeline by booking number, scoped to the authenticated user's client context.
 *     tags: [OrderTracking]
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
 *             required: [bookingNumber]
 *             properties:
 *               bookingNumber:
 *                 type: string
 *                 example: "BK-2026-00423"
 *     responses:
 *       200:
 *         description: Order tracking timeline details retrieved successfully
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
 *                   example: "Order tracking details retrieved successfully"
 *                 data:
 *                   $ref: '#/components/schemas/OrderTrackingTimelineResponse'
 *       400:
 *         description: Validation error or missing bookingNumber
 *       404:
 *         description: Order tracking details not found
 */

router.all("*", authService.validate);

router.post("/search-orderTracking", requestHandler(async (req) => {
    const companyId = req.user.role !== "Super Admin" ? req.headers.company : req.body?.companyId;
    const clientId = req.user.role !== "Super Admin" ? req.user.clientId : req.body?.clientId;

    return orderTrackingService.getOrderTrackingDetails({
        bookingNumber: req.body?.bookingNumber,
        clientId,
        companyId,
    });
}));

module.exports = router;
