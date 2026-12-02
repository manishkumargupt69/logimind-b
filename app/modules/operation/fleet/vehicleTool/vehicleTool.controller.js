const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const vehicleToolService = require("./vehicleTool.service");

const {
    fetchAllData,
    fetchById,
    deleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "FLT_Vehicle_Tool" });

/**
 * @swagger
 * tags:
 *   name: VehicleTool
 *   description: Vehicle tools & equipment tracking and JobSheet verification history APIs
 *
 * components:
 *   schemas:
 *     ToolVerificationItem:
 *       type: object
 *       required:
 *         - itemId
 *         - isVerified
 *         - verificationStatus
 *       properties:
 *         itemId:
 *           type: string
 *           format: uuid
 *           example: "03cdfe57-e016-499f-83ea-d82040341077"
 *         serialNo:
 *           type: string
 *           example: "SN-987654"
 *         currentQty:
 *           type: number
 *           description: Quantity entered by user during verification
 *           example: 2
 *         quantity:
 *           type: number
 *           example: 2
 *         isVerified:
 *           type: boolean
 *           example: true
 *         verificationStatus:
 *           type: string
 *           enum: [Present, Missing, Damaged, Replaced]
 *           example: "Present"
 *
 *     VerifyToolsPayload:
 *       type: object
 *       required:
 *         - jobSheetId
 *         - vehicleId
 *         - verifications
 *       properties:
 *         jobSheetId:
 *           type: string
 *           format: uuid
 *           example: "5c66829a-8ecb-4f6f-b3ac-d20dc94cc88c"
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           example: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         verifications:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ToolVerificationItem'
 *       example:
 *         jobSheetId: "5c66829a-8ecb-4f6f-b3ac-d20dc94cc88c"
 *         vehicleId: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         verifications:
 *           - itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             isVerified: true
 *             verificationStatus: "Present"
 */

router.all("*", authService.validate);

/**
 * @swagger
 * /vehicleTool/search-vehicle-tools:
 *   post:
 *     summary: Search vehicle tools
 *     tags: [VehicleTool]
 *     responses:
 *       200:
 *         description: List of vehicle tools
 */
router.post("/search-vehicle-tools", (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        req.body.clientId = req.user?.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

/**
 * @swagger
 * /vehicleTool/details-vehicle-tool/{id}:
 *   post:
 *     summary: Get vehicle tool by ID
 *     tags: [VehicleTool]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Vehicle tool details
 */
router.post("/details-vehicle-tool/:id", (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        req.body.clientId = req.user?.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchById)(req, res, next);
});

/**
 * @swagger
 * /vehicleTool/delete-vehicle-tool/{id}:
 *   delete:
 *     summary: Delete a vehicle tool
 *     tags: [VehicleTool]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Deleted successfully
 */
router.delete("/delete-vehicle-tool/:id?", requestHandler(deleteData));

/**
 * @swagger
 * /vehicleTool/tools-by-vehicle-number:
 *   post:
 *     summary: Get all tools information for a vehicle by vehicle number
 *     description: Accepts vehicle number (e.g. DL01AB1234) in request body and returns vehicle information along with all issued/tracked tools (with item details, group, subgroup, quantity, serial numbers, and verification status)
 *     tags: [VehicleTool]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleNumber
 *             properties:
 *               vehicleNumber:
 *                 type: string
 *                 example: "DL01AB1234"
 *               status:
 *                 type: string
 *                 description: "Optional filter by status (e.g. Active, Missing, Damaged, Replaced, Returned)"
 *                 example: "Active"
 *     responses:
 *       200:
 *         description: Vehicle details and all tools fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Vehicle tools fetched successfully"
 *                 data:
 *                   type: object
 *                   properties:
 *                     vehicle:
 *                       type: object
 *                       properties:
 *                         id:
 *                           type: string
 *                         vehicleNumber:
 *                           type: string
 *                         ownershipType:
 *                           type: string
 *                         vehicleType:
 *                           type: string
 *                         make:
 *                           type: string
 *                         model:
 *                           type: string
 *                     tools:
 *                       type: array
 *                       items:
 *                         type: object
 *                     totalCount:
 *                       type: integer
 */
const getToolsByVehicleNumberHandler = async (req) => {
    const { body } = req;
    body.clientId = req.user?.role === "Super Admin" && body.clientId !== undefined
        ? body.clientId
        : (req.user?.clientId ?? body.clientId);
    body.companyId = req.headers["company"] ?? body.companyId ?? req.user?.companyId;
    return vehicleToolService.getToolsByVehicleNumber(body);
};

router.post("/tools-by-vehicle-number", requestHandler(getToolsByVehicleNumberHandler));
router.post("/by-vehicle-number", requestHandler(getToolsByVehicleNumberHandler));

/**
 * @swagger
 * /vehicleTool/active-tools-by-vehicle:
 *   post:
 *     summary: Load active tools for a vehicle (called when opening/creating JobSheet)
 *     tags: [VehicleTool]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 format: uuid
 *               vehicleNumber:
 *                 type: string
 *                 example: "DL01AB1234"
 *     responses:
 *       200:
 *         description: List of active tools issued to this vehicle
 */
router.post("/active-tools-by-vehicle", requestHandler(async (req) => {
    const { body } = req;
    body.clientId = req.user?.role === "Super Admin" && body.clientId !== undefined
        ? body.clientId
        : (req.user?.clientId ?? body.clientId);
    body.companyId = req.headers["company"] ?? body.companyId ?? req.user?.companyId;
    return vehicleToolService.getActiveToolsByVehicle(body);
}));

/**
 * @swagger
 * /vehicleTool/verify-tools:
 *   post:
 *     summary: Verify tools during JobSheet inspection
 *     tags: [VehicleTool]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VerifyToolsPayload'
 *     responses:
 *       200:
 *         description: Verification saved successfully
 */
router.post("/verify-tools", requestHandler(async (req) => {
    const { body } = req;
    body.clientId = req.user?.clientId ?? body.clientId;
    body.companyId = req.headers["company"] ?? body.companyId ?? req.user?.companyId;
    return vehicleToolService.verifyTools(body, req.user);
}));

/**
 * @swagger
 * /vehicleTool/verification-history:
 *   post:
 *     summary: Get tool verification history (track when an item became lost or damaged)
 *     tags: [VehicleTool]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               vehicleId:
 *                 type: string
 *                 format: uuid
 *               vehicleToolId:
 *                 type: string
 *                 format: uuid
 *               itemId:
 *                 type: string
 *                 format: uuid
 *               jobSheetId:
 *                 type: string
 *                 format: uuid
 *               verificationStatus:
 *                 type: string
 *                 enum: [Present, Missing, Damaged, Replaced]
 *               dateFrom:
 *                 type: string
 *                 format: date-time
 *               dateTo:
 *                 type: string
 *                 format: date-time
 *               page:
 *                 type: integer
 *                 default: 1
 *               limit:
 *                 type: integer
 *                 default: 50
 *     responses:
 *       200:
 *         description: Historical verification log
 */
router.post("/verification-history", requestHandler(async (req) => {
    const { body } = req;
    body.clientId = req.user?.role === "Super Admin" && body.clientId !== undefined
        ? body.clientId
        : (req.user?.clientId ?? body.clientId);
    body.companyId = req.headers["company"] ?? body.companyId ?? req.user?.companyId;
    return vehicleToolService.getVerificationHistory(body, req.user);
}));

module.exports = router;
