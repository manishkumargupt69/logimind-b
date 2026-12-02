const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const eventService = require("./event.service");

const {
    fetchAllData,
    fetchById,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_GBL_Event' });

/**
 * @swagger
 * components:
 *   schemas:
 *     Event:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         documentTypeId:
 *           type: string
 *         eventNameId:
 *           type: string
 *         questionnaireId:
 *           type: string
 *           nullable: true
 *         eventCode:
 *           type: string
 *         nameCode:
 *           type: string
 *         description:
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
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updateBy:
 *           type: string
 *           nullable: true
 *         prerequisite:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *               prerequisiteId:
 *                 type: string
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         documentTypeId: "doc-type-uuid"
 *         eventNameId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         questionnaireId: "inspection-form-config-uuid"
 *         eventCode: "VET001"
 *         nameCode: "Maintenance (VET001)"
 *         description: "Vehicle maintenance event"
 *         clientId: 1
 *         companyId: "company-001"
 *         createdBy: "admin"
 *         createdAt: "2025-12-26T10:00:00Z"
 *         createdById: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         createdByRole: "ADMIN"
 *
 *     EventCreate:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - eventNameId
 *       properties:
 *         documentTypeId:
 *           type: string
 *         eventNameId:
 *           type: string
 *         questionnaireId:
 *           type: string
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         prerequisiteIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of event IDs that are prerequisites for this event
 *       example:
 *         documentTypeId: "doc-type-uuid"
 *         eventNameId: "12f5a226-48e3-4969-989a-90d5b3a93e08"
 *         questionnaireId: "inspection-form-config-uuid"
 *         description: "Vehicle maintenance event"
 *         prerequisiteIds: ["event-uuid-1", "event-uuid-2"]
 *
 *     EventUpdate:
 *       type: object
 *       properties:
 *         documentTypeId:
 *           type: string
 *         eventNameId:
 *           type: string
 *         questionnaireId:
 *           type: string
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         prerequisiteIds:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of event IDs that are prerequisites (replaces existing)
 *       example:
 *         description: "Updated vehicle maintenance event"
 *         questionnaireId: "inspection-form-config-uuid"
 *         prerequisiteIds: ["event-uuid-1"]
 *
 * tags:
 *   - name: Event
 *     description: Event management APIs
 *
 * paths:
 *   /event/search-event:
 *     post:
 *       summary: Get all events with pagination and filters
 *       tags: [Event]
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
 *                     eventCode: "VET001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     eventName: true
 *                     documentType: true
 *                     questionnaire: true
 *                     prerequisite: true
 *       responses:
 *         200:
 *           description: List of events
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
 *                       $ref: '#/components/schemas/Event'
 *         401:
 *           description: Unauthorized
 *
 *   /event/details-event/{id}:
 *     post:
 *       summary: Get event by ID
 *       tags: [Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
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
 *                     eventName: true
 *                     documentType: true
 *                     questionnaire: true
 *                     prerequisite: { include: { prerequisite: true } }
 *       responses:
 *         200:
 *           description: Event details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Event'
 *         401:
 *           description: Unauthorized
 *
 *   /event/add-event:
 *     post:
 *       summary: Add a new event
 *       tags: [Event]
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
 *               $ref: '#/components/schemas/EventCreate'
 *       responses:
 *         201:
 *           description: Event created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Event'
 *         401:
 *           description: Unauthorized
 *
 *   /event/update-event/{id}:
 *     put:
 *       summary: Update event by ID
 *       tags: [Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EventUpdate'
 *       responses:
 *         200:
 *           description: Event updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Event'
 *         401:
 *           description: Unauthorized
 *
 *   /event/delete-event/{id}:
 *     delete:
 *       summary: Delete event by ID
 *       tags: [Event]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Event deleted successfully
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-event', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId,1000];
        req.body.companyId = [req.headers['company'], ""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-event/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId,1000];
        req.body.companyId = [req.headers['company'], ""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-event', requestHandler(async (req, res) => {
    const { body } = req;
    req.body.createdBy = req.user.name;
    req.body.createdById = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    return eventService.addEvent(req);
}));

router.put('/update-event/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    req.body.updateBy = req.user.id;
    req.body.updateAt = new Date();
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    return eventService.updateEvent(req);
}));

router.delete('/delete-event/:id?', (req, res, next) => {
    return requestHandler(deleteData)(req, res, next);
});

module.exports = router;
