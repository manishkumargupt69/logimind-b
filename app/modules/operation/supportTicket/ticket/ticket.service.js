const commonErrorHandler = require('../../../../shared/errors/commonErrorHandler');
const commonUtility = require('../../../../shared/helpers/commonUtility');
const AppError = require('../../../../shared/errors/AppError');
const { mapAttachmentsWithSignedUrl } = require('../../../../shared/files/signedUrlResolver');
const { sendPushNotification } = require('../../../../jobs/notifications/notification.service');
const ticketRepository = require('./ticket.repository');
const { buildTicketCreateData, buildTicketUpdateData } = require('./ticket.mapper');

const ticketService = {};

const TICKET_INCLUDE = {
    application: true,
    process: true,
    subProcess: true,
    department: true,
    priority: true,
    severity: true,
    status: true,
    assignedTo: { select: { id: true, name: true, email: true } },
    reportedBy: { select: { id: true, fullName: true, employeeCode: true, email: true } },
    resolvedBy: { select: { id: true, name: true, email: true } },
    attachments: true,
};

const DASHBOARD_STATUS_COLOR_MAP = {
    open: '--orange-500',
    assigned: '--blue-500',
    inprogress: '--blue-500',
    'in progress': '--blue-500',
    resolved: '--green-500',
    closed: '--surface-500',
    draft: '--surface-500',
};

const DASHBOARD_PRIORITY_COLOR_MAP = {
    critical: '--red-500',
    high: '--orange-500',
    medium: '--blue-500',
    low: '--green-500',
};

const ACTIVE_STATUS_CODES = new Set(['OPEN', 'ASSIGNED', 'IN PROGRESS', 'INPROGRESS', 'DRAFT', 'REOPENED']);
const RESOLVED_STATUS_CODES = new Set(['RESOLVED']);
const CLOSED_STATUS_CODES = new Set(['CLOSED']);
const TERMINAL_STATUS_CODES = new Set(['RESOLVED', 'CLOSED']);

const normalizeCodeValue = (value) => String(value || '').trim().toUpperCase();
const REFERENCE_NUMBER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9\-_/#. ]*$/;
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
const minutesBetween = (from, to) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60));
const hoursBetween = (from, to) => Number((((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60))).toFixed(1));
const percent = (value, total) => (total > 0 ? Math.round((value / total) * 100) : 0);
const average = (values = [], fractionDigits = 0) => {
    if (!values.length) return 0;
    const result = values.reduce((sum, item) => sum + item, 0) / values.length;
    return Number(result.toFixed(fractionDigits));
};

const getDashboardScopeContext = async ({ user, scope = 'SELF' }) => {
    if (!user?.id) {
        return { selectedScope: 'SELF', availableScopes: ['SELF'], userIds: [], employeeIds: [], managedApplicationIds: [] };
    }

    const normalizedScope = String(scope || 'SELF').trim().toUpperCase();
    const availableScopes = ['SELF'];
    const managedApplicationIds = await getManagedApplicationIds({
        employeeId: user.employeeId,
        userId: user.id,
        email: user.email,
        clientId: user.clientId,
        companyId: user.companyId,
    });

    const hodDepartments = user.employeeId
        ? await ticketRepository.findHodDepartments({
            employeeId: user.employeeId,
            clientId: user.clientId,
            companyId: user.companyId,
        })
        : [];

    const isHod = hodDepartments.length > 0;
    const isApplicationHead = managedApplicationIds.length > 0;

    if (isApplicationHead) {
        availableScopes.push('APPLICATION');
    }

    if (isHod) {
        availableScopes.push('TEAM');
    }

    if (normalizedScope === 'APPLICATION' && isApplicationHead) {
        return {
            selectedScope: 'APPLICATION',
            availableScopes,
            userIds: [],
            employeeIds: [],
            managedApplicationIds,
        };
    }

    if (!isHod || normalizedScope === 'SELF') {
        return {
            selectedScope: 'SELF',
            availableScopes,
            userIds: [user.id],
            employeeIds: [user.employeeId].filter(Boolean),
            managedApplicationIds: [],
        };
    }

    const teamEmployeeIds = await ticketRepository.findTeamEmployees({
        clientId: user.clientId,
        companyId: user.companyId,
        departmentIds: hodDepartments.map((department) => department.id),
        excludeEmployeeId: user.employeeId,
    });

    const teamUsers = await ticketRepository.findActiveUsersByEmployeeIds({
        clientId: user.clientId,
        companyId: user.companyId,
        employeeIds: teamEmployeeIds.map((employee) => employee.id),
    });

    return {
        selectedScope: 'TEAM',
        availableScopes,
        userIds: teamUsers.map((teamUser) => teamUser.id),
        employeeIds: teamEmployeeIds.map((employee) => employee.id),
        managedApplicationIds: [],
    };
};

const buildTicketDashboardWhere = ({ clientId, companyId, filters = {}, userId, managedApplicationIds = [] }) => {
    const and = [];

    if (clientId !== undefined && clientId !== null) {
        and.push({ clientId });
    }

    if (companyId) {
        and.push({ companyId });
    }

    if (userId) {
        and.push(buildManagedTicketAccessFilter(userId, managedApplicationIds));
    }

    if (filters.applicationId) and.push({ applicationId: filters.applicationId });
    if (filters.processId) and.push({ processId: filters.processId });
    if (filters.subProcessId) and.push({ subProcessId: filters.subProcessId });
    if (filters.departmentId) and.push({ departmentId: filters.departmentId });
    if (filters.assignedToId) and.push({ assignedToId: filters.assignedToId });
    if (Array.isArray(filters.statusIds) && filters.statusIds.length > 0) and.push({ statusId: { in: filters.statusIds } });
    if (Array.isArray(filters.priorityIds) && filters.priorityIds.length > 0) and.push({ priorityId: { in: filters.priorityIds } });

    if (filters.dateFrom || filters.dateTo) {
        const createdAt = {};
        if (filters.dateFrom) createdAt.gte = new Date(filters.dateFrom);
        if (filters.dateTo) createdAt.lte = new Date(filters.dateTo);
        and.push({ createdAt });
    }

    if (!and.length) {
        return {};
    }

    return { AND: and };
};

