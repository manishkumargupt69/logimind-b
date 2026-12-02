const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const { exportTableReport } = require("../../../../shared/reporting/reportDownloadService");

const SUPERADMIN_CLIENT_ID = 1000;
const CLIENT_EDITABLE_FIELDS = ["parameterValue"];

const requireCompanyId = (companyId) => {
    if (!companyId) {
        throw AppError.badRequest("company header is required for company-wise processLevel value");
    }

    return companyId;
};

const normalizeMenuLinkPayload = (body = {}) => {
    if (body.moduleNameId && !body.moduleId) {
        body.moduleId = body.moduleNameId;
    }

    if (body.menuId && !body.subModuleId) {
        body.subModuleId = body.menuId;
    }

    if (body.subModuleNameId && !body.subModuleId) {
        body.subModuleId = body.subModuleNameId;
    }

    if (body.componentNameId && !body.componentId) {
        body.componentId = body.componentNameId;
    }

    delete body.moduleNameId;
    delete body.menuId;
    delete body.subModuleNameId;
    delete body.componentNameId;

    return body;
};

const getMenuMap = async (ids = []) => {
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (uniqueIds.length === 0) {
        return new Map();
    }

    const menus = await prisma.MST_GBL_Menu.findMany({
        where: { id: { in: uniqueIds } },
        select: {
            id: true,
            componentName: true,
            parentId: true,
        },
    });

    return new Map(menus.map((item) => [item.id, item]));
};

const validateAndHydrateNames = async (body = {}) => {
    normalizeMenuLinkPayload(body);

    const { moduleId, subModuleId, componentId } = body;

    if (!moduleId) throw AppError.badRequest("moduleId is required");
    if (!subModuleId) throw AppError.badRequest("subModuleId is required");
    const menuMap = await getMenuMap([moduleId, subModuleId, componentId]);
    const moduleMenu = menuMap.get(moduleId);
    const subModuleMenu = menuMap.get(subModuleId);
    const componentMenu = menuMap.get(componentId);

    if (!moduleMenu) throw AppError.badRequest("Invalid moduleId. Matching menu not found.");
    if (!subModuleMenu) throw AppError.badRequest("Invalid subModuleId. Matching menu not found.");
    if (componentId && !componentMenu) throw AppError.badRequest("Invalid componentId. Matching menu not found.");

    if (subModuleMenu.parentId !== moduleMenu.id) {
        throw AppError.badRequest("subModuleId must belong to the selected moduleId.");
    }

    if (componentMenu && componentMenu.parentId !== subModuleMenu.id) {
        throw AppError.badRequest("componentId must belong to the selected subModuleId.");
    }

    body.moduleName = moduleMenu.componentName;
    body.subModuleName = subModuleMenu.componentName;
    body.componentId = componentId || null;
    body.componentName = componentMenu?.componentName || null;

    return body;
};

const buildTemplateWhere = (filters = {}) => {
    const where = {
        deletedAt: null,
        parentProcessLevelId: null,
        isTemplate: true,
        clientId: SUPERADMIN_CLIENT_ID,
    };

    if (filters.moduleId) where.moduleId = filters.moduleId;
    if (filters.subModuleId) where.subModuleId = filters.subModuleId;
    if (filters.componentId) where.componentId = filters.componentId;
    if (filters.processScope) where.processScope = filters.processScope;
    if (filters.parameterName) where.parameterName = filters.parameterName;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;

    return where;
};

const mergeTemplateWithOverride = (template, override = null) => {
    if (!template) return null;
    if (!override) {
        return {
            ...template,
            effectiveSource: "TEMPLATE",
            baseProcessLevelId: template.id,
        };
    }

    return {
        ...template,
        ...override,
        id: override.id,
        parentProcessLevelId: override.parentProcessLevelId,
        companyId: override.companyId,
        effectiveSource: "OVERRIDE",
        baseProcessLevelId: template.id,
        templateId: template.id,
        createdAt: override.createdAt,
        createdBy: override.createdBy,
        createdById: override.createdById,
        createdByRole: override.createdByRole,
        updateAt: override.updateAt,
        updateBy: override.updateBy,
    };
};

