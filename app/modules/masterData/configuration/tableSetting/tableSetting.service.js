const autoTranslateService = require('../../../../shared/helpers/autoTranslateService');
const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const tableSettingRepository = require('./tableSetting.repository');
const {
    collectHeaderNames,
    collectChangedHeaderNames,
    buildTranslationEntityIds,
    buildExistingTranslationMap,
    buildTranslationPayloads,
    buildTranslationLookupMap,
    applyTranslationsToSettings,
    restoreOriginalEnglishHeaders,
    getRemovedFields,
} = require('./tableSetting.mapper');

const tableSetting = {};

const applySettingsAcrossTableName = async ({
    tableName,
    settingsToSave,
    actingUser,
    userInfo,
    translationMap,
}) => {
    const now = new Date();

    await tableSettingRepository.updateTableSettingsByTableName(tableName, {
        settings: settingsToSave,
        updateBy: actingUser.name,
        updateAt: now,
    });

    if (Object.keys(translationMap || {}).length === 0) {
        return;
    }

    const allSettings = await tableSettingRepository.findTableSettingsByTableName(tableName);
    await Promise.all(
        allSettings.map((setting) => saveHeaderTranslations(
            tableName,
            setting.id,
            settingsToSave,
            translationMap,
            { ...userInfo, clientId: setting.clientId || userInfo.clientId }
        ))
    );
};

const normalizeRoleValue = (value) => String(value || '').trim().toLowerCase();
const isSuperadmin = (user) => {
    const normalizedRole = normalizeRoleValue(user?.role);
    return Boolean(user?.isSuperAdmin)
        || normalizedRole === 'super admin'
        || normalizedRole === 'superadmin';
};
const isAdmin = (user) => {
    const normalizedRole = normalizeRoleValue(user?.role);
    return normalizedRole === 'admin' || normalizedRole === 'client admin';
};
const isClientAdminRole = (role) => normalizeRoleValue(role?.roleName) === 'client admin';

const uniqueIds = (values = []) => [...new Set(values.filter(Boolean))];
const resolveActingRoleId = (actingUser, headerRoleId = null, targetRoleId = null) => (
    headerRoleId || targetRoleId || null
);
const resolveSaveTargetRoleId = (headerRoleId = null, targetRoleId = null) => (
    targetRoleId || headerRoleId || null
);
const isTableNameOnlySelect = (select = {}) => (
    select
    && typeof select === 'object'
    && !Array.isArray(select)
    && select.tableName === true
    && Object.keys(select).length === 1
);

const getInheritedRoleIdsForRole = async (roleId) => {
    const inheritedRoleIds = [];
    const visitedRoleIds = new Set();
    let currentRoleId = roleId || null;

    while (currentRoleId && !visitedRoleIds.has(currentRoleId)) {
        visitedRoleIds.add(currentRoleId);
        const role = await tableSettingRepository.findRoleById(currentRoleId);
        if (!role?.createdById) {
            break;
        }

        const creatorUser = await tableSettingRepository.findUserById(role.createdById);
        const parentRoleId = creatorUser?.defaultRoleId || null;

        if (!parentRoleId || visitedRoleIds.has(parentRoleId)) {
            break;
        }

        inheritedRoleIds.push(parentRoleId);
        currentRoleId = parentRoleId;
    }

    return inheritedRoleIds;
};

const getAccessibleRoleIdsForUser = async (user) => {
    const exactRoleId = user.defaultRoleId || null;
    const superAdminRole = await tableSettingRepository.findSuperAdminRole();
    const inheritedRoleIds = await getInheritedRoleIdsForRole(exactRoleId);

    if (isSuperadmin(user)) {
        const allClientAdminRoles = await tableSettingRepository.findAllClientAdminRoles();
        return uniqueIds([
            exactRoleId,
            ...inheritedRoleIds,
            superAdminRole?.id,
            ...allClientAdminRoles.map((role) => role.id),
        ]);
    }

    const clientAdminRole = await tableSettingRepository.findClientAdminRole(user.clientId);
    return uniqueIds([exactRoleId, ...inheritedRoleIds, clientAdminRole?.id, superAdminRole?.id]);
};

