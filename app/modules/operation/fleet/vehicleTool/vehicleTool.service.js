const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const vehicleToolRepository = require("./vehicleTool.repository");

const vehicleToolService = {};

const normalizeToolPayload = (payload = {}) => {
    const data = { ...payload };
    const optionalIds = [
        "itemGroupId",
        "itemSubGroupId",
        "materialRequestId",
        "mrDetailId",
        "serialNo",
        "remarks",
        "uom",
    ];

    for (const key of optionalIds) {
        if (data[key] === "" || data[key] === undefined) {
            data[key] = null;
        }
    }

    if (data.quantity !== undefined && data.quantity !== null && data.quantity !== "") {
        data.quantity = Number(data.quantity);
    } else {
        data.quantity = 1;
    }

    return data;
};

vehicleToolService.addVehicleTool = async (rawBody) => {
    try {
        const body = normalizeToolPayload(rawBody);

        if (!body.vehicleId) {
            throw AppError.badRequest("vehicleId is required");
        }
        if (!body.itemId) {
            throw AppError.badRequest("itemId is required");
        }

        return await prisma.$transaction(async (tx) => {
            const created = await vehicleToolRepository.createVehicleTool(tx, body);
            const tool = await vehicleToolRepository.findVehicleToolById(tx, created.id);
            return {
                message: "Vehicle tool registered successfully",
                data: tool,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "VehicleTool", "addVehicleTool");
    }
};

vehicleToolService.updateVehicleTool = async (id, rawBody) => {
    try {
        const body = normalizeToolPayload(rawBody);

        return await prisma.$transaction(async (tx) => {
            const existing = await vehicleToolRepository.findVehicleToolById(tx, id);
            if (!existing) {
                throw AppError.notFound("Vehicle tool not found");
            }

            if (body.clientId !== undefined && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record");
            }

            body.updateAt = new Date();

            const updated = await vehicleToolRepository.updateVehicleTool(tx, id, body);
            const tool = await vehicleToolRepository.findVehicleToolById(tx, updated.id);
            return {
                message: "Vehicle tool updated successfully",
                data: tool,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "VehicleTool", "updateVehicleTool");
    }
};

vehicleToolService.getToolsByVehicleNumber = async ({
    vehicleNumber,
    vehicleId,
    status,
    clientId,
    companyId,
}) => {
    try {
        const queryVehicleNumber = vehicleNumber ? String(vehicleNumber).trim() : null;
        const queryVehicleId = vehicleId ? String(vehicleId).trim() : null;

        if (!queryVehicleNumber && !queryVehicleId) {
            throw AppError.badRequest("vehicleNumber is required");
        }

        let vehicle = null;
        if (queryVehicleNumber) {
            vehicle = await prisma.MST_FLT_Vehicle.findFirst({
                where: {
                    vehicleNumber: {
                        equals: queryVehicleNumber,
                        mode: "insensitive",
                    },
                    ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
                    ...(companyId ? { companyId } : {}),
                },
                include: {
                    vehicleType: {
                        select: { id: true, vehicleType: true, vehicleTypeDesc: true },
                    },
                    make: {
                        select: { id: true, name: true, code: true },
                    },
                    model: {
                        select: { id: true, modelName: true },
                    },
                },
            });

            if (!vehicle && companyId) {
                vehicle = await prisma.MST_FLT_Vehicle.findFirst({
                    where: {
                        vehicleNumber: {
                            equals: queryVehicleNumber,
                            mode: "insensitive",
                        },
                        ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
                    },
                    include: {
                        vehicleType: {
                            select: { id: true, vehicleType: true, vehicleTypeDesc: true },
                        },
                        make: {
                            select: { id: true, name: true, code: true },
                        },
                        model: {
                            select: { id: true, modelName: true },
                        },
                    },
                });
            }
        } else if (queryVehicleId) {
            vehicle = await prisma.MST_FLT_Vehicle.findFirst({
                where: {
                    id: queryVehicleId,
                    ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
                },
                include: {
                    vehicleType: {
                        select: { id: true, vehicleType: true, vehicleTypeDesc: true },
                    },
                    make: {
                        select: { id: true, name: true, code: true },
                    },
                    model: {
                        select: { id: true, modelName: true },
                    },
                },
            });
        }

        if (!vehicle) {
            throw AppError.notFound(
                `Vehicle not found with ${queryVehicleNumber ? `vehicleNumber '${queryVehicleNumber}'` : `vehicleId '${queryVehicleId}'`}`
            );
        }

        const tools = await vehicleToolRepository.findToolsByVehicle(prisma, {
            vehicleId: vehicle.id,
            status,
            clientId,
            companyId,
        });

        return {
            message: "Vehicle tools fetched successfully",
            data: {
                vehicle: {
                    id: vehicle.id,
                    vehicleNumber: vehicle.vehicleNumber,
                    ownershipType: vehicle.ownershipType,
                    vehicleType: vehicle.vehicleType?.vehicleType || null,
                    vehicleTypeDesc: vehicle.vehicleType?.vehicleTypeDesc || null,
                    make: vehicle.make?.name || null,
                    model: vehicle.model?.modelName || null,
                },
                tools,
                totalCount: tools.length,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "VehicleTool", "getToolsByVehicleNumber");
    }
};

vehicleToolService.getActiveToolsByVehicle = async ({ vehicleId, vehicleNumber, clientId, companyId }) => {
    try {
        let resolvedVehicleId = vehicleId;
        if (!resolvedVehicleId && vehicleNumber) {
            const v = await prisma.MST_FLT_Vehicle.findFirst({
                where: {
                    vehicleNumber: { equals: String(vehicleNumber).trim(), mode: "insensitive" },
                    ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
                },
                select: { id: true },
            });
            if (v) resolvedVehicleId = v.id;
        }

        if (!resolvedVehicleId) {
            throw AppError.badRequest("vehicleId or vehicleNumber is required");
        }

        const tools = await vehicleToolRepository.findActiveToolsByVehicle(prisma, {
            vehicleId: resolvedVehicleId,
            clientId,
            companyId,
        });

        return {
            message: "Active vehicle tools fetched successfully",
            data: tools,
        };
    } catch (err) {
        throw commonErrorHandler(err, "VehicleTool", "getActiveToolsByVehicle");
    }
};

vehicleToolService.verifyTools = async (body, user) => {
    try {
        const {
            jobSheetId,
            vehicleId,
            verifications = [],
            clientId,
            companyId,
        } = body;

        if (!jobSheetId) {
            throw AppError.badRequest("jobSheetId is required");
        }
        if (!vehicleId) {
            throw AppError.badRequest("vehicleId is required");
        }
        if (!Array.isArray(verifications) || !verifications.length) {
            throw AppError.badRequest("verifications array with at least one item is required");
        }

        return await prisma.$transaction(async (tx) => {
            const jobSheet = await tx.FLT_JobSheet_Header.findUnique({
                where: { id: jobSheetId },
                select: { id: true, vehicleId: true },
            });

            if (!jobSheet) {
                throw AppError.notFound("JobSheet not found");
            }

            const verifiedResults = [];

            const hasVehicleIdInJobsheetToolModel = () => {
                try {
                    const { Prisma } = require("@prisma/client");
                    const model = Prisma?.dmmf?.datamodel?.models?.find((m) => m.name === "FLT_Jobsheet_Tool");
                    return Boolean(model?.fields?.some((f) => f.name === "vehicleId"));
                } catch {
                    return false;
                }
            };

            for (const item of verifications) {
                if (!item.itemId) {
                    throw AppError.badRequest("itemId is required for each verification item");
                }

                const isVerified = Boolean(item.isVerified);
                const verificationStatus = item.verificationStatus || (isVerified ? "Present" : "Missing");

                const parsedQty = item.currentQty !== undefined && item.currentQty !== null && item.currentQty !== ""
                    ? Number(item.currentQty)
                    : 0;
                const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 0;

                const rawIssueQty = item.qty !== undefined && item.qty !== null && item.qty !== ""
                    ? item.qty
                    : item.issueQty;
                const parsedIssueQty = rawIssueQty !== undefined && rawIssueQty !== null && rawIssueQty !== ""
                    ? Number(rawIssueQty)
                    : 0;
                const issueQty = Number.isFinite(parsedIssueQty) && parsedIssueQty >= 0 ? parsedIssueQty : 0;

                const existingRecord = await tx.FLT_Jobsheet_Tool.findFirst({
                    where: {
                        jobSheetId,
                        itemId: item.itemId,
                    },
                });

                let createdVerification;
                if (existingRecord) {
                    const updateData = {
                        isVerified,
                        verificationStatus,
                        quantity,
                        issueQty,
                        verifiedAt: isVerified ? new Date() : existingRecord.verifiedAt,
                    };
                    createdVerification = await tx.FLT_Jobsheet_Tool.update({
                        where: { id: existingRecord.id },
                        data: updateData,
                    });
                } else {
                    const jobsheetToolData = {
                        jobSheetId,
                        itemId: item.itemId,
                        quantity,
                        issueQty,
                        isVerified,
                        verificationStatus,
                        verifiedAt: isVerified ? new Date() : null,
                    };
                    if (hasVehicleIdInJobsheetToolModel()) {
                        jobsheetToolData.vehicleId = vehicleId;
                    }
                    createdVerification = await tx.FLT_Jobsheet_Tool.create({
                        data: jobsheetToolData,
                    });
                }

                // Match FLT_Vehicle_Tool directly by vehicleId and itemId
                const matchingTool = await tx.FLT_Vehicle_Tool.findFirst({
                    where: {
                        vehicleId,
                        itemId: item.itemId,
                    },
                    orderBy: { createdAt: "desc" },
                });

                let toolStatus = "Active";
                const statusLower = String(verificationStatus || "").toLowerCase();
                if (statusLower === "missing") toolStatus = "Missing";
                else if (statusLower === "damaged") toolStatus = "Damaged";
                else if (statusLower === "replaced") toolStatus = "Replaced";
                else if (statusLower === "present" || statusLower === "active") toolStatus = "Active";
                else toolStatus = verificationStatus;

                if (matchingTool && isVerified) {
                    await tx.FLT_Vehicle_Tool.update({
                        where: { id: matchingTool.id },
                        data: {
                            status: toolStatus,
                            updateAt: new Date(),
                            updateBy: user?.name,
                        },
                    });
                }

                if (isVerified) {
                    const historyData = {
                        vehicleToolId: matchingTool?.id || null,
                        jobSheetId,
                        vehicleId,
                        itemId: item.itemId,
                        quantity,
                        issueQty,
                        isVerified: true,
                        verificationStatus,
                        verifiedById: user?.id || null,
                        verifiedBy: user?.name || null,
                        verifiedAt: new Date(),
                        clientId: clientId || user?.clientId,
                        companyId: companyId || user?.companyId || null,
                        createdBy: user?.name || null,
                        createdById: user?.id || null,
                        createdByRole: user?.role || null,
                    };
                    await tx.FLT_Tool_Verification_History.create({
                        data: historyData,
                    });
                }

                verifiedResults.push(createdVerification);
            }

            return {
                message: "Tool verification recorded successfully",
                data: verifiedResults,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "VehicleTool", "verifyTools");
    }
};

vehicleToolService.getVerificationHistory = async (filters, user) => {
    try {
        const result = await vehicleToolRepository.findVerificationHistory(prisma, {
            ...filters,
            clientId: filters.clientId || user?.clientId,
            companyId: filters.companyId || user?.companyId,
        });

        return {
            message: "Tool verification history fetched successfully",
            data: result,
        };
    } catch (err) {
        throw commonErrorHandler(err, "VehicleTool", "getVerificationHistory");
    }
};

module.exports = vehicleToolService;
