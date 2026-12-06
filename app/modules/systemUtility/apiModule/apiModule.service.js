const prisma = require('../../../shared/prisma/prisma');
const AppError = require('../../../shared/errors/AppError');
const DynamicApiSchedulerJob = require('../../../jobs/apiRuntime/dynamicApiScheduler.job');

const apiModuleService = {};

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;
const MODULE_SORTABLE_FIELDS = new Set(['id', 'category', 'moduleCode', 'ownerType', 'isActive', 'displayOrder', 'createdAt', 'updateAt']);
const API_DASHBOARD_DAY_COUNT = 14;

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;
const isClientOwnedModule = (moduleData, user) => moduleData?.ownerType === 'CLIENT' && moduleData?.clientId === user?.clientId;
const isClientManagedModule = (moduleData, user) => (
    isClientOwnedModule(moduleData, user) &&
    moduleData?.createdByRole !== 'Super Admin'
);

const assertSuperAdminForGlobal = (user, ownerType) => {
    if (ownerType === 'GLOBAL' && !isSuperAdmin(user)) {
        throw AppError.forbidden('Access denied. Only Super Admin can perform this action.');
    }
};

const resolveOwner = (body, user) => {
    const requestedOwnerType = body.ownerType || (isSuperAdmin(user) ? 'GLOBAL' : 'CLIENT');
    assertSuperAdminForGlobal(user, requestedOwnerType);

    if (requestedOwnerType === 'CLIENT') {
        return {
            ownerType: 'CLIENT',
            clientId: isSuperAdmin(user) ? (body.clientId ?? user.clientId) : user.clientId,
        };
    }

    return {
        ownerType: 'GLOBAL',
        clientId: null,
    };
};

const buildModuleWhere = (body, user) => {
    const { search = {}, filters = {} } = body;
    const where = {};

    if (!isSuperAdmin(user)) {
        where.OR = [
            { ownerType: 'CLIENT', clientId: user.clientId },
            {
                apis: {
                    some: {
                        assignments: {
                            some: {
                                clientId: user.clientId,
                                status: 'ACTIVE',
                            },
                        },
                    },
                },
            },
        ];
    }

    if (search.name) {
        where.AND = [
            ...(where.AND || []),
            {
                OR: [
                    { category: { contains: search.name, mode: 'insensitive' } },
                    { moduleCode: { contains: search.name, mode: 'insensitive' } },
                ],
            },
        ];
    }

    if (filters.ownerType) where.ownerType = filters.ownerType;
    if (filters.isActive !== undefined) where.isActive = Boolean(filters.isActive);
    if (filters.clientId !== undefined && isSuperAdmin(user)) where.clientId = filters.clientId;
    if (filters.createdById !== undefined) where.createdById = filters.createdById;

    return where;
};

const buildAccessibleApisWhere = (user) => {
    if (isSuperAdmin(user)) return undefined;

    return {
        OR: [
            {
                category: {
                    ownerType: 'CLIENT',
                    clientId: user.clientId,
                },
            },
            {
                assignments: {
                    some: {
                        clientId: user.clientId,
                        status: 'ACTIVE',
                    },
                },
            },
        ],
    };
};

const buildApisInclude = (user) => {
    const include = {
        orderBy: { apiName: 'asc' },
    };

    const where = buildAccessibleApisWhere(user);
    if (where) {
        include.where = where;
    }

    return include;
};

const normalizeAssignmentsInclude = (requestedAssignmentsInclude, user) => {
    if (!requestedAssignmentsInclude) {
        return undefined;
    }

    if (requestedAssignmentsInclude === true) {
        if (isSuperAdmin(user)) {
            return true;
        }

        return {
            where: {
                clientId: user.clientId,
                status: 'ACTIVE',
            },
            include: {
                configs: {
                    orderBy: { createdAt: 'desc' },
                },
                schedules: {
                    orderBy: { createdAt: 'desc' },
                },
            },
        };
    }

    if (typeof requestedAssignmentsInclude === 'object') {
        if (isSuperAdmin(user)) {
            return requestedAssignmentsInclude;
        }

        return {
            ...requestedAssignmentsInclude,
            where: {
                ...(requestedAssignmentsInclude.where || {}),
                clientId: user.clientId,
                status: 'ACTIVE',
            },
        };
    }

    return undefined;
};

