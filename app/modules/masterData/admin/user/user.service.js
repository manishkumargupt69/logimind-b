const userService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const bcrypt = require("bcrypt");
const { getLabel } = require("../../../../../labels/label");
const userRepository = require("./user.repository");
const {
    mapUserCompany,
    mapUserVendor,
    mapUserCustomer,
    mapUserCompanyForUpdate,
    mapUserVendorForUpdate,
    mapUserCustomerForUpdate,
} = require("./user.mapper");

const VALID_USER_FIELDS = new Set([
    ...Object.keys(prisma.MST_ADM_User?.fields || {}),
    'userCompany',
    'userVendor',
    'userCustomer',
]);

const NON_UPDATABLE_USER_FIELDS = new Set([
    'id',
    'userId',
    'pwdHash',
    'isAdmin',
    'isSuperAdmin',
    'delete',
    'deleted',
    'deletedBy',
    'deletedAt',
    'createdAt',
]);

const resolveDefaultBranch = async (tx, branchId) => {
    if (!branchId) {
        return { defaultBranchId: null, defaultBranchName: null };
    }

    const branch = await userRepository.findBranchById(tx, branchId);
    if (!branch) {
        return { defaultBranchId: null, defaultBranchName: null };
    }

    return {
        defaultBranchId: branch.id,
        defaultBranchName: branch.branchCode || branch.branchName,
    };
};

const resolveDefaultRole = async (tx, roleId) => {
    if (!roleId) {
        return { defaultRoleId: null, defaultRoleName: null };
    }

    const role = await userRepository.findRoleById(tx, roleId);
    if (!role) {
        return { defaultRoleId: null, defaultRoleName: null };
    }

    return {
        defaultRoleId: role.id,
        defaultRoleName: role.roleName,
    };
};

const normalizeUserCompanies = async (tx, userCompanies = []) => {
    const normalizedCompanies = [];

    for (const company of userCompanies) {
        const userRole = Array.isArray(company?.userRole) ? company.userRole : [];
        const userBranch = Array.isArray(company?.userBranch) ? company.userBranch : [];

        let requestedDefaultRoleId = company?.defaultRoleId || null;
        if (requestedDefaultRoleId && !userRole.includes(requestedDefaultRoleId)) {
            throw AppError.badRequest(`defaultRoleId must belong to selected roles for company ${company.companyId}`);
        }
        if (!requestedDefaultRoleId && userRole.length > 0) {
            requestedDefaultRoleId = userRole[0];
        }

        let requestedDefaultBranchId = company?.defaultBranchId || null;
        if (requestedDefaultBranchId && !userBranch.includes(requestedDefaultBranchId)) {
            throw AppError.badRequest(`defaultBranchId must belong to selected branches for company ${company.companyId}`);
        }
        if (!requestedDefaultBranchId && userBranch.length > 0) {
            requestedDefaultBranchId = userBranch[0];
        }

        const [defaultRole, defaultBranch] = await Promise.all([
            resolveDefaultRole(tx, requestedDefaultRoleId),
            resolveDefaultBranch(tx, requestedDefaultBranchId),
        ]);

        normalizedCompanies.push({
            ...company,
            userRole,
            userBranch,
            defaultRoleId: defaultRole.defaultRoleId,
            defaultRoleName: defaultRole.defaultRoleName,
            defaultBranchId: defaultBranch.defaultBranchId,
            defaultBranchName: defaultBranch.defaultBranchName,
        });
    }

    return normalizedCompanies;
};

const resolveDefaultCompany = async (tx, requestedDefaultCompanyId, userCompanies = []) => {
    const companyIds = userCompanies.map((company) => company.companyId);

    if (!companyIds.length) {
        return { defaultCompanyId: null, defaultCompanyName: null };
    }

    if (requestedDefaultCompanyId && !companyIds.includes(requestedDefaultCompanyId)) {
        throw AppError.badRequest("defaultCompanyId must belong to selected companies");
    }

    const defaultCompanyId = requestedDefaultCompanyId && companyIds.includes(requestedDefaultCompanyId)
        ? requestedDefaultCompanyId
        : companyIds[0];

    const company = await userRepository.findCompanyById(tx, defaultCompanyId);
    if (!company) {
        return { defaultCompanyId: null, defaultCompanyName: null };
    }

    return {
        defaultCompanyId: company.id,
        defaultCompanyName: company.name,
    };
};

