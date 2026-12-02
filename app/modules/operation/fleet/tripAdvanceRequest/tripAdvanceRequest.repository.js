const tripSelect = {
    id: true,
    tripNumber: true,
    status: {
        select: {
            codeValue: true,
        },
    },
    source: true,
    destination: true,
    loadStatus: true,
    customerId: true,
    customerName: true,
    customer: {
        select: {
            name: true,
            nameCode: true,
        },
    },
    tripSheet: {
        select: {
            fromDate: true,
            toDate: true,
            status: {
                select: {
                    codeValue: true,
                },
            },
        },
    },
};

const findVehicle = (tx, { vehicleNumber, clientId, companyId }) => tx.MST_FLT_Vehicle.findFirst({
    where: { vehicleNumber, clientId, companyId },
    include: {
        fleetTraffic: {
            select: {
                id: true,
                fleetTrafficName: true,
                fleetSupervisorId: true,
                fleetSupervisor: {
                    select: {
                        id: true,
                        fullName: true
                    },
                },
            },
        },
        drivers: {
            select: {
                id: true,
            },
        },
        currentGPSStatus: {
            select: {
                lat: true,
                lng: true,
                address: true,
                city: true,
                trackingTime: true,
            },
            orderBy: { updatedAt: "desc" },
        },
    },
});

const findCurrentTrip = (tx, { vehicleId, clientId, companyId }) => tx.OPS_PE_TRIP_HEADER.findFirst({
    where: {
        vehicleId,
        clientId,
        companyId,
        isCancelled: false,
        endDate: null,
    },
    select: tripSelect,
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
});

const findLastTrip = (tx, { vehicleId, driverId, clientId, companyId }) => tx.OPS_PE_TRIP_HEADER.findFirst({
    where: {
        vehicleId,
        clientId,
        companyId,
        isCancelled: false,
        ...(driverId ? { driverId } : { driverId: { not: null } }),
    },
    select: tripSelect,
    orderBy: [{ endDate: "desc" }, { startDate: "desc" }, { createdAt: "desc" }],
});

const findAdvanceType = (tx, { advanceTypeId, clientId }) => tx.MST_FLT_Advance_Type.findFirst({
    where: { id: advanceTypeId, clientId, deleted: false },
    select: {
        id: true,
        advanceType: { select: { id: true, codeValue: true } },
    },
});

const findAdvancePurpose = (tx, { advancePurposeId, clientId }) => tx.MST_FLT_Sub_Advance_Type.findFirst({
    where: { id: advancePurposeId, clientId, deleted: false },
    select: { id: true, subAdvType: true, budgeted: true, perDayApproveLimit: true },
});

const findGeneralCodeById = (tx, id) => tx.MST_GBL_GeneralCode.findFirst({
    where: { id, deleted: false },
    select: { id: true, codeType: true, codeValue: true },
});

const findDefaultDieselFuelType = (tx) => tx.MST_GBL_GeneralCode.findFirst({
    where: {
        codeType: { in: ["FuelType", "Fuel Type"] },
        codeValue: { in: ["HSD", "Diesel", "DIESEL"] },
        deleted: false,
        isActive: true,
    },
    select: { id: true, codeType: true, codeValue: true },
});

const findFuelVendor = (tx, { fuelVendorId, clientId, companyId }) => tx.MST_ACT_Vendor.findFirst({
    where: { id: fuelVendorId, clientId, companyId },
    select: { id: true},
});

const findLatestFuelRate = (tx, { fuelCompanyId, clientId, companyId }) => tx.MST_FLT_Daily_Fuel_Rate.findFirst({
    where: {
        clientId,
        OR: [{ companyId }, { companyId: null }],
        fuelCompanyId
    },
    orderBy: [{ Date: "desc" }, { createdAt: "desc" }],
    select: {
        id: true,
        ratePerLitre: true,
        Date: true,
        fuelTypeId: true,
        cityId: true,
    },
});

const findOpenAdvanceRequestsByDriver = (tx, { driverId, clientId, companyId, statuses }) => tx.FLT_Trip_Advance_Request.findMany({
    where: {
        driverId,
        clientId,
        companyId,
        status: { in: statuses },
    },
    select: {
        hsdLtr: true,
        advanceAmount: true,
        advanceType: {
            select: {
                advanceType: { select: { codeValue: true } },
            },
        },
    },
});

const findPrefixType = (tx) => tx.MST_GBL_GeneralCode.findFirst({
    where: {
        codeType: "DocumentType",
        codeValue: "Trip Advance Request",
    },
});

const CREATE_STRIP_FIELDS = new Set([
    'advDisbursedAmount', 'advHSDDisbursed', 'advHSDDisbursedAmount',
    'unsettledCash', 'unsettledDiesel', 'unsettledOther', 'otherGivenCash',
]);

