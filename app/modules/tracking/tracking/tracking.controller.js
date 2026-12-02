const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const trackingService = require("./tracking.service");

/**
 * @swagger
 * tags:
 *   - name: Tracking
 *     description: Tracking APIs for Consignment Note (CN), Order / Booking, and Fleet Trip
 */

/**
 * @swagger
 * /tracking/track:
 *   post:
 *     summary: Get tracking details and event timeline for any CN, Order, or Trip
 *     tags: [Tracking]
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
 *             required:
 *               - trackingNumber
 *             properties:
 *               trackingNumber:
 *                 type: string
 *                 description: Consignment number, Booking number, or Trip number
 *                 example: "CN02090001T-S1"
 *               type:
 *                 type: string
 *                 enum: [AUTO, CN, ORDER, TRIP]
 *                 default: AUTO
 *                 description: Type of tracking number (or AUTO to detect automatically)
 *                 example: "AUTO"
 *     responses:
 *       200:
 *         description: Tracking details with chronological milestone timeline
 *       400:
 *         description: Validation error or missing tracking number
 *       404:
 *         description: Tracking number not found
 */
router.post(
    "/track",
    authService.validate,
    requestHandler(async (req) => {
        const trackingNumber = req.body.trackingNumber || req.body.number || req.body.id;
        const type = req.body.type || "AUTO";
        const clientId = req.user?.clientId || req.body.clientId;
        const companyId = req.headers["x-company-id"] || req.user?.companyId || req.body.companyId;

        const result = await trackingService.track({
            trackingNumber,
            type,
            clientId,
            companyId,
        });

        return {
            message: "Tracking details retrieved successfully",
            data: result,
        };
    })
);

/**
 * @swagger
 * /tracking/track/{trackingNumber}:
 *   get:
 *     summary: Quick GET tracking details by number
 *     tags: [Tracking]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: trackingNumber
 *         required: true
 *         schema:
 *           type: string
 *         description: Consignment number, Booking number, or Trip number
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [AUTO, CN, ORDER, TRIP]
 *         description: Tracking type (defaults to AUTO)
 *     responses:
 *       200:
 *         description: Tracking details with chronological milestone timeline
 *       404:
 *         description: Tracking number not found
 */
router.get(
    "/track/:trackingNumber",
    authService.validate,
    requestHandler(async (req) => {
        const trackingNumber = req.params.trackingNumber;
        const type = req.query.type || "AUTO";
        const clientId = req.user?.clientId;
        const companyId = req.headers["x-company-id"] || req.user?.companyId;

        const result = await trackingService.track({
            trackingNumber,
            type,
            clientId,
            companyId,
        });

        return {
            message: "Tracking details retrieved successfully",
            data: result,
        };
    })
);

module.exports = router;