const buildUserLevelDefaults = async (tx, requestedDefaultCompanyId, userCompanies = []) => {
    const defaultCompany = await resolveDefaultCompany(tx, requestedDefaultCompanyId, userCompanies);
    const selectedCompany = userCompanies.find((company) => company.companyId === defaultCompany.defaultCompanyId) || null;

    return {
        defaultCompanyId: defaultCompany.defaultCompanyId,
        defaultCompanyName: defaultCompany.defaultCompanyName,
        defaultRoleId: selectedCompany?.defaultRoleId || null,
        defaultRoleName: selectedCompany?.defaultRoleName || null,
        defaultBranchId: selectedCompany?.defaultBranchId || null,
        defaultBranchName: selectedCompany?.defaultBranchName || null,
    };
};

const loadUserCompanyMappings = async (tx, userId) => {
    const rows = await tx.MST_ADM_User_Company.findMany({
        where: { userId },
        select: {
            companyId: true,
            defaultRoleId: true,
            defaultRoleName: true,
            defaultBranchId: true,
            defaultBranchName: true,
            userRole: {
                select: { roleId: true },
            },
            userBranch: {
                select: { branchId: true },
            },
        },
    });

    return rows.map((row) => ({
        companyId: row.companyId,
        defaultRoleId: row.defaultRoleId,
        defaultRoleName: row.defaultRoleName,
        defaultBranchId: row.defaultBranchId,
        defaultBranchName: row.defaultBranchName,
        userRole: (row.userRole || []).map((roleRow) => roleRow.roleId),
        userBranch: (row.userBranch || []).map((branchRow) => branchRow.branchId),
    }));
};

const mergeCompaniesByCompanyId = (existingCompanies = [], incomingCompanies = []) => {
    const mergedByCompanyId = new Map();

    for (const company of existingCompanies) {
        mergedByCompanyId.set(company.companyId, company);
    }

    for (const company of incomingCompanies) {
        mergedByCompanyId.set(company.companyId, company);
    }

    return Array.from(mergedByCompanyId.values());
};

const validateVendorTeamLink = async (tx, body, existing = null) => {
    const userType = body.userType || existing?.userType;
    const vendorTeamId = body.vendorTeamId !== undefined ? body.vendorTeamId : existing?.vendorTeamId;
    let vendorId = body.vendorId !== undefined ? body.vendorId : existing?.vendorId;

    if (userType !== "VENDORTEAM" && !vendorTeamId) {
        return;
    }

    if (!vendorTeamId) {
        throw AppError.badRequest("vendorTeamId is required");
    }

    const vendorTeam = await userRepository.findVendorTeamById(tx, vendorTeamId);
    if (!vendorTeam) {
        throw AppError.notFound("Vendor team member not found");
    }

    if (!vendorId && vendorTeam.vendorId) {
        vendorId = vendorTeam.vendorId;
        body.vendorId = vendorTeam.vendorId;
    }

    if (!vendorId) {
        throw AppError.badRequest("vendorId is required");
    }

    if (vendorTeam.vendorId !== vendorId) {
        throw AppError.badRequest("vendorTeamId must belong to selected vendorId");
    }
};

const resolveScopedCompanyDefaultsUpdate = async (tx, userId, scopedCompanyId, body, existingDefaultCompanyId) => {
    const touchesScopedDefaults = (
        "defaultRoleId" in body
        || "defaultBranchId" in body
        || "defaultRoleName" in body
        || "defaultBranchName" in body
    );

    if (!scopedCompanyId || !touchesScopedDefaults || ("userCompany" in body)) {
        return null;
    }

    const existingCompanies = await loadUserCompanyMappings(tx, userId);
    const targetCompany = existingCompanies.find((company) => company.companyId === scopedCompanyId);
    if (!targetCompany) {
        throw AppError.badRequest(`User is not mapped with company ${scopedCompanyId}`);
    }

    const requestedDefaultRoleId = ("defaultRoleId" in body)
        ? (body.defaultRoleId || null)
        : (targetCompany.defaultRoleId || null);
    if (requestedDefaultRoleId && !targetCompany.userRole.includes(requestedDefaultRoleId)) {
        throw AppError.badRequest(`defaultRoleId must belong to selected roles for company ${scopedCompanyId}`);
    }

    const requestedDefaultBranchId = ("defaultBranchId" in body)
        ? (body.defaultBranchId || null)
        : (targetCompany.defaultBranchId || null);
    if (requestedDefaultBranchId && !targetCompany.userBranch.includes(requestedDefaultBranchId)) {
        throw AppError.badRequest(`defaultBranchId must belong to selected branches for company ${scopedCompanyId}`);
    }

    const [defaultRole, defaultBranch] = await Promise.all([
        resolveDefaultRole(tx, requestedDefaultRoleId),
        resolveDefaultBranch(tx, requestedDefaultBranchId),
    ]);

    const normalizedCompanies = existingCompanies.map((company) => (
        company.companyId === scopedCompanyId
            ? {
                ...company,
                defaultRoleId: defaultRole.defaultRoleId,
                defaultRoleName: defaultRole.defaultRoleName,
                defaultBranchId: defaultBranch.defaultBranchId,
                defaultBranchName: defaultBranch.defaultBranchName,
            }
            : company
    ));

    return {
        normalizedCompanies,
        defaultCompanyIdForUserLevel: body.defaultCompanyId || existingDefaultCompanyId || scopedCompanyId,
    };
};

