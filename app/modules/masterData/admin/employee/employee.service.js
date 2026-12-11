const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const { shouldAutoCreateUser, createLinkedUser, syncLinkedUser } = require("../../../../shared/helpers/autoUserHelper");
const { validateEmployeePayload } = require("./employeeValidator");

const employeeService = {};

async function shouldAutoCreateEmployeeUser(clientId, companyId) {
    return shouldAutoCreateUser({
        clientId,
        companyId,
        moduleName: "Master Data",
        subModuleName: "Admin",
        componentName: "Employee Master",
    });
}

async function validateBaseLocation(baseLocationId, { clientId, companyId }, tx) {
    if (baseLocationId === undefined) return undefined;
    if (baseLocationId === null || String(baseLocationId).trim() === "") return null;

    const branch = await tx.MST_ADM_Branch.findFirst({
        where: {
            id: baseLocationId,
            clientId,
            companyId,
        },
        select: { id: true },
    });

    if (!branch) {
        throw AppError.badRequest("Invalid baseLocationId");
    }

    return baseLocationId;
}

employeeService.addEmployee = async (body) => {
    try {
        if (body.autoCodeGenerated === false) {
            if (!body.employeeCode || !String(body.employeeCode).trim()) {
                throw AppError.badRequest("employeeCode is required when autoCodeGenerated is false");
            }
            body.employeeCode = String(body.employeeCode).trim();
        } else {
            body.employeeCode = await commonUtil.autoGenerateCode(
                "MST_ADM_Employee",
                "EMP",
                "employeeCode",
                body.clientId,
                body.companyId
            ); console.log("Generated employee code:", body.employeeCode);
        }

        body.nameCode = `${body.fullName} (${body.employeeCode})`;
        const autoCreateUser = await shouldAutoCreateEmployeeUser(body.clientId, body.companyId);

        return await prisma.$transaction(async (tx) => {
            await validateEmployeePayload(body, { mode: "throw" });

            body.baseLocationId = await validateBaseLocation(body.baseLocationId, body, tx);

            const createdEmployee = await tx.MST_ADM_Employee.create({
                data: body,
            });

            if (autoCreateUser) {
                await createLinkedUser({
                    tx,
                    entityType: "EMPLOYEE",
                    linkField: "employeeId",
                    entityId: createdEmployee.id,
                    name: createdEmployee.fullName,
                    email: createdEmployee.email,
                    mobile: createdEmployee.phoneNumber,
                    clientId: createdEmployee.clientId,
                    companyId: createdEmployee.companyId,
                    createdBy: createdEmployee.createdBy,
                    createdById: createdEmployee.createdById,
                });
            }

            return createdEmployee;
        });
    } catch (err) {
        throw commonErrorHandler(err, "Employee", "addEmployee");
    }
};

