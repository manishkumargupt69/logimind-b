const prisma = require("../../../../shared/prisma/prisma");

const findPrefixType = (tx) => tx.MST_GBL_GeneralCode.findFirst({
    where: {
        codeType: "DocumentType",
        codeValue: "JobSheet",
    },
    select: { id: true, codeValue: true },
});

const findMechanicStatusId = (tx) => tx.MST_GBL_GeneralCode.findFirst({
    where: {
        codeType: "JSMechanicsStatus",
        codeValue: "Pending",
    },
    select: { id: true, codeValue: true },
});


const findJobSheetById = (tx, id) => tx.FLT_JobSheet_Header.findUnique({
    where: { id },
    include: {
        status: { select: { id: true, codeValue: true } },
        attachments: true,
        driverComplaints: {
            include: {
                workGroup: { select: { id: true, itemSubGroupName: true } }
            },
            orderBy: { lineNo: "asc" },
        },
        preventiveMaintenances: {
            include: {
                workGroup: { select: { id: true, itemSubGroupName: true } },
                workItem: { select: { id: true, itemCode: true, itemName: true, nameCode: true, uom: true } },
                scheduleDetail: { select: { id: true, everyRunKm: true, periodDays: true } },
                mechanics: {
                    where: { status: { codeValue: { notIn: ["Removed"] } } },
                    include: {
                        status: { select: { id: true, codeValue: true } },
                        workSubGroup: { select: { id: true, itemSubGroupName: true } },
                    },
                },
            },
            orderBy: { lineNo: "asc" },
        },
        deletedPreventiveMaintenances: {
            include: {
                workGroup: { select: { id: true, itemSubGroupName: true } },
                workItem: { select: { id: true, itemCode: true, itemName: true, nameCode: true, uom: true } },
                scheduleDetail: { select: { id: true, everyRunKm: true, periodDays: true } }
            },
            orderBy: { lineNo: "asc" },
        },
        materialRequirements: {
            include: {
                itemGroup: { select: { id: true, itemGroupCode: true, itemGroupName: true, nameCode: true } },
                itemSubGroup: { select: { id: true, itemSubGroupCode: true, itemSubGroupName: true, nameCode: true } },
                item: { select: { id: true, itemCode: true, itemName: true, nameCode: true, uom: true, partModel: true } },
                materialRequest: { select: { id: true, mrNumber: true } },
            },
            orderBy: { lineNo: "asc" },
        },
        tools: {
            include: {
                item: { select: { id: true, itemCode: true, itemName: true, nameCode: true, uom: true } },
                itemGroup: { select: { id: true, itemGroupCode: true, itemGroupName: true, nameCode: true } },
                itemSubGroup: { select: { id: true, itemSubGroupCode: true, itemSubGroupName: true, nameCode: true } },
            },
            orderBy: { verifiedAt: "asc" },
        },
    },
});

const createJobSheet = (tx, data) => tx.FLT_JobSheet_Header.create({
    data
});

const updateJobSheet = (tx, id, data) => tx.FLT_JobSheet_Header.update({
    where: { id },
    data
});

const findJobSheetForClose = (tx, jobSheetId) =>
    tx.FLT_JobSheet_Header.findUnique({
        where: { id: jobSheetId },
        select: {
            id: true,
            jobSheetNumber: true,
            vehicleId: true,
            vehicleNumber: true,
            kmReading: true,
            clientId: true,
            companyId: true,
            statusId: true,
            status: { select: { id: true, codeValue: true } },
            mechanics: {
                select: {
                    id: true,
                    statusId: true,
                    status: { select: { id: true, codeValue: true } },
                },
            },
        },
    });

const findJobSheetStatusByCode = (tx, codeValue) =>
    tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "JobSheetStatus",
            codeValue,
        },
        select: { id: true, codeValue: true },
    });

const findMaterialAgainstJobSheet = (tx, jobSheetId, materialRequestId) =>
    tx.FLT_Material_Against_Jobsheet.findFirst({
        where: {
            jobSheetId,
            materialRequestId,
        },
    });

const updateMaterialAgainstJobSheet = (tx, id, data) =>
    tx.FLT_Material_Against_Jobsheet.update({
        where: { id },
        data,
    });

const updateClosedJobSheet = (tx, jobSheetId, data) =>
    tx.FLT_JobSheet_Header.update({
        where: {
            id: jobSheetId,
        },
        data,
    });

const findVehicleAvailableStatus = (tx) =>
    tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "VehicleStatus",
            codeValue: "Available",
            deleted: false,
        },
        select: {
            id: true,
            codeValue: true,
        },
    });

const findVehicleForClose = (tx, vehicleId) =>
    tx.MST_FLT_Vehicle.findUnique({
        where: {
            id: vehicleId,
        },
        select: {
            vehicleStatus: {
                select: {
                    codeValue: true,
                },
            },
        },
    });

const updateVehicleStatus = (tx, vehicleId, statusId) =>
    tx.MST_FLT_Vehicle.update({
        where: {
            id: vehicleId,
        },
        data: {
            vehicleStatusId: statusId,
        },
    });

