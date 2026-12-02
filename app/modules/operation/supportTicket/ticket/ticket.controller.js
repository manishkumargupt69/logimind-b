const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');
const { uploadTicketAttachment } = require('../../../../shared/files/multerUploader');
const commonUtility = require('../../../../shared/helpers/commonUtility');
const ticketService = require('./ticket.service');

const {
    fetchAllData,
    deleteData,
} = require('../../../../shared/helpers/masterCreator')({ table: 'OPS_ST_Ticket' });

const withTicketSearchSummary = async (result, where) => {
    if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
        return result;
    }

    const [summary, statusSummary] = where
        ? await Promise.all([
            ticketService.buildTicketSearchSummary(where),
            ticketService.buildTicketStatusSummary(where),
        ])
        : [
            {
                count: result.data.totalRecords,
                total: result.data.totalRecords,
                totalCount: result.data.totalRecords,
            },
            {
                total: result.data.totalRecords,
                byStatus: [],
            },
        ];

    return {
        ...result,
        data: {
            ...(result?.data || {}),
            statusSummary,
            summary: {
                ...(result?.data?.summary || {}),
                ...summary,
            },
        },
    };
};

const buildTicketSummaryWhere = (req) => {
    const where = {};

    if (req.user.role !== 'Super Admin') {
        where.clientId = req.user.clientId;
    } else if (req.body?.clientId !== undefined && req.body?.clientId !== null) {
        where.clientId = Array.isArray(req.body.clientId) ? { in: req.body.clientId } : req.body.clientId;
    }

    const companyId = req.user.role !== 'Super Admin' ? req.headers?.company : req.body?.companyId;
    if (companyId !== undefined && companyId !== null) {
        const incoming = Array.isArray(companyId) ? companyId : [companyId];
        const validIds = incoming.map(id => (id ? String(id).trim() : '')).filter(id => id !== '');
        const orConditions = [];
        if (validIds.length > 0) {
            orConditions.push({ companyId: { in: validIds } });
        }
        if (incoming.some(id => !id || String(id).trim() === '')) {
            orConditions.push({ companyId: null });
            orConditions.push({ companyId: '' });
        }
        if (orConditions.length > 0) {
            if (!where.AND) where.AND = [];
            where.AND.push({ OR: orConditions });
        }
    }

    const assignedToIdFilter = req.body?.filters?.assignedToId ?? req.body?.assignedToId ?? req.body?.search?.assignedToId;
    if (assignedToIdFilter !== undefined && assignedToIdFilter !== null && assignedToIdFilter !== '') {
        where.assignedToId = assignedToIdFilter;
    }

    if (req.body?._summaryScopeWhere) {
        if (!where.AND) where.AND = [];
        where.AND.push(req.body._summaryScopeWhere);
    }

    return where;
};

