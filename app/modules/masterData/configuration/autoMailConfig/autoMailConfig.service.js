const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");

const service = {};

const includeRelations = {
    reportName: true,
    roles: {
        include: {
            role: true,
        },
    },
};

const normalizeRoleIds = (roleIds) => {
    if (!roleIds) return [];
    const list = Array.isArray(roleIds) ? roleIds : [roleIds];
    return [
        ...new Set(
            list
                .map((item) => {
                    if (!item) return "";
                    if (typeof item === "object") {
                        return String(item.roleId || item.id || "").trim();
                    }
                    return String(item).trim();
                })
                .filter(Boolean)
        ),
    ];
};

const assertCompanyId = (companyId) => {
    if (!companyId) {
        throw AppError.badRequest("companyId is required");
    }
};

const validateSchedule = (body = {}) => {
    if (!["REPORT", "NOTIFICATION"].includes(body.mailType)) {
        throw AppError.badRequest("Invalid mailType");
    }

    if (body.mailType === "REPORT" && !body.reportNameId) {
        throw AppError.badRequest("reportNameId is required for report mail type");
    }

    if (!["DAILY", "WEEKLY", "MONTHLY"].includes(body.frequency)) {
        throw AppError.badRequest("Invalid frequency");
    }

    if (!body.sendTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.sendTime))) {
        throw AppError.badRequest("sendTime must be in HH:mm format");
    }

    if (body.frequency === "WEEKLY") {
        const dayOfWeek = Number(body.dayOfWeek);
        if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
            throw AppError.badRequest("dayOfWeek must be between 0 and 6 for weekly frequency");
        }
    }

    if (body.frequency === "MONTHLY") {
        const dayOfMonth = Number(body.dayOfMonth);
        if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
            throw AppError.badRequest("dayOfMonth must be between 1 and 31 for monthly frequency");
        }
    }
};

const buildData = (body = {}, user = {}, companyId, fallbackRoleIds = []) => {
    const rawRoles = body.roles !== undefined ? body.roles : body.roleIds;
    const roleIds = rawRoles === undefined
        ? normalizeRoleIds(fallbackRoleIds)
        : normalizeRoleIds(rawRoles);
    if (!roleIds.length) {
        throw AppError.badRequest("roleIds is required");
    }

    validateSchedule(body);

    return {
        mailType: body.mailType,
        reportNameId: body.mailType === "REPORT" ? body.reportNameId : null,
        frequency: body.frequency,
        sendTime: body.sendTime,
        dayOfWeek: body.frequency === "WEEKLY" ? Number(body.dayOfWeek) : null,
        dayOfMonth: body.frequency === "MONTHLY" ? Number(body.dayOfMonth) : null,
        isActive: body.isActive ?? true,
        clientId: user.clientId,
        companyId,
        roleIds,
    };
};

service.addAutoMailConfig = async (body = {}, user = {}, companyId) => {
    try {
        assertCompanyId(companyId);
        const data = buildData(body, user, companyId);

        const created = await prisma.MST_CFG_AutoMailConfig.create({
            data: {
                mailType: data.mailType,
                reportNameId: data.reportNameId,
                frequency: data.frequency,
                sendTime: data.sendTime,
                dayOfWeek: data.dayOfWeek,
                dayOfMonth: data.dayOfMonth,
                isActive: data.isActive,
                clientId: data.clientId,
                companyId: data.companyId,
                createdBy: user.name,
                createdById: user.id,
                createdByRole: user.role,
                roles: {
                    create: data.roleIds.map((roleId) => ({ roleId })),
                },
            },
            include: includeRelations,
        });

        return { message: "Auto Mail Config added successfully", data: created };
    } catch (error) {
        throw commonErrorHandler(error, "Auto Mail Config", "addAutoMailConfig");
    }
};

service.updateAutoMailConfig = async (id, body = {}, user = {}, companyId) => {
    try {
        assertCompanyId(companyId);

        const existing = await prisma.MST_CFG_AutoMailConfig.findFirst({
            where: {
                id,
                companyId,
                ...(user.role !== "Super Admin" && { clientId: user.clientId }),
            },
            include: { roles: true },
        });
        if (!existing) throw AppError.notFound("Auto Mail Config not found");

        const rolePayload = body.roles !== undefined ? body.roles : body.roleIds;
        const mergedBody = {
            ...existing,
            ...body,
            roles: rolePayload,
        };
        const data = buildData(mergedBody, user, companyId, existing.roles.map((role) => role.roleId));
        const scheduleChanged = [
            data.frequency !== existing.frequency,
            data.sendTime !== existing.sendTime,
            data.dayOfWeek !== existing.dayOfWeek,
            data.dayOfMonth !== existing.dayOfMonth,
        ].some(Boolean);

        const updated = await prisma.$transaction(async (tx) => {
            await tx.MST_CFG_AutoMailConfig_Role.deleteMany({
                where: { autoMailConfigId: id },
            });

            return tx.MST_CFG_AutoMailConfig.update({
                where: { id },
                data: {
                    mailType: data.mailType,
                    reportNameId: data.reportNameId,
                    frequency: data.frequency,
                    sendTime: data.sendTime,
                    dayOfWeek: data.dayOfWeek,
                    dayOfMonth: data.dayOfMonth,
                    isActive: data.isActive,
                    updateBy: user.id,
                    updateAt: new Date(),
                    ...(scheduleChanged && {
                        lastRunAt: null,
                        lastStatus: null,
                        lastError: null,
                    }),
                    roles: {
                        create: data.roleIds.map((roleId) => ({ roleId })),
                    },
                },
                include: includeRelations,
            });
        });

        return { message: "Auto Mail Config updated successfully", data: updated };
    } catch (error) {
        throw commonErrorHandler(error, "Auto Mail Config", "updateAutoMailConfig");
    }
};

service.updateAutoMailConfigStatus = async (id, body = {}, user = {}, companyId) => {
    try {
        assertCompanyId(companyId);

        if (typeof body.isActive !== "boolean") {
            throw AppError.badRequest("isActive must be true or false");
        }

        const existing = await prisma.MST_CFG_AutoMailConfig.findFirst({
            where: {
                id,
                companyId,
                ...(user.role !== "Super Admin" && { clientId: user.clientId }),
            },
        });
        if (!existing) throw AppError.notFound("Auto Mail Config not found");

        const updated = await prisma.MST_CFG_AutoMailConfig.update({
            where: { id },
            data: {
                isActive: body.isActive,
                updateBy: user.name || user.id,
                updateAt: new Date(),
            },
            include: includeRelations,
        });

        return {
            message: body.isActive
                ? "Auto Mail Config activated successfully"
                : "Auto Mail Config deactivated successfully",
            data: updated,
        };
    } catch (error) {
        throw commonErrorHandler(error, "Auto Mail Config", "updateAutoMailConfigStatus");
    }
};

module.exports = service;
