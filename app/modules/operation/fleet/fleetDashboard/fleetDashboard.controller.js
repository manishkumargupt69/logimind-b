const express = require("express");
const router = express.Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const fleetDashboardService = require("./fleetDashboard.service");

/**
 * @swagger
 * tags:
 *   name: Fleet Dashboard
 *   description: Management dashboards for Fleet operations, compliance, and performance
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     VehicleMasterDashboardRequest:
 *       type: object
 *       properties:
 *         companyId:
 *           type: string
 *           format: uuid
 *           example: "2c166e08-1530-4cdb-9550-eb0676693b08"
 *         segmentId:
 *           type: string
 *           format: uuid
 *           description: Optional segment filter
 *         period:
 *           type: string
 *           enum: [today, yesterday, this_week, this_month, qtr, year, custom]
 *           default: today
 *           example: "today"
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Required when period is custom
 *           example: "2026-11-01T00:00:00.000Z"
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: Required when period is custom
 *           example: "2026-11-21T23:59:59.999Z"
 *         includeEmpty:
 *           type: boolean
 *           default: false
 *           description: If false (default), excludes document categories and segments where count is 0
 *           example: false
 *     VehicleMasterDashboardResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: "success"
 *         message:
 *           type: string
 *           example: "Vehicle master dashboard summary fetched successfully"
 *         data:
 *           type: object
 *           properties:
 *             vehicleOverview:
 *               type: object
 *               properties:
 *                 totalVehicles: { type: integer, example: 120 }
 *                 withGps: { type: integer, example: 85 }
 *                 withoutGps: { type: integer, example: 35 }
 *             documentExpiries:
 *               type: object
 *               properties:
 *                 registrationCertificate:
 *                   type: object
 *                   properties:
 *                     total: { type: integer }
 *                     expired: { type: integer }
 *                     expiringIn1Week: { type: integer }
 *                     expiringIn2Weeks: { type: integer }
 *                     expiringIn1Month: { type: integer }
 *                     valid: { type: integer }
 *                     bySegment: { type: array, items: { type: object } }
 *                 insurance:
 *                   type: object
 *                   properties:
 *                     total: { type: integer }
 *                     expired: { type: integer }
 *                     expiringSoon: { type: integer }
 *                     valid: { type: integer }
 *                     bySegment: { type: array, items: { type: object } }
 *                 permits: { type: object }
 *                 nationalPermits: { type: object }
 *                 fitness: { type: object }
 *                 pollution: { type: object }
 *                 goodsTax: { type: object }
 *             gpsDevices:
 *               type: object
 *               properties:
 *                 liveOverview:
 *                   type: object
 *                   properties:
 *                     totalDevices: { type: integer }
 *                     running: { type: integer }
 *                     stopped: { type: integer }
 *                     offline: { type: integer }
 *                 vendorWiseLiveStatus:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       vendor: { type: string, example: "APML" }
 *                       totalDevices: { type: integer, example: 45 }
 *                       running: { type: integer, example: 25 }
 *                       stopped: { type: integer, example: 12 }
 *                       offline: { type: integer, example: 8 }
 *                 vendorWisePerformance:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       vendor: { type: string, example: "APML" }
 *                       period: { type: string, example: "today" }
 *                       totalDevices: { type: integer, example: 45 }
 *                       totalHrs: { type: number, example: 1080 }
 *                       onlineHrs: { type: number, example: 888 }
 *                       onlinePercent: { type: number, example: 82.22 }
 *                       offlineHrs: { type: number, example: 192 }
 *                       offlinePercent: { type: number, example: 17.78 }
 *     DriverDashboardRequest:
 *       type: object
 *       properties:
 *         companyId:
 *           type: string
 *           format: uuid
 *           example: "2c166e08-1530-4cdb-9550-eb0676693b08"
 *         driverId:
 *           type: string
 *           format: uuid
 *           description: Optional driver filter to view a specific driver's performance
 *         period:
 *           type: string
 *           enum: [today, yesterday, this_week, this_month, qtr, year, custom]
 *           default: today
 *           example: "this_month"
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Required when period is custom
 *           example: "2026-11-01T00:00:00.000Z"
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: Required when period is custom
 *           example: "2026-11-23T23:59:59.999Z"
 *         includeEmpty:
 *           type: boolean
 *           default: false
 *           description: If false (default), excludes drivers with 0 trips and 0 KM from the list
 *           example: false
 *     DriverDashboardResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: "success"
 *         message:
 *           type: string
 *           example: "Driver dashboard summary fetched successfully"
 *         data:
 *           type: object
 *           properties:
 *             period:
 *               type: string
 *               example: "this_month"
 *             startDate:
 *               type: string
 *               example: "2026-11-01 00:00:00"
 *             endDate:
 *               type: string
 *               example: "2026-11-23 23:59:59"
 *             registrationStatus:
 *               type: object
 *               properties:
 *                 totalDrivers: { type: integer, example: 450 }
 *                 inactive: { type: integer, example: 25 }
 *                 guarantorNotAssigned: { type: integer, example: 40 }
 *                 guarantorPendingVerification: { type: integer, example: 35 }
 *                 guarantorVerified: { type: integer, example: 345 }
 *                 blacklisted: { type: integer, example: 5 }
 *             driverPerformance:
 *               type: object
 *               properties:
 *                 overall:
 *                   type: object
 *                   properties:
 *                     totalDrivers: { type: integer }
 *                     activeDrivers: { type: integer }
 *                     totalTrips: { type: integer }
 *                     loadedKm: { type: number }
 *                     emptyKm: { type: number }
 *                     totalKm: { type: number }
 *                     emptyRunPercent: { type: number }
 *                     licenseExpiringIn1Month: { type: integer }
 *                 drivers:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       driverId: { type: string }
 *                       driverName: { type: string }
 *                       driverCode: { type: string }
 *                       licenseNumber: { type: string }
 *                       isLicenseExpiringIn1Month: { type: boolean }
 *                       trips: { type: integer }
 *                       loadedKm: { type: number }
 *                       emptyKm: { type: number }
 *                       totalKm: { type: number }
 *                       emptyRunPercent: { type: number }
 */