const buildSearchModuleInclude = (body, user) => {
    const requestedApisInclude = body?.include?.apis;
    const requestedApiNestedInclude = requestedApisInclude?.include || {};
    const requestedAssignmentsInclude = normalizeAssignmentsInclude(requestedApiNestedInclude.assignments, user);

    const apisInclude = {
        ...buildApisInclude(user),
    };

    if (requestedAssignmentsInclude) {
        apisInclude.include = {
            ...(apisInclude.include || {}),
            assignments: requestedAssignmentsInclude,
        };
    } else if (!isSuperAdmin(user)) {
        apisInclude.include = {
            ...(apisInclude.include || {}),
            assignments: {
                where: {
                    clientId: user.clientId,
                    status: 'ACTIVE',
                },
                include: {
                    configs: {
                        orderBy: { createdAt: 'desc' },
                    },
                    schedules: {
                        orderBy: { createdAt: 'desc' },
                    },
                },
            },
        };
    }

    return {
        apis: apisInclude,
        client: {
            select: { clientId: true, name: true, displayName: true },
        },
    };
};

const buildApiDetailsInclude = (user) => {
    const include = buildApisInclude(user);

    if (!isSuperAdmin(user)) {
        include.include = {
            assignments: {
                where: {
                    clientId: user.clientId,
                    status: 'ACTIVE',
                },
                include: {
                    configs: {
                        orderBy: { createdAt: 'desc' },
                    },
                    schedules: {
                        orderBy: { createdAt: 'desc' },
                    },
                },
            },
        };
    }

    return include;
};

const mapModulePermissions = (moduleData, user) => ({
    canUpdate: isSuperAdmin(user) || isClientManagedModule(moduleData, user),
    canDelete: isSuperAdmin(user) || isClientManagedModule(moduleData, user),
    canAssign: isSuperAdmin(user),
});

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const buildApiDashboardScope = async (body, user) => {
    if (isSuperAdmin(user) && body.mode === 'GLOBAL') {
        return {
            mode: 'GLOBAL',
            scope: {
                type: 'ALL_CLIENTS',
            },
            where: {},
        };
    }

    const clientId = isSuperAdmin(user)
        ? Number(body.clientId || user.clientId)
        : user.clientId;

    const client = await prisma.MST_GBL_Client.findUnique({
        where: { clientId },
        select: { clientId: true, name: true, displayName: true },
    });

    if (!client) {
        throw AppError.notFound('Client not found');
    }

    return {
        mode: 'CLIENT',
        scope: {
            type: 'SINGLE_CLIENT',
            clientId: client.clientId,
            clientName: client.displayName || client.name,
        },
        where: { clientId: client.clientId },
    };
};

const buildApiDashboardWhere = ({ baseWhere, filters = {} }) => {
    const where = {
        ...(baseWhere || {}),
    };

    if (filters.apiId) where.apiId = filters.apiId;
    if (filters.assignmentId) where.assignmentId = filters.assignmentId;
    if (filters.scheduleId) where.scheduleId = filters.scheduleId;
    if (filters.status) where.status = filters.status;
    if (filters.providerType) where.api = { ...(where.api || {}), providerType: filters.providerType };
    if (filters.categoryId) where.api = { ...(where.api || {}), categoryId: filters.categoryId };

    if (filters.dateFrom || filters.dateTo) {
        where.createdAt = {};
        if (filters.dateFrom) where.createdAt.gte = new Date(filters.dateFrom);
        if (filters.dateTo) where.createdAt.lte = new Date(filters.dateTo);
    }

    return where;
};

