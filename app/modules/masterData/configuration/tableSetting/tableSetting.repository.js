const prisma = require("../../../../shared/prisma/prisma");

function findUserById(id) {
    return prisma.MST_ADM_User.findUnique({
        where: { id },
        select: {
            id: true,
            name: true,
            role: true,
            isSuperAdmin: true,
            clientId: true,
            defaultRoleId: true,
            createdById: true,
        },
    });
}

function findTableSettingByRole(tableName, roleId) {
    return prisma.MST_CFG_TableSetting.findFirst({
        where: { tableName, roleId },
    });
}

function findAnyRoleTableSetting(tableName) {
    return prisma.MST_CFG_TableSetting.findFirst({
        where: {
            tableName,
        },
        orderBy: { createdAt: 'asc' },
    });
}

function findAnyTableSetting(tableName) {
    return prisma.MST_CFG_TableSetting.findFirst({
        where: { tableName },
    });
}

function findRoleById(id) {
    return prisma.MST_GBL_Role.findUnique({
        where: { id },
        select: {
            id: true,
            roleName: true,
            clientId: true,
            companyId: true,
            admin: true,
            createdById: true,
            createdByRole: true,
        },
    });
}

function findClientAdminRole(clientId, companyId = null) {
    return prisma.MST_GBL_Role.findFirst({
        where: {
            clientId,
            roleName: 'Client Admin',
            ...(companyId ? { companyId } : {}),
        },
        orderBy: { createdAt: 'asc' },
        select: {
            id: true,
            roleName: true,
            clientId: true,
            companyId: true,
            admin: true,
            createdById: true,
            createdByRole: true,
        },
    });
}

function findAllClientAdminRoles() {
    return prisma.MST_GBL_Role.findMany({
        where: {
            clientId: { not: 1000 },
            roleName: 'Client Admin',
        },
        select: {
            id: true,
            roleName: true,
            clientId: true,
            admin: true,
            createdById: true,
            createdByRole: true,
        },
        orderBy: [
            { clientId: 'asc' },
            { createdAt: 'asc' },
        ],
    });
}

function findRolesByClientId(clientId) {
    return prisma.MST_GBL_Role.findMany({
        where: { clientId },
        select: {
            id: true,
            roleName: true,
            clientId: true,
            admin: true,
            createdById: true,
            createdByRole: true,
        },
        orderBy: [
            { admin: 'desc' },
            { createdAt: 'asc' },
        ],
    });
}

function findSuperAdminRole() {
    return prisma.MST_GBL_Role.findFirst({
        where: {
            clientId: 1000,
            admin: true,
        },
        orderBy: { createdAt: 'asc' },
        select: {
            id: true,
            roleName: true,
            clientId: true,
            admin: true,
            createdById: true,
            createdByRole: true,
        },
    });
}

function findTranslationsForEntityIds(entityIds) {
    return prisma.MST_GBL_Translation.findMany({
        where: {
            entityType: "TABLE_SETTING",
            entityId: { in: entityIds },
        },
        select: { id: true, entityId: true, languageCode: true },
    });
}

function findTranslationsForSetting(settingId, languageCode) {
    return prisma.MST_GBL_Translation.findMany({
        where: {
            entityType: "TABLE_SETTING",
            entityId: { startsWith: `${settingId}::` },
            languageCode,
        },
    });
}

function createTableSetting(data) {
    return prisma.MST_CFG_TableSetting.create({ data });
}

function updateTableSetting(id, data) {
    return prisma.MST_CFG_TableSetting.update({
        where: { id },
        data,
    });
}

function updateTableSettingsByTableName(tableName, data) {
    return prisma.MST_CFG_TableSetting.updateMany({
        where: { tableName },
        data,
    });
}

function findTableSettingsByTableName(tableName) {
    return prisma.MST_CFG_TableSetting.findMany({
        where: { tableName },
        select: { id: true, roleId: true, clientId: true },
    });
}

function createTranslations(data) {
    return prisma.MST_GBL_Translation.createMany({
        data,
        skipDuplicates: true,
    });
}

function updateTranslation(id, data) {
    return prisma.MST_GBL_Translation.update({
        where: { id },
        data,
    });
}

function findJuniorUsers(seniorId) {
    return prisma.MST_ADM_User.findMany({
        where: { createdById: seniorId, role: "USER" },
    });
}

function findRoleSettings(where, skip = 0, take = 50) {
    return prisma.MST_CFG_TableSetting.findMany({
        where,
        include: {
            Role: {
                select: {
                    id: true,
                    roleName: true,
                    clientId: true,
                    admin: true,
                },
            },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
    });
}

function countRoleSettings(where) {
    return prisma.MST_CFG_TableSetting.count({ where });
}

function findDistinctTableNames(where, skip = 0, take = 50, order = 'asc') {
    return prisma.MST_CFG_TableSetting.groupBy({
        by: ['tableName'],
        where,
        orderBy: { tableName: order },
        skip,
        take,
    });
}

async function countDistinctTableNames(where) {
    const rows = await prisma.MST_CFG_TableSetting.groupBy({
        by: ['tableName'],
        where,
    });

    return rows.length;
}

function findDescendantRolesForCascade(parentRole) {
    if (!parentRole) return [];

    if (parentRole.clientId === 1000 && parentRole.admin) {
        return prisma.MST_GBL_Role.findMany({
            where: {
                clientId: { not: 1000 },
            },
            select: { id: true },
        });
    }

    if (parentRole.admin || parentRole.roleName === 'Client Admin') {
        return prisma.MST_GBL_Role.findMany({
            where: {
                clientId: parentRole.clientId,
                NOT: { id: parentRole.id },
            },
            select: { id: true },
        });
    }

    return [];
}

module.exports = {
    findUserById,
    findTableSettingByRole,
    findAnyRoleTableSetting,
    findAnyTableSetting,
    findRoleById,
    findClientAdminRole,
    findAllClientAdminRoles,
    findRolesByClientId,
    findSuperAdminRole,
    findTranslationsForEntityIds,
    findTranslationsForSetting,
    createTableSetting,
    updateTableSetting,
    updateTableSettingsByTableName,
    findTableSettingsByTableName,
    createTranslations,
    updateTranslation,
    findJuniorUsers,
    findRoleSettings,
    countRoleSettings,
    findDistinctTableNames,
    countDistinctTableNames,
    findDescendantRolesForCascade,
};
