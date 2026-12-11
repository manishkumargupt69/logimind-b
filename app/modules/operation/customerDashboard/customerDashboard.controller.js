const express = require("express");
const router = express.Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const customerDashboardService = require("./customerDashboard.service");

router.all("*", authService.validate);

/**
 * @swagger
 * /customerDashboard/overview:
 *   post:
 *     summary: Fetch customer-specific 360-degree dashboard overview
 *     tags: [Customer Dashboard]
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
 *               - customerId
 *             properties:
 *               customerId:
 *                 type: string
 *                 format: uuid
 *                 example: "c71a398b-21a4-4df2-a9b0-123456789abc"
 *               period:
 *                 type: string
 *                 enum: [today, yesterday, this_week, this_month, this_quarter, this_year, all, custom]
 *                 default: all
 *                 example: "all"
 *               fromDate:
 *                 type: string
 *                 format: date
 *                 example: "2026-11-01"
 *               toDate:
 *                 type: string
 *                 format: date
 *                 example: "2026-11-30"
 *               branchId:
 *                 type: string
 *                 format: uuid
 *                 example: "290d2358-8be0-44ec-b8f2-8976b9ee2f31"
 *     responses:
 *       200:
 *         description: Customer dashboard overview fetched successfully
 *       400:
 *         description: Missing customer ID or invalid dates
 *       404:
 *         description: Customer not found
 */
router.post(
    "/overview",
    requestHandler(async (req) => {
        const companyId = req.headers["company"] || req.body?.companyId || null;
        const clientId = req.user?.clientId
            ? Number(req.user.clientId)
            : (req.body?.clientId ? Number(req.body.clientId) : null);
        const customerId = req.body?.customerId || req.user?.customerId || null;
        const branchId = req.body?.branchId || req.headers["branch"] || null;

        const data = await customerDashboardService.getOverviewSummary(
            req.body,
            { clientId, companyId, customerId, branchId, user: req.user }
        );

        return {
            status: "success",
            message: "Customer dashboard overview fetched successfully",
            data,
        };
    })
);

/**
 * @swagger
 * /customerDashboard/dashboard:
 *   post:
 *     summary: Fetch customer dashboard summary, shipment analytics, and operational details
 *     tags: [Customer Dashboard]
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
 *               - customerId
 *             properties:
 *               customerId:
 *                 type: string
 *                 format: uuid
 *               period:
 *                 type: string
 *                 enum: [today, yesterday, this_week, this_month, this_quarter, this_year, all, custom]
 *                 default: all
 *               fromDate:
 *                 type: string
 *                 format: date
 *               toDate:
 *                 type: string
 *                 format: date
 *               branchId:
 *                 type: string
 *                 format: uuid
 *               monthsBack:
 *                 type: integer
 *                 default: 5
 *     responses:
 *       200:
 *         description: Customer dashboard fetched successfully
 */
router.post(
    "/dashboard",
    requestHandler(async (req) => {
        const companyId = req.headers["company"] || req.body?.companyId || null;
        const clientId = req.user?.clientId
            ? Number(req.user.clientId)
            : (req.body?.clientId ? Number(req.body.clientId) : null);
        const customerId = req.body?.customerId || req.user?.customerId || null;
        const branchId = req.body?.branchId || req.headers["branch"] || null;

        const data = await customerDashboardService.getDashboard(
            req.body,
            { clientId, companyId, customerId, branchId, user: req.user }
        );

        return {
            status: "success",
            message: "Customer dashboard fetched successfully",
            data,
        };
    })
);

module.exports = router;
