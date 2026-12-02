const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require("../../../../auth/auth.service");

/**
 * @swagger
 * components:
 *   schemas:
 *     VehicleEvent:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         vehicleNumber:
 *           type: string
 *         eventId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         eventCode:
 *           type: string
 *           nullable: true
 *         eventName:
 *           type: string
 *         eventDate:
 *           type: string
 *           format: date-time
 *         tripId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         tripNumber:
 *           type: string
 *           nullable: true
 *         remark:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *       example:
 *         id: "d3a6a1b1-6c7d-4b9f-b3a1-8a4e3c2f9a0d"
 *         vehicleId: "a1b2c3d4-5678-1234-5678-abcdefabcdef"
 *         vehicleNumber: "HR26MY0001"
 *         eventId: "e1f2g3h4-5678-1234-5678-abcdefabcdef"
 *         eventCode: "LOAD"
 *         eventName: "Loaded"
 *         eventDate: "2026-10-27T10:00:00.000Z"
 *         tripId: "3257b4c9-7ce6-40d9-b3ca-adb2c25bf326"
 *         tripNumber: "TRIP20260151A"
 *         remark: "Loading completed"
 *         clientId: 1024
 *         createdBy: "Santosh Bhatt"
 *         createdAt: "2026-10-27T10:00:00.000Z"
 */

/**
 * @swagger
 * tags:
 *   - name: Vehicle Event
 *     description: Vehicle event tracking APIs (same like Trip Event)
 */

/**
 * @swagger
 * paths:
 *   /vehicleEvent/search-vehicleEvent:
 *     post:
 *       summary: Search vehicle events
 *       tags: [Vehicle Event]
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
 *                   type: object
 *                   properties:
 *                     vehicleId:
 *                       type: string
 *                     vehicleNumber:
 *                       type: string
 *                     tripId:
 *                       type: string
 *                     tripNumber:
 *                       type: string
 *                     eventName:
 *                       type: string
 *                 filters:
 *                   type: object
 *                   properties:
 *                     vehicleId:
 *                       type: string
 *                     vehicleNumber:
 *                       type: string
 *                     tripId:
 *                       type: string
 *                     tripNumber:
 *                       type: string
 *                     eventCode:
 *                       type: string
 *                     eventName:
 *                       type: string
 *       responses:
 *         200:
 *           description: List of vehicle events
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: "Data loaded"
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/VehicleEvent'
 *                       totalRecords:
 *                         type: integer
 *                         example: 10
 *                       totalPages:
 *                         type: integer
 *                         example: 1
 *                       currentPage:
 *                         type: integer
 *                         example: 1
 *
 *   /vehicleEvent/details-vehicleEvent/{id}:
 *     post:
 *       summary: Get details of a vehicle event
 *       tags: [Vehicle Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vehicle event details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: "Data Get Successfully"
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         $ref: '#/components/schemas/VehicleEvent'
 *
 *   /vehicleEvent/add-vehicleEvent:
 *     post:
 *       summary: Add a vehicle event
 *       tags: [Vehicle Event]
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
 *               required:
 *                 - vehicleId
 *                 - eventName
 *               properties:
 *                 vehicleId:
 *                   type: string
 *                 vehicleNumber:
 *                   type: string
 *                 eventId:
 *                   type: string
 *                 eventCode:
 *                   type: string
 *                 eventName:
 *                   type: string
 *                 eventDate:
 *                   type: string
 *                   format: date-time
 *                 tripId:
 *                   type: string
 *                 tripNumber:
 *                   type: string
 *                 remark:
 *                   type: string
 *       responses:
 *         200:
 *           description: Vehicle event recorded successfully
 */

const {
    fetchAllData,
    fetchById,
    addData,
} = require('../../../../shared/helpers/masterCreator')({
    table: 'OPS_FLT_Vehicle_Event',
});

router.all('*', authService.validate);

router.post('/search-vehicleEvent', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-vehicleEvent/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-vehicleEvent', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(addData)(req, res, next);
});

module.exports = router;
