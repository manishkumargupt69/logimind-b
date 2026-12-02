const jwt = require('jsonwebtoken');
const debug = require('debug')('app:auth');
const prisma = require('../shared/prisma/prisma');
const bcrypt = require('bcrypt');
const _ = require('lodash');
const { getLabel, Label, getUILabels, isSupportedLanguage } = require('../../labels/label');
const commonUtils = require('../shared/helpers/commonUtil');
const AppError = require('../shared/errors/AppError');
const { sendErrorResponse } = require('../shared/http/reqHandler');
const HTTP_STATUS = require('../shared/http/httpStatus');
const logger = require('../shared/logging/winstonLogger')('[AuthService]');
const config = require('../shared/config/config');
const { compareSecret } = require('../shared/auth/authSecurity');
const redisClient = require('../shared/integrations/redisClient');

const service = {};

const DEFAULT_SESSION_SETTINGS = {
    WEB_LOGIN_SESSION_HOURS: 24,
    MOBILE_LOGIN_SESSION_HOURS: 48,
    MAX_ACTIVE_SESSIONS_PER_USER: 5,
};

const AUTH_SYSTEM_PARAMETERS = Object.keys(DEFAULT_SESSION_SETTINGS);
const SUPER_ADMIN_CLIENT_ID = 1000;

const detectPlatform = (req) => {
    const platformHeader = String(req.headers['x-platform'] || '').trim().toUpperCase();
    if (platformHeader === 'MOBILE') return 'MOBILE';
    const ua = (req.headers['user-agent'] || '').toLowerCase();
    const mobileFrameworks = ['dart', 'flutter', 'okhttp', 'alamofire', 'cfnetwork', 'dalvik', 'react-native', 'expo'];
    if (mobileFrameworks.some(fw => ua.includes(fw))) return 'MOBILE';
    return 'WEB';
};

const getLoginSource = (platform) => {
    if (String(platform || '').toUpperCase().startsWith('MOBILE')) return 'MOBILE';
    return 'WEB';
};

const parsePositiveInteger = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) return fallback;
    return parsed;
};

const getAuthSystemSettings = async (clientId, companyId = null) => {
    const normalizedClientId = Number(clientId);
    const clientIds = [...new Set([normalizedClientId, SUPER_ADMIN_CLIENT_ID].filter(Boolean))];

    const configs = await prisma.MST_CFG_SystemLevel.findMany({
        where: {
            level: 'AUTH',
            parameterName: { in: AUTH_SYSTEM_PARAMETERS },
            clientId: { in: clientIds },
            deleted: false,
            OR: [
                { companyId: null },
                ...(companyId ? [{ companyId }] : []),
            ],
        },
        select: {
            parameterName: true,
            parameterValue: true,
            clientId: true,
            companyId: true,
            createdAt: true,
            updateAt: true,
        },
    });

    const values = { ...DEFAULT_SESSION_SETTINGS };
    const selectedConfigs = {};
    const getPriority = (item) => {
        if (item.clientId === normalizedClientId && companyId && item.companyId === companyId) return 3;
        if (item.clientId === SUPER_ADMIN_CLIENT_ID && !item.companyId) return 1;
        return 0;
    };

    for (const item of configs) {
        const current = selectedConfigs[item.parameterName];
        const itemPriority = getPriority(item);
        const currentPriority = current ? getPriority(current) : 0;
        const itemUpdatedAt = new Date(item.updateAt || item.createdAt).getTime();
        const currentUpdatedAt = current ? new Date(current.updateAt || current.createdAt).getTime() : 0;

        if (
            itemPriority > 0
            && (!current
            || itemPriority > currentPriority
            || (itemPriority === currentPriority && itemUpdatedAt > currentUpdatedAt))
        ) {
            selectedConfigs[item.parameterName] = item;
        }
    }

    for (const item of Object.values(selectedConfigs)) {
        values[item.parameterName] = parsePositiveInteger(
            item.parameterValue,
            values[item.parameterName]
        );
    }

    return values;
};

const getSessionConfig = (loginSource, settings) => {
    const hours = loginSource === 'MOBILE'
        ? settings.MOBILE_LOGIN_SESSION_HOURS
        : settings.WEB_LOGIN_SESSION_HOURS;

    return {
        expiresIn: `${hours}h`,
        durationMs: hours * 60 * 60 * 1000,
    };
};

const getSessionExpiryDate = (sessionConfig, fromDate = new Date()) => {
    return new Date(fromDate.getTime() + sessionConfig.durationMs);
};