const findClosedJobSheet = (tx, jobSheetId) =>
    tx.FLT_JobSheet_Header.findUnique({
        where: {
            id: jobSheetId,
        },
        select: {
            id: true,
            jobSheetNumber: true,
            vehicleId: true,
            statusId: true,
            locationId: true,
            storeId: true,
            companyId: true,
            clientId: true,
        },
    });

const findMaterialAgainstJobSheetById = (tx, id) =>
    tx.FLT_Material_Against_Jobsheet.findUnique({
        where: { id },
        include: {
            jobSheet: {
                select: {
                    id: true,
                    jobSheetNumber: true,
                    locationId: true,
                    storeId: true,
                    companyId: true,
                    clientId: true,
                    createdById: true,
                    createdBy: true,
                    createdByRole: true,
                },
            },
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    uom: true,
                    inWardUnit: true,
                    outWardUnit: true,
                },
            },
            materialRequest: {
                select: {
                    id: true,
                    uom: true,
                    mrDetailId: true,
                    materialRequestId: true,
                },
            },
        },
    });

const findAvailableLots = (tx, itemId, storeId, locationId, stockStatusId, inventoryStatusId) =>
    tx.INV_OnHand_Lot.findMany({
        where: {
            itemId,
            storeId,
            locationId,
            stockStatusId,
            ...(inventoryStatusId ? { inventoryStatusId } : {}),
            qty: { gt: 0 },
        },
        orderBy: { createdAt: "asc" },
        include: {
            onHandInventory: {
                select: { uom: true },
            },
            onHandInventorySerials: {
                where: {
                    stockStatusId,
                    ...(inventoryStatusId ? { inventoryStatusId } : {}),
                },
                select: {
                    id:       true,
                    serialNo: true,
                },
            },
        },
    });

const updateLot = (tx, id, qty, totalValue) =>
    tx.INV_OnHand_Lot.update({
        where: { id },
        data: {
            qty,
            totalValue,
        },
    });

const updateMaterialRequirement = (tx, id, data) =>
    tx.FLT_Jobsheet_Material_Requirement.update({
        where: { id },
        data,
    });

const createMaterialIssueHistory = (tx, data) =>
    tx.FLT_JS_Material_Issue_History.createMany({
        data,
    });

const createMaterialIssueLotDetails = (tx, data) =>
    tx.FLT_Material_Issue_Lot_Details.createMany({
        data,
    });

const calculateFIFOAmount = (lots, requiredQty) => {

    let remainingQty = Number(requiredQty);
    let totalAmount = 0;
    const allocations = [];

    for (const lot of lots) {

        if (remainingQty <= 0) break;

        const issuedQty = Math.min(
            remainingQty,
            Number(lot.qty)
        );

        const amount = issuedQty * Number(lot.rate);

        allocations.push({
            lot,
            issuedQty,
            amount,
        });

        totalAmount += amount;
        remainingQty -= issuedQty;
    }

    return {
        totalAmount,
        remainingQty,
        allocations,
    };
};

const calculateEstimatedMaterialCost = async (
    tx,
    itemId,
    storeId,
    requiredQty
) => {

    const item = await tx.MST_INV_Item.findUnique({
        where: { id: itemId },
        select: { id: true, serialNumber: true },
    });

    let lots;

    if (item?.serialNumber) {
        // ── Serialized item — lot.qty pe trust mat karo, actual "Available" serials count karo ──
        const rawLots = await tx.INV_OnHand_Lot.findMany({
            where: {
                itemId,
                storeId,
            },
            orderBy: {
                createdAt: "asc",
            },
            select: {
                id: true,
                rate: true,
                lotNo: true,
                onHandInventorySerials: {
                    where: {
                        stockStatus: { status: "Available" },
                    },
                    select: { id: true },
                },
            },
        });

        lots = rawLots
            .map((lot) => ({
                id: lot.id,
                lotNo: lot.lotNo,
                rate: lot.rate,
                qty: lot.onHandInventorySerials.length,
            }))
            .filter((lot) => lot.qty > 0);

    } else {
        // ── Non-serialized item — jaisa pehle tha ──
        lots = await tx.INV_OnHand_Lot.findMany({
            where: {
                itemId,
                storeId,
                qty: {
                    gt: 0,
                },
            },
            orderBy: {
                createdAt: "asc",
            },
            select: {
                id: true,
                qty: true,
                rate: true,
                lotNo: true,
            },
        });
    }

    if (!lots.length) {
        return 0;
    }

    const result = calculateFIFOAmount(
        lots,
        requiredQty
    );

    return result.totalAmount;
};

