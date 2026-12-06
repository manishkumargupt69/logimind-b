const router = require('express').Router();
const { requestHandler, ok, created } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const tripSheetService = require('./tripSheet.service');

const {
    fetchAllData,
    fetchById,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'FLT_TripSheet_Header' });

/**
 * @swagger
 * components:
 *   schemas:
 *     TripSheet:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         vehicleId:
 *           type: string
 *         driverId:
 *           type: string
 *         vehicle:
 *           type: object
 *         driver:
 *           type: object
 *         creationDate:
 *           type: string
 *           format: date-time
 *         fromDate:
 *           type: string
 *           format: date-time
 *         toDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         statusId:
 *           type: string
 *         status:
 *           type: object
 *         branchId:
 *           type: string
 *         branch:
 *           type: object
 *         tripSheetNumber:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *           nullable: true
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *       example:
 *         id: "uuid"
 *         vehicleId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         driverId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         creationDate: "2025-12-29T12:00:00Z"
 *         fromDate: "2025-12-29T12:00:00Z"
 *         toDate: "2025-12-30T12:00:00Z"
 *         statusId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         branchId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         tripSheetNumber: "TS-2025-001"
 *         clientId: 1
 *         createdBy: "admin"
 *         createdAt: "2025-12-29T12:00:00Z"
 *         updatedBy: null
 *         updatedAt: null
 *         createdByRole: "ADMIN"
 *         createdById: "admin-uuid"
 *
 *     TripSheetCreate:
 *       type: object
 *       properties:
 *         vehicleId:
 *           type: string
 *         driverId:
 *           type: string
 *         fromDate:
 *           type: string
 *           format: date-time
 *         toDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         statusId:
 *           type: string
 *         branchId:
 *           type: string
 *         tripSheetNumber:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         tripIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of trip IDs to link to this trip sheet
 *         helpers:
 *           type: array
 *           description: Array of helper drivers from UI (multi-select)
 *           items:
 *             type: object
 *             required:
 *               - driverId
 *             properties:
 *               driverId:
 *                 type: string
 *               driverName:
 *                 type: string
 *                 nullable: true
 *       example:
 *         vehicleId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         driverId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         fromDate: "2025-12-29T12:00:00Z"
 *         toDate: "2025-12-30T12:00:00Z"
 *         statusId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         branchId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         tripIds: ["trip-uuid-1", "trip-uuid-2"]
 *         helpers:
 *           - driverId: "driver-uuid-1"
 *             driverName: "Ramesh Kumar"
 *
 *     TripSheetUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/TripSheetCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Trip Sheet
 *     description: Trip Sheet management APIs
 */