const createTripAdvanceRequest = (tx, data) => {
    const createData = Object.fromEntries(
        Object.entries(data).filter(([key]) => !CREATE_STRIP_FIELDS.has(key))
    );
    return tx.FLT_Trip_Advance_Request.create({ data: createData });
};

const findTripAdvanceRequestById = (tx, id, scope = {}) => tx.FLT_Trip_Advance_Request.findFirst({
    where: { id },
    include: {
        advanceType: { select: { advanceType: { select: { codeValue: true } } } },
        advancePurpose: { select: { subAdvType: true } },
        status: { select: { codeValue: true } },
    },
});

// frontend-only computed fields that have no column in the table
const ADVANCE_REQUEST_STRIP_FIELDS = new Set([
    // required relation FK scalars
    'vehicleId', 'tripId', 'advanceTypeId', 'advancePurposeId', 'companyId', 'statusId',
    // frontend-only display/computed fields
    'advDisbursedAmount', 'advHSDDisbursed', 'advHSDDisbursedAmount',
    'unsettledCash', 'unsettledDiesel', 'unsettledOther', 'otherGivenCash',
]);

const updateTripAdvanceRequest = (tx, id, data) => {
    const updateData = Object.fromEntries(
        Object.entries(data).filter(([key]) => !ADVANCE_REQUEST_STRIP_FIELDS.has(key))
    );

    return tx.FLT_Trip_Advance_Request.update({
        where: { id },
        data: updateData,
    });
};

const cancelTripAdvanceRequest = (tx, id, data) => tx.FLT_Trip_Advance_Request.update({
    where: { id },
    data,
});

const findAdvanceRequestStatus = (tx, codeValue) => tx.MST_GBL_GeneralCode.findFirst({
    where: { codeType: "TripAdvanceRequestStatus", codeValue, deleted: false },
    select: { id: true, codeValue: true },
});

const findDisburseStatusCodes = (tx) => Promise.all([
    findAdvanceRequestStatus(tx, "Disbursed"),
    findAdvanceRequestStatus(tx, "Partially Disbursed"),
]);

const findAdvanceRequestForDisburse = (tx, { advanceRequestNo, clientId, companyId }) => tx.FLT_Trip_Advance_Request.findFirst({
    where: { advanceRequestNo, clientId, companyId },
    select: {
        id: true,
        advanceRequestNo: true,
        advanceAmount: true,
        approvedAmount: true,
        disburseAmount: true,
        hsdRatePerLitre: true,
        hsdLtr: true,
        statusId: true,
        status: { select: { codeValue: true } },
        tripId: true,
        tripNumber: true,
        tripStatus: true,
        vehicleId: true,
        vehicleNumber: true,
        vehicle: {
            select: {
                segment: { select: { codeValue: true } },
                fleetTrafficId: true,
                fleetTraffic: { select: { fleetTrafficName: true } },
            },
        },
        driverId: true,
        driverCode: true,
        driverName: true,
        driver: {
            select: {
                id: true,
                code: true,
                name: true,
            },
        },
        fleetTrafficId: true,
        fleetTrafficName: true,
        branchId: true,
        companyId: true,
        clientId: true,
        createdBy: true,
        createdById: true,
        createdByRole: true,
        advancePurpose: { select: { budgeted: true, subAdvType: true } },
        advanceType: { select: { advanceType: { select: { codeValue: true } } } },
    },
});

const createDisburse = (tx, data) => tx.FLT_Trip_Advance_Disburse.create({ data });

const updateDisburseTotals = (tx, id, data) => tx.FLT_Trip_Advance_Request.update({
    where: { id },
    data,
});

const findRequestForDisburseCreate = (tx, id) => tx.FLT_Trip_Advance_Request.findFirst({
    where: { id },
    select: {
        advanceRequestNo: true,
        clientId: true,
        companyId: true,
        hsdRatePerLitre: true,
        advanceType: { include: { advanceType: { select: { codeValue: true } } } },
    },
});

const findHappayMasters = (db, { clientId, companyId }) => db.FLT_Happy_Download_Master.findMany({
    where: { clientId, companyId, deleted: false },
});

const findHappayDownloadRequests = (db, { clientId, companyId }) => db.FLT_Trip_Advance_Request.findMany({
    where: {
        clientId,
        companyId,
        balanceAmount: { gt: 0 },
        status: {codeValue : { in: ["Submitted","Approved","Partially Approved","Partially Disbursed"]}},
        advanceType: { advanceType: { codeValue: "Route Advance" } },
        advancePurpose: { subAdvType: "Happay" },
    },
    include: {
        advanceType: { include: { advanceType: { select: { codeValue: true } } } },
        advancePurpose: { select: { subAdvType: true } },
    },
});

