const prisma = require("../../../../shared/prisma/prisma");
const { getModelFieldNames } = require("../../../../shared/helpers/dmmfHelper");

const fleetDashboardRepository = {};

// Cached flag to avoid repeating dmmf reflection on every request
let _hasDriverDeletedField = null;
async function checkDriverDeletedField() {
    if (_hasDriverDeletedField !== null) return _hasDriverDeletedField;
    try {
        const fields = await getModelFieldNames("MST_FLT_Driver");
        _hasDriverDeletedField = fields.includes("deleted");
    } catch {
        _hasDriverDeletedField = false;
    }
    return _hasDriverDeletedField;
}

/**
 * Fetch active vehicles with segment, GPS device mapping and company details
 */
fleetDashboardRepository.fetchVehiclesWithMeta = async ({ clientId, companyId, segmentId }) => {
    return prisma.MST_FLT_Vehicle.findMany({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            ...(segmentId ? { segmentId } : {}),
        },
        select: {
            id: true,
            vehicleNumber: true,
            segmentId: true,
            segment: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            gpsDevices: {
                where: { isActive: true },
                select: {
                    id: true,
                    imeiNumber: true,
                    vendorId: true,
                    vendor: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                },
            },
        },
    });
};

/**
 * Fetch documents for the specified vehicles with valid expiryDate
 * If vehicleIds is provided, filters by vehicleId IN (...).
 * If vehicleIds is omitted/null, queries all fleet vehicle documents for the client.
 */
fleetDashboardRepository.fetchVehicleDocuments = async ({ clientId, vehicleIds = null }) => {
    if (vehicleIds && !vehicleIds.length) {
        return [];
    }

    const where = {
        clientId,
        expiryDate: { not: null },
    };

    if (vehicleIds && vehicleIds.length) {
        where.vehicleId = { in: vehicleIds };
    } else {
        where.vehicleId = { not: null };
    }

    return prisma.MST_GBL_Document.findMany({
        where,
        select: {
            id: true,
            vehicleId: true,
            documentType: true,
            documentNumber: true,
            expiryDate: true,
            issueDate: true,
        },
    });
};

/**
 * Fetch insurance records for the specified vehicles with valid validUpto
 */
fleetDashboardRepository.fetchVehicleInsurances = async ({ vehicleIds = null }) => {
    if (vehicleIds && !vehicleIds.length) {
        return [];
    }

    const where = {
        validUpto: { not: null },
    };

    if (vehicleIds && vehicleIds.length) {
        where.vehicleMasterId = { in: vehicleIds };
    } else {
        where.vehicleMasterId = { not: null };
    }

    return prisma.MST_FLT_Vehicle_Insurance.findMany({
        where,
        select: {
            id: true,
            vehicleMasterId: true,
            policyNumber: true,
            validFrom: true,
            validUpto: true,
            insuranceVendor: {
                select: {
                    name: true,
                },
            },
        },
    });
};

/**
 * Fetch GPS live status records for specified vehicles
 */
fleetDashboardRepository.fetchVehicleGpsStatuses = async ({ clientId, vehicleIds = null }) => {
    if (vehicleIds && !vehicleIds.length) {
        return [];
    }

    const where = {
        clientId,
    };

    if (vehicleIds && vehicleIds.length) {
        where.vehicleId = { in: vehicleIds };
    }

    return prisma.GPS_Vehicle_Current_Status.findMany({
        where,
        select: {
            id: true,
            vehicleId: true,
            vehicleNumber: true,
            gpsProvider: true,
            gpsStatus: true,
            speed: true,
            trackingTime: true,
            updatedAt: true,
        },
    });
};

/**
 * Fetch vehicles with segment and status for performance dashboard
 */
fleetDashboardRepository.fetchVehiclesWithStatus = async ({ clientId, companyId, segmentId }) => {
    return prisma.MST_FLT_Vehicle.findMany({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            ...(segmentId ? { segmentId } : {}),
        },
        select: {
            id: true,
            vehicleNumber: true,
            segmentId: true,
            segment: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            vehicleStatusId: true,
            vehicleStatus: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
        },
    });
};

