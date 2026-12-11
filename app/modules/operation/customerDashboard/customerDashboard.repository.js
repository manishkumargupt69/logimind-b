const prisma = require("../../../shared/prisma/prisma");

const customerDashboardRepository = {};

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

/**
 * Fetch customer profile details, credit limit, and basic master info
 */
customerDashboardRepository.fetchCustomerProfile = async ({ customerId, clientId, companyId }) => {
    return prisma.MST_CC_Customer.findFirst({
        where: {
            id: customerId,
            deleted: false,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            name: true,
            code: true,
            nameCode: true,
            creditLimit: true,
            mobile: true,
            email: true,
            panNo: true,
            tanNo: true,
            contractRequired: true,
            createdAt: true,
            city: { select: { id: true, name: true } },
            state: { select: { id: true, name: true } },
            salesPerson: { select: { id: true, name: true, email: true, mobile: true } },
            accountManager: { select: { id: true, name: true, email: true, mobile: true } },
        },
    });
};

/**
 * Fetch bookings for customer with status, weights, charges, consignor/consignee
 */
customerDashboardRepository.fetchCustomerBookings = async ({
    customerId,
    clientId,
    companyId,
    startDate,
    endDate,
    branchId,
}) => {
    const dateFilter = (startDate || endDate)
        ? {
            brDateTime: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};

    const where = {
        customerId,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        ...buildBranchFilter(branchId),
        ...dateFilter,
    };

    return prisma.OM_BR_Header.findMany({
        where,
        select: {
            id: true,
            bookingNo: true,
            brDateTime: true,
            brStatusId: true,
            brStatus: {
                select: { id: true, codeValue: true, description: true },
            },
            isGCGenerated: true,
            gcNumber: true,
            loadWeight: true,
            loadWeightUom: true,
            totalWeight: true,
            totalPackages: true,
            totalVolume: true,
            freightCharge: true,
            taxAmount: true,
            TotalAmount: true,
            consignor: {
                select: {
                    id: true,
                    name: true,
                    city: { select: { id: true, name: true } },
                },
            },
            consignee: {
                select: {
                    id: true,
                    name: true,
                    city: { select: { id: true, name: true } },
                },
            },
            rdd: true,
            edd: true,
            createdAt: true,
        },
        orderBy: { brDateTime: "desc" },
    });
};

/**
 * Fetch consignments (CN / GC / LR) for customer with status, podStatus, billingStatus, charges
 */
customerDashboardRepository.fetchCustomerConsignments = async ({
    customerId,
    clientId,
    companyId,
    startDate,
    endDate,
    branchId,
}) => {
    const dateFilter = (startDate || endDate)
        ? {
            gcDate: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};

    const where = {
        customerId,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        ...buildBranchFilter(branchId),
        ...dateFilter,
    };

    return prisma.OM_CN_Header.findMany({
        where,
        select: {
            id: true,
            gcNumber: true,
            gcDate: true,
            gcStatusId: true,
            gcStatus: {
                select: { id: true, codeValue: true, description: true },
            },
            billingStatusId: true,
            billingStatus: {
                select: { id: true, codeValue: true, description: true },
            },
            podStatusId: true,
            podStatus: {
                select: { id: true, codeValue: true, description: true },
            },
            totalPackages: true,
            totalWeight: true,
            loadWeight: true,
            loadWeightUom: true,
            totalVolume: true,
            totalDistance: true,
            consignor: {
                select: {
                    id: true,
                    name: true,
                    city: { select: { id: true, name: true } },
                },
            },
            consignee: {
                select: {
                    id: true,
                    name: true,
                    city: { select: { id: true, name: true } },
                },
            },
            rdd: true,
            edd: true,
            pickupDateTime: true,
            confirmAt: true,
            depsCount: true,
            Charge: {
                select: {
                    id: true,
                    chargeValue: true,
                    taxValue: true,
                    totalAmount: true,
                },
            },
            createdAt: true,
        },
        orderBy: { gcDate: "desc" },
    });
};

/**
 * Fetch DEPS (Damages, Shortages, Pilferage) cases for customer
 */
customerDashboardRepository.fetchCustomerDepsCases = async ({
    customerId,
    clientId,
    companyId,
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

    const where = {
        customerId,
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
        ...dateFilter,
    };

    return prisma.OM_DEPS_Header.findMany({
        where,
        select: {
            id: true,
            depsCaseNumber: true,
            totalClaimAmount: true,
            totalSettledAmount: true,
            totalIncidents: true,
            depsCaseStatus: {
                select: { id: true, codeValue: true, description: true },
            },
            createdAt: true,
        },
        orderBy: { createdAt: "desc" },
    });
};

/**
 * Fetch active and upcoming contracts for customer
 */
customerDashboardRepository.fetchCustomerContracts = async ({
    customerId,
    clientId,
    companyId,
}) => {
    return prisma.CNB_Contract_Header.findMany({
        where: {
            customerId,
            deleted: false,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            contractName: true,
            contractVersion: true,
            contractStartDate: true,
            contractEndDate: true,
            isActive: true,
            status: { select: { id: true, codeValue: true } },
        },
        orderBy: { contractEndDate: "desc" },
    });
};

/**
 * Fetch monthly trend data (last N months) for Bookings and CNs
 */
customerDashboardRepository.fetchMonthlyTrendData = async ({
    customerId,
    clientId,
    companyId,
    branchId,
    monthsBack = 6,
}) => {
    const now = new Date();
    const trendStartDate = new Date(now.getFullYear(), now.getMonth() - monthsBack + 1, 1, 0, 0, 0, 0);

    const [monthlyBookings, monthlyCNs] = await Promise.all([
        prisma.OM_BR_Header.findMany({
            where: {
                customerId,
                brDateTime: { gte: trendStartDate },
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
                ...buildBranchFilter(branchId),
            },
            select: {
                id: true,
                brDateTime: true,
                TotalAmount: true,
                totalWeight: true,
            },
        }),
        prisma.OM_CN_Header.findMany({
            where: {
                customerId,
                gcDate: { gte: trendStartDate },
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
                ...buildBranchFilter(branchId),
            },
            select: {
                id: true,
                gcDate: true,
                totalWeight: true,
                gcStatus: { select: { codeValue: true } },
                Charge: { select: { totalAmount: true } },
            },
        }),
    ]);

    return { monthlyBookings, monthlyCNs, trendStartDate };
};

customerDashboardRepository.fetchCustomerRecentTracking = async ({
    customerId,
    clientId,
    companyId,
    branchId,
    limit = 20,
}) => {
    return prisma.VB_CN_Track.findMany({
        where: {
            gc: {
                customerId,
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
                ...buildBranchFilter(branchId),
            },
        },
        select: {
            id: true,
            gcId: true,
            cnNumber: true,
            status: true,
            eventTitle: true,
            remarks: true,
            locationName: true,
            timeStamp: true,
            fromBranch: { select: { branchName: true } },
            toLocation: { select: { branchName: true } },
        },
        orderBy: { timeStamp: "desc" },
        take: limit,
    });
};

module.exports = customerDashboardRepository;