const buildDashboardActorFilter = (userIds = [], employeeIds = []) => ({
    OR: [
        ...(employeeIds.length > 0 ? [{ reportedById: { in: employeeIds } }] : []),
        ...(userIds.length > 0 ? [{ assignedToId: { in: userIds } }] : []),
        ...(userIds.length > 0 ? [{ resolvedById: { in: userIds } }] : []),
    ],
});

const buildDashboardApplicationFilter = (applicationIds = []) => ({
    applicationId: { in: applicationIds },
});

const buildTicketDetailsInclude = (requestedInclude = {}) => ({
    ...TICKET_INCLUDE,
    problemType: true,
    company: true,
    ...requestedInclude,
    ...(requestedInclude?.history
        ? {
            history: requestedInclude.history === true
                ? {
                    orderBy: { changedAt: 'desc' },
                    include: {
                        changedByUser: {
                            select: { id: true, name: true, email: true },
                        },
                    },
                }
                : requestedInclude.history,
        }
        : {}),
});

const getRecentActivityTime = (ticket) => ticket.updateAt || ticket.resolvedAt || ticket.createdAt;

const getTicketModuleLabel = (ticket) => (
    ticket.application?.applicationName
    || ticket.process?.name
    || ticket.subProcess?.name
    || ticket.department?.name
    || 'Support'
);

const getAssigneeRoleLabel = (user) => (
    user?.employee?.designation?.codeValue
    || user?.defaultRoleName
    || user?.role
    || 'User'
);

const getFirstResponseMinutes = (ticket) => {
    const histories = Array.isArray(ticket.history) ? [...ticket.history] : [];
    const firstResponse = histories
        .filter((item) => item.changedAt && new Date(item.changedAt).getTime() >= new Date(ticket.createdAt).getTime())
        .sort((a, b) => new Date(a.changedAt) - new Date(b.changedAt))
        .find((item) => item.assignedTo || item.status);

    return firstResponse ? minutesBetween(ticket.createdAt, firstResponse.changedAt) : null;
};

const parseHistoryChanges = (changes) => {
    if (!changes) return null;
    if (typeof changes === 'object') return changes;

    try {
        return JSON.parse(changes);
    } catch {
        return null;
    }
};

const getHistoryStatusValue = (historyItem, changes) => (
    historyItem?.status
    || changes?.statusId?.to
    || changes?.status
    || null
);

const getHistoryAssignedValue = (historyItem, changes) => (
    historyItem?.assignedTo
    || changes?.assignedToId?.to
    || changes?.assignedTo
    || null
);

const normalizeTicketHistory = (history = []) => {
    if (!Array.isArray(history)) return [];

    const indexedHistory = history.map((item, index) => ({ item, index }));
    const oldestFirst = [...indexedHistory].sort((a, b) => {
        const left = new Date(a.item?.changedAt || 0).getTime();
        const right = new Date(b.item?.changedAt || 0).getTime();
        return left - right;
    });

    let currentStatus = null;
    let currentAssignedTo = null;
    const normalizedByIndex = new Map();

    oldestFirst.forEach(({ item, index }) => {
        const changes = parseHistoryChanges(item?.changes);
        currentStatus = getHistoryStatusValue(item, changes) || currentStatus;
        currentAssignedTo = getHistoryAssignedValue(item, changes) || currentAssignedTo;

        normalizedByIndex.set(index, {
            ...item,
            changes,
            status: currentStatus,
            assignedTo: currentAssignedTo,
            assigned: currentAssignedTo,
        });
    });

    return indexedHistory.map(({ index }) => normalizedByIndex.get(index));
};

const getHistoryRemarkValue = (historyItem, changes) => (
    historyItem?.remarks
    || changes?.remarks?.to
    || changes?.remarks
    || null
);

const buildTicketChatMessage = (historyItem, changes) => {
    const remark = getHistoryRemarkValue(historyItem, changes);
    if (remark) return remark;

    return null;
};

const normalizeTicketChat = (history = []) => history
    .map((item) => {
        const changes = parseHistoryChanges(item?.changes) || {};
        const message = buildTicketChatMessage(item, changes);

        if (!message) return null;

        return {
            message,
            changedAt: item.changedAt,
            sender: item.changedByUser?.name || item.changedByName,
            senderId: item.changedByUser?.id || item.changedBy,
        };
    })
    .filter(Boolean);

const getSlaBreached = (ticket, now = new Date()) => {
    if (!ticket?.dueDate) return false;

    const terminalDate = ticket.resolvedAt || null;
    const compareDate = terminalDate || now;
    return new Date(compareDate).getTime() > new Date(ticket.dueDate).getTime();
};

const getWithinSla = (ticket, now = new Date()) => {
    if (!ticket?.dueDate) return null;
    return !getSlaBreached(ticket, now);
};

const getEmptyTicketSearchSummary = () => ({
    count: 0,
    total: 0,
    totalCount: 0,
    totalAssign: 0,
    totalAssigned: 0,
    totalOpen: 0,
    totalInProgress: 0,
    totalResolved: 0,
    totalClosed: 0,
    totalUnassigned: 0,
    totalOverdue: 0,
});

const buildStatusIdBuckets = async (where = {}) => {
    const statusGroups = await ticketRepository.groupTicketsByStatus(where);

    if (!statusGroups.length) {
        return [];
    }

    const statuses = await ticketRepository.findGeneralCodesByIds(statusGroups.map((group) => group.statusId).filter(Boolean));

    const statusById = new Map(statuses.map((status) => [status.id, status]));

    return statusGroups.map((group) => ({
        statusId: group.statusId,
        statusName: statusById.get(group.statusId)?.codeValue || 'Unknown',
        statusCode: normalizeCodeValue(statusById.get(group.statusId)?.codeValue),
        count: group._count?._all || 0,
    }));
};

