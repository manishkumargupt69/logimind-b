const prisma = require("../../../shared/prisma/prisma");
const AppError = require("../../../shared/errors/AppError");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");

const tripTrackingService = {};

const compactUnique = (items = []) => [...new Set(items.filter((item) => item !== undefined && item !== null && String(item).trim() !== ""))];

const formatWeight = (value) => {
    const numericValue = Number(value || 0);
    return `${Number(numericValue.toFixed(2))} KG`;
};

const getStatusLabel = (track) => (
    track.status?.codeValue
    || track.tripEvent?.eventName
    || track.eventTitle
    || track.remarks
    || track.recordValue
);

const mapMilestoneEvents = (tracks = []) => tracks
    .map((track) => ({
        status: getStatusLabel(track),
        timeStamp: track.createdAt,
    }))
    .filter((item) => item.status);

const buildBasicInfo = (trip) => {
    const bookingJobs = Array.isArray(trip.bookingJobs) ? trip.bookingJobs : [];
    const hubLoadings = Array.isArray(trip.hubLoadings) ? trip.hubLoadings : [];
    const loadingDetails = hubLoadings.flatMap((loading) => loading.details || []);
    const gcHeaders = compactUnique([
        ...bookingJobs.map((job) => job.goodsConsignment),
        ...loadingDetails.map((detail) => detail.gc),
    ].filter(Boolean).map((gc) => gc.id))
        .map((gcId) => {
            const fromJob = bookingJobs.find((job) => job.goodsConsignment?.id === gcId)?.goodsConsignment;
            const fromLoading = loadingDetails.find((detail) => detail.gc?.id === gcId)?.gc;
            return fromJob || fromLoading;
        })
        .filter(Boolean);

    const totalPackages = gcHeaders.reduce((total, gc) => total + Number(gc.totalPackages || 0), 0);
    const totalDepsCount = gcHeaders.reduce((total, gc) => total + Number(gc.depsCount || 0), 0)
        + (Array.isArray(trip.depsIncidents) ? trip.depsIncidents.length : 0);
    const bookingNumbers = compactUnique([
        ...bookingJobs.map((job) => job.bookingRequest?.bookingNo),
        ...gcHeaders.map((gc) => gc.booking?.bookingNo),
    ]);
    const cnNumbers = compactUnique(gcHeaders.map((gc) => gc.gcNumber));
    const fcaNumbers = compactUnique(hubLoadings.map((loading) => loading.hubLoadingNumber));

    return {
        tripNumber: trip.tripNumber,
        vehicleNumber: trip.vehicleNumber || trip.vehicle?.vehicleNumber || null,
        driverName: trip.driverName || trip.driver?.name || trip.driver?.nameCode || null,
        totalWeight: formatWeight(trip.totalWeight),
        packageCount: String(totalPackages || 0),
        totalCns: String(cnNumbers.length),
        depsCount: totalDepsCount,
        fcaNumbers,
        bookingNumbers,
        cnNumbers,
        routeInfo: `${trip.source || ""} -> ${trip.destination || ""}`,
    };
};

const findTripForTracking = async ({ tripNumber, tripId, clientId, companyId }) => {
    const scopedWhere = {
        ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
    };

    const conditions = [];
    if (tripNumber) conditions.push({ tripNumber });
    if (tripId) conditions.push({ id: tripId });
    if (!conditions.length) return null;

    return prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            OR: conditions,
            ...scopedWhere,
        },
        include: {
            vehicle: { select: { id: true, vehicleNumber: true } },
            driver: { select: { id: true, name: true, nameCode: true } },
            depsIncidents: { select: { id: true } },
            bookingJobs: {
                include: {
                    bookingRequest: { select: { id: true, bookingNo: true } },
                    goodsConsignment: {
                        select: {
                            id: true,
                            gcNumber: true,
                            totalPackages: true,
                            totalWeight: true,
                            depsCount: true,
                            booking: { select: { id: true, bookingNo: true } },
                        },
                    },
                },
            },
            hubLoadings: {
                include: {
                    details: {
                        include: {
                            gc: {
                                select: {
                                    id: true,
                                    gcNumber: true,
                                    totalPackages: true,
                                    totalWeight: true,
                                    depsCount: true,
                                    booking: { select: { id: true, bookingNo: true } },
                                },
                            },
                        },
                    },
                },
            },
            VB_Trip_Track: {
                orderBy: { createdAt: "asc" },
                include: {
                    status: {
                        select: { id: true, codeValue: true },
                    },
                    tripEvent: true,
                },
            },
        },
    });
};

tripTrackingService.getTripTrackingDetails = async ({ tripNumber, tripId, clientId, companyId }) => {
    try {
        const normalizedTripNumber = String(tripNumber || "").trim();
        const normalizedTripId = String(tripId || "").trim();

        if (!normalizedTripNumber && !normalizedTripId) {
            throw AppError.badRequest("tripNumber is required");
        }

        const trip = await findTripForTracking({
            tripNumber: normalizedTripNumber || undefined,
            tripId: normalizedTripId || undefined,
            clientId,
            companyId,
        });

        if (!trip) {
            throw AppError.notFound("Trip tracking details not found");
        }

        return {
            message: "Trip tracking details retrieved successfully",
            data: {
                basicInfo: buildBasicInfo(trip),
                milestoneEvents: mapMilestoneEvents(trip.VB_Trip_Track),
            },
        };
    } catch (err) {
        commonErrorHandler(err, "VB_Trip_Track", "getTripTrackingDetails");
    }
};

module.exports = tripTrackingService;