/**
 * @swagger
 * components:
 *   schemas:
 *     SupportTicketDashboardFilter:
 *       type: object
 *       properties:
 *         applicationId:
 *           type: string
 *         processId:
 *           type: string
 *         subProcessId:
 *           type: string
 *         departmentId:
 *           type: string
 *         assignedToId:
 *           type: string
 *         statusIds:
 *           type: array
 *           items:
 *             type: string
 *         priorityIds:
 *           type: array
 *           items:
 *             type: string
 *         dateFrom:
 *           type: string
 *           format: date-time
 *         dateTo:
 *           type: string
 *           format: date-time
 *     SupportTicketCreatePayload:
 *       type: object
 *       required:
 *         - type
 *         - problemTypeId
 *         - typeSummary
 *         - typeDetails
 *         - processId
 *         - subProcessId
 *         - priorityId
 *         - severityId
 *       properties:
 *         supportType:
 *           type: string
 *         referenceNumber:
 *           type: string
 *           nullable: true
 *           description: External system ticket reference number
 *           example: JIRA-1234
 *         appEnvironmentId:
 *           type: string
 *         appUrl:
 *           type: string
 *         applicationId:
 *           type: string
 *         type:
 *           type: string
 *           enum: [BUG, ENHANCEMENT, DATA_REQUEST, SUPPORT, OTHER]
 *         problemTypeId:
 *           type: string
 *         typeSummary:
 *           type: string
 *         typeDetails:
 *           type: string
 *         processId:
 *           type: string
 *         subProcessId:
 *           type: string
 *         departmentId:
 *           type: string
 *         priorityId:
 *           type: string
 *         severityId:
 *           type: string
 *         assignedToId:
 *           type: string
 *         reportedById:
 *           type: string
 *         dueDate:
 *           type: string
 *           format: date-time
 *         RCA:
 *           type: string
 *         repeat:
 *           type: boolean
 *         solutionProvide:
 *           type: string
 *         remarks:
 *           type: string
 *         branchId:
 *           type: string
 *     SupportTicketUpdatePayload:
 *       allOf:
 *         - $ref: '#/components/schemas/SupportTicketCreatePayload'
 *     SupportTicketSearchRequest:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *         limit:
 *           type: integer
 *           example: 20
 *         sortBy:
 *           type: string
 *           example: createdAt
 *         sortOrder:
 *           type: string
 *           enum: [asc, desc]
 *           example: desc
 *         search:
 *           type: object
 *           additionalProperties: true
 *         filters:
 *           type: object
 *           additionalProperties: true
 *         include:
 *           type: object
 *           additionalProperties: true
 *         Excel:
 *           type: boolean
 *           example: false
 *         Csv:
 *           type: boolean
 *           example: false
 *         Pdf:
 *           type: boolean
 *           example: false
 *     SupportTicketDashboardRequest:
 *       type: object
 *       properties:
 *         scope:
 *           type: string
 *           enum: [SELF, APPLICATION, TEAM]
 *           example: SELF
 *         filters:
 *           $ref: '#/components/schemas/SupportTicketDashboardFilter'
 *     SupportTicketDetailsRequest:
 *       type: object
 *       properties:
 *         include:
 *           type: object
 *           additionalProperties: true
 *           example:
 *             history: true
 *     SupportTicketMutationRequest:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string of ticket payload
 *         filesMeta:
 *           type: array
 *           items:
 *             type: string
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 * tags:
 *   - name: Support Ticket
 *     description: Support ticket management APIs
 */

/**
 * @swagger
 * /ticket/search-ticket:
 *   post:
 *     summary: Search support tickets
 *     tags: [Support Ticket]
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
 *             $ref: '#/components/schemas/SupportTicketSearchRequest'
 *     responses:
 *       200:
 *         description: Ticket list loaded successfully
 * /ticket/search-ticket-history-assigned:
 *   post:
 *     summary: Search tickets where a user appears in assignment history
 *     tags: [Support Ticket]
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
 *             $ref: '#/components/schemas/SupportTicketSearchRequest'
 *     responses:
 *       200:
 *         description: Ticket list loaded successfully
 * /ticket/dashboard-ticket:
 *   post:
 *     summary: Get support ticket dashboard data
 *     tags: [Support Ticket]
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
 *             $ref: '#/components/schemas/SupportTicketDashboardRequest'
 *     responses:
 *       200:
 *         description: Dashboard data loaded successfully
 * /ticket/details-ticket/{id}:
 *   post:
 *     summary: Get support ticket details
 *     tags: [Support Ticket]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SupportTicketDetailsRequest'
 *     responses:
 *       200:
 *         description: Ticket details loaded successfully
 * /ticket/add-ticket:
 *   post:
 *     summary: Create support ticket
 *     tags: [Support Ticket]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/SupportTicketMutationRequest'
 *     responses:
 *       200:
 *         description: Ticket created successfully
 * /ticket/update-ticket/{id}:
 *   put:
 *     summary: Update support ticket
 *     tags: [Support Ticket]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/SupportTicketMutationRequest'
 *     responses:
 *       200:
 *         description: Ticket updated successfully
 * /ticket/ticket-history/{id}:
 *   get:
 *     summary: Get support ticket history
 *     tags: [Support Ticket]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Ticket history loaded successfully
 * /ticket/ticket-chat/{id}:
 *   get:
 *     summary: Get support ticket chat timeline
 *     tags: [Support Ticket]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Ticket chat loaded successfully
 * /ticket/delete-ticket/{id}:
 *   delete:
 *     summary: Delete support ticket
 *     tags: [Support Ticket]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Ticket deleted successfully
 */

