const quickCodeService = {};
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require('../../../../shared/errors/AppError');

quickCodeService.addQuickCode = async (body) => {
  try {
    return await prisma.$transaction(async (tx) => {

      const created = await tx.MST_GBL_GeneralCode.create({
        data: body,
        include: {
          clientWiseGeneralCode: {
            include: {
              clientWiseRole: {
                include: {
                  role: true
                }
              }
            }
          }
        }
      });

      return { 
        message: 'Quick Code added successfully',
        data: created 
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, 'Quick Code', 'addQuickCode');
  }
};

quickCodeService.updateQuickCode = async (body, id, user) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_GBL_GeneralCode.findFirst({
                where: { id: id, deleted: false }
            });

            if (!existing) {
                throw AppError.notFound("Quick Code not found");
            }

            if (user) {
                const currentUser = user?.user || user;
                const isSuperAdminRecord = existing.createdByRole === "Super Admin" || existing.clientId === 1000;
                const isSuperAdminUser = currentUser.role === "Super Admin" || currentUser.isSuperAdmin === true;

                if (isSuperAdminRecord) {
                    if (!isSuperAdminUser) {
                        throw AppError.forbidden("Super Admin data can only be updated by Super Admin.");
                    }
                } else {
                    if (isSuperAdminUser) {
                        throw AppError.forbidden("Client data can only be updated by the client.");
                    }
                    if (existing.clientId !== currentUser.clientId) {
                        throw AppError.forbidden("You are not authorized to update another client's data.");
                    }
                }

                body.clientId = isSuperAdminUser ? (existing.clientId || 1000) : currentUser.clientId;
            }

            const updatedQuick = await tx.MST_GBL_GeneralCode.update({
                where: { id: id },
                data: body
            });

            return {
                message: 'Quick Code updated successfully',
                data: updatedQuick
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'Quick Code', 'updateQuickCode');
    }
};

quickCodeService.upsertAlias = async (data) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const { generalCodeId, aliasName, roleIds, clientId, companyId, createdBy, createdById, createdByRole } = data;

            // Check if generalCode exists and client has access to it
            const generalCode = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    id: generalCodeId,
                    OR: [
                        { clientId: 1000 }, // Super Admin data
                        { clientId: clientId } // Client's own data
                    ]
                }
            });

            if (!generalCode) {
                throw AppError.notFound('GeneralCode not found or you do not have access to it');
            }

            // Upsert the alias
            const result = await tx.MST_GBL_GeneralCode_ClientWise.upsert({
                where: {
                    generalCodeId_companyId_clientId: {
                        generalCodeId,
                        companyId,
                        clientId
                    }
                },
                update: {
                    aliasName,
                    updateBy: createdById,
                    updateAt: new Date()
                },
                create: {
                    generalCodeId,
                    aliasName,
                    clientId,
                    companyId,
                    createdBy,
                    createdById,
                    createdByRole
                }
            });

            // Handle roles separately (delete old, create new)
            await tx.MST_GBL_GeneralCode_ClientWise_Role.deleteMany({
                where: {
                    generalCodeClientWiseId: result.id
                }
            });

            if (roleIds.length > 0) {
                await tx.MST_GBL_GeneralCode_ClientWise_Role.createMany({
                    data: roleIds.map(roleId => ({
                        generalCodeClientWiseId: result.id,
                        roleId
                    }))
                });
            }

            // Fetch final result with relations
            const finalResult = await tx.MST_GBL_GeneralCode_ClientWise.findUnique({
                where: { id: result.id },
                include: {
                    clientWiseRole: {
                        include: {
                            role: true
                        }
                    },
                    generalCode: true
                }
            });

            return {
                message: 'Alias saved successfully',
                data: finalResult
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'Quick Alias', 'upsertAlias');
    }
};

module.exports = quickCodeService;


