const router = require("express").Router();
const authService = require("../../../../auth/auth.service");
const { requestHandler } = require("../../../../shared/http/reqHandler");
const service = require("./cycleCount.service");

/**
 * @swagger
 * tags:
 *   - name: Cycle Count
 *     description: Inventory Cycle Count (FSN, ABC & Combined FSN_ABC Physical Stock Verification)
 *
 * components:
 *   schemas:
 *     CycleCountItemInput:
 *       type: object
 *       required:
 *         - itemId
 *         - countedQty
 *       properties:
 *         itemId:
 *           type: string
 *           format: uuid
 *         countedQty:
 *           type: number
 *           example: 15
 *         inventoryStatusId:
 *           type: string
 *           format: uuid
 *         stockStatusId:
 *           type: string
 *           format: uuid
 *         remarks:
 *           type: string
 *           example: "Good condition"
 *
 *     RecalculateClassificationInput:
 *       type: object
 *       properties:
 *         lookbackDays:
 *           type: integer
 *           default: 90
 *           example: 90
 *         itemIds:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *
 *     DueCycleCountItemsInput:
 *       type: object
 *       required:
 *         - locationId
 *       properties:
 *         locationId:
 *           type: string
 *           format: uuid
 *         storeId:
 *           type: string
 *           format: uuid
 *         date:
 *           type: string
 *           format: date
 *           example: "2026-12-31"
 *         abcCategory:
 *           type: string
 *           enum: [A, B, C]
 *         fsnCategory:
 *           type: string
 *           enum: [Fast-moving, Slow-moving, No-moving]
 *         fsn_abc:
 *           type: string
 *           example: "F_A"
 *         blindCount:
 *           type: boolean
 *           default: true
 *         includeZeroStock:
 *           type: boolean
 *           default: false
 *
 *     SubmitCycleCountInput:
 *       type: object
 *       required:
 *         - locationId
 *         - items
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Optional Draft cycle count ID to update/submit
 *         submit:
 *           type: boolean
 *           default: true
 *           description: Set false to save as Draft, true to Submit for approval
 *         countDate:
 *           type: string
 *           format: date
 *           example: "2026-12-31"
 *         locationId:
 *           type: string
 *           format: uuid
 *         storeId:
 *           type: string
 *           format: uuid
 *         remarks:
 *           type: string
 *           example: "Scheduled cycle count"
 *         items:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/CycleCountItemInput'
 *
 *     SearchCycleCountInput:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           default: 1
 *         limit:
 *           type: integer
 *           default: 10
 *         locationId:
 *           type: string
 *           format: uuid
 *         storeId:
 *           type: string
 *           format: uuid
 *         countType:
 *           type: string
 *           enum: [FSN_ABC, ABC, FSN]
 *         status:
 *           type: string
 *           example: "Submitted"
 *         countNumber:
 *           type: string
 *           example: "CC"
 *         fromDate:
 *           type: string
 *           format: date
 *         toDate:
 *           type: string
 *           format: date
 */

/**
 * @swagger
 * /cycleCount/recalculate-classification:
 *   post:
 *     summary: Recalculate item FSN, ABC, and fsn_abc classifications from inventory transactions and update Item Master
 *     tags: [Cycle Count]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RecalculateClassificationInput'
 *     responses:
 *       200:
 *         description: Item FSN and ABC classification updated successfully
 *
 * /cycleCount/due-items:
 *   post:
 *     summary: Get items due for cycle count at a branch/store based on FSN_ABC, ABC, or FSN schedule
 *     tags: [Cycle Count]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DueCycleCountItemsInput'
 *     responses:
 *       200:
 *         description: Due cycle count items fetched successfully
 *
 * /cycleCount/submit-count:
 *   post:
 *     summary: Save as Draft or Submit physical cycle count for items and calculate variance against OnHand stock
 *     tags: [Cycle Count]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SubmitCycleCountInput'
 *     responses:
 *       200:
 *         description: Cycle count submitted successfully
 *
 * /cycleCount/search-cycle-count:
 *   post:
 *     summary: Search and paginate cycle counts with filters
 *     tags: [Cycle Count]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SearchCycleCountInput'
 *     responses:
 *       200:
 *         description: Cycle counts fetched successfully
 *
 * /cycleCount/details-cycle-count/{id}:
 *   post:
 *     summary: Get details of a specific cycle count including all item lines and variance
 *     tags: [Cycle Count]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Cycle count ID
 *     responses:
 *       200:
 *         description: Cycle count details fetched successfully
 */

router.all("*", authService.validate);

router.post(
    "/recalculate-classification",
    requestHandler(async (req) => {
        const companyId = req.headers["company"];
        return service.recalculateClassification(req.body, req.user, companyId);
    })
);

router.post(
    "/due-items",
    requestHandler(async (req) => {
        const companyId = req.headers["company"];
        return service.getDueItemsForCycleCount(req.body, req.user, companyId);
    })
);

router.post(
    "/submit-count",
    requestHandler(async (req) => {
        const companyId = req.headers["company"];
        return service.submitCount(req.body, req.user, companyId);
    })
);

router.post(
    "/search-cycle-count",
    requestHandler(async (req) => {
        const companyId = req.headers["company"];
        return service.searchCycleCounts(req.body, req.user, companyId);
    })
);

router.post(
    "/details-cycle-count/:id",
    requestHandler(async (req) => {
        const companyId = req.headers["company"];
        return service.getCycleCountById(req.params.id, req.user, companyId);
    })
);

module.exports = router;