/**
 * @swagger
 * paths:
 *   /tripSheet/search-tripSheet:
 *     post:
 *       summary: Get all trip sheets
 *       tags: [Trip Sheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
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
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     tripSheetNumber: "TS-2025-001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     statusId: "status-uuid"
 *                     createdAt: ["2025-01-01", "2025-12-31"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     vehicle: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     tripSheetNumber: true
 *       responses:
 *         200:
 *           description: List of trip sheets
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/TripSheet'
 *         401:
 *           description: Unauthorized
 *
 *   /tripSheet/details-tripSheet/{id}:
 *     post:
 *       summary: Get trip sheet by ID
 *       tags: [Trip Sheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Trip Sheet ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     vehicle: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     tripSheetNumber: true
 *       responses:
 *         200:
 *           description: Trip Sheet details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripSheet'
 *         401:
 *           description: Unauthorized
 *
 *   /tripSheet/add-tripSheet:
 *     post:
 *       summary: Add a new trip sheet
 *       tags: [Trip Sheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripSheetCreate'
 *       responses:
 *         201:
 *           description: Trip sheet created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripSheet'
 *         401:
 *           description: Unauthorized
 *
 *   /tripSheet/update-tripSheet/{id}:
 *     put:
 *       summary: Update trip sheet by ID
 *       tags: [Trip Sheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Trip Sheet ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripSheetUpdate'
 *       responses:
 *         200:
 *           description: Trip sheet updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripSheet'
 *         401:
 *           description: Unauthorized
 *
 *   /tripSheet/delete-tripSheet/{id}:
 *     delete:
 *       summary: Delete trip sheet by ID
 *       tags: [Trip Sheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Trip Sheet ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Trip sheet deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Trip sheet deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-tripSheet', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-tripSheet/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});


router.post('/add-tripSheet', requestHandler(async (req) => {
        const { body } = req;
        body.createdBy = req.user.name;
        body.companyId = req.headers['company'];
        body.branchId = req.headers['branch'] || req.user.branchId;
        body.createdByRole = req.user.role;
        body.clientId = req.user.clientId;
        body.createdById = req.user.id;
        const result = await tripSheetService.addTripSheet(body);
        return created({ data: result.data });
}));

router.put('/update-tripSheet/:id', requestHandler(async (req) => {
        const { body } = req;
        body.updateBy = req.user.name;
        body.companyId = req.headers['company'];
        body.branchId = body.branchId || req.headers['branch'] || req.user.branchId;
        body.updateAt = new Date();
        const result = await tripSheetService.updateTripSheet(body, req.params.id, req.user);
        return ok({ data: result.data });
}));

router.delete('/delete-tripSheet/:id?', requestHandler(deleteData));

/**
 * @swagger
 * paths:
 *   /tripSheet/operational-close/{id}:
 *     put:
 *       summary: Operationally close a trip sheet
 *       tags: [Trip Sheet]
 *       description: >
 *         Marks the trip sheet as Operational Closed and records operationalClosedAt timestamp.
 *         All linked trips in the trip sheet MUST be closed prior to operational close.
 *         Once operationally closed, a new trip sheet can be opened against the vehicle.
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *           description: Trip Sheet ID
 *       responses:
 *         200:
 *           description: Trip sheet operationally closed successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripSheet'
 *         400:
 *           description: Open linked trips exist or bad request
 *         422:
 *           description: Already operationally closed
 *         404:
 *           description: Trip sheet not found
 *         401:
 *           description: Unauthorized
 *
 *   /tripSheet/operationalClose/{id}:
 *     put:
 *       summary: Operationally close a trip sheet (camelCase route)
 *       tags: [Trip Sheet]
 *       description: >
 *         Marks the trip sheet as Operational Closed and records operationalClosedAt timestamp.
 *         All linked trips in the trip sheet MUST be closed prior to operational close.
 *         Once operationally closed, a new trip sheet can be opened against the vehicle.
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *           description: Trip Sheet ID
 *       responses:
 *         200:
 *           description: Trip sheet operationally closed successfully
 *         400:
 *           description: Open linked trips exist or bad request
 *         422:
 *           description: Already operationally closed
 *         404:
 *           description: Trip sheet not found
 *
 *   /tripSheet/financial-close/{id}:
 *     put:
 *       summary: Settle all expenses and financially close the trip sheet
 *       tags: [Trip Sheet]
 *       description: >
 *         Executes atomic financial settlement: marks all linked Trip Expense Requests
 *         as 'Settled', validates operational close status, sets financialClosedAt timestamp,
 *         and updates the TripSheet status to 'Financial Closed'. Trip sheet must be operationally
 *         closed first, otherwise returns 422.
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *           description: Trip Sheet ID
 *       responses:
 *         200:
 *           description: Trip sheet financially closed successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripSheet'
 *         422:
 *           description: Not yet operationally closed, or already financially closed
 *         404:
 *           description: Trip sheet not found
 *         401:
 *           description: Unauthorized
 *
 *   /tripSheet/settlement-details/{id}:
 *     post:
 *       summary: Get complete TripSheet settlement details and financial breakdown
 *       tags: [Trip Sheet]
 *       description: >
 *         Fetches comprehensive financial settlement details for a TripSheet, including
 *         trip-wise breakdown (Budget, Cash Advance, Diesel Advance, Approved Expenses,
 *         and ORM repairs paid by driver), consolidated summary, and net settlement calculation
 *         (Recoverable from Driver or Payable to Driver).
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           schema:
 *             type: string
 *           description: Trip Sheet ID (can also be passed in body)
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Trip Sheet ID
 *       responses:
 *         200:
 *           description: Settlement details fetched successfully
 *         404:
 *           description: Trip sheet not found
 */
router.put('/operational-close/:id?', requestHandler(async (req) => {
    const id = req.params.id || req.body.id || req.body.tripSheetId;
    return tripSheetService.operationalClose(id, {
        ...req.body,
        updateBy: req.user?.name || req.body.updateBy || 'System',
    });
}));

router.post('/settlement-details/:id?', requestHandler(async (req) => {
    const id = req.params.id || req.body.id || req.body.tripSheetId || req.query.id;
    return tripSheetService.getTripSheetSettlementDetails(id, req.user);
}));

router.put('/financial-close/:id?', requestHandler(async (req) => {
    const id = req.params.id || req.body.id || req.body.tripSheetId;
    return tripSheetService.financialClose(id, {
        ...req.body,
        updateBy: req.user?.name || req.body.updateBy || 'System',
    });
}));

module.exports = router;

