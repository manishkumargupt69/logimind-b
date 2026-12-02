const prisma = require('../../../../shared/prisma/prisma');

const getDb = (tx) => tx || prisma;

const ticketRepository = {
    transaction: (callback) => prisma.$transaction(callback),

    findHodDepartments: ({ employeeId, clientId, companyId }, tx) => getDb(tx).MST_GBL_Department.findMany({
        where: {
            deleted: false,
            clientId,
            ...(companyId ? { companyId } : {}),
            hodId: employeeId,
        },
        select: { id: true },
    }),

    findTeamEmployees: ({ clientId, companyId, departmentIds = [], excludeEmployeeId }, tx) => getDb(tx).MST_ADM_Employee.findMany({
        where: {
            clientId,
            companyId,
            departmentId: { in: departmentIds },
            ...(excludeEmployeeId ? { id: { not: excludeEmployeeId } } : {}),
        },
        select: { id: true },
    }),

    findActiveUsersByEmployeeIds: ({ clientId, companyId, employeeIds = [] }, tx) => getDb(tx).MST_ADM_User.findMany({
        where: {
            isActive: true,
            clientId,
            ...(companyId ? { companyId } : {}),
            employeeId: { in: employeeIds },
        },
        select: { id: true },
    }),

    groupTicketsByStatus: (where = {}, tx) => getDb(tx).OPS_ST_Ticket.groupBy({
        by: ['statusId'],
        where,
        _count: { _all: true },
    }),

    findGeneralCodesByIds: (ids = [], tx) => getDb(tx).MST_GBL_GeneralCode.findMany({
        where: { id: { in: ids } },
        select: { id: true, codeValue: true },
    }),

    countTickets: (where = {}, tx) => getDb(tx).OPS_ST_Ticket.count({ where }),

    findUserIdentity: (userId, tx) => getDb(tx).MST_ADM_User.findUnique({
        where: { id: userId },
        select: { employeeId: true, email: true },
    }),

    findEmployeeByEmail: ({ email, clientId, companyId }, tx) => getDb(tx).MST_ADM_Employee.findFirst({
        where: {
            email: { equals: email, mode: 'insensitive' },
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: { id: true },
    }),

    findManagedApplications: ({ headIds = [], clientId }, tx) => getDb(tx).MST_ST_Application.findMany({
        where: {
            deleted: false,
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            OR: [
                { supportHeadId: { in: headIds } },
                { developmentHeadId: { in: headIds } },
            ],
        },
        select: { id: true },
    }),

    findSupportSetup: ({ scopedOr, select }, tx) => getDb(tx).MST_ST_SubProcess.findFirst({
        where: { OR: scopedOr },
        select,
        orderBy: [
            { clientId: 'desc' },
            { createdAt: 'asc' },
        ],
    }),

    findGeneralCodeById: (id, select, tx) => getDb(tx).MST_GBL_GeneralCode.findUnique({
        where: { id },
        select,
    }),

    findStatusByValue: ({ statusValue, statusScopeFilters }, tx) => getDb(tx).MST_GBL_GeneralCode.findFirst({
        where: {
            deleted: false,
            isActive: true,
            codeType: 'TaskStatus',
            codeValue: { in: [statusValue, statusValue.toUpperCase(), statusValue.toLowerCase()] },
            AND: [{ OR: statusScopeFilters }],
        },
        select: { id: true },
        orderBy: [
            { clientId: 'desc' },
            { companyId: 'desc' },
            { createdAt: 'desc' },
        ],
    }),

    createTicketHistory: (data, tx) => getDb(tx).OPS_ST_TicketHistory.create({ data }),

    findEmployeeByIdScope: ({ employeeId, clientId, companyId }, tx) => getDb(tx).MST_ADM_Employee.findFirst({
        where: {
            id: employeeId,
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: { id: true },
    }),

    findAssignmentRecipient: ({ userId, clientId, companyId }, tx) => {
        const companyScope = companyId
            ? {
                OR: [
                    { companyId },
                    { userCompany: { some: { companyId } } },
                ],
            }
            : {};

        return getDb(tx).MST_ADM_User.findFirst({
            where: {
                id: userId,
                isActive: true,
                ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
                ...companyScope,
            },
            select: {
                id: true,
                email: true,
                mobile: true,
                loginHistory: {
                    where: {
                        isActive: true,
                        fcmToken: { not: null },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    select: { fcmToken: true },
                },
            },
        });
    },

    findTicketPrefixType: (tx) => getDb(tx).MST_GBL_GeneralCode.findFirst({
        where: { codeType: 'DocumentType', codeValue: 'Ticket' },
        select: { id: true },
    }),

    createTicket: ({ data, include }, tx) => getDb(tx).OPS_ST_Ticket.create({ data, include }),

    findTicketForUpdate: (id, tx) => getDb(tx).OPS_ST_Ticket.findUnique({
        where: { id },
        include: {
            attachments: true,
            status: { select: { id: true, codeValue: true } },
            assignedTo: { select: { id: true, name: true, email: true } },
        },
    }),

    updateTicket: ({ id, data, include }, tx) => getDb(tx).OPS_ST_Ticket.update({
        where: { id },
        data,
        include,
    }),

    findTicketHistory: ({ ticketId, orderBy }, tx) => getDb(tx).OPS_ST_TicketHistory.findMany({
        where: { ticketId },
        orderBy,
        include: {
            changedByUser: {
                select: { id: true, name: true, email: true },
            },
        },
    }),

    findTicketDetails: ({ where, include }, tx) => getDb(tx).OPS_ST_Ticket.findFirst({ where, include }),

    findDashboardTickets: ({ where, include }, tx) => getDb(tx).OPS_ST_Ticket.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
    }),
};

module.exports = ticketRepository;
