const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");

const {
    fetchAllData,
    fetchById
} = require("../../../shared/helpers/masterCreator")({
    table: "OPS_CFR_Event"
});

/**
 * @swagger
 * components:
 *   schemas:
 *     CFREvent:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         cfrno:
 *           type: string
 *         AgndNo:
 *           type: string
 *         FromCity:
 *           type: string
 *         ToCity:
 *           type: string
 *         DOCKNO:
 *           type: string
 *         DOCKDT:
 *           type: string
 *           format: date-time
 *         PARTY_CODE:
 *           type: string
 *         EVENT_TYPE:
 *           type: string
 *         EVENTDATE:
 *           type: string
 *           format: date-time
 *         EVENT:
 *           type: string
 *         PackDate:
 *           type: string
 *           format: date-time
 *         PartyCode:
 *           type: string
 *         FinishGCGenerationBy:
 *           type: string
 *         FinishGCGenerationDate:
 *           type: string
 *           format: date-time
 *         DOCKDT_Entry:
 *           type: string
 *           format: date-time
 *         party_name:
 *           type: string
 *         LastEditBy:
 *           type: string
 *         EventDOCKDT:
 *           type: string
 *           format: date-time
 *         ARRIVE_DATE:
 *           type: string
 *           format: date-time
 *         VehicleNo:
 *           type: string
 *         DOCKET_STATUS:
 *           type: string
 *         IssueSlipDelivery:
 *           type: boolean
 *         PackingDate:
 *           type: string
 *           format: date-time
 *         Supervisor:
 *           type: string
 *         CSGNName:
 *           type: string
 *         CSGNCD:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         clientId:
 *           type: integer
 *
 * tags:
 *   - name: CFR Event
 *     description: CFR Event APIs
 */

/**
 * @swagger
 * /cfrEvent/search-cfrEvent:
 *   post:
 *     summary: Search CFR Events
 *     tags: [CFR Event]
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
 *                 example: 20
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *               search:
 *                 type: object
 *                 example:
 *                   cfrno: CFRGGN262700070
 *               filters:
 *                 type: object
 *                 example:
 *                   FromCity: Gurgaon / Gurugram
 *                   ToCity: Delhi
 *     responses:
 *       200:
 *         description: CFR Event List
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/CFREvent'
 */
/**
 * @swagger
 * /cfrEvent/details-cfrEvent/{id}:
 *   post:
 *     summary: Get CFR Event Details
 *     tags: [CFR Event]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: CFR Event Details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                 data:
 *                   $ref: '#/components/schemas/CFREvent'
 */

router.all("*", authService.validate);

router.post("/search-cfrEvent", (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-cfrEvent/:id", (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;