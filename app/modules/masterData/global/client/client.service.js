const clientService = {}
const bcrypt = require("bcrypt");
const prisma = require('../../../../shared/prisma/prisma');
const commonUtil = require('../../../../shared/helpers/commonUtil');
const commonErrorHandler = require('../../../../shared/errors/commonErrorHandler');
const AppError = require('../../../../shared/errors/AppError');
const masterDataCopyUtil = require('../../../../shared/helpers/masterDataCopyUtil'); // Import the utility
const roleComponentService = require('../../admin/roleComponent/roleComponent.service');

const validateComponents = (components, { required = false } = {}) => {
    if (components === undefined || components === null) {
        if (required) throw AppError.badRequest('components is required');
        return [];
    }

    if (!Array.isArray(components)) {
        throw AppError.badRequest('components must be an array');
    }

    return components.map((component, index) => {
        if (!component?.componentId) {
            throw AppError.badRequest(`componentId is required at components[${index}]`);
        }

        if (!Array.isArray(component.actions) || component.actions.length === 0) {
            throw AppError.badRequest(`actions is required at components[${index}]`);
        }

        return {
            componentId: component.componentId,
            actions: [...new Set(component.actions)],
        };
    });
};

const resolveComponentsPayload = (body, { required = false } = {}) => {
    const componentPayload = body?.components ?? body?.roleComponents ?? body?.roleComponent;
    return validateComponents(componentPayload, { required });
};

const getClientAdminRole = async (tx, clientId) => {
    const clientAdminRole = await tx.MST_GBL_Role.findFirst({
        where: {
            roleName: 'Client Admin',
            clientId,
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, roleName: true },
    });

    if (!clientAdminRole) throw AppError.notFound('Client Admin role not found');
    return clientAdminRole;
};

