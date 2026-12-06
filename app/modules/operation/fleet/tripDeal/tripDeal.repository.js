const TRIP_DEAL_INCLUDE = {
    trip: {
        select: {
            id: true,
            tripNumber: true,
            startDate: true,
            ownershipType: true,
            vendorId: true,
            vehicleNumber: true,
            loadStatus: true,
        },
    },
    bankAccount: {
        select: {
            id: true,
            vendorId: true,
            accountNumber: true,
            ifscCode: true,
            branchName: true,
            bankNameId: true,
        },
    },
    status: {
        select: {
            id: true,
            codeType: true,
            codeValue: true,
            description: true,
        },
    },
    charges: true,
    deductions: true,
    payments: {
        where: { deleted: false },
        orderBy: { createdAt: "desc" },
        include: {
            payments: {
                include: {
                    bankAccount: {
                        include: {
                            bankName: { select: { id: true, codeValue: true } },
                        },
                    },
                },
            },
        },
    },
    branch: {
        select: {
            id: true,
            branchCode: true,
            branchName: true,
            nameCode: true,
        },
    },
    company: {
        select: {
            id: true,
            code: true,
            name: true,
        },
    },
};

const tripDealRepository = {
    findGeneralCode(tx, codeType, codeValue) {
        return tx.MST_GBL_GeneralCode.findFirst({
            where: { codeType, codeValue, deleted: false },
            select: { id: true, codeType: true, codeValue: true },
        });
    },

    findTripById(tx, { tripId, clientId, companyId }) {
        return tx.OPS_PE_TRIP_HEADER.findFirst({
            where: { id: tripId, clientId, companyId, isCancelled: false },
            select: { id: true, tripNumber: true, branchId: true, vendorId: true },
        });
    },

    findItemsByIds(tx, itemIds) {
        return tx.MST_INV_Item.findMany({
            where: { id: { in: itemIds }, deleted: false },
            select: { id: true },
        });
    },

    findSlaMastersByIds(tx, slaMasterIds) {
        return tx.MST_CFG_SLA_Master.findMany({
            where: { id: { in: slaMasterIds }, deleted: false },
            select: { id: true },
        });
    },

    findVendorBankById(tx, bankAccountId) {
        return tx.MST_ACT_Vendor_Bank.findUnique({
            where: { id: bankAccountId },
            select: { id: true, vendorId: true },
        });
    },

    findVendorBanksByIds(tx, bankAccountIds) {
        return tx.MST_ACT_Vendor_Bank.findMany({
            where: { id: { in: bankAccountIds } },
            select: { id: true },
        });
    },

    createDeal(tx, data) {
        return tx.FLT_Trip_Deal_Header.create({
            data,
            include: TRIP_DEAL_INCLUDE,
        });
    },

    findDealById(tx, { id, clientId, companyId }) {
        return tx.FLT_Trip_Deal_Header.findFirst({
            where: { id, clientId, companyId, deleted: false },
            include: TRIP_DEAL_INCLUDE,
        });
    },

    findActiveDealByTripId(tx, { tripId, excludeId }) {
        return tx.FLT_Trip_Deal_Header.findFirst({
            where: {
                tripId,
                deleted: false,
                ...(excludeId ? { id: { not: excludeId } } : {}),
            },
            select: { id: true, dealNumber: true },
        });
    },

    updateDeal(tx, id, data) {
        return tx.FLT_Trip_Deal_Header.update({
            where: { id },
            data,
            include: TRIP_DEAL_INCLUDE,
        });
    },

    createDealPayment(tx, data) {
        return tx.FLT_Trip_Deal_Payment.create({
            data,
            include: {
                payments: {
                    include: {
                        bankAccount: {
                            include: {
                                bankName: { select: { id: true, codeValue: true } },
                            },
                        },
                    },
                },
                deal: {
                    select: {
                        id: true,
                        dealNumber: true,
                        approvedAmount: true,
                        paidAmount: true,
                        balanceAmount: true,
                    },
                },
            },
        });
    },

    updateDealBalances(tx, id, { paidAmount, balanceAmount, updateBy, updateAt }) {
        return tx.FLT_Trip_Deal_Header.update({
            where: { id },
            data: { paidAmount, balanceAmount, updateBy, updateAt },
            include: TRIP_DEAL_INCLUDE,
        });
    },
};

module.exports = tripDealRepository;

