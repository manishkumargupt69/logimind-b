const AppError = require("../../../shared/errors/AppError");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");
const orderTrackingRepository = require("./orderTracking.repository");

const orderTrackingService = {};

const formatWeight = (value) => {
    const numericValue = Number(value || 0);
    return `${Number(numericValue.toFixed(2))} KG`;
};

const normalizeSegmentLabel = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === "string") return value;
    return value.name || value.branchName || value.location || value.label || null;
};

const compactUniqueById = (items = []) => {
    const itemMap = new Map();

    items.filter(Boolean).forEach((item) => {
        if (!itemMap.has(item.id)) {
            itemMap.set(item.id, item);
        }
    });

    return [...itemMap.values()];
};

const mapMilestoneEvents = (tracks = [], timeField = "createdAt") => tracks
    .map((track) => ({
        status: track.status || track.remarks,
        timeStamp: track[timeField] || track.createdAt,
    }))
    .filter((item) => item.status);

const mapTripSegments = (trip) => {
    const routeSegments = Array.isArray(trip.routeSegment) ? trip.routeSegment : [];

    if (!routeSegments.length) {
        return [{
            sequence: 1,
            fromHub: trip.source || null,
            toHub: trip.destination || null,
            departureTime: trip.startDate || null,
            arrivalTime: trip.endDate || null,
            status: trip.endDate ? "Completed" : "Pending",
        }];
    }

    return routeSegments.map((segment, index) => ({
        sequence: segment.sequence || index + 1,
        fromHub: normalizeSegmentLabel(segment.from) || normalizeSegmentLabel(segment.source) || normalizeSegmentLabel(segment.location) || null,
        toHub: normalizeSegmentLabel(segment.to) || normalizeSegmentLabel(segment.destination) || null,
        departureTime: segment.departureTime || segment.startTime || segment.startDate || (index === 0 ? trip.startDate : null) || null,
        arrivalTime: segment.arrivalTime || segment.endTime || segment.endDate || (index === routeSegments.length - 1 ? trip.endDate : null) || null,
        status: segment.status || (segment.arrivalTime || segment.endTime || segment.endDate ? "Completed" : "Pending"),
    }));
};

const mapRouteTrips = (tracks = []) => {
    const tripMap = new Map();

    tracks.forEach((track) => {
        if (track.trip && !tripMap.has(track.trip.id)) {
            tripMap.set(track.trip.id, track.trip);
        }
    });

    return [...tripMap.values()]
        .sort((left, right) => new Date(left.startDate || left.createdAt || 0) - new Date(right.startDate || right.createdAt || 0))
        .map((trip) => ({
            tripNumber: trip.tripNumber,
            driverName: trip.driverName || trip.driver?.name || trip.driver?.nameCode || null,
            vehicleNumber: trip.vehicleNumber || trip.vehicle?.vehicleNumber || null,
            startTime: trip.startDate || null,
            endTime: trip.endDate || null,
            startHub: trip.source || null,
            endHub: trip.destination || null,
            segments: mapTripSegments(trip),
        }));
};

const buildBookingBasicInfo = (booking, cnHeaders) => ({
    bookingNumber: booking.bookingNo,
    customerName: booking.customerName || null,
    consignorName: booking.consignorName || null,
    consigneeName: booking.consigneeName || null,
    totalWeight: formatWeight(booking.totalWeight || cnHeaders.reduce((total, cn) => total + Number(cn.totalWeight || cn.loadWeight || 0), 0)),
    totalPackages: String(booking.totalPackages || cnHeaders.reduce((total, cn) => total + Number(cn.totalPackages || 0), 0)),
    totalCns: String(cnHeaders.length),
});

const buildCnBasicInfo = (booking, cn) => ({
    cnNumber: cn.gcNumber,
    customerName: cn.customerName || booking.customerName || null,
    consignorName: cn.consignorName || booking.consignorName || null,
    consigneeName: cn.consigneeName || booking.consigneeName || null,
    packageCount: String(cn.totalPackages || 0),
    totalWeight: formatWeight(cn.totalWeight || cn.loadWeight),
});

const mapCnCards = (booking, cnHeaders) => cnHeaders.map((cn) => {
    const tracks = Array.isArray(cn.hub_CN_Tracking) ? cn.hub_CN_Tracking : [];

    return {
        heading: cn.gcNumber,
        basicInfo: buildCnBasicInfo(booking, cn),
        milestoneEvents: mapMilestoneEvents(tracks, "timeStamp"),
        routeTrips: mapRouteTrips(tracks),
    };
});

orderTrackingService.getOrderTrackingDetails = async ({ bookingNumber, clientId, companyId }) => {
    try {
        const normalizedBookingNumber = String(bookingNumber || "").trim();

        if (!normalizedBookingNumber) {
            throw AppError.badRequest("bookingNumber is required");
        }

        const booking = await orderTrackingRepository.findBookingForTracking({
            bookingNumber: normalizedBookingNumber,
            clientId,
            companyId,
        });

        if (!booking) {
            throw AppError.notFound("Order tracking details not found");
        }

        const cnHeaders = compactUniqueById([booking.gc, ...(booking.gcs || [])]);

        return {
            message: "Order tracking details retrieved successfully",
            data: {
                bookingBasicInfo: buildBookingBasicInfo(booking, cnHeaders),
                bookingMilestoneEvents: mapMilestoneEvents(booking.orderTrackings),
                cnCards: mapCnCards(booking, cnHeaders),
            },
        };
    } catch (err) {
        commonErrorHandler(err, "VB_Order_Track", "getOrderTrackingDetails");
    }
};

module.exports = orderTrackingService;
