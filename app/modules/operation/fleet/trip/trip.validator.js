const AppError = require("../../../../shared/errors/AppError");

const ensureString = (value, field) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        throw AppError.badRequest(`${field} is required`);
    }
};

const ensureDate = (value, field) => {
    ensureString(value, field);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw AppError.badRequest(`${field} must be a valid date`);
    }
};

const ensureOptionalDate = (value, field) => {
    if (value === undefined || value === null || value === "") return;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw AppError.badRequest(`${field} must be a valid date`);
    }
};

const ensureObject = (value, fieldName) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
    }
};

const ensureNonEmptyString = (value, fieldName) => {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
};

const ensureValidDate = (value, fieldName) => {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
};

const ensureArray = (value, fieldName) => {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
};

const ensureOptionalNumber = (value, fieldName) => {
    if (value === undefined || value === null || value === "") return;
    if (Number.isNaN(Number(value))) {
        throw AppError.badRequest(`${fieldName} must be a valid number`);
    }
};

const ensureOptionalStringArray = (value, fieldName) => {
    if (value === undefined || value === null) return;
    ensureArray(value, fieldName);
    value.forEach((item, index) => {
        if (item === undefined || item === null || String(item).trim() === "") {
            throw AppError.badRequest(`${fieldName}[${index}] must be a non-empty string`);
        }
    });
};

const ensureRouteSegment = (value) => {
    if (value === undefined || value === null) return;
    ensureArray(value, "routeSegment");
    value.forEach((segment, index) => {
        if (!segment || typeof segment !== "object" || Array.isArray(segment)) {
            throw AppError.badRequest(`routeSegment[${index}] must be an object`);
        }

        const hasFrom = segment.from !== undefined && segment.from !== null && String(segment.from).trim() !== "";
        const hasTo = segment.to !== undefined && segment.to !== null && String(segment.to).trim() !== "";
        const hasLocation = segment.location !== undefined && segment.location !== null && String(segment.location).trim() !== "";

        if (hasFrom || hasTo) {
            ensureString(segment.from, `routeSegment[${index}].from`);
            ensureString(segment.to, `routeSegment[${index}].to`);
            return;
        }

        if (!hasLocation) {
            throw AppError.badRequest(`routeSegment[${index}] must include either from/to or location`);
        }

        [
            "sequence",
            "lat",
            "lng",
            "pickupWeight",
            "distance",
            "duration",
            "deliveryWeight",
            "loadCns",
            "unloadCns",
            "balanceWeight",
        ].forEach((field) => {
            const value = segment[field];
            const isMissing = !Object.prototype.hasOwnProperty.call(segment, field)
                || value === null
                || value === "";

            if (isMissing) {
                throw AppError.badRequest(`routeSegment[${index}].${field} is required`);
            }
        });

        [
            "sequence",
            "lat",
            "lng",
            "pickupWeight",
            "distance",
            "duration",
            "deliveryWeight",
            "balanceWeight",
        ].forEach((field) => ensureOptionalNumber(segment[field], `routeSegment[${index}].${field}`));

        ensureOptionalStringArray(segment.loadCns, `routeSegment[${index}].loadCns`);
        ensureOptionalStringArray(segment.unloadCns, `routeSegment[${index}].unloadCns`);
    });
};

const ensureOptionalNonEmptyString = (value, fieldName) => {
    if (value !== undefined && value !== null) {
        ensureNonEmptyString(value, fieldName);
    }
};

const ROUTE_SEGMENT_EVENT_TYPES = [
    "ARRIVE",
    "LOAD",
    "UNLOAD",
    "DEPARTURE",
    "LOAD_START",
    "LOAD_END",
    "UNLOAD_START",
    "UNLOAD_END",
    "SKIP",
    "RESCHEDULE",
];

function validateAllocateTripPayload(body = {}) {
    if (!body.vehicleTypeId && !body.vehicleTypeName) {
        throw AppError.badRequest("vehicleTypeId or vehicleTypeName is required");
    }

    ensureString(body.source, "source");
    ensureString(body.destination, "destination");
    ensureString(body.routeName, "routeName");
    ensureString(body.loadStatus, "loadStatus");
    ensureRouteSegment(body.routeSegment);
    ensureOptionalDate(body.startDate, "startDate");
    ensureOptionalDate(body.tripPlanStartDate, "tripPlanStartDate");
    ensureOptionalDate(body.endDate, "endDate");
}