const buildTicketSearchSummary = async (where = {}) => {
    const now = new Date();
    const summary = getEmptyTicketSearchSummary();

    const [
        totalCount,
        totalAssigned,
        totalUnassigned,
        statusBuckets,
        overdueStatusBuckets,
    ] = await Promise.all([
        ticketRepository.countTickets(where),
        ticketRepository.countTickets({ AND: [where, { assignedToId: { not: null } }] }),
        ticketRepository.countTickets({ AND: [where, { assignedToId: null }] }),
        buildStatusIdBuckets(where),
        buildStatusIdBuckets({ AND: [where, { dueDate: { lt: now } }] }),
    ]);

    summary.count = totalCount;
    summary.total = totalCount;
    summary.totalCount = totalCount;
    summary.totalAssign = totalAssigned;
    summary.totalAssigned = totalAssigned;
    summary.totalUnassigned = totalUnassigned;

    statusBuckets.forEach(({ statusCode, count }) => {
        const isInProgress = statusCode === 'IN PROGRESS' || statusCode === 'INPROGRESS' || statusCode === 'ASSIGNED';
        const isOpen = ACTIVE_STATUS_CODES.has(statusCode) && !isInProgress;

        if (isOpen) summary.totalOpen += count;
        if (isInProgress) summary.totalInProgress += count;
        if (RESOLVED_STATUS_CODES.has(statusCode)) summary.totalResolved += count;
        if (CLOSED_STATUS_CODES.has(statusCode)) summary.totalClosed += count;
    });

    summary.totalOverdue = overdueStatusBuckets.reduce((total, { statusCode, count }) => (
        TERMINAL_STATUS_CODES.has(statusCode) ? total : total + count
    ), 0);

    return summary;
};

const buildTicketStatusSummary = async (where = {}) => {
    const [total, statusBuckets] = await Promise.all([
        ticketRepository.countTickets(where),
        buildStatusIdBuckets(where),
    ]);

    return {
        total,
        byStatus: statusBuckets.map(({ statusId, statusName, count }) => ({
            statusId,
            statusName,
            count,
        })),
    };
};

const getManagedApplicationIds = async ({ employeeId, userId, email, clientId, companyId }) => {
    const headIds = new Set([employeeId, userId].filter(Boolean));
    let userEmail = email || null;

    if ((!employeeId || !userEmail) && userId) {
        const user = await ticketRepository.findUserIdentity(userId);

        if (user?.employeeId) headIds.add(user.employeeId);
        if (!userEmail && user?.email) userEmail = user.email;
    }

    if (userEmail) {
        const employee = await ticketRepository.findEmployeeByEmail({
            email: userEmail,
            clientId,
            companyId,
        });

        if (employee?.id) headIds.add(employee.id);
    }

    const scopedHeadIds = [...headIds].filter(Boolean);
    if (!scopedHeadIds.length) return [];

    const applications = await ticketRepository.findManagedApplications({
        headIds: scopedHeadIds,
        clientId,
    });

    return applications.map((application) => application.id);
};

const getHodDepartmentIds = async ({ employeeId, clientId, companyId }) => {
    if (!employeeId) return [];

    const hodDepartments = await ticketRepository.findHodDepartments({
        employeeId,
        clientId,
        companyId,
    });

    return hodDepartments.map((department) => department.id);
};

const buildManagedTicketAccessFilter = (userId, managedApplicationIds = [], employeeId = null, departmentIds = []) => ({
    OR: [
        { createdById: userId },
        ...(employeeId ? [{ reportedById: employeeId }] : []),
        { assignedToId: userId },
        { resolvedById: userId },
        ...(departmentIds.length > 0 ? [{ departmentId: { in: departmentIds } }] : []),
        ...(managedApplicationIds.length > 0 ? [{ applicationId: { in: managedApplicationIds } }] : []),
    ],
});

const applyManagedTicketSearchScope = async (body = {}, user = {}) => {
    if (user?.role === 'Super Admin' || user?.isAdmin === true) {
        return body;
    }

    const defaultOrConditions = [
        { createdById: user.id },
        ...(user?.employeeId ? [{ reportedById: user.employeeId }] : []),
        { assignedToId: user.id },
        { resolvedById: user.id },
    ];

    if (user?.employeeId) {
        const hodDepartmentIds = await getHodDepartmentIds({
            employeeId: user.employeeId,
            clientId: user.clientId,
            companyId: user.companyId,
        });

        if (hodDepartmentIds.length > 0) {
            defaultOrConditions.push({
                departmentId: { in: hodDepartmentIds },
            });
        }
    }

    const managedApplicationIds = await getManagedApplicationIds({
        employeeId: user.employeeId,
        userId: user.id,
        email: user.email,
        clientId: user.clientId,
        companyId: body.companyId || user.companyId,
    });
    if (managedApplicationIds.length > 0) {
        defaultOrConditions.push({
            applicationId: { in: managedApplicationIds },
        });
    }

    const summaryScopeWhere = { OR: defaultOrConditions };

    const filters = { ...(body.filters || {}) };
    if (filters.assignedToId) {
        return {
            ...body,
            _summaryScopeWhere: summaryScopeWhere,
        };
    }

    const existingAnd = Array.isArray(filters.AND)
        ? filters.AND
        : (filters.AND ? [filters.AND] : []);

    filters.AND = [
        ...existingAnd,
        { OR: defaultOrConditions },
    ];

    return {
        ...body,
        filters,
        _summaryScopeWhere: summaryScopeWhere,
    };
};

const applyHistoryAssignedTicketSearchScope = async (body = {}, user = {}) => {
    const filters = { ...(body.filters || {}) };
    const userId = user.id;

    if (!userId) {
        throw AppError.badRequest('Authenticated user is required');
    }

    const actorConditions = [
        { createdById: userId },
        { assignedToId: userId },
        {
            history: {
                some: {
                    assignedToId: userId,
                },
            },
        },
    ];

    if (user.employeeId) {
        actorConditions.push({ reportedById: user.employeeId });
    }

    const existingRawWhere = body._rawWhere || {};
    const existingAnd = Array.isArray(existingRawWhere.AND)
        ? existingRawWhere.AND
        : (existingRawWhere.AND ? [existingRawWhere.AND] : []);

    return {
        ...body,
        filters,
        _rawWhere: {
            ...existingRawWhere,
            AND: [
                ...existingAnd,
                { OR: actorConditions },
            ],
        },
        _summaryScopeWhere: { OR: actorConditions },
    };
};

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