const getAuthorizationToken = (headers = {}) => {
    const authorization = headers.authorization || headers.Authorization;
    if (!authorization || typeof authorization !== 'string') {
        return null;
    }

    const trimmed = authorization.trim();
    const bearerMatch = trimmed.match(/^Bearer\s+(.+)$/i);
    return bearerMatch ? bearerMatch[1].trim() : trimmed;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const resolveCompanyScopedDefaults = (user) => {
    const companies = Array.isArray(user?.userCompany) ? user.userCompany : [];
    const selectedCompanyId = user?.defaultCompanyId || companies[0]?.companyId || null;
    const selectedCompany = companies.find((company) => company.companyId === selectedCompanyId) || companies[0] || null;
    const isSuperAdmin = Boolean(user?.isSuperAdmin);
    const selectedBranchCode = selectedCompany?.userBranch?.find(
        (branchItem) => branchItem?.branchId === selectedCompany?.defaultBranchId,
    )?.branch?.branchCode || null;

    if (isSuperAdmin) {
        return {
            defaultCompanyId: selectedCompany?.companyId || user?.defaultCompanyId || null,
            defaultCompanyName: selectedCompany?.company?.name || user?.defaultCompanyName || null,
            defaultRoleId: user?.defaultRoleId || null,
            defaultRoleName: user?.defaultRoleName || user?.role || null,
            defaultBranchId: selectedCompany?.defaultBranchId || null,
            defaultBranchName: selectedBranchCode || selectedCompany?.defaultBranchName || null,
            selectedCompany,
        };
    }

    return {
        defaultCompanyId: selectedCompany?.companyId || user?.defaultCompanyId || null,
        defaultCompanyName: selectedCompany?.company?.name || user?.defaultCompanyName || null,
        // Role/branch defaults must come from the selected company only.
        // If no selected company mapping exists, return null instead of user-level fallback values.
        defaultRoleId: selectedCompany?.defaultRoleId || null,
        defaultRoleName: selectedCompany?.defaultRoleName || null,
        defaultBranchId: selectedCompany?.defaultBranchId || null,
        defaultBranchName: selectedBranchCode || selectedCompany?.defaultBranchName || null,
        selectedCompany,
    };
};

const authError = (message, statusCode = HTTP_STATUS.UNAUTHORIZED, metadata = {}) => {
    return new AppError(message, statusCode, metadata);
};

const getUserAllowedLogin = async (user) => {
    if (user && typeof user.allowedLogin === 'boolean') {
        return user.allowedLogin;
    }
    try {
        const rows = await prisma.$queryRawUnsafe(
            `SELECT "allowedLogin" FROM "MST_ADM_User" WHERE id = $1 LIMIT 1`,
            user.id
        );
        return Boolean(rows?.[0]?.allowedLogin);
    } catch (_) {
        return false;
    }
};

const resolveUserVendorAndCustomer = (user = {}) => {
    const vendorId = user.vendorId || user.userVendor?.[0]?.vendorId || null;
    const isVendor = Boolean(
        vendorId ||
        (Array.isArray(user.userVendor) && user.userVendor.length > 0) ||
        user.userType === 'VENDOR' ||
        user.userType === 'VENDORTEAM'
    );

    const customerId = user.customerId || user.userCustomer?.[0]?.customerId || null;
    const isCustomer = Boolean(
        customerId ||
        (Array.isArray(user.userCustomer) && user.userCustomer.length > 0) ||
        user.userType === 'CUSTOMER'
    );

    return {
        vendorId,
        isVendor,
        customerId,
        isCustomer,
    };
};

const VALIDATE_USER_SELECT = {
    id: true,
    clientId: true,
    isActive: true,
    defaultLanguage: true,
    role: true,
    companyId: true,
    defaultCompanyId: true,
    defaultCompanyName: true,
    defaultBranchId: true,
    defaultBranchName: true,
    defaultRoleId: true,
    defaultRoleName: true,
    name: true,
    email: true,
    mobile: true,
    userId: true,
    userType: true,
    customerId: true,
    vendorId: true,
    vendorTeamId: true,
    userVendor: {
        select: {
            id: true,
            userId: true,
            vendorId: true,
        },
    },
    userCustomer: {
        select: {
            id: true,
            userId: true,
            customerId: true,
        },
    },
    employee: {
        select: {
            id: true,
            mechanicMasters: {
                select: { id: true },
            },
        },
    },
    isSuperAdmin: true,
    isAdmin: true,
    createdBy: true,
    createdById: true,
    createdByRole: true,
    company: {
        select: {
            state: {
                select: {
                    country: {
                        select: { timezone: true, currency: true, code: true },
                    },
                },
            },
        },
    },
};

const getAuthTokenCacheKey = (token) => `auth:token:${token}`;
const getAuthUserCacheKey = (userId) => `auth:user:${userId}`;
const getRoleCacheKey = (roleId) => `auth:role:${roleId}`;
const getClientActiveCacheKey = (clientId) => `auth:client:${clientId}:active`;
const getSessionActivityCacheKey = (sessionId) => `auth:session:${sessionId}:activity`;

const getSafeCacheTtl = (ttlSeconds) => {
    const parsed = Number(ttlSeconds);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
};

const buildCachedAuthPayload = ({ user, session, userLang, timezone, currency }) => ({
    user,
    session,
    userLang,
    timezone,
    currency,
});

const getRoleNameFromCache = async (roleId) => {
    const cacheKey = getRoleCacheKey(roleId);
    const cachedRole = await redisClient.getJson(cacheKey);
    if (cachedRole?.roleName) {
        return cachedRole.roleName;
    }

    const scopedRole = await prisma.MST_GBL_Role.findUnique({
        where: { id: roleId },
        select: { roleName: true },
    });

    if (scopedRole?.roleName) {
        await redisClient.setJson(cacheKey, scopedRole, getSafeCacheTtl(config.authCacheTtlSeconds));
    }

    return scopedRole?.roleName || null;
};

const invalidateSessionTokenCache = async (token, sessionId = null) => {
    if (!token) {
        return;
    }

    await redisClient.delKey(getAuthTokenCacheKey(token));
    if (sessionId) {
        await redisClient.delKey(getSessionActivityCacheKey(sessionId));
    }
};

const invalidateUserProfileCache = async (userId) => {
    if (!userId) {
        return;
    }

    await redisClient.delKey(getAuthUserCacheKey(userId));
};

const invalidateUserSessionCaches = async (userId) => {
    if (!userId) {
        return;
    }

    const sessions = await prisma.MST_ADM_User_LoginHistory.findMany({
        where: { userId },
        select: { id: true, token: true },
    });

    await Promise.all(sessions.map((session) => invalidateSessionTokenCache(session.token, session.id)));
};

const shouldUpdateLastActivity = async (sessionId) => {
    const throttleSeconds = getSafeCacheTtl(config.authLastActivityThrottleSeconds);
    if (!sessionId || !throttleSeconds) {
        return true;
    }

    const activityKey = getSessionActivityCacheKey(sessionId);
    const existingMarker = await redisClient.getJson(activityKey);
    if (existingMarker) {
        return false;
    }

    await redisClient.setJson(activityKey, { touchedAt: new Date().toISOString() }, throttleSeconds);
    return true;
};

const ensureUserIsAvailable = (user) => {
    if (!user) throw authError('User not found', HTTP_STATUS.NOT_FOUND);
    if (user.isActive === false) throw authError('User is inactive', HTTP_STATUS.UNAUTHORIZED);
    return user;
};

const ensureClientIsActive = async (clientId, lang = 'en') => {
    if (!clientId || Number(clientId) === SUPER_ADMIN_CLIENT_ID) return;

    const cacheKey = getClientActiveCacheKey(clientId);
    const cachedClient = await redisClient.getJson(cacheKey);
    if (cachedClient && typeof cachedClient.active === 'boolean') {
        if (cachedClient.active === false) {
            throw authError('Client is inactive', HTTP_STATUS.UNAUTHORIZED);
        }
        return;
    }

    const client = await prisma.MST_GBL_Client.findUnique({
        where: { clientId: Number(clientId) },
        select: { active: true },
    });

    await redisClient.setJson(
        cacheKey,
        { active: Boolean(client?.active) },
        getSafeCacheTtl(config.authCacheTtlSeconds),
    );

    if (!client || client.active === false) {
        throw authError('Client is inactive', HTTP_STATUS.UNAUTHORIZED);
    }
};

// ── Resolve lang — Priority: user pref > cookie > accept-language > 'en' ──
const resolveLang = (cookies, headers, user = null) => {
    return (
        user?.defaultLanguage ||
        cookies?.lang ||
        headers['accept-language']?.split(',')[0]?.slice(0, 2)?.toLowerCase() ||
        'en'
    );
};

const getMenuTranslations = async (lang) => {
    if (!lang || lang === 'en') return {};
    const translations = await prisma.MST_GBL_Translation.findMany({
        where: { entityType: 'MENU', languageCode: lang },
        select: { entityId: true, value: true },
    });
    return Object.fromEntries(translations.map(translation => [translation.entityId, translation.value]));
};

function buildComponentTree(flatComponents, permissionsMap = {}, menuTranslations = {}) {
    const idToNodeMap = new Map();
    const rootNodes = [];

    for (const component of flatComponents) {
        const node = {
            id: component.id,
            componentName: menuTranslations[component.id] || component.componentName,
            moduleName: component.moduleName,
            componentType: component.componentType,
            description: component.description,
            routeLink: component.routeLink,
            mobileRouteLink: component.mobileRouteLink,
            icon: component.icon,
            mobileIcon: component.mobileIcon,
            orderNo: component.orderNo || 0,
            permission: [],
            hasAccess: false,
            children: []
        };
        idToNodeMap.set(component.id, node);
    }

    for (const component of flatComponents) {
        const currentNode = idToNodeMap.get(component.id);
        const parentId = component.parent?.id;
        if (parentId && idToNodeMap.has(parentId)) {
            idToNodeMap.get(parentId).children.push(currentNode);
        } else {
            rootNodes.push(currentNode);
        }
    }

    function applyPermissions(node, inheritedPermissions = []) {
        const directPermissions = permissionsMap[node.id] || [];
        const combinedPermissions = Array.from(new Set([...inheritedPermissions, ...directPermissions]));
        node.permission = combinedPermissions;
        node.hasAccess = combinedPermissions.length > 0;
        for (const child of node.children) {
            applyPermissions(child, combinedPermissions);
        }
    }

    for (const root of rootNodes) applyPermissions(root);

    function sortByOrder(nodes) {
        nodes.sort((a, b) => a.orderNo - b.orderNo);
        for (const node of nodes) {
            if (node.children?.length) sortByOrder(node.children);
        }
    }

    sortByOrder(rootNodes);
    return rootNodes;
}

// Single-query replacement for the old recursive fetchChildrenRecursive + fetchParentRecursive.
// Fetches the full id/parentId map once, then resolves all descendants and ancestors in memory.
async function expandMenuIds(seedIds) {
    const allNodes = await prisma.MST_GBL_Menu.findMany({
        select: { id: true, parentId: true },
    });

    const childrenOf = new Map();
    const parentOf = new Map();
    for (const node of allNodes) {
        parentOf.set(node.id, node.parentId);
        if (node.parentId !== null) {
            if (!childrenOf.has(node.parentId)) childrenOf.set(node.parentId, []);
            childrenOf.get(node.parentId).push(node.id);
        }
    }

    const result = new Set(seedIds);

    // BFS – expand all descendants
    const queue = [...seedIds];
    while (queue.length > 0) {
        const id = queue.shift();
        for (const childId of (childrenOf.get(id) || [])) {
            if (!result.has(childId)) {
                result.add(childId);
                queue.push(childId);
            }
        }
    }

    // Walk up – expand all ancestors
    for (const id of [...result]) {
        let parentId = parentOf.get(id);
        while (parentId != null && !result.has(parentId)) {
            result.add(parentId);
            parentId = parentOf.get(parentId);
        }
    }

    return result;
}

const MENU_SELECT = {
    id: true,
    componentName: true,
    moduleName: true,
    componentType: true,
    description: true,
    routeLink: true,
    icon: true,
    mobileRouteLink: true,
    mobileIcon: true,
    orderNo: true,
    parent: {
        select: {
            id: true,
            componentName: true,
            moduleName: true,
            routeLink: true,
            icon: true,
            mobileRouteLink: true,
            mobileIcon: true,
            orderNo: true,
            parent: {
                select: {
                    id: true,
                    componentName: true,
                    moduleName: true,
                    routeLink: true,
                    icon: true,
                    mobileRouteLink: true,
                    mobileIcon: true,
                    orderNo: true,
                }
            }
        }
    }
};

service.login = async (body, cookies, headers, clientIp) => {
    const lang = resolveLang(cookies, headers);
    debug(body);

    const { userId, password, mpin, loginOtp, iv, logoutSessionId } = body;
    const isDetail = body.detail === true;

    const platform = detectPlatform({ headers });
    const loginSource = getLoginSource(platform);

    logger.debug(`Detected Platform: ${platform}, Login Source: ${loginSource}`);

    if (!password && !mpin && !loginOtp) {
        throw authError(getLabel(lang, Label.INVALID_PASSWORD), HTTP_STATUS.BAD_REQUEST);
    }

    const user = await prisma.MST_ADM_User.findFirst({
        where: {
            isActive: true,
            OR: [{ email: { equals: userId, mode: 'insensitive' } }, { mobile: userId }, { userId: userId }],
        },
        select: {
            id: true, name: true, clientId: true, clientName: true,
            isAdmin: true, isSuperAdmin: true, email: true, mobile: true,
            userId: true, role: true, defaultRoleId: true, defaultRoleName: true,
            defaultCompanyId: true, defaultCompanyName: true, defaultBranchId: true,
            defaultBranchName: true, defaultFinancialYear: true, defaultLanguage: true,
            profilePic: true, pwdHash: true, mpin: true, loginOtp: true,
            loginOtpExpiry: true, failedAttempts: true, lastLogin: true,
            isActive: true,
            primary: true, surface: true, darkTheme: true, fontFamily: true,
            menuTheme: true, menuMode: true, topbarTheme: true,
            menuProfilePosition: true, vendorId: true, vendorTeamId: true,
            customerId: true, userType: true,
            userCompany: {
                select: {
                    companyId: true,
                    defaultRoleId: true,
                    defaultRoleName: true,
                    defaultBranchId: true,
                    defaultBranchName: true,
                    company: {
                        select: {
                            name: true, email: true, legalName: true,
                            state: {
                                select: {
                                    name: true,
                                    country: { select: { name: true, timezone: true, currency: true, code: true } }
                                }
                            }
                        }
                    },
                    userBranch: {
                        select: {
                            id: true, branchId: true,
                            branch: {
                                select: {
                                    id: true, branchName: true, branchCode: true,
                                    city: {
                                        select: {
                                            name: true,
                                            clientWiseCity: {
                                                select: {
                                                    salesOffice: { select: { branchName: true } },
                                                    pickupBranch: { select: { branchName: true } },
                                                    deliveryBranch: { select: { branchName: true } }
                                                }
                                            }
                                        }
                                    }
                                },
                            },
                        },
                    },
                    userRole: {
                        select: {
                            id: true,
                            roleId: true,
                            role: {
                                select: {
                                    id: true,
                                    roleName: true,
                                    nameCode: true,
                                    code: true,
                                },
                            },
                        },
                    },
                },
            },
            userVendor: {
                select: {
                    id: true, userId: true, vendorId: true,
                    vendor: { select: { vendorTypes: { select: { type: { select: { codeValue: true } } } } } }
                }
            },
            userCustomer: true,
            employee: {
                select: { id: true, employeeCode: true, designation: { select: { codeValue: true } } , mechanicMasters: { select: { id: true } } }
            }
        },
    });

    console.log('Fetched User:', user);

    if (!user) throw authError(getLabel(lang, Label.INVALID_CRED), 401);

    // ── Use user's preferred lang from DB for all subsequent errors ──
    const activeLang = user.defaultLanguage || lang || 'en';
    await ensureClientIsActive(user.clientId, activeLang);

    // Step 1: Auto-expire stale sessions before counting
    await prisma.MST_ADM_User_LoginHistory.updateMany({
        where: { userId: user.id, expiresAt: { lt: new Date() }, isActive: true },
        data: { isActive: false, logoutAt: new Date() }
    });

    // ── AUTHENTICATION ────────────────────────────────────
    let isAuthenticated = false;
    let authenticationType = '';

    if (password) {
        let decryptedPassword;
        try {
            decryptedPassword = await commonUtils.decryptPassword(password, iv);
        } catch (err) {
            try {
                const simulated = await commonUtils.simulateFrontendEncryption(password);
                decryptedPassword = await commonUtils.decryptPassword(simulated.password);
            } catch (fallbackError) {
                throw authError(getLabel(activeLang, Label.INVALID_PASSWORD), 401);
            }
        }

        const isMatch = await bcrypt.compare(decryptedPassword, user.pwdHash);
        if (!isMatch) {
            await prisma.MST_ADM_User.update({
                where: { id: user.id },
                data: { failedAttempts: user.failedAttempts + 1 },
            });
            throw authError(getLabel(activeLang, Label.INVALID_PASSWORD), 401);
        }

        isAuthenticated = true;
        authenticationType = 'PASSWORD';
    } else if (mpin) {
        if (!user.mpin) throw authError(getLabel(activeLang, Label.INVALID_USER), HTTP_STATUS.NOT_FOUND);
        const isMpinMatch = await compareSecret(mpin, user.mpin);
        if (!isMpinMatch) {
            await prisma.MST_ADM_User.update({
                where: { id: user.id },
                data: { failedAttempts: user.failedAttempts + 1 },
            });
            throw authError(getLabel(activeLang, Label.INVALID_PASSWORD), 401);
        }
        isAuthenticated = true;
        authenticationType = 'MPIN';
    } else if (loginOtp) {
        if (!user.loginOtp || !user.loginOtpExpiry) throw authError(getLabel(activeLang, Label.INVALID_ATTEMPT), 401);
        if (new Date() > user.loginOtpExpiry) {
            await prisma.MST_ADM_User.update({
                where: { id: user.id },
                data: { loginOtp: null, loginOtpExpiry: null }
            });
            throw authError(getLabel(activeLang, Label.INVALID_TOKEN), 401);
        }
        const isOtpMatch = await compareSecret(loginOtp, user.loginOtp);
        if (!isOtpMatch) {
            await prisma.MST_ADM_User.update({
                where: { id: user.id },
                data: { failedAttempts: user.failedAttempts + 1 },
            });
            throw authError(getLabel(activeLang, Label.INVALID_PASSWORD), 401);
        }
        await prisma.MST_ADM_User.update({
            where: { id: user.id },
            data: { loginOtp: null, loginOtpExpiry: null }
        });
        isAuthenticated = true;
        authenticationType = 'OTP';
    }

    if (!isAuthenticated) throw authError(getLabel(activeLang, Label.INVALID_CRED), 401);

    // ── BUILD MENU (only if detail=true) ──────────────────
    let roleComponentMap = {};
    const resolvedDefaults = resolveCompanyScopedDefaults(user);
    const resolvedDefaultRoleId = resolvedDefaults.defaultRoleId;

    if (isDetail) {
        const menuTranslations = await getMenuTranslations(activeLang);
        const defaultRoleIdToFetch = resolvedDefaultRoleId;

        if (defaultRoleIdToFetch) {
            const roleData = await prisma.MST_GBL_Role.findUnique({
                where: { id: defaultRoleIdToFetch },
                select: {
                    roleComponent: {
                        where: { hasAccess: true },
                        select: { componentId: true, action: true }
                    }
                }
            });

            if (roleData) {
                const permissionMap = {};
                for (const rc of roleData.roleComponent) {
                    if (!permissionMap[rc.componentId]) permissionMap[rc.componentId] = [];
                    permissionMap[rc.componentId].push(rc.action);
                }

                const allComponentIds = await expandMenuIds(Object.keys(permissionMap));

                const platformFilter = loginSource === 'WEB' ? { web: true } : { mobile: true };
                const enrichedComponents = await prisma.MST_GBL_Menu.findMany({
                    where: { id: { in: [...allComponentIds] }, ...platformFilter },
                    select: { clientId: true, ...MENU_SELECT }
                });

                roleComponentMap[defaultRoleIdToFetch] = buildComponentTree(enrichedComponents, permissionMap, menuTranslations);
            }
        }
    }

    // ── BUILD userData ────────────────────────────────────
    const { vendorId, isVendor, customerId, isCustomer } = resolveUserVendorAndCustomer(user);
    const userData = _.pick(user, [
        'id', 'name', 'email', 'clientName', 'userId', 'mobile', 'clientId', 'lastLogin', 'role',
        'userVendor', 'userCustomer', 'primary', 'surface', 'darkTheme',
        'menuTheme', 'fontFamily', 'menuMode', 'topbarTheme', 'menuProfilePosition', 'profilePic',
        'isAdmin', 'isSuperAdmin', 'defaultFinancialYear', 'defaultLanguage', 'employee', 'vendorId', 'vendorTeamId',
        'customerId', 'userType'
    ]);
    Object.assign(userData, _.pick(resolvedDefaults, [
        'defaultCompanyId',
        'defaultCompanyName',
        'defaultRoleId',
        'defaultRoleName',
        'defaultBranchId',
        'defaultBranchName',
    ]));
    userData.vendorId = vendorId;
    userData.isVendor = isVendor;
    userData.customerId = customerId;
    userData.isCustomer = isCustomer;
    userData.userType = user.userType || null;
    const hasMpin = Boolean(user.mpin);
    userData.hasMpin = hasMpin;
    const isAllowedLogin = await getUserAllowedLogin(user);
    userData.allowedLogin = isAllowedLogin;

    userData.userCompany = user.userCompany.map(uc => ({
        companyId: uc.companyId,
        defaultRoleId: uc.defaultRoleId,
        defaultRoleName: uc.defaultRoleName,
        defaultBranchId: uc.defaultBranchId,
        defaultBranchName: uc.defaultBranchName,
        company: uc.company,
        userBranch: uc.userBranch,
        userRole: uc.userRole,
    }));

    userData.timezone = resolvedDefaults.selectedCompany?.company?.state?.country?.timezone || user?.userCompany?.[0]?.company?.state?.country?.timezone || 'UTC';
    userData.currency = resolvedDefaults.selectedCompany?.company?.state?.country?.currency || user?.userCompany?.[0]?.company?.state?.country?.currency || 'INR';

    if (isDetail) {
        const defaultRoleHierarchy = roleComponentMap[resolvedDefaultRoleId] || [];
        userData.defaultRole = {
            roleId: resolvedDefaultRoleId,
            roleComponent: defaultRoleHierarchy,
        };
    }

    // ── SESSION SETTINGS & LIMIT CHECK ────────────────────
    const sessionSettings = await getAuthSystemSettings(user.clientId, resolvedDefaults.defaultCompanyId);
    const sessionConfig = getSessionConfig(loginSource, sessionSettings);
    const maxActiveSessions = sessionSettings.MAX_ACTIVE_SESSIONS_PER_USER;
    const now = new Date();

    if (logoutSessionId) {
        const sessionToLogout = await prisma.MST_ADM_User_LoginHistory.findFirst({
            where: { id: logoutSessionId, userId: user.id, isActive: true }
        });
        if (sessionToLogout) {
            await prisma.MST_ADM_User_LoginHistory.update({
                where: { id: sessionToLogout.id },
                data: { isActive: false, logoutAt: now }
            });
            await invalidateSessionTokenCache(sessionToLogout.token, sessionToLogout.id);
        }
    }

    const activeSessions = await prisma.MST_ADM_User_LoginHistory.findMany({
        where: { userId: user.id, isActive: true, expiresAt: { gte: now } },
        select: {
            id: true,
            token: true,
            device: true,
            platform: true,
            loginSource: true,
            ipAddress: true,
            timestamp: true,
            lastActivityAt: true,
            expiresAt: true
        },
        orderBy: { timestamp: 'asc' }
    });

    if (activeSessions.length >= maxActiveSessions) {
        if (isAllowedLogin) {
            const sessionsToLogout = activeSessions.slice(
                0,
                Math.max(0, activeSessions.length - maxActiveSessions + 1)
            );

            if (sessionsToLogout.length) {
                await prisma.MST_ADM_User_LoginHistory.updateMany({
                    where: { id: { in: sessionsToLogout.map(session => session.id) } },
                    data: { isActive: false, logoutAt: now }
                });
                for (const s of sessionsToLogout) {
                    await invalidateSessionTokenCache(s.token, s.id);
                }
            }
        } else {
            const sessionActionToken = jwt.sign(
                { userId: user.id, action: 'SESSION_ACTION' },
                config.jwtSecret,
                { expiresIn: '15m' }
            );

            const descSessions = [...activeSessions].reverse();

            return {
                message: 'Maximum active session limit reached. Please logout from an active session to continue.',
                data: {
                    maxSessionsReached: true,
                    sessionLimitExceeded: true,
                    maxActiveSessions,
                    totalActiveSessions: activeSessions.length,
                    sessionActionToken,
                    activeSessions: descSessions.map((session) => ({
                        id: session.id,
                        device: session.device,
                        platform: session.platform,
                        loginSource: session.loginSource,
                        ipAddress: session.ipAddress,
                        timestamp: session.timestamp,
                        lastActivityAt: session.lastActivityAt,
                        expiresAt: session.expiresAt
                    }))
                }
            };
        }
    }

    // ── TOKEN & SESSION CREATION ──────────────────────────
    const tokenData = {
        ..._.pick(user, ['id', 'name', 'email', 'userId', 'isAdmin', 'isSuperAdmin', 'mobile', 'role', 'clientId']),
        vendorId,
        isVendor,
        customerId,
        isCustomer,
        userType: user.userType || null,
    };
    const token = jwt.sign(
        { tokenData, platform, loginSource, sessionIssuedAt: now.toISOString() },
        config.jwtSecret,
        { expiresIn: sessionConfig.expiresIn }
    );
    const expiresAt = getSessionExpiryDate(sessionConfig, now);

    await prisma.$transaction(async (tx) => {
        await tx.MST_ADM_User_LoginHistory.create({
            data: {
                userId: user.id, token, timestamp: now, expiresAt,
                device: loginSource, platform, loginSource, ipAddress: clientIp,
                isActive: true, lastActivityAt: now
            }
        });

        await tx.MST_ADM_User.update({
            where: { id: user.id },
            data: { lastLogin: now, failedAttempts: 0 },
        });
    });

    // fetch website name
    const website = await prisma.MST_GBL_GeneralCode.findFirst({
        where: { codeType: 'WebsiteName' },
    });

    // ── MINIMAL RESPONSE (default) ────────────────────────
    if (!isDetail) {
        return {
            message: 'Login Successfully',
            data: {
                token,
                sessionInfo: { platform, loginSource, authenticationType, expiresAt },
                isVendor,
                vendorId,
                isCustomer,
                customerId,
                user: {
                    name: userData.name,
                    email: userData.email,
                    mobile: userData.mobile,
                    userId: userData.userId,
                    hasMpin,
                    lastLogin: userData.lastLogin,
                    websiteName: website?.codeValue,
                    allowedLogin: isAllowedLogin,
                    roleId: resolvedDefaultRoleId,
                    branchId: resolvedDefaults.defaultBranchId || userData.userCompany?.[0]?.defaultBranchId || null,
                    isVendor,
                    vendorId,
                    isCustomer,
                    customerId,
                    userType: user.userType || null,
                    company: (userData.userCompany || []).map((item) => ({
                        id: item.companyId,
                        name: item.company?.name,
                        defaultRoleId: item.defaultRoleId,
                        defaultRoleName: item.defaultRoleName,
                        defaultBranchId: item.defaultBranchId,
                        defaultBranchName: item.defaultBranchName,
                        userBranch: item.userBranch,
                        userRole: item.userRole,
                    }))
                },
            }
        };
    }

    // ── FULL RESPONSE (detail=true) ───────────────────────
    const [languageData, financialYear] = await Promise.all([
        prisma.MST_CFG_Language.findMany({
            where: { isActive: true },
            select: { code: true, name: true, nativeName: true, isActive: true, rightToLeft: true }
        }),
        prisma.MST_CFG_FinancialYear.findMany({
            select: { code: true, label: true, startDate: true, endDate: true }
        })
    ]);

    const supportedLanguageData = languageData.filter((language) => isSupportedLanguage(language.code));
    const uiLabels = getUILabels(activeLang);

    return {
        message: 'Login Successfully',
        data: {
            token, userData, languageData: supportedLanguageData, financialYear, uiLabels,
            sessionInfo: { platform, loginSource, authenticationType, expiresAt },
            websiteName: website?.codeValue,
            isVendor,
            vendorId,
            isCustomer,
            customerId,
        }
    };
};

service.switchRole = async (body, user, headers) => {
    const { roleId } = body;
    const activeLang = user.defaultLanguage || 'en';

    if (!roleId) throw authError(getLabel(activeLang, Label.INVALID_ID_LIST), HTTP_STATUS.BAD_REQUEST);

    const platform = headers['x-platform'] === 'MOBILE' ? 'MOBILE' : 'WEB';
    const platformFilter = platform === 'WEB' ? { web: true } : { mobile: true };

    const [menuTranslations, uiLabels] = await Promise.all([
        getMenuTranslations(activeLang),
        Promise.resolve(getUILabels(activeLang)),
    ]);

    const userRole = await prisma.MST_ADM_User_Role.findFirst({
        where: {
            roleId,
            userCompany: {
                userId: user.id,
            },
        },
        select: {
            roleId: true,
            role: {
                select: {
                    roleName: true,
                    roleComponent: {
                        where: { hasAccess: true },
                        select: {
                            componentId: true, action: true, hasAccess: true,
                            component: { select: { id: true, componentName: true, moduleName: true, componentType: true, description: true, routeLink: true, icon: true, mobileRouteLink: true, mobileIcon: true, orderNo: true, parent: { select: { id: true, componentName: true, moduleName: true, routeLink: true, icon: true, mobileRouteLink: true, mobileIcon: true, orderNo: true, parent: { select: { id: true, componentName: true, moduleName: true, routeLink: true, icon: true, mobileRouteLink: true, mobileIcon: true, orderNo: true } } } } } }
                        }
                    }
                }
            }
        }
    });

    if (!userRole) throw authError(getLabel(activeLang, Label.DATA_NOT_FOUND), HTTP_STATUS.NOT_FOUND);

    const permissionMap = {};
    for (const rc of userRole.role.roleComponent) {
        const compId = rc.componentId;
        if (!permissionMap[compId]) permissionMap[compId] = [];
        permissionMap[compId].push(rc.action);
    }

    const allComponentIds = await expandMenuIds(Object.keys(permissionMap));

    const enrichedComponents = await prisma.MST_GBL_Menu.findMany({
        where: { id: { in: [...allComponentIds] }, ...platformFilter },
        select: MENU_SELECT
    });

    const roleComponentTree = buildComponentTree(enrichedComponents, permissionMap, menuTranslations);

    return {
        message: 'Role switched successfully',
        data: { roleId: userRole.roleId, roleName: userRole.role.roleName, roleComponent: roleComponentTree }
    };
};

service.logout = async (cookies, headers) => {
    const lang = resolveLang(cookies, headers);
    const authorization = getAuthorizationToken(headers);

    if (!authorization) throw authError(getLabel(lang, Label.NO_TOKEN), HTTP_STATUS.UNPROCESSABLE_ENTITY);

    try {
        jwt.verify(authorization, config.jwtSecret);

        const session = await prisma.MST_ADM_User_LoginHistory.findUnique({
            where: { token: authorization }
        });

        if (!session) {
            throw authError(getLabel(lang, Label.INVALID_TOKEN), HTTP_STATUS.UNPROCESSABLE_ENTITY);
        }

        if (session.isActive) {
            await prisma.MST_ADM_User_LoginHistory.update({
                where: { id: session.id },
                data: { isActive: false, logoutAt: new Date() }
            });
        }

        await invalidateSessionTokenCache(session.token, session.id);

        await prisma.MST_ADM_User_LoginHistory.updateMany({
            where: { userId: session.userId },
            data: {
                fcmToken: null,
            }
        });

        return getLabel(lang, Label.LOGGED_OUT);
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            throw authError(getLabel(lang, Label.TOKEN_EXPIRED), HTTP_STATUS.UNPROCESSABLE_ENTITY);
        }
        if (err instanceof AppError) {
            throw err;
        }
        throw authError(getLabel(lang, Label.INVALID_TOKEN), HTTP_STATUS.UNPROCESSABLE_ENTITY);
    }
};

