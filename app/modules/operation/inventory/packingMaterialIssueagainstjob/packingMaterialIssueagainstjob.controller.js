const router = require("express").Router();
const authService = require("../../../../auth/auth.service");
const { requestHandler } = require("../../../../shared/http/reqHandler");
const service = require("./packingMaterialIssueagainstjob.service");

/**
 * @swagger
 * tags:
 *   - name: Packing Material Issue
 *     description: Generate and maintain packing material issue slips against booking orders
 *
 * components:
 *   schemas:
 *     PackingMaterialIssueDetailInput:
 *       type: object
 *       required: [itemId]
 *       properties:
 *         lineNo:
 *           type: integer
 *           example: 1
 *         itemId:
 *           type: string
 *           format: uuid
 *         itemCode:
 *           type: string
 *           nullable: true
 *         itemName:
 *           type: string
 *           nullable: true
 *         requiredQty:
 *           type: number
 *           format: float
 *           example: 10
 *         stockQty:
 *           type: number
 *           format: float
 *           example: 20
 *         allocatedQty:
 *           type: number
 *           format: float
 *           example: 10
 *         issuedQty:
 *           type: number
 *           format: float
 *           nullable: true
 *         uom:
 *           type: string
 *           nullable: true
 *           example: Nos
 *         itemTypeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         displayGhu:
 *           type: boolean
 *           default: false
 *         itemUsed:
 *           type: boolean
 *           default: false
 *         remarks:
 *           type: string
 *           nullable: true
 *
 *     PackingMaterialIssueGenerateInput:
 *       type: object
 *       required: [bookingRequestId]
 *       properties:
 *         bookingRequestId:
 *           type: string
 *           format: uuid
 *           description: Booking order ID to generate the packing material list for
 *         bookingJobId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         issueLocationId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         issueLocationName:
 *           type: string
 *           nullable: true
 *         materialDropLocation:
 *           type: string
 *           nullable: true
 *         materialDropDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         instructions:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         force:
 *           type: boolean
 *           description: Set true to regenerate even if an issue already exists
 *           default: false
 *         submit:
 *           type: boolean
 *           description: Set true to save and immediately approve (submit) the slip
 *           default: false
 *         details:
 *           type: array
 *           description: Optional manual detail rows; if omitted, rows are auto-calculated from article packing config
 *           items:
 *             $ref: '#/components/schemas/PackingMaterialIssueDetailInput'
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *
 *     PackingMaterialIssueCreateInput:
 *       type: object
 *       required: [bookingRequestId, details]
 *       properties:
 *         bookingRequestId:
 *           type: string
 *           format: uuid
 *         bookingJobId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         issueLocationId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         issueLocationName:
 *           type: string
 *           nullable: true
 *         materialDropLocation:
 *           type: string
 *           nullable: true
 *         materialDropDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         instructions:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         submit:
 *           type: boolean
 *           description: Set true to save and immediately approve (submit) the slip
 *           default: false
 *         details:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/PackingMaterialIssueDetailInput'
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *
 *     PackingMaterialIssueUpdateInput:
 *       type: object
 *       properties:
 *         issueSlipStatus:
 *           type: string
 *           nullable: true
 *         jobStatus:
 *           type: string
 *           nullable: true
 *         materialDropLocation:
 *           type: string
 *           nullable: true
 *         materialDropDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         instructions:
 *           type: string
 *           nullable: true
 *         issueLocationId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         issueLocationName:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         submit:
 *           type: boolean
 *           description: Set true to update and immediately approve (submit) the slip
 *           default: false
 *         details:
 *           type: array
 *           description: Replaces all existing detail rows when provided
 *           items:
 *             $ref: '#/components/schemas/PackingMaterialIssueDetailInput'
 *
 *     PackingMaterialIssueSearchInput:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           default: 1
 *         limit:
 *           type: integer
 *           default: 50
 *         bookingRequestId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         bookingNo:
 *           type: string
 *           nullable: true
 *         materialIssueNumber:
 *           type: string
 *           nullable: true
 *         issueSlipStatus:
 *           type: string
 *           nullable: true
 *           example: Created
 *         jobStatus:
 *           type: string
 *           nullable: true
 *           example: Started
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *
 * /packingMaterialIssueagainstjob/generate-packing-material-list:
 *   post:
 *     summary: Generate packing material list for selected order
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PackingMaterialIssueGenerateInput'
 *           example:
 *             bookingRequestId: "uuid-of-booking"
 *             issueLocationId: "uuid-of-branch"
 *             submit: false
 *             force: false
 *
 * /packingMaterialIssueagainstjob/search-packing-material-issue:
 *   post:
 *     summary: Search packing material issue slips
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PackingMaterialIssueSearchInput'
 *           example:
 *             page: 1
 *             limit: 50
 *             issueSlipStatus: "Created"
 *
 * /packingMaterialIssueagainstjob/details-packing-material-issue/{id}:
 *   post:
 *     summary: Get packing material issue slip details
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Packing material issue ID
 *
 * /packingMaterialIssueagainstjob/add-packing-material-issue:
 *   post:
 *     summary: Manually create packing material issue slip
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PackingMaterialIssueCreateInput'
 *           example:
 *             bookingRequestId: "uuid-of-booking"
 *             issueLocationId: "uuid-of-branch"
 *             submit: false
 *             details:
 *               - itemId: "uuid-of-item"
 *                 itemCode: "PKG-001"
 *                 itemName: "Bubble Wrap"
 *                 requiredQty: 5
 *                 allocatedQty: 5
 *                 uom: "Roll"
 *
 * /packingMaterialIssueagainstjob/update-packing-material-issue/{id}:
 *   put:
 *     summary: Update packing material issue slip and detail rows
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Packing material issue ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PackingMaterialIssueUpdateInput'
 *           example:
 *             remarks: "Updated remarks"
 *             submit: true
 *             details:
 *               - itemId: "uuid-of-item"
 *                 requiredQty: 5
 *                 allocatedQty: 5
 *                 uom: "Roll"
 *
 * /packingMaterialIssueagainstjob/approve-packing-material-issue/{id}:
 *   post:
 *     summary: Approve packing material issue slip
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Packing material issue ID
 *
 * /packingMaterialIssueagainstjob/cancel-packing-material-issue/{id}:
 *   post:
 *     summary: Cancel packing material issue slip
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Packing material issue ID
 *
 * /packingMaterialIssueagainstjob/reissue-packing-material-issue/{id}:
 *   post:
 *     summary: Reissue a new material issue slip linked to the same order
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Source packing material issue ID to reissue from
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               materialIssueNumber:
 *                 type: string
 *                 nullable: true
 *               jobNumber:
 *                 type: string
 *                 nullable: true
 *               details:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/PackingMaterialIssueDetailInput'
 *
 * /packingMaterialIssueagainstjob/delete-packing-material-issue/{id}:
 *   delete:
 *     summary: Soft delete packing material issue slip
 *     tags: [Packing Material Issue]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Packing material issue ID
 */

router.all("*", authService.validate);

router.post("/generate-packing-material-list", requestHandler(service.generateIssue));
router.post("/search-packing-material-issue", requestHandler(service.searchIssues));
router.post("/details-packing-material-issue/:id", requestHandler(service.getIssueById));
router.post("/add-packing-material-issue", requestHandler(service.createManualIssue));
router.put("/update-packing-material-issue/:id", requestHandler(service.updateIssue));
router.post("/approve-packing-material-issue/:id", requestHandler(service.approveIssue));
router.post("/cancel-packing-material-issue/:id", requestHandler(service.cancelIssue));
router.post("/reissue-packing-material-issue/:id", requestHandler(service.reissue));
router.delete("/delete-packing-material-issue/:id", requestHandler(service.softDeleteIssue));

module.exports = router;
