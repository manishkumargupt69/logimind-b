const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

const vehicleToolRepository = {};

const getVehicleToolModel = (tx) => {
    const client = tx || prisma;
    const model = client.FLT_Vehicle_Tool || client.fLT_Vehicle_Tool;
    if (!model) {
        throw AppError.internal("FLT_Vehicle_Tool model is not generated in Prisma Client. Please run `npm run prisma:generate`.");
    }
    return model;
};

const getVerificationHistoryModel = (tx) => {
    const client = tx || prisma;
    const model = client.FLT_Tool_Verification_History || client.fLT_Tool_Verification_History;
    if (!model) {
        throw AppError.internal("FLT_Tool_Verification_History model is not generated in Prisma Client. Please run `npm run prisma:generate`.");
    }
    return model;
};

vehicleToolRepository.findVehicleToolById = (tx, id) => {
    const model = getVehicleToolModel(tx);
    return model.findUnique({
        where: { id },
        include: {
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                    nameCode: true,
                    uom: true,
                    partModel: true,
                },
            },
            itemGroup: {
                select: {
                    id: true,
                    itemGroupCode: true,
                    itemGroupName: true,
                    nameCode: true,
                },
            },
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupCode: true,
                    itemSubGroupName: true,
                    nameCode: true,
                },
            },
            vehicle: {
                select: {
                    id: true,
                    vehicleNumber: true,
                },
            },
            materialRequest: {
                select: {
                    id: true,
                    mrNumber: true,
                },
            },
        },
    });
};

vehicleToolRepository.createVehicleTool = (tx, data) => {
    const model = getVehicleToolModel(tx);
    return model.create({
        data,
    });
};

vehicleToolRepository.updateVehicleTool = (tx, id, data) => {
    const model = getVehicleToolModel(tx);
    return model.update({
        where: { id },
        data,
    });
};

const hasVerificationsRelationInVehicleTool = () => {
    try {
        const { Prisma } = require("@prisma/client");
        const model = Prisma?.dmmf?.datamodel?.models?.find((m) => m.name === "FLT_Vehicle_Tool");
        return Boolean(model?.fields?.some((f) => f.name === "verifications"));
    } catch {
        return false;
    }
};

const verificationHistorySelect = {
    id: true,
    jobSheetId: true,
    verificationStatus: true,
    isVerified: true,
    verifiedBy: true,
    verifiedById: true,
    verifiedAt: true,
    remarks: true,
    quantity: true,
    issueQty: true,
};

vehicleToolRepository.findActiveToolsByVehicle = (tx, { vehicleId, clientId, companyId }) => {
    const model = getVehicleToolModel(tx);
    return model.findMany({
        where: {
            vehicleId,
            status: "Active",
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        include: {
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                    nameCode: true,
                    uom: true,
                    partModel: true,
                },
            },
            itemGroup: {
                select: {
                    id: true,
                    itemGroupCode: true,
                    itemGroupName: true,
                    nameCode: true,
                },
            },
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupCode: true,
                    itemSubGroupName: true,
                    nameCode: true,
                },
            },
            materialRequest: {
                select: {
                    id: true,
                    mrNumber: true,
                },
            },
            ...(hasVerificationsRelationInVehicleTool()
                ? {
                    verifications: {
                        orderBy: { verifiedAt: "desc" },
                        take: 1,
                        select: {
                            id: true,
                            jobSheetId: true,
                            verificationStatus: true,
                            isVerified: true,
                            verifiedAt: true,
                            remarks: true,
                        },
                    },
                }
                : {}),
            verificationHistories: {
                orderBy: { verifiedAt: "desc" },
                take: 1,
                select: verificationHistorySelect,
            },
        },
        orderBy: { createdAt: "desc" },
    });
};

vehicleToolRepository.findToolsByVehicle = (tx, { vehicleId, status, clientId, companyId }) => {
    const model = getVehicleToolModel(tx);
    return model.findMany({
        where: {
            vehicleId,
            ...(status ? { status } : {}),
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        include: {
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                    nameCode: true,
                    uom: true,
                    partModel: true,
                },
            },
            itemGroup: {
                select: {
                    id: true,
                    itemGroupCode: true,
                    itemGroupName: true,
                    nameCode: true,
                },
            },
            itemSubGroup: {
                select: {
                    id: true,
                    itemSubGroupCode: true,
                    itemSubGroupName: true,
                    nameCode: true,
                },
            },
            vehicle: {
                select: {
                    id: true,
                    vehicleNumber: true,
                },
            },
            materialRequest: {
                select: {
                    id: true,
                    mrNumber: true,
                },
            },
            ...(hasVerificationsRelationInVehicleTool()
                ? {
                    verifications: {
                        orderBy: { verifiedAt: "desc" },
                        take: 1,
                        select: {
                            id: true,
                            jobSheetId: true,
                            verificationStatus: true,
                            isVerified: true,
                            verifiedAt: true,
                            remarks: true,
                        },
                    },
                }
                : {}),
            verificationHistories: {
                orderBy: { verifiedAt: "desc" },
                take: 1,
                select: verificationHistorySelect,
            },
        },
        orderBy: { createdAt: "desc" },
    });
};

vehicleToolRepository.createToolVerification = (tx, data) => {
    const model = getVerificationHistoryModel(tx);
    return model.create({
        data,
    });
};

vehicleToolRepository.findVerificationHistory = async (tx, {
    vehicleId,
    vehicleToolId,
    itemId,
    jobSheetId,
    verificationStatus,
    dateFrom,
    dateTo,
    clientId,
    companyId,
    page = 1,
    limit = 50,
}) => {
    const client = tx || prisma;
    const skip = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));
    const take = Math.max(1, Number(limit));

    const where = {
        ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        ...(vehicleId ? { vehicleId } : {}),
        ...(vehicleToolId ? { vehicleToolId } : {}),
        ...(itemId ? { itemId } : {}),
        ...(jobSheetId ? { jobSheetId } : {}),
        ...(verificationStatus ? { verificationStatus } : {}),
        ...(dateFrom || dateTo
            ? {
                verifiedAt: {
                    ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
                    ...(dateTo ? { lte: new Date(dateTo) } : {}),
                },
            }
            : {}),
    };

    const model = getVerificationHistoryModel(tx);

    const [total, records] = await Promise.all([
        model.count({ where }),
        model.findMany({
            where,
            skip,
            take,
            orderBy: { verifiedAt: "desc" },
            include: {
                item: {
                    select: {
                        id: true,
                        itemCode: true,
                        itemName: true,
                        nameCode: true,
                        uom: true,
                    },
                },
                vehicle: {
                    select: {
                        id: true,
                        vehicleNumber: true,
                    },
                },
                jobSheet: {
                    select: {
                        id: true,
                        jobSheetNumber: true,
                        vehicleInDate: true,
                    },
                },
                vehicleTool: {
                    select: {
                        id: true,
                        serialNo: true,
                        status: true,
                        quantity: true,
                        materialRequest: {
                            select: {
                                id: true,
                                mrNumber: true,
                            },
                        },
                    },
                },
            },
        }),
    ]);

    return {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / take),
        records,
    };
};

module.exports = vehicleToolRepository;
