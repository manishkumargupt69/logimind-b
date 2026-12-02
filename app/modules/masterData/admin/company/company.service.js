const companyService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const ensureClientAdminRoleForCompany = async (tx, { companyId, clientId, actor }) => {
    const existingClientAdminRole = await tx.MST_GBL_Role.findFirst({
        where: {
            clientId,
            companyId,
            roleName: "Client Admin",
            deleted: false,
        },
        select: { id: true },
    });

    if (existingClientAdminRole) {
        return existingClientAdminRole;
    }

    const sourceClientAdminRole = await tx.MST_GBL_Role.findFirst({
        where: {
            clientId,
            roleName: "Client Admin",
            deleted: false,
            NOT: { companyId },
        },
        orderBy: { createdAt: "asc" },
        select: {
            id: true,
            roleName: true,
            admin: true,
        },
    });

    if (!sourceClientAdminRole) {
        throw AppError.notFound("Client Admin role not found for this client");
    }

    const roleCode = await commonUtil.autoGenerateCode(
        "MST_GBL_Role",
        "R",
        "code",
        clientId,
        companyId,
        tx,
    );

    const createdRole = await tx.MST_GBL_Role.create({
        data: {
            code: roleCode,
            roleName: sourceClientAdminRole.roleName,
            nameCode: `${sourceClientAdminRole.roleName} (${roleCode})`,
            admin: sourceClientAdminRole.admin,
            clientId,
            companyId,
            createdByRole: actor.createdByRole || "ADMIN",
            createdById: actor.createdById,
            createdBy: actor.createdBy || null,
        },
        select: { id: true },
    });

    const sourceRoleMenus = await tx.MST_GBL_Role_Menu.findMany({
        where: {
            roleId: sourceClientAdminRole.id,
            hasAccess: true,
        },
        select: {
            componentId: true,
            action: true,
            hasAccess: true,
            clientId: true,
        },
    });

    if (sourceRoleMenus.length > 0) {
        await tx.MST_GBL_Role_Menu.createMany({
            data: sourceRoleMenus.map((menu) => ({
                roleId: createdRole.id,
                componentId: menu.componentId,
                action: menu.action,
                hasAccess: menu.hasAccess,
                grantedByRoleId: createdRole.id,
                clientId: clientId || menu.clientId || null,
                createdByRole: actor.createdByRole || "ADMIN",
                createdById: actor.createdById,
                createdBy: actor.createdBy || null,
            })),
            skipDuplicates: true,
        });
    }

    return createdRole;
};

const assignCompanyAndRoleToUser = async (tx, { userId, company, role }) => {
    if (!userId || !company?.id || !role?.id) return;

    const userCompany = await tx.MST_ADM_User_Company.upsert({
        where: {
            userId_companyId: {
                userId,
                companyId: company.id,
            },
        },
        update: {
            defaultRoleId: role.id,
            defaultRoleName: role.roleName || "Client Admin",
        },
        create: {
            userId,
            companyId: company.id,
            defaultRoleId: role.id,
            defaultRoleName: role.roleName || "Client Admin",
        },
        select: { id: true },
    });

    const existingUserRole = await tx.MST_ADM_User_Role.findFirst({
        where: {
            userCompanyId: userCompany.id,
            roleId: role.id,
        },
        select: { id: true },
    });

    if (!existingUserRole) {
        await tx.MST_ADM_User_Role.create({
            data: {
                userCompanyId: userCompany.id,
                roleId: role.id,
            },
        });
    }

    const user = await tx.MST_ADM_User.findUnique({
        where: { id: userId },
        select: {
            defaultCompanyId: true,
            defaultRoleId: true,
        },
    });

    if (user && (!user.defaultCompanyId || !user.defaultRoleId)) {
        await tx.MST_ADM_User.update({
            where: { id: userId },
            data: {
                defaultCompanyId: user.defaultCompanyId || company.id,
                defaultCompanyName: company.name,
                defaultRoleId: user.defaultRoleId || role.id,
                defaultRoleName: role.roleName || "Client Admin",
            },
        });
    }
};

companyService.addCompany = async (body) => {
    try{
        return prisma.$transaction(async (tx) => {
                const existingCompany = await tx.MST_ADM_Company.findFirst({
                    where: {
                        name: body.name,
                        clientId: body.clientId,
                    },
                });

                if (existingCompany) {
                    throw AppError.badRequest("Company with the same name already exists for this client");
                }

                // Generate company code (CMP001, CMP002, etc.)
                body.code = await commonUtil.autoGenerateCode(
                    "MST_ADM_Company",
                    "CMP",
                    "code",
                    body.clientId
                );

                body.nameCode = body.name + " (" + body.code + ")";

                if (Array.isArray(body.gstDetail) &&  (body.gstDetail.length === 0 || body.gstDetail.length > 0)) {
                    body.gstDetail = {
                        create: body.gstDetail.map((g) => ({
                            address1: g.address1,
                            address2: g.address2 || null,
                            gstNo: g.gstNo,
                            stateId: g.stateId,
                            gstType: g.gstType || null,
                            gstStatus: g.gstStatus || null,
                            gstRegistrationDate: g.gstRegistrationDate || null,
                            gstRate: g.gstRate || null,
                        })),
                    };
                }

                const newCompany = await tx.MST_ADM_Company.create({
                    data:body
                });

                const clientAdminRole = await ensureClientAdminRoleForCompany(tx, {
                    companyId: newCompany.id,
                    clientId: newCompany.clientId,
                    actor: {
                        createdByRole: body.createdByRole,
                        createdById: body.createdById,
                        createdBy: body.createdBy,
                    },
                });

                await assignCompanyAndRoleToUser(tx, {
                    userId: body.createdById,
                    company: { id: newCompany.id, name: newCompany.name },
                    role: { id: clientAdminRole.id, roleName: "Client Admin" },
                });

                return {
                    message: "Company added successfully",
                    data: {data: newCompany},
                };
        });
    }catch (err){
        throw commonErrorHandler(err , 'Company' ,'addCompany');
    }

};

companyService.updateCompany = async (body, id) => {
    try{
        return prisma.$transaction(async (tx) => {
                const existingCompany = await tx.MST_ADM_Company.findUnique({
                    where: { id },
                });

                if (!existingCompany) {
                    throw AppError.notFound("Company not found");
                }

                if(body.clientId !== existingCompany.clientId){
                    throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
                }

                if (Array.isArray(body.gstDetail) &&  (body.gstDetail.length === 0 || body.gstDetail.length > 0)) {
                    body.gstDetail = {
                        deleteMany: {},
                        create: body.gstDetail.map((g) => ({
                            address1: g.address1,
                            address2: g.address2 || null,
                            gstNo: g.gstNo,
                            stateId: g.stateId,
                            gstType: g.gstType || null,
                            gstStatus: g.gstStatus || null,
                            gstRegistrationDate: g.gstRegistrationDate || null,
                            gstRate: g.gstRate || null,
                        })),
                    };
                }

                return tx.MST_ADM_Company.update({
                    where: {id},
                    data: body,
                });
        });
    }catch(err){
        throw commonErrorHandler(err , 'Company' ,'updateCompany');
    }
};

module.exports = companyService;