const findTemplateByComposite = (body, clientId = SUPERADMIN_CLIENT_ID, excludeId = null) => {
    const where = {
        moduleId: body.moduleId,
        subModuleId: body.subModuleId,
        componentId: body.componentId,
        processScope: body.processScope,
        parameterName: body.parameterName,
        clientId,
        parentProcessLevelId: null,
        deletedAt: null,
    };

    if (excludeId) {
        where.NOT = { id: excludeId };
    }

    return prisma.MST_CFG_ProcessLevel.findFirst({ where });
};

const findTemplateOrThrow = async (id) => {
    const record = await prisma.MST_CFG_ProcessLevel.findUnique({
        where: { id },
    });

    if (!record || record.deletedAt) {
        throw AppError.notFound("ProcessLevel not found");
    }

    if (record.parentProcessLevelId) {
        const template = await prisma.MST_CFG_ProcessLevel.findUnique({
            where: { id: record.parentProcessLevelId },
        });
        if (!template || template.deletedAt) {
            throw AppError.notFound("Base ProcessLevel not found");
        }
        return { template, record };
    }

    return { template: record, record };
};

const searchProcessLevels = async (body, user, companyId, req = null) => {
    const page = Number(body.page || 1);
    const isReportRequest = body.Excel || body.Csv || body.Pdf;
    const limit = isReportRequest ? 10000 : Number(body.limit || 50);
    const where = buildTemplateWhere(body.filters || {});

    const [templates, totalRecords] = await Promise.all([
        prisma.MST_CFG_ProcessLevel.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }],
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.MST_CFG_ProcessLevel.count({ where }),
    ]);

    if (user.role === "Super Admin") {
        const data = templates.map((item) => ({
            ...item,
            effectiveSource: "TEMPLATE",
            baseProcessLevelId: item.id,
        }));

        if (isReportRequest) {
            const reportReq = req || { user, body };
            if (body.Excel) return exportTableReport({ format: "excel", data, req: reportReq, table: "MST_CFG_ProcessLevel" });
            if (body.Csv) return exportTableReport({ format: "csv", data, req: reportReq, table: "MST_CFG_ProcessLevel" });
            if (body.Pdf) return exportTableReport({ format: "pdf", data, req: reportReq, table: "MST_CFG_ProcessLevel" });
        }

        return {
            message: "ProcessLevel loaded",
            data: {
                data,
                totalRecords,
                totalPages: Math.ceil(totalRecords / limit),
                currentPage: page,
            },
        };
    }

    const effectiveCompanyId = requireCompanyId(companyId);
    const templateIds = templates.map((item) => item.id);
    const overrides = templateIds.length
        ? await prisma.MST_CFG_ProcessLevel.findMany({
            where: {
                parentProcessLevelId: { in: templateIds },
                clientId: user.clientId,
                companyId: effectiveCompanyId,
                deletedAt: null,
            },
        })
        : [];

    const overrideMap = new Map(overrides.map((item) => [item.parentProcessLevelId, item]));

    const data = templates.map((template) => mergeTemplateWithOverride(template, overrideMap.get(template.id)));

    if (isReportRequest) {
        const reportReq = req || { user, body };
        if (body.Excel) return exportTableReport({ format: "excel", data, req: reportReq, table: "MST_CFG_ProcessLevel" });
        if (body.Csv) return exportTableReport({ format: "csv", data, req: reportReq, table: "MST_CFG_ProcessLevel" });
        if (body.Pdf) return exportTableReport({ format: "pdf", data, req: reportReq, table: "MST_CFG_ProcessLevel" });
    }

    return {
        message: "ProcessLevel loaded",
        data: {
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

const detailsProcessLevel = async (id, user, companyId) => {
    const { template, record } = await findTemplateOrThrow(id);

    if (user.role === "Super Admin") {
        return {
            message: "Data Get Successfully",
            data: {
                data: {
                    ...(record.parentProcessLevelId ? mergeTemplateWithOverride(template, record) : {
                        ...template,
                        effectiveSource: "TEMPLATE",
                        baseProcessLevelId: template.id,
                    }),
                },
            },
        };
    }

    const effectiveCompanyId = requireCompanyId(companyId);
    const override = record.parentProcessLevelId
        ? (record.clientId === user.clientId && record.companyId === effectiveCompanyId ? record : null)
        : await prisma.MST_CFG_ProcessLevel.findFirst({
            where: {
                parentProcessLevelId: template.id,
                clientId: user.clientId,
                companyId: effectiveCompanyId,
                deletedAt: null,
            },
        });

    return {
        message: "Data Get Successfully",
        data: {
            data: mergeTemplateWithOverride(template, override),
        },
    };
};

const addProcessLevel = async (body, user) => {
    if (user.role !== "Super Admin") {
        throw AppError.forbidden("You are not authorized to add processLevel");
    }

    await validateAndHydrateNames(body);

    const duplicate = await findTemplateByComposite(body, SUPERADMIN_CLIENT_ID);
    if (duplicate) {
        throw AppError.badRequest("This processLevel already exists and cannot be duplicated.");
    }

    const created = await prisma.MST_CFG_ProcessLevel.create({
        data: {
            ...body,
            clientId: SUPERADMIN_CLIENT_ID,
            isTemplate: true,
            parentProcessLevelId: null,
            createdBy: user.name,
            createdById: user.id,
            createdByRole: user.role,
        },
    });

    return {
        message: "ProcessLevel created successfully",
        data: created,
    };
};

const updateTemplateAndOverrides = async (template, body, user) => {
    await validateAndHydrateNames(body);

    const duplicate = await findTemplateByComposite(body, SUPERADMIN_CLIENT_ID, template.id);
    if (duplicate) {
        throw AppError.badRequest("This processLevel already exists and cannot be duplicated.");
    }

    return prisma.$transaction(async (tx) => {
        const updatedTemplate = await tx.MST_CFG_ProcessLevel.update({
            where: { id: template.id },
            data: {
                ...body,
                isTemplate: true,
                parentProcessLevelId: null,
                updateBy: user.name,
                updateAt: new Date(),
            },
        });

        await tx.MST_CFG_ProcessLevel.updateMany({
            where: {
                parentProcessLevelId: template.id,
                deletedAt: null,
            },
            data: {
                moduleId: updatedTemplate.moduleId,
                subModuleId: updatedTemplate.subModuleId,
                componentId: updatedTemplate.componentId,
                moduleName: updatedTemplate.moduleName,
                subModuleName: updatedTemplate.subModuleName,
                componentName: updatedTemplate.componentName,
                processScope: updatedTemplate.processScope,
                parameterName: updatedTemplate.parameterName,
                updateBy: user.name,
                updateAt: new Date(),
            },
        });

        return updatedTemplate;
    });
};

const upsertClientOverride = async (template, body, user, companyId) => {
    const effectiveCompanyId = requireCompanyId(companyId);
    const overrideData = {};
    for (const field of CLIENT_EDITABLE_FIELDS) {
        if (field in body) {
            overrideData[field] = body[field];
        }
    }

    if (Object.keys(overrideData).length === 0) {
        throw AppError.badRequest("No client-editable fields provided for override.");
    }

    const existingOverride = await prisma.MST_CFG_ProcessLevel.findFirst({
        where: {
            parentProcessLevelId: template.id,
            clientId: user.clientId,
            companyId: effectiveCompanyId,
        },
    });

    if (existingOverride) {
        const updated = await prisma.MST_CFG_ProcessLevel.update({
            where: { id: existingOverride.id },
            data: {
                ...overrideData,
                deletedAt: null,
                deletedBy: null,
                updateBy: user.name,
                updateAt: new Date(),
            },
        });

        return mergeTemplateWithOverride(template, updated);
    }

    const created = await prisma.MST_CFG_ProcessLevel.create({
        data: {
            parentProcessLevelId: template.id,
            moduleId: template.moduleId,
            subModuleId: template.subModuleId,
            componentId: template.componentId,
            moduleName: template.moduleName,
            subModuleName: template.subModuleName,
            componentName: template.componentName,
            parameterName: template.parameterName,
            processScope: template.processScope,
            parameterValue: overrideData.parameterValue ?? template.parameterValue,
            impact: overrideData.impact ?? template.impact,
            remark: overrideData.remark ?? template.remark,
            isActive: overrideData.isActive ?? template.isActive,
            isTemplate: false,
            clientId: user.clientId,
            companyId: effectiveCompanyId,
            createdBy: user.name,
            createdById: user.id,
            createdByRole: user.role,
        },
    });

    return mergeTemplateWithOverride(template, created);
};

const updateProcessLevel = async (id, body, user, companyId) => {
    const { template } = await findTemplateOrThrow(id);

    if (user.role === "Super Admin") {
        const updatedTemplate = await updateTemplateAndOverrides(template, body, user);
        return {
            message: "ProcessLevel updated successfully",
            data: updatedTemplate,
        };
    }

    const updatedOverride = await upsertClientOverride(template, body, user, companyId);
    return {
        message: "ProcessLevel updated successfully",
        data: updatedOverride,
    };
};

const deleteProcessLevel = async (id, user) => {
    if (user.role !== "Super Admin") {
        throw AppError.forbidden("You are not authorized to Delete processLevel");
    }

    const { template } = await findTemplateOrThrow(id);

    const timestamp = new Date();
    await prisma.$transaction(async (tx) => {
        await tx.MST_CFG_ProcessLevel.updateMany({
            where: {
                OR: [
                    { id: template.id },
                    { parentProcessLevelId: template.id },
                ],
            },
            data: {
                deletedBy: user.name,
                deletedAt: timestamp,
                updateBy: user.name,
                updateAt: timestamp,
            },
        });
    });

    return {
        message: "ProcessLevel deleted successfully",
        data: { count: 1 },
    };
};

const getEffectiveParameterValue = async ({
    clientId,
    companyId,
    moduleName,
    subModuleName,
    componentName = null,
    parameterName,
}) => {
    if (!clientId || !moduleName || !subModuleName || !parameterName) {
        return null;
    }

    const baseWhere = {
        deletedAt: null,
        isActive: true,
        moduleName,
        subModuleName,
        parameterName,
        componentName: componentName || null,
    };

    const overrideWhere = {
        ...baseWhere,
        clientId,
    };

    if (companyId) {
        overrideWhere.companyId = companyId;
    }

    const clientOverride = await prisma.MST_CFG_ProcessLevel.findFirst({
        where: overrideWhere,
        orderBy: { createdAt: "desc" },
        select: { parameterValue: true },
    });

    if (clientOverride) {
        return clientOverride.parameterValue;
    }

    const clientDefaultOverride = companyId ? await prisma.MST_CFG_ProcessLevel.findFirst({
        where: {
            ...baseWhere,
            clientId,
            companyId: null,
        },
        orderBy: { createdAt: "desc" },
        select: { parameterValue: true },
    }) : null;

    if (clientDefaultOverride) {
        return clientDefaultOverride.parameterValue;
    }

    const template = await prisma.MST_CFG_ProcessLevel.findFirst({
        where: {
            ...baseWhere,
            clientId: SUPERADMIN_CLIENT_ID,
        },
        orderBy: { createdAt: "desc" },
        select: { parameterValue: true },
    });

    return template?.parameterValue ?? null;
};

module.exports = {
    normalizeMenuLinkPayload,
    validateAndHydrateNames,
    searchProcessLevels,
    detailsProcessLevel,
    addProcessLevel,
    updateProcessLevel,
    deleteProcessLevel,
    getEffectiveParameterValue,
};