service.logoutAllSessions = async (userId, platform = null) => {
    const user = await prisma.MST_ADM_User.findUnique({ where: { id: userId } });
    ensureUserIsAvailable(user);

    const whereClause = { userId, isActive: true };
    if (platform) whereClause.loginSource = getLoginSource(platform);

    await prisma.MST_ADM_User_LoginHistory.updateMany({
        where: whereClause,
        data: { isActive: false, logoutAt: new Date() }
    });

    await prisma.MST_ADM_User_LoginHistory.updateMany({
        where: { userId },
        data: {
            fcmToken: null,
        }
    });

    await invalidateUserSessionCaches(userId);

    return 'Logged out from all sessions';
};

service.getActiveSessions = async (userId, currentToken = null) => {
    const user = await prisma.MST_ADM_User.findUnique({ where: { id: userId } });
    ensureUserIsAvailable(user);

    const activeSessions = await prisma.MST_ADM_User_LoginHistory.findMany({
        where: { userId, isActive: true, expiresAt: { gte: new Date() } },
        select: {
            id: true, token: true, device: true, platform: true, loginSource: true,
            timestamp: true, expiresAt: true, ipAddress: true, lastActivityAt: true
        },
        orderBy: { timestamp: 'desc' }
    });

    return {
        total: activeSessions.length,
        sessions: activeSessions.map((session) => ({
            id: session.id,
            sessionToken: session.token,
            device: session.device,
            platform: session.platform,
            loginSource: session.loginSource,
            timestamp: session.timestamp,
            expiresAt: session.expiresAt,
            ipAddress: session.ipAddress,
            lastActivityAt: session.lastActivityAt,
            isCurrentSession: currentToken ? session.token === currentToken : false
        }))
    };
};