const addUserLogic = async (body, tx) => {
    delete body.delete;
    delete body.deleted;
    delete body.deletedBy;
    delete body.deletedAt;

    body.code = await commonUtil.autoGenerateCode(
        "MST_ADM_User",
        "U",
        "code",
        body.clientId,
        body.companyId,
    );

    body.nameCode = `${body.name} (${body.code})`;
    body.isAdmin = false;
    body.isSuperAdmin = false;
    body.pwdHash = await bcrypt.hash(body.pwdHash, 10);
    if (!body.userId) {
        throw AppError.badRequest("userId is required");
    }

    if (body.user_id) {
        await userRepository.findAdminUser(tx, body.user_id);
        delete body.user_id;
    }

    if (Array.isArray(body.userCompany)) {
        const normalizedCompanies = await normalizeUserCompanies(tx, body.userCompany);
        body.userCompany = mapUserCompany(normalizedCompanies);
        Object.assign(body, await buildUserLevelDefaults(tx, body.defaultCompanyId, normalizedCompanies));
    }

    if (Array.isArray(body.userVendor)) {
        body.userVendor = mapUserVendor(body.userVendor);
    }

    if (Array.isArray(body.userCustomer)) {
        body.userCustomer = mapUserCustomer(body.userCustomer);
    }

    await validateVendorTeamLink(tx, body);

    // Ensure one user per employee / driver / vendor
    if (body.employeeId) {
        const existing = await tx.MST_ADM_User.findFirst({
            where: { employeeId: body.employeeId, isActive: true },
            select: { id: true },
        });
        if (existing) throw AppError.unprocessable('A user already exists for this employee');
    }

    if (body.driverId) {
        const existing = await tx.MST_ADM_User.findFirst({
            where: { driverId: body.driverId, isActive: true },
            select: { id: true },
        });
        if (existing) throw AppError.unprocessable('A user already exists for this driver');
    }

    if (body.vendorId && body.userType === 'VENDOR') {
        const existing = await tx.MST_ADM_User.findFirst({
            where: { vendorId: body.vendorId, userType: 'VENDOR', isActive: true },
            select: { id: true },
        });
        if (existing) throw AppError.unprocessable('A user already exists for this vendor');
    }

    const cleanCreateData = {};
    for (const [key, val] of Object.entries(body)) {
        if (VALID_USER_FIELDS.has(key) && val !== undefined) {
            cleanCreateData[key] = val;
        }
    }

    const newUser = await userRepository.createUser(tx, cleanCreateData);

    return {
        message: "User added successfully",
        data: newUser,
    };
};

userService.addUser = async (body, tx = null) => {
    try {
        if (!tx) {
            return await userRepository.withTransaction(async (transaction) => addUserLogic(body, transaction));
        }

        return await addUserLogic(body, tx);
    } catch (err) {
        throw commonErrorHandler(err, "User", "addUser");
    }
};