/**
 * Fetch live vehicle status rows from GPS_Vehicle_Current_Status
 */
fleetDashboardRepository.fetchVehicleLiveStatusList = async ({ clientId, vehicleIds = null }) => {
    if (vehicleIds && !vehicleIds.length) return [];

    const where = {
        clientId,
    };
    if (vehicleIds && vehicleIds.length) {
        where.vehicleId = { in: vehicleIds };
    }

    return prisma.GPS_Vehicle_Current_Status.findMany({
        where,
        select: {
            vehicleId: true,
            vehicleNumber: true,
            vehicleStatus: true,
            gpsStatus: true,
            speed: true,
            tripId: true,
            tripStatus: true,
        },
    });
};

/**
 * Fetch trips for vehicles in given date range for Loaded vs Empty KM analysis
 */
fleetDashboardRepository.fetchTripsForDateRange = async ({ clientId, companyId, vehicleIds = null, startDate, endDate }) => {
    if (vehicleIds && !vehicleIds.length) return [];

    const where = {
        clientId,
        isCancelled: false,
        ...(companyId ? { companyId } : {}),
        OR: [
            {
                startDate: {
                    gte: startDate,
                    lte: endDate,
                },
            },
            {
                startDate: null,
                createdAt: {
                    gte: startDate,
                    lte: endDate,
                },
            },
        ],
    };

    if (vehicleIds && vehicleIds.length) {
        where.vehicleId = { in: vehicleIds };
    }

    return prisma.OPS_PE_TRIP_HEADER.findMany({
        where,
        select: {
            id: true,
            vehicleId: true,
            vehicleNumber: true,
            loadStatus: true,
            routeKm: true,
            startDate: true,
            createdAt: true,
        },
    });
};

/**
 * Fetch daily kilometer entries for vehicles in date range
 */
fleetDashboardRepository.fetchDailyKilometersForDateRange = async ({ clientId, companyId, vehicleIds = null, startDate, endDate }) => {
    if (vehicleIds && !vehicleIds.length) return [];

    const where = {
        clientId,
        ...(companyId ? { companyId } : {}),
        date: {
            gte: startDate,
            lte: endDate,
        },
    };

    if (vehicleIds && vehicleIds.length) {
        where.vehicleId = { in: vehicleIds };
    }

    return prisma.FLT_Vehicle_Daily_Kilometer.findMany({
        where,
        select: {
            id: true,
            vehicleId: true,
            vehicleNumber: true,
            date: true,
            runKilometer: true,
        },
    });
};

/**
 * Fetch drivers with status and guarantor details for Driver Dashboard
 */
fleetDashboardRepository.fetchDriversWithStatusAndGuarantor = async ({ clientId, companyId, driverId }) => {
    const hasDeleted = await checkDriverDeletedField();

    return prisma.MST_FLT_Driver.findMany({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            ...(driverId ? { id: driverId } : {}),
        },
        select: {
            id: true,
            name: true,
            code: true,
            mobile: true,
            licenseNumber: true,
            licenseValidTill: true,
            statusId: true,
            status: {
                select: {
                    id: true,
                    codeValue: true,
                    description: true,
                },
            },
            guarantorName: true,
            guarantorCode: true,
            guarantorMobile: true,
            guarantorAddress: true,
            guarantorVerificationStatus: true,
            guarantorApprovedAt: true,
            guarantorRejectedAt: true,
            guarantorRemarks: true,
            lastWorkingDay: true,
            ...(hasDeleted ? { deleted: true } : {}),
        },
    });
};

/**
 * Fetch trips for drivers in given date range for Driver Performance (Empty vs Loaded KM)
 * When driverId is given, filters specifically by that driver (and driverCode if known).
 * When driverId is not given, queries all non-cancelled trips in date range using standard B-Tree index scan.
 */