const getExecutionLogHttpStatus = (log) => {
    const responseMeta = log?.responseMeta || {};
    const requestMeta = log?.requestMeta || {};
    const candidates = [
        responseMeta.statusCode,
        responseMeta.httpStatus,
        responseMeta.status,
        requestMeta.statusCode,
    ];

    for (const candidate of candidates) {
        const numeric = Number(candidate);
        if (Number.isInteger(numeric) && numeric >= 100 && numeric <= 599) {
            return numeric;
        }
    }

    if (log.status === 'SUCCESS') return 200;
    if (log.status === 'FAILED') return 500;
    if (log.status === 'PENDING') return 102;
    if (log.status === 'RUNNING') return 102;
    if (log.status === 'SKIPPED') return 204;
    return 0;
};

const getExecutionLogSizeBytes = (log) => {
    const responseMeta = log?.responseMeta || {};
    const requestMeta = log?.requestMeta || {};
    const candidates = [
        responseMeta.responseSizeBytes,
        responseMeta.payloadSizeBytes,
        responseMeta.bytes,
        responseMeta.size,
        requestMeta.requestSizeBytes,
        requestMeta.bytes,
    ];

    for (const candidate of candidates) {
        const numeric = Number(candidate);
        if (Number.isFinite(numeric) && numeric >= 0) {
            return numeric;
        }
    }

    return 0;
};

const mapApiDefinition = (api, owner) => ({
    apiCode: api.apiCode,
    apiName: api.apiName,
    path: api.path,
    fullUrl: api.fullUrl,
    method: api.method,
    apiType: api.apiType || 'OUTBOUND',
    providerType: api.providerType || 'CUSTOM',
    handlerKey: api.handlerKey || null,
    authType: api.authType || 'BEARER',
    authPlacement: api.authPlacement || 'HEADER',
    requestSample: api.requestSample,
    responseSample: api.responseSample,
    description: api.description || null,
    isSchedulable: api.isSchedulable ?? false,
    allowClientOverride: api.allowClientOverride ?? true,
    isActive: api.isActive ?? true,
    ownerType: owner.ownerType
});

const buildClientOwnedAssignments = (apis, owner, user) => {
    if (owner.ownerType !== 'CLIENT' || !owner.clientId) return [];

    return apis.map((api) => ({
        clientId: owner.clientId,
        apiId: api.id,
        status: 'ACTIVE',
        isCustomConfigAllowed: api.allowClientOverride ?? true,
        remarks: 'Auto-created for client-owned API',
        grantedBy: user.name,
        grantedById: user.id,
        grantedByRole: user.role,
    }));
};

const validateModulePayload = (body) => {
    if (!body.category?.trim()) throw AppError.badRequest('category is required');
    if (!Array.isArray(body.apis) || body.apis.length === 0) {
        throw AppError.badRequest('apis is required');
    }

    body.apis.forEach((api, index) => {
        if (!api.apiName?.trim()) throw AppError.badRequest(`apiName is required at index ${index}`);
        if (!api.path?.trim()) throw AppError.badRequest(`api Path is required at index ${index}`);
        if (!api.method?.trim()) throw AppError.badRequest(`method is required at index ${index}`);
    });
};

const ensureModuleAccess = (moduleData, user, action = 'view') => {
    if (!moduleData) throw AppError.notFound('API module not found');
    if (isSuperAdmin(user)) return;

    if (action === 'manage') {
        if (!isClientManagedModule(moduleData, user)) {
            throw AppError.forbidden('Access denied. Only client-created API modules can be updated by the client.');
        }
        return;
    }

    const hasAssignedApi = Array.isArray(moduleData.apis)
        && moduleData.apis.some((api) => Array.isArray(api.assignments)
            && api.assignments.some((assignment) => assignment.clientId === user.clientId && assignment.status === 'ACTIVE'));

    if (!isClientOwnedModule(moduleData, user) && !hasAssignedApi) {
        throw AppError.forbidden('Access denied.');
    }
};