employeeService.updateEmployee = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingEmployee = await tx.MST_ADM_Employee.findUnique({
                where: { id },
            });

            if (!existingEmployee) {
                throw AppError.notFound("Employee not found");
            }

            const hasAutoCodeField = Object.prototype.hasOwnProperty.call(body, "autoCodeGenerated");
            if (hasAutoCodeField && typeof body.autoCodeGenerated !== "boolean") {
                throw AppError.badRequest("autoCodeGenerated must be a boolean");
            }

            const resolvedClientId = body.clientId ?? existingEmployee.clientId;
            const resolvedCompanyId = body.companyId || existingEmployee.companyId;
            const nextAutoCodeGenerated = hasAutoCodeField
                ? body.autoCodeGenerated
                : existingEmployee.autoCodeGenerated;

            let resolvedEmployeeCode = existingEmployee.employeeCode;
            if (nextAutoCodeGenerated === false) {
                if (Object.prototype.hasOwnProperty.call(body, "employeeCode")) {
                    if (!body.employeeCode || !String(body.employeeCode).trim()) {
                        throw AppError.badRequest("employeeCode is required when autoCodeGenerated is false");
                    }
                    resolvedEmployeeCode = String(body.employeeCode).trim();
                } else if (!resolvedEmployeeCode || !String(resolvedEmployeeCode).trim()) {
                    throw AppError.badRequest("employeeCode is required when autoCodeGenerated is false");
                }
            } else if (hasAutoCodeField && existingEmployee.autoCodeGenerated === false) {
                resolvedEmployeeCode = await commonUtil.autoGenerateCode(
                    "MST_ADM_Employee",
                    "EMP",
                    "employeeCode",
                    resolvedClientId,
                    resolvedCompanyId,
                    tx
                );
            }

            const resolvedFullName = body.fullName || existingEmployee.fullName;
            const updateData = {
                ...body,
                ...(hasAutoCodeField ? { autoCodeGenerated: nextAutoCodeGenerated } : {}),
                employeeCode: resolvedEmployeeCode,
                nameCode: `${resolvedFullName} (${resolvedEmployeeCode})`,
                updateAt: new Date(),
                updateBy: body.updateBy || body.createdBy || "System",
            };

            if (Object.prototype.hasOwnProperty.call(body, "baseLocationId")) {
                updateData.baseLocationId = await validateBaseLocation(
                    body.baseLocationId,
                    {
                        clientId: resolvedClientId,
                        companyId: resolvedCompanyId,
                    },
                    tx
                );
            }

            await validateEmployeePayload(
                {
                    ...existingEmployee,
                    ...updateData,
                    clientId: resolvedClientId,
                    companyId: resolvedCompanyId,
                    employeeCode: resolvedEmployeeCode,
                },
                { excludeId: id, mode: 'throw' }
            );
            const updatedEmployee = await tx.MST_ADM_Employee.update({
                where: { id },
                data: updateData,
            });

            await syncLinkedUser({
                tx,
                linkField: "employeeId",
                entityId: updatedEmployee.id,
                name: updatedEmployee.fullName,
                email: updatedEmployee.email,
                mobile: updatedEmployee.phoneNumber,
                clientId: updatedEmployee.clientId,
                companyId: updatedEmployee.companyId,
            });

            return updatedEmployee;
        });
    } catch (err) {
        throw commonErrorHandler(err, "Employee", "updateEmployee");
    }
};

employeeService.deleteEmployee = async ({ id, clientId, companyId, deletedBy, deletedById, isSuperAdmin = false }) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingEmployee = await tx.MST_ADM_Employee.findFirst({
                where: {
                    id,
                    ...(isSuperAdmin ? {} : { clientId, companyId }),
                },
                select: {
                    id: true,
                    isActive: true,
                    clientId: true,
                    companyId: true,
                },
            });

            if (!existingEmployee) {
                throw AppError.notFound("Employee not found");
            }

            if (existingEmployee.isActive === false) {
                return {
                    message: "Employee already inactive",
                    data: { id: existingEmployee.id, isActive: false },
                };
            }

            const updatedEmployee = await tx.MST_ADM_Employee.update({
                where: { id },
                data: {
                    isActive: false,
                    updateAt: new Date(),
                    updateBy: deletedBy || "System",
                },
            });

            await tx.MST_ADM_User.updateMany({
                where: {
                    employeeId: id,
                    ...(isSuperAdmin ? {} : { clientId: existingEmployee.clientId, companyId: existingEmployee.companyId }),
                },
                data: {
                    isActive: false,
                    updateAt: new Date(),
                    updateBy: deletedBy || "System",
                },
            });

            await tx.MST_ADM_User_LoginHistory.updateMany({
                where: {
                    user: { employeeId: id },
                    isActive: true,
                },
                data: {
                    isActive: false,
                    logoutAt: new Date(),
                },
            });

            return {
                message: "Employee deleted successfully",
                data: {
                    id: updatedEmployee.id,
                    isActive: updatedEmployee.isActive,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Employee", "deleteEmployee");
    }
};

