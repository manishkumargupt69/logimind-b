const prisma = require("../../../shared/prisma/prisma");

const orderTrackingRepository = {};

const buildScopedWhere = ({ clientId, companyId }) => ({
    ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
    ...(companyId ? { companyId } : {}),
});

const gcInclude = (scopedWhere) => ({
    hub_CN_Tracking: {
        where: scopedWhere,
        orderBy: { timeStamp: "asc" },
        include: {
            booking: { select: { id: true, bookingNo: true } },
            trip: {
                include: {
                    vehicle: { select: { id: true, vehicleNumber: true } },
                    driver: { select: { id: true, name: true, nameCode: true } },
                },
            },
            fromBranch: { select: { id: true, branchName: true } },
            toLocation: { select: { id: true, branchName: true } },
        },
    },
});

orderTrackingRepository.findBookingForTracking = async ({ bookingNumber, clientId, companyId }) => {
    const scopedWhere = buildScopedWhere({ clientId, companyId });

    return prisma.OM_BR_Header.findFirst({
        where: {
            bookingNo: bookingNumber,
            ...scopedWhere,
        },
        include: {
            orderTrackings: {
                where: scopedWhere,
                orderBy: { createdAt: "asc" },
            },
            gc: {
                include: gcInclude(scopedWhere),
            },
            gcs: {
                include: gcInclude(scopedWhere),
                orderBy: { createdAt: "asc" },
            },
        },
    });
};

module.exports = orderTrackingRepository;