const getSearchRoleIdsForUser = async (user) => {
    const superAdminRole = await tableSettingRepository.findSuperAdminRole();

    if (isSuperadmin(user)) {
        const allClientAdminRoles = await tableSettingRepository.findAllClientAdminRoles();
        return uniqueIds([
            superAdminRole?.id,
            ...allClientAdminRoles.map((role) => role.id),
        ]);
    }

    const clientRoles = await tableSettingRepository.findRolesByClientId(user.clientId);
    const clientAdminRole = clientRoles.find((role) => role.roleName === 'Client Admin');
    const childRoles = clientRoles.filter((role) => role.id !== clientAdminRole?.id);

    return uniqueIds(childRoles.map((role) => role.id));
};

const canManageRoleSetting = (actingUser, targetRole, actingRoleId = null) => {
    if (!actingUser || !targetRole) return false;

    if (isSuperadmin(actingUser)) {
        return true;
    }

    if (targetRole.clientId !== actingUser.clientId) {
        return false;
    }

    return true;
};

const getEffectiveRoleIdsForTargetRole = async (targetRole) => {
    if (!targetRole) return [];

    const inheritedRoleIds = await getInheritedRoleIdsForRole(targetRole.id);
    const clientAdminRole = await tableSettingRepository.findClientAdminRole(targetRole.clientId);
    const superAdminRole = await tableSettingRepository.findSuperAdminRole();

    return uniqueIds([
        targetRole.id,
        ...inheritedRoleIds,
        clientAdminRole?.id,
        superAdminRole?.id,
    ]);
};

const translateHeaderNames = async (headerNames = [], sourceLanguage = 'en') => {
    if (headerNames.length === 0) return {};

    const batchResults = await autoTranslateService.batchTranslate(
        prisma,
        headerNames,
        sourceLanguage
    );

    const translationMap = {};
    headerNames.forEach((headerName, index) => {
        translationMap[headerName] = batchResults[index] || {};
    });

    return translationMap;
};

const saveHeaderTranslations = async (tableName, settingId, settings, translationMap, userInfo) => {
    const entityIds = buildTranslationEntityIds(settingId, settings, translationMap);
    if (entityIds.length === 0) {
        return;
    }

    const existingTranslations = await tableSettingRepository.findTranslationsForEntityIds(entityIds);
    const existingMap = buildExistingTranslationMap(existingTranslations);
    const { toCreate, toUpdate } = buildTranslationPayloads({
        tableName,
        settingId,
        settings,
        translationMap,
        existingMap,
        userInfo,
    });

    if (toCreate.length > 0) {
        await tableSettingRepository.createTranslations(toCreate);
    }

    if (toUpdate.length > 0) {
        await Promise.all(
            toUpdate.map((item) => tableSettingRepository.updateTranslation(item.id, {
                key: item.key,
                value: item.value,
                updateBy: userInfo.name,
                updateAt: new Date(),
            }))
        );
    }
};