service.logoutSessionById = async (userId, sessionId) => {
    if (!sessionId) throw authError('sessionId is required', HTTP_STATUS.BAD_REQUEST);

    const session = await prisma.MST_ADM_User_LoginHistory.findFirst({
        where: {
            id: sessionId,
            userId,
            isActive: true
        }
    });

    if (!session) {
        throw authError('Active session not found', HTTP_STATUS.NOT_FOUND);
    }

    await prisma.MST_ADM_User_LoginHistory.update({
        where: { id: session.id },
        data: { isActive: false, logoutAt: new Date() }
    });

    await prisma.MST_ADM_User_LoginHistory.updateMany({
        where: { userId },
        data: {
            fcmToken: null,
        }
    });

    await invalidateSessionTokenCache(session.token, session.id);

    return {
        message: 'Session logged out successfully',
        data: {
            sessionId: session.id
        }
    };
};

service.logoutSessionByActionToken = async (body = {}) => {
    const { sessionId, sessionActionToken } = body;
    if (!sessionId) throw authError('sessionId is required', HTTP_STATUS.BAD_REQUEST);
    if (!sessionActionToken) throw authError('sessionActionToken is required', HTTP_STATUS.BAD_REQUEST);

    let decoded;
    try {
        decoded = jwt.verify(sessionActionToken, config.jwtSecret);
    } catch (err) {
        throw authError('Invalid or expired session action token', HTTP_STATUS.UNAUTHORIZED);
    }

    if (decoded?.action !== 'SESSION_ACTION' || !decoded?.userId) {
        throw authError('Invalid session action token', HTTP_STATUS.UNAUTHORIZED);
    }

    return service.logoutSessionById(decoded.userId, sessionId);
};

