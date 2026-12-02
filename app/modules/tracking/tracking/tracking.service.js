const trackingRepository = require("./tracking.repository");
const AppError = require("../../../shared/errors/AppError");

const trackingService = {};

const parseMetadataFromRemarks = (remarks) => {
    if (!remarks || typeof remarks !== "string") return null;
    const match = remarks.match(/\[Details:\s*(\{.*\})\]/);
    if (match && match[1]) {
        try {
            return JSON.parse(match[1]);
        } catch (_) {}
    }
    return null;
};

const cleanRemarks = (remarks) => {
    if (!remarks) return null;
    return remarks.replace(/\s*-\s*\[Details:\s*\{.*\}\]\s*/, "").replace(/\s*\[Details:\s*\{.*\}\]\s*/, "").trim() || remarks;
};

// Map CN Tracking
const formatCnTrackingResponse = ({ gc, tracks = [] }) => {
    const latestTrack = tracks.length > 0 ? tracks[tracks.length - 1] : null;

    const timeline = tracks.map((track, idx) => {
        const metadata = parseMetadataFromRemarks(track.remarks);
        const remarksCleaned = cleanRemarks(track.remarks);
        const location = track.fromBranch?.branchName || track.toLocation?.branchName || "In Transit";

        const latitude = (track.latitude !== undefined && track.latitude !== null)
            ? Number(track.latitude)
            : ((track.fromBranch?.latitude !== undefined && track.fromBranch?.latitude !== null)
                ? Number(track.fromBranch.latitude)
                : ((metadata?.latitude !== undefined && metadata?.latitude !== null) ? Number(metadata.latitude) : (track.toLocation?.latitude ? Number(track.toLocation.latitude) : null)));
        const longitude = (track.longitude !== undefined && track.longitude !== null)
            ? Number(track.longitude)
            : ((track.fromBranch?.longitude !== undefined && track.fromBranch?.longitude !== null)
                ? Number(track.fromBranch.longitude)
                : ((metadata?.longitude !== undefined && metadata?.longitude !== null) ? Number(metadata.longitude) : (track.toLocation?.longitude ? Number(track.toLocation.longitude) : null)));

        return {
            sequence: idx + 1,
            status: track.status,
            title: remarksCleaned || track.status,
            location,
            latitude,
            longitude,
            timestamp: track.timeStamp || track.createdAt,
            vehicleNumber: track.trip?.vehicleNumber || track.trip?.vehicle?.vehicleNumber || metadata?.vehicleNo || null,
            driverName: track.trip?.driverName || track.trip?.driver?.name || metadata?.driverName || null,
            remarks: remarksCleaned,
            metadata,
        };
    });

    if (timeline.length === 0 && gc) {
        timeline.push({
            sequence: 1,
            status: gc.gcStatus?.codeValue || "Created",
            title: "Consignment Note Generated",
            location: gc.bookingBranch?.branchName || "Origin",
            latitude: gc.bookingBranch?.latitude ? Number(gc.bookingBranch.latitude) : null,
            longitude: gc.bookingBranch?.longitude ? Number(gc.bookingBranch.longitude) : null,
            timestamp: gc.createdAt,
            remarks: "Consignment created in system",
            metadata: null,
        });
    }

    const currentStatus = latestTrack?.status || gc.gcStatus?.codeValue || "Active";
    const currentLocation = latestTrack?.fromBranch?.branchName || latestTrack?.toLocation?.branchName || gc.servingBranch?.branchName || gc.bookingBranch?.branchName || "N/A";

    return {
        entityType: "CN",
        trackingNumber: gc.gcNumber,
        currentStatus,
        origin: gc.bookingBranch?.branchName || "N/A",
        destination: gc.deliveryBranch?.branchName || "N/A",
        currentLocation,
        lastUpdated: latestTrack?.timeStamp || latestTrack?.createdAt || gc.updateAt || gc.createdAt,
        basicInfo: {
            customerName: gc.customer?.name || gc.booking?.customerName || null,
            consignorName: gc.booking?.consignorName || null,
            consigneeName: gc.booking?.consigneeName || null,
            totalPackages: Number(gc.totalPackages || gc.booking?.totalPackages || 0),
            totalWeight: Number(gc.totalWeight || gc.booking?.totalWeight || 0),
            bookingNumber: gc.booking?.bookingNo || null,
            supportPhone: gc.company?.phone || null,
            supportEmail: gc.company?.email || null,
        },
        timeline,
    };
};