const findSupportSetup = async (input = {}, tx, select) => {
    const { applicationId, processId, subProcessId, departmentId, clientId } = input;

    if (!applicationId && !processId && !subProcessId) return null;

    const filters = {
        deleted: false,
        ...(applicationId ? { applicationId } : {}),
        ...(processId ? { processId } : {}),
        ...(hasOwn(input, 'subProcessId') ? { subProcessId: subProcessId || null } : {}),
        ...(departmentId ? { departmentId } : {}),
    };

    const scopedOr = [];
    if (clientId !== undefined && clientId !== null) {
        scopedOr.push({ ...filters, clientId });
    }
    scopedOr.push({ ...filters, clientId: 1000 });

    return ticketRepository.findSupportSetup({
        scopedOr,
        select,
    }, tx);
};

const calculateDueDate = async ({ priorityId, applicationId, processId, subProcessId, departmentId, clientId }, tx) => {
    try {
        const priority = priorityId
            ? await ticketRepository.findGeneralCodeById(priorityId, { codeValue: true }, tx)
            : null;

        if (!subProcessId && !applicationId) {
            const defaultHours = { Urgent: 4, High: 24, Medium: 48, Low: 72, NTH: 168 };
            const hours = defaultHours[priority?.codeValue] || 24;
            return new Date(Date.now() + hours * 60 * 60 * 1000);
        }

        const supportSetup = await findSupportSetup({
            applicationId,
            processId,
            subProcessId,
            departmentId,
            clientId,
        }, tx, {
            L1ResolutionTime: true,
        });

        const resolutionHours = supportSetup?.L1ResolutionTime || 24;
        return new Date(Date.now() + resolutionHours * 60 * 60 * 1000);
    } catch (_) {
        return new Date(Date.now() + 24 * 60 * 60 * 1000);
    }
};

const autoAssignTicket = async ({ applicationId, processId, subProcessId, departmentId, clientId }, tx) => {
    if (!applicationId) return null;

    try {
        let applicationSupportSetup = await findSupportSetup({
            applicationId,
            processId,
            subProcessId,
            departmentId,
            clientId,
        }, tx, {
            L1SupportPersonId: true,
        });

        if (!applicationSupportSetup && subProcessId) {
            applicationSupportSetup = await findSupportSetup({
                applicationId,
                processId,
                subProcessId: null,
                departmentId,
                clientId,
            }, tx, {
                L1SupportPersonId: true,
            });
        }

        return applicationSupportSetup?.L1SupportPersonId || null;
    } catch (_) {
        return null;
    }
};

const findStatusId = async (statusValue, { clientId, companyId }, tx) => {
    const statusScopeFilters = [];

    if (clientId !== undefined && clientId !== null && companyId) {
        statusScopeFilters.push({ clientId, companyId });
    }

    if (clientId !== undefined && clientId !== null) {
        statusScopeFilters.push({ clientId, companyId: null });
    }

    if (companyId) {
        statusScopeFilters.push({ clientId: 1000, companyId });
    }

    statusScopeFilters.push({ clientId: 1000, companyId: null });
    statusScopeFilters.push({ clientId: null, companyId: null });

    const status = await ticketRepository.findStatusByValue({ statusValue, statusScopeFilters }, tx);

    return status?.id || null;
};

const determineStatus = async ({ assignedToId, clientId, companyId }, tx) => {
    const preferredStatus = assignedToId ? 'Assigned' : 'Draft';
    let statusId = await findStatusId(preferredStatus, { clientId, companyId }, tx);

    if (!statusId && preferredStatus === 'Assigned') {
        statusId = await findStatusId('Draft', { clientId, companyId }, tx);
    }

    if (!statusId) {
        throw AppError.badRequest(`Support ticket status master is not configured for ${preferredStatus}`);
    }

    return statusId;
};

const resolveHistoryAssignedTo = (changes, meta = {}) => {
    if (changes?.assignedToId && typeof changes.assignedToId === 'object') {
        return changes.assignedToId.to || null;
    }

    return changes?.assignedTo || meta.assignedTo || null;
};

const resolveHistoryAssignedToId = (changes, meta = {}) => {
    if (changes?.assignedToId && typeof changes.assignedToId === 'object') {
        return Object.prototype.hasOwnProperty.call(changes.assignedToId, 'toId')
            ? changes.assignedToId.toId
            : null;
    }

    return changes?.assignedToId || meta.assignedToId || null;
};

const createTicketHistory = async (ticketId, changes, userId, userName, tx, meta = {}) => {
    const assignedTo = resolveHistoryAssignedTo(changes, meta);
    const assignedToId = resolveHistoryAssignedToId(changes, meta);

    return ticketRepository.createTicketHistory({
        ticketId,
        changes: JSON.stringify(changes || {}),
        changedBy: userId,
        changedByName: userName,
        changedAt: new Date(),
        status: changes?.statusId?.to || changes?.status || null,
        ...(meta?.remarks ? { remarks: meta.remarks } : {}),
        ...(assignedTo ? { assignedTo } : {}),
        ...(assignedToId ? { assignedToId } : {}),
    }, tx);
};

const validateReportedById = async ({ reportedById, clientId, companyId }, tx) => {
    if (!reportedById) {
        throw AppError.badRequest('reportedById is required');
    }

    const reportedByEmployee = await ticketRepository.findEmployeeByIdScope({
        employeeId: reportedById,
        clientId,
        companyId,
    });

    if (!reportedByEmployee) {
        throw AppError.badRequest('Invalid reportedById.');
    }
};

const normalizeTicketReferenceNumber = (body = {}) => {
    if (!Object.prototype.hasOwnProperty.call(body, 'referenceNumber')) return;

    if (body.referenceNumber === null || body.referenceNumber === undefined || String(body.referenceNumber).trim() === '') {
        body.referenceNumber = null;
        return;
    }

    const referenceNumber = String(body.referenceNumber).trim();
    if (!REFERENCE_NUMBER_PATTERN.test(referenceNumber)) {
        throw AppError.badRequest('Reference# must be alphanumeric');
    }

    body.referenceNumber = referenceNumber;
};

