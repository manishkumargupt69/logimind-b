const prisma = require("../prisma/prisma");

/**
 * Central Tracking Helper
 * Provides structured event logging for:
 * 1. Order / Booking Tracking (VB_Order_Track)
 * 2. Consignment Note / CN Tracking (VB_CN_Track)
 * 3. Fleet Trip Tracking (VB_Trip_Track)
 */

const trackingHelper = {};

// Helper to safely format tracking remarks and metadata
const formatTrackingRemarks = (status, eventTitle, remarks, metadata) => {
    const parts = [];
    if (eventTitle && eventTitle !== status) {
        parts.push(eventTitle);
    } else if (remarks && remarks !== status) {
        parts.push(remarks);
    } else {
        parts.push(status);
    }

    if (metadata && typeof metadata === 'object' && Object.keys(metadata).length > 0) {
        try {
            parts.push(`[Details: ${JSON.stringify(metadata)}]`);
        } catch (_) {}
    }
    return parts.join(' - ');
};

// Resolve GPS coordinates from Branch or Location
const resolveLocationCoordinates = async (client, { branchId, locationName, latitude, longitude }) => {
    let lat = (latitude !== undefined && latitude !== null && !isNaN(Number(latitude))) ? Number(latitude) : null;
    let lng = (longitude !== undefined && longitude !== null && !isNaN(Number(longitude))) ? Number(longitude) : null;

    if (lat !== null && lng !== null) {
        return { latitude: lat, longitude: lng };
    }

    if (branchId && typeof branchId === 'string' && branchId.trim()) {
        try {
            const branch = await client.MST_ADM_Branch.findUnique({
                where: { id: branchId.trim() },
                select: { latitude: true, longitude: true }
            });
            if (branch && branch.latitude !== null && branch.longitude !== null) {
                return {
                    latitude: Number(branch.latitude),
                    longitude: Number(branch.longitude)
                };
            }
        } catch (_) {}
    }

    if (locationName && typeof locationName === 'string' && locationName.trim()) {
        try {
            const branch = await client.MST_ADM_Branch.findFirst({
                where: {
                    OR: [
                        { branchName: { equals: locationName.trim(), mode: 'insensitive' } },
                        { branchCode: { equals: locationName.trim(), mode: 'insensitive' } }
                    ]
                },
                select: { latitude: true, longitude: true }
            });
            if (branch && branch.latitude !== null && branch.longitude !== null) {
                return {
                    latitude: Number(branch.latitude),
                    longitude: Number(branch.longitude)
                };
            }
        } catch (_) {}
    }

    return { latitude: lat, longitude: lng };
};

/**
 * Record Order / Booking Tracking Event
 */