router.all("*", authService.validate);

/**
 * @swagger
 * paths:
 *   /fleetDashboard/vehicle-master-summary:
 *     post:
 *       summary: Get Vehicle Master Dashboard summary (Document compliance & GPS status/performance)
 *       description: Section 3.1 Fleet Management Dashboard - Compliance document expiries and GPS vendor live/performance metrics
 *       tags: [Fleet Dashboard]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VehicleMasterDashboardRequest'
 *       responses:
 *         200:
 *           description: Vehicle master dashboard summary fetched successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleMasterDashboardResponse'
 *         401:
 *           description: Unauthorized
 *         500:
 *           description: Internal server error
 */
router.post(
    "/vehicle-master-summary",
    requestHandler(async (req) => {
        const isSuperAdmin = req.user?.role === "Super Admin" || req.user?.isSuperAdmin === true;
        const clientId = isSuperAdmin && req.body?.clientId ? Number(req.body.clientId) : Number(req.user.clientId);
        const companyId = req.body?.companyId || req.headers["company"] || null;

        const summaryData = await fleetDashboardService.getVehicleMasterSummary({
            clientId,
            companyId,
            segmentId: req.body?.segmentId || null,
            period: req.body?.period || "today",
            startDate: req.body?.startDate || null,
            endDate: req.body?.endDate || null,
            includeEmpty: req.body?.includeEmpty === true,
        });

        return {
            status: "success",
            message: "Vehicle master dashboard summary fetched successfully",
            data: summaryData,
        };
    })
);

/**
 * @swagger
 * paths:
 *   /fleetDashboard/vehicle-performance-summary:
 *     post:
 *       summary: Get Vehicle Performance Dashboard summary (Operational Status & Loaded vs Empty KM Run)
 *       description: Section 3.2 Fleet Management Dashboard - Vehicle status counts (Trip Loaded, Trip Empty, DNA, Maintenance, Available) and Empty Run / KM Run analytics by segment
 *       tags: [Fleet Dashboard]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 companyId:
 *                   type: string
 *                   format: uuid
 *                   example: "2c166e08-1530-4cdb-9550-eb0676693b08"
 *                 segmentId:
 *                   type: string
 *                   format: uuid
 *                   description: Optional segment filter
 *                 period:
 *                   type: string
 *                   enum: [today, yesterday, this_week, this_month, qtr, year, custom]
 *                   default: today
 *                   example: "today"
 *                 startDate:
 *                   type: string
 *                   format: date-time
 *                   description: Required when period is custom
 *                   example: "2026-11-01T00:00:00.000Z"
 *                 endDate:
 *                   type: string
 *                   format: date-time
 *                   description: Required when period is custom
 *                   example: "2026-11-23T23:59:59.999Z"
 *                 includeEmpty:
 *                   type: boolean
 *                   default: false
 *                   description: If false (default), excludes segments with 0 count/KM
 *                   example: false
 *       responses:
 *         200:
 *           description: Vehicle performance dashboard summary fetched successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: "success"
 *                   message:
 *                     type: string
 *                     example: "Vehicle performance dashboard summary fetched successfully"
 *                   data:
 *                     type: object
 *                     properties:
 *                       period: { type: string, example: "today" }
 *                       startDate: { type: string, format: date-time }
 *                       endDate: { type: string, format: date-time }
 *                       vehicleStatusOverview:
 *                         type: object
 *                         properties:
 *                           totalVehicles: { type: integer, example: 120 }
 *                           tripLoaded: { type: integer, example: 35 }
 *                           tripEmpty: { type: integer, example: 15 }
 *                           dna: { type: integer, example: 20 }
 *                           maintenance: { type: integer, example: 10 }
 *                           available: { type: integer, example: 30 }
 *                           other: { type: integer, example: 10 }
 *                           bySegment:
 *                             type: array
 *                             items:
 *                               type: object
 *                       kmRunAnalytics:
 *                         type: object
 *                         properties:
 *                           overall:
 *                             type: object
 *                             properties:
 *                               totalVehicles: { type: integer }
 *                               activeVehicles: { type: integer }
 *                               loadedKm: { type: number }
 *                               emptyKm: { type: number }
 *                               totalKm: { type: number }
 *                               loadedRunPercent: { type: number }
 *                               emptyRunPercent: { type: number }
 *                           bySegment:
 *                             type: array
 *                             items:
 *                               type: object
 *         401:
 *           description: Unauthorized
 *         500:
 *           description: Internal server error
 */
