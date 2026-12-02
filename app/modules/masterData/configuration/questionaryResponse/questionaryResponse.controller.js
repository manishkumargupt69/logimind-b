const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const questionaryResponseService = require("./questionaryResponse.service");
const {
    validateSubmitQuestionaryResponse,
    validateSearchPayload,
} = require("./questionaryResponse.validator");

const {deleteData , fetchAllData , fetchById} = require("../../../../shared/helpers/masterCreator")({table: 'MST_CFG_QuestionaryResponse'})


/**
 * @swagger
 * tags:
 *   name: QuestionaryResponse
 *   description: Questionary response submission and lookup
 *
 * /questionaryResponse/add-questionaryResponse:
 *   post:
 *     summary: Save an inspection form response
 *     tags: [QuestionaryResponse]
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
 *             required: [questionaryConfigId, documentId, responses]
 *             properties:
 *               questionaryConfigId: { type: string, format: uuid }
 *               employeeId: { type: string, format: uuid, nullable: true }
 *               customerId: { type: string, format: uuid, nullable: true }
 *               vendorId: { type: string, format: uuid, nullable: true }
 *               status: { type: string, example: Pending, description: Quick code value from QuestionaryStatus. Defaults to Pending. }
 *               notifyVia: { type: string, enum: [Email, Sms, Whatsapp], nullable: true }
 *               subjectKey: { type: string, nullable: true, description: Required when notifyVia is provided }
 *               name: { type: string, nullable: true }
 *               email: { type: string, nullable: true }
 *               mobile: { type: string, nullable: true }
 *               lastResponseDate: { type: string, format: date-time, nullable: true }
 *               formId: { type: string, example: FORM_1779451250104 }
 *               documentId: { type: string, format: uuid }
 *               documentType: { type: string, example: Vehicle, description: Backward-compatible fallback when documentId is not sent }
 *               documentNumber: { type: string, example: HR55AB1234, description: Backward-compatible fallback when documentId is not sent }
 *               process: { type: string, example: Vehicle Inspection, description: Backward-compatible fallback when documentId is not sent }
 *               vehicleId: { type: string, format: uuid, nullable: true }
 *               tripId: { type: string, format: uuid, nullable: true }
 *               inspectionDate: { type: string, format: date-time }
 *               responses:
 *                 type: array
 *                 example:
 *                   - sectionId: 1
 *                     sectionTitle: Introduction
 *                     questions:
 *                       - questionId: 101
 *                         question: What is your name?
 *                         fieldType: text
 *                         mandatory: true
 *                         photoRequired: true
 *                         answer: santosbh
 *               remarks: { type: string }
 *     responses:
 *       200: { description: Inspection response saved successfully }
 *
 * /questionaryResponse/search-questionaryResponse:
 *   post:
 *     summary: Search inspection responses
 *     tags: [QuestionaryResponse]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     responses:
 *       200: { description: Inspection responses loaded successfully }
 *
 * /questionaryResponse/details-questionaryResponse/{id}:
 *   post:
 *     summary: Get inspection response by ID
 *     tags: [QuestionaryResponse]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Inspection response loaded successfully }
 *
 * /questionaryResponse/delete-questionaryResponse/{id}:
 *   delete:
 *     summary: Soft delete inspection response
 *     tags: [QuestionaryResponse]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Inspection response deleted successfully }
 */

router.all("*", authService.validate);

const resolveConfigSections = (record, lang) => {
    if (!record?.questionaryConfig) return record;
    const isHindi = (lang || 'en').toLowerCase() === 'hi';
    const cfg = record.questionaryConfig;
    return {
        ...record,
        questionaryConfig: {
            ...cfg,
            heading: isHindi && cfg.headingHi ? cfg.headingHi : cfg.heading,
            title: isHindi && cfg.titleHi ? cfg.titleHi : cfg.title,
            sections: isHindi && cfg.sectionsHi ? cfg.sectionsHi : cfg.sections,
        },
    };
};

router.post("/add-questionaryResponse", requestHandler(async (req) => {
    validateSubmitQuestionaryResponse(req.body);
    return questionaryResponseService.submitQuestionaryResponse(req.body, req.user);
}));

router.post('/search-questionaryResponse', (req, res, next) => {
    validateSearchPayload(req.body);
    if (!req.body.include) req.body.include = {};
    req.body.include.questionaryConfig = true;
    const lang = req.headers['lang'] || req.headers['accept-language'] || 'en';
    return requestHandler(async (innerReq) => {
        const result = await fetchAllData(innerReq);
        if (Array.isArray(result?.data?.data)) {
            result.data.data = result.data.data.map((r) => resolveConfigSections(r, lang));
        }
        return result;
    })(req, res, next);
});

router.post("/details-questionaryResponse/:id", (req, res, next) => {
    if (!req.body) req.body = {};
    if (!req.body.include) req.body.include = {};
    req.body.include.questionaryConfig = true;
    const lang = req.headers['lang'] || req.headers['accept-language'] || 'en';
    return requestHandler(async (innerReq) => {
        const result = await fetchById(innerReq);
        if (result?.data) {
            result.data = resolveConfigSections(result.data, lang);
        }
        return result;
    })(req, res, next);
});

router.delete("/delete-questionaryResponse/:id", (req, res, next) => {
    return requestHandler(deleteData)(req, res, next);
});

module.exports = router;