// Optimized version of clientService.addClient
clientService.addClient = async (body) => {
    try {
        const components = resolveComponentsPayload(body, { required: true });
        const employeeFullName = body.name;
        const employeeFirstName = employeeFullName;
        const employeeLastName = body.lastName || 'Admin';

        // 1. Validate acting user permissions first (fail fast)
        const actingUser = await prisma.MST_ADM_User.findUnique({
            where: { id: body.createdById },
            select: { id: true, role: true }
        });

        if (!actingUser) {
            throw AppError.notFound("Acting user not found");
        }

        if (actingUser.role !== "SUPERADMIN") {
            throw AppError.forbidden("You don't have permission to perform this action.");
        }

        // 2. Parallel existence checks with optimized queries
        const [existingCompany, existingUser, existingClient, latestClient] = await Promise.all([
            prisma.MST_ADM_Company.findFirst({
                where: { name: body.name },
                select: { id: true }
            }),
            prisma.MST_ADM_User.findFirst({
                where: { userId: body.email },
                select: { id: true }
            }),
            prisma.MST_GBL_Client.findFirst({
                where: { email: body.email },
                select: { id: true }
            }),
            prisma.MST_GBL_Client.findFirst({
                orderBy: { clientId: "desc" },
                select: { clientId: true },
                take: 1,
            })
        ]);

        // 3. Validate uniqueness (fail fast before generating codes)
        if (existingCompany) throw AppError.badRequest("Company already exists");
        if (existingUser) throw AppError.badRequest("User already exists");
        if (existingClient) throw AppError.badRequest("Client already exists");

        // 4. Calculate new client ID
        const newClientId = latestClient ? latestClient.clientId + 1 : 1001;

        // 5. Generate all codes in parallel
        const [clientCode, userCode, companyCode, hashedPassword] = await Promise.all([
            commonUtil.autoGenerateCode("MST_GBL_Client", "C", "clientCode"),
            commonUtil.autoGenerateCode("MST_ADM_User", "U", "code", newClientId),
            commonUtil.autoGenerateCode("MST_ADM_Company", "CMP", "code", newClientId),
            bcrypt.hash("admin@123", 10)
        ]);

        // 6. Prepare data objects (shared timestamp for consistency)
        const timestamp = new Date();
        const commonCreatorData = {
            createdBy: "Super Admin",
            createdByRole: "Super Admin",
            createdById: body.createdById,
            createdAt: timestamp
        };

        const client = {
            clientCode,
            clientId: newClientId,
            name: body.name,
            mobile: body.mobile,
            email: body.email,
            displayName: body.displayName || "",
            address1: body.address1 || "",
            address2: body.address2 || "",
            gstNo: body.gstNo || "",
            employeeCount: body.employeeCount || 0,
            panNo: body.panNo || "",
            tanNo: body.tanNo || "",
            cityId: body.cityId || null,
            stateId: body.stateId || null,
            countryId : body.countryId || null,
            ...commonCreatorData
        };

        const user = {
            name: body.name,
            clientName: body.displayName,
            code: userCode,
            nameCode: `${body.name} (${userCode})`,
            userId: String(newClientId),
            userType: "EMPLOYEE",
            mobile: body.mobile,
            email: body.email,
            pwdHash: hashedPassword,
            isAdmin: true,
            role: "ADMIN",
            defaultRoleName: "Client Admin",
            cityId: body.cityId || null,
            stateId: body.stateId || null,
            countryId: body.countryId || null,
            postalCodeId: body.postalCodeId || null,
            ...commonCreatorData
        };

        const company = {
            name: body.name,
            code: companyCode,
            nameCode: `${body.name} (${companyCode})`,
            phone: body.mobile,
            email: body.email,
            address1: body.address1 || null,
            address2: body.address2 || null,
            cityId: body.cityId || null,
            stateId: body.stateId || null,
            countryId: body.countryId || null,
            postalCodeId: body.postalCodeId || null,
            panNo: body.panNo || null,
            tanNo: body.tanNo || null,
            ...commonCreatorData
        };

        // 7. Execute transaction with optimized queries
        await prisma.$transaction(async (tx) => {
            // Create Client
            const createdClient = await tx.MST_GBL_Client.create({
                data: client,
                select: { clientId: true }
            });

            // Create Company
            const createdCompany = await tx.MST_ADM_Company.create({
                data: {
                    ...company,
                    clientId: createdClient.clientId
                },
                select: { id: true }
            });

            // Roles copy honge, but frontend decides Client Admin components.
            const rolesCopyResult = await masterDataCopyUtil.copyMasterDataWithChildren({
                parentModel: 'MST_GBL_Role',
                childModel: 'MST_GBL_Role_Menu',
                childRelationField: 'roleId',

                parentConfig: {
                    whereClause: {
                        clientId: 1000,
                        roleName: { not: "Super Admin" }
                    },
                    clientData: {
                        clientId: createdClient.clientId,
                        companyId: createdCompany.id,
                        ...commonCreatorData
                    },
                    excludeFields: [],
                    overrideFields: { companyId: createdCompany.id }
                },

                childConfig: {
                    clientData: {
                        clientId: createdClient.clientId,
                        ...commonCreatorData
                    },
                    excludeFields: [],
                    overrideFields: {},
                    transformRecord: (newRecord, sourceRecord, newParentRecord) => {
                        // Sirf Client Admin ke menus copy honge
                        // grantedByRoleId = Client Admin ka naya id
                        return {
                            ...newRecord,
                            grantedByRoleId: newParentRecord.id
                        };
                    }
                },

                // Frontend-driven components: no default role menus copied.
                getChildWhereClause: () => null,

                tx: tx
            });

            const clientAdminRole = rolesCopyResult.parentRecords.find(roleRecord => roleRecord.roleName === "Client Admin");
            if (!clientAdminRole) throw AppError.notFound("Client Admin role not found");

            const employeeCode = await commonUtil.autoGenerateCode(
                "MST_ADM_Employee",
                "EMP",
                "employeeCode",
                createdClient.clientId,
                createdCompany.id,
                tx
            );

            const createdEmployee = await tx.MST_ADM_Employee.create({
                data: {
                    firstName: employeeFirstName,
                    lastName: employeeLastName,
                    middleName: body.middleName || null,
                    autoCodeGenerated: true,
                    fullName: employeeFullName,
                    employeeCode,
                    nameCode: `${employeeFullName} (${employeeCode})`,
                    email: body.email,
                    phoneNumber: body.mobile,
                    countryId: body.countryId || null,
                    roleId: clientAdminRole.id,
                    companyId: createdCompany.id,
                    clientId: createdClient.clientId,
                    ...commonCreatorData
                },
                select: { id: true }
            });

            // Create User
            const createdUser = await tx.MST_ADM_User.create({
                data: {
                    ...user,
                    employeeId: createdEmployee.id,
                    clientId: createdClient.clientId,
                    companyId: createdCompany.id
                },
                select: { id: true }
            });

            // Create User-Company relationship
            const createdUserCompany = await tx.MST_ADM_User_Company.create({
                data: {
                    userId: createdUser.id,
                    companyId: createdCompany.id,
                    defaultRoleId: clientAdminRole.id,
                    defaultRoleName: clientAdminRole.roleName || "Client Admin",
                },
                select: { id: true }
            });

            await roleComponentService.saveRoleComponent(tx, {
                roleId: clientAdminRole.id,
                components
            }, {
                clientId: createdClient.clientId,
                role: 'Super Admin',
                id: body.createdById,
                name: 'Super Admin',
                grantingRoleId: null
            });

            await tx.MST_ADM_User_Role.create({
                data: {
                    userCompanyId: createdUserCompany.id,
                    roleId: clientAdminRole.id
                }
            });

            // Find and set default role
            const defaultRole = await tx.MST_GBL_Role.findFirst({
                where: {
                    roleName: "Client Admin",
                    clientId: createdClient.clientId
                },
                select: { id: true }
            });

            if (!defaultRole) {
                throw AppError.notFound("Default role not found");
            }

            await tx.MST_ADM_User.update({
                where: { id: createdUser.id },
                data: { defaultRoleId: defaultRole.id }
            });
        });

        return "Client added successfully with roles and permissions";
    } catch (error) {
        throw commonErrorHandler(error, 'ClientService', 'addClient');
    }
};