tableSetting.searchTableSettings = async (body, user) => {
    const page = Number(body.page || 1);
    const limit = Number(body.limit || 50);
    const roleIds = await getSearchRoleIdsForUser(user);
    const skip = (page - 1) * limit;
    const tableNameOnly = isTableNameOnlySelect(body.select) || body.distinct === 'tableName' || body.distinctField === 'tableName';
    const tableNameSortOrder = body.sortBy === 'tableName' && String(body.sortOrder || '').toLowerCase() === 'desc'
        ? 'desc'
        : 'asc';
    const where = {
        roleId: { in: roleIds.length ? roleIds : ['00000000-0000-0000-0000-000000000000'] },
    };

    if (body.filters?.tableName) {
        where.tableName = { contains: body.filters.tableName, mode: 'insensitive' };
    }

    if (tableNameOnly) {
        const distinctWhere = {};
        if (body.filters?.tableName) {
            distinctWhere.tableName = { contains: body.filters.tableName, mode: 'insensitive' };
        }

        const [rows, totalRecords] = await Promise.all([
            tableSettingRepository.findDistinctTableNames(distinctWhere, skip, limit, tableNameSortOrder),
            tableSettingRepository.countDistinctTableNames(distinctWhere),
        ]);
        const tableNames = rows.map((item) => item.tableName).filter(Boolean);
        const menuMap = new Map();

        if (tableNames.length > 0) {
            const menus = await prisma.MST_GBL_Menu.findMany({
                where: {
                    componentName: { in: tableNames },
                },
                select: {
                    id: true,
                    componentName: true,
                },
            });

            menus.forEach((menu) => {
                if (!menuMap.has(menu.componentName)) {
                    menuMap.set(menu.componentName, menu.id);
                }
            });
        }

        return {
            message: 'Table settings fetched successfully',
            data: {
                data: tableNames.map((tableName) => ({
                    tableName,
                    tableId: menuMap.get(tableName) || null,
                })),
                totalRecords,
                totalPages: Math.ceil(totalRecords / limit),
                currentPage: page,
            },
        };
    }

    const [data, totalRecords] = await Promise.all([
        tableSettingRepository.findRoleSettings(where, skip, limit),
        tableSettingRepository.countRoleSettings(where),
    ]);

    const tableNames = [...new Set(data.map((item) => item.tableName).filter(Boolean))];
    const menuMap = new Map();

    if (tableNames.length > 0) {
        const menus = await prisma.MST_GBL_Menu.findMany({
            where: {
                componentName: { in: tableNames },
            },
            select: {
                id: true,
                componentName: true,
            },
        });

        menus.forEach((menu) => {
            if (!menuMap.has(menu.componentName)) {
                menuMap.set(menu.componentName, menu.id);
            }
        });
    }

    const enrichedData = data.map((item) => ({
        ...item,
        tableId: menuMap.get(item.tableName) || null,
    }));

    return {
        message: 'Table settings fetched successfully',
        data: {
            data: enrichedData,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
            currentPage: page,
        },
    };
};

tableSetting.getEffectiveTableSetting = async (
    tableName,
    userId,
    languageCode,
    targetRoleId = null,
    headerRoleId = null,
    headerCompanyId = null,
) => {
    const user = await tableSettingRepository.findUserById(userId);
    if (!user) throw AppError.notFound("User not found");
    if (!headerRoleId) {
        throw AppError.badRequest("role header is required");
    }

    let effectiveSetting = null;
    const selectedRoleId = resolveActingRoleId(user, headerRoleId, targetRoleId);
    const selectedRole = selectedRoleId ? await tableSettingRepository.findRoleById(selectedRoleId) : null;
    const roleCompanyId = headerCompanyId || selectedRole?.companyId || null;
    const clientAdminRole = await tableSettingRepository.findClientAdminRole(user.clientId, roleCompanyId)
        || await tableSettingRepository.findClientAdminRole(user.clientId);
    const superAdminRole = await tableSettingRepository.findSuperAdminRole();

    const roleIds = uniqueIds([
        selectedRoleId,
        clientAdminRole?.id,
        superAdminRole?.id,
    ]);

    for (const roleId of roleIds) {
        effectiveSetting = await tableSettingRepository.findTableSettingByRole(tableName, roleId);
        if (effectiveSetting) {
            break;
        }
    }

    if (!effectiveSetting) {
        effectiveSetting = await tableSettingRepository.findAnyTableSetting(tableName);
    }

    if (!effectiveSetting || !languageCode || languageCode === 'en') {
        return effectiveSetting;
    }

    const translations = await tableSettingRepository.findTranslationsForSetting(effectiveSetting.id, languageCode);
    if (translations.length === 0) {
        return effectiveSetting;
    }

    return {
        ...effectiveSetting,
        settings: applyTranslationsToSettings(
            effectiveSetting.settings,
            buildTranslationLookupMap(translations)
        )
    };
};

