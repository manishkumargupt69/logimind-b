const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const { created, ok } = require("../../../../shared/http/reqHandler");
const { exportTableReport } = require("../../../../shared/reporting/reportDownloadService");

const SUPERADMIN_CLIENT_ID = 1000;
const CLIENT_EDITABLE_FIELDS = ["parameterValue"];

const buildKey = ({ level, parameterName }) => `${level}::${parameterName}`;

const requireCompanyId = (companyId) => {
    if (!companyId) {
        throw AppError.badRequest("company header is required for company-wise systemLevel value");
    }

    return companyId;
};

const normalizeSystemLevelPayload = (body = {}) => {
    const normalized = { ...body };

    if (
        normalized.parameterValue !== null
        && typeof normalized.parameterValue === "object"
    ) {
        normalized.parameterValue = JSON.stringify(normalized.parameterValue);
    }

    return normalized;
};

const buildTemplateWhere = (filters = {}) => {
    const where = {
        clientId: SUPERADMIN_CLIENT_ID,
        deleted: false,
    };

    if (filters.level) where.level = filters.level;
    if (filters.parameterName) where.parameterName = filters.parameterName;
    if (filters.parameterValue) where.parameterValue = filters.parameterValue;
    if (filters.impact) where.impact = filters.impact;
    if (filters.remark) where.remark = filters.remark;

    return where;
};

const mergeTemplateWithOverride = (template, override = null) => {
    if (!template) return null;

    if (!override) {
        return {
            ...template,
            effectiveSource: "TEMPLATE",
            baseSystemLevelId: template.id,
        };
    }

    return {
        ...template,
        ...override,
        id: override.id,
        parameterValue: override.parameterValue,
        effectiveSource: "OVERRIDE",
        baseSystemLevelId: template.id,
        templateId: template.id,
        createdAt: override.createdAt,
        createdBy: override.createdBy,
        createdById: override.createdById,
        createdByRole: override.createdByRole,
        updateAt: override.updateAt,
        updateBy: override.updateBy,
    };
};

const findTemplateDuplicate = ({ level, parameterName }, excludeId = null) => {
    const where = {
        clientId: SUPERADMIN_CLIENT_ID,
        level,
        parameterName,
        deleted: false,
    };

    if (excludeId) {
        where.NOT = { id: excludeId };
    }

    return prisma.MST_CFG_SystemLevel.findFirst({ where });
};

const findSystemLevelById = async (id) => {
    const record = await prisma.MST_CFG_SystemLevel.findUnique({
        where: { id },
    });

    if (!record || record.deleted) {
        throw AppError.notFound("SystemLevel not found");
    }

    return record;
};

const findTemplateForRecord = async (record) => {
    if (record.clientId === SUPERADMIN_CLIENT_ID) {
        return record;
    }

    const template = await prisma.MST_CFG_SystemLevel.findFirst({
        where: {
            clientId: SUPERADMIN_CLIENT_ID,
            level: record.level,
            parameterName: record.parameterName,
            deleted: false,
        },
    });

    if (!template) {
        throw AppError.notFound("Base SystemLevel not found");
    }

    return template;
};