router.post(
    "/vehicle-performance-summary",
    requestHandler(async (req) => {
        const isSuperAdmin = req.user?.role === "Super Admin" || req.user?.isSuperAdmin === true;
        const clientId = isSuperAdmin && req.body?.clientId ? Number(req.body.clientId) : Number(req.user.clientId);
        const companyId = req.body?.companyId || req.headers["company"] || null;

        const summaryData = await fleetDashboardService.getVehiclePerformanceSummary({
            clientId,
            companyId,
            segmentId: req.body?.segmentId || null,
            period: req.body?.period || "today",
            startDate: req.body?.startDate || null,
            endDate: req.body?.endDate || null,
            includeEmpty: req.body?.includeEmpty === true,
        });

        return {
            status: "success",
            message: "Vehicle performance dashboard summary fetched successfully",
            data: summaryData,
        };
    })
);

/**
 * @swagger
 * /fleetDashboard/driver-summary:
 *   post:
 *     summary: Get driver dashboard summary (Registration Status & Driver Performance)
 *     description: Returns driver registration compliance buckets (Total, Inactive, Guarantor verification statuses, Blacklisted) and operational performance (Loaded KM, Empty KM, Empty Run %, and License expiry alerts).
 *     tags: [Fleet Dashboard]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DriverDashboardRequest'
 *     responses:
 *       200:
 *         description: Driver dashboard summary fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DriverDashboardResponse'
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */
router.post(
    "/driver-summary",
    requestHandler(async (req) => {
        const isSuperAdmin = req.user?.role === "Super Admin" || req.user?.isSuperAdmin === true;
        const clientId = isSuperAdmin && req.body?.clientId ? Number(req.body.clientId) : Number(req.user.clientId);
        const companyId = req.body?.companyId || req.headers["company"] || null;

        const summaryData = await fleetDashboardService.getDriverDashboardSummary({
            clientId,
            companyId,
            driverId: req.body?.driverId || null,
            period: req.body?.period || "today",
            startDate: req.body?.startDate || null,
            endDate: req.body?.endDate || null,
            includeEmpty: req.body?.includeEmpty === true,
        });

        return {
            status: "success",
            message: "Driver dashboard summary fetched successfully",
            data: summaryData,
        };
    })
);

/**
 * @swagger
 * /fleetDashboard/jobsheet-summary:
 *   post:
 *     summary: Get JobSheet Dashboard summary (Top items, Top job work, Delay analytics, Overdue PM)
 *     description: Returns JobSheet operational KPIs including top 5 consumed items, top 5 repair/maintenance work items, delayed jobsheet analytics (expected vs actual/now), and vehicles due for Preventive Maintenance without an open jobsheet.
 *     tags: [Fleet Dashboard]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               companyId:
 *                 type: string
 *                 format: uuid
 *               locationId:
 *                 type: string
 *                 format: uuid
 *               vehicleId:
 *                 type: string
 *                 format: uuid
 *               period:
 *                 type: string
 *                 enum: [today, yesterday, this_week, this_month, qtr, year, all, custom]
 *                 default: this_month
 *               startDate:
 *                 type: string
 *                 format: date-time
 *               endDate:
 *                 type: string
 *                 format: date-time
 *               limit:
 *                 type: integer
 *                 default: 5
 *     responses:
 *       200:
 *         description: JobSheet dashboard summary fetched successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */
router.post(
    "/jobsheet-summary",
    requestHandler(async (req) => {
        const isSuperAdmin = req.user?.role === "Super Admin" || req.user?.isSuperAdmin === true;
        const clientId = isSuperAdmin && req.body?.clientId ? Number(req.body.clientId) : Number(req.user.clientId);
        const companyId = req.body?.companyId || req.headers["company"] || null;
        const locationId = req.body?.locationId || req.headers["branch"] || null;

        const summaryData = await fleetDashboardService.getJobSheetDashboardSummary({
            clientId,
            companyId,
            locationId,
            vehicleId: req.body?.vehicleId || null,
            period: req.body?.period || "this_month",
            startDate: req.body?.startDate || null,
            endDate: req.body?.endDate || null,
            limit: req.body?.limit || 5,
        });

        return {
            status: "success",
            message: "JobSheet dashboard summary fetched successfully",
            data: summaryData,
        };
    })
);

module.exports = router;