router.all('*', authService.validate);

router.post('/search-ticket', requestHandler(async (req) => {
    req.body = { ...(req.body || {}) };

    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers.company;
    }

    req.body = await ticketService.applyManagedTicketSearchScope(req.body, req.user);

    const summaryWhere = buildTicketSummaryWhere(req);
    const result = await fetchAllData(req);
    return withTicketSearchSummary(result, summaryWhere);
}));

router.post('/search-ticket-history-assigned', requestHandler(async (req) => {
    req.body = { ...(req.body || {}) };

    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers.company;
    }

    req.body = await ticketService.applyHistoryAssignedTicketSearchScope(req.body, req.user);

    const summaryWhere = buildTicketSummaryWhere(req);
    const result = await fetchAllData(req);
    return withTicketSearchSummary(result, summaryWhere);
}));

router.post('/dashboard-ticket', requestHandler(async (req) => {
    req.body = { ...(req.body || {}) };

    const clientId = req.user.role !== 'Super Admin' ? req.user.clientId : req.body.clientId;
    const companyId = req.user.role !== 'Super Admin' ? req.headers.company : req.body.companyId;

    return ticketService.getTicketDashboard({
        clientId,
        companyId,
        user: req.user,
        filters: req.body.filters || {},
        scope: req.body.scope || 'SELF',
    });
}));

const getTicketDetailsHandler = async (req) => {
    req.body = { ...(req.body || {}) };
    const clientId = req.user.role !== 'Super Admin' ? req.user.clientId : req.body?.clientId;
    const companyId = req.user.role !== 'Super Admin' ? req.headers.company : req.body?.companyId;
    const managedApplicationIds = await (req.user.role !== 'Super Admin'
        ? ticketService.getManagedApplicationIds({
            employeeId: req.user.employeeId,
            userId: req.user.id,
            email: req.user.email,
            clientId: req.user.clientId,
            companyId: req.headers.company || req.user.companyId,
        })
        : Promise.resolve([]));

    return ticketService.getTicketDetails({
        id: req.params.id,
        clientId,
        companyId,
        userId: req.user.id,
        employeeId: req.user.employeeId,
        managedApplicationIds,
        include: req.body.include || {},
        user: req.user,
    });
};

router.post('/details-ticket/:id', requestHandler(getTicketDetailsHandler));

router.post('/add-ticket', uploadTicketAttachment.array('files'), requestHandler(async (req) => {
    const body = req.body?.data ? JSON.parse(req.body.data) : { ...(req.body || {}) };
    const documents = await commonUtility.normalizeFilesMeta(req.body?.filesMeta);
    const files = req.files || [];

    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.headers.company;
    body.reportedById = body.reportedById || req.user.employeeId;
    body.branchId = body.branchId || req.headers.branch || req.user.branchId;

    return ticketService.addTicket(body, documents, files);
}));

router.put('/update-ticket/:id', uploadTicketAttachment.array('files'), requestHandler(async (req) => {
    const { id } = req.params;
    const body = req.body?.data ? JSON.parse(req.body.data) : { ...(req.body || {}) };
    const documents = await commonUtility.normalizeFilesMeta(req.body?.filesMeta);
    const files = req.files || [];

    body.updateAt = new Date();
    body.clientId = req.user.clientId;
    body.updateBy = req.user.id;
    body.updateByName = req.user.name;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.createdById = req.user.id;
    body.companyId = req.headers.company;
    body.branchId = body.branchId || req.headers.branch || req.user.branchId;

    return ticketService.updateTicket(id, body, documents, files);
}));

router.get('/ticket-history/:id', requestHandler(async (req) => {
    return ticketService.getTicketHistory(req.params.id);
}));

router.get('/ticket-chat/:id', requestHandler(async (req) => {
    return ticketService.getTicketChat(req.params.id);
}));

router.delete('/delete-ticket/:id', requestHandler(deleteData));

module.exports = router;
