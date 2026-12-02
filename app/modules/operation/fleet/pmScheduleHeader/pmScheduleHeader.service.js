const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const pmScheduleHeaderService = {};

const buildScheduleUpdateData = (body = {}, hasNestedDetails = false) => {
    const data = {};
    const allowedFields = [
        "makeId",
        "modelId",
        "updateBy",
    ];

    allowedFields.forEach((field) => {
        if (body[field] !== undefined) {
            data[field] = body[field];
        }
    });

    if (body.details !== undefined) {
        data.details = body.details;
    }

    data.updateAt = new Date();
    return data;
};

const buildDetailPayload = (details = [], mode = "create") => {
    if (!Array.isArray(details)) {
        return undefined;
    }

    const create = details
        .filter((item) => item?.workGroupId && item?.workItemId)
        .map((item, index) => {
            const hasEveryRunKm = item.everyRunKm !== undefined && item.everyRunKm !== null && item.everyRunKm !== "" && item.everyRunKm !== 0;

            const hasPeriodDays = item.periodDays !== undefined && item.periodDays !== null && item.periodDays !== "" && item.periodDays !== 0;

            if (hasEveryRunKm && hasPeriodDays) {
                throw AppError.badRequest(
                    `Detail ${index + 1}: Either everyRunKm or periodDays should be provided, not both.`
                );
            }

            if (!hasEveryRunKm && !hasPeriodDays) {
                throw AppError.badRequest(
                    `Detail ${index + 1}: Either everyRunKm or periodDays is required.`
                );
            }

            return {
                workGroupId: item.workGroupId,
                workItemId: item.workItemId,
                everyRunKm: hasEveryRunKm ? item.everyRunKm : null,
                periodDays: hasPeriodDays ? item.periodDays : null,
                mandatory: item.mandatory ?? false,
            };
        });

    return mode === "update"
        ? { deleteMany: {}, create }
        : { create };
};

pmScheduleHeaderService.addPMScheduleHeader = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            if (!body.makeId) {
                throw AppError.badRequest("Make is required");
            }

            const existingSchedule = await tx.MST_FLT_PM_Schedule_Header.findFirst({
                where: {
                    makeId: body.makeId ?? null,
                    modelId: body.modelId ?? null,
                    companyId: body.companyId,
                    clientId: body.clientId,
                    deleted: false,
                },
            });

            if (existingSchedule) {
                throw AppError.badRequest("PM schedule header already exists");
            }

            const detailPayload = buildDetailPayload(body.details, "create", body);
            if (detailPayload) {
                body.details = detailPayload;
            }

            const createdSchedule = await tx.MST_FLT_PM_Schedule_Header.create({
                data: body,
                include: {
                    details: {
                        include: {
                            workGroup: true,
                            workItem: true,
                        },
                    },
                },
            });

            return {
                message: "PM schedule header added successfully",
                data: createdSchedule,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "PMScheduleHeader", "addPMScheduleHeader");
    }
};

pmScheduleHeaderService.updatePMScheduleHeader = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingSchedule = await tx.MST_FLT_PM_Schedule_Header.findUnique({
                where: { id },
            });

            if (!existingSchedule || existingSchedule.deleted) {
                throw AppError.notFound("PM schedule header not found");
            }

            const requestedByRole = body.requestedByRole;
            delete body.requestedByRole;
            delete body.updatedById;

            if (requestedByRole !== "Super Admin" && body.clientId !== existingSchedule.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            const duplicateSchedule = await tx.MST_FLT_PM_Schedule_Header.findFirst({
                where: {
                    id: { not: id },
                    makeId: body.makeId !== undefined ? body.makeId : existingSchedule.makeId,
                    modelId: body.modelId !== undefined ? body.modelId : existingSchedule.modelId,
                    companyId: body.companyId || existingSchedule.companyId,
                    clientId: body.clientId || existingSchedule.clientId,
                    deleted: false,
                },
            });

            if (duplicateSchedule) {
                throw AppError.badRequest("PM schedule header already exists");
            }

            const detailPayload = buildDetailPayload(body.details, "update", body);
            if (detailPayload) {
                body.details = detailPayload;
            }

            const updatedSchedule = await tx.MST_FLT_PM_Schedule_Header.update({
                where: { id },
                data: buildScheduleUpdateData(body, Boolean(detailPayload)),
                include: {
                    details: {
                        include: {
                            workGroup: true,
                            workItem: true,
                        },
                    },
                },
            });

            return {
                message: "PM schedule header updated successfully",
                data: updatedSchedule,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "PMScheduleHeader", "updatePMScheduleHeader");
    }
};

pmScheduleHeaderService.copyPMScheduleHeader = async (scheduleId, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const sourceSchedule = await tx.MST_FLT_PM_Schedule_Header.findUnique({
                where: { id: scheduleId },
                include: { details: true },
            });

            if (!sourceSchedule || sourceSchedule.deleted) {
                throw AppError.notFound("Source PM schedule header not found");
            }

            if (!body.makeId) {
                throw AppError.badRequest("Make is required for the new PM schedule header");
            }

            const existingTarget = await tx.MST_FLT_PM_Schedule_Header.findFirst({
                where: {
                    makeId: body.makeId ?? null,
                    modelId: body.modelId ?? null,
                    companyId: body.companyId,
                    clientId: body.clientId,
                    deleted: false,
                },
            });

            if (existingTarget) {
                throw AppError.badRequest("PM schedule header already exists for this make/model");
            }

            const create = sourceSchedule.details.map((detail) => ({
                workGroupId: detail.workGroupId,
                workItemId: detail.workItemId,
                everyRunKm: detail.everyRunKm,
                periodDays: detail.periodDays,
                mandatory: detail.mandatory,
            }));

            const copiedSchedule = await tx.MST_FLT_PM_Schedule_Header.create({
                data: {
                    makeId: body.makeId,
                    modelId: body.modelId ?? null,
                    companyId: body.companyId,
                    clientId: body.clientId,
                    createdByRole: body.createdByRole,
                    createdById: body.createdById,
                    createdBy: body.createdBy,
                    details: { create },
                },
            });

            return {
                message: "PM schedule header copied successfully",
                data: copiedSchedule,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "PMScheduleHeader", "copyPMScheduleHeader");
    }
};

module.exports = pmScheduleHeaderService;