// Map Order Tracking
const formatOrderTrackingResponse = ({ booking, tracks = [] }) => {
    const latestTrack = tracks.length > 0 ? tracks[tracks.length - 1] : null;

    const timeline = tracks.map((track, idx) => {
        const metadata = parseMetadataFromRemarks(track.remarks);
        const remarksCleaned = cleanRemarks(track.remarks);

        const latitude = (track.latitude !== undefined && track.latitude !== null)
            ? Number(track.latitude)
            : ((metadata?.latitude !== undefined && metadata?.latitude !== null)
                ? Number(metadata.latitude)
                : (booking.servingBranch?.latitude ? Number(booking.servingBranch.latitude) : (booking.bookingBranch?.latitude ? Number(booking.bookingBranch.latitude) : null)));
        const longitude = (track.longitude !== undefined && track.longitude !== null)
            ? Number(track.longitude)
            : ((metadata?.longitude !== undefined && metadata?.longitude !== null)
                ? Number(metadata.longitude)
                : (booking.servingBranch?.longitude ? Number(booking.servingBranch.longitude) : (booking.bookingBranch?.longitude ? Number(booking.bookingBranch.longitude) : null)));

        return {
            sequence: idx + 1,
            status: track.status,
            title: remarksCleaned || track.status,
            location: track.currentLocation || track.source || "N/A",
            latitude,
            longitude,
            timestamp: track.createdAt,
            vehicleNumber: track.OPS_PE_TRIP_HEADER?.vehicleNumber || metadata?.vehicleNumber || null,
            driverName: track.OPS_PE_TRIP_HEADER?.driverName || metadata?.driverName || null,
            remarks: remarksCleaned,
            metadata,
        };
    });

    if (timeline.length === 0 && booking) {
        timeline.push({
            sequence: 1,
            status: booking.brStatus?.codeValue || "Booked",
            title: "Booking Request Created",
            location: booking.bookingBranch?.branchName || "Origin",
            latitude: booking.bookingBranch?.latitude ? Number(booking.bookingBranch.latitude) : null,
            longitude: booking.bookingBranch?.longitude ? Number(booking.bookingBranch.longitude) : null,
            timestamp: booking.createdAt,
            remarks: "Booking registered in system",
            metadata: null,
        });
    }

    const currentStatus = latestTrack?.status || booking.brStatus?.codeValue || "Active";
    const currentLocation = latestTrack?.currentLocation || booking.servingBranch?.branchName || booking.bookingBranch?.branchName || "N/A";

    return {
        entityType: "ORDER",
        trackingNumber: booking.bookingNo,
        currentStatus,
        origin: booking.bookingBranch?.branchName || booking.servingBranch?.branchName || "N/A",
        destination: booking.deliveryBranch?.branchName || "N/A",
        currentLocation,
        lastUpdated: latestTrack?.createdAt || booking.updateAt || booking.createdAt,
        basicInfo: {
            customerName: booking.customerName || null,
            consignorName: booking.consignorName || null,
            consigneeName: booking.consigneeName || null,
            totalPackages: Number(booking.totalPackages || 0),
            totalWeight: Number(booking.totalWeight || 0),
            consignmentsCount: (booking.gcs || []).length,
            consignments: (booking.gcs || []).map(gc => ({
                cnNumber: gc.gcNumber,
                status: gc.gcStatus?.codeValue || null,
                packages: gc.totalPackages,
            })),
            supportPhone: booking.company?.phone || null,
            supportEmail: booking.company?.email || null,
        },
        timeline,
    };
};