userService.updateUser = async (id, body) => {
    try {
        return await userRepository.withTransaction(async (tx) => {
            const existing = await userRepository.findUserById(tx, id);
            if (!existing) throw AppError.notFound(getLabel("user_not_found"));
            const scopedCompanyId = body.scopedCompanyId || null;
            delete body.scopedCompanyId;

            if (body.user_id) {
                const adminUser = await userRepository.findAdminUser(tx, body.user_id);
                if (!adminUser?.isAdmin) {
                    throw AppError.forbidden(getLabel("you are not authorized to update this user"));
                }
                delete body.user_id;
            }

            delete body.id;
            delete body.pwdHash;
            delete body.userId;
            delete body.isAdmin;
            delete body.isSuperAdmin;
            delete body.delete;
            delete body.deleted;
            delete body.deletedBy;
            delete body.deletedAt;

            body.nameCode = `${body.name || existing.name} (${existing.code})`;
            if ("userCompany" in body) {
                const normalizedIncomingCompanies = await normalizeUserCompanies(tx, body.userCompany);
                const existingCompanies = await loadUserCompanyMappings(tx, id);
                const normalizedCompanies = mergeCompaniesByCompanyId(existingCompanies, normalizedIncomingCompanies);

                body.userCompany = mapUserCompanyForUpdate(normalizedCompanies);
                Object.assign(
                    body,
                    await buildUserLevelDefaults(
                        tx,
                        body.defaultCompanyId || scopedCompanyId || existing.defaultCompanyId,
                        normalizedCompanies,
                    ),
                );
            } else if ("defaultCompanyId" in body) {
                const existingCompanies = await tx.MST_ADM_User_Company.findMany({
                    where: { userId: id },
                    select: {
                        companyId: true,
                        defaultRoleId: true,
                        defaultRoleName: true,
                        defaultBranchId: true,
                        defaultBranchName: true,
                    },
                });
                Object.assign(body, await buildUserLevelDefaults(tx, body.defaultCompanyId, existingCompanies));
            } else {
                const scopedDefaultsUpdate = await resolveScopedCompanyDefaultsUpdate(
                    tx,
                    id,
                    scopedCompanyId,
                    body,
                    existing.defaultCompanyId,
                );

                if (scopedDefaultsUpdate) {
                    body.userCompany = mapUserCompanyForUpdate(scopedDefaultsUpdate.normalizedCompanies);
                    Object.assign(
                        body,
                        await buildUserLevelDefaults(
                            tx,
                            scopedDefaultsUpdate.defaultCompanyIdForUserLevel,
                            scopedDefaultsUpdate.normalizedCompanies,
                        ),
                    );
                }
            }

            if ("userVendor" in body) {
                body.userVendor = mapUserVendorForUpdate(body.userVendor);
            }

            if ("userCustomer" in body) {
                body.userCustomer = mapUserCustomerForUpdate(body.userCustomer);
            }

            await validateVendorTeamLink(tx, body, existing);

            if ("fcmToken" in body) {
                await tx.MST_ADM_User_LoginHistory.updateMany({
                    where: { userId: id, isActive: true },
                    data: { fcmToken: body.fcmToken },
                });
                delete body.fcmToken;
            }

            const cleanUpdateData = {};
            for (const [key, val] of Object.entries(body)) {
                if (VALID_USER_FIELDS.has(key) && !NON_UPDATABLE_USER_FIELDS.has(key) && val !== undefined) {
                    cleanUpdateData[key] = val;
                }
            }

            await userRepository.updateUser(tx, id, cleanUpdateData);

            return await userRepository.findUserById(tx, id);
        });
    } catch (err) {
        throw commonErrorHandler(err, "User", "updateUser");
    }
};

userService.setUserActiveStatus = async (id, isActive, actor, { reason = null, remark = null } = {}) => {
    try {
        return await userRepository.withTransaction(async (tx) => {
            const existing = await userRepository.findUserById(tx, id);
            if (!existing) throw AppError.notFound(getLabel("user_not_found"));

            const updatePayload = {
                isActive,
                updateAt: new Date(),
                updateBy: actor?.id || actor?.name || null,
            };

            const updatedUser = await userRepository.updateUser(tx, id, updatePayload);

            await userRepository.createActiveInactiveHistory(tx, {
                userId: id,
                oldIsActive: existing.isActive,
                newIsActive: isActive,
                action: isActive ? "ACTIVATE" : "DEACTIVATE",
                reason: reason || null,
                remark: remark || null,
                changedById: actor?.id || null,
                changedBy: actor?.name || null,
                changedByRole: actor?.role || null,
                clientId: existing.clientId || actor?.clientId || null,
            });

            if (!isActive) {
                await tx.MST_ADM_User_LoginHistory.updateMany({
                    where: {
                        userId: id,
                        isActive: true
                    },
                    data: {
                        isActive: false,
                        logoutAt: new Date()
                    }
                });
            }

            return updatedUser;
        });
    } catch (err) {
        throw commonErrorHandler(err, "User", "setUserActiveStatus");
    }
};

userService.getUserActiveInactiveHistory = async (id, { page = 1, limit = 50 } = {}) => {
    try {
        return await userRepository.withTransaction(async (tx) => {
            const existing = await userRepository.findUserById(tx, id);
            if (!existing) throw AppError.notFound(getLabel("user_not_found"));

            const safePage = Number(page) > 0 ? Number(page) : 1;
            const safeLimit = Number(limit) > 0 ? Number(limit) : 50;

            const [data, totalRecords] = await Promise.all([
                userRepository.findActiveInactiveHistory(tx, id, (safePage - 1) * safeLimit, safeLimit),
                userRepository.countActiveInactiveHistory(tx, id),
            ]);

            return {
                message: "User active/inactive history loaded successfully",
                data: {
                    data,
                    totalRecords,
                    totalPages: Math.ceil(totalRecords / safeLimit),
                    currentPage: safePage,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "User", "getUserActiveInactiveHistory");
    }
};

module.exports = userService;

