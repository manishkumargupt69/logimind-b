const trackingRepository = require("./tracking.repository");
const AppError = require('../../../shared/errors/AppError');
const {
    processHistory,
    buildLiveTrackingResponse,
    buildVehicleDetailResponse,
    buildTripTrackingResponse,
    buildPlaybackResponse,
    buildPlaybackDetailResponse,
    buildLiveTripPathResponse,
} = require("./tracking.mapper");

const trackingService = {};

trackingService.getLive = async ({ clientId, filters = {} }) => {
    const vehicles = await trackingRepository.findLiveVehicles(clientId, filters);
    return buildLiveTrackingResponse(vehicles);
};

trackingService.getVehicleDetail = async ({ clientId, vehicleNumber }) => {
    if (!vehicleNumber) {
        throw AppError.badRequest("Vehicle number is required");
    }

    const vehicle = await trackingRepository.findVehicleCurrentStatus(clientId, vehicleNumber);
    if (!vehicle) {
        throw AppError.notFound("Vehicle not found");
    }

    return buildVehicleDetailResponse(vehicle);
};

trackingService.getHistory = async ({ clientId, vehicleNumber, startDate, endDate }) => {
    if (!vehicleNumber) {
        throw AppError.badRequest("Vehicle number is required");
    }
    if (!startDate) {
        throw AppError.badRequest("Start date is required");
    }
    if (!endDate) {
        throw AppError.badRequest("End date is required");
    }

    const locations = await trackingRepository.findHistory(clientId, vehicleNumber, startDate, endDate);
    if (!locations.length) {
        return { message: "No GPS data found for this range", data: null };
    }

    return { message: "History data", data: processHistory(locations) };
};

trackingService.getTripTracking = async ({ clientId, tripId, startDate, endDate }) => {
    if (!tripId) {
        throw AppError.badRequest("Trip ID is required");
    }

    const trip = await trackingRepository.findTripById(tripId);
    if (!trip) {
        throw AppError.notFound("Trip not found");
    }

    const vehicleNumber = trip.vehicleNumber || trip.vehicle?.vehicleNumber;
    if (!vehicleNumber) {
        throw AppError.notFound("No vehicle linked to this trip");
    }

    const fromDate = startDate ? new Date(startDate) : trip.startDate;
    const toDate = endDate ? new Date(endDate) : trip.endDate || new Date();

    if (!fromDate) {
        throw AppError.badRequest("Trip start date not set, please provide startDate in query");
    }

    const historyData = await trackingService.getHistory({
        clientId,
        vehicleNumber,
        startDate: fromDate,
        endDate: toDate,
    });

    return buildTripTrackingResponse(trip, vehicleNumber, historyData);
};

trackingService.getPlayback = async ({ clientId, payload = {} }) => {
    const { vehicleId, vehicleNo, fromDate, toDate } = payload;

    if (!vehicleNo && !vehicleId) {
        throw AppError.badRequest("Vehicle number or vehicle ID is required");
    }
    if (!fromDate) {
        throw AppError.badRequest("From date is required");
    }
    if (!toDate) {
        throw AppError.badRequest("To date is required");
    }

    const parsedFrom = new Date(fromDate);
    const parsedTo = new Date(toDate);

    if (isNaN(parsedFrom.getTime())) {
        throw AppError.badRequest("Invalid fromDate format");
    }
    if (isNaN(parsedTo.getTime())) {
        throw AppError.badRequest("Invalid toDate format");
    }
    if (parsedFrom > parsedTo) {
        throw AppError.badRequest("fromDate cannot be after toDate");
    }

    const vehicle = await trackingRepository.findVehicle(clientId, { vehicleId, vehicleNo });

    let resolvedVehicleNumber = vehicleNo ? String(vehicleNo).trim() : null;
    let resolvedVehicleId = vehicleId ? String(vehicleId).trim() : null;

    if (vehicle) {
        resolvedVehicleNumber = vehicle.vehicleNumber || resolvedVehicleNumber;
        resolvedVehicleId = vehicle.vehicleId || resolvedVehicleId;
    } else if (!resolvedVehicleNumber) {
        throw AppError.notFound("Vehicle not found");
    }

    const locations = await trackingRepository.findPlaybackGpsData(
        clientId,
        resolvedVehicleNumber,
        parsedFrom,
        parsedTo
    );

    const message = locations.length > 0
        ? "Playback data retrieved successfully"
        : "No GPS playback data found for this range";

    return {
        message,
        data: buildPlaybackResponse({
            vehicleId: resolvedVehicleId,
            vehicleNo: resolvedVehicleNumber,
            fromDate: parsedFrom.toISOString(),
            toDate: parsedTo.toISOString(),
            locations,
        }),
    };
};