trackingHelper.recordOrderTrack = async ({
    bookingId,
    bookingNo,
    status = "Active",
    eventCode = null,
    eventTitle = null,
    source,
    destination,
    currentLocation,
    remarks,
    metadata = null,
    latitude = null,
    longitude = null,
    user = null,
    createdById,
    createdBy,
    createdByRole,
    clientId,
    companyId,
    oM_CN_HeaderId = null,
    oPS_PE_TRIP_HEADERId = null,
    tx = null,
} = {}) => {
    if (!bookingId) return null;
    const client = tx || prisma;

    const resolvedCreatedBy = createdBy || user?.name || "System";
    const resolvedCreatedById = createdById || user?.id || "System";
    const resolvedCreatedByRole = createdByRole || user?.role || "System";

    // If booking details not provided, fetch missing basics
    let resolvedBookingNo = bookingNo;
    let resolvedSource = source;
    let resolvedDestination = destination;
    let resolvedCurrentLocation = currentLocation;
    let resolvedClientId = clientId;
    let resolvedCompanyId = companyId;

    if (!resolvedBookingNo || !resolvedSource || !resolvedDestination || !resolvedCompanyId) {
        const booking = await client.OM_BR_Header.findUnique({
            where: { id: bookingId },
            select: {
                id: true,
                bookingNo: true,
                servingBranchId: true,
                deliveryBranchId: true,
                bookingBranchId: true,
                clientId: true,
                companyId: true,
            }
        });
        if (booking) {
            resolvedBookingNo = resolvedBookingNo || booking.bookingNo;
            resolvedSource = resolvedSource || booking.servingBranchId || booking.bookingBranchId || "N/A";
            resolvedDestination = resolvedDestination || booking.deliveryBranchId || "N/A";
            resolvedCurrentLocation = resolvedCurrentLocation || resolvedSource;
            resolvedClientId = resolvedClientId || booking.clientId;
            resolvedCompanyId = resolvedCompanyId || booking.companyId;
        }
    }

    const coords = await resolveLocationCoordinates(client, {
        branchId: resolvedCurrentLocation || resolvedSource,
        locationName: resolvedCurrentLocation,
        latitude,
        longitude
    });

    const enrichedMetadata = {
        ...(metadata || {}),
        ...(coords.latitude !== null ? { latitude: coords.latitude } : {}),
        ...(coords.longitude !== null ? { longitude: coords.longitude } : {})
    };

    const trackingRemarks = formatTrackingRemarks(status, eventTitle, remarks, enrichedMetadata);

    const baseData = {
        bookingId,
        bookingNo: resolvedBookingNo || "N/A",
        status: status || "ACTIVE",
        source: resolvedSource || "N/A",
        destination: resolvedDestination || "N/A",
        currentLocation: resolvedCurrentLocation || resolvedSource || "N/A",
        remarks: trackingRemarks,
        createdBy: resolvedCreatedBy,
        createdById: resolvedCreatedById,
        createdByRole: resolvedCreatedByRole,
        clientId: Number(resolvedClientId) || 1000,
        companyId: resolvedCompanyId || "N/A",
        oM_CN_HeaderId: oM_CN_HeaderId || null,
        oPS_PE_TRIP_HEADERId: oPS_PE_TRIP_HEADERId || null,
    };

    return client.VB_Order_Track.create({
        data: baseData
    });
};

/**
 * Record Consignment Note (CN) Tracking Event
 */
trackingHelper.recordCNTrack = async ({
    gcId,
    cnNumber,
    status = "Active",
    eventCode = null,
    eventTitle = null,
    locationName = null,
    fromBranchId,
    toBranchId,
    bookingId = null,
    tripId = null,
    remarks,
    metadata = null,
    latitude = null,
    longitude = null,
    user = null,
    createdById,
    createdBy,
    createdByRole,
    clientId,
    companyId,
    tx = null,
    syncOrder = true,
    syncTrip = true,
} = {}) => {
    if (!gcId && !cnNumber) return null;
    const client = tx || prisma;

    const resolvedCreatedBy = createdBy || user?.name || "System";
    const resolvedCreatedById = createdById || user?.id || "System";
    const resolvedCreatedByRole = createdByRole || user?.role || "System";

    // Fetch GC details if basics missing
    let resolvedGcId = gcId;
    let resolvedCnNumber = cnNumber;
    let resolvedBookingId = bookingId;
    let resolvedTripId = tripId;
    let resolvedFromBranchId = fromBranchId;
    let resolvedToBranchId = toBranchId;
    let resolvedClientId = clientId;
    let resolvedCompanyId = companyId;

    if (!resolvedGcId || !resolvedCnNumber || !resolvedFromBranchId || !resolvedToBranchId || !resolvedCompanyId) {
        const gc = await client.OM_CN_Header.findFirst({
            where: {
                ...(resolvedGcId ? { id: resolvedGcId } : { gcNumber: resolvedCnNumber })
            },
            select: {
                id: true,
                gcNumber: true,
                bookingId: true,
                bookingBranchId: true,
                deliveryBranchId: true,
                servingBranchId: true,
                clientId: true,
                companyId: true,
            }
        });
        if (gc) {
            resolvedGcId = gc.id;
            resolvedCnNumber = gc.gcNumber;
            resolvedBookingId = resolvedBookingId || gc.bookingId;
            resolvedFromBranchId = resolvedFromBranchId || gc.bookingBranchId || gc.servingBranchId;
            resolvedToBranchId = resolvedToBranchId || gc.deliveryBranchId;
            resolvedClientId = resolvedClientId || gc.clientId;
            resolvedCompanyId = resolvedCompanyId || gc.companyId;
        }
    }

    if (!resolvedGcId || !resolvedCnNumber) return null;

    const coords = await resolveLocationCoordinates(client, {
        branchId: resolvedFromBranchId,
        locationName,
        latitude,
        longitude
    });

    const enrichedMetadata = {
        ...(metadata || {}),
        ...(coords.latitude !== null ? { latitude: coords.latitude } : {}),
        ...(coords.longitude !== null ? { longitude: coords.longitude } : {})
    };

    const trackingRemarks = formatTrackingRemarks(status, eventTitle, remarks, enrichedMetadata);

    const baseData = {
        cnNumber: resolvedCnNumber,
        status: status || "ACTIVE",
        gcId: resolvedGcId,
        bookingId: resolvedBookingId || null,
        tripId: resolvedTripId || null,
        fromBranchId: resolvedFromBranchId || "N/A",
        toBranchId: resolvedToBranchId || resolvedFromBranchId || "N/A",
        remarks: trackingRemarks,
        timeStamp: new Date(),
        createdBy: resolvedCreatedBy,
        createdById: resolvedCreatedById,
        createdByRole: resolvedCreatedByRole,
        clientId: resolvedClientId !== undefined && resolvedClientId !== null ? Number(resolvedClientId) : 1000,
        companyId: resolvedCompanyId || "N/A",
    };

    const cnTrack = await client.VB_CN_Track.create({
        data: baseData
    });

    // Auto-cascade to Order Tracking if linked
    if (syncOrder && resolvedBookingId) {
        try {
            await trackingHelper.recordOrderTrack({
                bookingId: resolvedBookingId,
                status,
                eventCode: eventCode || "CN_UPDATED",
                eventTitle: eventTitle || `CN ${resolvedCnNumber}: ${status}`,
                currentLocation: locationName || resolvedFromBranchId,
                remarks: trackingRemarks,
                metadata: {
                    cnNumber: resolvedCnNumber,
                    tripId: resolvedTripId,
                    ...(metadata || {})
                },
                user,
                createdById: resolvedCreatedById,
                createdBy: resolvedCreatedBy,
                createdByRole: resolvedCreatedByRole,
                clientId: resolvedClientId,
                companyId: resolvedCompanyId,
                oM_CN_HeaderId: resolvedGcId,
                oPS_PE_TRIP_HEADERId: resolvedTripId,
                tx: client,
            });
        } catch (cascadeErr) {
            console.warn(`[trackingHelper] Cascade to OrderTrack failed for bookingId ${resolvedBookingId}:`, cascadeErr.message);
        }
    }

    return cnTrack;
};