const trackChanges = async (oldData, newData) => {
    const changes = {};
    const fieldsToTrack = [
        'supportType',
        'referenceNumber',
        'appEnvironmentId',
        'appUrl',
        'applicationId',
        'type',
        'problemTypeId',
        'typeSummary',
        'typeDetails',
        'processId',
        'subProcessId',
        'departmentId',
        'priorityId',
        'severityId',
        'statusId',
        'assignedToId',
        'reportedById',
        'dueDate',
        'RCA',
        'repeat',
        'solutionProvide',
        'resolvedById',
        'resolvedAt',
    ];

    for (const field of fieldsToTrack) {
        if (newData[field] !== undefined && oldData[field] !== newData[field]) {
            changes[field] = {
                from: oldData[field],
                to: newData[field],
            };
        }
    }

    return Object.keys(changes).length > 0 ? changes : null;
};

const applyResolvedHistoryValues = (changes, existingTicket, updatedTicket) => {
    if (!changes) return null;

    const resolvedChanges = { ...changes };

    if (resolvedChanges.statusId) {
        resolvedChanges.statusId = {
            from: existingTicket?.status?.codeValue || null,
            to: updatedTicket?.status?.codeValue || null,
            fromId: existingTicket?.statusId || null,
            toId: updatedTicket?.statusId || null,
        };
    }

    if (resolvedChanges.assignedToId) {
        resolvedChanges.assignedToId = {
            from: existingTicket?.assignedTo?.name || existingTicket?.assignedTo?.email || null,
            to: updatedTicket?.assignedTo?.name || updatedTicket?.assignedTo?.email || null,
            fromId: existingTicket?.assignedToId || null,
            toId: updatedTicket?.assignedToId || null,
        };
    }

    return resolvedChanges;
};

const getTicketAssignmentRecipient = async ({ userId, clientId, companyId }, tx) => {
    if (!userId) return null;

    return ticketRepository.findAssignmentRecipient({ userId, clientId, companyId }, tx);
};

const buildNotificationActor = (body = {}) => ({
    createdByRole: body.updateByRole || body.createdByRole,
    createdById: body.updateBy || body.createdById,
    createdBy: body.updateByName || body.createdBy || null,
});

const buildTicketAssignmentNotificationPayload = ({
    ticket,
    assignedUser,
    actor,
    action,
}) => {
    const fcmToken =  assignedUser?.loginHistory?.[0]?.fcmToken || null;
    if (!fcmToken) return null;
    
    const normalizedAction = action === 'updated' ? 'reassigned' : 'assigned';
    const ticketLabel = ticket?.ticketNumber || 'Support ticket';
    const summary = ticket?.typeSummary ? ` - ${ticket.typeSummary}` : '';

    return {
        token: fcmToken,
        title: 'Ticket Assigned',
        body: `${ticketLabel}${summary} has been ${normalizedAction} to you.`,
        userId: assignedUser.id,
        mobile: assignedUser.mobile || null,
        email: assignedUser.email || null,
        createdByRole: actor.createdByRole,
        createdById: actor.createdById,
        createdBy: actor.createdBy || null,
        clientId: ticket.clientId,
        meta: {
            module: 'SUPPORT_TICKET',
            type: 'TICKET_ASSIGNED',
            action,
            ticketId: ticket.id,
            ticketNumber: ticket.ticketNumber,
            assignedToId: assignedUser.id,
            applicationId: ticket.applicationId || null,
            processId: ticket.processId || null,
            subProcessId: ticket.subProcessId || null,
            priorityId: ticket.priorityId || null,
            statusId: ticket.statusId || null,
        },
    };
};

const sendTicketAssignmentNotification = async (notificationPayload) => {
    if (!notificationPayload) return;

    try {
        await sendPushNotification(notificationPayload);
    } catch (error) {
        console.error('Ticket assignment push failed:', error.message);
    }
};

ticketService.addTicket = async (body, documentsMeta = [], files = []) => {
    try {
        normalizeTicketReferenceNumber(body);

        const result = await ticketRepository.transaction(async (tx) => {
            const prefixType = await ticketRepository.findTicketPrefixType(tx);

            if (!prefixType) {
                throw new Error('Prefix Type not found');
            }

            if (!body.branchId) {
                throw AppError.badRequest('branchId is required');
            }

            // Anti-duplicate safeguard: check if identical ticket was created within the last 2 minutes
            if (body.createdById && body.typeSummary) {
                const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
                const existingTicket = await tx.OPS_ST_Ticket.findFirst({
                    where: {
                        createdById: String(body.createdById),
                        clientId: Number(body.clientId),
                        typeSummary: String(body.typeSummary),
                        ...(body.companyId ? { companyId: String(body.companyId) } : {}),
                        createdAt: { gte: twoMinutesAgo },
                    },
                    include: TICKET_INCLUDE,
                });

                if (existingTicket) {
                    return existingTicket;
                }
            }

            await validateReportedById({
                reportedById: body.reportedById,
                clientId: body.clientId,
                companyId: body.companyId,
            }, tx);

            body.ticketNumber = await commonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            if (body.applicationId && !body.assignedToId) {
                body.assignedToId = await autoAssignTicket({
                    applicationId: body.applicationId,
                    processId: body.processId,
                    subProcessId: body.subProcessId,
                    departmentId: body.departmentId,
                    clientId: body.clientId,
                }, tx);
            }

            if (!body.dueDate) {
                body.dueDate = await calculateDueDate({
                    priorityId: body.priorityId,
                    applicationId: body.applicationId,
                    processId: body.processId,
                    subProcessId: body.subProcessId,
                    departmentId: body.departmentId,
                    clientId: body.clientId,
                }, tx);
            }

            if (!body.statusId) {
                body.statusId = await determineStatus({
                    assignedToId: body.assignedToId,
                    clientId: body.clientId,
                    companyId: body.companyId,
                }, tx);
            }

            const documentData = await commonUtility.uploadDocuments(documentsMeta, files, body, 'TICKET');
            if (documentData?.attachments) {
                body.attachments = documentData.attachments;
            }
            delete body.documents;

            const newTicket = await ticketRepository.createTicket({
                data: buildTicketCreateData(body, documentData),
                include: TICKET_INCLUDE,
            }, tx);

            await createTicketHistory(
                newTicket.id,
                {
                    action: 'created',
                    ticketNumber: newTicket.ticketNumber,
                    status: newTicket.status?.codeValue || null,
                    assignedTo: newTicket.assignedTo?.name || null,
                },
                body.createdById,
                body.createdBy,
                tx,
                {
                    assignedTo: newTicket.assignedTo?.name || newTicket.assignedTo?.email || null,
                    assignedToId: newTicket.assignedToId || null,
                    remarks: body.remarks || null,
                }
            );

            const assignedUser = await getTicketAssignmentRecipient({
                userId: newTicket.assignedToId,
                clientId: newTicket.clientId,
                companyId: newTicket.companyId,
            }, tx);

            return {
                message: 'Ticket created successfully',
                data: newTicket,
                notificationPayload: buildTicketAssignmentNotificationPayload({
                    ticket: newTicket,
                    assignedUser,
                    actor: buildNotificationActor(body),
                    action: 'created',
                }),
            };
        });

        await sendTicketAssignmentNotification(result.notificationPayload);

        return {
            message: result.message,
            data: result.data,
        };
    } catch (err) {
        commonErrorHandler(err, 'OPS_ST_Ticket', 'addTicket');
    }
};

