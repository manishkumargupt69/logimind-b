const prisma = require("../../../shared/prisma/prisma");

const trackingRepository = {};

trackingRepository.findGcWithTimeline = async ({ trackingNumber, clientId, companyId }) => {
    const scopedWhere = {
        ...(clientId !== undefined && clientId !== null ? { clientId: Number(clientId) } : {}),
        ...(companyId ? { companyId } : {}),
    };

    // 1. Find the GC header
    const gc = await prisma.OM_CN_Header.findFirst({
        where: {
            gcNumber: trackingNumber,
            ...scopedWhere,
        },
        include: {
            company: { select: { id: true, name: true, phone: true, email: true } },
            gcType: { select: { codeValue: true, description: true } },
            gcStatus: { select: { codeValue: true, description: true } },
            bookingBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            servingBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            deliveryBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            customer: { select: { id: true, name: true, code: true } },
            booking: {
                select: {
                    id: true,
                    bookingNo: true,
                    customerName: true,
                    consignorName: true,
                    consigneeName: true,
                    totalWeight: true,
                    totalPackages: true,
                }
            },
            shipmentDetails: {
                select: {
                    id: true,
                    weight: true,
                    totalWeight: true,
                    weightUom: true,
                    totalVolume: true,
                }
            }
        }
    });

    if (!gc) return null;

    // 2. Fetch timeline from VB_CN_Track
    const tracks = await prisma.VB_CN_Track.findMany({
        where: {
            OR: [
                { cnNumber: gc.gcNumber },
                { gcId: gc.id }
            ]
        },
        include: {
            fromBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            toLocation: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            trip: {
                select: {
                    id: true,
                    tripNumber: true,
                    vehicleNumber: true,
                    driverName: true,
                    vehicle: { select: { vehicleNumber: true } },
                    driver: { select: { name: true } },
                }
            }
        },
        orderBy: { timeStamp: "asc" }
    });

    return { gc, tracks };
};

trackingRepository.findOrderWithTimeline = async ({ trackingNumber, clientId, companyId }) => {
    const scopedWhere = {
        ...(clientId !== undefined && clientId !== null ? { clientId: Number(clientId) } : {}),
        ...(companyId ? { companyId } : {}),
    };

    // 1. Find Booking
    const booking = await prisma.OM_BR_Header.findFirst({
        where: {
            bookingNo: trackingNumber,
            ...scopedWhere,
        },
        include: {
            company: { select: { id: true, name: true, phone: true, email: true } },
            brStatus: { select: { codeValue: true, description: true } },
            bookingBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            servingBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            deliveryBranch: { select: { id: true, branchName: true, branchCode: true, latitude: true, longitude: true } },
            gcs: {
                select: {
                    id: true,
                    gcNumber: true,
                    totalPackages: true,
                    totalWeight: true,
                    gcStatus: { select: { codeValue: true } }
                }
            }
        }
    });

    if (!booking) return null;

    // 2. Fetch timeline from VB_Order_Track
    const tracks = await prisma.VB_Order_Track.findMany({
        where: {
            OR: [
                { bookingNo: booking.bookingNo },
                { bookingId: booking.id }
            ]
        },
        include: {
            OPS_PE_TRIP_HEADER: {
                select: {
                    id: true,
                    tripNumber: true,
                    vehicleNumber: true,
                    driverName: true,
                }
            },
            OM_CN_Header: {
                select: {
                    id: true,
                    gcNumber: true,
                }
            }
        },
        orderBy: { createdAt: "asc" }
    });

    return { booking, tracks };
};

trackingRepository.findTripWithTimeline = async ({ trackingNumber, clientId, companyId }) => {
    const scopedWhere = {
        ...(clientId !== undefined && clientId !== null ? { clientId: Number(clientId) } : {}),
        ...(companyId ? { companyId } : {}),
    };

    // 1. Find Trip
    const trip = await prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            tripNumber: trackingNumber,
            ...scopedWhere,
        },
        include: {
            vehicle: { select: { id: true, vehicleNumber: true } },
            driver: { select: { id: true, name: true, mobile: true } },
            routeSegment: {
                orderBy: { sequence: "asc" },
                select: {
                    id: true,
                    sequence: true,
                    location: true,
                    branchId: true,
                    lat: true,
                    lng: true,
                    vehicleArrivedAt: true,
                    vehicleDepartedAt: true,
                    remarks: true,
                }
            },
            bookingJobs: {
                include: {
                    goodsConsignment: {
                        select: {
                            id: true,
                            gcNumber: true,
                            totalPackages: true,
                            totalWeight: true,
                            booking: { select: { id: true, bookingNo: true } }
                        }
                    }
                }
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
                                    booking: { select: { id: true, bookingNo: true } }
                                }
                            }
                        }
                    }
                }
            }
        }
    });

    if (!trip) return null;

    // 2. Fetch timeline from VB_Trip_Track
    const tracks = await prisma.VB_Trip_Track.findMany({
        where: {
            OR: [
                { tripNumber: trip.tripNumber },
                { tripId: trip.id }
            ]
        },
        include: {
            tripEvent: { select: { id: true, eventName: true, eventCode: true, remark: true } },
            status: { select: { id: true, codeValue: true, description: true } }
        },
        orderBy: { createdAt: "asc" }
    });

    return { trip, tracks };
};

trackingRepository.detectTrackingType = async ({ trackingNumber, clientId, companyId }) => {
    const scopedWhere = {
        ...(clientId !== undefined && clientId !== null ? { clientId: Number(clientId) } : {}),
        ...(companyId ? { companyId } : {}),
    };

    // 1. Check GC
    const gc = await prisma.OM_CN_Header.findFirst({
        where: { gcNumber: trackingNumber, ...scopedWhere },
        select: { id: true }
    });
    if (gc) return "CN";

    // 2. Check Booking
    const booking = await prisma.OM_BR_Header.findFirst({
        where: { bookingNo: trackingNumber, ...scopedWhere },
        select: { id: true }
    });
    if (booking) return "ORDER";

    // 3. Check Trip
    const trip = await prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: { tripNumber: trackingNumber, ...scopedWhere },
        select: { id: true }
    });
    if (trip) return "TRIP";

    // Check tracking tables directly
    const cnTrack = await prisma.VB_CN_Track.findFirst({
        where: { cnNumber: trackingNumber },
        select: { id: true }
    });
    if (cnTrack) return "CN";

    const orderTrack = await prisma.VB_Order_Track.findFirst({
        where: { bookingNo: trackingNumber },
        select: { id: true }
    });
    if (orderTrack) return "ORDER";

    const tripTrack = await prisma.VB_Trip_Track.findFirst({
        where: { tripNumber: trackingNumber },
        select: { id: true }
    });
    if (tripTrack) return "TRIP";

    return null;
};

module.exports = trackingRepository;
