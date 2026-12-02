const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");

const {fetchById , fetchAllData} = require("../../../shared/helpers/masterCreator")({table:'VB_Package_Track'});

/**
 * @swagger
 * components:
 *   schemas:
 *     PackageTracking:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier for the package tracking record
 *           example: "a3b1f5d7-89f0-4a12-b5d6-c7e8f9a0b123"
 *         packageNumber:
 *           type: string
 *           description: Unique package number
 *           example: "PKG-2025-001"
 *         status:
 *           type: string
 *           description: Tracking event or status text. Runtime values are broader than a fixed enum and may include lifecycle values, scanned event labels, and damage-related messages.
 *           example: "Scanned for Receipt"
 *         timeStamp:
 *           type: string
 *           format: date-time
 *           description: Record creation timestamp
 *           example: "2025-11-06T10:30:00Z"
 *         fromBranchId:
 *           type: string
 *           format: uuid
 *           description: Origin branch ID
 *           example: "c9e4a5d7-66f0-48d3-9c5f-7b8a1a7c1d2e"
 *         toBranchId:
 *           type: string
 *           format: uuid
 *           description: Destination branch ID
 *           example: "f1b9c3e2-91b4-4d8b-8c1d-2a3e6f7c9b5d"
 *         createdBy:
 *           type: string
 *           description: User who created the tracking record
 *           example: "system_admin"
 *         fromBranch:
 *           type: object
 *           description: Details of the origin branch
 *           properties:
 *             id:
 *               type: string
 *             branchName:
 *               type: string
 *               example: "Delhi Hub"
 *         toBranch:
 *           type: object
 *           description: Details of the destination branch
 *           properties:
 *             id:
 *               type: string
 *             branchName:
 *               type: string
 *               example: "Mumbai Hub"
 *
 * tags:
 *   - name: PackageTracking
 *     description: Package Tracking management APIs
 *
 * /packageTracking/search-packageTracking:
 *   post:
 *     summary: Search Package Tracking records
 *     description: Returns package tracking rows scoped to the authenticated user's client context.
 *     tags: [PackageTracking]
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
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               sortBy:
 *                 type: string
 *                 example: "timeStamp"
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: "desc"
 *               search:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   packageNumber: "PKG-2025-001"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   status: "in-transit"
 *     responses:
 *       200:
 *         description: List of package tracking records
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
 *                   example: "Package tracking list fetched successfully"
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/PackageTracking'
 *
 * /packageTracking/details-packageTracking/{id}:
 *   post:
 *     summary: Get Package Tracking details by ID
 *     description: This endpoint uses POST in the current API design and applies client scoping from the authenticated user.
 *     tags: [PackageTracking]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Package Tracking record ID
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Package Tracking details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PackageTracking'
 *       404:
 *         description: Package Tracking record not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "error"
 *                 message:
 *                   type: string
 *                   example: "Package Tracking not found"
 */

router.all("*", authService.validate);

router.post('/details-packageTracking/:id', requestHandler(async (req) => {
    req.body.clientId = req.user.clientId;
    return fetchById(req);
}));

router.post("/search-packageTracking",  (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

module.exports = router;