ticketService.updateTicket = async (id, body, documentsMeta = [], files = []) => {
    try {
        normalizeTicketReferenceNumber(body);

        const result = await ticketRepository.transaction(async (tx) => {
            const existingTicket = await ticketRepository.findTicketForUpdate(id, tx);

            if (!existingTicket) {
                throw new Error('Ticket not found');
            }

            if (Object.prototype.hasOwnProperty.call(body, 'reportedById')) {
                await validateReportedById({
                    reportedById: body.reportedById,
                    clientId: body.clientId || existingTicket.clientId,
                    companyId: body.companyId || existingTicket.companyId,
                }, tx);
            }

            if (
                (body.priorityId && body.priorityId !== existingTicket.priorityId) ||
                (Object.prototype.hasOwnProperty.call(body, 'subProcessId') && body.subProcessId !== existingTicket.subProcessId)
            ) {
                body.dueDate = await calculateDueDate(
                    {
                        priorityId: body.priorityId || existingTicket.priorityId,
                        applicationId: body.applicationId || existingTicket.applicationId,
                        processId: body.processId || existingTicket.processId,
                        subProcessId: Object.prototype.hasOwnProperty.call(body, 'subProcessId') ? body.subProcessId : existingTicket.subProcessId,
                        departmentId: body.departmentId || existingTicket.departmentId,
                        clientId: body.clientId || existingTicket.clientId,
                    },
                    tx
                );
            }

            const hasAssignedToInPayload = Object.prototype.hasOwnProperty.call(body, 'assignedToId');
            const effectiveApplicationId = body.applicationId !== undefined ? body.applicationId : existingTicket.applicationId;
            const effectiveProcessId = body.processId !== undefined ? body.processId : existingTicket.processId;
            const effectiveSubProcessId = body.subProcessId !== undefined ? body.subProcessId : existingTicket.subProcessId;
            const effectiveDepartmentId = body.departmentId !== undefined ? body.departmentId : existingTicket.departmentId;

            if (!hasAssignedToInPayload && effectiveApplicationId && !existingTicket.assignedToId) {
                body.assignedToId = await autoAssignTicket({
                    applicationId: effectiveApplicationId,
                    processId: effectiveProcessId,
                    subProcessId: effectiveSubProcessId,
                    departmentId: effectiveDepartmentId,
                    clientId: body.clientId || existingTicket.clientId,
                }, tx);
            }

            if (
                Object.prototype.hasOwnProperty.call(body, 'assignedToId') &&
                body.assignedToId !== existingTicket.assignedToId &&
                !existingTicket.assignedToId &&
                !body.statusId
            ) {
                body.statusId = await determineStatus({
                    assignedToId: body.assignedToId || null,
                    clientId: body.clientId || existingTicket.clientId,
                    companyId: body.companyId || existingTicket.companyId,
                }, tx);
            }

            if (body.statusId) {
                const status = await ticketRepository.findGeneralCodeById(body.statusId, { codeValue: true }, tx);

                if (status?.codeValue === 'Resolved' && !existingTicket.resolvedAt) {
                    body.resolvedAt = new Date();
                    body.resolvedById = body.updateBy;
                }
            }

            const changes = await trackChanges(existingTicket, body);

            body.createdBy = body.createdBy || body.updateByName || existingTicket.createdBy || null;
            body.createdByRole = body.createdByRole || existingTicket.createdByRole || null;
            body.createdById = body.createdById || body.updateBy || null;

            const documentData = await commonUtility.uploadDocuments(documentsMeta, files, body, 'TICKET');
            if (documentData?.attachments) {
                body.attachments = documentData.attachments;
            }
            delete body.documents;

            const actionRemarks = (body.remarks !== undefined && body.remarks !== null && String(body.remarks).trim() !== '')
                ? String(body.remarks).trim()
                : null;

            const updatedTicket = await ticketRepository.updateTicket({
                id,
                data: buildTicketUpdateData(body, documentData),
                include: TICKET_INCLUDE,
            }, tx);

            const resolvedChanges = applyResolvedHistoryValues(changes, existingTicket, updatedTicket);

            if (resolvedChanges || actionRemarks) {
                await createTicketHistory(
                    id,
                    resolvedChanges || { action: 'updated' },
                    body.updateBy,
                    body.updateByName || body.createdBy,
                    tx,
                    {
                        assignedTo: updatedTicket.assignedTo?.name || updatedTicket.assignedTo?.email || null,
                        assignedToId: updatedTicket.assignedToId || null,
                        remarks: actionRemarks,
                    }
                );
            }

        const assignedUser = hasAssignedToInPayload && updatedTicket.assignedToId
            ? await getTicketAssignmentRecipient({
                userId: updatedTicket.assignedToId,
                clientId: updatedTicket.clientId,
                companyId: updatedTicket.companyId,
            }, tx)
            : null;

            return {
                message: 'Ticket updated successfully',
                data: updatedTicket,
                notificationPayload: buildTicketAssignmentNotificationPayload({
                    ticket: updatedTicket,
                    assignedUser,
                    actor: buildNotificationActor(body),
                    action: 'updated',
                }),
            };
        });

        await sendTicketAssignmentNotification(result.notificationPayload);

        return {
            message: result.message,
            data: result.data,
        };
    } catch (err) {
        commonErrorHandler(err, 'OPS_ST_Ticket', 'updateTicket');
    }
};

