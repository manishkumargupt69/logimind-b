const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const JobSheetMechanics = require("./jobSheetMechanics.service");
const AppError = require("../../../../shared/errors/AppError");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const {
    fetchAllData,
} = require("../../../../shared/helpers/masterCreator")({ table: "FLT_Mechanics_Assigned_To_Jobsheet" });

/**
 * @swagger
 * tags:
 *   name: JobSheetMechanics
 *   description: Mechanic work tracking APIs
 *
 * /jobSheetMechanics/search-jobsheets:
 *   post:
 *     summary: Get all jobsheets assigned to a mechanic
 *     tags: [JobSheetMechanics]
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
 *             required: [mechanicId]
 *             properties:
 *               mechanicId:
 *                 type: string
 *                 format: uuid
 *               page:
 *                 type: integer
 *                 default: 1
 *               limit:
 *                 type: integer
 *                 default: 50
 *             example:
 *               mechanicId: "abc123-..."
 *               page: 1
 *               limit: 20
 *     responses:
 *       200:
 *         description: List of assigned jobsheets with work logs
 *
 * /jobSheetMechanics/start/{assignmentId}:
 *   put:
 *     summary: Start work on an assignment
 *     tags: [JobSheetMechanics]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [startDate]
 *             properties:
 *               startDate:
 *                 type: string
 *                 format: date-time
 *               remarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: Work started
 *
 * /jobSheetMechanics/hold/{assignmentId}:
 *   put:
 *     summary: Put work on hold
 *     tags: [JobSheetMechanics]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [holdDate]
 *             properties:
 *               holdDate:
 *                 type: string
 *                 format: date-time
 *               remarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: Work on hold
 *
 * /jobSheetMechanics/resume/{assignmentId}:
 *   put:
 *     summary: Resume work from hold
 *     tags: [JobSheetMechanics]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [resumeDate]
 *             properties:
 *               resumeDate:
 *                 type: string
 *                 format: date-time
 *               remarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: Work resumed
 *
 * /jobSheetMechanics/end/{assignmentId}:
 *   put:
 *     summary: End work and submit consumed quantity
 *     tags: [JobSheetMechanics]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [endDate, consumedQty]
 *             properties:
 *               endDate:
 *                 type: string
 *                 format: date-time
 *               consumedQty:
 *                 type: number
 *               remarks:
 *                 type: string
 *             example:
 *               endDate: "2026-05-29T18:00:00.000Z"
 *               consumedQty: 3.5
 *               remarks: "Job completed, 2 parts replaced"
 *     responses:
 *       200:
 *         description: Work completed
 * /jobSheetMechanics/work-item-materials/{assignmentId}:
 *   post:
 *     summary: Get all materials linked to mechanic's assigned work item
 *     tags: [JobSheetMechanics]
 *     parameters:
 *       - in: path
 *         name: assignmentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Materials list for the work item
 */

router.all("*", authService.validate);

router.post("/search-jobsheets", requestHandler(async (req) => {
    const mechanicId = req.user?.employee?.mechanicMasters?.id;

    if (!mechanicId) throw AppError.badRequest("Logged in user is not linked to a mechanic");

    return JobSheetMechanics.searchMechanicJobSheets({
        ...req.body,
        mechanicId,
    });
}));

router.put("/start/:assignmentId", uploadDocument.array("files"), requestHandler(async (req) => {
    const mechanicId = req.user?.employee?.mechanicMasters?.id;
    const body = req.body.data ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    return JobSheetMechanics.startWork(req.params.assignmentId, body, mechanicId, documents, files, req.user);
}));

router.put("/hold/:assignmentId", uploadDocument.array("files"), requestHandler(async (req) => {
    const mechanicId = req.user?.employee?.mechanicMasters?.id;
    const body = req.body.data ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    return JobSheetMechanics.holdWork(req.params.assignmentId, body, mechanicId, documents, files, req.user);
}));

router.put("/resume/:assignmentId", uploadDocument.array("files"), requestHandler(async (req) => {
    const mechanicId = req.user?.employee?.mechanicMasters?.id;
    const body = req.body.data ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    return JobSheetMechanics.resumeWork(req.params.assignmentId, body, mechanicId, documents, files, req.user);
}));

router.put("/end/:assignmentId", uploadDocument.array("files"), requestHandler(async (req) => {
    const mechanicId = req.user?.employee?.mechanicMasters?.id;
    const body = req.body.data ? JSON.parse(req.body.data) : req.body;
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    return JobSheetMechanics.endWork(req.params.assignmentId, body, mechanicId, documents, files, req.user);
}));

router.post("/work-item-materials/:assignmentId", requestHandler(async (req) => {
    return JobSheetMechanics.searchMechanicWorkItemMaterials(req.params.assignmentId);
}));

module.exports = router;