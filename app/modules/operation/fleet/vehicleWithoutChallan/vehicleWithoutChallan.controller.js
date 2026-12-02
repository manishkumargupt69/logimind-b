const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const { fetchAllData: fetchAllLastStatusData } = require("../../../../shared/helpers/masterCreator")({ table: 'OPS_FLT_Last_Vehicle_Challan_Detail' });
const { fetchAllData: fetchAllHistoryData } = require("../../../../shared/helpers/masterCreator")({ table: 'OPS_FLT_Vehicle_Without_Challan_History' });

/**
 * @swagger
 * components:
 *   schemas:
 *     VehicleWithoutChallanLastStatus:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         vehicleNumber:
 *           type: string
 *         tripSheetNo:
 *           type: string
 *         driverName:
 *           type: string
 *         driverMobileNo:
 *           type: string
 *         trackingTime:
 *           type: string
 *           format: date-time
 *         speed:
 *           type: number
 *           format: float
 *         address:
 *           type: string
 *         vehicleStatus:
 *           type: string
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         pincode:
 *           type: string
 *         createdDate:
 *           type: string
 *           format: date-time
 *         withoutChallanSince:
 *           type: string
 *           format: date-time
 *         routeType:
 *           type: string
 *           example: "Local"
 *         ftlType:
 *           type: string
 *           example: "17 FT/PLATFORM REGULAR/SA/10.95"
 *         controlBranch:
 *           type: string
 *           example: "GGN"
 *         yesterdayKm:
 *           type: number
 *           format: float
 *           example: 0.00
 *         firstSeenAt:
 *           type: string
 *           format: date-time
 *         lastSeenAt:
 *           type: string
 *           format: date-time
 *         createdAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         clientId: 1024
 *         vehicleNumber: "AP31TB7049"
 *         tripSheetNo: "VSLC2223089202"
 *         driverName: "JAHIM"
 *         driverMobileNo: "9515395913"
 *         trackingTime: "2025-04-09T10:13:29.390Z"
 *         speed: 35.0
 *         address: "0.04 KM from National Highway 7, Secunderabad, AP"
 *         vehicleStatus: "running"
 *         latitude: 17.597570419
 *         longitude: 78.492950439
 *         pincode: "110038"
 *         createdDate: "2025-03-12T11:25:02.450Z"
 *         withoutChallanSince: "2025-03-12T11:25:02.450Z"
 *         routeType: "Local"
 *         ftlType: "17 FT/PLATFORM REGULAR/SA/10.95"
 *         controlBranch: "GGN"
 *         yesterdayKm: 0.00
 *         firstSeenAt: "2026-08-25T12:46:28.190Z"
 *         lastSeenAt: "2026-08-25T12:57:39.796Z"
 *         createdAt: "2026-08-25T12:46:28.190Z"
 *
 *     VehicleWithoutChallanHistory:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         vehicleNumber:
 *           type: string
 *         tripSheetNo:
 *           type: string
 *         driverName:
 *           type: string
 *         driverMobileNo:
 *           type: string
 *         trackingTime:
 *           type: string
 *           format: date-time
 *         speed:
 *           type: number
 *           format: float
 *         address:
 *           type: string
 *         vehicleStatus:
 *           type: string
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         pincode:
 *           type: string
 *         createdDate:
 *           type: string
 *           format: date-time
 *         routeType:
 *           type: string
 *           example: "Local"
 *         ftlType:
 *           type: string
 *           example: "17 FT/PLATFORM REGULAR/SA/10.95"
 *         controlBranch:
 *           type: string
 *           example: "GGN"
 *         yesterdayKm:
 *           type: number
 *           format: float
 *           example: 0.00
 *         fetchedAt:
 *           type: string
 *           format: date-time
 *         createdAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "b2c3d4e5-f6a7-8901-bcde-f23456789012"
 *         clientId: 1024
 *         vehicleNumber: "HR55T9036"
 *         tripSheetNo: "VSLC2223088302"
 *         driverName: "PRAMOD SAVATHKAR"
 *         driverMobileNo: "9666094956"
 *         trackingTime: "2025-12-24T08:17:00.000Z"
 *         speed: 59.53
 *         address: "Kishangarh, Ajmer, Rajasthan"
 *         vehicleStatus: "running"
 *         latitude: 26.598108291
 *         longitude: 74.954063415
 *         pincode: "305812"
 *         createdDate: "2026-01-19T12:51:51.030Z"
 *         routeType: "Local"
 *         ftlType: "17 FT/PLATFORM REGULAR/SA/10.95"
 *         controlBranch: "GGN"
 *         yesterdayKm: 0.00
 *         fetchedAt: "2026-08-25T12:57:39.796Z"
 *         createdAt: "2026-08-25T12:57:39.796Z"
 */

/**
 * @swagger
 * tags:
 *   name: Vehicle Without Challan
 *   description: Search APIs for vehicles running without challan status and raw history logs
 */

/**
 * @swagger
 * paths:
 *   /vehicleWithoutChallan/search-lastStatus:
 *     post:
 *       summary: Search and fetch current active vehicles running without challan with pagination & filters
 *       tags: [Vehicle Without Challan]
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
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 search:
 *                   type: string
 *                   example: "HR55"
 *                 filter:
 *                   type: object
 *                   properties:
 *                     vehicleNumber:
 *                       type: string
 *                       example: "HR55T9036"
 *                     driverName:
 *                       type: string
 *                       example: "PRAMOD"
 *                 sortBy:
 *                   type: string
 *                   example: "lastSeenAt"
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: "desc"
 *       responses:
 *         200:
 *           description: Successfully retrieved active vehicles running without challan list
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: boolean
 *                     example: true
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/VehicleWithoutChallanLastStatus'
 *                       totalRecords:
 *                         type: integer
 *                         example: 41
 *                       totalPages:
 *                         type: integer
 *                         example: 1
 *                       currentPage:
 *                         type: integer
 *                         example: 1
 *         401:
 *           description: Unauthorized
 *         500:
 *           description: Internal Server Error
 */

/**
 * @swagger
 * paths:
 *   /vehicleWithoutChallan/search-history:
 *     post:
 *       summary: Search and fetch raw vehicles running without challan history logs with pagination & filters
 *       tags: [Vehicle Without Challan]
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
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 search:
 *                   type: string
 *                   example: "AP31"
 *                 filter:
 *                   type: object
 *                   properties:
 *                     vehicleNumber:
 *                       type: string
 *                       example: "AP31TB7049"
 *                 sortBy:
 *                   type: string
 *                   example: "fetchedAt"
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: "desc"
 *       responses:
 *         200:
 *           description: Successfully retrieved vehicle without challan history logs
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: boolean
 *                     example: true
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/VehicleWithoutChallanHistory'
 *                       totalRecords:
 *                         type: integer
 *                         example: 41
 *                       totalPages:
 *                         type: integer
 *                         example: 1
 *                       currentPage:
 *                         type: integer
 *                         example: 1
 *         401:
 *           description: Unauthorized
 *         500:
 *           description: Internal Server Error
 */

router.all('*', authService.validate);

router.post('/search-lastStatus', (req, res, next) => {
    if (req.user && req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    if (!req.body.sortBy && !req.body.orderBy) {
        req.body.sortBy = 'lastSeenAt';
    }
    return requestHandler(fetchAllLastStatusData)(req, res, next);
});

router.post('/search-history', (req, res, next) => {
    if (req.user && req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
    }
    if (!req.body.sortBy && !req.body.orderBy) {
        req.body.sortBy = 'fetchedAt';
    }
    return requestHandler(fetchAllHistoryData)(req, res, next);
});

module.exports = router;
