const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const cnTrackingService = require("./cnTracking.service");

/**
 * @swagger
 * components:
 *   schemas:
 *     CNTrackingResponse:
 *       type: object
 *       properties:
 *         cn:
 *           type: object
 *           properties:
 *             cnNumber:
 *               type: string
 *               example: "CN02090001T-S1"
 *             cnType:
 *               type: string
 *               example: "HHG"
 *             status:
 *               type: string
 *               example: "In Transit"
 *             customer:
 *               type: string
 *               example: "AMAZON PAPYRUS CHEMICALS PVT. LTD."
 *             customerCode:
 *               type: string
 *               example: "C6774"
 *             bookingDate:
 *               type: string
 *               example: "03 Sep 2026, 01:14 PM"
 *             service:
 *               type: string
 *               example: "PTL Transportation"
 *         route:
 *           type: object
 *           properties:
 *             bookingBranch:
 *               type: object
 *               properties:
 *                 name:
 *                   type: string
 *                   example: "Delhi"
 *                 type:
 *                   type: string
 *                   example: "Booking Branch"
 *             currentLocation:
 *               type: object
 *               properties:
 *                 name:
 *                   type: string
 *                   example: "Jaipur Hub"
 *                 type:
 *                   type: string
 *                   example: "Transit Hub"
 *             destinationBranch:
 *               type: object
 *               properties:
 *                 name:
 *                   type: string
 *                   example: "Mumbai"
 *                 type:
 *                   type: string
 *                   example: "Delivery Branch"
 *             totalDistance:
 *               type: string
 *               example: "1,420 KM"
 *             journeyProgress:
 *               type: number
 *               example: 68
 *             progressLabel:
 *               type: string
 *               example: "68% of route completed"
 *         shipment:
 *           type: object
 *           properties:
 *             totalPackages:
 *               type: integer
 *               example: 2
 *             totalWeight:
 *               type: number
 *               example: 0.6
 *             weightUom:
 *               type: string
 *               example: "KG"
 *             totalVolume:
 *               type: number
 *               example: 24
 *             articleCount:
 *               type: integer
 *               example: 2
 *         delivery:
 *           type: object
 *           properties:
 *             rdd:
 *               type: string
 *               example: "08 Sep 2026, 12:36 PM"
 *             edd:
 *               type: string
 *               example: "08 Sep 2026, 12:36 PM"
 *             podStatus:
 *               type: string
 *               example: "Pending"
 *         currentMovement:
 *           type: object
 *           properties:
 *             tripNumber:
 *               type: string
 *               example: "TRP-1021"
 *             status:
 *               type: string
 *               example: "In Transit"
 *             vehicle:
 *               type: object
 *               properties:
 *                 number:
 *                   type: string
 *                   example: "HR55AB1234"
 *                 type:
 *                   type: string
 *                   example: "Truck"
 *             deliveryExecutive:
 *               type: object
 *               properties:
 *                 name:
 *                   type: string
 *                   example: "Rajesh Kumar"
 *                 contact:
 *                   type: string
 *                   example: "+91 9876543210"
 *             currentLocation:
 *               type: string
 *               example: "Delhi Hub"
 *             nextDestination:
 *               type: string
 *               example: "New Delhi GPO"
 *             eta:
 *               type: string
 *               example: "04 Sep 2026, 10:30 AM"
 *             lastUpdated:
 *               type: string
 *               example: "04 Sep 2026, 02:15 AM"
 *         journey:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               title:
 *                 type: string
 *               location:
 *                 type: string
 *               dateTime:
 *                 type: string
 *                 nullable: true
 *               status:
 *                 type: string
 *               description:
 *                 type: string
 *         articles:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               articleNumber:
 *                 type: string
 *               description:
 *                 type: string
 *               articleCategory:
 *                 type: string
 *               quantity:
 *                 type: number
 *               unitPrice:
 *                 type: number
 *                 nullable: true
 *               totalPrice:
 *                 type: number
 *                 nullable: true
 *         documents:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               name:
 *                 type: string
 *               type:
 *                 type: string
 *               documentNumber:
 *                 type: string
 *               status:
 *                 type: string
 *               date:
 *                 type: string
 *         support:
 *           type: object
 *           properties:
 *             contactName:
 *               type: string
 *             phone:
 *               type: string
 *             email:
 *               type: string
 *         lastUpdated:
 *           type: string
 *           example: "05 Sep 2026, 10:42 AM"
 *
 * tags:
 *   - name: CNTracking
 *     description: CN Tracking management APIs
 *
 * /cnTracking/search-cnTracking:
 *   post:
 *     summary: Search CN tracking
 *     description: Returns CN tracking details by CN number matching the requested response schema, scoped to the authenticated user's client context.
 *     tags: [CNTracking]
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
 *             required: [cnNumber]
 *             properties:
 *               cnNumber:
 *                 type: string
 *                 example: "CN02090001T-S1"
 *     responses:
 *       200:
 *         description: CN tracking details retrieved successfully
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
 *                   example: "CN tracking details retrieved successfully"
 *                 data:
 *                   $ref: '#/components/schemas/CNTrackingResponse'
 *       400:
 *         description: Validation error or missing cnNumber
 *       404:
 *         description: CN tracking details not found
 */

router.all("*", authService.validate);

router.post("/search-cnTracking", requestHandler(async (req) => {
    const companyId = req.user.role !== "Super Admin" ? req.headers.company : req.body?.companyId;
    const clientId = req.user.role !== "Super Admin" ? req.user.clientId : req.body?.clientId;

    return cnTrackingService.getCnTrackingDetails({
        cnNumber: req.body?.cnNumber,
        clientId,
        companyId,
    });
}));

module.exports = router;
