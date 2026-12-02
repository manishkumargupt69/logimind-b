const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const statusHandlerService = require("../statusHandler/statusHandler.service");
const config = require("../../../../shared/config/config");
const { randomUUID } = require('crypto');
const autoTranslateService = require('../../../../shared/helpers/autoTranslateService');

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_CFG_QuestionaryConfig' });

/**
 * @swagger
 * tags:
 *   name: QuestionaryConfig
 *   description: Questionary configuration management
 *
 * components:
 *   schemas:
 *     InspectionQuestion:
 *       type: object
 *       required: [id, question, fieldType, mandatory]
 *       properties:
 *         id: { type: integer, example: 101 }
 *         question: { type: string, example: Is Box Damaged }
 *         fieldType: { type: string, example: radio }
 *         mandatory: { type: boolean, example: true }
 *         options:
 *           type: array
 *           items: { type: string }
 *           example: [Yes, No]
 *     InspectionSection:
 *       type: object
 *       required: [id, title, questions]
 *       properties:
 *         id: { type: integer, example: 1 }
 *         title: { type: string, example: Inspection }
 *         questions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InspectionQuestion'
 *     QuestionaryConfig:
 *       type: object
 *       required: [formId, heading, sections]
 *       properties:
 *         id: { type: string, format: uuid }
 *         formId: { type: string, example: FORM_1779451250104 }
 *         heading: { type: string, example: Inspection Form }
 *         title: { type: string, example: Need to inspect all the trip }
 *         module:
 *           type: string
 *           description: MST_GBL_Menu id for module
 *           example: 17f44681-53ea-4ce9-a237-8b8d1ca06aca
 *         subModule:
 *           type: string
 *           description: MST_GBL_Menu id for sub-module
 *           example: e3644d1a-e934-42de-86a7-a55101c65847
 *         component:
 *           type: string
 *           description: MST_GBL_Menu id for component
 *           example: 548a07f2-7c9e-4af1-87eb-711c879f05f5
 *         inspectionDate: { type: boolean, example: true }
 *         release:
 *           type: boolean
 *           example: false
 *           description: If true, target status is Released; otherwise Draft/current status is retained.
 *         statusId:
 *           type: string
 *           format: uuid
 *           readOnly: true
 *           description: Derived from MST_GBL_GeneralCode using codeType QuestionaryStatus.
 *         status:
 *           type: object
 *           readOnly: true
 *           description: Quick code relation object for status (MST_GBL_GeneralCode).
 *           properties:
 *             id: { type: string, format: uuid }
 *             codeType: { type: string, example: QuestionaryStatus }
 *             codeValue: { type: string, example: Draft }
 *         sections:
 *           type: array
 *           description: English sections (default)
 *           items:
 *             $ref: '#/components/schemas/InspectionSection'
 *         sectionsHi:
 *           type: array
 *           nullable: true
 *           description: Hindi version of sections (same structure). Pass lang=hi header to get this in the sections field.
 *           items:
 *             $ref: '#/components/schemas/InspectionSection'
 */

/**
 * @swagger
 * /questionaryConfig/search-questionaryConfig:
 *   post:
 *     summary: Search inspection form configs
 *     tags: [QuestionaryConfig]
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
 *               page: { type: integer, example: 1 }
 *               limit: { type: integer, example: 50 }
 *               sortBy: { type: string, example: createdAt }
 *               sortOrder: { type: string, enum: [asc, desc], example: desc }
 *               search:
 *                 type: object
 *                 example: { name: Inspection }
 *               filters:
 *                 type: object
 *                 example: { formId: FORM_1779451250104 }
 *     responses:
 *       200: { description: Inspection form configs loaded successfully }
 *
 * /questionaryConfig/details-questionaryConfig/{id}:
 *   post:
 *     summary: Get inspection form config by ID
 *     tags: [QuestionaryConfig]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Inspection form config loaded successfully }
 *
 * /questionaryConfig/add-questionaryConfig:
 *   post:
 *     summary: Add inspection form config
 *     tags: [QuestionaryConfig]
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
 *             $ref: '#/components/schemas/QuestionaryConfig'
 *     responses:
 *       200: { description: Inspection form config created successfully }
 *
 * /questionaryConfig/update-questionaryConfig/{id}:
 *   put:
 *     summary: Update inspection form config
 *     tags: [QuestionaryConfig]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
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
 *             $ref: '#/components/schemas/QuestionaryConfig'
 *     responses:
 *       200: { description: Inspection form config updated successfully }
 *
 * /questionaryConfig/delete-questionaryConfig/{id}:
 *   delete:
 *     summary: Soft delete inspection form config
 *     tags: [QuestionaryConfig]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: false
 *         schema: { type: string }
 *     responses:
 *       200: { description: Inspection form config deleted successfully }
 *
 * /questionaryConfig/launch-questionaryConfig/{id}:
 *   put:
 *     summary: Launch questionary config and create pending recipients in response table
 *     tags: [QuestionaryConfig]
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
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: array
 *             items:
 *               type: object
 *               properties:
 *                 launchType: { type: string, example: Customer }
 *                 employeeId: { type: string, format: uuid, nullable: true }
 *                 customerId: { type: string, format: uuid, nullable: true }
 *                 vendorId: { type: string, format: uuid, nullable: true }
 *                 name: { type: string, nullable: true }
 *                 email: { type: string, nullable: true }
 *                 contactNo: { type: string, nullable: true }
 *                 sendVia: { type: string, enum: [Email, Sms, Whatsapp], nullable: true }
 *                 lastResponseDate: { type: string, format: date-time, nullable: true }
 *     responses:
 *       200: { description: Questionary launched successfully }
 */