service.validate = async (req, res, next) => {
    // ── Use req.lang from langMiddleware; fallback to header detection ──
    const lang = req.lang || resolveLang(req.cookies, req.headers);
    const authorization = getAuthorizationToken(req.headers);
    const roleHeader = req.headers['role'];

    if (!authorization) {
        return sendErrorResponse(req, res, AppError.unauthorized(getLabel(lang, Label.NO_TOKEN)));
    }
    if (!roleHeader) {
        return sendErrorResponse(req, res, AppError.badRequest('role header is required'));
    }

    try {
        req.token = authorization;
        const decoded = jwt.verify(authorization, config.jwtSecret);
        const decodedUserId = decoded?.tokenData?.id;

        if (!UUID_REGEX.test(roleHeader)) {
            return sendErrorResponse(req, res, AppError.badRequest('Invalid role header'));
        }

        const cachedAuth = await redisClient.getJson(getAuthTokenCacheKey(authorization));
        if (cachedAuth?.user && cachedAuth?.session) {
            const cachedSessionExpiresAt = new Date(cachedAuth.session.expiresAt);
            const now = new Date();

            if (cachedAuth.session.isActive && cachedSessionExpiresAt >= now) {
                await ensureClientIsActive(cachedAuth.user.clientId, cachedAuth.userLang || lang);

                const roleName = await getRoleNameFromCache(roleHeader);
                if (!roleName) {
                    return sendErrorResponse(req, res, AppError.badRequest('Invalid role header'));
                }

                if (await shouldUpdateLastActivity(cachedAuth.session.id)) {
                    await prisma.MST_ADM_User_LoginHistory.update({
                        where: { id: cachedAuth.session.id },
                        data: { lastActivityAt: now }
                    });
                }

                const { vendorId: cachedVendorId, isVendor: cachedIsVendor, customerId: cachedCustomerId, isCustomer: cachedIsCustomer } = resolveUserVendorAndCustomer(cachedAuth.user);
                const cachedUser = {
                    ...cachedAuth.user,
                    role: roleName,
                    loginSource: cachedAuth.session?.loginSource || 'WEB',
                    source: cachedAuth.session?.loginSource || 'WEB',
                    vendorId: cachedVendorId,
                    isVendor: cachedIsVendor,
                    customerId: cachedCustomerId,
                    isCustomer: cachedIsCustomer,
                };
                req.lang = cachedAuth.userLang || cachedUser.defaultLanguage || lang;
                req.user = cachedUser;
                req.session = cachedAuth.session;
                req.userTimezone = cachedAuth.timezone || 'UTC';
                req.userCurrency = cachedAuth.currency || 'INR';
                return next();
            }

            await invalidateSessionTokenCache(authorization, cachedAuth.session.id);
        }

        let user = await redisClient.getJson(getAuthUserCacheKey(decodedUserId));

        if (!user) {
            user = await prisma.MST_ADM_User.findUnique({
                where: { id: decodedUserId },
                select: VALIDATE_USER_SELECT,
            });

            if (user) {
                await redisClient.setJson(
                    getAuthUserCacheKey(decodedUserId),
                    user,
                    getSafeCacheTtl(config.authCacheTtlSeconds),
                );
            }
        }

        if (!user) {
            return sendErrorResponse(req, res, AppError.unauthorized(getLabel(lang, Label.INVALID_TOKEN)));
        }

        if (user.isActive === false) {
            return sendErrorResponse(req, res, AppError.unauthorized(getLabel(lang, Label.INVALID_USER)));
        }

        try {
            await ensureClientIsActive(user.clientId, user.defaultLanguage || lang);
        } catch (error) {
            return sendErrorResponse(req, res, error);
        }

        // ── After fetching user, update lang with their preference ──────
        const userLang = user.defaultLanguage || lang;
        req.lang = userLang;

        const session = await prisma.MST_ADM_User_LoginHistory.findUnique({ where: { token: authorization } });
        if (!session || !session.isActive) {
            return sendErrorResponse(req, res, AppError.unauthorized(getLabel(userLang, Label.INVALID_TOKEN)));
        }

        const now = new Date();

        if (new Date(session.expiresAt) < now) {
            await prisma.MST_ADM_User_LoginHistory.update({
                where: { id: session.id },
                data: { isActive: false, logoutAt: now }
            });
            await invalidateSessionTokenCache(authorization, session.id);
            return sendErrorResponse(req, res, AppError.unauthorized(getLabel(userLang, Label.SESSION_EXPIRED)));
        }

        if (await shouldUpdateLastActivity(session.id)) {
            await prisma.MST_ADM_User_LoginHistory.update({
                where: { id: session.id },
                data: { lastActivityAt: now }
            });
        }

        const roleName = await getRoleNameFromCache(roleHeader);
        if (!roleName) {
            return sendErrorResponse(req, res, AppError.badRequest('Invalid role header'));
        }

        const { vendorId: dbVendorId, isVendor: dbIsVendor, customerId: dbCustomerId, isCustomer: dbIsCustomer } = resolveUserVendorAndCustomer(user);
        user.vendorId = dbVendorId;
        user.isVendor = dbIsVendor;
        user.customerId = dbCustomerId;
        user.isCustomer = dbIsCustomer;
        user.role = roleName;
        user.loginSource = session?.loginSource || 'WEB';
        user.source = session?.loginSource || 'WEB';

        const authCacheTtl = Math.min(
            getSafeCacheTtl(config.authCacheTtlSeconds) || Number.MAX_SAFE_INTEGER,
            Math.max(1, Math.floor((new Date(session.expiresAt).getTime() - now.getTime()) / 1000)),
        );

        if (Number.isFinite(authCacheTtl) && authCacheTtl > 0) {
            await redisClient.setJson(
                getAuthTokenCacheKey(authorization),
                buildCachedAuthPayload({
                    user: { ...user, role: undefined },
                    session,
                    userLang,
                    timezone: user?.company?.state?.country?.timezone || 'UTC',
                    currency: user?.company?.state?.country?.currency || 'INR',
                }),
                authCacheTtl,
            );
        }

        req.user = user;
        req.session = session;
        req.userTimezone = user?.company?.state?.country?.timezone || 'UTC';
        req.userCurrency = user?.company?.state?.country?.currency || 'INR';
        return next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return sendErrorResponse(req, res, AppError.unauthorized(getLabel(lang, Label.TOKEN_EXPIRED)));
        }
        return sendErrorResponse(req, res, AppError.unauthorized(getLabel(lang, Label.INVALID_TOKEN)));
    }
};