tableSetting.saveTableSetting = async (
    tableName,
    userId,
    settings,
    targetRoleId,
    autoTranslate = true,
    headerRoleId = null,
    headerCompanyId = null,
) => {
    const actingUser = await tableSettingRepository.findUserById(userId);
    if (!actingUser) throw AppError.notFound("Acting user not found");
    if (!headerRoleId) {
        throw AppError.badRequest("role header is required");
    }
    if (!isSuperadmin(actingUser) && !headerCompanyId) {
        throw AppError.badRequest("company header is required for non-Super Admin role");
    }

    const userInfo = {
        clientId: actingUser.clientId,
        role: actingUser.role,
        id: actingUser.id,
        name: actingUser.name,
    };

    const superAdminRole = await tableSettingRepository.findSuperAdminRole();
    if (!superAdminRole) {
        throw AppError.notFound("Super Admin role not found");
    }

    const firstRoleLevelSetting = await tableSettingRepository.findAnyRoleTableSetting(tableName);
    const firstExistingSetting = firstRoleLevelSetting || await tableSettingRepository.findAnyTableSetting(tableName);

    if (!firstExistingSetting && !isSuperadmin(actingUser)) {
        throw AppError.forbidden("Base table setting must be created by Super Admin first.");
    }

    const targetResolvedRoleId = firstExistingSetting
        ? resolveSaveTargetRoleId(headerRoleId, targetRoleId)
        : superAdminRole.id;

    if (!targetResolvedRoleId) {
        throw AppError.badRequest("Role header is required to save table setting");
    }

    const targetRole = await tableSettingRepository.findRoleById(targetResolvedRoleId);
    if (!targetRole) throw AppError.notFound("Target role not found");

    if (headerCompanyId && targetRole.companyId && targetRole.companyId !== headerCompanyId) {
        throw AppError.badRequest("Role does not belong to selected company");
    }

    if (!canManageRoleSetting(actingUser, targetRole, headerRoleId)) {
        throw AppError.forbidden("You do not have permission to manage this role's table setting.");
    }

    const existingSetting = await tableSettingRepository.findTableSettingByRole(tableName, targetResolvedRoleId);

    let settingsToSave = settings;
    if (existingSetting && !isSuperadmin(actingUser)) {
        settingsToSave = restoreOriginalEnglishHeaders(existingSetting.settings, settings);
    }

    let translationMap = {};
    if (autoTranslate && isSuperadmin(actingUser) && Array.isArray(settingsToSave) && settingsToSave.length > 0) {
        const changedHeaderNames = existingSetting
            ? collectChangedHeaderNames(existingSetting.settings, settingsToSave)
            : collectHeaderNames(settingsToSave);

        translationMap = await translateHeaderNames(changedHeaderNames, 'en');
    }

    if (!existingSetting) {
        const created = await tableSettingRepository.createTableSetting({
            tableName,
            roleId: targetResolvedRoleId,
            settings: settingsToSave,
            clientId: targetRole.clientId,
            createdByRole: actingUser.role,
            createdById: userId,
            createdBy: actingUser.name
        });
        if (Object.keys(translationMap).length > 0) {
            await saveHeaderTranslations(tableName, created.id, settingsToSave, translationMap, userInfo);
        }
        return created;
    }

    const oldSettings = existingSetting.settings;

    if (targetRole.admin || isClientAdminRole(targetRole)) {
        const removedFields = getRemovedFields(oldSettings, settingsToSave);
        if (removedFields.length > 0) {
            await tableSetting.cascadeRemoveFields(tableName, targetResolvedRoleId, removedFields);
        }
    }

    if (isSuperadmin(actingUser)) {
        await applySettingsAcrossTableName({
            tableName,
            settingsToSave,
            actingUser,
            userInfo,
            translationMap,
        });

        return tableSettingRepository.findTableSettingByRole(tableName, targetResolvedRoleId)
            || tableSettingRepository.findAnyTableSetting(tableName);
    }

    const updated = await tableSettingRepository.updateTableSetting(existingSetting.id, {
        settings: settingsToSave,
        roleId: targetResolvedRoleId,
        updateBy: actingUser.name,
        updateAt: new Date()
    });

    if (Object.keys(translationMap).length > 0) {
        await saveHeaderTranslations(tableName, existingSetting.id, settingsToSave, translationMap, userInfo);
    }
    return updated;
};

tableSetting.cascadeRemoveFields = async (tableName, seniorRoleId, removedFields) => {
    if (!removedFields || removedFields.length === 0) return;

    const parentRole = await tableSettingRepository.findRoleById(seniorRoleId);
    const descendants = await tableSettingRepository.findDescendantRolesForCascade(parentRole);
    for (const childRole of descendants) {
        const childSetting = await tableSettingRepository.findTableSettingByRole(tableName, childRole.id);
        if (childSetting) {
            const updatedFields = childSetting.settings.filter(
                (field) => !removedFields.includes(field.field)
            );
            await tableSettingRepository.updateTableSetting(childSetting.id, {
                settings: updatedFields,
                updateBy: 'cascadeRemoveFields',
                updateAt: new Date()
            });
        }
    }
};

module.exports = tableSetting;