function validateFetchTripJobsPayload(body = {}) {
    ensureObject(body, "request body");
    const hasCnIds = body.cnIds !== undefined && body.cnIds !== null;
    if (hasCnIds) {
        ensureArray(body.cnIds, "cnIds");
        if (!body.cnIds.length) {
            throw AppError.badRequest("cnIds must not be empty");
        }
        body.cnIds.forEach((cnId, index) => {
            ensureNonEmptyString(cnId, `cnIds[${index}]`);
        });
        if (body.source !== undefined) ensureString(body.source, "source");
        if (body.destination !== undefined) ensureString(body.destination, "destination");
        if (body.via !== undefined) ensureArray(body.via, "via");
        if (body.legBehavior !== undefined) ensureArray(body.legBehavior, "legBehavior");
    } else {
        ensureString(body.source, "source");
        ensureString(body.destination, "destination");
        ensureArray(body.via, "via");
        ensureArray(body.legBehavior, "legBehavior");
    }
}

function validateUpdateTripPayload(body = {}) {
    if (!body || Object.keys(body).length === 0) {
        throw AppError.badRequest("Update payload is required");
    }

    ensureRouteSegment(body.routeSegment);
    ensureArray(body.jobIds, "jobIds");
    ensureArray(body.jobNames, "jobNames");
}

function validateAllocateResourcesPayload(body = {}) {
    ensureObject(body, "request body");
    ensureOptionalNonEmptyString(body.nextStatusId, "nextStatusId");

    if (body.lastResponseDate !== undefined) {
        ensureValidDate(body.lastResponseDate, "lastResponseDate");
    }

    if (body.vehicleSuppliers !== undefined) {
        ensureObject(body.vehicleSuppliers, "vehicleSuppliers");
        ensureArray(body.vehicleSuppliers.suppliers, "vehicleSuppliers.suppliers");
    }

    if (body.handlers !== undefined) {
        ensureObject(body.handlers, "handlers");
        ensureArray(body.handlers.details, "handlers.details");
        ensureArray(body.handlers.suppliers, "handlers.suppliers");
    }

    if (body.equipments !== undefined) {
        ensureObject(body.equipments, "equipments");
        ensureArray(body.equipments.details, "equipments.details");
        ensureArray(body.equipments.suppliers, "equipments.suppliers");
    }
}

function validateAddTripEventPayload(body = {}) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.tripId, "tripId");
    const hasEvent = Boolean(body.eventId || body.eventName);
    const hasSubEvent = Boolean(body.sbEventId || body.subEventId || body.subEventName);
    if (!hasEvent && !hasSubEvent) {
        throw AppError.badRequest("eventId, eventName, or subEventId/sbEventId is required");
    }
    if (body.eventId) ensureNonEmptyString(body.eventId, "eventId");
    if (body.eventName) ensureNonEmptyString(body.eventName, "eventName");
    if (body.sbEventId) ensureNonEmptyString(body.sbEventId, "sbEventId");
    if (body.subEventId) ensureNonEmptyString(body.subEventId, "subEventId");
    ensureValidDate(body.eventDate, "eventDate");
}

function validateEndDatePayload(body = {}) {
    ensureObject(body, "request body");
    ensureValidDate(body.endDate, "endDate");
    ensureOptionalNonEmptyString(body.nextStatusId, "nextStatusId");
}

function validateStartDatePayload(body = {}) {
    ensureObject(body, "request body");
    ensureValidDate(body.startDate, "startDate");
    ensureOptionalNonEmptyString(body.nextStatusId, "nextStatusId");
}

function validateCancelTripPayload(body = {}) {
    ensureObject(body, "request body");
    ensureOptionalNonEmptyString(body.reason, "reason");
    ensureOptionalNonEmptyString(body.nextStatusId, "nextStatusId");
}