trackingService.getPlaybackDetail = async ({ clientId, payload = {} }) => {
    const { vehicleId, vehicleNo, fromDate, toDate } = payload;

    if (!vehicleNo && !vehicleId) {
        throw AppError.badRequest("Vehicle number or vehicle ID is required");
    }
    if (!fromDate) {
        throw AppError.badRequest("From date is required");
    }
    if (!toDate) {
        throw AppError.badRequest("To date is required");
    }

    const parsedFrom = new Date(fromDate);
    const parsedTo = new Date(toDate);

    if (isNaN(parsedFrom.getTime())) {
        throw AppError.badRequest("Invalid fromDate format");
    }
    if (isNaN(parsedTo.getTime())) {
        throw AppError.badRequest("Invalid toDate format");
    }
    if (parsedFrom > parsedTo) {
        throw AppError.badRequest("fromDate cannot be after toDate");
    }

    const vehicle = await trackingRepository.findVehicle(clientId, { vehicleId, vehicleNo });

    let resolvedVehicleNumber = vehicleNo ? String(vehicleNo).trim() : null;
    let resolvedVehicleId = vehicleId ? String(vehicleId).trim() : null;

    if (vehicle) {
        resolvedVehicleNumber = vehicle.vehicleNumber || resolvedVehicleNumber;
        resolvedVehicleId = vehicle.vehicleId || resolvedVehicleId;
    } else if (!resolvedVehicleNumber) {
        throw AppError.notFound("Vehicle not found");
    }

    const locations = await trackingRepository.findPlaybackGpsData(
        clientId,
        resolvedVehicleNumber,
        parsedFrom,
        parsedTo
    );

    return {
        message: "Journey details fetched successfully",
        data: buildPlaybackDetailResponse({
            vehicleId: resolvedVehicleId,
            vehicleNo: resolvedVehicleNumber,
            fromDate: parsedFrom.toISOString(),
            toDate: parsedTo.toISOString(),
            locations,
        }),
    };
};

trackingService.getLiveTripPath = async ({ clientId, vehicleNumber }) => {
    if (!vehicleNumber || !String(vehicleNumber).trim()) {
        throw AppError.badRequest("Vehicle number is required");
    }

    const vehicle = await trackingRepository.findVehicleCurrentStatusByNumber(clientId, vehicleNumber);
    if (!vehicle) {
        throw AppError.notFound("Vehicle not found");
    }

    const trip = vehicle.tripId
        ? await trackingRepository.findLiveTripById(vehicle.tripId)
        : await trackingRepository.findActiveTripByVehicleNumber(clientId, vehicle.vehicleNumber);
    const normalizedStatus = String(trip?.status?.codeValue || "").trim().toLowerCase();
    if (!trip || trip.endDate || ["cancelled", "canceled", "ended", "completed"].includes(normalizedStatus)) {
        throw AppError.notFound("No active live trip found for this vehicle");
    }

    const fromDate = trip.startDate || trip.tripPlanStartDate || trip.createdAt;
    const toDate = vehicle.trackingTime ? new Date(vehicle.trackingTime) : new Date();
    const locations = fromDate && fromDate <= toDate
        ? await trackingRepository.findPlaybackGpsData(clientId, vehicle.vehicleNumber, fromDate, toDate)
        : [];

    return buildLiveTripPathResponse({ vehicle, trip, locations });
};

module.exports = trackingService;