service.attachDefaultCompanyHeader = async (req, res, next) => {
    if (req.headers.company) {
        return next();
    }

    try {
        const authorization = getAuthorizationToken(req.headers);
        if (!authorization) {
            return next();
        }

        const decoded = jwt.verify(authorization, config.jwtSecret);
        const userId = decoded?.tokenData?.id;
        if (!userId) {
            return next();
        }

        const user = await prisma.MST_ADM_User.findUnique({
            where: { id: userId },
            select: { defaultCompanyId: true },
        });

        let companyId = user?.defaultCompanyId || null;
        if (!companyId) {
            const userCompany = await prisma.MST_ADM_User_Company.findFirst({
                where: { userId },
                select: { companyId: true },
            });
            companyId = userCompany?.companyId || null;
        }

        if (companyId) {
            req.headers.company = companyId;
        }

        return next();
    } catch (error) {
        return next();
    }
};

service.attachDefaultRoleHeader = async (req, res, next) => {
    if (req.headers.role) {
        return next();
    }

    try {
        const authorization = getAuthorizationToken(req.headers);
        if (!authorization) {
            return next();
        }

        const decoded = jwt.verify(authorization, config.jwtSecret);
        const userId = decoded?.tokenData?.id;
        if (!userId) {
            return next();
        }

        const companyId = req.headers.company || null;
        const userCompany = await prisma.MST_ADM_User_Company.findFirst({
            where: {
                userId,
                ...(companyId ? { companyId } : {}),
            },
            select: {
                companyId: true,
                defaultRoleId: true,
                userRole: {
                    take: 1,
                    select: { roleId: true },
                },
            },
        });

        const roleId = userCompany?.defaultRoleId || userCompany?.userRole?.[0]?.roleId;
        if (roleId) {
            req.headers.role = roleId;
        }

        return next();
    } catch (error) {
        return next();
    }
};