router.all('*', authService.validate);

const resolveSections = (record, lang) => {
    if (!record) return record;
    const useLang = (lang || 'en').toLowerCase();
    const isHindi = useLang === 'hi';
    const sections = isHindi && record.sectionsHi ? record.sectionsHi : record.sections;
    return {
        ...record,
        heading: isHindi && record.headingHi ? record.headingHi : record.heading,
        title: isHindi && record.titleHi ? record.titleHi : record.title,
        sections,
        headingHi: record.headingHi ?? null,
        titleHi: record.titleHi ?? null,
        sectionsHi: record.sectionsHi ?? null,
    };
};

router.post('/search-questionaryConfig', requestHandler(async (req) => {
    const lang = req.headers['lang'] || req.headers['accept-language'] || 'en';
    const result = await fetchAllData(req);
    if (result?.data?.data && Array.isArray(result.data.data)) {
        result.data.data = result.data.data.map((r) => resolveSections(r, lang));
    }
    return result;
}));

router.post('/details-questionaryConfig/:id', requestHandler(async (req) => {
    const lang = req.headers['lang'] || req.headers['accept-language'] || 'en';
    const result = await fetchById(req);
    if (result?.data) {
        result.data = resolveSections(result.data, lang);
    }
    return result;
}));

const QUESTIONARY_DOCUMENT_TYPE = 'QuestionaryConfig';
const QUESTIONARY_STATUS_CODE_TYPE = 'QuestionaryConfigStatus';
const QUESTIONARY_RESPONSE_STATUS_CODE_TYPE = 'QuestionaryResponseStatus';
const NOTIFICATION_MODE_MAP = {
    Email: 'email',
    Sms: 'sms',
    Whatsapp: 'whatsapp',
};

const buildQuestionaryResponseLink = (responseId, req) => {
    let baseUrl;
    if (req) {
        const forwardedProto = req.headers['x-forwarded-proto'];
        const protocol = (forwardedProto || req.protocol || 'http').split(',')[0].trim();
        const host = req.get('host');
        const forwardedPrefix = req.headers['x-forwarded-prefix'] || '';
        const prefix = forwardedPrefix.replace(/\/+$/, '');
        baseUrl = host ? `${protocol}://${host}${prefix}` : (config.publicFormBaseUrl || 'http://localhost:4200');
    } else {
        baseUrl = config.publicFormBaseUrl || 'http://localhost:4200';
    }
    return `${baseUrl.replace(/\/+$/, '')}/public-form/questionaryResponse/${responseId}`;
};

const findStatusByCodeValue = async (tx, codeValue, clientId, codeType = QUESTIONARY_STATUS_CODE_TYPE) => {
    if (!codeValue || typeof codeValue !== 'string') {
        throw AppError.badRequest('status is required');
    }

    const status = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType,
            codeValue: codeValue.trim(),
            OR: [{ clientId }, { clientId: 1000 }],
            deleted: false,
            isActive: true,
        },
        select: { id: true, codeValue: true },
    });

    if (!status) {
        throw AppError.notFound(`${codeValue} status not found`);
    }

    return status;
};