clientService.updateClient = async (clientId, body, actingUser) => {
    try {
        const hasComponentPayload = Object.prototype.hasOwnProperty.call(body || {}, 'components')
            || Object.prototype.hasOwnProperty.call(body || {}, 'roleComponents')
            || Object.prototype.hasOwnProperty.call(body || {}, 'roleComponent');

        if (!actingUser) {
            throw AppError.notFound('Acting user not found');
        }

        const existingClient = await prisma.MST_GBL_Client.findUnique({
            where: { id: clientId },
            select: { id: true, clientId: true, name: true, email: true, mobile: true }
        });

        if (!existingClient) throw AppError.notFound('Client not found');
        const isSuperAdmin = actingUser.role === 'SUPERADMIN' || actingUser.isSuperAdmin === true;

        if (!isSuperAdmin && actingUser.clientId !== existingClient.clientId) {
            throw AppError.forbidden("You don't have permission to perform this action.");
        }

        const components = (isSuperAdmin && hasComponentPayload)
            ? resolveComponentsPayload(body)
            : undefined;

        if (!body.name || !body.email || !body.mobile) {
            throw AppError.badRequest('Name, email and mobile are required');
        }
        if (!body.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
            throw AppError.badRequest('Invalid email format');
        }
        if (!body.mobile.match(/^\d{10}$/)) {
            throw AppError.badRequest('Invalid mobile number format');
        }
        if (body.mobile.startsWith('0')) {
            throw AppError.badRequest('Mobile number cannot start with 0');
        }

        const [duplicateClientByEmail, duplicateClientByName, duplicateClientByMobile] = await Promise.all([
            prisma.MST_GBL_Client.findFirst({
                where: { email: body.email, NOT: { id: clientId } },
                select: { id: true }
            }),
            prisma.MST_GBL_Client.findFirst({
                where: { name: body.name, NOT: { id: clientId } },
                select: { id: true }
            }),
            prisma.MST_GBL_Client.findFirst({
                where: { mobile: body.mobile, NOT: { id: clientId } },
                select: { id: true }
            }),
        ]);

        if (duplicateClientByEmail) throw AppError.badRequest('Client email already exists');
        if (duplicateClientByName) throw AppError.badRequest('Client name already exists');
        if (duplicateClientByMobile) throw AppError.badRequest('Client mobile already exists');

        const timestamp = new Date();

        await prisma.$transaction(async (tx) => {
            await tx.MST_GBL_Client.update({
                where: { id: clientId },
                data: {
                    name: body.name,
                    displayName: body.displayName || '',
                    mobile: body.mobile,
                    email: body.email,
                    address1: body.address1 || '',
                    address2: body.address2 || '',
                    gstNo: body.gstNo || '',
                    employeeCount: body.employeeCount || 0,
                    panNo: body.panNo || '',
                    tanNo: body.tanNo || '',
                    cityId: body.cityId || null,
                    stateId: body.stateId || null,
                    countryId : body.countryId || null,
                    active: body.active ?? true,
                    updateBy: body.updatedById,
                    updateAt: timestamp,
                }
            });

            if (components !== undefined) {
                const clientAdminRole = await getClientAdminRole(tx, existingClient.clientId);
                await roleComponentService.saveRoleComponent(tx, {
                    roleId: clientAdminRole.id,
                    components
                }, {
                    clientId: existingClient.clientId,
                    role: 'Super Admin',
                    id: body.updatedById,
                    name: 'Super Admin',
                    grantingRoleId: null
                });
            }
        });

        return 'Client updated successfully';
    } catch (error) {
        throw commonErrorHandler(error, 'ClientService', 'updateClient');
    }
};