employeeService.setEmployeeActiveStatus = async (id, isActive, actor, { reason = null, remark = null, companyId = null } = {}) => {
    try {
        const isSuperAdmin = actor?.role === "Super Admin" || actor?.isSuperAdmin === true;

        return await prisma.$transaction(async (tx) => {
            const existingEmployee = await tx.MST_ADM_Employee.findFirst({
                where: {
                    id,
                    ...(isSuperAdmin ? {} : { clientId: actor?.clientId, ...(companyId ? { companyId } : {}) }),
                },
                select: {
                    id: true,
                    employeeCode: true,
                    fullName: true,
                    isActive: true,
                    clientId: true,
                    companyId: true,
                },
            });

            if (!existingEmployee) {
                throw AppError.notFound("Employee not found");
            }

            if (existingEmployee.isActive === isActive) {
                return {
                    message: `Employee is already ${isActive ? "active" : "inactive"}`,
                    data: existingEmployee,
                };
            }

            const updatedEmployee = await tx.MST_ADM_Employee.update({
                where: { id },
                data: {
                    isActive,
                    updateBy: actor?.name || actor?.id || "System",
                    updateAt: new Date(),
                },
            });

            if (tx.MST_ADM_Employee_ActiveInactive_History) {
                await tx.MST_ADM_Employee_ActiveInactive_History.create({
                    data: {
                        employeeId: existingEmployee.id,
                        oldIsActive: existingEmployee.isActive,
                        newIsActive: isActive,
                        action: isActive ? "ACTIVATE" : "DEACTIVATE",
                        reason: reason || null,
                        remark: remark || null,
                        changedById: actor?.id || null,
                        changedBy: actor?.name || null,
                        changedByRole: actor?.role || null,
                        clientId: existingEmployee.clientId || actor?.clientId || null,
                        companyId: existingEmployee.companyId || companyId || null,
                    },
                });
            }

            // ── Sync linked User(s) status and record audit history ──
            const linkedUsersToUpdate = await tx.MST_ADM_User.findMany({
                where: {
                    employeeId: id,
                    isActive: !isActive,
                },
                select: {
                    id: true,
                    isActive: true,
                    clientId: true,
                },
            });

            if (linkedUsersToUpdate.length > 0) {
                const userIds = linkedUsersToUpdate.map((u) => u.id);

                await tx.MST_ADM_User.updateMany({
                    where: { id: { in: userIds } },
                    data: {
                        isActive,
                        updateBy: actor?.name || actor?.id || "System",
                        updateAt: new Date(),
                    },
                });

                const userHistoryRecords = linkedUsersToUpdate.map((u) => ({
                    userId: u.id,
                    oldIsActive: u.isActive,
                    newIsActive: isActive,
                    action: isActive ? "ACTIVATE" : "DEACTIVATE",
                    reason: reason || (isActive ? "Employee activated" : "Employee deactivated"),
                    remark: remark || (isActive ? "Auto-synced from employee activation" : "Auto-synced from employee deactivation"),
                    changedById: actor?.id || null,
                    changedBy: actor?.name || null,
                    changedByRole: actor?.role || null,
                    clientId: u.clientId || existingEmployee.clientId || actor?.clientId || null,
                }));

                await tx.MST_ADM_User_ActiveInactive_History.createMany({
                    data: userHistoryRecords,
                });

                if (!isActive) {
                    await tx.MST_ADM_User_LoginHistory.updateMany({
                        where: {
                            userId: { in: userIds },
                            isActive: true,
                        },
                        data: {
                            isActive: false,
                            logoutAt: new Date(),
                        },
                    });
                }
            }

            return updatedEmployee;
        });
    } catch (err) {
        throw commonErrorHandler(err, "Employee", "setEmployeeActiveStatus");
    }
};

employeeService.getEmployeeActiveInactiveHistory = async (id, { page = 1, limit = 50 } = {}, actor = {}) => {
    try {
        const isSuperAdmin = actor?.role === "Super Admin" || actor?.isSuperAdmin === true;

        const existingEmployee = await prisma.MST_ADM_Employee.findFirst({
            where: {
                id,
                ...(isSuperAdmin ? {} : { clientId: actor?.clientId }),
            },
            select: { id: true },
        });

        if (!existingEmployee) {
            throw AppError.notFound("Employee not found");
        }

        const safePage = Number(page) > 0 ? Number(page) : 1;
        const safeLimit = Number(limit) > 0 ? Number(limit) : 50;

        if (!prisma.MST_ADM_Employee_ActiveInactive_History) {
            return {
                message: "Employee active/inactive history loaded successfully",
                data: {
                    data: [],
                    totalRecords: 0,
                    totalPages: 0,
                    currentPage: safePage,
                },
            };
        }

        const [data, totalRecords] = await Promise.all([
            prisma.MST_ADM_Employee_ActiveInactive_History.findMany({
                where: { employeeId: id },
                orderBy: { createdAt: "desc" },
                skip: (safePage - 1) * safeLimit,
                take: safeLimit,
            }),
            prisma.MST_ADM_Employee_ActiveInactive_History.count({
                where: { employeeId: id },
            }),
        ]);

        return {
            message: "Employee active/inactive history loaded successfully",
            data: {
                data,
                totalRecords,
                totalPages: Math.ceil(totalRecords / safeLimit),
                currentPage: safePage,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "Employee", "getEmployeeActiveInactiveHistory");
    }
};

module.exports = employeeService;
