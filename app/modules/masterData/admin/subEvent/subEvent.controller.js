const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const AppError = require('../../../../shared/errors/AppError');
const authService = require("../../../../auth/auth.service");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const prisma = require("../../../../shared/prisma/prisma");
const subEventService = require("./subEvent.service");
const {
  fetchAllData,
  fetchById,
  softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_GBL_Sub_Event' });

/**
 * @swagger
 * components:
 *   schemas:
 *     VehicleSubEvent:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         subEventNameId:
 *           type: string
 *         eventId:
 *           type: string
 *         subEventCode:
 *           type: string
 *         nameCode:
 *           type: string
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           nullable: true
 *         prerequisite:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *               subEventId:
 *                 type: string
 *               prerequisiteId:
 *                 type: string
 *               prerequisite:
 *                 $ref: '#/components/schemas/VehicleSubEvent'
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         subEventNameId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         eventId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         subEventCode: "SUBEVT001"
 *         nameCode: "Loading (SUBEVT001)"
 *
 *     VehicleSubEventCreate:
 *       type: object
 *       properties:
 *         subEventNameId:
 *           type: string
 *         eventId:
 *           type: string
 *         prerequisiteIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Sub Event IDs that are prerequisites for this sub event
 *       example:
 *         subEventNameId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         eventId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         prerequisiteIds: ["sub-event-uuid-1", "sub-event-uuid-2"]
 *
 *     VehicleSubEventUpdate:
 *       type: object
 *       properties:
 *         subEventNameId:
 *           type: string
 *         eventId:
 *           type: string
 *         prerequisiteIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Sub Event IDs that are prerequisites for this sub event (replaces existing)
 *       example:
 *         subEventNameId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         eventId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         prerequisiteIds: ["sub-event-uuid-1"]
 *
 * tags:
 *   - name: Sub Event
 *     description: Sub Event management APIs
 *
 * paths:
 *   /subEvent/search-subEvent:
 *     post:
 *       summary: Get all vehicle sub events
 *       tags: [Sub Event]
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
 *                   example: id
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     subEventCode: "SUBEVT001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     eventId: "event-001"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     subEventName: true
 *                     prerequisite: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     subEventCode: true
 *       responses:
 *         200:
 *           description: List of vehicle sub events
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
 *                       $ref: '#/components/schemas/VehicleSubEvent'
 *         401:
 *           description: Unauthorized
 *
 *   /subEvent/details-subEvent/{id}:
 *     post:
 *       summary: Get vehicle sub event by ID
 *       tags: [Sub Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vehicle Sub Event ID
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
 *                     subEventName: true
 *                     prerequisite: { include: { prerequisite: true } }
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     subEventCode: true
 *       responses:
 *         200:
 *           description: Vehicle sub event details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VehicleSubEvent'
 *         404:
 *           description: Vehicle sub event not found
 *         401:
 *           description: Unauthorized
 *
 *   /subEvent/add-subEvent:
 *     post:
 *       summary: Create new vehicle sub event
 *       tags: [Sub Event]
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
 *               $ref: '#/components/schemas/VehicleSubEventCreate'
 *       responses:
 *         201:
 *           description: Vehicle sub event created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VehicleSubEvent'
 *         400:
 *           description: Bad request
 *         401:
 *           description: Unauthorized
 *
 *   /subEvent/update-subEvent/{id}:
 *     put:
 *       summary: Update vehicle sub event
 *       tags: [Sub Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vehicle Sub Event ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VehicleSubEventUpdate'
 *       responses:
 *         200:
 *           description: Vehicle sub event updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VehicleSubEvent'
 *         404:
 *           description: Vehicle sub event not found
 *         401:
 *           description: Unauthorized
 *
 *   /subEvent/delete-subEvent/{id}:
 *     delete:
 *       summary: Delete vehicle sub event
 *       tags: [Sub Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vehicle Sub Event ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vehicle sub event deleted successfully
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
 *                     example: Vehicle sub event deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-subEvent', (req, res, next) => {
  if (req.user.role !== "Super Admin") {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
  }
  return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-subEvent/:id', (req, res, next) => {
  if (req.user.role !== "Super Admin") {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
  }
  return requestHandler(fetchById)(req, res, next);
});

router.post('/add-subEvent', requestHandler(async (req) => {
  req.body.createdBy = req.user.name;
  req.body.createdById = req.user.id;
  req.body.createdByRole = req.user.role;
  req.body.clientId = req.user.clientId;
  req.body.companyId = req.headers['company'];
  return subEventService.addSubEvent(req);
}));

router.put('/update-subEvent/:id', requestHandler(async (req) => {
  req.body.updateBy = req.user.id;
  req.body.updateAt = new Date();
  req.body.clientId = req.user.clientId;
  req.body.companyId = req.headers['company'];
  return subEventService.updateSubEvent(req);
}));

router.delete('/delete-subEvent/:id?', requestHandler(softDeleteData));

module.exports = router;