clientService.setClientActiveStatus = async (id, isActive, actor, { reason = null, remark = null } = {}) => {
    try {
        const isSuperAdmin = actor?.role === 'Super Admin' || actor?.isSuperAdmin === true;
        if (!isSuperAdmin) {
            throw AppError.forbidden("You don't have permission to change client active status.");
        }

        return await prisma.$transaction(async (tx) => {
            const existingClient = await tx.MST_GBL_Client.findUnique({
                where: { id },
                select: { id: true, clientId: true, active: true, name: true }
            });

            if (!existingClient) throw AppError.notFound('Client not found');
            if (existingClient.clientId === 1000 && isActive === false) {
                throw AppError.unprocessable('Super Admin client cannot be deactivated');
            }

            const updatedClient = await tx.MST_GBL_Client.update({
                where: { id },
                data: {
                    active: isActive,
                    updateBy: actor?.id || actor?.name || null,
                    updateAt: new Date(),
                }
            });

            await tx.MST_GBL_Client_ActiveInactive_History.create({
                data: {
                    clientUuid: existingClient.id,
                    clientId: existingClient.clientId,
                    oldIsActive: existingClient.active,
                    newIsActive: isActive,
                    action: isActive ? 'ACTIVATE' : 'DEACTIVATE',
                    reason: reason || null,
                    remark: remark || null,
                    changedById: actor?.id || null,
                    changedBy: actor?.name || null,
                    changedByRole: actor?.role || null,
                }
            });

            if (!isActive) {
                await tx.MST_ADM_User_LoginHistory.updateMany({
                    where: {
                        user: { clientId: existingClient.clientId },
                        isActive: true,
                    },
                    data: {
                        isActive: false,
                        logoutAt: new Date(),
                    }
                });
            }

            return updatedClient;
        });
    } catch (error) {
        throw commonErrorHandler(error, 'ClientService', 'setClientActiveStatus');
    }
};

clientService.getClientActiveInactiveHistory = async (id, { page = 1, limit = 50 } = {}) => {
    try {
        const existingClient = await prisma.MST_GBL_Client.findUnique({
            where: { id },
            select: { id: true }
        });

        if (!existingClient) throw AppError.notFound('Client not found');

        const safePage = Number(page) > 0 ? Number(page) : 1;
        const safeLimit = Number(limit) > 0 ? Number(limit) : 50;

        const [data, totalRecords] = await Promise.all([
            prisma.MST_GBL_Client_ActiveInactive_History.findMany({
                where: { clientUuid: id },
                orderBy: { createdAt: 'desc' },
                skip: (safePage - 1) * safeLimit,
                take: safeLimit,
            }),
            prisma.MST_GBL_Client_ActiveInactive_History.count({
                where: { clientUuid: id },
            }),
        ]);

        return {
            message: 'Client active/inactive history loaded successfully',
            data: {
                data,
                totalRecords,
                totalPages: Math.ceil(totalRecords / safeLimit),
                currentPage: safePage,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, 'ClientService', 'getClientActiveInactiveHistory');
    }
};

module.exports = clientService;

