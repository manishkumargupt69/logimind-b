const router = require('express').Router();
const { requestHandler } = require('../../shared/http/reqHandler');
const authService = require("../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
} = require("../../shared/helpers/masterCreator")({ table: 'FLT_Vehicle_Status_Log' });

/**
 * @swagger
 * components:
 *   schemas:
 *     VehicleStatusLog:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         eventTypeId:
 *           type: string
 *           format: uuid
 *         vehicleStatus:
 *           type: string
 *         eventTime:
 *           type: string
 *           format: date-time
 *         details:
 *           type: string
 *           nullable: true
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
 *           nullable: true
 *       example:
 *         id: "d3a6a1b1-6c7d-4b9f-b3a1-8a4e3c2f9a0d"
 *         vehicleId: "a1b2c3d4-5678-1234-5678-abcdefabcdef"
 *         eventTypeId: "e1f2g3h4-5678-1234-5678-abcdefabcdef"
 *         vehicleStatus: "IN_TRANSIT"
 *         eventTime: "2025-11-26T10:00:00.000Z"
 *         details: "Vehicle departed from Delhi"
 *         createdBy: "user123"
 *         createdAt: "2025-11-26T10:00:00.000Z"
 */

/**
 * @swagger
 * tags:
 *   - name: Vehicle Status Log
 *     description: Vehicle status log tracking APIs
 */

/**
 * @swagger
 * paths:
 *   /vehicleStatusLog/search-vehicleStatusLog:
 *     post:
 *       summary: Search vehicle status logs
 *       tags: [Vehicle Status Log]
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
 *                 search:
 *                   type: object
 *                   example:
 *                     vehicleId: "123"
 *                 filters:
 *                   type: object
 *                   example:
 *                     vehicleStatus: "IN_TRANSIT"
 *       responses:
 *         200:
 *           description: List of vehicle status logs
 *
 *   /vehicleStatusLog/details-vehicleStatusLog/{id}:
 *     post:
 *       summary: Get details of a vehicle status log
 *       tags: [Vehicle Status Log]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *       responses:
 *         200:
 *           description: Vehicle status log details
 *
 */

router.all('*', authService.validate);

router.post('/search-vehicleStatusLog', requestHandler(fetchAllData));

router.post('/details-vehicleStatusLog/:id', requestHandler(fetchById));


module.exports = router;