// Map Trip Tracking
const formatTripTrackingResponse = ({ trip, tracks = [] }) => {
    const latestTrack = tracks.length > 0 ? tracks[tracks.length - 1] : null;

    const timeline = tracks.map((track, idx) => {
        const metadata = parseMetadataFromRemarks(track.remarks);
        const remarksCleaned = cleanRemarks(track.remarks);
        const eventTitle = track.tripEvent?.eventName || track.status?.codeValue || track.recordValue || remarksCleaned;

        const matchingSeg = (trip.routeSegment || []).find(seg => seg.location && track.currentLocation && seg.location.toLowerCase() === track.currentLocation.toLowerCase());
        const latitude = (track.latitude !== undefined && track.latitude !== null)
            ? Number(track.latitude)
            : ((metadata?.latitude !== undefined && metadata?.latitude !== null)
                ? Number(metadata.latitude)
                : (matchingSeg?.lat ? Number(matchingSeg.lat) : null));
        const longitude = (track.longitude !== undefined && track.longitude !== null)
            ? Number(track.longitude)
            : ((metadata?.longitude !== undefined && metadata?.longitude !== null)
                ? Number(metadata.longitude)
                : (matchingSeg?.lng ? Number(matchingSeg.lng) : null));

        return {
            sequence: idx + 1,
            status: track.recordValue || track.recordType,
            title: eventTitle,
            location: track.currentLocation || track.source || "N/A",
            latitude,
            longitude,
            timestamp: track.createdAt,
            remarks: remarksCleaned,
            metadata,
        };
    });

    if (timeline.length === 0 && trip) {
        timeline.push({
            sequence: 1,
            status: trip.status || "Planned",
            title: "Trip Scheduled",
            location: trip.source || "Origin",
            latitude: null,
            longitude: null,
            timestamp: trip.startDate || trip.createdAt,
            remarks: "Trip scheduled in system",
            metadata: null,
        });
    }

    const currentStatus = latestTrack?.recordValue || trip.status || "Active";
    const currentLocation = latestTrack?.currentLocation || trip.source || "N/A";

    const allGcs = [];
    const seenGcs = new Set();
    (trip.bookingJobs || []).forEach(bj => {
        const gc = bj.goodsConsignment;
        if (gc?.id && !seenGcs.has(gc.id)) {
            seenGcs.add(gc.id);
            allGcs.push(gc);
        }
    });
    (trip.hubLoadings || []).forEach(hl => {
        (hl.details || []).forEach(d => {
            const gc = d.gc;
            if (gc?.id && !seenGcs.has(gc.id)) {
                seenGcs.add(gc.id);
                allGcs.push(gc);
            }
        });
    });

    return {
        entityType: "TRIP",
        trackingNumber: trip.tripNumber,
        currentStatus,
        origin: trip.source || "N/A",
        destination: trip.destination || "N/A",
        currentLocation,
        lastUpdated: latestTrack?.createdAt || trip.updateAt || trip.createdAt,
        basicInfo: {
            vehicleNumber: trip.vehicleNumber || trip.vehicle?.vehicleNumber || null,
            driverName: trip.driverName || trip.driver?.name || null,
            driverMobile: trip.driver?.mobile || null,
            totalConsignments: allGcs.length,
            totalPackages: allGcs.reduce((acc, curr) => acc + Number(curr.totalPackages || 0), 0),
            totalWeight: Number(trip.totalWeight || 0),
            depsCount: Number(trip.depsCount ?? (allGcs.reduce((acc, curr) => acc + Number(curr.depsCount || 0), 0) + (Array.isArray(trip.depsIncidents) ? trip.depsIncidents.length : 0))),
            consignments: allGcs.map(g => g.gcNumber),
            routeSegments: (trip.routeSegment || []).map(seg => ({
                sequence: seg.sequence,
                location: seg.location,
                latitude: seg.lat ? Number(seg.lat) : null,
                longitude: seg.lng ? Number(seg.lng) : null,
                vehicleArrivedAt: seg.vehicleArrivedAt,
                vehicleDepartedAt: seg.vehicleDepartedAt,
                remarks: seg.remarks,
            }))
        },
        timeline,
    };
};

trackingService.track = async ({ trackingNumber, type = "AUTO", clientId, companyId }) => {
    const normalizedNumber = String(trackingNumber || "").trim();
    if (!normalizedNumber) {
        throw AppError.badRequest("Tracking number is required");
    }

    let resolvedType = String(type || "AUTO").toUpperCase().trim();
    if (resolvedType === "AUTO") {
        resolvedType = await trackingRepository.detectTrackingType({
            trackingNumber: normalizedNumber,
            clientId,
            companyId,
        });
    }

    if (!resolvedType) {
        throw AppError.notFound(`No tracking record found for: ${normalizedNumber}`);
    }

    if (resolvedType === "CN" || resolvedType === "CONSIGNMENT") {
        const res = await trackingRepository.findGcWithTimeline({
            trackingNumber: normalizedNumber,
            clientId,
            companyId,
        });
        if (!res) throw AppError.notFound(`Consignment not found: ${normalizedNumber}`);
        return formatCnTrackingResponse(res);
    }

    if (resolvedType === "ORDER" || resolvedType === "BOOKING") {
        const res = await trackingRepository.findOrderWithTimeline({
            trackingNumber: normalizedNumber,
            clientId,
            companyId,
        });
        if (!res) throw AppError.notFound(`Order / Booking not found: ${normalizedNumber}`);
        return formatOrderTrackingResponse(res);
    }

    if (resolvedType === "TRIP") {
        const res = await trackingRepository.findTripWithTimeline({
            trackingNumber: normalizedNumber,
            clientId,
            companyId,
        });
        if (!res) throw AppError.notFound(`Trip not found: ${normalizedNumber}`);
        return formatTripTrackingResponse(res);
    }

    throw AppError.badRequest(`Unsupported tracking type: ${type}`);
};

module.exports = trackingService;
