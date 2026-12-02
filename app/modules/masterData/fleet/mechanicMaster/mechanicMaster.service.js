const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const mechanicMasterService = {};

const buildSkillMatrixPayload = (skillMatrix = [], mode = "create", body = {}) => {
    if (!Array.isArray(skillMatrix)) {
        return undefined;
    }

    const create = skillMatrix
        .filter((item) => item?.workSubGroupId && item?.skillLevelId && item?.fromDate)
        .map((item) => ({
            workSubGroupId: item.workSubGroupId,
            skillLevelId: item.skillLevelId,
            fromDate: item.fromDate,
            toDate: item.toDate || null,
        }));

    return mode === "update"
        ? { deleteMany: {}, create }
        : { create };
};

mechanicMasterService.addMechanicMaster = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            if (!body.employeeId && !body.vendorId) {
                throw AppError.badRequest("Employee either Vendor is required");
            }

            if (!body.name) {
                throw AppError.badRequest("Mechanic name is required");
            }

            const whereCondition = {
                companyId: body.companyId,
                clientId: body.clientId,
                deleted: false
            };

            if (body.employeeId) {
                whereCondition.employeeId = body.employeeId;
            } else if (body.vendorTeamId) {
                whereCondition.vendorTeamId = body.vendorTeamId;
            }

            const existingMechanic = await tx.MST_FLT_Mechanic_Master.findFirst({
                where: whereCondition
            });

            if (existingMechanic) {
                throw AppError.badRequest("Mechanic master already exists for this employee or vendor team");
            }

            const skillMatrixPayload = buildSkillMatrixPayload(body.skillMatrix, "create", body);
            if (skillMatrixPayload) {
                body.skillMatrix = skillMatrixPayload;
            }

            const createdMechanic = await tx.MST_FLT_Mechanic_Master.create({
                data: body
            });

            return {
                message: "Mechanic master added successfully",
                data: createdMechanic,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "MechanicMaster", "addMechanicMaster");
    }
};

mechanicMasterService.updateMechanicMaster = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingMechanic = await tx.MST_FLT_Mechanic_Master.findUnique({
                where: { id },
            });

            if (!existingMechanic || existingMechanic.deleted) {
                throw AppError.notFound("Mechanic master not found");
            }

            const requestedByRole = body.requestedByRole;
            delete body.requestedByRole;

            if (requestedByRole !== "Super Admin" && body.clientId !== existingMechanic.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            const whereCondition = {
                companyId: body.companyId,
                clientId: body.clientId,
                deleted: false,
                id: { not: id },
            };

            if (body.employeeId) {
                whereCondition.employeeId = body.employeeId;
            } else if (body.vendorTeamId) {
                whereCondition.vendorTeamId = body.vendorTeamId;
            }

            const duplicateMechanic = await tx.MST_FLT_Mechanic_Master.findFirst({
                where: whereCondition
            });

            if (duplicateMechanic) {
                throw AppError.badRequest("Mechanic master already exists for this employee or vendor team");
            }

            const skillMatrixPayload = buildSkillMatrixPayload(body.skillMatrix, "update", body);
            if (skillMatrixPayload) {
                body.skillMatrix = skillMatrixPayload;
            }

            const updatedMechanic = await tx.MST_FLT_Mechanic_Master.update({
                where: { id },
                data: body
            });

            return {
                message: "Mechanic master updated successfully",
                data: updatedMechanic,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "MechanicMaster", "updateMechanicMaster");
    }
};

module.exports = mechanicMasterService;