const resolveInitialStatus = async (tx, release, clientId) => {
    const statusName = release ? 'Released' : 'Draft';
    return findStatusByCodeValue(tx, statusName, clientId);
};

const translateText = (text) => {
    if (!text || typeof text !== 'string' || !text.trim()) return Promise.resolve(null);
    return autoTranslateService.translateToLanguage(text, 'hi', 'en').catch(() => null);
};

const translateSectionsToHindi = async (sections) => {
    if (!Array.isArray(sections)) return null;

    // Translate fixed field-label keys once
    const [titleLabelHi, questionLabelHi, optionsLabelHi] = await Promise.all([
        translateText('title'),
        translateText('question'),
        translateText('options'),
    ]);

    const result = [];
    for (const section of sections) {
        const titleHi = await translateText(section.title);
        const questionsHi = [];
        for (const q of (section.questions || [])) {
            const questionHi = await translateText(q.question);
            let optionsHi = null;
            if (Array.isArray(q.options) && q.options.length) {
                const translated = await Promise.all(q.options.map((o) => translateText(o)));
                // store as {key: originalEnglish, label: hindiTranslation} so frontend
                // can display Hindi but store/compare using the original English key
                optionsHi = q.options.map((o, i) => ({ key: o, label: translated[i] || o }));
            }
            questionsHi.push({
                ...q,
                // keep original English question as questionKey for reference
                questionLabel: questionLabelHi || 'प्रश्न',
                questionKey: q.question,
                question: questionHi || q.question,
                ...(optionsHi ? { optionsLabel: optionsLabelHi || 'विकल्प', options: optionsHi } : {}),
            });
        }
        result.push({
            ...section,
            // keep original English title as titleKey for reference
            titleLabel: titleLabelHi || 'शीर्षक',
            titleKey: section.title,
            title: titleHi || section.title,
            questions: questionsHi,
        });
    }
    return result;
};

const applyHindiTranslations = async (body) => {
    const [headingHi, titleHi, sectionsHi] = await Promise.all([
        translateText(body.heading),
        translateText(body.title),
        translateSectionsToHindi(body.sections),
    ]);
    if (headingHi) body.headingHi = headingHi;
    if (titleHi) body.titleHi = titleHi;
    if (sectionsHi) body.sectionsHi = sectionsHi;
};

router.post('/add-questionaryConfig', requestHandler(async (req) => {
    try {
        const body = { ...req.body };
        body.createdBy = req.user?.name || 'System';
        body.clientId = req.user?.clientId ?? 1000;
        body.createdByRole = req.user?.role;
        body.createdById = req.user?.id;
        const release = body.release === true || body.release === 'true';

        await applyHindiTranslations(body);

        const created = await prisma.$transaction(async (tx) => {
            const initialStatus = await resolveInitialStatus(tx, release, body.clientId);

            body.release = release;
            body.statusId = initialStatus.id;

            return tx.MST_CFG_QuestionaryConfig.create({ data: body });
        });

        return { message: 'Questionary config created successfully', data: created };
    } catch (err) {
        throw commonErrorHandler(err, 'QuestionaryConfig', 'AddQuestionaryConfig');
    }
}));

router.put('/update-questionaryConfig/:id', requestHandler(async (req) => {
    try {
        const { id } = req.params;
        const body = { ...req.body };
        delete body.id;

        const existing = await prisma.MST_CFG_QuestionaryConfig.findUnique({
            where: { id },
            include: {
                status: { select: { id: true, codeValue: true } },
            },
        });

        if (!existing) throw AppError.notFound('Questionary config not found');

        const release = body.release === true || body.release === 'true';
        await applyHindiTranslations(body);

        const updated = await prisma.$transaction(async (tx) => {
            const currentStatusCode = existing.status?.codeValue || 'Draft';
            const targetStatusCode = release ? 'Released' : currentStatusCode;

            const targetStatus = await findStatusByCodeValue(tx, targetStatusCode, existing.clientId);

            if (existing.statusId && targetStatus.id !== existing.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: QUESTIONARY_DOCUMENT_TYPE,
                    currentStatus: existing.statusId,
                    nextStatus: targetStatus.id,
                    clientId: existing.clientId,
                    companyId: body.companyId || existing.companyId,
                    tx,
                });
            }

            body.release = release;
            body.statusId = targetStatus.id;
            body.updateBy = req.user?.name || 'System';
            body.updateAt = new Date();

            return tx.MST_CFG_QuestionaryConfig.update({ where: { id }, data: body });
        });

        return { message: 'Questionary config updated successfully', data: updated };
    } catch (err) {
        throw commonErrorHandler(err, 'QuestionaryConfig', 'UpdateQuestionaryConfig');
    }
}));

