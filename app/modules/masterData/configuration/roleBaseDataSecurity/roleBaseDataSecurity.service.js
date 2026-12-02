const roleBaseDataSecurityService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

roleBaseDataSecurityService.addRoleBaseDataSecurity = async (body) => {
    try {
        const { processId, subProcessId, roleIds, field } = body;

        return prisma.$transaction(async (tx) => {
            // Check if configuration already exists
            const existing = await tx.MST_CFG_RoleBaseDataSecurity.findFirst({
                where: {
                    processId,
                    subProcessId,
                    clientId: body.clientId
                }
            });

            if (existing) {
                throw AppError.badRequest("Role-based data security configuration already exists for this process and subprocess");
            }

            // Verify process menu exists
            const process = await tx.MST_GBL_Menu.findUnique({
                where: {
                    id: processId
                }
            });

            if (!process) {
                throw AppError.badRequest("Invalid process menu ID");
            }

            // Verify subprocess menu exists
            const subProcess = await tx.MST_GBL_Menu.findUnique({
                where: {
                    id: subProcessId
                }
            });

            if (!subProcess) {
                throw AppError.badRequest("Invalid subprocess menu ID");
            }

            // Verify all role IDs exist
            if (roleIds && roleIds.length > 0) {
                const roles = await tx.MST_GBL_Role.findMany({
                    where: {
                        id: { in: roleIds }
                    }
                });

                if (roles.length !== roleIds.length) {
                    throw AppError.badRequest("One or more role IDs are invalid");
                }
            }

            // Validate field is an array
            if (field && !Array.isArray(field)) {
                throw AppError.badRequest("Field must be an array");
            }

            // Create role-based data security with role links
            const roleBaseDataSecurity = await tx.MST_CFG_RoleBaseDataSecurity.create({
                data: {
                    processId,
                    subProcessId,
                    field: field || [],
                    clientId: body.clientId,
                    createdByRole: body.createdByRole,
                    createdById: body.createdById,
                    createdBy: body.createdBy,
                    roleIds: roleIds && roleIds.length > 0 ? {
                        create: roleIds.map(roleId => ({
                            roleId
                        }))
                    } : undefined
                },
                include: {
                    roleIds: true,
                    process: true,
                    subProcess: true
                }
            });

            return {
                message: "Role-based data security configuration created successfully",
                data: roleBaseDataSecurity
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'RoleBaseDataSecurity', 'addRoleBaseDataSecurity');
    }
};

roleBaseDataSecurityService.updateRoleBaseDataSecurity = async (body, id) => {
    try {
        const { processId, subProcessId, roleIds, field } = body;

        return prisma.$transaction(async (tx) => {
            // Check if role-based data security exists
            const existing = await tx.MST_CFG_RoleBaseDataSecurity.findUnique({
                where: { id: id }
            });

            if (!existing) {
                throw AppError.notFound("Role-based data security configuration not found");
            }

            // Check authorization
            if (body.clientId && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            // Verify process menu exists if being updated
            if (processId) {
                const process = await tx.MST_GBL_Menu.findUnique({
                    where: {
                        id: processId
                    }
                });

                if (!process) {
                    throw AppError.badRequest("Invalid process menu ID");
                }
            }

            // Verify subprocess menu exists if being updated
            if (subProcessId) {
                const subProcess = await tx.MST_GBL_Menu.findUnique({
                    where: {
                        id: subProcessId
                    }
                });

                if (!subProcess) {
                    throw AppError.badRequest("Invalid subprocess menu ID");
                }
            }

            // Verify all role IDs exist if being updated
            if (roleIds && roleIds.length > 0) {
                const roles = await tx.MST_GBL_Role.findMany({
                    where: {
                        id: { in: roleIds }
                    }
                });

                if (roles.length !== roleIds.length) {
                    throw AppError.badRequest("One or more role IDs are invalid");
                }
            }

            // Validate field is an array if being updated
            if (field && !Array.isArray(field)) {
                throw AppError.badRequest("Field must be an array");
            }

            // Update role-based data security
            const updated = await tx.MST_CFG_RoleBaseDataSecurity.update({
                where: { id: id },
                data: {
                    updateBy: body.updateBy,
                    updateAt: body.updateAt,
                    processId: processId || existing.processId,
                    subProcessId: subProcessId || existing.subProcessId,
                    field: field !== undefined ? field : existing.field,
                    roleIds: roleIds && roleIds.length > 0 ? {
                        deleteMany: {},
                        create: roleIds.map(roleId => ({
                            roleId
                        }))
                    } : undefined
                },
                include: {
                    roleIds: true,
                    process: true,
                    subProcess: true
                }
            });

            return {
                message: "Role-based data security configuration updated successfully",
                data: updated
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'RoleBaseDataSecurity', 'updateRoleBaseDataSecurity');
    }
};

module.exports = roleBaseDataSecurityService;