ticketService.getTicketHistory = async (ticketId) => {
    try {
        const history = await ticketRepository.findTicketHistory({
            ticketId,
            orderBy: { changedAt: 'desc' },
        });

        return {
            message: 'Ticket history retrieved successfully',
            data: normalizeTicketHistory(history),
        };
    } catch (err) {
        commonErrorHandler(err, 'OPS_ST_TicketHistory', 'getTicketHistory');
    }
};

ticketService.getTicketChat = async (ticketId) => {
    try {
        const history = await ticketRepository.findTicketHistory({
            ticketId,
            orderBy: { changedAt: 'asc' },
        });

        return {
            message: 'Ticket chat retrieved successfully',
            data: normalizeTicketChat(history),
        };
    } catch (err) {
        commonErrorHandler(err, 'OPS_ST_TicketHistory', 'getTicketChat');
    }
};

ticketService.getTicketDetails = async ({ id, clientId, companyId, userId, employeeId = null, managedApplicationIds = [], include = {}, user = {} }) => {
    try {
        const where = { id };

        if (clientId !== undefined && clientId !== null) {
            where.clientId = clientId;
        }

        if (companyId !== undefined && companyId !== null) {
            where.companyId = companyId;
        }

        if (userId && user?.role !== 'Super Admin' && user?.isAdmin !== true) {
            const departmentIds = await getHodDepartmentIds({
                employeeId,
                clientId,
                companyId,
            });

            where.AND = [
                buildManagedTicketAccessFilter(userId, managedApplicationIds, employeeId, departmentIds),
            ];
        }

        const ticket = await ticketRepository.findTicketDetails({
            where,
            include: buildTicketDetailsInclude(include),
        });

        if (!ticket) {
            throw AppError.notFound('Ticket not found');
        }

        if (Array.isArray(ticket.attachments) && ticket.attachments.length > 0) {
            ticket.attachments = await mapAttachmentsWithSignedUrl(ticket.attachments);
        }

        if (Array.isArray(ticket.history)) {
            ticket.history = normalizeTicketHistory(ticket.history);
        }

        return {
            message: 'Ticket details retrieved successfully',
            data: ticket,
        };
    } catch (err) {
        commonErrorHandler(err, 'OPS_ST_Ticket', 'getTicketDetails');
    }
};