apiModuleService.searchApiModule = async (body, user) => {
    const page = Number(body.page || DEFAULT_PAGE);
    const limit = Number(body.limit || DEFAULT_LIMIT);
    const requestedSortBy = body.sortBy || 'createdAt';
    const sortBy = MODULE_SORTABLE_FIELDS.has(requestedSortBy) ? requestedSortBy : 'createdAt';
    const sortOrder = body.sortOrder === 'asc' ? 'asc' : 'desc';
    const where = buildModuleWhere(body, user);

    const [data, totalRecords] = await Promise.all([
        prisma.MST_API_Category.findMany({
            where,
            include: buildSearchModuleInclude(body, user),
            orderBy: { [sortBy]: sortOrder },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.MST_API_Category.count({ where }),
    ]);

    return {
        message: 'API modules fetched successfully',
        data: {
            data: data.map((item) => ({
                ...item,
                permissions: mapModulePermissions(item, user),
            })),
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

apiModuleService.getApiModuleById = async (id, user) => {
    const data = await prisma.MST_API_Category.findUnique({
        where: { id },
        include: {
            apis: buildApiDetailsInclude(user),
            client: {
                select: { clientId: true, name: true, displayName: true },
            },
        },
    });

    ensureModuleAccess(data, user, 'view');

    return {
        message: 'API module fetched successfully',
        data: {
            data: {
                ...data,
                permissions: mapModulePermissions(data, user),
            },
        },
    };
};

apiModuleService.addApiModule = async (body, user) => {
    validateModulePayload(body);
    const owner = resolveOwner(body, user);

    const created = await prisma.$transaction(async (tx) => {
        const moduleRecord = await tx.MST_API_Category.create({
            data: {
                category: body.category,
                moduleCode: body.moduleCode || null,
                description: body.description || null,
                baseUrl: body.baseUrl || null,
                ownerType: owner.ownerType,
                clientId: owner.clientId,
                isSystem: body.isSystem ?? false,
                isActive: body.isActive ?? true,
                displayOrder: body.displayOrder ?? null,
                createdBy: user.name,
                createdById: user.id,
                createdByRole: user.role,
                apis: {
                    create: body.apis.map((api) => mapApiDefinition(api, owner)),
                },
            },
            include: { apis: true },
        });

        const assignments = buildClientOwnedAssignments(moduleRecord.apis, owner, user);
        if (assignments.length) {
            await tx.TRN_Client_API_Assignment.createMany({
                data: assignments,
                skipDuplicates: true,
            });
        }

        return moduleRecord;
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'API module created successfully',
        data: created,
    };
};

apiModuleService.updateApiModule = async (id, body, user) => {
    const existing = await prisma.MST_API_Category.findUnique({
        where: { id },
        include: { apis: true },
    });
    ensureModuleAccess(existing, user, 'manage');

    validateModulePayload({ ...existing, ...body });
    const owner = resolveOwner({ ...existing, ...body }, user);

    const updated = await prisma.$transaction(async (tx) => {

        const existingApiById = new Map(existing.apis.map((a) => [a.id, a]));
        const existingApiByCode = new Map(
            existing.apis.filter((a) => a.apiCode).map((a) => [a.apiCode, a])
        );

        const apisToUpdate = [];
        const apisToCreate = [];

        for (const api of body.apis) {
            // Match by id first, then fall back to apiCode
            const existingById = api.id && existingApiById.get(api.id);
            const existingByCode = api.apiCode && existingApiByCode.get(api.apiCode);
            const matched = existingById || existingByCode;

            if (matched) {
                apisToUpdate.push({ ...api, id: matched.id });
            } else {
                apisToCreate.push(api);
            }
        }
        const incomingIds = new Set(apisToUpdate.map((a) => a.id));
        const removedApiIds = existing.apis
            .filter((a) => !incomingIds.has(a.id))
            .map((a) => a.id);

        // Delete only the removed APIs (cascade will remove their assignments too)
        if (removedApiIds.length) {
            await tx.MST_API_List.deleteMany({
                where: { id: { in: removedApiIds } },
            });
        }

        // Update the module header
        const updatedModule = await tx.MST_API_Category.update({
            where: { id },
            data: {
                category: body.category,
                moduleCode: body.moduleCode || null,
                description: body.description || null,
                baseUrl: body.baseUrl || null,
                ownerType: owner.ownerType,
                clientId: owner.clientId,
                isSystem: body.isSystem ?? false,
                isActive: body.isActive ?? true,
                displayOrder: body.displayOrder ?? null,
                updateAt: new Date(),
                updateBy: user.id,
            },
        });

        // Update existing API records in place (preserve their UUID / existing assignments)
        for (const api of apisToUpdate) {
            await tx.MST_API_List.update({
                where: { id: api.id },
                data: mapApiDefinition(api, owner),
            });
        }

        // Create brand-new API records
        let newApis = [];
        if (apisToCreate.length) {
            await tx.MST_API_List.createMany({
                data: apisToCreate.map((api) => ({
                    ...mapApiDefinition(api, owner),
                    categoryId: id,
                })),
                skipDuplicates: true,
            });

            // Fetch the newly created records (needed to build assignments below)
            const newApiCodes = apisToCreate
                .map((a) => a.apiCode)
                .filter(Boolean);

            if (newApiCodes.length) {
                newApis = await tx.MST_API_List.findMany({
                    where: { categoryId: id, apiCode: { in: newApiCodes } },
                });
            }
        }

        const assignments = buildClientOwnedAssignments(newApis, owner, user);
        if (assignments.length) {
            await tx.TRN_Client_API_Assignment.createMany({
                data: assignments,
                skipDuplicates: true,
            });
        }

        // Return the full updated module for the response
        return tx.MST_API_Category.findUnique({
            where: { id: updatedModule.id },
            include: { apis: true },
        });
    });

    await DynamicApiSchedulerJob.reload().catch(() => {});

    return {
        message: 'API module updated successfully',
        data: updated,
    };
};

apiModuleService.deleteApiModule = async (id, user) => {
    const existing = await prisma.MST_API_Category.findUnique({ where: { id } });
    ensureModuleAccess(existing, user, 'manage');

    await prisma.MST_API_Category.delete({ where: { id } });

    return {
        message: 'API module deleted successfully',
        data: { id },
    };
};

apiModuleService.getApiModuleDashboard = async (body = {}, user) => {
    const scopeContext = await buildApiDashboardScope(body, user);
    const where = buildApiDashboardWhere({
        baseWhere: scopeContext.where,
        filters: body.filters || {},
    });

    const now = new Date();
    const today = startOfDay(now);
    const last14Days = Array.from({ length: API_DASHBOARD_DAY_COUNT }, (_, index) => {
        const date = new Date(today);
        date.setDate(today.getDate() - (API_DASHBOARD_DAY_COUNT - 1 - index));
        return date;
    });

    const logs = await prisma.TRN_API_Execution_Log.findMany({
        where,
        include: {
            client: { select: { clientId: true, name: true, displayName: true } },
            api: { select: { id: true, path: true, apiName: true } },
        },
        orderBy: { createdAt: 'desc' },
    });

    const summary = {
        totalHits: logs.length,
        totalErrors: 0,
        errorRate: 0,
        avgResponseMs: 0,
        dataTransferredMb: 0,
    };

    const trendMap = new Map(last14Days.map((date) => [date.toISOString().slice(0, 10), 0]));
    const statusCodeMap = new Map();
    const endpointMap = new Map();
    const failedEndpointMap = new Map();
    const endpointDurationMap = new Map();
    const endpointSuccessMap = new Map();
    const clientMap = new Map();
    const durations = [];
    let totalBytes = 0;

    for (const log of logs) {
        const isError = log.status === 'FAILED';
        const createdDateKey = startOfDay(new Date(log.createdAt)).toISOString().slice(0, 10);
        const statusCode = getExecutionLogHttpStatus(log);
        const endpointPath = log.api?.path || log.handlerKey || 'Unknown';
        const clientId = log.client?.clientId;
        const clientName = log.client?.displayName || log.client?.name || `Client ${clientId || ''}`.trim();
        const bytes = getExecutionLogSizeBytes(log);

        if (isError) {
            summary.totalErrors += 1;
        }

        if (trendMap.has(createdDateKey)) {
            trendMap.set(createdDateKey, trendMap.get(createdDateKey) + 1);
        }

        if (statusCode > 0) {
            statusCodeMap.set(statusCode, (statusCodeMap.get(statusCode) || 0) + 1);
        }

        endpointMap.set(endpointPath, (endpointMap.get(endpointPath) || 0) + 1);

        if (isError) {
            failedEndpointMap.set(endpointPath, (failedEndpointMap.get(endpointPath) || 0) + 1);
        }

        const successStats = endpointSuccessMap.get(endpointPath) || {
            total: 0,
            success: 0,
        };
        successStats.total += 1;
        if (!isError) {
            successStats.success += 1;
        }
        endpointSuccessMap.set(endpointPath, successStats);

        if (Number.isFinite(log.durationMs) && log.durationMs >= 0) {
            const existingDuration = endpointDurationMap.get(endpointPath) || {
                totalDurationMs: 0,
                hits: 0,
            };
            existingDuration.totalDurationMs += log.durationMs;
            existingDuration.hits += 1;
            endpointDurationMap.set(endpointPath, existingDuration);
        }

        if (scopeContext.mode === 'GLOBAL' && clientId !== undefined) {
            const existingClient = clientMap.get(clientId) || {
                clientId,
                name: clientName,
                hits: 0,
            };
            existingClient.hits += 1;
            clientMap.set(clientId, existingClient);
        }

        if (Number.isFinite(log.durationMs) && log.durationMs >= 0) {
            durations.push(log.durationMs);
        }

        totalBytes += bytes;
    }

    summary.errorRate = summary.totalHits > 0
        ? Number(((summary.totalErrors / summary.totalHits) * 100).toFixed(1))
        : 0;
    summary.avgResponseMs = durations.length
        ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
        : 0;
    summary.dataTransferredMb = Number((totalBytes / (1024 * 1024)).toFixed(1));

    const response = {
        mode: scopeContext.mode,
        scope: scopeContext.scope,
        summary,
        trends: {
            hitsLast14Days: last14Days.map((date) => {
                const key = date.toISOString().slice(0, 10);
                return {
                    date: key,
                    count: trendMap.get(key) || 0,
                };
            }),
        },
        distribution: {
            statusCodes: [...statusCodeMap.entries()]
                .map(([code, count]) => ({ code: Number(code), count }))
                .sort((a, b) => a.code - b.code),
        },
        topEndpoints: [...endpointMap.entries()]
            .map(([path, hits]) => ({ path, hits }))
            .sort((a, b) => b.hits - a.hits)
            .slice(0, 7),
        topFailedEndpoints: [...failedEndpointMap.entries()]
            .map(([path, failedHits]) => ({ path, failedHits }))
            .sort((a, b) => b.failedHits - a.failedHits)
            .slice(0, 5),
        avgResponseByEndpoint: [...endpointDurationMap.entries()]
            .map(([path, stats]) => ({
                path,
                avgResponseMs: stats.hits > 0 ? Math.round(stats.totalDurationMs / stats.hits) : 0,
                hits: stats.hits,
            }))
            .sort((a, b) => b.avgResponseMs - a.avgResponseMs)
            .slice(0, 5),
        successRateByEndpoint: [...endpointSuccessMap.entries()]
            .map(([path, stats]) => ({
                path,
                successRate: stats.total > 0 ? Number(((stats.success / stats.total) * 100).toFixed(1)) : 0,
                totalHits: stats.total,
            }))
            .sort((a, b) => a.successRate - b.successRate)
            .slice(0, 5),
        topClients: scopeContext.mode === 'GLOBAL'
            ? [...clientMap.values()]
                .sort((a, b) => b.hits - a.hits)
                .slice(0, 5)
            : [],
    };

    return {
        message: 'API module dashboard loaded successfully',
        data: response,
    };
};

module.exports = apiModuleService;
