const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const service = require("./autoMailConfig.service");
const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_CFG_AutoMailConfig" });

/**
 * @swagger
 * tags:
 *   - name: Auto Mail Config
 *     description: Configure scheduled report and notification emails
 *
 * components:
 *   schemas:
 *     AutoMailConfigInput:
 *       type: object
 *       required:
 *         - mailType
 *         - roleIds
 *         - frequency
 *         - sendTime
 *       properties:
 *         mailType:
 *           type: string
 *           enum: [REPORT, NOTIFICATION]
 *           example: REPORT
 *         reportNameId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: GeneralCode id for report name. Required when mailType is REPORT.
 *         roleIds:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example: ["0155447c-ebbe-4a17-895b-bce3f054f64c"]
 *         frequency:
 *           type: string
 *           enum: [DAILY, WEEKLY, MONTHLY]
 *           example: WEEKLY
 *         sendTime:
 *           type: string
 *           description: Time in HH:mm 24-hour format.
 *           example: "09:30"
 *         dayOfWeek:
 *           type: integer
 *           nullable: true
 *           description: Required for WEEKLY. 0 = Sunday, 6 = Saturday.
 *           example: 1
 *         dayOfMonth:
 *           type: integer
 *           nullable: true
 *           description: Required for MONTHLY. Valid range 1-31.
 *           example: 5
 *         isActive:
 *           type: boolean
 *           example: true
 *     AutoMailConfig:
 *       allOf:
 *         - $ref: '#/components/schemas/AutoMailConfigInput'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             clientId:
 *               type: integer
 *             companyId:
 *               type: string
 *             createdBy:
 *               type: string
 *             createdById:
 *               type: string
 *             createdByRole:
 *               type: string
 *             createdAt:
 *               type: string
 *               format: date-time
 *             updateBy:
 *               type: string
 *               nullable: true
 *             updateAt:
 *               type: string
 *               format: date-time
 *               nullable: true
 *
 * /autoMailConfig/search-autoMailConfig:
 *   post:
 *     summary: Search auto mail configs
 *     tags: [Auto Mail Config]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page: { type: integer, example: 1 }
 *               limit: { type: integer, example: 50 }
 *               filters:
 *                 type: object
 *                 properties:
 *                   mailType: { type: string, enum: [REPORT, NOTIFICATION] }
 *                   frequency: { type: string, enum: [DAILY, WEEKLY, MONTHLY] }
 *                   reportNameId: { type: string }
 *                   isActive: { type: boolean }
 *     responses:
 *       200: { description: Auto mail configs fetched successfully }
 *
 * /autoMailConfig/details-autoMailConfig/{id}:
 *   post:
 *     summary: Get auto mail config by id
 *     tags: [Auto Mail Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Auto mail config fetched successfully }
 *       404: { description: Auto mail config not found }
 *
 * /autoMailConfig/add-autoMailConfig:
 *   post:
 *     summary: Add auto mail config
 *     tags: [Auto Mail Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AutoMailConfigInput'
 *     responses:
 *       200: { description: Auto mail config added successfully }
 *       400: { description: Invalid schedule or required field missing }
 *
 * /autoMailConfig/update-autoMailConfig/{id}:
 *   put:
 *     summary: Update auto mail config
 *     tags: [Auto Mail Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AutoMailConfigInput'
 *     responses:
 *       200: { description: Auto mail config updated successfully }
 *       404: { description: Auto mail config not found }
 *
 * /autoMailConfig/status-autoMailConfig/{id}:
 *   patch:
 *     summary: Activate or deactivate auto mail config
 *     tags: [Auto Mail Config]
 *     security: [{ TokenAuth: [] }, { CompanyHeader: [] }, { RoleHeader: [] }, { BranchHeader: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [isActive]
 *             properties:
 *               isActive: { type: boolean, example: false }
 *     responses:
 *       200: { description: Auto mail config status updated successfully }
 *       404: { description: Auto mail config not found }
 */

const getCompanyId = (req) => req.headers.company || req.headers["company"];

router.all("*", authService.validate);

router.post("/search-autoMailConfig", requestHandler(fetchAllData));

router.post("/details-autoMailConfig/:id", requestHandler(fetchById));

router.post("/add-autoMailConfig", requestHandler(async (req) => (
    service.addAutoMailConfig(req.body || {}, req.user, getCompanyId(req))
)));

router.put("/update-autoMailConfig/:id", requestHandler(async (req) => (
    service.updateAutoMailConfig(req.params.id, req.body || {}, req.user, getCompanyId(req))
)));

router.patch("/status-autoMailConfig/:id", requestHandler(async (req) => (
    service.updateAutoMailConfigStatus(req.params.id, req.body || {}, req.user, getCompanyId(req))
)));

module.exports = router;