service.authorizeRole = async (req, res, next) => {
    const lang = req.lang || resolveLang(req.cookies, req.headers);
    const { role } = req.user;
    if (!role) {
        return sendErrorResponse(req, res, AppError.forbidden(getLabel(lang, Label.FORBIDDEN)));
    }
    next();
};

service.getMenuForUser = async (user, langCode = 'en', headers) => {
    const platform = headers['x-platform'] === 'MOBILE' ? 'MOBILE' : 'WEB';
    const platformFilter = platform === 'WEB' ? { web: true } : { mobile: true };

    const menuTranslations = await getMenuTranslations(langCode);

    const fullUser = await prisma.MST_ADM_User.findUnique({
        where: { id: user.id },
        select: {
            id: true, isActive: true, defaultRoleId: true, defaultCompanyId: true, role: true,
            userCompany: {
                select: {
                    companyId: true,
                    defaultRoleId: true,
                    userRole: {
                        select: {
                            roleId: true,
                            role: {
                                select: {
                                    roleName: true,
                                    roleComponent: {
                                        where: { hasAccess: true },
                                        select: { componentId: true, action: true }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    });

    ensureUserIsAvailable(fullUser);

    const resolvedDefaults = resolveCompanyScopedDefaults(fullUser);
    const resolvedDefaultRoleId = resolvedDefaults.defaultRoleId;

    if (!resolvedDefaultRoleId) return [];

    // Find the default role's components from what was already fetched — avoid a second DB round-trip
    let defaultRoleComponents = null;
    outer: for (const uc of fullUser.userCompany || []) {
        for (const ur of uc.userRole || []) {
            if (ur.roleId === resolvedDefaultRoleId) {
                defaultRoleComponents = ur.role.roleComponent;
                break outer;
            }
        }
    }

    // Fall back to a direct DB lookup if the role wasn't in userCompany (e.g. admin roles)
    if (!defaultRoleComponents) {
        const role = await prisma.MST_GBL_Role.findUnique({
            where: { id: resolvedDefaultRoleId },
            select: {
                roleComponent: {
                    where: { hasAccess: true },
                    select: { componentId: true, action: true }
                }
            }
        });
        if (!role) return [];
        defaultRoleComponents = role.roleComponent;
    }

    const permissionMap = {};
    for (const rc of defaultRoleComponents) {
        if (!permissionMap[rc.componentId]) permissionMap[rc.componentId] = [];
        permissionMap[rc.componentId].push(rc.action);
    }

    const allComponentIds = await expandMenuIds(Object.keys(permissionMap));

    const enrichedComponents = await prisma.MST_GBL_Menu.findMany({
        where: { id: { in: [...allComponentIds] }, ...platformFilter },
        select: MENU_SELECT
    });

    return buildComponentTree(enrichedComponents, permissionMap, menuTranslations);
};

service.createSuperAdmin = async (payload) => {
    if (!payload?.password || typeof payload.password !== 'string') {
        throw authError('password is required', HTTP_STATUS.BAD_REQUEST);
    }

    const pwdHash = await bcrypt.hash(payload.password, 10);
    const { password, ...userPayload } = payload;

    return await prisma.MST_ADM_User.create({
        data: {
            ...userPayload,
            pwdHash,
            clientId: 1000,
        }
    });
};

service.getUiLabels = async (lang = 'en') => {
    return {
        message: 'Labels fetched successfully',
        data: getUILabels(lang || 'en'),
    };
};

service.changeLanguage = async ({ userId, roleId, langCode, headers }) => {
    if (!langCode || typeof langCode !== 'string') {
        throw authError('langCode is required', HTTP_STATUS.BAD_REQUEST);
    }

    const normalizedLangCode = langCode.trim();

    const validLang = await prisma.MST_CFG_Language.findFirst({
        where: { code: normalizedLangCode, isActive: true },
        select: { code: true, name: true, nativeName: true, rightToLeft: true }
    });

    if (!validLang) {
        throw authError('Invalid or inactive language', HTTP_STATUS.BAD_REQUEST);
    }

    if (!isSupportedLanguage(normalizedLangCode)) {
        throw authError('Language is active but UI labels are not configured for it yet', HTTP_STATUS.BAD_REQUEST);
    }

    const user = await prisma.MST_ADM_User.findUnique({
        where: { id: userId },
        select: { id: true, isActive: true }
    });

    ensureUserIsAvailable(user);

    await prisma.MST_ADM_User.update({
        where: { id: userId },
        data: { defaultLanguage: normalizedLangCode },
    });

    await invalidateUserSessionCaches(userId);
    await invalidateUserProfileCache(userId);

    // Return menu only for the currently active role (not entire default-role menu)
    let menu = [];
    if (roleId) {
        const platform = headers['x-platform'] === 'MOBILE' ? 'MOBILE' : 'WEB';
        const platformFilter = platform === 'WEB' ? { web: true } : { mobile: true };
        const menuTranslations = await getMenuTranslations(normalizedLangCode);

        const roleData = await prisma.MST_GBL_Role.findUnique({
            where: { id: roleId },
            select: {
                roleComponent: {
                    where: { hasAccess: true },
                    select: { componentId: true, action: true }
                }
            }
        });

        if (roleData?.roleComponent?.length) {
            const permissionMap = {};
            for (const rc of roleData.roleComponent) {
                if (!permissionMap[rc.componentId]) permissionMap[rc.componentId] = [];
                permissionMap[rc.componentId].push(rc.action);
            }
            const allComponentIds = await expandMenuIds(Object.keys(permissionMap));
            const enrichedComponents = await prisma.MST_GBL_Menu.findMany({
                where: { id: { in: [...allComponentIds] }, ...platformFilter },
                select: MENU_SELECT
            });
            menu = buildComponentTree(enrichedComponents, permissionMap, menuTranslations);
        }
    }

    return {
        message: 'Language changed successfully',
        data: {
            lang: validLang,
            uiLabels: getUILabels(normalizedLangCode),
            menu,
        }
    };
};

service.getLoginSource = getLoginSource;

module.exports = service;