fleetDashboardRepository.fetchDriverTripsForDateRange = async ({
    clientId,
    companyId,
    driverId = null,
    driverCode = null,
    startDate,
    endDate,
}) => {
    const where = {
        clientId,
        isCancelled: false,
        ...(companyId ? { companyId } : {}),
        OR: [
            {
                startDate: {
                    gte: startDate,
                    lte: endDate,
                },
            },
            {
                startDate: null,
                createdAt: {
                    gte: startDate,
                    lte: endDate,
                },
            },
        ],
    };

    if (driverId) {
        const driverFilters = [{ driverId }];
        if (driverCode) {
            driverFilters.push({ driverCode });
        }
        where.AND = [{ OR: driverFilters }];
    }

    return prisma.OPS_PE_TRIP_HEADER.findMany({
        where,
        select: {
            id: true,
            driverId: true,
            driverCode: true,
            driverName: true,
            vehicleId: true,
            vehicleNumber: true,
            loadStatus: true,
            routeKm: true,
            startDate: true,
            createdAt: true,
        },
    });
};

/**
 * Fetch JobSheets for Jobsheet Dashboard Summary
 */
fleetDashboardRepository.fetchJobSheetsForSummary = async ({
    clientId,
    companyId = null,
    locationId = null,
    vehicleId = null,
    startDate = null,
    endDate = null,
}) => {
    const where = {
        clientId,
        ...(companyId ? { companyId } : {}),
        ...(locationId ? { locationId } : {}),
        ...(vehicleId ? { vehicleId } : {}),
        status: {
            codeValue: { not: "Cancelled" },
        },
        ...(startDate && endDate ? {
            OR: [
                { vehicleInDate: { gte: startDate, lte: endDate } },
                { createdAt: { gte: startDate, lte: endDate } },
            ],
        } : {}),
    };

    return prisma.FLT_JobSheet_Header.findMany({
        where,
        select: {
            id: true,
            jobSheetNumber: true,
            vehicleId: true,
            vehicleNumber: true,
            locationId: true,
            locationName: true,
            workshopType: true,
            vehicleInDate: true,
            vehicleOutDate: true,
            expectedCompletionDate: true,
            actualCompletionDate: true,
            kmReading: true,
            createdAt: true,
            status: {
                select: { id: true, codeValue: true, description: true },
            },
            type: {
                select: { id: true, codeValue: true, description: true },
            },
            location: {
                select: { id: true, branchName: true, branchCode: true },
            },
        },
        orderBy: { vehicleInDate: "desc" },
    });
};

/**
 * Fetch materials consumed/issued for JobSheets
 */
fleetDashboardRepository.fetchMaterialConsumptionForJobSheets = async ({
    clientId,
    companyId = null,
    locationId = null,
    vehicleId = null,
    startDate = null,
    endDate = null,
}) => {
    const where = {
        clientId,
        ...(companyId ? { companyId } : {}),
        jobSheet: {
            status: {
                codeValue: { not: "Cancelled" },
            },
            ...(locationId ? { locationId } : {}),
            ...(vehicleId ? { vehicleId } : {}),
            ...(startDate && endDate ? {
                OR: [
                    { vehicleInDate: { gte: startDate, lte: endDate } },
                    { createdAt: { gte: startDate, lte: endDate } },
                ],
            } : {}),
        },
        OR: [
            { consumedQty: { gt: 0 } },
            { issuedQty: { gt: 0 } },
        ],
    };

    return prisma.FLT_Material_Against_Jobsheet.findMany({
        where,
        select: {
            id: true,
            jobSheetId: true,
            itemId: true,
            requiredQty: true,
            issuedQty: true,
            consumedQty: true,
            totalAmount: true,
            item: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                    uom: true,
                },
            },
            itemGroup: {
                select: { id: true, itemGroupName: true },
            },
            jobSheet: {
                select: {
                    id: true,
                    jobSheetNumber: true,
                    vehicleNumber: true,
                },
            },
        },
    });
};

/**
 * Fetch work items assigned to JobSheets
 */
