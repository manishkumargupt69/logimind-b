const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const scheduleService = require("./scheduleMaster.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Schedule'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ScheduleMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         transportModeId:
 *           type: string
 *         scheduleNumber:
 *           type: string
 *         carrierId:
 *           type: string
 *         scheduleTypeId:
 *           type: string
 *         carrierScheduleNo:
 *           type: string
 *           nullable: true
 *         vehicleTypeId:
 *           type: string
 *           nullable: true
 *         capacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         capacityAvailable:
 *           type: number
 *           format: float
 *           nullable: true
 *         bookedCapacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         bookedRate:
 *           type: number
 *           format: float
 *           nullable: true
 *         vendorId:
 *           type: string
 *         monday:
 *           type: boolean
 *         tuesday:
 *           type: boolean
 *         wednesday:
 *           type: boolean
 *         thursday:
 *           type: boolean
 *         friday:
 *           type: boolean
 *         saturday:
 *           type: boolean
 *         sunday:
 *           type: boolean
 *         fromShipPointId:
 *           type: string
 *         departureTime:
 *           type: string
 *           format: date-time
 *         toShipPointId:
 *           type: string
 *         arrivalTime:
 *           type: string
 *           format: date-time
 *         transitTimeHours:
 *           type: integer
 *         preferred:
 *           type: boolean
 *         remarks:
 *           type: string
 *           nullable: true
 *         companyId:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         transportModeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleNumber: "SCH-001"
 *         carrierId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         vehicleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         capacity: 100
 *         capacityAvailable: 80
 *         bookedCapacity: 20
 *         bookedRate: 500
 *         vendorId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         monday: true
 *         tuesday: false
 *         wednesday: true
 *         thursday: false
 *         friday: true
 *         saturday: false
 *         sunday: false
 *         fromShipPointId: "uuid"
 *         toShipPointId: "uuid"
 *         transitTimeHours: 10
 *         preferred: false
 *         remarks: "Express delivery"
 *         companyId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         clientId: 1000
 *         createdBy: "Super Admin"
 *         createdById: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         createdByRole: "Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-01-01T12:00:00Z"
 *
 *     ScheduleMasterCreate:
 *       type: object
 *       required:
 *         - transportModeId
 *         - carrierId
 *         - scheduleTypeId
 *         - vendorId
 *         - fromShipPointId
 *         - toShipPointId
 *         - scheduleFromDate
 *         - scheduleToDate
 *         - companyId
 *         - clientId
 *         - createdBy
 *         - createdById
 *         - createdByRole
 *       properties:
 *         transportModeId:
 *           type: string
 *         carrierId:
 *           type: string
 *         scheduleTypeId:
 *           type: string
 *         vehicleTypeId:
 *           type: string
 *           nullable: true
 *         capacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         vendorId:
 *           type: string
 *         monday:
 *           type: boolean
 *         tuesday:
 *           type: boolean
 *         wednesday:
 *           type: boolean
 *         thursday:
 *           type: boolean
 *         friday:
 *           type: boolean
 *         saturday:
 *           type: boolean
 *         sunday:
 *           type: boolean
 *         fromShipPointId:
 *           type: string
 *         departureTime:
 *           type: string
 *           format: date-time
 *         toShipPointId:
 *           type: string
 *         arrivalTime:
 *           type: string
 *           format: date-time
 *         transitTimeHours:
 *           type: integer
 *         preferred:
 *           type: boolean
 *         remarks:
 *           type: string
 *           nullable: true
 *         companyId:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *       example:
 *         transportModeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         carrierId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         vehicleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         capacity: 100
 *         vendorId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         monday: true
 *         tuesday: false
 *         wednesday: true
 *         thursday: false
 *         friday: true
 *         saturday: false
 *         sunday: false
 *         fromShipPointId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleFromDate: "2025-01-01T08:00:00Z"
 *         toShipPointId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleToDate: "2025-01-01T18:00:00Z"
 *         transitTimeHours: 10
 *         preferred: false
 *         remarks: "Express delivery"
 *
 *     ScheduleMasterUpdate:
 *       type: object
 *       required:
 *         - id
 *         - transportModeId
 *         - carrierId
 *         - scheduleTypeId
 *         - vendorId
 *         - fromShipPointId
 *         - toShipPointId
 *         - scheduleFromDate
 *         - scheduleToDate
 *         - companyId
 *         - clientId
 *         - updateBy
 *       properties:
 *         id:
 *           type: string
 *         transportModeId:
 *           type: string
 *         carrierId:
 *           type: string
 *         scheduleTypeId:
 *           type: string
 *         vehicleTypeId:
 *           type: string
 *           nullable: true
 *         capacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         vendorId:
 *           type: string
 *         monday:
 *           type: boolean
 *         tuesday:
 *           type: boolean
 *         wednesday:
 *           type: boolean
 *         thursday:
 *           type: boolean
 *         friday:
 *           type: boolean
 *         saturday:
 *           type: boolean
 *         sunday:
 *           type: boolean
 *         fromShipPointId:
 *           type: string
 *         departureTime:
 *           type: string
 *           format: date-time
 *         toShipPointId:
 *           type: string
 *         arrivalTime:
 *           type: string
 *           format: date-time
 *         transitTimeHours:
 *           type: integer
 *         preferred:
 *           type: boolean
 *         remarks:
 *           type: string
 *           nullable: true
 *         companyId:
 *           type: string
 *         clientId:
 *           type: integer
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         transportModeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         carrierId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         vehicleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         capacity: 100
 *         vendorId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         monday: true
 *         tuesday: false
 *         wednesday: true
 *         thursday: false
 *         friday: true
 *         saturday: false
 *         sunday: false
 *         fromShipPointId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleFromDate: "2025-01-01T08:00:00Z"
 *         toShipPointId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         scheduleToDate: "2025-01-01T18:00:00Z"
 *         transitTimeHours: 10
 *         preferred: false
 *         remarks: "Express delivery"
 */

/**
 * @swagger
 * tags:
 *   name: Schedule
 *   description: Schedule management
 */

/**
 * @swagger
 * paths:
 *   /schedule/search-schedule:
 *     post:
 *       summary: Get all schedules
 *       tags: [Schedule]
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of schedules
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
 *                       $ref: '#/components/schemas/ScheduleBase'
 *         401:
 *           description: Unauthorized
 *
 *   /schedule/details-schedule/{id}:
 *     post:
 *       summary: Get schedule by ID
 *       tags: [Schedule]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: schedule ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: schedule details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ScheduleMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /schedule/add-schedule:
 *     post:
 *       summary: Add a new schedule
 *       tags: [Schedule]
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
 *               $ref: '#/components/schemas/ScheduleMasterCreate'
 *       responses:
 *         201:
 *           description: schedules created successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ScheduleBase'
 *         401:
 *           description: Unauthorized
 *
 *   /schedule/update-schedule/{id}:
 *     put:
 *       summary: Update schedules by ID
 *       tags: [Schedule]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: schedule ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ScheduleMasterUpdate'
 *       responses:
 *         200:
 *           description: schedule updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ScheduleBase'
 *         401:
 *           description: Unauthorized
 *
 *   /schedule/delete-schedule/{id}:
 *     delete:
 *       summary: Soft delete schedules by ID
 *       tags: [Schedule]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: schedule deleted successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ScheduleBase'
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-schedule' , (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-schedule/:id' , requestHandler(fetchById));
router.post('/add-schedule', requestHandler(async (req) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    req.body.companyId = req.headers['company'];
    return scheduleService.addSchedule(body)

}));

router.put('/update-schedule/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    body.clientId = req.user.clientId;
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    return scheduleService.updateSchedule(id,body)
}));

router.delete('/delete-schedule/:id?',requestHandler(softDeleteData));

module.exports = router;