router.put('/launch-questionaryConfig/:id', requestHandler(async (req) => {
    try {
        const { id } = req.params;
        const launchRows = Array.isArray(req.body) ? req.body : [];

        if (!launchRows.length) {
            throw AppError.badRequest('Launch payload must be a non-empty array');
        }

        const clientId = req.user?.clientId ?? 1000;
        const companyId = req.headers['company'] || null;

        const result = await prisma.$transaction(async (tx) => {
            const config = await tx.MST_CFG_QuestionaryConfig.findFirst({
                where: {
                    id,
                    clientId,
                    deleted: false,
                },
                select: { id: true, heading: true, headingHi: true, title: true, titleHi: true },
            });

            if (!config) {
                throw AppError.notFound('Questionary config not found');
            }

            const pendingStatus = await findStatusByCodeValue(
                tx,
                'Pending',
                clientId,
                QUESTIONARY_RESPONSE_STATUS_CODE_TYPE
            );

            const records = launchRows.map((row) => {
                const responseId = randomUUID();
                const responseLink = buildQuestionaryResponseLink(responseId, req);

                return {
                    id: responseId,
                    questionaryConfigId: id,
                    ...(row.employeeId ? { employeeId: row.employeeId } : {}),
                    ...(row.customerId ? { customerId: row.customerId } : {}),
                    ...(row.vendorId ? { vendorId: row.vendorId } : {}),
                    statusId: pendingStatus.id,
                    ...(row.sendVia ? { notifyVia: row.sendVia } : {}),
                    ...(row.name ? { name: row.name } : {}),
                    ...(row.email ? { email: row.email } : {}),
                    ...(row.contactNo ? { mobile: row.contactNo } : {}),
                    ...(row.lastResponseDate ? { lastResponseDate: new Date(row.lastResponseDate) } : {}),
                    responseLink,
                    responses: {},
                    createdByRole: req.user?.role || 'System',
                    createdById: req.user?.id || 'System',
                    createdBy: req.user?.name || 'System',
                    clientId,
                };
            });

            const created = await tx.MST_CFG_QuestionaryResponse.createMany({
                data: records,
            });

            const notificationSubject = config.heading || config.title || 'Questionary Launch';

            const notificationRows = launchRows
                .map((row, index) => {
                    const responseRecord = records[index];
                    const mode = NOTIFICATION_MODE_MAP[row.sendVia];
                    if (!mode) return null;

                    if (mode === 'email' && !row.email) return null;
                    if ((mode === 'sms' || mode === 'whatsapp') && !row.contactNo) return null;

                    const notificationMessage = `Questionary ${config.heading || config.title || id} has been launched. Please submit your response: ${responseRecord.responseLink}`;

                    return {
                        mode,
                        subject: mode === 'email' ? notificationSubject : null,
                        message: notificationMessage,
                        status: 'Pending',
                        ...(row.contactNo ? { mobile: row.contactNo } : {}),
                        ...(row.email ? { email: row.email } : {}),
                        meta: {
                            module: 'QuestionaryConfig',
                            questionaryConfigId: id,
                            questionaryResponseId: responseRecord.id,
                            responseLink: responseRecord.responseLink,
                            launchType: row.launchType || null,
                            employeeId: row.employeeId || null,
                            customerId: row.customerId || null,
                            vendorId: row.vendorId || null,
                            companyId,
                        },
                        createdByRole: req.user?.role || 'System',
                        createdById: req.user?.id || 'System',
                        createdBy: req.user?.name || 'System',
                        clientId,
                    };
                })
                .filter(Boolean);

            if (notificationRows.length) {
                await tx.SU_MNA_Msg.createMany({
                    data: notificationRows,
                });
            }

            return {
                launchedCount: created.count,
                notificationQueuedCount: notificationRows.length,
            };
        });

        return {
            message: 'Questionary launched successfully',
            data: {
                questionaryConfigId: id,
                launchedCount: result.launchedCount,
                notificationQueuedCount: result.notificationQueuedCount,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, 'QuestionaryConfig', 'LaunchQuestionaryConfig');
    }
}));

module.exports = router;