/**
 * Record Fleet Trip Tracking Event
 */
trackingHelper.recordTripTrack = async ({
    tripId,
    tripNumber,
    status = "Active",
    recordType = "STATUS",
    recordValue = null,
    statusId = null,
    eventId = null,
    eventCode = null,
    eventTitle = null,
    source,
    destination,
    currentLocation,
    remarks,
    metadata = null,
    latitude = null,
    longitude = null,
    user = null,
    createdById,
    createdBy,
    createdByRole,
    clientId,
    companyId,
    tx = null,
    cascadeToConsignments = true,
} = {}) => {
    if (!tripId && !tripNumber) return null;
    const client = tx || prisma;

    const resolvedCreatedBy = createdBy || user?.name || "System";
    const resolvedCreatedById = createdById || user?.id || "System";
    const resolvedCreatedByRole = createdByRole || user?.role || "System";

    // Fetch trip basics if missing
    let resolvedTripId = tripId;
    let resolvedTripNumber = tripNumber;
    let resolvedSource = source;
    let resolvedDestination = destination;
    let resolvedCurrentLocation = currentLocation;
    let resolvedClientId = clientId;
    let resolvedCompanyId = companyId;

    if (!resolvedTripId || !resolvedTripNumber || !resolvedSource || !resolvedDestination || !resolvedCompanyId) {
        const trip = await client.OPS_PE_TRIP_HEADER.findFirst({
            where: {
                ...(resolvedTripId ? { id: resolvedTripId } : { tripNumber: resolvedTripNumber })
            },
            select: {
                id: true,
                tripNumber: true,
                source: true,
                destination: true,
                clientId: true,
                companyId: true,
            }
        });
        if (trip) {
            resolvedTripId = trip.id;
            resolvedTripNumber = trip.tripNumber;
            resolvedSource = resolvedSource || trip.source || "N/A";
            resolvedDestination = resolvedDestination || trip.destination || "N/A";
            resolvedCurrentLocation = resolvedCurrentLocation || resolvedSource;
            resolvedClientId = resolvedClientId || trip.clientId;
            resolvedCompanyId = resolvedCompanyId || trip.companyId;
        }
    }

    if (!resolvedTripId || !resolvedTripNumber) return null;

    const coords = await resolveLocationCoordinates(client, {
        branchId: resolvedCurrentLocation || resolvedSource,
        locationName: resolvedCurrentLocation,
        latitude,
        longitude
    });

    const enrichedMetadata = {
        ...(metadata || {}),
        ...(coords.latitude !== null ? { latitude: coords.latitude } : {}),
        ...(coords.longitude !== null ? { longitude: coords.longitude } : {})
    };

    const trackingRemarks = formatTrackingRemarks(status, eventTitle, remarks, enrichedMetadata);
    const resolvedRecordValue = recordValue || status || eventCode || recordType;

    const baseData = {
        tripId: resolvedTripId,
        tripNumber: resolvedTripNumber,
        recordType: recordType || "STATUS",
        recordValue: String(resolvedRecordValue),
        statusId: statusId || null,
        eventId: eventId || null,
        source: resolvedSource || "N/A",
        destination: resolvedDestination || "N/A",
        currentLocation: resolvedCurrentLocation || resolvedSource || "N/A",
        remarks: trackingRemarks,
        createdBy: resolvedCreatedBy,
        createdById: resolvedCreatedById,
        createdByRole: resolvedCreatedByRole,
        clientId: Number(resolvedClientId) || 1000,
        companyId: resolvedCompanyId || "N/A",
    };

    const tripTrack = await client.VB_Trip_Track.create({
        data: baseData
    });

    // Auto-cascade to all loaded Consignment Notes (CNs) on this Trip
    if (cascadeToConsignments && resolvedTripId) {
        try {
            // Find all loaded GCs on this trip via bookingJobs and hubLoadings
            const tripDetails = await client.OPS_PE_TRIP_HEADER.findUnique({
                where: { id: resolvedTripId },
                select: {
                    bookingJobs: {
                        select: {
                            goodsConsignment: {
                                select: { id: true, gcNumber: true, bookingId: true }
                            }
                        }
                    },
                    hubLoadings: {
                        select: {
                            details: {
                                select: {
                                    gc: {
                                        select: { id: true, gcNumber: true, bookingId: true }
                                    }
                                }
                            }
                        }
                    }
                }
            });

            const loadedGCs = [];
            const seenIds = new Set();

            (tripDetails?.bookingJobs || []).forEach(bj => {
                const gc = bj.goodsConsignment;
                if (gc?.id && !seenIds.has(gc.id)) {
                    seenIds.add(gc.id);
                    loadedGCs.push(gc);
                }
            });

            (tripDetails?.hubLoadings || []).forEach(hl => {
                (hl.details || []).forEach(d => {
                    const gc = d.gc;
                    if (gc?.id && !seenIds.has(gc.id)) {
                        seenIds.add(gc.id);
                        loadedGCs.push(gc);
                    }
                });
            });

            for (const gc of loadedGCs) {
                await trackingHelper.recordCNTrack({
                    gcId: gc.id,
                    cnNumber: gc.gcNumber,
                    status: `Trip ${status}`,
                    eventCode: eventCode || "TRIP_UPDATE",
                    eventTitle: eventTitle || `Trip ${resolvedTripNumber}: ${status}`,
                    locationName: resolvedCurrentLocation,
                    tripId: resolvedTripId,
                    bookingId: gc.bookingId,
                    remarks: `Trip ${resolvedTripNumber} - ${trackingRemarks}`,
                    metadata: {
                        tripNumber: resolvedTripNumber,
                        ...(metadata || {})
                    },
                    user,
                    createdById: resolvedCreatedById,
                    createdBy: resolvedCreatedBy,
                    createdByRole: resolvedCreatedByRole,
                    clientId: resolvedClientId,
                    companyId: resolvedCompanyId,
                    tx: client,
                    syncOrder: true,
                    syncTrip: false, // Prevent circular sync
                });
            }
        } catch (cascadeErr) {
            console.warn(`[trackingHelper] Cascade from Trip to CNs failed for tripId ${resolvedTripId}:`, cascadeErr.message);
        }
    }

    return tripTrack;
};

module.exports = trackingHelper;