ticketService.getTicketDashboard = async ({
    clientId,
    companyId,
    user,
    filters = {},
    scope = 'SELF',
}) => {
    try {
        const scopeInfo = await getDashboardScopeContext({ user: { ...user, companyId: companyId || user?.companyId }, scope });
        const where = buildTicketDashboardWhere({
            clientId,
            companyId,
            filters,
            userId: null,
            managedApplicationIds: [],
        });

        if (scopeInfo.selectedScope === 'APPLICATION' && scopeInfo.managedApplicationIds.length > 0) {
            where.AND = [...(where.AND || []), buildDashboardApplicationFilter(scopeInfo.managedApplicationIds)];
        } else if (scopeInfo.userIds.length > 0 || scopeInfo.employeeIds.length > 0) {
            where.AND = [...(where.AND || []), buildDashboardActorFilter(scopeInfo.userIds, scopeInfo.employeeIds)];
        }

        const now = new Date();
        const todayStart = startOfDay(now);
        const sevenDays = Array.from({ length: 7 }, (_, index) => {
            const day = new Date(todayStart);
            day.setDate(todayStart.getDate() - (6 - index));
            return day;
        });

        const tickets = await ticketRepository.findDashboardTickets({
            where,
            include: {
                status: { select: { id: true, codeValue: true } },
                priority: { select: { id: true, codeValue: true } },
                assignedTo: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                        defaultRoleName: true,
                        employee: {
                            select: {
                                designation: {
                                    select: {
                                        codeValue: true,
                                    },
                                },
                            },
                        },
                    },
                },
                application: { select: { id: true, applicationName: true } },
                process: { select: { id: true, name: true } },
                subProcess: { select: { id: true, name: true } },
                department: { select: { id: true, name: true } },
                history: {
                    orderBy: { changedAt: 'asc' },
                    select: {
                        changedAt: true,
                        status: true,
                        assignedTo: true,
                    },
                },
            },
        });

        const summary = {
            total: tickets.length,
            open: 0,
            inProgress: 0,
            resolved: 0,
            closed: 0,
            overdue: 0,
            unassigned: 0,
            breached: 0,
            avgFirstResponseMinutes: 0,
            avgResolutionHours: 0,
            withinSlaRate: 0,
        };

        const statusCounter = new Map();
        const priorityCounter = new Map();
        const assigneeMap = new Map();
        const recentTickets = [];
        const weeklyTrend = sevenDays.map((day) => ({
            label: day.toLocaleDateString('en-US', { weekday: 'short' }),
            created: 0,
            resolved: 0,
        }));
        const agingBuckets = [
            { label: '0-1 Day', count: 0 },
            { label: '2-3 Days', count: 0 },
            { label: '4-7 Days', count: 0 },
            { label: '8+ Days', count: 0 },
        ];

        const firstResponseMinutes = [];
        const resolutionHours = [];
        const withinSlaFlags = [];

        for (const ticket of tickets) {
            if (Array.isArray(ticket.history)) {
                ticket.history = normalizeTicketHistory(ticket.history);
            }

            const statusCode = normalizeCodeValue(ticket.status?.codeValue);
            const statusLabel = ticket.status?.codeValue || 'Unknown';
            const priorityLabel = ticket.priority?.codeValue || 'Unspecified';
            const priorityCode = normalizeCodeValue(priorityLabel);
            const isResolved = RESOLVED_STATUS_CODES.has(statusCode);
            const isClosed = CLOSED_STATUS_CODES.has(statusCode);
            const isInProgress = statusCode === 'IN PROGRESS' || statusCode === 'INPROGRESS' || statusCode === 'ASSIGNED';
            const isOpen = ACTIVE_STATUS_CODES.has(statusCode) && !isInProgress;
            const isTerminal = TERMINAL_STATUS_CODES.has(statusCode);
            const breached = getSlaBreached(ticket, now);
            const withinSla = getWithinSla(ticket, now);

            if (isOpen) summary.open += 1;
            if (isInProgress) summary.inProgress += 1;
            if (isResolved) summary.resolved += 1;
            if (isClosed) summary.closed += 1;
            if (!ticket.assignedToId) summary.unassigned += 1;
            if (!isTerminal && ticket.dueDate && new Date(ticket.dueDate) < now) summary.overdue += 1;
            if (breached) summary.breached += 1;
            if (withinSla !== null) withinSlaFlags.push(withinSla ? 1 : 0);

            statusCounter.set(statusLabel, (statusCounter.get(statusLabel) || 0) + 1);
            priorityCounter.set(priorityLabel, (priorityCounter.get(priorityLabel) || 0) + 1);

            const firstResponse = getFirstResponseMinutes(ticket);
            if (firstResponse !== null && firstResponse >= 0) {
                firstResponseMinutes.push(firstResponse);
            }

            if (ticket.resolvedAt) {
                resolutionHours.push(hoursBetween(ticket.createdAt, ticket.resolvedAt));
            }

            if (ticket.assignedTo) {
                const key = ticket.assignedTo.id;
                if (!assigneeMap.has(key)) {
                    assigneeMap.set(key, {
                        assignee: ticket.assignedTo.name || ticket.assignedTo.email || 'Unknown',
                        role: getAssigneeRoleLabel(ticket.assignedTo),
                        activeTickets: 0,
                        resolvedToday: 0,
                        totalAssigned: 0,
                        withinSlaCount: 0,
                    });
                }

                const assigneeEntry = assigneeMap.get(key);
                assigneeEntry.totalAssigned += 1;

                if (!isTerminal) {
                    assigneeEntry.activeTickets += 1;
                }

                if (ticket.resolvedAt) {
                    const resolvedAt = new Date(ticket.resolvedAt);
                    if (resolvedAt >= todayStart && resolvedAt <= endOfDay(now)) {
                        assigneeEntry.resolvedToday += 1;
                    }
                }

                if (withinSla === true) {
                    assigneeEntry.withinSlaCount += 1;
                }
            }

            const createdDayIndex = sevenDays.findIndex((day) => startOfDay(new Date(ticket.createdAt)).getTime() === day.getTime());
            if (createdDayIndex >= 0) {
                weeklyTrend[createdDayIndex].created += 1;
            }

            if (ticket.resolvedAt) {
                const resolvedDayIndex = sevenDays.findIndex((day) => startOfDay(new Date(ticket.resolvedAt)).getTime() === day.getTime());
                if (resolvedDayIndex >= 0) {
                    weeklyTrend[resolvedDayIndex].resolved += 1;
                }
            }

            if (!isTerminal) {
                const ageInDays = Math.floor((now.getTime() - new Date(ticket.createdAt).getTime()) / (1000 * 60 * 60 * 24));
                if (ageInDays <= 1) agingBuckets[0].count += 1;
                else if (ageInDays <= 3) agingBuckets[1].count += 1;
                else if (ageInDays <= 7) agingBuckets[2].count += 1;
                else agingBuckets[3].count += 1;
            }

            recentTickets.push({
                ticketNumber: ticket.ticketNumber,
                summary: ticket.typeSummary,
                module: getTicketModuleLabel(ticket),
                priority: priorityLabel,
                status: statusLabel,
                assignee: ticket.assignedTo?.name || 'Unassigned',
                updatedAt: getRecentActivityTime(ticket),
            });
        }

        summary.avgFirstResponseMinutes = average(firstResponseMinutes, 0);
        summary.avgResolutionHours = average(resolutionHours, 1);
        summary.withinSlaRate = average(withinSlaFlags, 2) * 100;
        summary.withinSlaRate = Number(summary.withinSlaRate.toFixed(0));

        const statusBreakdown = [...statusCounter.entries()]
            .map(([label, count]) => ({
                label,
                count,
                colorToken: DASHBOARD_STATUS_COLOR_MAP[String(label || '').toLowerCase()] || '--blue-500',
            }))
            .sort((a, b) => b.count - a.count);

        const priorityBreakdown = [...priorityCounter.entries()]
            .map(([label, count]) => ({
                label,
                count,
                colorToken: DASHBOARD_PRIORITY_COLOR_MAP[String(label || '').toLowerCase()] || '--surface-500',
            }))
            .sort((a, b) => {
                const order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
                return order.indexOf(normalizeCodeValue(a.label)) - order.indexOf(normalizeCodeValue(b.label));
            });

        const assigneeWorkload = [...assigneeMap.values()]
            .map((item) => ({
                assignee: item.assignee,
                role: item.role,
                activeTickets: item.activeTickets,
                resolvedToday: item.resolvedToday,
                slaHealth: percent(item.withinSlaCount, item.totalAssigned),
            }))
            .sort((a, b) => b.activeTickets - a.activeTickets)
            .slice(0, 5);

        return {
            message: 'Ticket dashboard loaded successfully',
            data: {
                scope: {
                    selected: scopeInfo.selectedScope,
                    available: scopeInfo.availableScopes,
                },
                summary,
                statusBreakdown,
                priorityBreakdown,
                assigneeWorkload,
                recentTickets: recentTickets
                    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
                    .slice(0, 5),
                weeklyTrend,
                agingBuckets,
                generatedAt: new Date().toISOString(),
            },
        };
    } catch (err) {
        commonErrorHandler(err, 'OPS_ST_Ticket', 'getTicketDashboard');
    }
};

ticketService.applyManagedTicketSearchScope = applyManagedTicketSearchScope;
ticketService.applyHistoryAssignedTicketSearchScope = applyHistoryAssignedTicketSearchScope;
ticketService.getManagedApplicationIds = getManagedApplicationIds;
ticketService.buildTicketSearchSummary = buildTicketSearchSummary;
ticketService.buildTicketStatusSummary = buildTicketStatusSummary;

module.exports = ticketService;
