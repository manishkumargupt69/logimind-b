const prisma = require("../../../../shared/prisma/prisma");

const vehicleEventService = {};

/**
 * Record a vehicle event into OPS_FLT_Vehicle_Event
 */
vehicleEventService.recordVehicleEvent = async (tx, eventData) => {
    const client = tx || prisma;
    return client.OPS_FLT_Vehicle_Event.create({
        data: {
            vehicleId: eventData.vehicleId,
            vehicleNumber: eventData.vehicleNumber,
            eventId: eventData.eventId || null,
            eventCode: eventData.eventCode || null,
            eventName: eventData.eventName,
            eventDate: eventData.eventDate ? new Date(eventData.eventDate) : new Date(),
            tripId: eventData.tripId || null,
            tripNumber: eventData.tripNumber || null,
            remark: eventData.remark || null,
            clientId: Number(eventData.clientId),
            companyId: eventData.companyId || null,
            createdBy: eventData.createdBy,
            createdById: eventData.createdById,
            createdByRole: eventData.createdByRole,
        },
    });
};

module.exports = vehicleEventService;
