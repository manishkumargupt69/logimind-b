const prisma = require("../../../../shared/prisma/prisma");

const bookingDashboardRepository = {};

const buildBranchFilter = (branchId) => (
    branchId
        ? {
            OR: [
                { bookingBranchId: branchId },
                { servingBranchId: branchId },
                { deliveryBranchId: branchId },
            ],
        }
        : {}
);

bookingDashboardRepository.fetchBookingsForDashboard = async ({
    clientId,
    companyId,
    branchId,
    customerId,
    startDate,
    endDate,
}) => {
    const dateFilter = (startDate || endDate)
        ? {
            brDateTime: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};

    return prisma.OM_BR_Header.findMany({
        where: {
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
            ...(customerId ? { customerId } : {}),
            ...buildBranchFilter(branchId),
            ...dateFilter,
        },
        select: {
            id: true,
            bookingNo: true,
            brDateTime: true,
            customerId: true,
            customerName: true,
            customerCode: true,
            rdd: true,
            edd: true,
            freightCharge: true,
            TotalAmount: true,
            confirmAt: true,
            createdAt: true,
            updateAt: true,
            brStatus: {
                select: { id: true, codeValue: true },
            },
            transportServiceType: {
                select: {
                    id: true,
                    serviceCode: true,
                    nameCode: true,
                    serviceName: { select: { itemName: true } },
                },
            },
            bookingBranch: {
                select: {
                    id: true,
                    branchName: true,
                    city: { select: { name: true } },
                },
            },
            servingBranch: {
                select: {
                    id: true,
                    branchName: true,
                    city: { select: { name: true } },
                },
            },
            customer: {
                select: { id: true, code: true, name: true, nameCode: true },
            },
            gc: {
                select: {
                    id: true,
                    gcNumber: true,
                    rdd: true,
                    edd: true,
                    confirmAt: true,
                    createdAt: true,
                    gcStatus: { select: { id: true, codeValue: true } },
                    billingStatus: { select: { id: true, codeValue: true } },
                    podStatus: { select: { id: true, codeValue: true } },
                    Charge: {
                        select: { totalAmount: true, chargeValue: true },
                    },
                    bookingJobs: {
                        select: { tripId: true },
                    },
                },
            },
        },
        orderBy: { brDateTime: "desc" },
    });
};

bookingDashboardRepository.fetchCustomerById = async ({ customerId, clientId, companyId }) => {
    if (!customerId) return null;
    return prisma.MST_CC_Customer.findFirst({
        where: {
            deleted: false,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
            OR: [
                { id: customerId },
                { code: customerId },
            ],
        },
        select: { id: true, code: true, name: true, nameCode: true },
    });
};

bookingDashboardRepository.fetchTripsForDashboard = async ({
    clientId,
    companyId,
    branchId,
    customerId,
    startDate,
    endDate,
}) => {
    const dateFilter = (startDate || endDate)
        ? {
            createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};

    return prisma.OPS_PE_TRIP_HEADER.findMany({
        where: {
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
            ...(branchId ? { branchId } : {}),
            ...(customerId ? { customerId } : {}),
            ...dateFilter,
        },
        select: {
            id: true,
            tripNumber: true,
            entrySource: true,
            isCancelled: true,
            tripDeals: {
                where: { deleted: false },
                select: { finalDealAmount: true },
            },
            tripExpenseRequests: {
                select: { approvedAmount: true, expenseAmount: true },
            },
            ormHeaders: {
                select: { approvedAmount: true, approxAmount: true },
            },
            tripEvents: {
                select: { eventCode: true, eventName: true, remark: true },
            },
        },
    });
};

bookingDashboardRepository.fetchCounsellingIncidents = async ({
    clientId,
    companyId,
    startDate,
    endDate,
}) => {
    const dateFilter = (startDate || endDate)
        ? {
            incidentDate: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};

    return prisma.FLT_Driver_Counselling.findMany({
        where: {
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
            ...dateFilter,
        },
        select: {
            id: true,
            incidentCategory: {
                select: { codeValue: true },
            },
        },
    });
};

bookingDashboardRepository.fetchDepsAccidentIncidents = async ({
    clientId,
    companyId,
    startDate,
    endDate,
}) => {
    const dateFilter = (startDate || endDate)
        ? {
            incidentDateTime: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};

    return prisma.OM_DEPS_Incident.findMany({
        where: {
            depsCase: {
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
            },
            ...dateFilter,
        },
        select: {
            id: true,
            damageSeverity: true,
            depsReason: { select: { codeValue: true } },
            incidentDescription: true,
        },
    });
};

module.exports = bookingDashboardRepository;