const findHsdDownloadRequests = (db, { clientId, companyId }) => db.FLT_Trip_Advance_Request.findMany({
    where: {
        clientId,
        companyId,
        status: {codeValue : { in: ["Submitted","Approved","Partially Approved","Partially Disbursed"]}},
        advanceType: { advanceType: { codeValue: "Fuel" } },
        advancePurpose: { subAdvType: "HSD" },
    },
    include: {
        advanceType: { include: { advanceType: { select: { codeValue: true } } } },
        advancePurpose: { select: { subAdvType: true } },
    },
});

const findTempById = (db, id) => db.MST_GBL_Temp.findUnique({
    where: { id },
    select: { id: true, bulkUploadId: true, rawData: true },
});

const findAdvanceRequestForHappayUpload = (db, { advanceRequestNo, clientId, companyId }) => db.FLT_Trip_Advance_Request.findFirst({
    where: { advanceRequestNo, clientId, companyId},
    select: { id: true, advanceAmount: true, disburseAmount: true, status: true },
});

const findAdvanceRequestForHsdUpload = (db, { advanceRequestNo, clientId, companyId }) => db.FLT_Trip_Advance_Request.findFirst({
    where: { advanceRequestNo, clientId, companyId },
    select: { hsdRatePerLitre: true, hsdLtr: true, givenDiesel: true, advanceAmount: true, disburseAmount: true, status: true },
});

const findOpenTripSheetsByVehicle = (db, { vehicleNumber, clientId, companyId }) => db.FLT_TripSheet_Header.findMany({
    where: {
        vehicle: { vehicleNumber },
        clientId,
        companyId,
        status: {
            codeValue: { not: "Financial Closed" },
        },
    },
    select: {
        id: true,
        tripSheetNumber: true,
    },
});

const findBudgetAssignmentsByTripSheets = (db, { tripSheetNumbers, clientId, companyId }) => db.FLT_Trip_Budget_Assignment.findMany({
    where: {
        tripSheetNo: { in: tripSheetNumbers },
        clientId,
        companyId,
    },
    select: {
        budgetedAdvCash:      true,
        budgetedHSD:          true,
        budgetAmount:         true,
        advReqHSD:            true,
        advReqHSDAmount:      true,
        advReqAmount:         true,
        advHSDDisbursed:      true,
        advHSDDisbursedAmount:true,
        advDisbursedAmount:   true,
        advOtherDisbursedAmount: true,
        otherBudgetedCash:    true,
        advReqOtherAmount:    true,
    },
});

const buildAdvanceTypeSummaryWhere = ({ clientId, companyId, fromDate, toDate }) => {
    const where = {
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        status: { codeValue: { not: "Cancelled" } },
    };

    if (fromDate || toDate) {
        where.requestDate = {};
        if (fromDate) where.requestDate.gte = new Date(fromDate);
        if (toDate) {
            const endOfDay = new Date(toDate);
            if (!String(toDate).includes("T")) {
                endOfDay.setHours(23, 59, 59, 999);
            }
            where.requestDate.lte = endOfDay;
        }
    }

    return where;
};

const findAdvanceTypesForSummary = (tx, { clientId, companyId }) => tx.MST_FLT_Advance_Type.findMany({
    where: {
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { OR: [{ companyId }, { companyId: null }] } : {}),
        deleted: false,
    },
    include: {
        advanceType: {
            select: {
                id: true,
                codeValue: true,
            },
        },
    },
});

const findRequestsForAdvanceTypeSummary = (tx, where) => tx.FLT_Trip_Advance_Request.findMany({
    where,
    select: {
        id: true,
        advanceTypeId: true,
        advanceAmount: true,
        approvedAmount: true,
        disburseAmount: true,
        balanceAmount: true,
        hsdLtr: true,
        balanceLitre: true,
        givenDiesel: true,
        advanceType: {
            select: {
                id: true,
                description: true,
                advanceType: {
                    select: {
                        id: true,
                        codeValue: true,
                    },
                },
            },
        },
    },
});

module.exports = {
    findVehicle,
    findCurrentTrip,
    findLastTrip,
    findAdvanceType,
    findAdvancePurpose,
    findGeneralCodeById,
    findDefaultDieselFuelType,
    findFuelVendor,
    findLatestFuelRate,
    findOpenAdvanceRequestsByDriver,
    findPrefixType,
    createTripAdvanceRequest,
    findTripAdvanceRequestById,
    updateTripAdvanceRequest,
    cancelTripAdvanceRequest,
    findDisburseStatusCodes,
    findAdvanceRequestForDisburse,
    createDisburse,
    updateDisburseTotals,
    findRequestForDisburseCreate,
    findHappayMasters,
    findHappayDownloadRequests,
    findHsdDownloadRequests,
    findTempById,
    findAdvanceRequestForHappayUpload,
    findAdvanceRequestForHsdUpload,
    findOpenTripSheetsByVehicle,
    findAdvanceRequestStatus,
    findBudgetAssignmentsByTripSheets,
    buildAdvanceTypeSummaryWhere,
    findAdvanceTypesForSummary,
    findRequestsForAdvanceTypeSummary,
};