const searchSystemLevels = async (body, user, companyId, req = null) => {
    const page = Number(body.page || 1);
    const isReportRequest = body.Excel || body.Csv || body.Pdf;
    const limit = isReportRequest ? 10000 : Number(body.limit || 50);
    const where = buildTemplateWhere(body.filters || {});

    const [templates, totalRecords] = await Promise.all([
        prisma.MST_CFG_SystemLevel.findMany({
            where,
            orderBy: [{ createdAt: "desc" }],
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.MST_CFG_SystemLevel.count({ where }),
    ]);

    if (user.role === "Super Admin") {
        const data = templates.map((item) => ({
            ...item,
            effectiveSource: "TEMPLATE",
            baseSystemLevelId: item.id,
        }));

        if (isReportRequest) {
            const reportReq = req || { user, body };
            if (body.Excel) return exportTableReport({ format: "excel", data, req: reportReq, table: "MST_CFG_SystemLevel" });
            if (body.Csv) return exportTableReport({ format: "csv", data, req: reportReq, table: "MST_CFG_SystemLevel" });
            if (body.Pdf) return exportTableReport({ format: "pdf", data, req: reportReq, table: "MST_CFG_SystemLevel" });
        }

        return ok({
            message: "SystemLevel loaded",
            data: {
                data,
                totalRecords,
                totalPages: Math.ceil(totalRecords / limit),
                currentPage: page,
            },
        });
    }

    const effectiveCompanyId = requireCompanyId(companyId);
    const keys = templates.map(buildKey);
    const overrideWhere = {
        clientId: user.clientId,
        deleted: false,
        companyId: effectiveCompanyId,
    };

    const overrides = keys.length
        ? await prisma.MST_CFG_SystemLevel.findMany({ where: overrideWhere })
        : [];

    const overrideMap = new Map(overrides.map((item) => [buildKey(item), item]));

    const data = templates.map((template) => mergeTemplateWithOverride(template, overrideMap.get(buildKey(template))));

    if (isReportRequest) {
        const reportReq = req || { user, body };
        if (body.Excel) return exportTableReport({ format: "excel", data, req: reportReq, table: "MST_CFG_SystemLevel" });
        if (body.Csv) return exportTableReport({ format: "csv", data, req: reportReq, table: "MST_CFG_SystemLevel" });
        if (body.Pdf) return exportTableReport({ format: "pdf", data, req: reportReq, table: "MST_CFG_SystemLevel" });
    }

    return ok({
        message: "SystemLevel loaded",
        data: {
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    });
};

const detailsSystemLevel = async (id, user, companyId) => {
    const record = await findSystemLevelById(id);
    const template = await findTemplateForRecord(record);

    if (user.role === "Super Admin") {
        const responseRecord = record.clientId === SUPERADMIN_CLIENT_ID
            ? {
                ...template,
                effectiveSource: "TEMPLATE",
                baseSystemLevelId: template.id,
            }
            : mergeTemplateWithOverride(template, record);

        return ok({
            message: "Data Get Successfully",
            data: { data: responseRecord },
        });
    }

    const effectiveCompanyId = requireCompanyId(companyId);
    let override = null;
    if (record.clientId === user.clientId) {
        override = record.companyId === effectiveCompanyId ? record : null;
    } else {
        const overrideWhere = {
            clientId: user.clientId,
            level: template.level,
            parameterName: template.parameterName,
            deleted: false,
            companyId: effectiveCompanyId,
        };

        override = await prisma.MST_CFG_SystemLevel.findFirst({ where: overrideWhere });
    }

    return ok({
        message: "Data Get Successfully",
        data: {
            data: mergeTemplateWithOverride(template, override),
        },
    });
};

const addSystemLevel = async (body, user, companyId) => {
    if (user.role !== "Super Admin") {
        throw AppError.forbidden("You are not authorized to add systemLevel");
    }

    const normalizedBody = normalizeSystemLevelPayload(body);
    const duplicate = await findTemplateDuplicate(normalizedBody);
    if (duplicate) {
        throw AppError.badRequest("This systemLevel already exists and cannot be duplicated.");
    }

    return created({
        message: "SystemLevel created successfully",
        data: await prisma.MST_CFG_SystemLevel.create({
            data: {
                ...normalizedBody,
                clientId: SUPERADMIN_CLIENT_ID,
                companyId: null,
                createdBy: user.name,
                createdById: user.id,
                createdByRole: user.role,
            },
        }),
    });
};

const updateTemplateAndOverrides = async (template, body, user) => {
    const duplicate = await findTemplateDuplicate(body, template.id);
    if (duplicate) {
        throw AppError.badRequest("This systemLevel already exists and cannot be duplicated.");
    }

    const timestamp = new Date();

    return prisma.$transaction(async (tx) => {
        const updatedTemplate = await tx.MST_CFG_SystemLevel.update({
            where: { id: template.id },
            data: {
                ...body,
                updateBy: user.name,
                updateAt: timestamp,
            },
        });

        await tx.MST_CFG_SystemLevel.updateMany({
            where: {
                clientId: { not: SUPERADMIN_CLIENT_ID },
                level: template.level,
                parameterName: template.parameterName,
                deleted: false,
            },
            data: {
                level: updatedTemplate.level,
                parameterName: updatedTemplate.parameterName,
                impact: updatedTemplate.impact,
                remark: updatedTemplate.remark,
                updateBy: user.name,
                updateAt: timestamp,
            },
        });

        return { updatedTemplate };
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

    const overrideWhere = {
        clientId: user.clientId,
        level: template.level,
        parameterName: template.parameterName,
        deleted: false,
        companyId: effectiveCompanyId,
    };

    const existingOverride = await prisma.MST_CFG_SystemLevel.findFirst({
        where: overrideWhere,
    });

    if (existingOverride) {
        const updated = await prisma.MST_CFG_SystemLevel.update({
            where: { id: existingOverride.id },
            data: {
                ...overrideData,
                deleted: false,
                deletedAt: null,
                deletedBy: null,
                updateBy: user.name,
                updateAt: new Date(),
            },
        });

        return mergeTemplateWithOverride(template, updated);
    }

    const createdOverride = await prisma.MST_CFG_SystemLevel.create({
        data: {
            level: template.level,
            parameterName: template.parameterName,
            parameterValue: overrideData.parameterValue ?? template.parameterValue,
            impact: template.impact,
            remark: template.remark,
            clientId: user.clientId,
            companyId: effectiveCompanyId,
            createdBy: user.name,
            createdById: user.id,
            createdByRole: user.role,
        },
    });

    return mergeTemplateWithOverride(template, createdOverride);
};

const updateSystemLevel = async (id, body, user, companyId) => {
    const record = await findSystemLevelById(id);
    const template = await findTemplateForRecord(record);
    const normalizedBody = normalizeSystemLevelPayload(body);

    if (user.role === "Super Admin") {
        const { updatedTemplate } = await updateTemplateAndOverrides(template, normalizedBody, user);
        return ok({
            message: "SystemLevel updated successfully",
            data: updatedTemplate,
        });
    }

    const updatedOverride = await upsertClientOverride(template, normalizedBody, user, companyId);
    return ok({
        message: "SystemLevel updated successfully",
        data: updatedOverride,
    });
};

const deleteSystemLevel = async (id, user) => {
    if (user.role !== "Super Admin") {
        throw AppError.forbidden("You are not authorized to Delete systemLevel");
    }

    const template = await findTemplateForRecord(await findSystemLevelById(id));
    const timestamp = new Date();

    await prisma.MST_CFG_SystemLevel.updateMany({
        where: {
            level: template.level,
            parameterName: template.parameterName,
            deleted: false,
        },
        data: {
            deleted: true,
            deletedAt: timestamp,
            deletedBy: user.name,
            updateBy: user.name,
            updateAt: timestamp,
        },
    });

    return ok({
        message: "SystemLevel deleted successfully",
        data: { count: 1 },
    });
};

module.exports = {
    searchSystemLevels,
    detailsSystemLevel,
    addSystemLevel,
    updateSystemLevel,
    deleteSystemLevel,
};
