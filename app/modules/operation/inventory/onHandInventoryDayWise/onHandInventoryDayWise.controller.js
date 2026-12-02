const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const { fetchAllData} = require("../../../../shared/helpers/masterCreator")({ table: 'INV_OnHand_DayWise' });

/**
 * @swagger
 * components:
 *   schemas:
 *     OnHandInventoryDayWise:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         itemGroupId:
 *           type: string
 *         itemSubGroupId:
 *           type: string
 *         itemId:
 *           type: string
 *         locationId:
 *           type: string
 *         storeId:
 *           type: string
 *         inventoryStatusId:
 *           type: string
 *         stockStatusId:
 *           type: string
 *         date:
 *           type: string
 *           format: date-time
 *         companyId:
 *           type: string
 *         clientId:
 *           type: integer
 *         openingQty:
 *           type: number
 *           format: float
 *         receivedQty:
 *           type: number
 *           format: float
 *         issuedQty:
 *           type: number
 *           format: float
 *         closingQty:
 *           type: number
 *           format: float
 *         createdAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         itemGroupId: "itemgroup-uuid"
 *         itemSubGroupId: "itemsubgroup-uuid"
 *         itemId: "item-uuid"
 *         locationId: "branch-uuid"
 *         storeId: "store-uuid"
 *         inventoryStatusId: "invstatus-uuid"
 *         stockStatusId: "stockstatus-uuid"
 *         date: "2026-01-13T00:00:00.000Z"
 *         companyId: "company-uuid"
 *         clientId: 1
 *         openingQty: 100
 *         receivedQty: 20
 *         issuedQty: 10
 *         closingQty: 110
 *         createdAt: "2026-01-13T10:00:00.000Z"
 */

/**
 * @swagger
 * tags:
 *   - name: OnHandInventoryDayWise
 *     description: On Hand Inventory Day Wise management APIs
 */

/**
 * @swagger
 * paths:
 *   /onHandInventoryDayWise/search-onHandInventoryDayWise:
 *     post:
 *       summary: Get all OnHandInventoryDayWise records
 *       tags: [OnHandInventoryDayWise]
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
 *                   example: date
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     itemId: "item-uuid"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                     date: ["2026-01-01", "2026-01-13"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     itemId: true
 *       responses:
 *         200:
 *           description: List of OnHandInventoryDayWise records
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
 *                       $ref: '#/components/schemas/OnHandInventoryDayWise'
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-onHandInventoryDayWise', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.locationId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});


module.exports = router;