function validateRouteSegmentEventPayload(body = {}) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.eventType, "eventType");

    if (body.eventId !== undefined && body.eventId !== null) {
        ensureNonEmptyString(body.eventId, "eventId");
    }
    if (body.sbEventId !== undefined && body.sbEventId !== null) {
        ensureNonEmptyString(body.sbEventId, "sbEventId");
    }
    if (body.subEventId !== undefined && body.subEventId !== null) {
        ensureNonEmptyString(body.subEventId, "subEventId");
    }

    if (body.bayId !== undefined && body.bayId !== null && body.bayId !== "") {
        ensureNonEmptyString(body.bayId, "bayId");
    }

    const eventType = String(body.eventType).trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!ROUTE_SEGMENT_EVENT_TYPES.includes(eventType)) {
        throw AppError.badRequest(`eventType must be one of: ${ROUTE_SEGMENT_EVENT_TYPES.join(", ")}`);
    }

    if (body.data !== undefined) {
        if (["LOAD", "UNLOAD", "LOAD_START", "LOAD_END", "UNLOAD_START", "UNLOAD_END"].includes(eventType)) {
            ensureArray(body.data, "data");
            if (!body.data.length) throw AppError.badRequest("data must be a non-empty array");
            body.data.forEach((item, index) => {
                ensureObject(item, `data[${index}]`);
                ensureNonEmptyString(item.cnNumber, `data[${index}].cnNumber`);

                const rawDate = eventType.startsWith("LOAD")
                    ? (item.loadDateTime || item.eventDateTime)
                    : (item.unloadDateTime || item.eventDateTime);

                ensureValidDate(
                    rawDate,
                    eventType.startsWith("LOAD") ? `data[${index}].loadDateTime` : `data[${index}].unloadDateTime`,
                );

                if (eventType.startsWith("UNLOAD")) {
                    if (item.podStatus !== undefined && item.podStatus !== null) {
                        ensureNonEmptyString(item.podStatus, `data[${index}].podStatus`);
                    }

                    if (item.podDocuments !== undefined && !Array.isArray(item.podDocuments)) {
                        throw AppError.badRequest(`data[${index}].podDocuments must be an array`);
                    }

                    if (item.bayId !== undefined && item.bayId !== null && item.bayId !== "") {
                        ensureNonEmptyString(item.bayId, `data[${index}].bayId`);
                    }
                }

                if (item.ghus !== undefined && item.ghus !== null && !Array.isArray(item.ghus)) {
                    throw AppError.badRequest(`data[${index}].ghus must be an array`);
                }
            });
        } else if (eventType === "RESCHEDULE") {
            ensureObject(body.data, "data");
            ensureArray(body.data.sequence, "data.sequence");
            if (!body.data.sequence.length) throw AppError.badRequest("data.sequence must be a non-empty array");
            body.data.sequence.forEach((segId, index) => {
                ensureNonEmptyString(segId, `data.sequence[${index}]`);
            });
        } else {
            ensureObject(body.data, "data");
            const dateVal = body.data.eventDateTime || body.data.loadDateTime || body.data.unloadDateTime;
            if (dateVal !== undefined && dateVal !== null && dateVal !== "") {
                ensureValidDate(dateVal, "data.eventDateTime");
            }
        }
    } else {
        ensureOptionalDate(body.eventDate, "eventDate");
        ensureOptionalStringArray(body.cnNumbers, "cnNumbers");
        ensureOptionalNonEmptyString(body.remarks, "remarks");
    }
}

function validateTranshipmentPayload(body = {}) {
    ensureNonEmptyString(body.tripId, "tripId");
    ensureNonEmptyString(body.fromCity, "fromCity");
    ensureNonEmptyString(body.toCity, "toCity");
    ensureNonEmptyString(body.vehicleId, "vehicleId");

    if (body.driverId !== undefined && body.driverId !== null) {
        ensureNonEmptyString(body.driverId, "driverId");
    }

    if (body.km === undefined && body.remainingKm === undefined) {
        throw AppError.badRequest("km is required");
    }
    if (body.km !== undefined) {
        ensureOptionalNumber(body.km, "km");
    }
    if (body.remainingKm !== undefined) {
        ensureOptionalNumber(body.remainingKm, "remainingKm");
    }

    ensureOptionalDate(body.transhipmentDateTime, "transhipmentDateTime");
    ensureOptionalNonEmptyString(body.reason, "reason");
    ensureOptionalNonEmptyString(body.remarks, "remarks");

    if (!Array.isArray(body.shiftedGhus) || body.shiftedGhus.length === 0) {
        throw AppError.badRequest("shiftedGhus must be a non-empty array");
    }

    body.shiftedGhus.forEach((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
            throw AppError.badRequest(`shiftedGhus[${index}] must be an object`);
        }
        ensureNonEmptyString(item.cnNumber, `shiftedGhus[${index}].cnNumber`);
        if (item.ghuSl === undefined || item.ghuSl === null || String(item.ghuSl).trim() === "") {
            throw AppError.badRequest(`shiftedGhus[${index}].ghuSl is required`);
        }
    });

    if (body.routeSegment !== undefined) {
        ensureRouteSegment(body.routeSegment);
    }
}

module.exports = {
    validateAllocateTripPayload,
    validateFetchTripJobsPayload,
    validateUpdateTripPayload,
    validateAllocateResourcesPayload,
    validateAddTripEventPayload,
    validateEndDatePayload,
    validateStartDatePayload,
    validateCancelTripPayload,
    validateRouteSegmentEventPayload,
    validateTranshipmentPayload,
    validateUploadTripDocumentsPayload,
};

function validateUploadTripDocumentsPayload(body) {
    if (!body || typeof body !== "object") {
        throw AppError.badRequest("Invalid request payload");
    }
    ensureNonEmptyString(body.tripId, "tripId");
}