const findMechanicDashboardData = async ({ clientId, companyId, workGroupId, mechanicTypeId }) => {
    const mechanicWhere = {
        deleted: false,
        isActive: true,
        ...(clientId ? { clientId: Number(clientId) } : {}),
        ...(companyId ? { companyId } : {}),
        ...(workGroupId ? { workGroupId } : {}),
        ...(mechanicTypeId ? { mechanicTypeId } : {}),
    };

    const mechanics = await prisma.MST_FLT_Mechanic_Master.findMany({
        where: mechanicWhere,
        select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            mechanicTypeId: true,
            workGroupId: true,
            mechanicType: { select: { id: true, codeValue: true, description: true } },
            employee: {
                select: {
                    id: true,
                    employeeCode: true,
                    baseLocationId: true,
                    baseLocation: {
                        select: {
                            id: true,
                            branchName: true,
                            branchCode: true,
                        },
                    },
                },
            },
        },
        orderBy: { name: 'asc' },
    });

    if (!mechanics.length) {
        return { mechanics: [], activeAssignments: [] };
    }

    // Load work groups separately to avoid Prisma 'Inconsistent query result' on nullable/orphaned workGroupId in DB
    const workGroupIds = [...new Set(mechanics.map((m) => m.workGroupId).filter(Boolean))];
    const workGroupMap = new Map();

    if (workGroupIds.length) {
        try {
            const itemWorkGroups = await prisma.MST_FLT_Item_Work_Group.findMany({
                where: { id: { in: workGroupIds } },
                select: {
                    id: true,
                    itemWorkGroupId: true,
                    itemWorkGroupName: true,
                    description: true,
                    itemWorkGroup: {
                        select: {
                            id: true,
                            codeValue: true,
                            description: true,
                        },
                    },
                },
            });

            for (const wg of itemWorkGroups) {
                workGroupMap.set(wg.id, {
                    id: wg.id,
                    itemWorkGroupId: wg.itemWorkGroupId,
                    itemWorkGroupName: wg.itemWorkGroupName,
                    description: wg.description,
                    itemGroupName: wg.itemWorkGroupName,
                    itemGroupCode: wg.itemWorkGroup?.codeValue || null,
                });
            }
        } catch (err) {
            // Non-blocking fallback
        }

        // Fallback for any legacy IDs that might be in MST_INV_Item_Group
        const unresolvedIds = workGroupIds.filter((id) => !workGroupMap.has(id));
        if (unresolvedIds.length) {
            try {
                const invGroups = await prisma.MST_INV_Item_Group.findMany({
                    where: { id: { in: unresolvedIds } },
                    select: {
                        id: true,
                        itemGroupCode: true,
                        itemGroupName: true,
                        description: true,
                    },
                });

                for (const ig of invGroups) {
                    workGroupMap.set(ig.id, {
                        id: ig.id,
                        itemWorkGroupId: ig.id,
                        itemWorkGroupName: ig.itemGroupName,
                        description: ig.description,
                        itemGroupName: ig.itemGroupName,
                        itemGroupCode: ig.itemGroupCode,
                    });
                }
            } catch (err) {
                // Non-blocking fallback
            }
        }
    }

    // Attach resolved workGroup object to each mechanic
    for (const m of mechanics) {
        m.workGroup = (m.workGroupId && workGroupMap.get(m.workGroupId)) || null;
    }

    const mechanicIds = mechanics.map((m) => m.id);

    const activeAssignments = await prisma.FLT_Mechanics_Assigned_To_Jobsheet.findMany({
        where: {
            mechanicId: { in: mechanicIds },
            status: {
                codeValue: { in: ['Pending', 'Started', 'Resumed', 'OnHold'] },
            },
            jobSheet: {
                status: { codeValue: { notIn: ['Cancelled', 'Closed'] } },
                actualCompletionDate: null,
                ...(clientId ? { clientId: Number(clientId) } : {}),
                ...(companyId ? { companyId } : {}),
            },
            NOT: {
                preventiveMaintenace: { isRemoved: true },
            },
        },
        select: {
            id: true,
            mechanicId: true,
            jobSheetId: true,
            startDate: true,
            holdDate: true,
            resumeDate: true,
            createdAt: true,
            status: { select: { id: true, codeValue: true, description: true } },
            workItem: { select: { id: true, itemName: true, itemCode: true } },
            jobSheet: {
                select: {
                    id: true,
                    jobSheetNumber: true,
                    vehicleNumber: true,
                    vehicleId: true,
                    locationId: true,
                    locationName: true,
                    location: {
                        select: {
                            id: true,
                            branchName: true,
                            branchCode: true,
                        },
                    },
                    status: { select: { id: true, codeValue: true } },
                    vehicleInDate: true,
                    createdAt: true,
                },
            },
        },
        orderBy: { createdAt: 'desc' },
    });

    return { mechanics, activeAssignments };
};

module.exports = {
    findPrefixType,
    findMechanicStatusId,
    findJobSheetById,
    createJobSheet,
    updateJobSheet,
    findJobSheetForClose,
    findJobSheetStatusByCode,
    findMaterialAgainstJobSheet,
    updateMaterialAgainstJobSheet,
    updateClosedJobSheet,
    findVehicleAvailableStatus,
    findVehicleForClose,
    updateVehicleStatus,
    findClosedJobSheet,
    findMaterialAgainstJobSheetById,
    findAvailableLots,
    updateLot,
    updateMaterialRequirement,
    createMaterialIssueHistory,
    createMaterialIssueLotDetails,
    calculateEstimatedMaterialCost,
    calculateFIFOAmount,
    findMechanicDashboardData,
};