fleetDashboardRepository.fetchWorkItemsForJobSheets = async ({
    clientId,
    companyId = null,
    locationId = null,
    vehicleId = null,
    startDate = null,
    endDate = null,
}) => {
    const where = {
        jobSheet: {
            clientId,
            ...(companyId ? { companyId } : {}),
            status: {
                codeValue: { not: "Cancelled" },
            },
            ...(locationId ? { locationId } : {}),
            ...(vehicleId ? { vehicleId } : {}),
            ...(startDate && endDate ? {
                OR: [
                    { vehicleInDate: { gte: startDate, lte: endDate } },
                    { createdAt: { gte: startDate, lte: endDate } },
                ],
            } : {}),
        },
        isRemoved: false,
    };

    return prisma.FLT_Jobsheet_Preventive_Maintenance.findMany({
        where,
        select: {
            id: true,
            jobSheetId: true,
            workItemId: true,
            workGroupId: true,
            workStatus: true,
            dueDate: true,
            dueKm: true,
            workItem: {
                select: {
                    id: true,
                    itemCode: true,
                    itemName: true,
                },
            },
            workGroup: {
                select: {
                    id: true,
                    itemSubGroupName: true,
                },
            },
            jobSheet: {
                select: {
                    id: true,
                    jobSheetNumber: true,
                    vehicleNumber: true,
                },
            },
        },
    });
};

/**
 * Fetch vehicles, active PM schedules, open jobsheets, and last completed work items for PM overdue calculation
 */
fleetDashboardRepository.fetchVehiclesAndPMSchedules = async ({
    clientId,
    companyId = null,
    locationId = null,
    vehicleId = null,
}) => {
    // 1. Fetch targeted vehicles
    const vehicles = await prisma.MST_FLT_Vehicle.findMany({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            ...(locationId ? { fleetTraffic: { branchId: locationId } } : {}),
            ...(vehicleId ? { id: vehicleId } : {}),
        },
        select: {
            id: true,
            vehicleNumber: true,
            makeId: true,
            modelId: true,
            initialKm: true,
            initialKmDate: true,
            totalKilometer: true,
            totalKilometerDate: true,
            registrationDate: true,
            model: {
                select: { id: true, modelName: true },
            },
            make: {
                select: { id: true, name: true },
            },
            vehicleStatus: {
                select: { id: true, codeValue: true },
            },
        },
    });

    if (!vehicles.length) {
        return { vehicles: [], pmSchedules: [], openJobSheets: [], lastCompletedWorks: [] };
    }

    const vehicleIds = vehicles.map((v) => v.id);
    const makeIds = Array.from(new Set(vehicles.map((v) => v.makeId).filter(Boolean)));

    // 2. Fetch PM schedules, open jobsheets, and distinct last completed works only for targeted vehicles
    const [pmSchedules, openJobSheets, lastCompletedWorks] = await Promise.all([
        prisma.MST_FLT_PM_Schedule_Header.findMany({
            where: {
                clientId,
                deleted: false,
                ...(companyId ? { companyId } : {}),
                ...(makeIds.length ? { makeId: { in: makeIds } } : {}),
            },
            include: {
                details: {
                    include: {
                        workItem: {
                            select: { id: true, itemCode: true, itemName: true },
                        },
                        workGroup: {
                            select: { id: true, itemSubGroupName: true },
                        },
                    },
                },
            },
        }),
        prisma.FLT_JobSheet_Header.findMany({
            where: {
                clientId,
                vehicleId: { in: vehicleIds },
                ...(companyId ? { companyId } : {}),
                status: {
                    codeValue: { notIn: ["Operationally Closed", "Cancelled"] },
                },
            },
            select: {
                id: true,
                jobSheetNumber: true,
                vehicleId: true,
                status: { select: { codeValue: true } },
            },
        }),
        prisma.FLT_WorkItem_Against_Jobsheet.findMany({
            where: {
                vehicleId: { in: vehicleIds },
            },
            distinct: ["vehicleId", "workItemId"],
            orderBy: { currentDate: "desc" },
            select: {
                vehicleId: true,
                workItemId: true,
                currentDate: true,
                kmReading: true,
            },
        }),
    ]);

    return { vehicles, pmSchedules, openJobSheets, lastCompletedWorks };
};

module.exports = fleetDashboardRepository;
