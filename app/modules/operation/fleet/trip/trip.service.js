const prisma = require("../../../../shared/prisma/prisma");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const approvalFlowService = require("../../../../shared/helpers/approvalFlowService");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const resourceTripRepository = require("./trip.repository");
const tripSheetRepository = require("../tripSheet/tripSheet.repository");
const {
    mapHandlerDetails,
    mapEquipmentDetails,
    mapTripResponse,
    mapTripListResponse,
    mapJobResponsePayload,
    normalizeLegBehavior,
    normalizeLocationText,
} = require("./trip.mapper");
const tripRepository = require("./trip.repository");
const { buildCnInvData } = require("../../orderManagement/gc/gc.mapper");
const gcService = require("../../orderManagement/gc/gc.service");
const suffixGcHelper = require("../../orderManagement/gc/suffixGc.helper");
const {
    recordHubInventoryMovement,
    summarizeHubCnInvActiveState,
    fetchTripHubTransactionSnapshots,
    normalizeInventoryToken,
} = require("../../hub/hubMovement.helpers");
const depsService = require("../../orderManagement/deps/deps.service");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const vehicleEventService = require("../vehicleEvent/vehicleEvent.service");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");

const normalizeArray = (value) => Array.isArray(value) ? value.filter(Boolean) : [];
const CANCELLED_STATUS_VALUES = ["Cancelled", "Canceled"];
const TRIP_JOB_STANDARD_LEG_BEHAVIORS = ["PICKUP", "LINEHAUL", "DELIVERY", "PD"];

const RESOURCE_OWNERSHIP = { OWN: "Own", DEDICATED: "Dedicated", MARKET: "Market", CONTRACTED: "Contracted" };

const TRIP_TRANSITION_PREFERENCES = {
    ALLOCATION: ["Released", "Allocated"],
    RELEASE: ["Released"],
    START: ["Started"],
    END: ["Ended"],
    CANCEL: ["Cancelled", "Canceled"],
};

const resolveInitialTripStatus = async ({ tx, clientId, companyId }) => {
    const createdStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TripStatus",
            codeValue: "Created",
            OR: [{ clientId }, { clientId: 1000 }],
            deleted: false,
        },
        select: { id: true, codeValue: true },
    });

    if (createdStatus) return createdStatus;

    throw AppError.unprocessable("'Created' status not found under TripStatus. Please configure it in General Codes.");
};

const resolveNextTripStatusFromHandler = async ({
    tx,
    currentStatus,
    nextStatusId,
    preferredCodeValues = [],
    clientId,
    companyId,
    actionLabel,
}) => {
    const allowed = await statusHandlerService.getAllowedNextStatuses({
        documentType: "Trip",
        currentStatus,
        clientId,
        companyId,
        tx,
    });

    const options = allowed?.nextStatuses || [];
    if (!options.length) {
        throw AppError.unprocessable(`No next status configured in status handler for ${actionLabel}`);
    }

    if (nextStatusId) {
        const selected = options.find((status) => status.id === nextStatusId);
        if (!selected) {
            throw AppError.unprocessable(`Provided nextStatusId is not allowed for ${actionLabel}`);
        }
        return selected;
    }

    const isCancelAction = preferredCodeValues.some((p) =>
        CANCELLED_STATUS_VALUES.some((c) => c.toLowerCase() === String(p).trim().toLowerCase())
    );

    // Case-insensitive match on preferredCodeValues
    const preferredStatus = preferredCodeValues
        .map((codeValue) => {
            const target = String(codeValue).trim().toLowerCase();
            return options.find(
                (status) => status.codeValue && status.codeValue.trim().toLowerCase() === target
            );
        })
        .find(Boolean);

    if (preferredStatus) return preferredStatus;

    // Filter out Cancelled options if this is NOT a cancel action
    const nonCancelledOptions = options.filter(
        (status) => !CANCELLED_STATUS_VALUES.some((c) => c.toLowerCase() === status.codeValue?.trim().toLowerCase())
    );

    // If specific transition was requested (e.g. END, START), NEVER return Cancelled status
    if (!isCancelAction && preferredCodeValues.length > 0) {
        if (nonCancelledOptions.length === 1 && preferredCodeValues.some((p) => String(p).trim().toLowerCase() === nonCancelledOptions[0].codeValue?.trim().toLowerCase())) {
            return nonCancelledOptions[0];
        }
        // Throw so caller's fallback can resolve from GeneralCode
        throw AppError.unprocessable(`No preferred status [${preferredCodeValues.join(", ")}] configured in status handler for ${actionLabel}`);
    }

    if (!isCancelAction && nonCancelledOptions.length > 0) {
        return nonCancelledOptions[0];
    }

    if (options.length === 1) return options[0];

    return options[0];
};

const resolveTripStatusByCodeValues = async (tx, { codeValues, clientId }) => {
    const statuses = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: "TripStatus",
            OR: [{ clientId }, { clientId: 1000 }],
            deleted: false,
            isActive: true,
        },
        select: { id: true, codeValue: true },
    });

    return codeValues
        .map((codeValue) => {
            const target = String(codeValue).trim().toLowerCase();
            return statuses.find((status) => status.codeValue && status.codeValue.trim().toLowerCase() === target);
        })
        .find(Boolean);
};

const resolveTripEndedStatus = async (tx, { clientId = 1000, companyId = null, createdBy = "System", createdById = "System", createdByRole = "System" } = {}) => {
    let endedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TripStatus",
            codeValue: { in: ["Ended", "ended", "ENDED"] },
            OR: [{ clientId: Number(clientId) || 1000 }, { clientId: 1000 }],
            deleted: false,
            isActive: true,
        },
        select: { id: true, codeValue: true },
    });

    if (endedStatus) return endedStatus;

    const existingAny = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "TripStatus",
            codeValue: { in: ["Ended", "ended", "ENDED"] },
            OR: [{ clientId: Number(clientId) || 1000 }, { clientId: 1000 }],
        },
    });

    if (existingAny) {
        return tx.MST_GBL_GeneralCode.update({
            where: { id: existingAny.id },
            data: {
                deleted: false,
                isActive: true,
                codeValue: "Ended",
            },
            select: { id: true, codeValue: true },
        });
    }

    return tx.MST_GBL_GeneralCode.create({
        data: {
            moduleName: "Trip",
            codeType: "TripStatus",
            codeValue: "Ended",
            description: "Trip Ended",
            isActive: true,
            clientId: 1000,
            companyId: companyId || null,
            createdBy: createdBy || "System",
            createdById: createdById || "System",
            createdByRole: createdByRole || "System",
            deleted: false,
        },
        select: { id: true, codeValue: true },
    });
};

const resolveCancelTripStatus = async ({
    tx,
    currentStatus,
    nextStatusId,
    clientId,
    companyId,
}) => {
    if (nextStatusId) {
        const selectedStatus = await tx.MST_GBL_GeneralCode.findFirst({
            where: {
                id: nextStatusId,
                codeType: "TripStatus",
                OR: [{ clientId }, { clientId: 1000 }],
                deleted: false,
                isActive: true,
            },
            select: { id: true, codeValue: true },
        });

        if (!selectedStatus) throw AppError.notFound("Cancel status not found");
        if (!CANCELLED_STATUS_VALUES.includes(selectedStatus.codeValue)) {
            throw AppError.badRequest("nextStatusId must be a Cancelled status for trip cancel");
        }

        return selectedStatus;
    }

    const allowed = await statusHandlerService.getAllowedNextStatuses({
        documentType: "Trip",
        currentStatus,
        clientId,
        companyId,
        tx,
    });

    const configuredCancelStatus = (allowed?.nextStatuses || [])
        .find((status) => CANCELLED_STATUS_VALUES.includes(status.codeValue));

    if (configuredCancelStatus) return configuredCancelStatus;

    const defaultCancelStatus = await resolveTripStatusByCodeValues(tx, {
        codeValues: CANCELLED_STATUS_VALUES,
        clientId,
    });

    if (!defaultCancelStatus) {
        throw AppError.notFound("Cancelled trip status is not configured");
    }

    return defaultCancelStatus;
};

const validateTripStatusTransition = async ({ tx, currentStatus, nextStatus, clientId, companyId }) => {
    if (!currentStatus || !nextStatus || currentStatus === nextStatus) return;

    await statusHandlerService.validateNextStatusTransition({
        documentType: "Trip",
        currentStatus,
        nextStatus,
        clientId,
        companyId,
        tx,
    });
};

const isTripLockedForGeneralUpdate = (trip) => {
    if (!trip) return false;
    if (trip.isCancelled) return true;

    return Boolean(trip.endDate);
};

const upsertBidSuppliers = async (tx, bidId, suppliers, statusId) => {
    const supplierArray = Array.isArray(suppliers) ? suppliers : (suppliers ? [suppliers] : []);
    const keepVendorIds = compactUnique(
        supplierArray.map((s) => (typeof s === "string" ? s : (s?.vendorId || s?.id)))
    );

    const removedSuppliers = await tx.OPS_BID_Supplier.findMany({
        where: {
            bidId,
            ...(keepVendorIds.length > 0 ? { vendorId: { notIn: keepVendorIds } } : {}),
        },
        select: { id: true },
    });

    if (removedSuppliers.length > 0) {
        const removedSupplierIds = removedSuppliers.map((s) => s.id);

        await Promise.all([
            tx.OPS_PE_Trip_Vehicle_Info.deleteMany({
                where: { bidSupplierId: { in: removedSupplierIds } },
            }),
            tx.OPS_PE_Trip_Handler_Info.deleteMany({
                where: { bidSupplierId: { in: removedSupplierIds } },
            }),
            tx.OPS_PE_Trip_Equipment_Info.deleteMany({
                where: { bidSupplierId: { in: removedSupplierIds } },
            }),
            tx.OPS_BID_Supplier_Response.deleteMany({
                where: { bidSupplierId: { in: removedSupplierIds } },
            }),
            tx.OPS_PE_TRIP_HEADER.updateMany({
                where: { selectedBidSupplierId: { in: removedSupplierIds } },
                data: { selectedBidSupplierId: null },
            }),
            tx.OPS_PE_Trip_Handler_Header_Detail.updateMany({
                where: { selectedBidSupplierId: { in: removedSupplierIds } },
                data: { selectedBidSupplierId: null },
            }),
            tx.OPS_PE_Trip_Equipment_Header_Detail.updateMany({
                where: { selectedBidSupplierId: { in: removedSupplierIds } },
                data: { selectedBidSupplierId: null },
            }),
        ]);

        await tx.OPS_BID_Supplier.deleteMany({
            where: { id: { in: removedSupplierIds } },
        });
    }

    for (const supplier of supplierArray) {
        await resourceTripRepository.upsertBidSupplier(tx, bidId, supplier, statusId);
    }
};

const tripInclude = {
    status: { select: { id: true, codeValue: true } },
    vehicleType: { select: { id: true, vehicleType: true } },
    route: { select: { id: true, name: true } },
    customer: { select: { id: true, name: true, code: true, nameCode: true } },
    vehicle: {
        select: {
            id: true,
            vehicleNumber: true,
            gpsLastLocation: true,
            gpsLastLocationTime: true,
            vehicleStatus: { select: { codeValue: true } },
            currentGPSStatus: {
                select: {
                    lat: true,
                    lng: true,
                    address: true,
                },
                take: 1,
                orderBy: { updatedAt: "desc" },
            },
        },
    },
    driver: { select: { id: true, name: true, nameCode: true, mobile: true } },
    tripSheet: { select: { id: true, tripSheetNumber: true } },
    bookingJobs: { select: { id: true, jobName: true, status: true } },
    routeSegment: {
        orderBy: { sequence: "asc" },
        include: {
            operationEvents: { orderBy: { eventDateTime: "desc" } },
        },
    },
    tripEvents: {
        orderBy: { eventDate: "desc" },
        include: {
            event: {
                select: {
                    id: true,
                    eventCode: true,
                    nameCode: true,
                    eventName: { select: { id: true, codeValue: true } },
                },
            },
        },
    },
    tripSubEvents: {
        orderBy: { eventDate: "desc" },
        include: {
            sbEvent: {
                select: {
                    id: true,
                    subEventCode: true,
                    nameCode: true,
                    eventId: true,
                    event: {
                        select: {
                            id: true,
                            eventCode: true,
                            nameCode: true,
                            eventName: { select: { id: true, codeValue: true } },
                        },
                    },
                    subEventName: { select: { id: true, codeValue: true } },
                },
            },
        },
    },
    depsIncidents: {
        include: {
            depsIncidentStatus: { select: { id: true, codeValue: true } },
            depsReason: { select: { id: true, codeValue: true } },
        },
    },
};

const parseDate = (value, fieldName) => {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw AppError.badRequest(`${fieldName} must be a valid date`);
    }
    return date;
};

const resolveLastResponseDate = (value) => {
    if (!value) return new Date(Date.now() + 24 * 60 * 60 * 1000);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw AppError.badRequest("lastResponseDate must be a valid date");
    }
    return date;
};

const parsePositiveInteger = (value, fieldName, defaultValue, maxValue) => {
    const parsed = value === undefined || value === null || value === ""
        ? defaultValue
        : Number(value);

    if (!Number.isInteger(parsed) || parsed < 1) {
        throw AppError.badRequest(`${fieldName} must be a positive integer`);
    }

    return maxValue ? Math.min(parsed, maxValue) : parsed;
};

const normalizeLookupValue = (value) => String(value || "").trim();

const isUuidLike = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));

const compactUnique = (values) => [...new Set(values.filter(Boolean))];

const DEFAULT_TX_OPTIONS = { maxWait: 15000, timeout: 60000 };

const ROUTE_SEGMENT_EVENT_TYPES = {
    ARRIVE: { field: "vehicleArrivedAt", label: "Arrived" },
    LOAD: { field: "loadEndAt", label: "Loaded", cnField: "loadCns" },
    UNLOAD: { field: "unloadEndAt", label: "Unloaded", cnField: "unloadCns" },
    DEPARTURE: { field: "vehicleDepartedAt", label: "Departed" },
    LOAD_START: { field: "loadStartAt", label: "Load start", cnField: "loadCns" },
    LOAD_END: { field: "loadEndAt", label: "Load end", cnField: "loadCns" },
    UNLOAD_START: { field: "unloadStartAt", label: "Unload start", cnField: "unloadCns" },
    UNLOAD_END: { field: "unloadEndAt", label: "Unload end", cnField: "unloadCns" },
    SKIP: { field: "remarks", label: "Segment Skipped" },
    RESCHEDULE: { field: "remarks", label: "Rescheduled" },
};

const compactUniqueLocationNames = (locations) => compactUnique(
    locations.flatMap((location) => (
        location.type === "BRANCH"
            ? [
                location.input,
                location.label,
                location.branch?.branchName,
                location.branch?.branchCode,
                location.branch?.nameCode,
            ]
            : [
                location.input,
                location.label,
                location.city?.name,
            ]
    ))
);

const buildLocationTextFilters = (names, fields = ["from", "to"]) => (
    compactUnique(names).flatMap((name) => fields.map((field) => ({
        [field]: { contains: name, mode: "insensitive" },
    })))
);

const isUuidString = (id) => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

const sanitizeHandlerDetailsForeignKeys = async (tx, details = []) => {
    const vendorEmpIds = new Set();
    const empIds = new Set();

    details.forEach((detail) => {
        detail.handlerInfo?.forEach((info) => {
            if (info.vendorEmployeeId) {
                if (isUuidString(info.vendorEmployeeId)) vendorEmpIds.add(info.vendorEmployeeId);
                else info.vendorEmployeeId = null;
            }
            if (info.employeeId) {
                if (isUuidString(info.employeeId)) empIds.add(info.employeeId);
                else info.employeeId = null;
            }
        });
    });

    const validVendorEmpIds = new Set();
    if (vendorEmpIds.size > 0) {
        const found = await tx.MST_ACT_Vendor_Team.findMany({
            where: { id: { in: Array.from(vendorEmpIds) } },
            select: { id: true },
        });
        found.forEach((row) => validVendorEmpIds.add(row.id));
    }

    const validEmpIds = new Set();
    if (empIds.size > 0) {
        const found = await tx.MST_ADM_Employee.findMany({
            where: { id: { in: Array.from(empIds) } },
            select: { id: true },
        });
        found.forEach((row) => validEmpIds.add(row.id));
    }

    details.forEach((detail) => {
        detail.handlerInfo?.forEach((info) => {
            if (info.vendorEmployeeId && !validVendorEmpIds.has(info.vendorEmployeeId)) {
                info.vendorEmployeeId = null;
            }
            if (info.employeeId && !validEmpIds.has(info.employeeId)) {
                info.employeeId = null;
            }
        });
    });

    return details;
};

const resolveTripJobLocation = async (tx, { value, clientId, companyId, fieldName }) => {
    const lookup = normalizeLookupValue(value);
    if (!lookup) throw AppError.badRequest(`${fieldName} is required`);

    const branchWhere = isUuidLike(lookup)
        ? { id: lookup }
        : {
            OR: [
                { branchName: { equals: lookup, mode: "insensitive" } },
                { branchCode: { equals: lookup, mode: "insensitive" } },
                { nameCode: { equals: lookup, mode: "insensitive" } },
            ],
        };

    const branch = await tx.MST_ADM_Branch.findFirst({
        where: {
            ...branchWhere,
            clientId,
            companyId,
        },
        select: {
            id: true,
            branchName: true,
            branchCode: true,
            nameCode: true,
            cityId: true,
        },
    });

    if (branch) {
        const cityConfig = branch.cityId
            ? await tx.MST_ADM_GEO_City_ClientWise.findFirst({
                where: {
                    cityId: branch.cityId,
                    clientId,
                    companyId,
                },
                include: {
                    city: { select: { id: true, name: true } },
                    pickupBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
                    deliveryBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
                    hub: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
                },
            })
            : null;

        return {
            input: value,
            type: "BRANCH",
            branchId: branch.id,
            pickupBranchId: cityConfig?.pickupBranchId || branch.id,
            deliveryBranchId: cityConfig?.deliveryBranchId || branch.id,
            hubId: cityConfig?.hubId || null,
            label: branch.nameCode || branch.branchName || branch.branchCode,
            branch,
            city: cityConfig?.city || null,
            pickupBranch: cityConfig?.pickupBranch || null,
            deliveryBranch: cityConfig?.deliveryBranch || null,
            hub: cityConfig?.hub || null,
        };
    }

    const cityWhere = isUuidLike(lookup)
        ? { cityId: lookup }
        : {
            city: {
                is: {
                    OR: [
                        { name: { equals: lookup, mode: "insensitive" } },
                    ],
                },
            },
        };

    const cityConfig = await tx.MST_ADM_GEO_City_ClientWise.findFirst({
        where: {
            ...cityWhere,
            clientId,
            companyId,
        },
        include: {
            city: { select: { id: true, name: true } },
            pickupBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
            deliveryBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
            hub: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
        },
    });

    if (!cityConfig) {
        const cityObj = await tx.MST_ADM_GEO_City.findFirst({
            where: { name: { equals: lookup, mode: "insensitive" } },
            select: { id: true, name: true },
        });

        if (cityObj) {
            const cityBranch = await tx.MST_ADM_Branch.findFirst({
                where: { cityId: cityObj.id, clientId, companyId },
                select: { id: true, branchName: true, branchCode: true, nameCode: true },
            }) || await tx.MST_ADM_Branch.findFirst({
                where: { clientId, companyId },
                select: { id: true, branchName: true, branchCode: true, nameCode: true },
            });

            if (cityBranch) {
                return {
                    input: value,
                    type: "CITY",
                    cityId: cityObj.id,
                    branchId: cityBranch.id,
                    pickupBranchId: cityBranch.id,
                    deliveryBranchId: cityBranch.id,
                    hubId: cityBranch.id,
                    label: cityObj.name || lookup,
                    city: cityObj,
                    pickupBranch: cityBranch,
                    deliveryBranch: cityBranch,
                    hub: cityBranch,
                };
            }
        }

        throw AppError.notFound(`${fieldName} branch or city not found`);
    }

    const fallbackBranchId = cityConfig.pickupBranchId || cityConfig.deliveryBranchId || cityConfig.hubId;
    if (!fallbackBranchId) {
        const cityBranch = await tx.MST_ADM_Branch.findFirst({
            where: { cityId: cityConfig.cityId, clientId, companyId },
            select: { id: true },
        }) || await tx.MST_ADM_Branch.findFirst({
            where: { clientId, companyId },
            select: { id: true },
        });

        if (!cityBranch) {
            throw AppError.unprocessable(`${fieldName} city does not have pickup, delivery, or hub branch configured`);
        }

        cityConfig.pickupBranchId = cityBranch.id;
        cityConfig.deliveryBranchId = cityBranch.id;
        cityConfig.hubId = cityBranch.id;
    }

    return {
        input: value,
        type: "CITY",
        cityId: cityConfig.cityId,
        branchId: fallbackBranchId,
        pickupBranchId: cityConfig.pickupBranchId || fallbackBranchId,
        deliveryBranchId: cityConfig.deliveryBranchId || fallbackBranchId,
        hubId: cityConfig.hubId || null,
        label: cityConfig.city?.name || lookup,
        city: cityConfig.city,
        pickupBranch: cityConfig.pickupBranch,
        deliveryBranch: cityConfig.deliveryBranch,
        hub: cityConfig.hub,
    };
};

const getJobBranchMatches = (job, branchIds) => {
    const ids = new Set(branchIds);
    return [
        job.branchId,
        job.bookingRequest?.bookingBranchId,
        job.bookingRequest?.servingBranchId,
        job.bookingRequest?.deliveryBranchId,
        job.goodsConsignment?.bookingBranchId,
        job.goodsConsignment?.servingBranchId,
        job.goodsConsignment?.deliveryBranchId,
    ].some((id) => id && ids.has(id));
};

const getJobSourceBranchMatches = (job, branchIds) => {
    const ids = new Set(branchIds);
    return [
        job.branchId,
        job.bookingRequest?.bookingBranchId,
        job.bookingRequest?.servingBranchId,
        job.goodsConsignment?.bookingBranchId,
        job.goodsConsignment?.servingBranchId,
    ].some((id) => id && ids.has(id));
};

const getJobDestinationBranchMatches = (job, branchIds) => {
    const ids = new Set(branchIds);
    return [
        job.bookingRequest?.deliveryBranchId,
        job.goodsConsignment?.deliveryBranchId,
    ].some((id) => id && ids.has(id));
};

const getSourceBranchIdsForLocations = (locations = []) => compactUnique(
    locations.flatMap((location) => [
        location.branchId,
        location.pickupBranchId,
    ])
);

const getDestinationBranchIdsForLocations = (locations = []) => compactUnique(
    locations.flatMap((location) => [
        location.deliveryBranchId,
        location.branchId,
    ])
);

const getJobTextLocationMatches = (job, names, fields = ["from", "to"]) => {
    const normalizedNames = new Set(names.map(normalizeLocationText).filter(Boolean));
    if (!normalizedNames.size) return false;

    return fields.some((field) => {
        const normalizedJobText = normalizeLocationText(job[field]);
        if (!normalizedJobText) return false;

        return normalizedNames.has(normalizedJobText);
    });
};

const getShipPointCityNames = (job, role) => compactUnique([
    job.bookingRequest?.[role]?.city?.name,
    job.goodsConsignment?.[role]?.city?.name,
]);

const isCityNameMatch = (cityNames, locationNames) => {
    const normalizedLocations = new Set(locationNames.map(normalizeLocationText).filter(Boolean));
    if (!normalizedLocations.size) return false;

    return cityNames.some((cityName) => {
        const normalizedCity = normalizeLocationText(cityName);
        if (!normalizedCity) return false;

        return normalizedLocations.has(normalizedCity);
    });
};

const isJobTextMatchingShipPoint = (text, job, role) => {
    const normalizedText = normalizeLocationText(text);
    if (!normalizedText) return true;

    const shipPointIdentifiers = compactUnique([
        job.bookingRequest?.[role]?.name,
        job.bookingRequest?.[role]?.code,
        job.bookingRequest?.[role]?.nameCode,
        job.goodsConsignment?.[role]?.name,
        job.goodsConsignment?.[role]?.code,
        job.goodsConsignment?.[role]?.nameCode,
    ]).map(normalizeLocationText).filter(Boolean);

    return shipPointIdentifiers.includes(normalizedText);
};

const isJobSourceMatch = (job, locations = [], { allowShipPointCity = false } = {}) => {
    const locationNames = compactUniqueLocationNames(locations);
    const branchIds = getSourceBranchIdsForLocations(locations);

    if (getJobTextLocationMatches(job, locationNames, ["from"])) return true;
    if (
        allowShipPointCity
        && isJobTextMatchingShipPoint(job.from, job, "consignor")
        && isCityNameMatch(getShipPointCityNames(job, "consignor"), locationNames)
    ) {
        return true;
    }

    const hasExplicitFrom = Boolean(normalizeLocationText(job.from));
    if (!hasExplicitFrom && getJobSourceBranchMatches(job, branchIds)) return true;
    return false;
};

const isJobDestinationMatch = (job, locations = [], { allowShipPointCity = false } = {}) => {
    const locationNames = compactUniqueLocationNames(locations);
    const branchIds = getDestinationBranchIdsForLocations(locations);

    if (getJobTextLocationMatches(job, locationNames, ["to"])) return true;
    if (
        allowShipPointCity
        && isJobTextMatchingShipPoint(job.to, job, "consignee")
        && isCityNameMatch(getShipPointCityNames(job, "consignee"), locationNames)
    ) {
        return true;
    }

    const hasExplicitTo = Boolean(normalizeLocationText(job.to));
    if (!hasExplicitTo && getJobDestinationBranchMatches(job, branchIds)) return true;
    return false;
};

const isLinehaulRouteMatch = (job, routeLocations) => {
    let fromIndex = -1;
    let toIndex = -1;

    for (let idx = 0; idx < routeLocations.length; idx++) {
        const loc = routeLocations[idx];
        if (fromIndex === -1 && isJobSourceMatch(job, [loc], { allowShipPointCity: false })) {
            fromIndex = idx;
        }
        if (isJobDestinationMatch(job, [loc], { allowShipPointCity: false })) {
            toIndex = idx;
        }
    }

    return fromIndex !== -1 && toIndex !== -1 && fromIndex < toIndex;
};

const isPickupJobMatch = (job, sourceLocations, targetLocations) => {
    return isJobSourceMatch(job, sourceLocations, { allowShipPointCity: true })
        && isJobDestinationMatch(job, targetLocations, { allowShipPointCity: false });
};

const isDeliveryJobMatch = (job, sourceLocations, targetLocations) => {
    return isJobSourceMatch(job, sourceLocations, { allowShipPointCity: false })
        && isJobDestinationMatch(job, targetLocations, { allowShipPointCity: true });
};

const getShipPointCityBranch = (job, role, branchKey) => {
    const shipPoint = job.goodsConsignment?.[role] || job.bookingRequest?.[role];
    const cityConfig = shipPoint?.city?.clientWiseCity?.[0];
    return {
        branchId: cityConfig?.[`${branchKey}Id`] || null,
        branch: cityConfig?.[branchKey] || null,
    };
};

const isShipPointCityBranchMatch = (job, role, branchKey, locations = []) => {
    const { branchId, branch } = getShipPointCityBranch(job, role, branchKey);
    if (!branchId && !branch) return false;

    const targetBranchIds = new Set(
        branchKey === "pickupBranch"
            ? getSourceBranchIdsForLocations(locations)
            : getDestinationBranchIdsForLocations(locations)
    );
    if (branchId && targetBranchIds.has(branchId)) return true;

    const targetNames = new Set(
        compactUniqueLocationNames(locations).map(normalizeLocationText).filter(Boolean)
    );
    const branchNames = compactUnique([
        branch?.branchName,
        branch?.branchCode,
        branch?.nameCode,
    ]).map(normalizeLocationText).filter(Boolean);

    return branchNames.some((name) => targetNames.has(name));
};

const isPickupAndDeliveryJobMatch = (job, sourceLocations, targetLocations) => {
    return isShipPointCityBranchMatch(job, "consignor", "pickupBranch", sourceLocations)
        && isShipPointCityBranchMatch(job, "consignee", "deliveryBranch", targetLocations);
};

const formatMergedAddress = ({ address1, address2, city, state, postalCode }) => {
    const parts = [
        address1,
        address2,
        typeof city === "object" ? city?.name : city,
        typeof state === "object" ? state?.name : state,
        typeof postalCode === "object" ? (postalCode?.code || postalCode?.name) : postalCode,
    ]
        .map((item) => (item ? String(item).trim() : ""))
        .filter(Boolean);

    return parts.length ? parts.join(", ") : null;
};

const mapBranchLocation = (branch) => {
    if (!branch) return null;
    const address1 = branch.branchAddress1 || branch.address1 || null;
    const address2 = branch.branchAddress2 || branch.address2 || null;
    const address = formatMergedAddress({
        address1,
        address2,
        city: branch.city,
        state: branch.state,
        postalCode: branch.postalCode,
    });

    return {
        locationType: "BRANCH",
        id: branch.id,
        nameCode: branch.nameCode,
        branchName: branch.branchName,
        branchCode: branch.branchCode,
        address1,
        address2,
        address,
        latitude: branch.latitude ?? null,
        longitude: branch.longitude ?? null,
    };
};

const mapShipPointLocation = (shipPoint) => {
    if (!shipPoint) return null;
    const address1 = shipPoint.address1 || null;
    const address2 = shipPoint.address2 || null;
    const address = formatMergedAddress({
        address1,
        address2,
        city: shipPoint.city,
        state: shipPoint.state,
        postalCode: shipPoint.postalCode,
    });

    return {
        locationType: "SHIP_POINT",
        id: shipPoint.id,
        nameCode: shipPoint.nameCode,
        name: shipPoint.name,
        code: shipPoint.code,
        address1,
        address2,
        address,
        latitude: shipPoint.latitude ?? null,
        longitude: shipPoint.longitude ?? null,
    };
};

const locationHasCoordinates = (location) => location?.latitude != null && location?.longitude != null;

const matchesBranchLocationText = (value, branch) => {
    const normalizedValue = normalizeLocationText(value);
    if (!normalizedValue || !branch) return false;

    return [branch.nameCode, branch.branchName, branch.branchCode]
        .some((item) => normalizeLocationText(item) === normalizedValue);
};

const matchesShipPointLocationText = (value, shipPoint) => {
    const normalizedValue = normalizeLocationText(value);
    if (!normalizedValue || !shipPoint) return false;

    return [
        shipPoint.nameCode,
        shipPoint.name,
        shipPoint.code,
        shipPoint.locationName,
        shipPoint.address1,
        shipPoint.address2,
    ].some((item) => normalizeLocationText(item) === normalizedValue);
};

const normalizeRouteSegment = (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (!Array.isArray(value)) {
        throw AppError.badRequest("routeSegment must be an array");
    }

    const numberFields = [
        "sequence",
        "lat",
        "lng",
        "pickupWeight",
        "distance",
        "duration",
        "deliveryWeight",
        "balanceWeight",
    ];
    const arrayFields = ["loadCns", "unloadCns"];
    const requiredStopFields = [
        "sequence",
        "location",
        "lat",
        "lng",
        "pickupWeight",
        "distance",
        "duration",
        "deliveryWeight",
        "loadCns",
        "unloadCns",
        "balanceWeight",
    ];

    return value.map((segment, index) => {
        if (!segment || typeof segment !== "object" || Array.isArray(segment)) {
            throw AppError.badRequest(`routeSegment[${index}] must be an object`);
        }

        const from = String(segment.from || "").trim();
        const to = String(segment.to || "").trim();
        const location = String(segment.location || "").trim();
        const normalizedSegment = Object.fromEntries(
            Object.entries(segment).filter(([, item]) => item !== undefined)
        );

        numberFields.forEach((field) => {
            if (normalizedSegment[field] === undefined || normalizedSegment[field] === null || normalizedSegment[field] === "") {
                return;
            }

            const numericValue = Number(normalizedSegment[field]);
            if (Number.isNaN(numericValue)) {
                throw AppError.badRequest(`routeSegment[${index}].${field} must be a valid number`);
            }
            normalizedSegment[field] = numericValue;
        });

        arrayFields.forEach((field) => {
            if (normalizedSegment[field] === undefined) {
                return;
            }

            if (normalizedSegment[field] === null || !Array.isArray(normalizedSegment[field])) {
                throw AppError.badRequest(`routeSegment[${index}].${field} must be an array`);
            }

            normalizedSegment[field] = normalizedSegment[field]
                .map((item) => String(item || "").trim())
                .filter(Boolean);
        });

        if (from || to) {
            if (!from || !to) {
                throw AppError.badRequest(`routeSegment[${index}] must include non-empty from and to`);
            }
            return { ...normalizedSegment, from, to };
        }

        if (!location) {
            throw AppError.badRequest(`routeSegment[${index}] must include either from/to or location`);
        }

        requiredStopFields.forEach((field) => {
            const item = normalizedSegment[field];
            const isMissing = !Object.prototype.hasOwnProperty.call(normalizedSegment, field)
                || item === null
                || item === "";

            if (isMissing) {
                throw AppError.badRequest(`routeSegment[${index}].${field} is required`);
            }
        });

        return { ...normalizedSegment, location };
    });
};

const resolveRouteSegmentBranch = async (tx, segment, { clientId, companyId }) => {
    if (!segment) return null;
    if (segment.branchId) {
        return tx.MST_ADM_Branch.findFirst({
            where: {
                id: segment.branchId,
                clientId,
                ...(companyId ? { companyId } : {}),
            },
            select: { id: true, zoneId: true },
        });
    }

    const location = String(segment.location || segment.from || "").trim();
    if (!location) return null;

    return tx.MST_ADM_Branch.findFirst({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            OR: [
                { branchName: { equals: location, mode: "insensitive" } },
                { branchCode: { equals: location, mode: "insensitive" } },
                { nameCode: { equals: location, mode: "insensitive" } },
            ],
        },
        select: { id: true, zoneId: true },
    });
};

const mapRouteSegmentRow = async (tx, segment, context) => {
    const branch = await resolveRouteSegmentBranch(tx, segment, context);
    const sequence = segment.sequence === undefined || segment.sequence === null || segment.sequence === ""
        ? context.index + 1
        : Number(segment.sequence);
    const location = String(segment.location || segment.from || "").trim();

    return {
        tripId: context.tripId,
        sequence,
        location,
        branchId: branch?.id || segment.branchId || null,
        lat: segment.lat ?? null,
        lng: segment.lng ?? null,
        pickupWeight: segment.pickupWeight ?? 0,
        deliveryWeight: segment.deliveryWeight ?? 0,
        balanceWeight: segment.balanceWeight ?? 0,
        distance: segment.distance ?? 0,
        duration: segment.duration ?? 0,
        loadCns: Array.isArray(segment.loadCns) ? segment.loadCns : [],
        unloadCns: Array.isArray(segment.unloadCns) ? segment.unloadCns : [],
        clientId: context.clientId,
        companyId: context.companyId || null,
        createdBy: context.createdBy,
        createdById: context.createdById,
        createdByRole: context.createdByRole,
    };
};

const syncRouteSegmentRows = async (tx, { tripId, routeSegment, clientId, companyId, createdBy, createdById, createdByRole }) => {
    if (routeSegment === undefined) return;

    await tx.OPS_PE_TRIP_Route_Segment.deleteMany({ where: { tripId } });

    if (!Array.isArray(routeSegment) || routeSegment.length === 0) return;

    for (const [index, segment] of routeSegment.entries()) {
        const row = await mapRouteSegmentRow(tx, segment, {
            tripId,
            index,
            clientId,
            companyId,
            createdBy,
            createdById,
            createdByRole,
        });

        await tx.OPS_PE_TRIP_Route_Segment.create({ data: row });
    }
};

const syncTripCnTracking = async (tx, { trip, routeSegment, jobs, clientId, companyId, createdBy, createdById, createdByRole }) => {
    const rawCnNumbers = [];
    if (Array.isArray(routeSegment)) {
        for (const seg of routeSegment) {
            const loads = parseCnList(seg.loadCns);
            const unloads = parseCnList(seg.unloadCns);
            rawCnNumbers.push(...loads, ...unloads);
        }
    }

    const uniqueCnNumbers = [...new Set(rawCnNumbers.map((c) => String(c || "").trim()).filter(Boolean))];
    const uniqueGcIds = Array.isArray(jobs)
        ? [...new Set(jobs.map((j) => j.gcId).filter(Boolean))]
        : [];
    const uniqueBookingIds = Array.isArray(jobs)
        ? [...new Set(jobs.map((j) => j.bookingRequestId).filter(Boolean))]
        : [];

    const whereConditions = [];
    if (uniqueCnNumbers.length > 0) {
        whereConditions.push({ gcNumber: { in: uniqueCnNumbers } });
    }
    if (uniqueGcIds.length > 0) {
        whereConditions.push({ id: { in: uniqueGcIds } });
    }
    if (uniqueBookingIds.length > 0) {
        whereConditions.push({ bookingId: { in: uniqueBookingIds } });
    }

    if (whereConditions.length === 0) return;

    const cns = await tx.OM_CN_Header.findMany({
        where: {
            OR: whereConditions,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            gcNumber: true,
            bookingId: true,
            bookingBranchId: true,
            servingBranchId: true,
            deliveryBranchId: true,
            clientId: true,
            companyId: true,
        },
    });

    for (const cn of cns) {
        const existingTrack = await tx.VB_CN_Track.findFirst({
            where: {
                gcId: cn.id,
                tripId: trip.id,
                status: "Trip Planned",
            },
        });
        if (existingTrack) continue;

        await commonUtility.CNTracking({
            cnNumber: cn.gcNumber,
            status: "Trip Planned",
            fromBranchId: trip.branchId || cn.servingBranchId || cn.bookingBranchId,
            toBranchId: cn.deliveryBranchId || trip.branchId || cn.servingBranchId,
            createdBy: createdBy || "System",
            createdById: createdById || "System",
            createdByRole: createdByRole || "System",
            remarks: `Planned in Trip ${trip.tripNumber}`,
            gcId: cn.id,
            bookingId: cn.bookingId,
            tripId: trip.id,
            clientId: clientId || cn.clientId,
            companyId: companyId || cn.companyId,
            tx,
            syncOrderTracking: true,
        });
    }
};

const parseSegmentEventType = (eventType) => {
    const normalized = String(eventType || "").trim().toUpperCase();
    const config = ROUTE_SEGMENT_EVENT_TYPES[normalized];
    if (!config) {
        throw AppError.badRequest(`eventType must be one of: ${Object.keys(ROUTE_SEGMENT_EVENT_TYPES).join(", ")}`);
    }
    return { eventType: normalized, config };
};

const ROUTE_SEGMENT_LOAD_UNLOAD_EVENTS = new Set([
    "LOAD",
    "UNLOAD",
    "LOAD_START",
    "LOAD_END",
    "UNLOAD_START",
    "UNLOAD_END",
]);

const validateRouteSegmentEventSequence = (segment, eventType, isFirstSegment = false) => {
    if (!segment || eventType === "SKIP" || eventType === "RESCHEDULE") return;

    // ARRIVE should be the first operational milestone for a segment, except optionally on the origin (first segment).
    if (ROUTE_SEGMENT_LOAD_UNLOAD_EVENTS.has(eventType) && !segment.vehicleArrivedAt && !isFirstSegment) {
        throw AppError.badRequest("Arrived event must be recorded before load/unload");
    }

    if (eventType === "DEPARTURE" && !segment.vehicleArrivedAt && !isFirstSegment) {
        throw AppError.badRequest("Arrived event must be recorded before departure");
    }

    if (eventType === "ARRIVE" && segment.vehicleDepartedAt) {
        throw AppError.badRequest("Arrived event cannot be recorded after departure");
    }
};

const resolveSegmentEventCnNumbers = (segment, config, cnNumbers) => {
    if (Array.isArray(cnNumbers)) {
        return compactUnique(cnNumbers.map((item) => String(item || "").trim()));
    }

    if (!config.cnField) return [];

    const segmentCns = segment?.[config.cnField];
    return Array.isArray(segmentCns)
        ? compactUnique(segmentCns.map((item) => String(item || "").trim()))
        : [];
};

const findTrackingBranchIdsForSegment = async (tx, segment, trip, { clientId, companyId }) => {
    const currentBranchId = segment.branchId;
    if (!currentBranchId) {
        return null;
    }

    const [nextSegment, previousSegment] = await Promise.all([
        tx.OPS_PE_TRIP_Route_Segment.findFirst({
            where: {
                tripId: segment.tripId,
                sequence: { gt: segment.sequence },
            },
            orderBy: { sequence: "asc" },
            select: { branchId: true },
        }),
        tx.OPS_PE_TRIP_Route_Segment.findFirst({
            where: {
                tripId: segment.tripId,
                sequence: { lt: segment.sequence },
            },
            orderBy: { sequence: "desc" },
            select: { branchId: true },
        }),
    ]);

    return {
        loadFromBranchId: currentBranchId,
        loadToBranchId: nextSegment?.branchId || currentBranchId || trip.branchId,
        unloadFromBranchId: previousSegment?.branchId || currentBranchId || trip.branchId,
        unloadToBranchId: currentBranchId,
        clientId,
        companyId,
    };
};

const syncCnTrackingForSegmentEvent = async (tx, {
    segment,
    trip,
    eventType,
    eventLabel,
    cnNumbers,
    remarks,
    createdBy,
    createdById,
    createdByRole,
    clientId,
    companyId,
}) => {
    if (!cnNumbers.length) return;

    const branchIds = await findTrackingBranchIdsForSegment(tx, segment, trip, { clientId, companyId });
    const isUnload = eventType.startsWith("UNLOAD");
    const fromBranchId = isUnload ? branchIds?.unloadFromBranchId : branchIds?.loadFromBranchId;
    const toBranchId = isUnload ? branchIds?.unloadToBranchId : branchIds?.loadToBranchId;

    const resolvedFromBranchId = fromBranchId || segment.branchId || trip.branchId;
    const resolvedToBranchId = toBranchId || segment.branchId || trip.branchId;

    if (!resolvedFromBranchId || !resolvedToBranchId) {
        return;
    }

    const gcs = await tx.OM_CN_Header.findMany({
        where: {
            gcNumber: { in: cnNumbers },
            ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: { id: true, gcNumber: true, bookingId: true, clientId: true, companyId: true },
    });

    const gcByNumberMap = new Map(gcs.map((gc) => [gc.gcNumber, gc]));

    for (const cnNumber of cnNumbers) {
        const gc = gcByNumberMap.get(cnNumber);

        if (!gc) throw AppError.notFound(`CN ${cnNumber} not found`);

        await commonUtility.CNTracking({
            cnNumber,
            status: eventLabel,
            fromBranchId: resolvedFromBranchId,
            toBranchId: resolvedToBranchId,
            createdBy,
            createdById,
            createdByRole,
            remarks: remarks || `${eventLabel} at ${segment.location}`,
            gcId: gc.id,
            bookingId: gc.bookingId,
            tripId: trip.id,
            clientId: clientId || gc.clientId,
            companyId: companyId || gc.companyId,
            tx,
            syncTripTracking: false,
        });
    }
};

const handleSkippedLoadAndUnloadOnDepart = async (tx, {
    segment,
    trip,
    clientId,
    companyId,
    createdBy,
    createdById,
    createdByRole,
    isDirectSkip = false,
    skippedCnNumbers = null,
}) => {
    const segmentEvents = await tx.OPS_PE_TRIP_Route_Segment_Event.findMany({
        where: { routeSegmentId: segment.id },
        select: { eventType: true, cnNumber: true },
    });

    const loadedCnSet = new Set();
    const unloadedCnSet = new Set();

    segmentEvents.forEach((evt) => {
        const type = String(evt.eventType || "").toUpperCase();
        if (["LOAD", "LOAD_START", "LOAD_END"].includes(type) && evt.cnNumber) {
            loadedCnSet.add(evt.cnNumber);
        }
        if (["UNLOAD", "UNLOAD_START", "UNLOAD_END"].includes(type) && evt.cnNumber) {
            unloadedCnSet.add(evt.cnNumber);
        }
    });

    const scheduledLoadCns = parseCnList(segment.loadCns);
    const scheduledUnloadCns = parseCnList(segment.unloadCns);

    const isFullyLoaded = Boolean(segment.loadEndAt);
    const skippedLoadCns = (isFullyLoaded && !isDirectSkip)
        ? []
        : (skippedCnNumbers && skippedCnNumbers.length > 0)
            ? scheduledLoadCns.filter((cn) => skippedCnNumbers.includes(cn) && !loadedCnSet.has(cn))
            : scheduledLoadCns.filter((cn) => !loadedCnSet.has(cn));

    const isFullyUnloaded = Boolean(segment.unloadEndAt);
    const skippedUnloadCns = (isFullyUnloaded && !isDirectSkip)
        ? []
        : (skippedCnNumbers && skippedCnNumbers.length > 0)
            ? scheduledUnloadCns.filter((cn) => skippedCnNumbers.includes(cn) && !unloadedCnSet.has(cn))
            : scheduledUnloadCns.filter((cn) => !unloadedCnSet.has(cn));

    if (skippedLoadCns.length > 0) {
        const downstreamSegments = await tx.OPS_PE_TRIP_Route_Segment.findMany({
            where: {
                tripId: trip.id,
                sequence: { gt: segment.sequence },
            },
            orderBy: { sequence: "asc" },
        });

        for (const ds of downstreamSegments) {
            const currentDsUnloads = parseCnList(ds.unloadCns);
            const updatedDsUnloads = currentDsUnloads.filter((cn) => !skippedLoadCns.includes(cn));

            if (currentDsUnloads.length !== updatedDsUnloads.length) {
                await tx.OPS_PE_TRIP_Route_Segment.update({
                    where: { id: ds.id },
                    data: { unloadCns: updatedDsUnloads },
                });
            }
        }

        // Reset Jobs for skipped load CNs back to 'Due' and unassign from trip for re-planning
        const skippedCnHeaders = await tx.OM_CN_Header.findMany({
            where: { gcNumber: { in: skippedLoadCns }, ...(clientId ? { clientId } : {}) },
            select: { id: true, bookingId: true },
        });
        const skippedGcIds = skippedCnHeaders.map((c) => c.id).filter(Boolean);
        const skippedBookingIds = skippedCnHeaders.map((c) => c.bookingId).filter(Boolean);

        if (skippedGcIds.length || skippedBookingIds.length) {
            const skippedJobs = await tx.OPS_BR_Job.findMany({
                where: {
                    OR: [
                        ...(skippedGcIds.length ? [{ gcId: { in: skippedGcIds } }] : []),
                        ...(skippedBookingIds.length ? [{ gcId: null, bookingRequestId: { in: skippedBookingIds } }] : []),
                    ],
                    status: { not: "Completed" },
                },
                orderBy: { sequence: "asc" },
            });

            const targetSkippedJobIds = new Set();
            const processedKeys = new Set();
            for (const sj of skippedJobs) {
                const key = sj.gcId || sj.bookingRequestId || sj.id;
                if (!processedKeys.has(key)) {
                    processedKeys.add(key);
                    targetSkippedJobIds.add(sj.id);
                }
            }

            if (targetSkippedJobIds.size > 0) {
                await tx.OPS_BR_Job.updateMany({
                    where: { id: { in: Array.from(targetSkippedJobIds) } },
                    data: {
                        status: "Due",
                        tripId: null,
                    },
                });
            }
        }

        await syncCnTrackingForSegmentEvent(tx, {
            segment,
            trip,
            eventType: "LOAD_SKIPPED",
            eventLabel: isDirectSkip ? "Load Skipped" : "Load Skipped on Departure",
            cnNumbers: skippedLoadCns,
            remarks: `Load skipped at ${segment.location}. CN(s) removed from downstream unload points and reset to Due for re-planning.`,
            createdBy,
            createdById,
            createdByRole,
            clientId,
            companyId: companyId || trip.companyId,
        }).catch(() => null);
    }

    if (skippedUnloadCns.length > 0) {
        const targetSegment = await tx.OPS_PE_TRIP_Route_Segment.findFirst({
            where: {
                tripId: trip.id,
                sequence: { gt: segment.sequence },
            },
            orderBy: { sequence: "asc" },
        });

        if (targetSegment) {
            const currentTargetUnloads = parseCnList(targetSegment.unloadCns);
            const newTargetUnloads = compactUnique([...currentTargetUnloads, ...skippedUnloadCns]);

            await tx.OPS_PE_TRIP_Route_Segment.update({
                where: { id: targetSegment.id },
                data: { unloadCns: newTargetUnloads },
            });

            await syncCnTrackingForSegmentEvent(tx, {
                segment,
                trip,
                eventType: "UNLOAD_SKIPPED",
                eventLabel: isDirectSkip ? "Unload Skipped" : "Unload Skipped on Departure",
                cnNumbers: skippedUnloadCns,
                remarks: `Unload skipped at ${segment.location}. CN(s) rolled over to ${targetSegment.location}.`,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: companyId || trip.companyId,
            }).catch(() => null);
        } else {
            // Final segment - unload skipped / failed! Reset Job status back to 'Due' for re-planning
            const failedCnHeaders = await tx.OM_CN_Header.findMany({
                where: { gcNumber: { in: skippedUnloadCns }, ...(clientId ? { clientId } : {}) },
                select: { id: true, bookingId: true },
            });
            const failedGcIds = failedCnHeaders.map((c) => c.id).filter(Boolean);
            const failedBookingIds = failedCnHeaders.map((c) => c.bookingId).filter(Boolean);

            if (failedGcIds.length || failedBookingIds.length) {
                const failedJobs = await tx.OPS_BR_Job.findMany({
                    where: {
                        OR: [
                            ...(failedGcIds.length ? [{ gcId: { in: failedGcIds } }] : []),
                            ...(failedBookingIds.length ? [{ gcId: null, bookingRequestId: { in: failedBookingIds } }] : []),
                        ],
                        status: { not: "Completed" },
                    },
                    orderBy: { sequence: "asc" },
                });

                const targetFailedJobIds = new Set();
                const processedKeys = new Set();
                for (const fj of failedJobs) {
                    const key = fj.gcId || fj.bookingRequestId || fj.id;
                    if (!processedKeys.has(key)) {
                        processedKeys.add(key);
                        targetFailedJobIds.add(fj.id);
                    }
                }

                if (targetFailedJobIds.size > 0) {
                    await tx.OPS_BR_Job.updateMany({
                        where: { id: { in: Array.from(targetFailedJobIds) } },
                        data: {
                            status: "Due",
                            tripId: null,
                        },
                    });
                }
            }

            await syncCnTrackingForSegmentEvent(tx, {
                segment,
                trip,
                eventType: "UNLOAD_FAILED",
                eventLabel: "Unload Failed at Destination",
                cnNumbers: skippedUnloadCns,
                remarks: `Unload failed at final segment ${segment.location}. Reset to Due for re-planning.`,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: companyId || trip.companyId,
            }).catch(() => null);
        }
    }
};

const extractRouteOperationItems = (eventType, data, rootBayId = null) => {
    if (eventType === "LOAD" || eventType === "UNLOAD") {
        if (!Array.isArray(data) || data.length === 0) {
            throw AppError.badRequest("data must be a non-empty array for LOAD/UNLOAD events");
        }

        return data.map((item, index) => {
            if (!item || typeof item !== "object" || Array.isArray(item)) {
                throw AppError.badRequest(`data[${index}] must be an object`);
            }

            const cnNumber = String(item.cnNumber || "").trim();
            if (!cnNumber) throw AppError.badRequest(`data[${index}].cnNumber is required`);

            const dateField = eventType === "LOAD" ? "loadDateTime" : "unloadDateTime";
            const qtyField = eventType === "LOAD" ? "loadQty" : "unloadQty";
            const podStatus = item.podStatus === undefined || item.podStatus === null || item.podStatus === ""
                ? null
                : String(item.podStatus).trim();

            const rawDate = item[dateField] || item.eventDateTime || item.loadDateTime || item.unloadDateTime;
            const rawQty = item[qtyField] !== undefined && item[qtyField] !== null && item[qtyField] !== ""
                ? item[qtyField]
                : (item.qty !== undefined && item.qty !== null && item.qty !== "" ? item.qty : null);

            const itemBayId = (item.bayId !== undefined && item.bayId !== null && String(item.bayId).trim() !== "")
                ? String(item.bayId).trim()
                : (rootBayId !== undefined && rootBayId !== null && String(rootBayId).trim() !== "" ? String(rootBayId).trim() : null);

            return {
                cnNumber,
                eventDateTime: parseDate(rawDate, `data[${index}].${dateField}`),
                qty: rawQty === null || rawQty === undefined ? null : Number(rawQty),
                podStatus: eventType === "UNLOAD" ? podStatus : null,
                podDocuments: eventType === "UNLOAD" ? item.podDocuments : null,
                remarks: item.remarks || null,
                ghus: Array.isArray(item.ghus) ? item.ghus : null,
                bayId: itemBayId,
            };
        });
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw AppError.badRequest("data must be an object");
    }

    const rawDate = data.eventDateTime || data.loadDateTime || data.unloadDateTime;
    const resolvedDate = rawDate ? parseDate(rawDate, "data.eventDateTime") : new Date();

    const itemBayId = (data.bayId !== undefined && data.bayId !== null && String(data.bayId).trim() !== "")
        ? String(data.bayId).trim()
        : (rootBayId !== undefined && rootBayId !== null && String(rootBayId).trim() !== "" ? String(rootBayId).trim() : null);

    return [{
        cnNumber: null,
        eventDateTime: resolvedDate,
        qty: null,
        podStatus: null,
        podDocuments: null,
        remarks: data.remarks || data.reason || null,
        ghus: Array.isArray(data.ghus) ? data.ghus : null,
        bayId: itemBayId,
    }];
};

const getMaxDate = (items) => items.reduce((latest, item) => (
    !latest || item.eventDateTime > latest ? item.eventDateTime : latest
), null);

const normalizePodDocuments = (value) => {
    if (value === undefined || value === null || value === "") return [];
    if (Array.isArray(value)) return value;
    if (typeof value === "object") return [value];

    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && typeof parsed === "object") return [parsed];
        } catch (error) {
            return [];
        }
    }

    return [];
};

const uploadPodDocumentsByCn = async ({ files, filesMeta, clientId, createdBy, createdById, createdByRole, defaultCnNumber }) => {
    if (!Array.isArray(files) || !files.length) return {};

    let rawMeta = Array.isArray(filesMeta) ? filesMeta.filter((item) => item && typeof item === "object") : [];

    const normalizedMeta = files.map((file, idx) => {
        const fileKey = file.originalname ? file.originalname.split('_')[0] : null;
        const metaItem = rawMeta[idx] || rawMeta.find(m => m.uniqueId === fileKey) || {};

        return {
            ...metaItem,
            documentNumber: metaItem.documentNumber || metaItem.cnNumber || defaultCnNumber || "GENERAL",
            documentType: metaItem.documentType || "POD",
            uniqueId: metaItem.uniqueId || fileKey || `file_${idx}`,
        };
    });

    const uploaded = await commonUtility.uploadDocuments(
        normalizedMeta,
        files,
        {
            clientId,
            createdBy,
            createdById,
            createdByRole,
        },
        "TRIP_POD",
    );

    const attachments = uploaded?.attachments?.create || [];
    const groupedByCn = {};

    for (const attachment of attachments) {
        const cnNumber = String(attachment.documentNumber || defaultCnNumber || "GENERAL").trim();
        if (!groupedByCn[cnNumber]) groupedByCn[cnNumber] = [];
        groupedByCn[cnNumber].push(attachment);
    }

    return groupedByCn;
};

const buildPodDocumentCreatePayload = ({
    cnNumber,
    payloadDocuments,
    uploadedDocuments,
    clientId,
    createdBy,
    createdById,
    createdByRole,
}) => {
    const normalizedCnNumber = String(cnNumber || "").trim();
    const baseDocuments = [
        ...normalizePodDocuments(payloadDocuments),
        ...normalizePodDocuments(uploadedDocuments),
    ];

    return baseDocuments
        .map((doc) => ({
            moduleName: doc.moduleName || "TRIP_POD",
            documentType: doc.documentType || "POD",
            documentNumber: doc.documentNumber || normalizedCnNumber,
            description: doc.description || null,
            attachmentUrl: doc.attachmentUrl,
            clientId: doc.clientId || clientId,
            createdBy: doc.createdBy || createdBy,
            createdById: doc.createdById || createdById,
            createdByRole: doc.createdByRole || createdByRole,
        }))
        .filter((doc) => doc.documentNumber && doc.attachmentUrl);
};

const assignTripAdvanceBudget = async (tx, {
    trip,
    routeSegment,
    vehicleId,
    vehicleTypeId,
    clientId,
    companyId,
    createdBy,
    createdById,
    createdByRole,
}) => {
    const normalizedSegments = Array.isArray(routeSegment) ? routeSegment : [];
    if (!normalizedSegments.length) return null;

    const [firstSegment, lastSegment] = [normalizedSegments[0], normalizedSegments[normalizedSegments.length - 1]];
    const [fromBranch, toBranch, vehicle] = await Promise.all([
        resolveRouteSegmentBranch(tx, firstSegment, { clientId, companyId }),
        resolveRouteSegmentBranch(tx, lastSegment, { clientId, companyId }),
        vehicleId
            ? tx.MST_FLT_Vehicle.findUnique({
                where: { id: vehicleId },
                select: {
                    vehicleNumber: true,
                    vehicleTypeId: true,
                    fleetTraffic: { select: { fleetTypeId: true } },
                },
            })
            : Promise.resolve(null),
    ]);

    const fromZoneId = firstSegment?.fromZoneId || fromBranch?.zoneId;
    const toZoneId = lastSegment?.toZoneId || toBranch?.zoneId;
    const resolvedVehicleTypeId = vehicle?.vehicleTypeId || vehicleTypeId;
    const fleetTypeId = vehicle?.fleetTraffic?.fleetTypeId || null;

    if (!fromZoneId || !toZoneId || !resolvedVehicleTypeId) return null;

    const effectiveDate = trip.startDate || trip.createdAt || new Date();
    const vehicleBudgetMatch = vehicle?.vehicleNumber
        ? {
            OR: [
                { vehicleIdentifier: "VEHICLE_NUMBER", vehicleNumber: vehicle.vehicleNumber },
                { vehicleIdentifier: "VEHICLE_TYPE", vehicleTypeId: resolvedVehicleTypeId },
            ],
        }
        : { vehicleIdentifier: "VEHICLE_TYPE", vehicleTypeId: resolvedVehicleTypeId };

    const budgetWhere = {
        clientId,
        companyId,
        fromZoneId,
        toZoneId,
        grWtFrom: { lte: trip.totalWeight || 0 },
        grWtTo: { gte: trip.totalWeight || 0 },
        effectiveDateFrom: { lte: effectiveDate },
        AND: [
            {
                OR: [
                    { effectiveDateTo: null },
                    { effectiveDateTo: { gte: effectiveDate } },
                ],
            },
            vehicleBudgetMatch,
        ],
        ...(fleetTypeId ? { fleetTypeId } : {}),
    };

    const budgetMatrix = await tx.MST_FLT_Budget_Matrix.findFirst({
        where: budgetWhere,
        orderBy: [
            { effectiveDateFrom: "desc" },
        ],
    });

    if (!budgetMatrix) return null;

    return budgetMatrix;
};

const recordTripBudgetAssignmentSnapshot = async (tx, {
    trip,
    budgetMatrix,
    routeKm,
    createdBy,
    createdById,
    createdByRole,
    clientId,
    companyId,
}) => {
    const hasBudget       = Boolean(budgetMatrix);
    const resolvedRouteKm = Number(routeKm || 0);
    const budgetedAdvCash = hasBudget ? Number(budgetMatrix.cashPerKm || 0) * resolvedRouteKm : 0;
    const matrixFuelAvg   = hasBudget ? Number(budgetMatrix.fuelAvgKmPerLtr || 0) : 0;
    const rawBudgetedHSD  = (hasBudget && resolvedRouteKm > 0 && matrixFuelAvg > 0) ? (resolvedRouteKm / matrixFuelAvg) : 0;
    const budgetedHSD     = isFinite(rawBudgetedHSD) ? Number(rawBudgetedHSD.toFixed(2)) : 0;
    const budgetAmount    = budgetedAdvCash;

    // Compute budgetedHSDAmount from latest diesel fuel rate
    let fuelRatePerLitre = 0;
    if (budgetedHSD > 0) {
        const dieselFuelType = await tx.MST_GBL_GeneralCode.findFirst({
            where: { codeType: { in: ["FuelType", "Fuel Type"] }, codeValue: { in: ["HSD", "Diesel", "DIESEL"] }, deleted: false, isActive: true },
            select: { id: true },
        });
        if (dieselFuelType) {
            const latestRate = await tx.MST_FLT_Daily_Fuel_Rate.findFirst({
                where: { clientId, OR: [{ companyId }, { companyId: null }], fuelTypeId: dieselFuelType.id },
                orderBy: [{ Date: "desc" }, { createdAt: "desc" }],
                select: { ratePerLitre: true },
            });
        }
    }

    const assignment = await tx.FLT_Trip_Budget_Assignment.create({
        data: {
            tripId: trip.id,
            tripNumber: trip.tripNumber || "",
            vehicleNumber: trip.vehicleNumber || "",
            driver: trip.driverName || "",
            tripSheetNo: trip.tripSheet?.tripSheetNumber || "",
            budgetedAdvCash,
            budgetedHSD,
            budgetAmount,
            routeKm: resolvedRouteKm,
            advReqHSD: 0,
            advReqHSDAmount: 0,
            advReqAmount: 0,
            advHSDDisbursed: 0,
            advHSDDisbursedAmount: 0,
            advDisbursedAmount: 0,
            balancedAmount: 0,
            accountedAmount: 0,
            accountedHSD: 0,
            budgetMatrixId: hasBudget ? budgetMatrix.id : null,
            otherBudgetedCash: 0,
            remarks: hasBudget ? 'Budget matrix matched on trip release' : 'No budget matrix matched on trip release',
            lastUpdatedBy: createdBy,
            clientId,
            companyId,
            createdBy,
            createdById,
            createdByRole,
        },
    });

    await tx.OPS_PE_TRIP_HEADER.update({
        where: { id: trip.id },
        data: {
            advanceBudgetMatrixId: hasBudget ? budgetMatrix.id : null,
        },
    });

    return assignment;
};

const validateDateRange = (startDate, endDate) => {
    if (!startDate) throw AppError.badRequest("startDate is required");
    if (endDate && startDate > endDate) {
        throw AppError.badRequest("startDate cannot be greater than endDate");
    }
};

const resolveVehicleType = async (tx, { vehicleTypeId, vehicleTypeName, clientId }) => {
    if (vehicleTypeId) return { id: vehicleTypeId };
    if (!vehicleTypeName) return null;

    return tx.MST_FLT_Vehicle_Type.findFirst({
        where: {
            vehicleType: vehicleTypeName,
            clientId,
        },
        select: { id: true },
    });
};

const resolveRoute = async (tx, { routeId, routeName, clientId, companyId }) => {
    if (routeId && routeName) return { id: routeId, name: routeName };
    if (routeId) {
        return tx.MST_OPS_Route.findFirst({
            where: {
                id: routeId,
                clientId,
                companyId,
                deleted: false,
            },
            select: { id: true, name: true, routeKm: true },
        });
    }
    if (!routeName) return null;

    return tx.MST_OPS_Route.findFirst({
        where: {
            name: routeName,
            clientId,
            companyId,
            deleted: false,
        },
        select: { id: true, name: true, routeKm: true },
    });
};

const resolveJobs = async (tx, { jobIds, jobNames, clientId, companyId }) => {
    const normalizedJobIds = compactUnique(
        normalizeArray(jobIds).map((id) => String(id).trim()).filter(Boolean)
    );
    const normalizedJobNames = compactUnique(
        normalizeArray(jobNames).map((name) => String(name).trim()).filter(Boolean)
    );

    if (!normalizedJobIds.length && !normalizedJobNames.length) return [];

    const where = normalizedJobIds.length
        ? { id: { in: normalizedJobIds } }
        : {
            clientId,
            companyId,
            jobName: { in: normalizedJobNames },
        };

    const jobs = await tx.OPS_BR_Job.findMany({
        where,
        select: {
            id: true,
            jobName: true,
            transitTime: true,
            totalWeight: true,
            totalVolume: true,
            tripId: true,
            gcId: true,
            bookingRequestId: true,
            bookingRequest: {
                select: {
                    customerId: true,
                    customerName: true,
                },
            },
            goodsConsignment: {
                select: {
                    customerId: true,
                    customerName: true,
                },
            },
        },
    });

    if (normalizedJobIds.length && jobs.length !== normalizedJobIds.length) {
        const foundIdSet = new Set(jobs.map((job) => job.id));
        const notFoundJobIds = normalizedJobIds.filter((id) => !foundIdSet.has(id));
        throw AppError.notFound(`One or more booking jobs not found: ${notFoundJobIds.join(", ")}`);
    }

    if (normalizedJobNames.length) {
        const foundJobNames = jobs.map((job) => job.jobName);
        const notFoundJobs = normalizedJobNames.filter((name) => !foundJobNames.includes(name));
        if (notFoundJobs.length > 0) {
            throw AppError.notFound(`Jobs not found: ${notFoundJobs.join(", ")}`);
        }
    }

    return jobs;
};

const resolveLoadedTripCustomer = (jobs = []) => {
    for (const job of jobs) {
        const customerId = job.bookingRequest?.customerId || job.goodsConsignment?.customerId || null;
        const customerName = job.bookingRequest?.customerName || job.goodsConsignment?.customerName || null;

        if (customerId) {
            return { customerId, customerName };
        }
    }

    return {
        customerId: null,
        customerName: null,
    };
};

const fetchJobsForTrip = async (body = {}) => {
    try {
        const {
            source,
            via,
            destination,
            legBehavior,
            cnIds,
            clientId,
            companyId,
        } = body;

        const requestedLegBehaviors = normalizeArray(legBehavior).length
            ? normalizeArray(legBehavior).map(normalizeLegBehavior)
            : TRIP_JOB_STANDARD_LEG_BEHAVIORS;

        const normalizedCnIds = normalizeArray(cnIds).map((id) => (id ? String(id).trim() : null)).filter(Boolean);
        const hasCnFilter = normalizedCnIds.length > 0;
        const hasRoute = Boolean(source && destination);

        const branchLocationSelect = {
            id: true,
            nameCode: true,
            branchName: true,
            branchCode: true,
            branchAddress1: true,
            branchAddress2: true,
            latitude: true,
            longitude: true,
            city: { select: { name: true } },
            state: { select: { name: true } },
            postalCode: { select: { code: true, name: true } },
        };

        const shipPointLocationSelect = {
            id: true,
            nameCode: true,
            name: true,
            code: true,
            locationName: true,
            address1: true,
            address2: true,
            latitude: true,
            longitude: true,
            city: {
                select: {
                    id: true,
                    name: true,
                    clientWiseCity: {
                        where: {
                            clientId,
                            ...(companyId ? { companyId } : {}),
                        },
                        select: {
                            pickupBranchId: true,
                            deliveryBranchId: true,
                            pickupBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
                            deliveryBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
                        },
                        take: 1,
                    },
                },
            },
            state: { select: { name: true } },
            postalCode: { select: { code: true, name: true } },
        };

        const tx = prisma;
        let foundCnIds = [];
        let foundBookingIds = [];

            if (hasCnFilter) {
                const targetCns = await tx.OM_CN_Header.findMany({
                    where: {
                        id: { in: normalizedCnIds },
                        clientId,
                        ...(companyId ? { companyId } : {}),
                    },
                    select: {
                        id: true,
                        bookingId: true,
                    },
                });

                foundCnIds = targetCns.map((c) => c.id);
                foundBookingIds = compactUnique(targetCns.map((c) => c.bookingId).filter(Boolean));

                if (!foundCnIds.length) {
                    return {
                        message: "Jobs loaded",
                        data: [],
                        meta: { totalRecords: 0, requestedCnIds: normalizedCnIds },
                    };
                }
            }

            if (!hasRoute) {
                const jobWhereFilter = {
                    clientId,
                    ...(companyId ? { companyId } : {}),
                    tripId: null,
                    status: { in: ["Due", "Pending"] },
                    jobType: "TRANSPORT",
                    OR: [
                        { gcId: { in: foundCnIds } },
                        ...(foundBookingIds.length ? [{ gcId: null, bookingRequestId: { in: foundBookingIds } }] : []),
                    ],
                };

                const jobs = await tx.OPS_BR_Job.findMany({
                    where: jobWhereFilter,
                    include: {
                        branch: { select: branchLocationSelect },
                        bookingRequest: {
                            select: {
                                id: true,
                                bookingNo: true,
                                customerName: true,
                                consigneeName: true,
                                gcId: true,
                                gcNumber: true,
                                edd: true,
                                bookingBranchId: true,
                                servingBranchId: true,
                                deliveryBranchId: true,
                                totalWeight: true,
                                loadWeight: true,
                                totalVolume: true,
                                totalPackages: true,
                                totalDistance: true,
                                bookingBranch: { select: branchLocationSelect },
                                servingBranch: { select: branchLocationSelect },
                                deliveryBranch: { select: branchLocationSelect },
                                consignor: { select: shipPointLocationSelect },
                                consignee: { select: shipPointLocationSelect },
                            },
                        },
                        goodsConsignment: {
                            select: {
                                id: true,
                                gcNumber: true,
                                gcTypeId: true,
                                gcType: { select: { id: true, codeValue: true } },
                                customerName: true,
                                consigneeName: true,
                                edd: true,
                                totalWeight: true,
                                loadWeight: true,
                                totalVolume: true,
                                totalPackages: true,
                                totalDistance: true,
                                gcStatus: { select: { codeValue: true } },
                                bookingBranchId: true,
                                servingBranchId: true,
                                deliveryBranchId: true,
                                bookingBranch: { select: branchLocationSelect },
                                servingBranch: { select: branchLocationSelect },
                                deliveryBranch: { select: branchLocationSelect },
                                consignor: { select: shipPointLocationSelect },
                                consignee: { select: shipPointLocationSelect },
                            },
                        },
                    },
                    orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
                });

                const bookingIds = compactUnique(jobs.map((j) => j.bookingRequestId));
                const jobGcIds = compactUnique(jobs.map((j) => j.gcId));

                const linkedCns = (bookingIds.length || jobGcIds.length)
                    ? await tx.OM_CN_Header.findMany({
                        where: {
                            clientId,
                            OR: [
                                ...(bookingIds.length ? [{ bookingId: { in: bookingIds } }] : []),
                                ...(jobGcIds.length ? [{ id: { in: jobGcIds } }] : []),
                            ],
                        },
                        select: {
                            id: true,
                            gcNumber: true,
                            gcTypeId: true,
                            gcType: { select: { id: true, codeValue: true } },
                            bookingId: true,
                            customerName: true,
                            consigneeName: true,
                            edd: true,
                            totalWeight: true,
                            loadWeight: true,
                            totalVolume: true,
                            totalPackages: true,
                            totalDistance: true,
                            gcStatus: { select: { codeValue: true } },
                            bookingBranchId: true,
                            servingBranchId: true,
                            deliveryBranchId: true,
                            bookingBranch: { select: branchLocationSelect },
                            servingBranch: { select: branchLocationSelect },
                            deliveryBranch: { select: branchLocationSelect },
                            consignor: { select: shipPointLocationSelect },
                            consignee: { select: shipPointLocationSelect },
                        },
                        orderBy: [{ createdAt: "asc" }, { gcNumber: "asc" }],
                    })
                    : [];

                const cnByIdMap = new Map(linkedCns.map((cn) => [cn.id, cn]));
                const cnsByBookingMap = new Map();
                for (const cn of linkedCns) {
                    if (cn.bookingId) {
                        if (!cnsByBookingMap.has(cn.bookingId)) {
                            cnsByBookingMap.set(cn.bookingId, []);
                        }
                        cnsByBookingMap.get(cn.bookingId).push(cn);
                    }
                }

                const jobsByBookingMap = new Map();
                for (const j of jobs) {
                    if (j.bookingRequestId) {
                        if (!jobsByBookingMap.has(j.bookingRequestId)) {
                            jobsByBookingMap.set(j.bookingRequestId, []);
                        }
                        jobsByBookingMap.get(j.bookingRequestId).push(j);
                    }
                }

                const hasLegFilter = normalizeArray(legBehavior).length > 0;
                const data = jobs
                    .map((job) => {
                        const normalizedJobBehavior = normalizeLegBehavior(job.legBehavior);
                        if (hasLegFilter && !requestedLegBehaviors.includes(normalizedJobBehavior)) {
                            return null;
                        }

                        const mappedJob = mapJobResponsePayload(job, {
                            cnByIdMap,
                            cnsByBookingMap,
                            jobsByBookingMap,
                            matchedLeg: job.legBehavior || "Matched",
                        });

                        if (!mappedJob?.cnId && !mappedJob?.goodsConsignment) {
                            return null;
                        }

                        return mappedJob;
                    })
                    .filter(Boolean);

                return {
                    message: "Jobs loaded",
                    data,
                    meta: {
                        totalRecords: data.length,
                        requestedCnIds: normalizedCnIds,
                        requestedLegBehaviors,
                    },
                };
            }

            const [sourceLocation, viaLocations, destinationLocation] = await Promise.all([
                resolveTripJobLocation(tx, { value: source, clientId, companyId, fieldName: "source" }),
                Promise.all(normalizeArray(via).map((item, index) => (
                    resolveTripJobLocation(tx, { value: item, clientId, companyId, fieldName: `via[${index}]` })
                ))),
                resolveTripJobLocation(tx, { value: destination, clientId, companyId, fieldName: "destination" }),
            ]);

            const routeLocations = [sourceLocation, ...viaLocations, destinationLocation];
            const pickupSourceLocations = [sourceLocation, ...viaLocations];
            const pickupTargetLocations = [...viaLocations, destinationLocation];
            const deliverySourceLocations = [sourceLocation, ...viaLocations];
            const deliveryTargetLocations = [...viaLocations, destinationLocation];
            const sourceBranchIds = getSourceBranchIdsForLocations([sourceLocation]);
            const pickupBranchIds = getSourceBranchIdsForLocations(pickupSourceLocations);
            const nextLocationBranchIds = getDestinationBranchIdsForLocations(pickupTargetLocations);
            const allCandidateBranchIds = compactUnique([
                ...sourceBranchIds,
                ...pickupBranchIds,
                ...nextLocationBranchIds,
            ]);
            const sourceLocationNames = compactUniqueLocationNames([sourceLocation]);
            const nextLocationNames = compactUniqueLocationNames([...viaLocations, destinationLocation]);
            const allCandidateLocationNames = compactUniqueLocationNames(routeLocations);
            const locationTextFilters = buildLocationTextFilters(allCandidateLocationNames);

            if (!allCandidateBranchIds.length) {
                return {
                    message: "Jobs loaded",
                    data: [],
                    meta: { routeLocations, totalRecords: 0 },
                };
            }

            const jobWhereFilter = {
                clientId,
                companyId,
                tripId: null,
                status: hasCnFilter ? { in: ["Due", "Pending"] } : "Due",
                jobType: "TRANSPORT",
                OR: [
                    { branchId: { in: allCandidateBranchIds } },
                    { bookingRequest: { is: { bookingBranchId: { in: allCandidateBranchIds } } } },
                    { bookingRequest: { is: { servingBranchId: { in: allCandidateBranchIds } } } },
                    { bookingRequest: { is: { deliveryBranchId: { in: allCandidateBranchIds } } } },
                    { goodsConsignment: { is: { bookingBranchId: { in: allCandidateBranchIds } } } },
                    { goodsConsignment: { is: { servingBranchId: { in: allCandidateBranchIds } } } },
                    { goodsConsignment: { is: { deliveryBranchId: { in: allCandidateBranchIds } } } },
                    ...locationTextFilters,
                ],
            };

            if (hasCnFilter) {
                jobWhereFilter.AND = [
                    {
                        OR: [
                            { gcId: { in: foundCnIds } },
                            ...(foundBookingIds.length ? [{ gcId: null, bookingRequestId: { in: foundBookingIds } }] : []),
                        ],
                    },
                ];
            }

            const jobs = await tx.OPS_BR_Job.findMany({
                where: jobWhereFilter,
                include: {
                    branch: { select: branchLocationSelect },
                    bookingRequest: {
                        select: {
                            id: true,
                            bookingNo: true,
                            customerName: true,
                            consigneeName: true,
                            gcId: true,
                            gcNumber: true,
                            edd: true,
                            bookingBranchId: true,
                            servingBranchId: true,
                            deliveryBranchId: true,
                            totalWeight: true,
                            loadWeight: true,
                            totalVolume: true,
                            totalPackages: true,
                            totalDistance: true,
                            bookingBranch: { select: branchLocationSelect },
                            servingBranch: { select: branchLocationSelect },
                            deliveryBranch: { select: branchLocationSelect },
                            consignor: { select: shipPointLocationSelect },
                            consignee: { select: shipPointLocationSelect },
                        },
                    },
                    goodsConsignment: {
                        select: {
                            id: true,
                            gcNumber: true,
                            gcTypeId: true,
                            gcType: { select: { id: true, codeValue: true } },
                            customerName: true,
                            consigneeName: true,
                            edd: true,
                            totalWeight: true,
                            loadWeight: true,
                            totalVolume: true,
                            totalPackages: true,
                            totalDistance: true,
                            gcStatus: { select: { codeValue: true } },
                            bookingBranchId: true,
                            servingBranchId: true,
                            deliveryBranchId: true,
                            bookingBranch: { select: branchLocationSelect },
                            servingBranch: { select: branchLocationSelect },
                            deliveryBranch: { select: branchLocationSelect },
                            consignor: { select: shipPointLocationSelect },
                            consignee: { select: shipPointLocationSelect },
                        },
                    },
                },
                orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
            });

            const bookingIds = compactUnique(jobs.map((j) => j.bookingRequestId));
            const jobGcIds = compactUnique(jobs.map((j) => j.gcId));

            const linkedCns = (bookingIds.length || jobGcIds.length)
                ? await tx.OM_CN_Header.findMany({
                    where: {
                        clientId,
                        OR: [
                            ...(bookingIds.length ? [{ bookingId: { in: bookingIds } }] : []),
                            ...(jobGcIds.length ? [{ id: { in: jobGcIds } }] : []),
                        ],
                    },
                    select: {
                        id: true,
                        gcNumber: true,
                        gcTypeId: true,
                        gcType: { select: { id: true, codeValue: true } },
                        bookingId: true,
                        customerName: true,
                        consigneeName: true,
                        edd: true,
                        totalWeight: true,
                        loadWeight: true,
                        totalVolume: true,
                        totalPackages: true,
                        totalDistance: true,
                        gcStatus: { select: { codeValue: true } },
                        bookingBranchId: true,
                        servingBranchId: true,
                        deliveryBranchId: true,
                        bookingBranch: { select: branchLocationSelect },
                        servingBranch: { select: branchLocationSelect },
                        deliveryBranch: { select: branchLocationSelect },
                        consignor: { select: shipPointLocationSelect },
                        consignee: { select: shipPointLocationSelect },
                    },
                    orderBy: [{ createdAt: "asc" }, { gcNumber: "asc" }],
                })
                : [];

            const cnByIdMap = new Map(linkedCns.map((cn) => [cn.id, cn]));
            const cnsByBookingMap = new Map();
            for (const cn of linkedCns) {
                if (cn.bookingId) {
                    if (!cnsByBookingMap.has(cn.bookingId)) {
                        cnsByBookingMap.set(cn.bookingId, []);
                    }
                    cnsByBookingMap.get(cn.bookingId).push(cn);
                }
            }

            const jobsByBookingMap = new Map();
            for (const j of jobs) {
                if (j.bookingRequestId) {
                    if (!jobsByBookingMap.has(j.bookingRequestId)) {
                        jobsByBookingMap.set(j.bookingRequestId, []);
                    }
                    jobsByBookingMap.get(j.bookingRequestId).push(j);
                }
            }

            const data = jobs
                .map((job) => {
                    const normalizedJobBehavior = normalizeLegBehavior(job.legBehavior);
                    let matchedLeg = null;

                    if (
                        requestedLegBehaviors.includes("PICKUP")
                        && normalizedJobBehavior === "PICKUP"
                        && isPickupJobMatch(job, pickupSourceLocations, pickupTargetLocations)
                    ) {
                        matchedLeg = "Pickup";
                    } else if (
                        requestedLegBehaviors.includes("LINEHAUL")
                        && normalizedJobBehavior === "LINEHAUL"
                        && isLinehaulRouteMatch(job, routeLocations)
                    ) {
                        matchedLeg = "Linehaul";
                    } else if (
                        requestedLegBehaviors.includes("DELIVERY")
                        && normalizedJobBehavior === "DELIVERY"
                        && isDeliveryJobMatch(job, deliverySourceLocations, deliveryTargetLocations)
                    ) {
                        matchedLeg = "Delivery";
                    } else if (
                        requestedLegBehaviors.includes("PD")
                        && normalizedJobBehavior === "PD"
                        && isPickupAndDeliveryJobMatch(job, pickupSourceLocations, deliveryTargetLocations)
                    ) {
                        matchedLeg = "Pickup and Delivery";
                    } else if (
                        !TRIP_JOB_STANDARD_LEG_BEHAVIORS.includes(normalizedJobBehavior)
                        && requestedLegBehaviors.includes(normalizedJobBehavior)
                        && (
                            getJobBranchMatches(job, allCandidateBranchIds)
                            || getJobTextLocationMatches(job, allCandidateLocationNames)
                        )
                    ) {
                        matchedLeg = job.legBehavior || "Matched";
                    }

                    if (!matchedLeg) {
                        return null;
                    }

                    const mappedJob = mapJobResponsePayload(job, {
                        cnByIdMap,
                        cnsByBookingMap,
                        jobsByBookingMap,
                        matchedLeg,
                    });

                    if (!mappedJob?.cnId && !mappedJob?.goodsConsignment) {
                        return null;
                    }

                    return mappedJob;
                })
                .filter(Boolean);

            return {
                message: "Jobs loaded",
                data,
                meta: {
                    totalRecords: data.length,
                    routeLocations,
                    sourceBranchIds,
                    pickupBranchIds,
                    nextLocationBranchIds,
                    sourceLocationNames,
                    nextLocationNames,
                    requestedLegBehaviors,
                    ...(hasCnFilter ? { requestedCnIds: normalizedCnIds } : {}),
                },
            };
    } catch (err) {
        console.error("[fetchJobsForTrip] ERROR EXECUTING FETCH JOBS FOR TRIP:", err);
        throw commonErrorHandler(err, "Trip", "FetchTripJobs");
    }
};

const syncLoadedTripJobs = async (tx, {
    tripId,
    clientId,
    companyId,
    jobIds,
    jobNames,
}) => {
    const requestedJobs = await resolveJobs(tx, { jobIds, jobNames, clientId, companyId });
    const requestedJobIds = requestedJobs.map((job) => job.id);

    const conflictedJobs = requestedJobs.filter((job) => job.tripId && job.tripId !== tripId);
    if (conflictedJobs.length) {
        throw AppError.unprocessable(`Jobs already assigned to another trip: ${conflictedJobs.map((job) => job.jobName).join(", ")}`);
    }

    const existingJobs = await tx.OPS_BR_Job.findMany({
        where: {
            tripId,
            clientId,
            ...(companyId && { companyId }),
        },
        select: { id: true },
    });

    const existingJobIds = new Set(existingJobs.map((job) => job.id));
    const requestedJobIdSet = new Set(requestedJobIds);

    const toUnassign = existingJobs
        .map((job) => job.id)
        .filter((id) => !requestedJobIdSet.has(id));

    const toAssign = requestedJobIds.filter((id) => !existingJobIds.has(id));

    if (toUnassign.length) {
        await tx.OPS_BR_Job.updateMany({
            where: { id: { in: toUnassign } },
            data: {
                tripId: null,
                status: "Due",
            },
        });
    }

    if (toAssign.length) {
        await tx.OPS_BR_Job.updateMany({
            where: { id: { in: toAssign } },
            data: {
                tripId,
                status: "Assigned",
            },
        });
    }

    const customer = resolveLoadedTripCustomer(requestedJobs);

    return {
        totalWeight: requestedJobs.reduce((sum, job) => sum + (job.totalWeight || 0), 0),
        totalVolume: requestedJobs.reduce((sum, job) => sum + (job.totalVolume || 0), 0),
        customerId: customer.customerId,
        customerName: customer.customerName,
    };
};

const getTripScopedWhere = ({ clientId, companyId }) => ({
    clientId,
    ...(companyId && { companyId }),
});

const getTripDetails = async (tx, tripId, { clientId, companyId }) => {
    return tx.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            id: tripId,
            ...getTripScopedWhere({ clientId, companyId }),
        },
        include: tripInclude,
    });
};

const toIsoString = (value) => (value ? new Date(value).toISOString() : null);
const prefixRemark = (value) => {
    if (value === undefined || value === null) return "";
    const normalized = String(value).trim();
    return normalized ? `${normalized} | ` : "";
};

const trackTripHistory = async (tx, {
    trip,
    status,
    remarks,
    currentLocation,
    createdBy,
    createdById,
    createdByRole,
    clientId,
    companyId,
}) => {
    await commonUtility.tripTracking({
        tripId: trip.id,
        tripNumber: trip.tripNumber,
        recordType: "STATUS",
        recordValue: status || trip.status?.codeValue || "Updated",
        status: status || trip.status?.codeValue || "Updated",
        source: trip.source,
        destination: trip.destination,
        currentLocation: currentLocation || trip.source,
        remarks,
        createdBy,
        createdById,
        createdByRole,
        clientId,
        companyId,
        tx,
    });
};

const trackTripStatusHistory = async (tx, {
    trip,
    statusId,
    statusValue,
    remarks,
    currentLocation,
    eventId,
    createdBy,
    createdById,
    createdByRole,
    clientId,
    companyId,
}) => {
    return commonUtility.tripTracking({
        tripId: trip.id,
        tripNumber: trip.tripNumber,
        recordType: eventId ? "EVENT" : "STATUS",
        recordValue: statusValue || statusId,
        statusId,
        status: statusValue,
        eventId: eventId || null,
        source: trip.source,
        destination: trip.destination,
        currentLocation: currentLocation || trip.source,
        remarks,
        createdBy,
        createdById,
        createdByRole,
        clientId,
        companyId,
        tx,
    });
};

const buildUpdateRemark = (existing, updated, changedFields, providedRemark) => {
    if (providedRemark && String(providedRemark).trim()) {
        return String(providedRemark).trim();
    }

    if (!changedFields.length) {
        return "Trip updated";
    }

    const dateFields = ["startDate", "tripPlanStartDate", "endDate"];
    const dateChanges = dateFields
        .filter((field) => changedFields.includes(field))
        .map((field) => {
            const oldValue = toIsoString(existing[field]);
            const newValue = toIsoString(updated[field]);
            return `${field}: ${oldValue || "null"} -> ${newValue || "null"}`;
        });

    const nonDateFields = changedFields.filter((field) => !dateFields.includes(field));
    const parts = [];

    if (nonDateFields.length) {
        parts.push(`Updated fields: ${nonDateFields.join(", ")}`);
    }
    if (dateChanges.length) {
        parts.push(dateChanges.join("; "));
    }

    return parts.join(" | ") || "Trip updated";
};

const CLOSED_TRIP_STATUS_VALUES = [
    "Closed", "closed",
    "Ended", "ended",
    "Completed", "completed",
    "Cancelled", "cancelled",
    "Canceled", "canceled"
];

const assertNoOpenTripInTripSheet = async (tx, { tripSheetId, excludeTripId = null }) => {
    if (!tripSheetId) return;

    const openTrip = await tx.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            tripSheetId,
            ...(excludeTripId ? { id: { not: excludeTripId } } : {}),
            isCancelled: false,
            status: {
                is: {
                    codeValue: {
                        notIn: CLOSED_TRIP_STATUS_VALUES,
                    },
                },
            },
        },
        select: {
            id: true,
            tripNumber: true,
            status: { select: { codeValue: true } },
            loadStatus: true,
            startDate: true,
            endDate: true,
        },
    });

    if (openTrip) {
        throw AppError.unprocessable(
            `Cannot add or link trip to trip sheet. Trip sheet already has an open trip (${openTrip.tripNumber || openTrip.id}) with status '${openTrip.status?.codeValue || "Open"}'. The existing trip must end before adding a new trip.`
        );
    }
};

const assertNoTripOverlap = async (tx, { tripId, tripSheetId, vehicleId, driverId, startDate, endDate, clientId, companyId }) => {
    if (!vehicleId && !driverId && !tripSheetId) return;
    if (!startDate) {
        throw AppError.badRequest("startDate is required to validate availability and overlap");
    }

    const overlapWhere = {
        ...getTripScopedWhere({ clientId, companyId }),
        ...(tripId && { id: { not: tripId } }),
        isCancelled: false,
        startDate: { not: null },
        status: {
            is: {
                codeValue: { notIn: CANCELLED_STATUS_VALUES },
            },
        },
        OR: [
            ...(tripSheetId ? [{ tripSheetId }] : []),
            ...(vehicleId ? [{ vehicleId }] : []),
            ...(driverId ? [{ driverId }] : []),
        ],
        AND: [
            {
                OR: [
                    { endDate: null },
                    { endDate: { gte: startDate } },
                ],
            },
            ...(endDate ? [{ startDate: { lte: endDate } }] : []),
        ],
    };

    const overlap = await tx.OPS_PE_TRIP_HEADER.findFirst({
        where: overlapWhere,
        select: {
            id: true,
            tripNumber: true,
            tripSheetId: true,
            vehicleId: true,
            driverId: true,
            startDate: true,
            endDate: true,
        },
    });

    if (!overlap) return;

    const conflictParts = [];
    if (tripSheetId && overlap.tripSheetId === tripSheetId) conflictParts.push("trip sheet");
    if (vehicleId && overlap.vehicleId === vehicleId) conflictParts.push("vehicle");
    if (driverId && overlap.driverId === driverId) conflictParts.push("driver");

    throw AppError.unprocessable(
        `Trip overlaps with existing trip ${overlap.tripNumber || overlap.id} for selected ${conflictParts.join(" and ")}`
    );
};

const resolveTripSheetResources = async (
    tx,
    { tripSheetId, vehicleId, driverId, allowMissingTripSheetWithDirectResource = false }
) => {
    let tripSheet = null;
    if (tripSheetId) {
        tripSheet = await tx.FLT_TripSheet_Header.findUnique({
            where: { id: tripSheetId },
            select: {
                vehicleId: true,
                driverId: true,
                tripSheetNumber: true,
                vehicle: { select: { vehicleNumber: true, gpsLastLocation: true, gpsLastLocationTime: true, vehicleStatus: { select: { codeValue: true } } } },
                driver: { select: { name: true, mobile: true,nameCode:true } },
            },
        });
        if (!tripSheet && !(allowMissingTripSheetWithDirectResource && (vehicleId || driverId))) {
            throw AppError.notFound("TripSheet not found");
        }
    }

    const resolvedVehicleId = vehicleId || tripSheet?.vehicleId || null;
    const resolvedDriverId = driverId || tripSheet?.driverId || null;

    const [resolvedVehicle, resolvedDriver] = await Promise.all([
        resolvedVehicleId && (!tripSheet || resolvedVehicleId !== tripSheet.vehicleId)
            ? tx.MST_FLT_Vehicle.findUnique({
                where: { id: resolvedVehicleId },
                select: { vehicleNumber: true, gpsLastLocation: true, gpsLastLocationTime: true, vehicleStatus: { select: { codeValue: true } } },
            })
            : Promise.resolve(tripSheet?.vehicle ? { ...tripSheet.vehicle, vehicleStatus: tripSheet.vehicle.vehicleStatus || null } : null),
        resolvedDriverId && (!tripSheet || resolvedDriverId !== tripSheet.driverId)
            ? tx.MST_FLT_Driver.findUnique({
                where: { id: resolvedDriverId },
                select: { name: true, mobile: true },
            })
            : Promise.resolve(tripSheet?.driver || null),
    ]);

    if (resolvedVehicleId && !resolvedVehicle) throw AppError.notFound("Vehicle not found");
    if (resolvedDriverId && !resolvedDriver) throw AppError.notFound("Driver not found");

    const resolvedTripSheetId = tripSheet ? tripSheetId : null;

    return {
        tripSheet,
        resolvedTripSheetId,
        resolvedVehicleId,
        resolvedDriverId,
        resolvedVehicle,
        resolvedDriver,
    };
};

async function resolveEmptyKmLimit(tx, { clientId, moduleId }) {
    const config = await tx.MST_CFG_ProcessLevel.findFirst({
        where: {
            moduleId,
            processScope: "Company",
            parameterName: "EMPTY-TRIP-KM-APPROVAL",
            clientId,
            isActive: true,
            deletedAt: null,
        },
    });

    if (!config) return null;

    const limit = Number(config.parameterValue);
    return Number.isNaN(limit) ? null : limit;
}

async function resolveBudgetMatrix(tx, { clientId, companyId, vehicleNumber, vehicleTypeId, effectiveDate }) {
    const date = effectiveDate || new Date();
    const dateFilter = {
        effectiveDateFrom: { lte: date },
        effectiveDateTo: { gte: date },
    };

    // Step 1: Try VEHICLE_NUMBER match first
    let matrix = null;

    if (vehicleNumber) {
        matrix = await tx.MST_FLT_Budget_Matrix.findFirst({
            where: {
                vehicleIdentifier: "VEHICLE_NUMBER",
                vehicleNumber,
                clientId,
                companyId,
                ...dateFilter,
            },
            orderBy: { effectiveDateFrom: 'desc' },
        });
    }

    // Step 2: Fallback to VEHICLE_TYPE match
    if (!matrix && vehicleTypeId) {
        matrix = await tx.MST_FLT_Budget_Matrix.findFirst({
            where: {
                vehicleIdentifier: "VEHICLE_TYPE",
                vehicleTypeId,
                clientId,
                companyId,
                ...dateFilter,
            },
            orderBy: { effectiveDateFrom: 'desc' },
        });
    }

    return matrix; 
}

const allocateTrip = async (body) => {
    try {
        const {
            vehicleTypeId,
            vehicleTypeName,
            jobIds,
            jobNames,
            source,
            via,
            destination,
            transportMode,
            ownershipType,
            loadStatus,
            tripSheetId,
            vehicleId,
            driverId,
            legBehavior,
            routeSegment,
            startDate,
            tripPlanStartDate,
            endDate,
            routeName,
            routeId,
            routeKm,
            routeEta,
            routeEtaSeconds,
            clientId,
            companyId,
            branchId,
            createdBy,
            createdById,
            createdByRole,
        } = body;

        if (!source || !destination || !routeName || !loadStatus) {
            throw AppError.badRequest("Missing required fields.");
        }

        const normalizedLoadStatus = String(loadStatus).trim().toUpperCase();
        if (!["EMPTY", "LOADED"].includes(normalizedLoadStatus)) {
            throw AppError.badRequest("loadStatus must be either EMPTY or LOADED.");
        }

        const normalizedVia = normalizeArray(via);
        const normalizedLegBehavior = normalizeArray(legBehavior);
        const shouldCaptureLegBehavior = normalizedLoadStatus === "LOADED";

        if (shouldCaptureLegBehavior && normalizedLegBehavior.length === 0) {
            throw AppError.badRequest("legBehavior is required when loadStatus is LOADED.");
        }

        const result = await prisma.$transaction(async (tx) => {
            const [vehicleType, createdStatus, jobs] = await Promise.all([
                resolveVehicleType(tx, { vehicleTypeId, vehicleTypeName, clientId }),
                resolveInitialTripStatus({ tx, clientId, companyId }),
                resolveJobs(tx, { jobIds, jobNames, clientId, companyId }),
            ]);

            if (!vehicleType) throw AppError.notFound("Vehicle type not found.");
            if (shouldCaptureLegBehavior && jobs.length === 0) throw AppError.badRequest("jobIds or jobNames is required.");

            const hasRouteKm = !(routeKm === undefined || routeKm === null || String(routeKm).trim() === "");
            const resolvedRouteKm = hasRouteKm ? Number(routeKm) : 0;

            if (hasRouteKm && Number.isNaN(resolvedRouteKm)) {
                throw AppError.badRequest("routeKm must be a valid number.");
            }

            const hasRouteEtaSeconds = !(routeEtaSeconds === undefined || routeEtaSeconds === null || String(routeEtaSeconds).trim() === "");
            const resolvedRouteEtaSeconds = hasRouteEtaSeconds ? Number(routeEtaSeconds) : null;

            if (hasRouteEtaSeconds && !Number.isInteger(resolvedRouteEtaSeconds)) {
                throw AppError.badRequest("routeEtaSeconds must be a valid integer.");
            }
            const normalizedRouteSegment = normalizeRouteSegment(routeSegment);

            let approvalRequired = false;

            if (normalizedLoadStatus === "EMPTY") {
                const emptyKmLimit = await resolveEmptyKmLimit(tx, { clientId });
            
                if (emptyKmLimit !== null && resolvedRouteKm > emptyKmLimit) {
                    approvalRequired = true;
                }
            }
            
            if (approvalRequired && (startDate || endDate)) {
                throw AppError.badRequest("Trip requires approval due to empty km limit exceeded. Start/End date cannot be set until approved.");
            }

            const {
                tripSheet,
                resolvedTripSheetId,
                resolvedVehicleId,
                resolvedDriverId,
                resolvedVehicle,
                resolvedDriver,
            } = await resolveTripSheetResources(tx, { tripSheetId, vehicleId, driverId });

            const effectiveTripSheetId = resolvedTripSheetId || tripSheetId || null;
            if (effectiveTripSheetId) {
                await assertNoOpenTripInTripSheet(tx, { tripSheetId: effectiveTripSheetId });
            }

            const totalTransitHours = jobs.reduce((sum, job) => sum + (job.transitTime || 0), 0);
            const totalWeight = jobs.reduce((sum, job) => sum + (job.totalWeight || 0), 0);
            const totalVolume = jobs.reduce((sum, job) => sum + (job.totalVolume || 0), 0);
            const tripCustomer = shouldCaptureLegBehavior
                ? resolveLoadedTripCustomer(jobs)
                : { customerId: null, customerName: null };

            const tripStartDate = startDate ? parseDate(startDate, "startDate") : null;
            const parsedTripPlanStartDate = tripPlanStartDate ? parseDate(tripPlanStartDate, "tripPlanStartDate") : null;
            let tripEndDate = null;
            if (endDate) {
                if (!tripStartDate) {
                    throw AppError.badRequest("startDate is required when endDate is provided.");
                }
                tripEndDate = parseDate(endDate, "endDate");
            } else if (normalizedLoadStatus === "LOADED" && tripStartDate) {
                tripEndDate = new Date(tripStartDate);
                tripEndDate.setHours(tripEndDate.getHours() + totalTransitHours);
            } else if (normalizedLoadStatus === "EMPTY" && tripStartDate && resolvedRouteEtaSeconds) {
                tripEndDate = new Date(tripStartDate.getTime() + resolvedRouteEtaSeconds * 1000);
            }

            if (tripStartDate) {
                validateDateRange(tripStartDate, tripEndDate);

                await assertNoTripOverlap(tx, {
                    tripSheetId: effectiveTripSheetId,
                    vehicleId: resolvedVehicleId,
                    driverId: resolvedDriverId,
                    startDate: tripStartDate,
                    endDate: tripEndDate,
                    clientId,
                    companyId,
                });
            }

            const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
                where: { codeType: "DocumentType", codeValue: "Trip" }
            });
            if (!prefixType) {
                throw AppError.notFound("Prefix type for Trip not found");
            }

            const tripNumber = await commonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            // Determine final status based on provided dates
            let finalStatus = createdStatus;
            let releasedStatus = null;
            let startedStatus = null;
            let closedStatus = null;

            if (tripStartDate) {
                const extraStatuses = await tx.MST_GBL_GeneralCode.findMany({
                    where: {
                        codeType: "TripStatus",
                        codeValue: { in: ["Released", "Started", "Ended", "Closed"] },
                        OR: [{ clientId }, { clientId: 1000 }],
                        deleted: false,
                    },
                    select: { id: true, codeValue: true },
                });

                releasedStatus = extraStatuses.find((s) => s.codeValue === "Released") || null;
                startedStatus  = extraStatuses.find((s) => s.codeValue === "Started")  || null;
                closedStatus   = extraStatuses.find((s) => s.codeValue === "Ended") || extraStatuses.find((s) => s.codeValue === "Closed") || null;

                if (!releasedStatus) throw AppError.unprocessable("'Released' status not found under TripStatus.");
                if (!startedStatus)  throw AppError.unprocessable("'Started' status not found under TripStatus.");
                if (tripEndDate && !closedStatus) throw AppError.unprocessable("'Ended' or 'Closed' status not found under TripStatus.");

                finalStatus = tripEndDate ? closedStatus : startedStatus;
            }

           const previousStatusValue = finalStatus.codeValue;
           
           let currentStatus = finalStatus; // default: same as previousStatus
           
           if (approvalRequired) {
               const pendingStatus = await tx.MST_GBL_GeneralCode.findFirst({
                   where: {
                       codeType: "TripStatus",
                       codeValue: "Pending",
                       OR: [{ clientId }, { clientId: 1000 }],
                       deleted: false,
                   },
                   select: { id: true, codeValue: true },
               });
           
               if (!pendingStatus) throw AppError.unprocessable("'Pending' status not found under TripStatus.");
           
               currentStatus = pendingStatus; 
           }

            const trip = await tx.OPS_PE_TRIP_HEADER.create({
                data: {
                    tripNumber,
                    source,
                    via: shouldCaptureLegBehavior ? normalizedVia.join(",") : null,
                    destination,
                    mode: transportMode || "Road",
                    legBehavior: shouldCaptureLegBehavior ? normalizedLegBehavior.join(",") : null,
                    customerId: tripCustomer.customerId,
                    customerName: tripCustomer.customerName,
                    vehicleTypeId: vehicleType.id,
                    startDate: tripStartDate,
                    tripPlanStartDate: parsedTripPlanStartDate,
                    endDate: tripEndDate,
                    statusId: currentStatus.id,
                    previousStatus: previousStatusValue,
                    tripSheetId: tripSheetId || null,
                    ownershipType: ownershipType || null,
                    vehicleId: resolvedVehicleId,
                    driverId: resolvedDriverId,
                    vehicleNumber: resolvedVehicle?.vehicleNumber || null,
                    driverName: resolvedDriver?.name || null,
                    driverContact: resolvedDriver?.mobile || null,
                    clientId,
                    createdBy,
                    createdById,
                    createdByRole,
                    companyId,
                    branchId: branchId || null,
                    totalWeight,
                    totalVolume,
                    loadStatus: normalizedLoadStatus,
                    routeName,
                    routeId: routeId || null,
                    routeKm: resolvedRouteKm,
                    routeEta: routeEta || null,
                    routeEtaSeconds: resolvedRouteEtaSeconds,
                    entrySource: body.entrySource || null,
                    latitude: body.latitude ?? null,
                    longitude: body.longitude ?? null,
                },
                include: {
                    status: { select: { id: true, codeValue: true } },
                },
            });

            if (approvalRequired) {
               await commonUtility.generateApprovalFlow({
                   documentTypeName: "Trip",
                   documentDate: new Date(),
                   amount: 0,
                   documentId: trip.id,
                   clientId,
                   createdById,
                   createdByRole,
                   companyId,
                   branchId: branchId || null,
                   tx,
               });
            }

            if (ownershipType === "Own") {
            const budgetMatrix = await resolveBudgetMatrix(tx, {
                clientId,
                companyId,
                vehicleNumber: resolvedVehicle?.vehicleNumber,
                vehicleTypeId: vehicleType.id,
                effectiveDate: new Date(),
            });
        
            const matrixCashPerKm       = budgetMatrix ? Number(budgetMatrix.cashPerKm || 0) : 0;
            const matrixFuelAvgKmPerLtr = budgetMatrix ? Number(budgetMatrix.fuelAvgKmPerLtr || 0) : 0;
            const rawBudgetedHSD        = (resolvedRouteKm > 0 && matrixFuelAvgKmPerLtr > 0) ? (resolvedRouteKm / matrixFuelAvgKmPerLtr) : 0;
            const budgetedHSD           = isFinite(rawBudgetedHSD) ? Number(rawBudgetedHSD.toFixed(2)) : 0;
            const budgetAmount          = matrixCashPerKm * resolvedRouteKm;
        
            await tx.FLT_Trip_Budget_Assignment.create({
                data: {
                    tripId: trip.id,
                    tripNumber: trip.tripNumber || "",
                    vehicleNumber: resolvedVehicle.vehicleNumber || "",
                    driver: resolvedDriver.name || "",
                    tripSheetNo: tripSheet?.tripSheetNumber || "",
                    budgetMatrixId: budgetMatrix?.id || null,
                    budgetedHSD,
                    budgetAmount,
                    routeKm: resolvedRouteKm,
                    clientId,
                    companyId,
                    createdBy,
                    createdById,
                    createdByRole,
                },
            });
        }
            await syncRouteSegmentRows(tx, {
                tripId: trip.id,
                routeSegment: normalizedRouteSegment,
                clientId,
                companyId,
                createdBy,
                createdById,
                createdByRole,
            });

            // Always log Created
            await trackTripStatusHistory(tx, {
                trip,
                statusId: createdStatus.id,
                statusValue: createdStatus.codeValue,
                remarks: "Trip created",
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId,
            });

            if (approvalRequired) {
                // Trip is pending approval — skip Released/Started/Ended chain, log Pending instead
                await trackTripStatusHistory(tx, {
                    trip,
                    statusId: currentStatus.id,
                    statusValue: currentStatus.codeValue,
                    remarks: "Trip pending approval - empty km limit exceeded",
                    createdBy,
                    createdById,
                    createdByRole,
                    clientId,
                    companyId,
                });
            } else if (tripStartDate) {
                // Normal flow — log Released, Started, (Ended if applicable)
                if (releasedStatus) {
                    await trackTripStatusHistory(tx, {
                        trip,
                        statusId: releasedStatus.id,
                        statusValue: releasedStatus.codeValue,
                        remarks: "Trip released",
                        createdBy,
                        createdById,
                        createdByRole,
                        clientId,
                        companyId,
                    });
                }
                if (startedStatus) {
                    await trackTripStatusHistory(tx, {
                        trip,
                        statusId: startedStatus.id,
                        statusValue: startedStatus.codeValue,
                        remarks: "Trip started",
                        createdBy,
                        createdById,
                        createdByRole,
                        clientId,
                        companyId,
                    });
                }
                if (tripEndDate && closedStatus) {
                    await trackTripStatusHistory(tx, {
                        trip,
                        statusId: closedStatus.id,
                        statusValue: closedStatus.codeValue,
                        remarks: "Trip ended",
                        createdBy,
                        createdById,
                        createdByRole,
                        clientId,
                        companyId,
                    });
                }
            }

            const assignedJobIds = jobs.map((job) => job.id);
            if (assignedJobIds.length > 0) {
                await tx.OPS_BR_Job.updateMany({
                    where: { id: { in: assignedJobIds } },
                    data: {
                        tripId: trip.id,
                        status: "Assigned",
                    },
                });
            }

            await syncTripCnTracking(tx, {
                trip,
                routeSegment: normalizedRouteSegment,
                jobs,
                clientId,
                companyId,
                createdBy,
                createdById,
                createdByRole,
            });

            if (resolvedVehicle?.vehicleNumber) {
                await commonUtility.updateGPSCurrentTripStatus(tx, resolvedVehicle.vehicleNumber, {
                    id: trip.id,
                    tripNumber: trip.tripNumber,
                    tripSheetNumber: tripSheet?.tripSheetNumber || null,
                    source: trip.source,
                    destination: trip.destination,
                    statusValue: currentStatus.codeValue || null,
                    driverName: resolvedDriver?.name || null,
                    driverContact: resolvedDriver?.mobile || null,
                    clientId,
                });
            }

            if (resolvedVehicleId) {
                const vehicleCurrentStatus = resolvedVehicle?.vehicleStatus?.codeValue || 'N/A';
                const inTripVehicleStatus = await tripSheetRepository.findInTripVehicleStatus(tx);

                if (inTripVehicleStatus) {
                    await tx.MST_FLT_Vehicle.update({
                        where: { id: resolvedVehicleId },
                        data: { vehicleStatusId: inTripVehicleStatus.id },
                    });
                }

                // Entry 1: always — current → In Trip
                await commonUtility.logVehicleEvent(tx, {
                    vehicleId: resolvedVehicleId,
                    oldStatus: vehicleCurrentStatus,
                    newStatus: 'In Trip',
                    remarks: `Trip ${trip.tripNumber} allocated`,
                    createdBy,
                    tripId: trip.id,
                    documentType: 'Trip',
                    documentNumber: trip.tripNumber,
                });

                if (tripEndDate) {
                    // Entry 2: In Trip → Available
                    const availableVehicleStatus = await tripSheetRepository.findAvailableVehicleStatus(tx);
                    if (availableVehicleStatus) {
                        await tx.MST_FLT_Vehicle.update({
                            where: { id: resolvedVehicleId },
                            data: { vehicleStatusId: availableVehicleStatus.id },
                        });
                    }
                    await commonUtility.logVehicleEvent(tx, {
                        vehicleId: resolvedVehicleId,
                        oldStatus: 'In Trip',
                        newStatus: 'Available',
                        remarks: `Trip ${trip.tripNumber} ended`,
                        createdBy,
                        tripId: trip.id,
                        documentType: 'Trip',
                        documentNumber: trip.tripNumber,
                    });
                }
            }

            return {
                trip,
                assignedJobs: assignedJobIds.length,
            };
        }, DEFAULT_TX_OPTIONS);

        return {
            message: "Trip allocated successfully",
            trip: await mapTripResponse(result.trip),
            assignedJobs: result.assignedJobs,
        };
    } catch (error) {
        throw commonErrorHandler(error, "Trip", "AllocateTrip");
    }
};

const searchTrips = async (body = {}) => {
    const {
        page = 1,
        limit = 25,
        search,
        statusId: directStatusId,
        vehicleId: directVehicleId,
        driverId: directDriverId,
        routeId: directRouteId,
        loadStatus,
        filters,
        startDateFrom: directStartDateFrom,
        startDateTo: directStartDateTo,
        clientId,
        companyId,
    } = body;

    const statusId = directStatusId ?? filters?.statusId;
    const vehicleId = directVehicleId ?? filters?.vehicleId;
    const driverId = directDriverId ?? filters?.driverId;
    const routeId = directRouteId ?? filters?.routeId;
    const startDateFrom = directStartDateFrom ?? filters?.startDateFrom;
    const startDateTo = directStartDateTo ?? filters?.startDateTo;

    const where = {
        ...getTripScopedWhere({ clientId, companyId }),
    };

    if (statusId) where.statusId = statusId;
    if (vehicleId) where.vehicleId = vehicleId;
    if (driverId) where.driverId = driverId;
    if (routeId) where.routeId = routeId;

    const requestedLoadStatus = loadStatus ?? filters?.loadStatus;
    if (requestedLoadStatus !== undefined && requestedLoadStatus !== null && String(requestedLoadStatus).trim() !== "") {
        const normalizedLoadStatus = String(requestedLoadStatus).trim().toUpperCase();
        if (!["EMPTY", "LOADED"].includes(normalizedLoadStatus)) {
            throw AppError.badRequest("loadStatus must be either EMPTY or LOADED.");
        }
        where.loadStatus = normalizedLoadStatus;
    }

    if (search) {
        where.OR = [
            { tripNumber: { contains: String(search), mode: "insensitive" } },
            { source: { contains: String(search), mode: "insensitive" } },
            { destination: { contains: String(search), mode: "insensitive" } },
            { routeName: { contains: String(search), mode: "insensitive" } },
            { vehicleNumber: { contains: String(search), mode: "insensitive" } },
            { driverName: { contains: String(search), mode: "insensitive" } },
        ];
    }

    const tripPlanStartDateFrom = body.tripPlanStartDateFrom ?? filters?.tripPlanStartDateFrom;
    const tripPlanStartDateTo = body.tripPlanStartDateTo ?? filters?.tripPlanStartDateTo;

    if (startDateFrom || startDateTo) {
        where.startDate = {
            ...(startDateFrom && { gte: parseDate(startDateFrom, "startDateFrom") }),
            ...(startDateTo && { lte: parseDate(startDateTo, "startDateTo") }),
        };
    }

    if (tripPlanStartDateFrom || tripPlanStartDateTo) {
        where.tripPlanStartDate = {
            ...(tripPlanStartDateFrom && { gte: parseDate(tripPlanStartDateFrom, "tripPlanStartDateFrom") }),
            ...(tripPlanStartDateTo && { lte: parseDate(tripPlanStartDateTo, "tripPlanStartDateTo") }),
        };
    }

    const take = parsePositiveInteger(limit, "limit", 25, 100);
    const currentPage = parsePositiveInteger(page, "page", 1);
    const skip = (currentPage - 1) * take;

    const resolveTripInclude = (customInclude) => {
        let finalInclude = { ...tripInclude };
        if (customInclude && typeof customInclude === "object" && !Array.isArray(customInclude)) {
            finalInclude = { ...customInclude, ...tripInclude };
        }
        finalInclude.tripEvents = finalInclude.tripEvents || tripInclude.tripEvents;
        finalInclude.tripSubEvents = finalInclude.tripSubEvents || tripInclude.tripSubEvents;
        return finalInclude;
    };

    const [data, totalRecords] = await Promise.all([
        prisma.OPS_PE_TRIP_HEADER.findMany({
            where,
            include: resolveTripInclude(body.include),
            orderBy: { createdAt: "desc" },
            skip,
            take,
        }),
        prisma.OPS_PE_TRIP_HEADER.count({ where }),
    ]);

    return {
        message: "Trips loaded",
        data: {
            data: await mapTripListResponse(data),
            totalRecords,
            totalPages: Math.ceil(totalRecords / take),
            currentPage,
        },
    };
};

const getTripById = async ({ tripId, clientId, companyId }) => {
    const trip = await prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            id: tripId,
            ...getTripScopedWhere({ clientId, companyId }),
        },
        include: tripInclude,
    });

    if (!trip) throw AppError.notFound("Trip not found");

    return {
        message: "Trip details loaded",
        data: await mapTripResponse(trip),
    };
};

const updateTrip = async (tripId, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await getTripDetails(tx, tripId, body);
            if (!existing) throw AppError.notFound("Trip not found");
            if (isTripLockedForGeneralUpdate(existing)) {
                throw AppError.unprocessable("Cancelled or ended trip cannot be updated. Only end date can be changed.");
            }

            const data = {};

            if (body.startDate !== undefined) {
                if (body.startDate) {
                    data.startDate = new Date(body.startDate);
                } else {
                    data.startDate = null;
                }
            }

            if (body.tripPlanStartDate !== undefined) {
                if (body.tripPlanStartDate) {
                    data.tripPlanStartDate = new Date(body.tripPlanStartDate);
                } else {
                    data.tripPlanStartDate = null;
                }
            }

            if (body.endDate !== undefined) {
                if (body.endDate) {
                    data.endDate = new Date(body.endDate);
                } else {
                    data.endDate = null;
                }
            }

            const simpleFields = [
                "source",
                "via",
                "destination",
                "transportMode",
                "ownershipType",
                "loadStatus",
                "vehicleTypeId",
                "totalWeight",
                "totalVolume",
                "legBehavior",
                "branchId",
                "routeEta",
                "routeEtaSeconds",
            ];

            for (const field of simpleFields) {
                if (body[field] !== undefined) {
                    data[field === "transportMode" ? "mode" : field] = body[field];
                }
            }

            if (body.routeEtaSeconds === undefined && body.routeEtaSecond !== undefined) {
                data.routeEtaSeconds = body.routeEtaSecond;
            }

            if (data.loadStatus !== undefined) {
                data.loadStatus = String(data.loadStatus).trim().toUpperCase();
                if (!["EMPTY", "LOADED"].includes(data.loadStatus)) {
                    throw AppError.badRequest("loadStatus must be either EMPTY or LOADED.");
                }
            }

            if (Array.isArray(body.via)) data.via = body.via.join(",");
            if (Array.isArray(body.legBehavior)) data.legBehavior = body.legBehavior.join(",");
            ["routeEta", "routeEtaSeconds"].forEach((field) => {
                if (data[field] !== undefined && data[field] !== null && String(data[field]).trim() === "") {
                    data[field] = null;
                }
            });

            if (data.routeEtaSeconds !== undefined && data.routeEtaSeconds !== null) {
                const numericRouteEtaSeconds = Number(data.routeEtaSeconds);
                if (!Number.isInteger(numericRouteEtaSeconds)) {
                    throw AppError.badRequest("routeEtaSeconds must be a valid integer.");
                }
                data.routeEtaSeconds = numericRouteEtaSeconds;
            }
            const normalizedRouteSegment = body.routeSegment !== undefined
                ? normalizeRouteSegment(body.routeSegment)
                : undefined;

            if (body.routeKm !== undefined) {
                const numericRouteKm = Number(body.routeKm);
                if (Number.isNaN(numericRouteKm)) throw AppError.badRequest("routeKm must be a valid number.");
                data.routeKm = numericRouteKm;
            }

            if (body.routeId !== undefined) {
                if (body.routeId) {
                    const route = await resolveRoute(tx, {
                        routeId: body.routeId,
                        routeName: body.routeName,
                        clientId: body.clientId,
                        companyId: body.companyId,
                    });
                    if (!route) throw AppError.notFound("Route not found");
                    data.routeId = route.id;
                    data.routeName = body.routeName || route.name;
                } else {
                    data.routeId = null;
                    if (body.routeName !== undefined) data.routeName = String(body.routeName || "").trim();
                }
            } else if (body.routeName !== undefined) {
                const routeNameValue = String(body.routeName || "").trim();
                if (!routeNameValue) throw AppError.badRequest("routeName is required");
                data.routeName = routeNameValue;
            }

            const hasResourceChange = body.tripSheetId !== undefined || body.vehicleId !== undefined || body.driverId !== undefined;
            let resolvedVehicleId = body.vehicleId !== undefined ? body.vehicleId : existing.vehicleId;
            let resolvedDriverId = body.driverId !== undefined ? body.driverId : existing.driverId;
            let resolvedVehicle = existing.vehicle ? { vehicleNumber: existing.vehicle.vehicleNumber } : null;
            let resolvedDriver = existing.driver ? { name: existing.driver.name, mobile: existing.driver.mobile } : null;
            let tripSheet = existing.tripSheet;

            if (hasResourceChange) {
                const resources = await resolveTripSheetResources(tx, {
                    tripSheetId: body.tripSheetId,
                    vehicleId: body.vehicleId,
                    driverId: body.driverId,
                    allowMissingTripSheetWithDirectResource: true,
                });
                tripSheet = resources.tripSheet || null;
                const resolvedTripSheetId = resources.resolvedTripSheetId;
                resolvedVehicleId = resources.resolvedVehicleId;
                resolvedDriverId = resources.resolvedDriverId;
                resolvedVehicle = resources.resolvedVehicle;
                resolvedDriver = resources.resolvedDriver;

                if (body.tripSheetId !== undefined) {
                    const requestedTripSheetId = body.tripSheetId;
                    const requestedAsString = requestedTripSheetId === null || requestedTripSheetId === undefined
                        ? ""
                        : String(requestedTripSheetId).trim();

                    if (!requestedAsString) {
                        data.tripSheetId = null;
                    } else if (resolvedTripSheetId) {
                        data.tripSheetId = resolvedTripSheetId;
                    }
                }
                data.vehicleId = resolvedVehicleId;
                data.driverId = resolvedDriverId;
                data.vehicleNumber = resolvedVehicle?.vehicleNumber || null;
                data.driverName = resolvedDriver?.name || null;
                data.driverContact = resolvedDriver?.mobile || null;
            }


            const startDate = body.startDate ?? existing.startDate;
            const endDate = body.endDate ?? existing.endDate;

            if (startDate && endDate) {
                validateDateRange(startDate, endDate);
            }

            let startedStatus = null;
            
            if (!existing.startDate && body.startDate) {
                startedStatus = await tripRepository.findGeneralCode(
                    tx,
                    "Started",
                    "TripStatus"
                );
            
                if (!startedStatus) {
                    throw AppError.notFound("Started status not found");
                }
            
                data.status = { connect: { id: startedStatus.id } };
                data.previousStatus = existing.status?.codeValue;
            }

            const effectiveLoadStatus = String(data.loadStatus || existing.loadStatus || "").trim().toUpperCase();
            const hasJobSyncPayload = body.jobIds !== undefined || body.jobNames !== undefined;


            if (hasJobSyncPayload && effectiveLoadStatus !== "LOADED") {
                throw AppError.badRequest("jobIds/jobNames sync is allowed only for LOADED trips");
            }

            if (hasJobSyncPayload && effectiveLoadStatus === "LOADED") {
                const syncedJobTotals = await syncLoadedTripJobs(tx, {
                    tripId,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    jobIds: body.jobIds,
                    jobNames: body.jobNames,
                });

                data.totalWeight = syncedJobTotals.totalWeight;
                data.totalVolume = syncedJobTotals.totalVolume;
                data.customerId = syncedJobTotals.customerId;
                data.customerName = syncedJobTotals.customerName;
            } else if (data.loadStatus === "EMPTY") {
                data.customerId = null;
                data.customerName = null;
            }

            const targetTripSheetId = data.tripSheetId !== undefined ? data.tripSheetId : existing.tripSheetId;
            if (targetTripSheetId && (body.tripSheetId !== undefined || hasResourceChange)) {
                await assertNoOpenTripInTripSheet(tx, {
                    tripSheetId: targetTripSheetId,
                    excludeTripId: tripId,
                });
            }

            const shouldValidateOverlap = hasResourceChange
                || body.startDate !== undefined
                || body.endDate !== undefined;


            if (shouldValidateOverlap && startDate) {
                await assertNoTripOverlap(tx, {
                    tripId,
                    tripSheetId: targetTripSheetId,
                    vehicleId: resolvedVehicleId,
                    driverId: resolvedDriverId,
                    startDate,
                    endDate,
                    clientId: body.clientId,
                    companyId: body.companyId,
                });
            }

            const changedFields = Object.keys(data);
            if (body.routeSegment !== undefined) {
                changedFields.push("routeSegment");
            }

            if (body.routeSegment !== undefined) {
                await syncRouteSegmentRows(tx, {
                    tripId,
                    routeSegment: normalizedRouteSegment,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    createdBy: body.updatedBy || existing.createdBy,
                    createdById: body.updatedById || existing.createdById,
                    createdByRole: body.updatedByRole || existing.createdByRole,
                });

                await syncTripCnTracking(tx, {
                    trip: existing,
                    routeSegment: normalizedRouteSegment,
                    jobs: [],
                    clientId: body.clientId,
                    companyId: body.companyId,
                    createdBy: body.updatedBy || existing.createdBy,
                    createdById: body.updatedById || existing.createdById,
                    createdByRole: body.updatedByRole || existing.createdByRole,
                });
            }

            const updated = await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: tripId },
                data,
                include: tripInclude,
            });
            
            if (startedStatus) {
                await trackTripStatusHistory(tx, {
                    trip: updated,
                    statusId: startedStatus.id,
                    statusValue: startedStatus.codeValue,
                    remarks: "Trip started",
                    createdBy: body.updatedBy || existing.createdBy,
                    createdById: body.updatedById || existing.createdById,
                    createdByRole: body.updatedByRole || existing.createdByRole,
                    clientId: body.clientId,
                    companyId: body.companyId,
                });
            }

            await trackTripHistory(tx, {
                trip: updated,
                status: updated.status?.codeValue || "Updated",
                remarks: buildUpdateRemark(existing, updated, changedFields, body.remark),
                currentLocation: updated.source,
                createdBy: body.updatedBy || existing.createdBy,
                createdById: body.updatedById || existing.createdById,
                createdByRole: body.updatedByRole || existing.createdByRole,
                clientId: body.clientId,
                companyId: body.companyId,
            });

            if (resolvedVehicle?.vehicleNumber) {
                await commonUtility.updateGPSCurrentTripStatus(tx, resolvedVehicle.vehicleNumber, {
                    id: updated.id,
                    tripNumber: updated.tripNumber,
                    tripSheetNumber: tripSheet?.tripSheetNumber || null,
                    source: updated.source,
                    destination: updated.destination,
                    statusValue: updated.status?.codeValue || null,
                    driverName: resolvedDriver?.name || null,
                    driverContact: resolvedDriver?.mobile || null,
                    clientId: body.clientId,
                });
            }

            const oldVehicleId = existing.vehicleId;
            const newVehicleId = data.vehicleId !== undefined ? data.vehicleId : existing.vehicleId;
            if (hasResourceChange && newVehicleId && oldVehicleId !== newVehicleId) {
                // old vehicle → Scheduled (back to tripsheet state)
                if (oldVehicleId) {
                    await commonUtility.logVehicleEvent(tx, {
                        vehicleId: oldVehicleId,
                        oldStatus: existing.vehicle?.vehicleStatus?.codeValue || 'In Trip',
                        newStatus: 'Scheduled',
                        remarks: `Vehicle removed from trip ${existing.tripNumber}`,
                        createdBy: body.updatedBy || body.updateBy || existing.createdBy || 'System',
                        tripId: existing.id,
                        documentType: 'Trip',
                        documentNumber: existing.tripNumber,
                    });
                }
                // new vehicle → current status → Scheduled
                const newVehicleFull = await tx.MST_FLT_Vehicle.findUnique({
                    where: { id: newVehicleId },
                    select: { vehicleStatus: { select: { codeValue: true } } },
                });
                await commonUtility.logVehicleEvent(tx, {
                    vehicleId: newVehicleId,
                    oldStatus: newVehicleFull?.vehicleStatus?.codeValue || 'N/A',
                    newStatus: 'Scheduled',
                    remarks: `Vehicle assigned to trip ${updated.tripNumber}`,
                    createdBy: body.updatedBy || body.updateBy || existing.createdBy || 'System',
                    tripId: updated.id,
                    documentType: 'Trip',
                    documentNumber: updated.tripNumber,
                });
            }

            return {
                message: "Trip updated successfully",
                data: await mapTripResponse(updated),
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "Trip", "UpdateTrip");
    }
};

function roundJobMeasure(value) {
    return Number(Number(value || 0).toFixed(3));
}

function parseCnList(input) {
    if (!input) return [];
    if (Array.isArray(input)) {
        return input.map((item) => {
            if (typeof item === "string") return item.trim();
            if (item && typeof item === "object") return String(item.gcNumber || item.cnNumber || item.docNumber || "").trim();
            return String(item || "").trim();
        }).filter(Boolean);
    }
    if (typeof input === "string") {
        try {
            const parsed = JSON.parse(input);
            if (Array.isArray(parsed)) return parseCnList(parsed);
        } catch (e) {
            return input.split(",").map((s) => s.trim()).filter(Boolean);
        }
    }
    return [];
}

const normalizeInventoryMatchToken = (val) => (val === undefined || val === null ? "" : String(val).trim().toLowerCase());

async function findActiveHubCnInvAtBranch(tx, {
    cnNumber,
    branchId,
    clientId,
    gcId = null,
    bayId = null,
    includeInTransitTripNumber = null,
    allowFallbackNonTransferred = false,
}) {
    if (!cnNumber) return null;

    let resolvedGcId = gcId;
    if (!resolvedGcId) {
        const cn = await tx.OM_CN_Header.findFirst({
            where: { gcNumber: cnNumber, ...(clientId ? { clientId } : {}) },
            select: { id: true },
        });
        resolvedGcId = cn?.id || null;
    }

    const identityOr = [
        ...(resolvedGcId ? [{ gcId: resolvedGcId }] : []),
        { docNumber: cnNumber },
    ];
    const include = {
        gc: {
            select: {
                id: true,
                bookingId: true,
                clientId: true,
                companyId: true,
            },
        },
        transactions: true,
    };

    if (branchId) {
        const receivedAtBranch = await tx.HUB_INV_CN_Header.findFirst({
            where: {
                branchId,
                status: "received",
                ...(clientId ? { clientId } : {}),
                OR: identityOr,
            },
            orderBy: { createdAt: "desc" },
            include,
        });
        if (receivedAtBranch) return receivedAtBranch;
    }

    if (bayId) {
        const receivedInBay = await tx.HUB_INV_CN_Header.findFirst({
            where: {
                status: "received",
                ...(clientId ? { clientId } : {}),
                OR: identityOr,
                transactions: { some: { bayNumberId: bayId } },
            },
            orderBy: { createdAt: "desc" },
            include,
        });
        if (receivedInBay) return receivedInBay;
    }

    if (includeInTransitTripNumber && branchId) {
        const inTransitForTrip = await tx.HUB_INV_CN_Header.findFirst({
            where: {
                branchId,
                status: "in-transit",
                receiveByDocNumber: includeInTransitTripNumber,
                ...(clientId ? { clientId } : {}),
                OR: identityOr,
            },
            orderBy: { createdAt: "desc" },
            include,
        });
        if (inTransitForTrip) return inTransitForTrip;
    }

    if (allowFallbackNonTransferred && branchId) {
        return tx.HUB_INV_CN_Header.findFirst({
            where: {
                branchId,
                status: { not: "transferred" },
                ...(clientId ? { clientId } : {}),
                OR: identityOr,
            },
            orderBy: { createdAt: "desc" },
            include,
        });
    }

    return null;
}

const getGoodsRowSlotCount = (sd) => {
    const labelCount = Array.isArray(sd?.labelSerials) ? sd.labelSerials.length : 0;
    const serialCount = Array.isArray(sd?.serials) ? sd.serials.length : 0;
    const declaredQty = Number(sd?.quantity ?? sd?.totalPackages ?? 0) || 0;
    return Math.max(declaredQty, labelCount, serialCount, 1);
};

function buildPartialLoadGoodsLookup(loadedGoods = [], shortGoods = []) {
    const loadedSlotTokens = new Set();
    const shortSlotTokens = new Set();
    const ghuSummaryByToken = new Map();

    const registerGoods = (rows, isLoaded) => {
        for (const sd of rows) {
            const qty = getGoodsRowSlotCount(sd);
            const ghuTokens = compactUnique(
                [sd.ghuSrNo, sd.ghuCode, sd.ghuid, sd.id].map(normalizeInventoryMatchToken)
            );
            const slotTokens = compactUnique([
                ...(sd.labelSerials || []).flatMap((s) => [s?.serialNo, s?.id]),
                ...(sd.serials || []).flatMap((s) => [s?.serialNo, s?.id]),
            ].map(normalizeInventoryMatchToken));

            for (const st of slotTokens) {
                if (isLoaded) loadedSlotTokens.add(st);
                else shortSlotTokens.add(st);
            }

            if (!ghuTokens.length) continue;

            // Share one Mutable summary object across all aliases of the same GHU
            let summary = null;
            for (const gt of ghuTokens) {
                if (ghuSummaryByToken.has(gt)) {
                    summary = ghuSummaryByToken.get(gt);
                    break;
                }
            }
            if (!summary) {
                summary = {
                    loadedQty: 0,
                    shortQty: 0,
                    loadedSlotTokens: new Set(),
                    shortSlotTokens: new Set(),
                };
            }
            if (isLoaded) {
                summary.loadedQty += qty;
                slotTokens.forEach((st) => summary.loadedSlotTokens.add(st));
            } else {
                summary.shortQty += qty;
                slotTokens.forEach((st) => summary.shortSlotTokens.add(st));
            }
            for (const gt of ghuTokens) {
                ghuSummaryByToken.set(gt, summary);
            }
        }
    };

    registerGoods(loadedGoods, true);
    registerGoods(shortGoods, false);

    return { loadedSlotTokens, shortSlotTokens, ghuSummaryByToken };
}

function buildExplicitGhuTokenSet(ghus) {
    const tokens = new Set();
    if (!Array.isArray(ghus)) return tokens;

    for (const g of ghus) {
        if (!g) continue;
        if (typeof g === "string" || typeof g === "number") {
            const tok = normalizeInventoryMatchToken(g);
            if (tok) tokens.add(tok);
            continue;
        }
        if (typeof g === "object") {
            for (const c of [g.labelSerialNo, g.serialNo, g.packageNumber, g.ghuNumber, g.ghu, g.ghuSerialNo, g.ghuCode, g.ghuId, g.ghuid, g.id]) {
                const tok = normalizeInventoryMatchToken(c);
                if (tok) tokens.add(tok);
            }
        }
    }
    return tokens;
}

async function applyPartialLoadHubInventorySplit(tx, {
    cnInv,
    suffixResult,
    itemConfig,
    activeTrip,
    createdBy,
    createdById,
    createdByRole,
}) {
    const { parentGc, suffixGc, loadedCount, remainingPackages } = suffixResult;
    const [loadedGoods, shortGoods] = await Promise.all([
        tx.OM_BR_Goods.findMany({
            where: { gcId: parentGc.id },
            include: { labelSerials: true, serials: true },
        }),
        tx.OM_BR_Goods.findMany({
            where: { gcId: suffixGc.id },
            include: { labelSerials: true, serials: true },
        }),
    ]);

    const totalPkgs = (loadedCount || 0) + (remainingPackages || 0);
    const ratio = totalPkgs > 0 ? loadedCount / totalPkgs : 1;
    const preSplitSnap = summarizeHubCnInvActiveState(cnInv);
    const origWeight = preSplitSnap ? preSplitSnap.activeWeight : Number(cnInv.totalWeight ?? 0);
    const origVolume = preSplitSnap ? preSplitSnap.activeVolume : Number(cnInv.totalVolume ?? 0);
    const invLoadedWeight = Math.round(origWeight * ratio * 1000) / 1000;
    const invSuffixWeight = Math.round((origWeight - invLoadedWeight) * 1000) / 1000;
    const invLoadedVolume = Math.round(origVolume * ratio * 1000) / 1000;
    const invSuffixVolume = Math.round((origVolume - invLoadedVolume) * 1000) / 1000;

    const suffixCnInv = await tx.HUB_INV_CN_Header.create({
        data: {
            docType: cnInv.docType || "GC",
            gcId: suffixGc.id,
            docNumber: suffixGc.gcNumber,
            branchId: cnInv.branchId,
            scan: false,
            status: "received",
            receiptDate: cnInv.receiptDate || new Date(),
            nextLocationId: cnInv.nextLocationId,
            damage: Boolean(cnInv.damage),
            damageRemarks: cnInv.damageRemarks || null,
            receiveByDocType: cnInv.receiveByDocType || null,
            receiveByDocNumber: cnInv.receiveByDocNumber || null,
            clientId: cnInv.clientId,
            companyId: cnInv.companyId,
            sourceBranchId: cnInv.sourceBranchId,
            sourceBranchName: cnInv.sourceBranchName,
            destinationBranchId: cnInv.destinationBranchId,
            destinationBranchName: cnInv.destinationBranchName,
            customerId: cnInv.customerId,
            customerName: cnInv.customerName,
            customerCode: cnInv.customerCode,
            consignorId: cnInv.consignorId,
            consignorName: cnInv.consignorName,
            consignorMobile: cnInv.consignorMobile,
            consignorEmail: cnInv.consignorEmail,
            consignorAddress: cnInv.consignorAddress,
            consigneeId: cnInv.consigneeId,
            consigneeName: cnInv.consigneeName,
            consigneeMobile: cnInv.consigneeMobile,
            consigneeEmail: cnInv.consigneeEmail,
            consigneeAddress: cnInv.consigneeAddress,
            totalPackages: remainingPackages,
            totalWeight: invSuffixWeight,
            totalVolume: invSuffixVolume,
            createdBy: createdBy || cnInv.createdBy || "System",
            createdById: createdById || cnInv.createdById || "System",
            createdByRole: createdByRole || cnInv.createdByRole || "System",
        },
    });

    await tx.HUB_INV_CN_Header.update({
        where: { id: cnInv.id },
        data: {
            status: "in-transit",
            scan: true,
            receiveByDocType: "TRIP",
            receiveByDocNumber: activeTrip.tripNumber || null,
            totalPackages: loadedCount,
            totalWeight: invLoadedWeight,
            totalVolume: invLoadedVolume,
        },
    });

    const { loadedSlotTokens, shortSlotTokens, ghuSummaryByToken } = buildPartialLoadGoodsLookup(loadedGoods, shortGoods);
    const explicitLoadedTokens = buildExplicitGhuTokenSet(itemConfig?.ghus);
    const detailRows = Array.isArray(cnInv.transactions) ? cnInv.transactions : [];
    const detailPkgTokenSet = new Set(detailRows.map((d) => normalizeInventoryMatchToken(d.packageNumber)).filter(Boolean));
    const removedBayIds = [];
    const branchExceptionDetails = [];

    for (const detail of detailRows) {
        if (detail.activityType === "shortage" || detail.activityType === "excess") {
            const pkgToken = normalizeInventoryMatchToken(detail.packageNumber);
            if (!explicitLoadedTokens.has(pkgToken)) {
                branchExceptionDetails.push(detail);
                continue;
            }
            await approvalFlowService.assertBayExceptionPackagesApprovedForMovement(tx, [detail], {
                cnId: parentGc.id,
            });
        }
        const pkgToken = normalizeInventoryMatchToken(detail.packageNumber);
        const isLoadedSlot = loadedSlotTokens.has(pkgToken) && !shortSlotTokens.has(pkgToken);
        const isShortSlot = shortSlotTokens.has(pkgToken) && !loadedSlotTokens.has(pkgToken);

        if (isLoadedSlot) {
            if (detail.bayNumberId) removedBayIds.push(detail.bayNumberId);
            await tx.HUB_INV_CN_Detail.update({
                where: { id: detail.id },
                data: { activityType: "loading", scan: true, bayNumberId: null },
            });
            continue;
        }

        if (isShortSlot) {
            await tx.HUB_INV_CN_Detail.update({
                where: { id: detail.id },
                data: { hubCNInvId: suffixCnInv.id },
            });
            continue;
        }

        const ghuSummary = ghuSummaryByToken.get(pkgToken);
        if (ghuSummary) {
            // Subtract slots already represented as separate HUB_INV_CN_Detail rows (e.g. Shortage bay splits)
            const sepLoadedCount = [...ghuSummary.loadedSlotTokens].filter((st) => st !== pkgToken && detailPkgTokenSet.has(st)).length;
            const sepShortCount = [...ghuSummary.shortSlotTokens].filter((st) => st !== pkgToken && detailPkgTokenSet.has(st)).length;
            const effLoadedQty = Math.max(0, ghuSummary.loadedQty - sepLoadedCount);
            const effShortQty = Math.max(0, ghuSummary.shortQty - sepShortCount);

            if (effLoadedQty > 0 && effShortQty === 0) {
                if (detail.bayNumberId) removedBayIds.push(detail.bayNumberId);
                await tx.HUB_INV_CN_Detail.update({
                    where: { id: detail.id },
                    data: { activityType: "loading", scan: true, bayNumberId: null },
                });
            } else if (effLoadedQty === 0 && effShortQty > 0) {
                await tx.HUB_INV_CN_Detail.update({
                    where: { id: detail.id },
                    data: { hubCNInvId: suffixCnInv.id },
                });
            } else if (effLoadedQty > 0 && effShortQty > 0) {
                const ghuTotal = effLoadedQty + effShortQty;
                const ghuKeepRatio = effLoadedQty / ghuTotal;
                const origDWeight = Number(detail.weight || 0);
                const origDVolume = Number(detail.volume || 0);
                const loadedDWeight = Math.round(origDWeight * ghuKeepRatio * 1000) / 1000;
                const loadedDVolume = Math.round(origDVolume * ghuKeepRatio * 1000) / 1000;

                const origBayNumberId = detail.bayNumberId || null;
                if (origBayNumberId) removedBayIds.push(origBayNumberId);
                await tx.HUB_INV_CN_Detail.update({
                    where: { id: detail.id },
                    data: {
                        weight: loadedDWeight,
                        volume: loadedDVolume,
                        activityType: "loading",
                        scan: true,
                        bayNumberId: null,
                    },
                });
                await tx.HUB_INV_CN_Detail.create({
                    data: {
                        hubCNInvId: suffixCnInv.id,
                        packageNumber: detail.packageNumber,
                        weight: Math.round((origDWeight - loadedDWeight) * 1000) / 1000,
                        volume: Math.round((origDVolume - loadedDVolume) * 1000) / 1000,
                        scan: Boolean(detail.scan),
                        activityType: detail.activityType || "receipt",
                        remarks: detail.remarks || null,
                        damage: Boolean(detail.damage),
                        damageRemarks: detail.damageRemarks || null,
                        bayNumberId: origBayNumberId,
                    },
                });
            } else {
                await tx.HUB_INV_CN_Detail.update({
                    where: { id: detail.id },
                    data: { hubCNInvId: suffixCnInv.id },
                });
            }
            continue;
        }

        if (explicitLoadedTokens.has(pkgToken)) {
            if (detail.bayNumberId) removedBayIds.push(detail.bayNumberId);
            await tx.HUB_INV_CN_Detail.update({
                where: { id: detail.id },
                data: { activityType: "loading", scan: true, bayNumberId: null },
            });
        } else {
            await tx.HUB_INV_CN_Detail.update({
                where: { id: detail.id },
                data: { hubCNInvId: suffixCnInv.id },
            });
        }
    }

    if (branchExceptionDetails.length > 0 && cnInv.branchId) {
        const exWeight = Math.round(branchExceptionDetails.reduce((s, d) => s + Number(d?.weight || 0), 0) * 1000) / 1000;
        const exVolume = Math.round(branchExceptionDetails.reduce((s, d) => s + Number(d?.volume || 0), 0) * 1000) / 1000;
        const branchExceptionHolder = await tx.HUB_INV_CN_Header.create({
            data: {
                docType: cnInv.docType || "GC",
                gcId: parentGc.id,
                docNumber: parentGc.gcNumber,
                branchId: cnInv.branchId,
                scan: false,
                status: "received",
                receiptDate: cnInv.receiptDate || new Date(),
                nextLocationId: cnInv.nextLocationId,
                damage: Boolean(cnInv.damage),
                damageRemarks: cnInv.damageRemarks || null,
                receiveByDocType: cnInv.receiveByDocType || null,
                receiveByDocNumber: cnInv.receiveByDocNumber || null,
                clientId: cnInv.clientId,
                companyId: cnInv.companyId,
                sourceBranchId: cnInv.sourceBranchId,
                sourceBranchName: cnInv.sourceBranchName,
                destinationBranchId: cnInv.destinationBranchId,
                destinationBranchName: cnInv.destinationBranchName,
                customerId: cnInv.customerId,
                customerName: cnInv.customerName,
                customerCode: cnInv.customerCode,
                consignorId: cnInv.consignorId,
                consignorName: cnInv.consignorName,
                consignorMobile: cnInv.consignorMobile,
                consignorEmail: cnInv.consignorEmail,
                consignorAddress: cnInv.consignorAddress,
                consigneeId: cnInv.consigneeId,
                consigneeName: cnInv.consigneeName,
                consigneeMobile: cnInv.consigneeMobile,
                consigneeEmail: cnInv.consigneeEmail,
                consigneeAddress: cnInv.consigneeAddress,
                totalPackages: branchExceptionDetails.length,
                totalWeight: exWeight,
                totalVolume: exVolume,
                createdBy: createdBy || cnInv.createdBy || "System",
                createdById: createdById || cnInv.createdById || "System",
                createdByRole: createdByRole || cnInv.createdByRole || "System",
            },
        });
        await tx.HUB_INV_CN_Detail.updateMany({
            where: { id: { in: branchExceptionDetails.map((d) => d.id) } },
            data: { hubCNInvId: branchExceptionHolder.id },
        });
    }

    cnInv.transactions = await tx.HUB_INV_CN_Detail.findMany({
        where: {
            hubCNInvId: cnInv.id,
            activityType: { notIn: ["shortage", "excess"] },
        },
    });

    return {
        suffixCnInv,
        removedBayIds: compactUnique(removedBayIds),
        loadedCount,
        remainingPackages,
    };
}

async function handleLoadHubInventory(tx, {
    segment,
    trip,
    cnNumbers = [],
    operationItems = [],
    bayId = null,
    suffixResultsByCn = new Map(),
    clientId,
    companyId,
    createdBy,
    createdById,
    createdByRole,
}) {
    const itemsByCn = new Map();
    for (const item of (Array.isArray(operationItems) ? operationItems : [])) {
        if (item?.cnNumber && !itemsByCn.has(String(item.cnNumber).trim())) {
            itemsByCn.set(String(item.cnNumber).trim(), item);
        }
    }
    const targetCnNumbers = compactUnique([
        ...(Array.isArray(cnNumbers) ? cnNumbers : []),
        ...Array.from(itemsByCn.keys()),
    ]);
    if (!targetCnNumbers.length) return;

    const activeTrip = trip || segment?.trip || {};
    const branchIds = await findTrackingBranchIdsForSegment(tx, segment, activeTrip, { clientId, companyId });
    const currentBranchId = branchIds?.loadFromBranchId || segment.branchId || activeTrip.branchId;
    if (!currentBranchId) return;

    for (const cnNumber of targetCnNumbers) {
        const itemConfig = itemsByCn.get(cnNumber) || null;
        const effectiveBayId = (itemConfig?.bayId && String(itemConfig.bayId).trim())
            || (bayId && String(bayId).trim())
            || null;
        const suffixResult = suffixResultsByCn.get(cnNumber) || null;

        const cnInv = await findActiveHubCnInvAtBranch(tx, {
            cnNumber,
            branchId: currentBranchId,
            clientId,
            gcId: suffixResult?.parentGc?.id || null,
            bayId: effectiveBayId,
            includeInTransitTripNumber: activeTrip.tripNumber || null,
        });

        if (!cnInv) continue;

        const hasBayDetails = (cnInv.transactions || []).some((t) => Boolean(t.bayNumberId));
        if (cnInv.status !== "received" && (!hasBayDetails || suffixResult?.isPartial)) {
            continue;
        }

        const statusBefore = cnInv.status || "received";
        const hubSnap = summarizeHubCnInvActiveState(cnInv);
        let removedBayIds = [];
        let processedPackages = hubSnap ? hubSnap.activePackageCount : (cnInv.totalPackages || 0);
        let expectedPackages = processedPackages;
        let movementTargetCnInv = cnInv;

        if (suffixResult?.isPartial && suffixResult.suffixGc) {
            const splitInfo = await applyPartialLoadHubInventorySplit(tx, {
                cnInv,
                suffixResult,
                itemConfig,
                activeTrip,
                createdBy,
                createdById,
                createdByRole,
            });
            removedBayIds = splitInfo.removedBayIds;
            processedPackages = splitInfo.loadedCount;
            expectedPackages = (splitInfo.loadedCount || 0) + (splitInfo.remainingPackages || 0);
        } else if (hubSnap && (hubSnap.shortageCount > 0 || hubSnap.excessCount > 0)) {
            const leftoverDetails = [...hubSnap.shortageDetails, ...hubSnap.excessDetails];
            const leftoverIds = leftoverDetails.map((d) => d.id).filter(Boolean);
            const leftoverWeight = Math.round(leftoverDetails.reduce((sum, d) => sum + Number(d?.weight || 0), 0) * 1000) / 1000;
            const leftoverVolume = Math.round(leftoverDetails.reduce((sum, d) => sum + Number(d?.volume || 0), 0) * 1000) / 1000;
            const loadedDetails = hubSnap.activeDetails;
            const loadedIds = loadedDetails.map((d) => d.id).filter(Boolean);
            removedBayIds = compactUnique(loadedDetails.map((t) => t.bayNumberId).filter(Boolean));

            const loadedWeight = hubSnap.activeWeight;
            const loadedVolume = hubSnap.activeVolume;

            await tx.HUB_INV_CN_Header.update({
                where: { id: cnInv.id },
                data: {
                    totalPackages: leftoverDetails.length,
                    totalWeight: leftoverWeight,
                    totalVolume: leftoverVolume,
                },
            });

            const tripInTransitHeader = await tx.HUB_INV_CN_Header.create({
                data: {
                    docType: cnInv.docType || "GC",
                    gcId: cnInv.gcId,
                    docNumber: cnInv.docNumber,
                    branchId: cnInv.branchId,
                    scan: true,
                    status: "in-transit",
                    receiptDate: cnInv.receiptDate || new Date(),
                    nextLocationId: cnInv.nextLocationId,
                    damage: Boolean(cnInv.damage),
                    damageRemarks: cnInv.damageRemarks || null,
                    receiveByDocType: "TRIP",
                    receiveByDocNumber: activeTrip.tripNumber || null,
                    clientId: cnInv.clientId,
                    companyId: cnInv.companyId,
                    sourceBranchId: cnInv.sourceBranchId,
                    sourceBranchName: cnInv.sourceBranchName,
                    destinationBranchId: cnInv.destinationBranchId,
                    destinationBranchName: cnInv.destinationBranchName,
                    customerId: cnInv.customerId,
                    customerName: cnInv.customerName,
                    customerCode: cnInv.customerCode,
                    consignorId: cnInv.consignorId,
                    consignorName: cnInv.consignorName,
                    consignorMobile: cnInv.consignorMobile,
                    consignorEmail: cnInv.consignorEmail,
                    consignorAddress: cnInv.consignorAddress,
                    consigneeId: cnInv.consigneeId,
                    consigneeName: cnInv.consigneeName,
                    consigneeMobile: cnInv.consigneeMobile,
                    consigneeEmail: cnInv.consigneeEmail,
                    consigneeAddress: cnInv.consigneeAddress,
                    totalPackages: hubSnap.activePackageCount,
                    totalWeight: loadedWeight,
                    totalVolume: loadedVolume,
                    createdBy: createdBy || cnInv.createdBy || "System",
                    createdById: createdById || cnInv.createdById || "System",
                    createdByRole: createdByRole || cnInv.createdByRole || "System",
                },
                include: {
                    gc: {
                        select: {
                            id: true,
                            bookingId: true,
                            clientId: true,
                            companyId: true,
                        },
                    },
                },
            });

            const leftoverIdSet = new Set(leftoverIds);
            const targetLoadedIds = loadedIds.filter((id) => !leftoverIdSet.has(id));
            if (targetLoadedIds.length > 0) {
                await tx.HUB_INV_CN_Detail.updateMany({
                    where: {
                        hubCNInvId: cnInv.id,
                        id: { in: targetLoadedIds },
                    },
                    data: {
                        hubCNInvId: tripInTransitHeader.id,
                        activityType: "loading",
                        scan: true,
                        bayNumberId: null,
                    },
                });
            }

            tripInTransitHeader.transactions = await tx.HUB_INV_CN_Detail.findMany({
                where: { hubCNInvId: tripInTransitHeader.id },
            });
            movementTargetCnInv = tripInTransitHeader;
            processedPackages = hubSnap.activePackageCount;
            expectedPackages = hubSnap.activePackageCount;
        } else {
            removedBayIds = compactUnique((cnInv.transactions || []).map((t) => t.bayNumberId).filter(Boolean));
            await tx.HUB_INV_CN_Header.update({
                where: { id: cnInv.id },
                data: {
                    status: "in-transit",
                    scan: true,
                    receiveByDocType: "TRIP",
                    receiveByDocNumber: activeTrip.tripNumber || null,
                },
            });

            await tx.HUB_INV_CN_Detail.updateMany({
                where: {
                    hubCNInvId: cnInv.id,
                    activityType: { notIn: ["shortage", "excess"] },
                },
                data: {
                    activityType: "loading",
                    scan: true,
                    bayNumberId: null,
                },
            });
            cnInv.transactions = await tx.HUB_INV_CN_Detail.findMany({
                where: {
                    hubCNInvId: cnInv.id,
                    activityType: { notIn: ["shortage", "excess"] },
                },
            });
        }

        let bayRemark = "";
        if (removedBayIds.length > 0) {
            const bays = await tx.MST_HUB_BayMaster_Header.findMany({
                where: { id: { in: removedBayIds } },
                select: { id: true, bayNumber: true },
            });
            const bayLabels = bays.map((b) => b.bayNumber || b.id);
            if (bayLabels.length > 0) {
                bayRemark = ` (removed from Bay ${bayLabels.join(", ")})`;
            }
        }

        const loadRemark = suffixResult?.isPartial && suffixResult.suffixGc
            ? `Partial Load (${suffixResult.loadedCount}/${expectedPackages}) on Trip ${activeTrip.tripNumber || ""}${bayRemark}; remaining in ${suffixResult.suffixGc.gcNumber}`.trim()
            : `Loaded on Trip ${activeTrip.tripNumber || ""}${bayRemark}`.trim();

        await recordHubInventoryMovement(tx, {
            cnInv: movementTargetCnInv,
            movementType: "loading",
            action: "trip-load",
            scanType: movementTargetCnInv.docType,
            sourceLocationId: movementTargetCnInv.branchId || currentBranchId,
            targetLocationId: branchIds?.loadToBranchId || movementTargetCnInv.nextLocationId || null,
            statusBefore,
            statusAfter: "in-transit",
            tripId: activeTrip.id || null,
            expectedPackages,
            processedPackages,
            remarks: loadRemark,
            eventDate: new Date(),
            createdBy: createdBy || "System",
            createdById: createdById || "System",
            createdByRole: createdByRole || "System",
        });
    }
}

async function handleDepartHubInventory(tx, { segment, trip, cnNumbers, clientId, companyId, createdBy, createdById, createdByRole }) {
    if (!Array.isArray(cnNumbers) || cnNumbers.length === 0) return;

    const activeTrip = trip || segment?.trip || {};
    const branchIds = await findTrackingBranchIdsForSegment(tx, segment, activeTrip, { clientId, companyId });
    const currentBranchId = branchIds?.loadFromBranchId || segment.branchId || activeTrip.branchId;

    if (!currentBranchId) return;

    for (const cnNumber of cnNumbers) {
        const cnInv = await findActiveHubCnInvAtBranch(tx, {
            cnNumber,
            branchId: currentBranchId,
            clientId,
            includeInTransitTripNumber: activeTrip.tripNumber || null,
            allowFallbackNonTransferred: true,
        });

        if (!cnInv) continue;

        const statusBefore = cnInv.status || "received";

        await tx.HUB_INV_CN_Header.update({
            where: { id: cnInv.id },
            data: {
                status: "in-transit",
                scan: true,
                receiveByDocType: "TRIP",
                receiveByDocNumber: activeTrip.tripNumber || null,
            },
        });

        await tx.HUB_INV_CN_Detail.updateMany({
            where: {
                hubCNInvId: cnInv.id,
                activityType: { notIn: ["shortage", "excess"] },
            },
            data: {
                activityType: "loading",
                bayNumberId: null,
            },
        });

        const departSnap = summarizeHubCnInvActiveState(cnInv);
        const departActivePkgs = departSnap ? departSnap.activePackageCount : (cnInv.totalPackages || 0);
        cnInv.transactions = departSnap ? departSnap.activeDetails : (cnInv.transactions || []);

        await recordHubInventoryMovement(tx, {
            cnInv,
            movementType: "loading",
            action: "trip-depart",
            scanType: cnInv.docType,
            sourceLocationId: currentBranchId,
            targetLocationId: branchIds?.loadToBranchId || cnInv.nextLocationId || null,
            statusBefore,
            statusAfter: "in-transit",
            tripId: activeTrip.id || null,
            expectedPackages: departActivePkgs,
            processedPackages: departActivePkgs,
            remarks: `Departed on Trip ${activeTrip.tripNumber || ""}`.trim(),
            eventDate: new Date(),
            createdBy: createdBy || "System",
            createdById: createdById || "System",
            createdByRole: createdByRole || "System",
        });
    }
}

const findBayByTypeAtBranch = async (tx, { branchId, clientId, bayTypes = [] }) => {
    if (!branchId || !bayTypes.length) return null;
    for (const typeName of bayTypes) {
        const found = await tx.MST_HUB_BayMaster_Header.findFirst({
            where: {
                branchId,
                deleted: false,
                status: { in: ["Active", "Approved"] },
                ...(clientId ? { clientId } : {}),
                type: {
                    codeValue: { equals: typeName, mode: "insensitive" },
                },
            },
            orderBy: { createdAt: "asc" },
            select: {
                id: true,
                bayNumber: true,
                branchId: true,
                type: { select: { codeValue: true } },
            },
        });
        if (found) return found;
    }
    return null;
};

const normalizeGhuToken = (val) => (val === undefined || val === null ? "" : String(val).trim().toLowerCase());

function resolveUnloadPackageBreakdown(cn, itemConfig, specifiedGhus = [], expectedState = null) {
    const effectiveCn = expectedState
        ? require("../../hub/hubMovement.helpers").filterCnGoodsByInventoryState(cn, expectedState)
        : cn;
    const shipmentDetails = Array.isArray(effectiveCn?.shipmentDetails) ? effectiveCn.shipmentDetails : [];
    const providedTokens = specifiedGhus.map((g) => String(g).trim()).filter(Boolean);
    const providedTokenSet = new Set(providedTokens.map((g) => normalizeGhuToken(g)));

    const slots = [];
    const expectedTokenSet = new Set();

    for (const sd of shipmentDetails) {
        const pkgKey = String(sd.ghuSrNo || sd.ghuCode || sd.id).trim();
        const labelSerials = Array.isArray(sd.labelSerials) ? sd.labelSerials : [];
        const serials = Array.isArray(sd.serials) ? sd.serials : [];
        const declaredQty = Number(sd.totalPackages ?? sd.quantity ?? 0) || 0;
        const slotCount = Math.max(declaredQty, labelSerials.length, serials.length, 1);

        const rowTotalWeight = Number(sd.totalWeight ?? sd.weight ?? 0);
        const rowTotalVolume = Number(sd.totalVolume ?? 0);
        const unitWeight = Math.round((rowTotalWeight / slotCount) * 1000) / 1000;
        const unitVolume = Math.round((rowTotalVolume / slotCount) * 1000) / 1000;

        if (pkgKey) expectedTokenSet.add(normalizeGhuToken(pkgKey));
        if (sd.ghuCode) expectedTokenSet.add(normalizeGhuToken(sd.ghuCode));
        if (sd.id) expectedTokenSet.add(normalizeGhuToken(sd.id));

        const rowTokens = [sd.ghuSrNo, sd.ghuCode, sd.id].map(normalizeGhuToken).filter(Boolean);
        const rowMatched = providedTokenSet.size > 0 && rowTokens.some((t) => providedTokenSet.has(t));

        for (let i = 0; i < slotCount; i += 1) {
            const ls = labelSerials[i]?.serialNo ? String(labelSerials[i].serialNo).trim() : null;
            const sr = serials[i]?.serialNo ? String(serials[i].serialNo).trim() : null;
            if (ls) expectedTokenSet.add(normalizeGhuToken(ls));
            if (sr) expectedTokenSet.add(normalizeGhuToken(sr));

            const slotTokens = [ls, sr].map(normalizeGhuToken).filter(Boolean);
            const slotMatched = providedTokenSet.size > 0 && slotTokens.some((t) => providedTokenSet.has(t));

            slots.push({
                detail: sd,
                pkgKey,
                labelSerial: ls,
                serialNo: sr,
                unitWeight,
                unitVolume,
                slotMatched,
                rowMatched,
                isUnloaded: false,
            });
        }
    }

    const expectedCount = Number(effectiveCn?.totalPackages || 0) > 0
        ? Number(effectiveCn.totalPackages)
        : slots.length;

    if (slots.length < expectedCount) {
        const remainingSlotQty = expectedCount - slots.length;
        const unitFallbackWeight = expectedCount > 0
            ? Math.round((Number(effectiveCn?.totalWeight || 0) / expectedCount) * 1000) / 1000
            : 0;
        const unitFallbackVolume = expectedCount > 0
            ? Math.round((Number(effectiveCn?.totalVolume || 0) / expectedCount) * 1000) / 1000
            : 0;
        const fallbackPkgKey = slots[slots.length - 1]?.pkgKey || effectiveCn.gcNumber;

        for (let idx = 1; idx <= remainingSlotQty; idx += 1) {
            slots.push({
                detail: null,
                pkgKey: fallbackPkgKey,
                labelSerial: `${effectiveCn.gcNumber}-SHORT-${idx}`,
                serialNo: null,
                unitWeight: unitFallbackWeight,
                unitVolume: unitFallbackVolume,
                slotMatched: false,
                rowMatched: false,
                isUnloaded: false,
            });
        }
    }

    const rawQty = itemConfig?.qty !== null && itemConfig?.qty !== undefined && itemConfig?.qty !== ""
        ? Number(itemConfig.qty)
        : null;

    const hasSlotMatches = slots.some((s) => s.slotMatched);
    const hasRowOnlyMatches = slots.some((s) => s.rowMatched && !s.slotMatched);
    const useRawQtyOverRowTokens = rawQty !== null
        && !Number.isNaN(rawQty)
        && providedTokens.length > 0
        && !hasSlotMatches
        && hasRowOnlyMatches;

    const isTokenMode = providedTokens.length > 0 && !useRawQtyOverRowTokens;
    const actualCount = isTokenMode
        ? providedTokens.length
        : (rawQty !== null && !Number.isNaN(rawQty) ? rawQty : expectedCount);

    const excessPackageNumbers = [];
    if (isTokenMode) {
        for (const token of providedTokens) {
            if (!expectedTokenSet.has(normalizeGhuToken(token))) {
                excessPackageNumbers.push(token);
            }
        }
    }

    const expectedProvidedCount = isTokenMode
        ? Math.max(0, providedTokens.length - excessPackageNumbers.length)
        : actualCount;
    const targetUnloadedFromExpected = Math.min(slots.length, expectedProvidedCount);
    let marked = 0;

    for (const slot of slots) {
        if (marked >= targetUnloadedFromExpected) break;
        if (slot.slotMatched) {
            slot.isUnloaded = true;
            marked += 1;
        }
    }
    for (const slot of slots) {
        if (marked >= targetUnloadedFromExpected) break;
        if (!slot.isUnloaded && slot.rowMatched) {
            slot.isUnloaded = true;
            marked += 1;
        }
    }
    if (!isTokenMode) {
        for (const slot of slots) {
            if (marked >= targetUnloadedFromExpected) break;
            if (!slot.isUnloaded) {
                slot.isUnloaded = true;
                marked += 1;
            }
        }
    }

    const unloadedSlotCount = slots.filter((s) => s.isUnloaded).length;
    const missingQty = expectedCount > 0 ? Math.max(0, expectedCount - unloadedSlotCount) : 0;
    const isShortage = missingQty > 0;
    const excessQty = isTokenMode
        ? excessPackageNumbers.length
        : Math.max(0, actualCount - expectedCount);
    const isExcess = excessQty > 0;

    if (isExcess && !isTokenMode) {
        let idx = 1;
        while (excessPackageNumbers.length < excessQty) {
            excessPackageNumbers.push(`${cn.gcNumber}-EXCESS-${idx}`);
            idx += 1;
        }
    }

    return {
        expectedCount,
        actualCount,
        isShortage,
        isExcess,
        missingQty,
        excessQty,
        slots,
        excessPackageNumbers,
    };
}

async function upsertShortageDetailRow(tx, {
    detailByPkgKey,
    shortageDetailByKey = null,
    cnInvId,
    shortPkgNo,
    shortSlot,
    shortRemark,
    shortageBayId,
    reuseRow = null,
}) {
    const token = normalizeGhuToken(shortPkgNo);
    const existingShortRow = reuseRow || shortageDetailByKey?.get(token) || detailByPkgKey.get(token);
    const payload = {
        packageNumber: shortPkgNo,
        weight: Number(shortSlot?.unitWeight ?? 0),
        volume: Number(shortSlot?.unitVolume ?? 0),
        scan: false,
        activityType: "shortage",
        remarks: shortRemark,
        bayNumberId: shortageBayId || null,
    };

    if (existingShortRow) {
        const updated = await tx.HUB_INV_CN_Detail.update({
            where: { id: existingShortRow.id },
            data: payload,
        });
        detailByPkgKey.set(token, updated);
        if (shortageDetailByKey) shortageDetailByKey.set(token, updated);
        return updated;
    }

    const created = await tx.HUB_INV_CN_Detail.create({
        data: {
            hubCNInvId: cnInvId,
            ...payload,
        },
    });
    detailByPkgKey.set(token, created);
    if (shortageDetailByKey) shortageDetailByKey.set(token, created);
    return created;
}

async function applyUnloadBayAllocation(tx, {
    cn,
    cnInv,
    expectedState = null,
    targetBranchId,
    clientId,
    effectiveBayId,
    itemConfig,
    specifiedGhus,
    activeTrip,
}) {
    const breakdown = resolveUnloadPackageBreakdown(cn, itemConfig, specifiedGhus, expectedState);
    const {
        expectedCount,
        actualCount,
        isShortage,
        isExcess,
        missingQty,
        excessQty,
        slots,
        excessPackageNumbers,
    } = breakdown;

    // Excess always belongs to the branch where the unload actually occurred (never source or another branch)
    const excessBranchId = targetBranchId;

    const [shortageBay, excessBay] = await Promise.all([
        isShortage
            ? findBayByTypeAtBranch(tx, { branchId: targetBranchId, clientId, bayTypes: ["Shortage", "Short"] })
            : Promise.resolve(null),
        isExcess
            ? findBayByTypeAtBranch(tx, { branchId: excessBranchId, clientId, bayTypes: ["Excess"] })
            : Promise.resolve(null),
    ]);

    const formatBranchLabel = async (branchId) => {
        const branch = await tx.MST_ADM_Branch.findUnique({
            where: { id: branchId },
            select: { branchName: true, branchCode: true },
        }).catch(() => null);
        if (!branch?.branchName) return branchId;
        return branch.branchCode ? `${branch.branchName} (${branch.branchCode})` : branch.branchName;
    };

    if (isShortage && !shortageBay) {
        const branchLabel = await formatBranchLabel(targetBranchId);
        throw AppError.unprocessable(
            `Shortage bay is not configured for branch '${branchLabel}'. Please configure a Shortage Bay before unloading.`
        );
    }

    if (isExcess && !excessBay) {
        const branchLabel = await formatBranchLabel(excessBranchId);
        throw AppError.unprocessable(
            `Excess bay is not configured for branch '${branchLabel}'. Please configure an Excess Bay before unloading.`
        );
    }

    const existingDetails = Array.isArray(cnInv.transactions) ? cnInv.transactions : [];
    const detailByPkgKey = new Map();
    const activeDetailByKey = new Map();
    const shortageDetailByKey = new Map();
    for (const d of existingDetails) {
        const key = normalizeGhuToken(d.packageNumber);
        if (!key) continue;
        if (!detailByPkgKey.has(key)) {
            detailByPkgKey.set(key, d);
        }
        const actType = normalizeGhuToken(d.activityType);
        if (actType === "shortage") {
            if (!shortageDetailByKey.has(key)) shortageDetailByKey.set(key, d);
        } else if (actType !== "excess") {
            if (!activeDetailByKey.has(key)) activeDetailByKey.set(key, d);
        }
    }

    // Group slots by normalized pkgKey (matching HUB_INV_CN_Detail.packageNumber)
    const slotsByPkgKey = new Map();
    for (const slot of slots) {
        const groupKey = slot.pkgKey;
        if (!slotsByPkgKey.has(groupKey)) {
            slotsByPkgKey.set(groupKey, []);
        }
        slotsByPkgKey.get(groupKey).push(slot);
    }

    const shortPackageNumbers = [];

    const upsertUnloadedSlotRows = async (unloadedPkgSlots, existingRow, pkgKey) => {
        let reusedExistingRow = false;
        for (const slot of unloadedPkgSlots) {
            const slotPkgNo = slot.labelSerial || slot.serialNo || pkgKey;
            const normSlotKey = normalizeGhuToken(slotPkgNo);
            const existingSlotRow = activeDetailByKey.get(normSlotKey) || detailByPkgKey.get(normSlotKey);
            const payload = {
                packageNumber: slotPkgNo,
                weight: Number(slot.unitWeight ?? 0),
                volume: Number(slot.unitVolume ?? 0),
                scan: true,
                activityType: "receipt",
                ...(effectiveBayId ? { bayNumberId: effectiveBayId } : {}),
            };

            if (existingSlotRow) {
                const updated = await tx.HUB_INV_CN_Detail.update({
                    where: { id: existingSlotRow.id },
                    data: payload,
                });
                detailByPkgKey.set(normSlotKey, updated);
                activeDetailByKey.set(normSlotKey, updated);
                if (existingRow && existingSlotRow.id === existingRow.id) {
                    reusedExistingRow = true;
                }
            } else if (existingRow && !reusedExistingRow) {
                const updated = await tx.HUB_INV_CN_Detail.update({
                    where: { id: existingRow.id },
                    data: payload,
                });
                detailByPkgKey.set(normSlotKey, updated);
                activeDetailByKey.set(normSlotKey, updated);
                reusedExistingRow = true;
            } else {
                const created = await tx.HUB_INV_CN_Detail.create({
                    data: {
                        hubCNInvId: cnInv.id,
                        ...payload,
                        remarks: slot.detail?.ghuDescription || null,
                    },
                });
                detailByPkgKey.set(normSlotKey, created);
                activeDetailByKey.set(normSlotKey, created);
            }
        }
    };

    for (const [pkgKey, pkgSlots] of slotsByPkgKey.entries()) {
        const unloadedPkgSlots = pkgSlots.filter((s) => s.isUnloaded);
        const shortPkgSlots = pkgSlots.filter((s) => !s.isUnloaded);
        const existingRow = activeDetailByKey.get(normalizeGhuToken(pkgKey)) || detailByPkgKey.get(normalizeGhuToken(pkgKey));

        if (shortPkgSlots.length === 0) {
            await upsertUnloadedSlotRows(unloadedPkgSlots, existingRow, pkgKey);
            continue;
        }

        const shortRemark = shortageBay
            ? `Shortage (${shortageBay.bayNumber || shortageBay.id}) on Unload from Trip ${activeTrip.tripNumber || ""}`.trim()
            : `Shortage on Unload from Trip ${activeTrip.tripNumber || ""}`.trim();

        if (unloadedPkgSlots.length === 0) {
            // Entire GHU/package group is short -> record one shortage row per missing package
            for (let idx = 0; idx < shortPkgSlots.length; idx += 1) {
                const shortSlot = shortPkgSlots[idx];
                const defaultKey = shortPkgSlots.length === 1 ? pkgKey : `${pkgKey}-SHORT-${idx + 1}`;
                const shortPkgNo = shortSlot.labelSerial || shortSlot.serialNo || defaultKey;
                const existingShortForPkg = shortageDetailByKey.get(normalizeGhuToken(shortPkgNo))
                    || activeDetailByKey.get(normalizeGhuToken(shortPkgNo));
                const reuseRow = existingShortForPkg || (idx === 0 && existingRow ? existingRow : null);

                await upsertShortageDetailRow(tx, {
                    detailByPkgKey,
                    shortageDetailByKey,
                    cnInvId: cnInv.id,
                    shortPkgNo,
                    shortSlot,
                    shortRemark,
                    shortageBayId: shortageBay?.id || null,
                    reuseRow,
                });
                shortPackageNumbers.push(shortPkgNo);
            }
            continue;
        }

        // Split multi-package GHU row: unloaded portion stays in unloading bay, short portion moves to Shortage bay
        await upsertUnloadedSlotRows(unloadedPkgSlots, existingRow, pkgKey);

        for (let idx = 0; idx < shortPkgSlots.length; idx += 1) {
            const shortSlot = shortPkgSlots[idx];
            const shortPkgNo = shortSlot.labelSerial || shortSlot.serialNo || `${pkgKey}-SHORT-${idx + 1}`;
            const reuseSlotRow = shortageDetailByKey.get(normalizeGhuToken(shortPkgNo))
                || activeDetailByKey.get(normalizeGhuToken(shortPkgNo))
                || null;

            await upsertShortageDetailRow(tx, {
                detailByPkgKey,
                shortageDetailByKey,
                cnInvId: cnInv.id,
                shortPkgNo,
                shortSlot,
                shortRemark,
                shortageBayId: shortageBay?.id || null,
                reuseRow: reuseSlotRow,
            });
            shortPackageNumbers.push(shortPkgNo);
        }
    }

    // Create / assign Excess bay records at the branch where unload occurred
    if (isExcess && excessPackageNumbers.length > 0) {
        const targetExcessBayId = excessBay?.id || effectiveBayId || null;
        const excessRemark = excessBay
            ? `Excess (${excessBay.bayNumber || excessBay.id}) on Unload from Trip ${activeTrip.tripNumber || ""}`.trim()
            : `Excess on Unload from Trip ${activeTrip.tripNumber || ""}`.trim();

        const slotsPkgTokenSet = new Set([...slotsByPkgKey.keys()].map((k) => normalizeGhuToken(k)));
        for (const excessPkgNo of excessPackageNumbers) {
            const normExcessKey = normalizeGhuToken(excessPkgNo);
            const existingExcessRow = detailByPkgKey.get(normExcessKey);
            if (existingExcessRow && existingExcessRow.bayNumberId === targetExcessBayId && existingExcessRow.activityType === "excess") {
                continue;
            }
            if (existingExcessRow && !slotsPkgTokenSet.has(normExcessKey)) {
                await tx.HUB_INV_CN_Detail.update({
                    where: { id: existingExcessRow.id },
                    data: {
                        activityType: "excess",
                        scan: true,
                        bayNumberId: targetExcessBayId,
                        remarks: excessRemark,
                    },
                });
            } else {
                await tx.HUB_INV_CN_Detail.create({
                    data: {
                        hubCNInvId: cnInv.id,
                        packageNumber: excessPkgNo,
                        weight: 0,
                        volume: 0,
                        scan: true,
                        activityType: "excess",
                        remarks: excessRemark,
                        bayNumberId: targetExcessBayId,
                    },
                });
            }
        }
    }

    return {
        expectedCount,
        actualCount,
        missingQty,
        excessQty,
        shortageBay,
        excessBay,
        targetBranchId,
        excessBranchId,
        shortPackageNumbers,
        excessPackageNumbers,
    };
}

async function handleUnloadHubInventory(tx, { segment, trip, cnNumbers, operationItems = [], bayId = null, clientId, companyId, createdBy, createdById, createdByRole }) {
    const allocationsByCn = new Map();
    if (!Array.isArray(cnNumbers) || cnNumbers.length === 0) return allocationsByCn;

    const activeTrip = trip || segment?.trip || {};
    const branchIds = await findTrackingBranchIdsForSegment(tx, segment, activeTrip, { clientId, companyId });
    const targetBranchId = branchIds?.unloadToBranchId || segment.branchId || activeTrip.branchId;

    if (!targetBranchId) return allocationsByCn;

    const itemsByCn = new Map();
    if (Array.isArray(operationItems)) {
        for (const item of operationItems) {
            if (item?.cnNumber) {
                itemsByCn.set(String(item.cnNumber).trim(), item);
            }
        }
    }

    const tripLoadTxMap = activeTrip?.id
        ? await fetchTripHubTransactionSnapshots(tx, { tripIds: [activeTrip.id], docNumbers: cnNumbers })
        : new Map();

    for (const cnNumber of cnNumbers) {
        const itemConfig = itemsByCn.get(String(cnNumber).trim());
        const effectiveBayId = (itemConfig?.bayId && String(itemConfig.bayId).trim())
            || (bayId && String(bayId).trim())
            || null;

        let bayMaster = null;
        if (effectiveBayId) {
            bayMaster = await tx.MST_HUB_BayMaster_Header.findFirst({
                where: {
                    id: effectiveBayId,
                    deleted: false,
                },
                select: { id: true, bayNumber: true, branchId: true },
            });
            if (!bayMaster) {
                throw AppError.notFound(`Bay not found with ID ${effectiveBayId}`);
            }
        }

        const specifiedGhus = Array.isArray(itemConfig?.ghus)
            ? itemConfig.ghus
                .map((g) => (typeof g === "string" ? g : (g.labelSerialNo || g.ghu || g.ghuNumber || g.packageNumber || g.serialNo || g.ghuSerialNo || g.ghuCode || g.id)))
                .filter(Boolean)
                .map((s) => String(s).trim())
            : [];

        const cn = await tx.OM_CN_Header.findFirst({
            where: {
                gcNumber: cnNumber,
                ...(clientId ? { clientId } : {}),
            },
            include: {
                shipmentDetails: {
                    orderBy: { id: "asc" },
                    include: {
                        labelSerials: { orderBy: { createdAt: "asc" } },
                        serials: { orderBy: { createdAt: "asc" } },
                    },
                },
                servingBranch: { select: { branchName: true } },
                deliveryBranch: { select: { branchName: true } },
            },
        });

        if (!cn) continue;

        const cnInvInclude = {
            gc: {
                select: {
                    id: true,
                    bookingId: true,
                    clientId: true,
                    companyId: true,
                },
            },
            transactions: true,
        };

        let cnInv = activeTrip?.tripNumber
            ? await tx.HUB_INV_CN_Header.findFirst({
                where: {
                    OR: [
                        { gcId: cn.id },
                        { docNumber: cnNumber },
                    ],
                    status: "in-transit",
                    receiveByDocNumber: activeTrip.tripNumber,
                    ...(clientId ? { clientId } : {}),
                },
                orderBy: { createdAt: "desc" },
                include: cnInvInclude,
            })
            : null;

        if (!cnInv) {
            cnInv = await tx.HUB_INV_CN_Header.findFirst({
                where: {
                    OR: [
                        { gcId: cn.id },
                        { docNumber: cnNumber },
                    ],
                    status: { in: ["in-transit", "received"] },
                    ...(clientId ? { clientId } : {}),
                },
                orderBy: [
                    { status: "asc" },
                    { createdAt: "desc" },
                ],
                include: cnInvInclude,
            });
        }

        const preUnloadSnap = summarizeHubCnInvActiveState(cnInv);
        const usablePreUnloadSnap = (preUnloadSnap && (Number(cnInv?.totalPackages || 0) > 0 || preUnloadSnap.shortageCount > 0))
            ? preUnloadSnap
            : null;
        const tripLoadKey = activeTrip?.id ? `${activeTrip.id}::trip-load::${normalizeInventoryToken(cnNumber)}` : null;
        const tripLoadSnap = tripLoadKey ? tripLoadTxMap.get(tripLoadKey) : null;
        let expectedState = tripLoadSnap || usablePreUnloadSnap || null;
        if (expectedState && expectedState.activePackageCount < Number(cn.totalPackages || 0) && (!expectedState.shortageTokenSet || expectedState.shortageTokenSet.size === 0)) {
            const priorShortageRows = await tx.HUB_INV_CN_Detail.findMany({
                where: {
                    activityType: "shortage",
                    hub_CNInv: { gcId: cn.id },
                },
                select: { packageNumber: true },
            });
            if (priorShortageRows.length > 0) {
                const shortageTokenSet = new Set(priorShortageRows.map((r) => normalizeInventoryToken(r.packageNumber)).filter(Boolean));
                expectedState = { ...expectedState, shortageTokenSet };
            }
        }

        let statusBefore = "in-transit";
        let sourceLocationId = branchIds?.unloadFromBranchId || null;

        if (cnInv) {
            statusBefore = cnInv.status || "in-transit";
            sourceLocationId = cnInv.branchId || branchIds?.unloadFromBranchId || null;

            cnInv = await tx.HUB_INV_CN_Header.update({
                where: { id: cnInv.id },
                data: {
                    branchId: targetBranchId,
                    status: "received",
                    receiptDate: new Date(),
                    receiveByDocType: "TRIP",
                    receiveByDocNumber: activeTrip.tripNumber || null,
                },
                include: cnInvInclude,
            });

            if (!cnInv.transactions || cnInv.transactions.length === 0) {
                for (const sd of (cn.shipmentDetails || [])) {
                    const labelSerials = Array.isArray(sd.labelSerials)
                        ? sd.labelSerials.map((ls) => ls?.serialNo && String(ls.serialNo).trim()).filter(Boolean)
                        : [];
                    const pkgNumbers = labelSerials.length > 0
                        ? labelSerials
                        : [String(sd.ghuSrNo || sd.ghuCode || sd.id).trim()];
                    const unitWeight = Math.round((Number(sd.totalWeight ?? sd.weight ?? 0) / pkgNumbers.length) * 1000) / 1000;
                    const unitVolume = Math.round((Number(sd.totalVolume ?? 0) / pkgNumbers.length) * 1000) / 1000;

                    for (const pkgNum of pkgNumbers) {
                        const createdDetail = await tx.HUB_INV_CN_Detail.create({
                            data: {
                                hubCNInvId: cnInv.id,
                                packageNumber: pkgNum,
                                weight: unitWeight,
                                volume: unitVolume,
                                scan: false,
                                activityType: "receipt",
                                remarks: sd.ghuDescription || null,
                                bayNumberId: effectiveBayId || null,
                            },
                        }).catch(() => null);
                        if (createdDetail) {
                            cnInv.transactions = [...(cnInv.transactions || []), createdDetail];
                        }
                    }
                }
            }
        } else {
            const cnInvData = buildCnInvData(cn, {
                tripNumber: activeTrip.tripNumber || null,
                branchId: targetBranchId,
            });

            cnInv = await tx.HUB_INV_CN_Header.create({
                data: {
                    ...cnInvData,
                    status: "received",
                    receiptDate: new Date(),
                    createdBy,
                    createdById,
                    createdByRole,
                },
                include: cnInvInclude,
            });
        }

        const allocation = await applyUnloadBayAllocation(tx, {
            cn,
            cnInv,
            expectedState,
            targetBranchId,
            clientId: clientId || cn.clientId,
            effectiveBayId,
            itemConfig,
            specifiedGhus,
            activeTrip,
        });

        allocationsByCn.set(String(cn.gcNumber).trim(), allocation);

        if ((!cnInv.totalPackages || Number(cnInv.totalPackages) <= 0) && allocation.expectedCount > 0) {
            cnInv = await tx.HUB_INV_CN_Header.update({
                where: { id: cnInv.id },
                data: {
                    totalPackages: allocation.expectedCount,
                    ...((!cnInv.totalWeight || Number(cnInv.totalWeight) <= 0) && cn.totalWeight ? { totalWeight: cn.totalWeight } : {}),
                    ...((!cnInv.totalVolume || Number(cnInv.totalVolume) <= 0) && cn.totalVolume ? { totalVolume: cn.totalVolume } : {}),
                },
                include: cnInvInclude,
            });
        }

        // Reload detail rows so Shortage/Excess splits are included in movement transactions
        cnInv.transactions = await tx.HUB_INV_CN_Detail.findMany({
            where: { hubCNInvId: cnInv.id },
        });

        await tx.HUB_INV_CN_Header.updateMany({
            where: {
                gcId: cn.id,
                status: "in-transit",
                id: { not: cnInv.id },
            },
            data: {
                status: "transferred",
            },
        });

        const movementRemarkParts = [
            effectiveBayId && bayMaster
                ? `Unloaded to Bay ${bayMaster.bayNumber || effectiveBayId} from Trip ${activeTrip.tripNumber || ""}`.trim()
                : `Unloaded from Trip ${activeTrip.tripNumber || ""}`.trim(),
        ];
        if (allocation.missingQty > 0) {
            movementRemarkParts.push(
                allocation.shortageBay
                    ? `Shortage: ${allocation.missingQty} pkg(s) moved to Shortage Bay ${allocation.shortageBay.bayNumber || allocation.shortageBay.id}`
                    : `Shortage: ${allocation.missingQty} pkg(s)`
            );
        }
        if (allocation.excessQty > 0) {
            movementRemarkParts.push(
                allocation.excessBay
                    ? `Excess: ${allocation.excessQty} pkg(s) moved to Excess Bay ${allocation.excessBay.bayNumber || allocation.excessBay.id}`
                    : `Excess: ${allocation.excessQty} pkg(s)`
            );
        }

        await recordHubInventoryMovement(tx, {
            cnInv,
            movementType: "receipt",
            action: "trip-unload",
            sourceLocationId,
            targetLocationId: targetBranchId,
            statusBefore,
            statusAfter: "received",
            expectedPackages: allocation.expectedCount,
            processedPackages: allocation.actualCount,
            missingPackages: allocation.missingQty,
            extraPackages: allocation.excessQty,
            remarks: movementRemarkParts.join(" | "),
            tripId: activeTrip.id || null,
            createdBy: createdBy || "System",
            createdById: createdById || "System",
            createdByRole: createdByRole || "System",
        });
    }

    return allocationsByCn;
}

async function logBookingOrderTracking(tx, { bookingId, status, currentLocation, remarks, createdBy, createdById, createdByRole, clientId, companyId }) {
    if (!bookingId) return;
    try {
        const booking = await tx.OM_BR_Header.findUnique({
            where: { id: bookingId },
            select: { id: true, bookingNo: true, servingBranchId: true, deliveryBranchId: true, bookingBranchId: true, clientId: true, companyId: true },
        });
        if (booking && booking.bookingNo) {
            await commonUtility.orderTracking({
                bookingId: booking.id,
                bookingNo: booking.bookingNo,
                status,
                source: booking.servingBranchId,
                destination: booking.deliveryBranchId,
                currentLocation: currentLocation || booking.bookingBranchId || booking.servingBranchId,
                remarks: remarks || status,
                createdBy: createdBy || "System",
                createdById: createdById || "System",
                createdByRole: createdByRole || "System",
                clientId: clientId || booking.clientId,
                companyId: companyId || booking.companyId,
                tx,
            });
        }
    } catch (err) {
        // Silently capture tracking error to avoid blocking core transaction
    }
}

function normalizeLocStr(str) {
    if (!str) return "";
    return String(str).trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isJobDestination(job, segment) {
    if (!job || !segment) return false;

    const normLeg = normalizeLegBehavior(job.legBehavior);
    const legBehavior = String(job.legBehavior || "").trim().toUpperCase();

    const segBranchId = segment.branchId ? String(segment.branchId) : null;
    const segLocNormalized = normalizeLocStr(segment.location || segment.branchName || segment.name);

    const servingBranchId = String(
        job.goodsConsignment?.servingBranchId ||
        job.bookingRequest?.servingBranchId ||
        job.branchId ||
        ""
    ) || null;

    const deliveryBranchId = String(
        job.goodsConsignment?.deliveryBranchId ||
        job.bookingRequest?.deliveryBranchId ||
        ""
    ) || null;

    const jobToNormalized = normalizeLocStr(job.to);

    const consigneeAddress = normalizeLocStr(
        job.goodsConsignment?.consigneeAddress ||
        job.bookingRequest?.consigneeAddress
    );
    const consigneeName = normalizeLocStr(
        job.goodsConsignment?.consigneeName ||
        job.bookingRequest?.consigneeName ||
        job.goodsConsignment?.consignee?.name ||
        job.bookingRequest?.consignee?.name
    );

    const matchesConsigneeAddress = Boolean(
        consigneeAddress && segLocNormalized &&
        (segLocNormalized === consigneeAddress || segLocNormalized.includes(consigneeAddress) || consigneeAddress.includes(segLocNormalized))
    );
    const matchesConsigneeName = Boolean(
        consigneeName && segLocNormalized &&
        (segLocNormalized === consigneeName || segLocNormalized.includes(consigneeName) || consigneeName.includes(segLocNormalized))
    );
    const matchesJobTo = Boolean(
        jobToNormalized && segLocNormalized &&
        (segLocNormalized === jobToNormalized || segLocNormalized.includes(jobToNormalized) || jobToNormalized.includes(segLocNormalized))
    );
    const matchesDeliveryBranch = Boolean(
        segBranchId && deliveryBranchId && segBranchId === deliveryBranchId
    );

    const jobGcNumber = job.goodsConsignment?.gcNumber || job.bookingRequest?.gcNumber;
    const unloadList = Array.isArray(segment.unloadCns) ? segment.unloadCns.map(String) : [];
    const isUnloadForThisCn = Boolean(
        jobGcNumber && unloadList.includes(String(jobGcNumber))
    );

    // 1. DELIVERY jobs: Destination is customer delivery point / job.to.
    // Unloading at the Hub where delivery started (servingBranchId) is NOT destination (returned to hub)!
    if (normLeg === "DELIVERY" || legBehavior === "DELIVERY") {
        if (segBranchId && servingBranchId && segBranchId === servingBranchId && !matchesConsigneeAddress && !matchesJobTo) {
            return false;
        }

        if (matchesJobTo || matchesConsigneeAddress || matchesConsigneeName || matchesDeliveryBranch || isUnloadForThisCn) {
            return true;
        }

        if (!segBranchId || segBranchId !== servingBranchId) {
            return true;
        }

        return false;
    }

    // 2. PICKUP jobs: Destination is the origin Hub / Branch
    if (normLeg === "PICKUP" || legBehavior === "PICKUP") {
        if (segBranchId && servingBranchId && segBranchId === servingBranchId) {
            return true;
        }
        if (segBranchId && job.branchId && segBranchId === String(job.branchId)) {
            return true;
        }
        if (matchesJobTo) {
            return true;
        }
        return false;
    }

    // 3. LINEHAUL jobs: Destination is the destination Hub / Branch
    if (normLeg === "LINEHAUL" || legBehavior === "LINEHAUL") {
        if (matchesDeliveryBranch || matchesJobTo) {
            return true;
        }
        return false;
    }

    // 4. PICKUP AND DELIVERY (PD) jobs: Destination is consignee delivery point
    if (normLeg === "PD" || legBehavior === "PICKUP AND DELIVERY" || legBehavior === "PD") {
        if (segBranchId && servingBranchId && segBranchId === servingBranchId && !matchesConsigneeAddress && !matchesJobTo) {
            if (deliveryBranchId && deliveryBranchId !== servingBranchId) {
                return false;
            }
        }

        if (matchesJobTo || matchesConsigneeAddress || matchesConsigneeName || matchesDeliveryBranch || isUnloadForThisCn) {
            return true;
        }

        if (!segBranchId || segBranchId !== servingBranchId) {
            return true;
        }

        return false;
    }

    // 5. Default / Unspecified leg behavior:
    if (segBranchId && servingBranchId && segBranchId === servingBranchId) {
        if (deliveryBranchId && deliveryBranchId !== servingBranchId) {
            return false;
        }
        if (jobToNormalized && segLocNormalized && jobToNormalized !== segLocNormalized) {
            return false;
        }
    }

    if (matchesJobTo || matchesConsigneeAddress || matchesConsigneeName || matchesDeliveryBranch || isUnloadForThisCn) {
        return true;
    }

    return false;
}

async function processBookingJobsForSegmentEvent(tx, { segment, trip, eventType, cnNumbers, clientId, companyId, createdBy, createdById, createdByRole }) {
    const activeTrip = trip || segment?.trip || {};
    const tripId = activeTrip.id || segment?.tripId;

    let jobs = [];

    const bookingJobInclude = {
        bookingRequest: {
            select: {
                id: true,
                gcNumber: true,
                deliveryBranchId: true,
                servingBranchId: true,
                bookingBranchId: true,
                consigneeId: true,
                consigneeAddress: true,
                consigneeName: true,
                consigneeCode: true,
                consignee: { select: { id: true, name: true, code: true } },
            },
        },
        goodsConsignment: {
            select: {
                id: true,
                gcNumber: true,
                deliveryBranchId: true,
                servingBranchId: true,
                bookingBranchId: true,
                consigneeId: true,
                consigneeAddress: true,
                consigneeName: true,
                consigneeCode: true,
                consignee: { select: { id: true, name: true, code: true } },
            },
        },
        branch: {
            select: {
                id: true,
                branchName: true,
                branchCode: true,
                nameCode: true,
            },
        },
    };

    if (Array.isArray(cnNumbers) && cnNumbers.length > 0) {
        const cns = await tx.OM_CN_Header.findMany({
            where: {
                gcNumber: { in: cnNumbers },
                ...(clientId ? { clientId } : {}),
            },
            select: {
                id: true,
                gcNumber: true,
                bookingId: true,
            },
        });

        const gcIds = cns.map((c) => c.id).filter(Boolean);
        const bookingIds = cns.map((c) => c.bookingId).filter(Boolean);

        if (gcIds.length || bookingIds.length) {
            jobs = await tx.OPS_BR_Job.findMany({
                where: {
                    OR: [
                        ...(gcIds.length ? [{ gcId: { in: gcIds } }] : []),
                        ...(bookingIds.length ? [{ gcId: null, bookingRequestId: { in: bookingIds } }] : []),
                    ],
                    status: { not: "Completed" },
                },
                include: bookingJobInclude,
                orderBy: { sequence: "asc" },
            });
        }
    }

    if (!jobs.length && tripId) {
        jobs = await tx.OPS_BR_Job.findMany({
            where: {
                tripId,
                status: { not: "Completed" },
            },
            include: bookingJobInclude,
            orderBy: { sequence: "asc" },
        });
    }

    if (!jobs.length) return;

    // Group jobs strictly per GC (falling back to bookingRequestId only when gcId is null)
    // so main GC job progression never affects independent suffix GC jobs
    const activeJobsMap = new Map();
    for (const job of jobs) {
        const key = job.gcId || job.bookingRequestId || job.id;
        if (!activeJobsMap.has(key)) {
            activeJobsMap.set(key, job);
        } else if (tripId && job.tripId === tripId && activeJobsMap.get(key)?.tripId !== tripId) {
            activeJobsMap.set(key, job);
        }
    }

    const activeJobs = Array.from(activeJobsMap.values());

    const isUnload = eventType === "UNLOAD" || eventType === "UNLOAD_END" || eventType === "UNLOAD_START";
    const isLoad = eventType === "LOAD" || eventType === "LOAD_END" || eventType === "LOAD_START";
    const isArrive = eventType === "ARRIVE";
    const isDepart = eventType === "DEPARTURE";
    const isSkip = eventType === "SKIP";

    if (isArrive) {
        return;
    }

    if (isSkip) {
        for (const job of activeJobs) {
            await tx.OPS_BR_Job.update({
                where: { id: job.id },
                data: {
                    status: "Due",
                    tripId: null,
                },
            });

            await logBookingOrderTracking(tx, {
                bookingId: job.bookingRequestId,
                status: "Job Due",
                currentLocation: segment?.location,
                remarks: `Job ${job.jobName || ''} reset to Due after skip event (${eventType})`,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId,
            });
        }
        return;
    }

    if (isUnload) {
        for (const job of activeJobs) {
            const reachedDestination = isJobDestination(job, segment);

            if (reachedDestination) {
                await tx.OPS_BR_Job.update({
                    where: { id: job.id },
                    data: {
                        status: "Completed",
                        endDate: new Date(),
                    },
                });

                await logBookingOrderTracking(tx, {
                    bookingId: job.bookingRequestId,
                    status: "Job Completed",
                    currentLocation: segment?.location,
                    remarks: `Job ${job.jobName || ''} completed on destination unload`,
                    createdBy,
                    createdById,
                    createdByRole,
                    clientId,
                    companyId,
                });

                const nextJobFilter = job.gcId
                    ? { gcId: job.gcId }
                    : (job.bookingRequestId ? { bookingRequestId: job.bookingRequestId, gcId: null } : null);

                if (nextJobFilter) {
                    const nextJob = await tx.OPS_BR_Job.findFirst({
                        where: {
                            ...nextJobFilter,
                            sequence: { gt: job.sequence },
                            status: { not: "Completed" },
                        },
                        orderBy: { sequence: "asc" },
                    });

                    if (nextJob) {
                        await tx.OPS_BR_Job.update({
                            where: { id: nextJob.id },
                            data: {
                                status: "Due",
                            },
                        });

                        await logBookingOrderTracking(tx, {
                            bookingId: job.bookingRequestId,
                            status: "Job Due",
                            currentLocation: segment?.location,
                            remarks: `Next Job ${nextJob.jobName || ''} marked Due`,
                            createdBy,
                            createdById,
                            createdByRole,
                            clientId,
                            companyId,
                        });
                    }
                }
            } else {
                await tx.OPS_BR_Job.update({
                    where: { id: job.id },
                    data: {
                        status: "Due",
                    },
                });

                await logBookingOrderTracking(tx, {
                    bookingId: job.bookingRequestId,
                    status: "Job Due",
                    currentLocation: segment?.location,
                    remarks: `Job ${job.jobName || ''} set to Due (unloaded at non-destination hub/location)`,
                    createdBy,
                    createdById,
                    createdByRole,
                    clientId,
                    companyId,
                });
            }
        }
        return;
    }

    if (isLoad || isDepart) {
        for (const job of activeJobs) {
            if (job.status !== "Completed") {
                await tx.OPS_BR_Job.update({
                    where: { id: job.id },
                    data: {
                        status: "In_Progress",
                        startDate: job.startDate || new Date(),
                    },
                });

                await logBookingOrderTracking(tx, {
                    bookingId: job.bookingRequestId,
                    status: "Job In Progress",
                    currentLocation: segment?.location,
                    remarks: `Job ${job.jobName || ''} started (${eventType})`,
                    createdBy,
                    createdById,
                    createdByRole,
                    clientId,
                    companyId,
                });
            }
        }
    }
};

const createTripEventRecord = async (tx, eventData) => {
    const createdBy = (eventData.createdBy && String(eventData.createdBy).trim())
        || (eventData.createdById && String(eventData.createdById).trim())
        || "System";
    const createdById = eventData.createdById || "System";
    const createdByRole = eventData.createdByRole || "System";

    let createdRecord = null;
    if (eventData.eventId) {
        try {
            createdRecord = await tx.OPS_PE_TRIP_Event.create({
                data: {
                    tripId: eventData.tripId,
                    eventId: eventData.eventId,
                    eventCode: eventData.eventCode || null,
                    tripNumber: eventData.tripNumber,
                    eventName: eventData.eventName,
                    eventDate: new Date(eventData.eventDate),
                    remark: eventData.remark || null,
                    clientId: eventData.clientId,
                    createdBy,
                    createdById,
                    createdByRole,
                },
            });
        } catch (err) {
            // Fallback to raw query if prisma client runtime has schema validation mismatch
        }
    }

    if (!createdRecord) {
        const result = await tx.$queryRaw`
            INSERT INTO "OPS_PE_TRIP_Event" (
                "id", "tripId", "tripNumber", "eventId", "eventCode", "eventName", "eventDate", "remark", "clientId", "createdBy", "createdById", "createdByRole", "createdAt"
            ) VALUES (
                gen_random_uuid()::text,
                ${eventData.tripId},
                ${eventData.tripNumber},
                ${eventData.eventId || null},
                ${eventData.eventCode || null},
                ${eventData.eventName},
                ${new Date(eventData.eventDate)},
                ${eventData.remark || null},
                ${eventData.clientId},
                ${createdBy},
                ${createdById},
                ${createdByRole},
                NOW()
            )
            RETURNING *;
        `;
        createdRecord = result[0];
    }

    // Push trip event data to Vehicle Event log (FLT_Vehicle_Status_Log)
    try {
        let vehicleId = eventData.vehicleId || null;
        let vehicleNumber = eventData.vehicleNumber || null;
        let oldStatus = "In Trip";
        let tripNumber = eventData.tripNumber || "";
        let companyId = eventData.companyId || null;

        if (eventData.tripId && (!vehicleId || !companyId)) {
            const trip = await tx.OPS_PE_TRIP_HEADER.findUnique({
                where: { id: eventData.tripId },
                select: {
                    id: true,
                    tripNumber: true,
                    companyId: true,
                    vehicleId: true,
                    vehicleNumber: true,
                    vehicle: {
                        select: {
                            id: true,
                            vehicleNumber: true,
                            vehicleStatus: { select: { codeValue: true } },
                        },
                    },
                },
            });
            if (trip) {
                vehicleId = trip.vehicleId || trip.vehicle?.id || null;
                vehicleNumber = trip.vehicleNumber || trip.vehicle?.vehicleNumber || null;
                oldStatus = trip.vehicle?.vehicleStatus?.codeValue || "In Trip";
                tripNumber = trip.tripNumber || tripNumber;
                companyId = companyId || trip.companyId || null;
            }
        }

        if (vehicleId) {
            const eventLabel = eventData.eventName || eventData.eventCode || "Trip Event";
            await commonUtility.logVehicleEvent(tx, {
                vehicleId,
                oldStatus,
                newStatus: eventLabel,
                eventTime: eventData.eventDate ? new Date(eventData.eventDate) : new Date(),
                remarks: eventData.remark || `${eventLabel} recorded for Trip ${tripNumber}`,
                createdBy,
                tripId: eventData.tripId,
                documentType: "Trip",
                documentNumber: tripNumber,
            });

            // Push to dedicated Vehicle Event table (OPS_FLT_Vehicle_Event)
            await vehicleEventService.recordVehicleEvent(tx, {
                vehicleId,
                vehicleNumber,
                eventId: eventData.eventId || null,
                eventCode: eventData.eventCode || null,
                eventName: eventLabel,
                eventDate: eventData.eventDate ? new Date(eventData.eventDate) : new Date(),
                tripId: eventData.tripId || null,
                tripNumber,
                remark: eventData.remark || `${eventLabel} recorded for Trip ${tripNumber}`,
                clientId: eventData.clientId,
                companyId,
                createdBy,
                createdById,
                createdByRole,
            }).catch(() => null);

            if (vehicleNumber) {
                await commonUtility.updateGPSCurrentTripStatus(tx, vehicleNumber, {
                    id: eventData.tripId,
                    tripNumber,
                    statusValue: eventLabel,
                    clientId: eventData.clientId,
                }).catch(() => null);
            }
        }
    } catch (vehLogErr) {
        // Safe fail-silent so trip event creation does not fail
    }

    return createdRecord;
};

const recordRouteSegmentEvent = async ({
    tripId,
    segmentId,
    eventType,
    eventDate,
    eventId,
    sbEventId,
    subEventId,
    cnNumbers,
    data,
    bayId,
    remarks,
    files,
    filesMeta,
    clientId,
    companyId,
    createdBy,
    createdById,
    createdByRole,
}) => {
    try {
        if (!segmentId) throw AppError.badRequest("routeSegmentId is required");
        const resolvedCreatedBy = (createdBy && String(createdBy).trim()) || (createdById && String(createdById).trim()) || "System";
        const resolvedCreatedById = createdById || "System";
        const resolvedCreatedByRole = createdByRole || "System";

        const { eventType: normalizedEventType, config } = parseSegmentEventType(eventType);
        const operationItems = data !== undefined ? extractRouteOperationItems(normalizedEventType, data, bayId) : null;
        const eventAt = operationItems ? getMaxDate(operationItems) : (eventDate ? parseDate(eventDate, "eventDate") : new Date());
        const uploadedPodDocumentsByCn = (Array.isArray(files) && files.length > 0)
            ? await uploadPodDocumentsByCn({ files, filesMeta, clientId, createdBy: resolvedCreatedBy, createdById: resolvedCreatedById, createdByRole: resolvedCreatedByRole })
            : {};

        return await prisma.$transaction(async (tx) => {
            const segment = await tx.OPS_PE_TRIP_Route_Segment.findFirst({
                where: {
                    id: segmentId,
                    ...(tripId ? { tripId } : {}),
                    clientId,
                    ...(companyId ? { companyId } : {}),
                },
                include: {
                    trip: {
                        select: {
                            id: true,
                            tripNumber: true,
                            source: true,
                            destination: true,
                            branchId: true,
                            clientId: true,
                            companyId: true,
                            vehicleId: true,
                            vehicleNumber: true,
                            startDate: true,
                            endDate: true,
                            statusId: true,
                            status: {
                                select: {
                                    id: true,
                                    codeValue: true,
                                },
                            },
                            tripSheetId: true,
                            driverId: true,
                            createdBy: true,
                            createdById: true,
                            createdByRole: true,
                        },
                    },
                },
            });

            if (!segment) throw AppError.notFound("Trip route segment not found");

            const minSeqSegment = await tx.OPS_PE_TRIP_Route_Segment.findFirst({
                where: { tripId: segment.trip.id },
                orderBy: { sequence: "asc" },
                select: { id: true, sequence: true },
            });
            const isFirstSegment = !minSeqSegment || segment.sequence === minSeqSegment.sequence;

            validateRouteSegmentEventSequence(segment, normalizedEventType, isFirstSegment);

            const resolvedCnNumbers = operationItems
                ? compactUnique(operationItems.map((item) => item.cnNumber).filter(Boolean))
                : resolveSegmentEventCnNumbers(segment, config, cnNumbers);

            if (["LOAD", "LOAD_START", "LOAD_END"].includes(normalizedEventType) && resolvedCnNumbers.length) {
                const cns = await tx.OM_CN_Header.findMany({
                    where: {
                        gcNumber: { in: resolvedCnNumbers },
                        clientId,
                    },
                    select: {
                        gcNumber: true,
                        billingPartyId: true,
                        gcStatus: {
                            select: {
                                codeValue: true,
                            },
                        },
                    },
                });

                const cnStatusMap = new Map(cns.map((cn) => [cn.gcNumber, cn.gcStatus?.codeValue]));
                const cnBillingPartyMap = new Map(cns.map((cn) => [cn.gcNumber, cn.billingPartyId]));
                const unconfirmedCns = [];
                const missingBillingPartyCns = [];

                for (const cnNumber of resolvedCnNumbers) {
                    const statusValue = cnStatusMap.get(cnNumber);
                    if (!statusValue || String(statusValue).trim().toLowerCase() !== "confirmed") {
                        unconfirmedCns.push(cnNumber);
                    }
                    const billingPartyId = cnBillingPartyMap.get(cnNumber);
                    if (!billingPartyId) {
                        missingBillingPartyCns.push(cnNumber);
                    }
                }

                if (unconfirmedCns.length > 0) {
                    throw AppError.unprocessable(
                        `Goods Consignment(s) [${unconfirmedCns.join(", ")}] are not confirmed. Only confirmed CNs can be loaded.`
                    );
                }

                if (missingBillingPartyCns.length > 0) {
                    throw AppError.unprocessable(
                        `Goods Consignment(s) [${missingBillingPartyCns.join(", ")}] do not have a Billing Party assigned. Billing Party is required on CN.`
                    );
                }
            }
            const resolvedRemarks = remarks || (data && typeof data === "object" && !Array.isArray(data) ? data.reason : null) || operationItems?.find((item) => item.remarks)?.remarks || null;
            const segmentUpdate = {
                [config.field]: eventAt,
                lastEventType: normalizedEventType,
                lastEventAt: eventAt,
                remarks: resolvedRemarks || segment.remarks || null,
                updateBy: createdBy,
                updateAt: new Date(),
            };

            if (normalizedEventType === "DEPARTURE" && isFirstSegment && !segment.vehicleArrivedAt) {
                segmentUpdate.vehicleArrivedAt = eventAt;
            }

            if (config.cnField && resolvedCnNumbers.length) {
                const existingCns = Array.isArray(segment[config.cnField]) ? segment[config.cnField] : [];
                segmentUpdate[config.cnField] = compactUnique([...existingCns, ...resolvedCnNumbers]);
            }

            if (normalizedEventType === "RESCHEDULE") {
                const sequenceArray = Array.isArray(data?.sequence) ? data.sequence : (Array.isArray(data) ? data : []);
                if (sequenceArray.length > 0) {
                    const allTripSegments = await tx.OPS_PE_TRIP_Route_Segment.findMany({
                        where: { tripId: segment.trip.id, clientId },
                        select: { id: true },
                    });

                    // Step 1: Temporarily set negative sequences to avoid unique constraint (tripId, sequence) collision
                    for (let idx = 0; idx < allTripSegments.length; idx++) {
                        await tx.OPS_PE_TRIP_Route_Segment.update({
                            where: { id: allTripSegments[idx].id },
                            data: { sequence: -(idx + 1000) },
                        });
                    }

                    // Step 2: Assign requested sequence order
                    const processedIds = new Set();
                    let nextSeq = 1;

                    for (let idx = 0; idx < sequenceArray.length; idx++) {
                        const segId = String(sequenceArray[idx]).trim();
                        if (!processedIds.has(segId)) {
                            processedIds.add(segId);
                            await tx.OPS_PE_TRIP_Route_Segment.updateMany({
                                where: {
                                    id: segId,
                                    tripId: segment.trip.id,
                                    clientId,
                                },
                                data: {
                                    sequence: nextSeq++,
                                    updateBy: createdBy,
                                    updateAt: new Date(),
                                },
                            });
                        }
                    }

                    // Step 3: Assign positive sequence to any remaining segments not in sequenceArray
                    for (const seg of allTripSegments) {
                        if (!processedIds.has(seg.id)) {
                            await tx.OPS_PE_TRIP_Route_Segment.update({
                                where: { id: seg.id },
                                data: {
                                    sequence: nextSeq++,
                                    updateBy: createdBy,
                                    updateAt: new Date(),
                                },
                            });
                        }
                    }
                }
            }

            const updatedSegment = await tx.OPS_PE_TRIP_Route_Segment.update({
                where: { id: segment.id },
                data: segmentUpdate,
            });

            const savedEvents = [];
            const effectiveOperationItems = (operationItems && operationItems.length > 0)
                ? operationItems
                : [{
                    cnNumber: resolvedCnNumbers[0] || null,
                    podStatus: null,
                    podDocuments: null,
                    eventDateTime: eventAt,
                    qty: null,
                    remarks: resolvedRemarks,
                }];

            for (const item of effectiveOperationItems) {
                if (item.qty !== null && item.qty !== undefined && Number.isNaN(item.qty)) {
                    throw AppError.badRequest("qty must be a valid number");
                }

                const uploadedDocsForItem = item.cnNumber
                    ? (uploadedPodDocumentsByCn[item.cnNumber] || uploadedPodDocumentsByCn["GENERAL"] || Object.values(uploadedPodDocumentsByCn).flat())
                    : Object.values(uploadedPodDocumentsByCn).flat();

                const documentRows = buildPodDocumentCreatePayload({
                    cnNumber: item.cnNumber,
                    payloadDocuments: item.podDocuments,
                    uploadedDocuments: uploadedDocsForItem,
                    clientId,
                    createdBy,
                    createdById,
                    createdByRole,
                });

                savedEvents.push(await tx.OPS_PE_TRIP_Route_Segment_Event.create({
                    data: {
                        trip: { connect: { id: segment.trip.id } },
                        routeSegment: { connect: { id: segment.id } },
                        eventType: normalizedEventType,
                        cnNumber: item.cnNumber || null,
                        podStatus: item.podStatus || null,
                        podDocuments: documentRows.length ? { create: documentRows } : undefined,
                        eventDateTime: item.eventDateTime || eventAt || new Date(),
                        qty: item.qty !== null && item.qty !== undefined ? item.qty : null,
                        remarks: item.remarks || resolvedRemarks || null,
                        clientId,
                        companyId: companyId || segment.trip.companyId || null,
                        createdBy,
                        createdById,
                        createdByRole,
                    },
                }));
            }

            // Record Trip Event (OPS_PE_TRIP_Event) for route segment operation
            let resolvedEventId = eventId || null;
            let resolvedEventCode = null;
            let resolvedEventName = null;

            if (resolvedEventId) {
                const eventMaster = await tx.MST_GBL_Event.findUnique({
                    where: { id: resolvedEventId },
                    select: {
                        id: true,
                        eventCode: true,
                        eventName: { select: { codeValue: true } },
                    },
                });
                if (eventMaster) {
                    resolvedEventCode = eventMaster.eventCode;
                    resolvedEventName = eventMaster.eventName?.codeValue || eventMaster.eventCode;
                }
            } else {
                const matchedEvent = await tx.MST_GBL_Event.findFirst({
                    where: {
                        OR: [
                            { eventCode: { equals: normalizedEventType, mode: "insensitive" } },
                            { eventName: { codeValue: { equals: config.label, mode: "insensitive" } } },
                            { eventName: { codeValue: { equals: normalizedEventType, mode: "insensitive" } } },
                        ],
                        ...(clientId ? { clientId } : {}),
                    },
                    select: {
                        id: true,
                        eventCode: true,
                        eventName: { select: { codeValue: true } },
                    },
                });
                if (matchedEvent) {
                    resolvedEventId = matchedEvent.id;
                    resolvedEventCode = matchedEvent.eventCode;
                    resolvedEventName = matchedEvent.eventName?.codeValue || matchedEvent.eventCode;
                }
            }

            const tripEventRecord = await createTripEventRecord(tx, {
                tripId: segment.trip.id,
                tripNumber: segment.trip.tripNumber,
                vehicleId: segment.trip.vehicleId,
                vehicleNumber: segment.trip.vehicleNumber,
                eventId: resolvedEventId,
                eventCode: resolvedEventCode || normalizedEventType,
                eventName: resolvedEventName || config.label || normalizedEventType,
                eventDate: eventAt || new Date(),
                remark: resolvedRemarks || (segment.location ? `${config.label} at ${segment.location}` : config.label),
                clientId,
                companyId: companyId || segment.trip.companyId || null,
                createdBy: resolvedCreatedBy,
                createdById: resolvedCreatedById,
                createdByRole: resolvedCreatedByRole,
            });

            // If subEventId / sbEventId provided, use it; otherwise find or auto-create default sub-event under event
            const effectiveSbEventId = sbEventId || subEventId || null;
            let targetSubEvent = null;

            if (effectiveSbEventId) {
                targetSubEvent = await tx.MST_GBL_Sub_Event.findUnique({
                    where: { id: effectiveSbEventId },
                    select: {
                        id: true,
                        subEventCode: true,
                        eventId: true,
                        subEventName: { select: { codeValue: true } },
                    },
                });
            } else if (resolvedEventId) {
                targetSubEvent = await tx.MST_GBL_Sub_Event.findFirst({
                    where: {
                        eventId: resolvedEventId,
                        ...(clientId ? { clientId } : {}),
                    },
                    select: {
                        id: true,
                        subEventCode: true,
                        eventId: true,
                        subEventName: { select: { codeValue: true } },
                    },
                });

                if (!targetSubEvent) {
                    targetSubEvent = await tx.MST_GBL_Sub_Event.findFirst({
                        where: {
                            eventId: resolvedEventId,
                        },
                        select: {
                            id: true,
                            subEventCode: true,
                            eventId: true,
                            subEventName: { select: { codeValue: true } },
                        },
                    });
                }

                if (!targetSubEvent) {
                    try {
                        const parentEvent = await tx.MST_GBL_Event.findUnique({
                            where: { id: resolvedEventId },
                            select: {
                                id: true,
                                eventNameId: true,
                                eventCode: true,
                                eventName: { select: { codeValue: true } },
                            },
                        });
                        if (parentEvent && parentEvent.eventNameId) {
                            const subEventCode = await commonUtil.autoGenerateCode(
                                'MST_GBL_Sub_Event', 'SVET', 'subEventCode',
                                clientId || 1000,
                                companyId || segment.trip.companyId,
                                tx
                            ).catch(() => `SVET_${Date.now()}`);

                            const eventNameVal = parentEvent.eventName?.codeValue || parentEvent.eventCode || resolvedEventName || config.label || normalizedEventType;
                            const nameCode = `${eventNameVal} (${subEventCode})`;

                            targetSubEvent = await tx.MST_GBL_Sub_Event.create({
                                data: {
                                    eventId: parentEvent.id,
                                    subEventNameId: parentEvent.eventNameId,
                                    subEventCode,
                                    nameCode,
                                    clientId: clientId || 1000,
                                    companyId: companyId || segment.trip.companyId || null,
                                    createdBy: resolvedCreatedBy,
                                    createdById: resolvedCreatedById,
                                    createdByRole: resolvedCreatedByRole,
                                },
                                select: {
                                    id: true,
                                    subEventCode: true,
                                    eventId: true,
                                    subEventName: { select: { codeValue: true } },
                                },
                            });
                        }
                    } catch (subErr) {
                        // ignore auto-create error
                    }
                }
            }

            let tripSubEventRecord = null;
            if (targetSubEvent) {
                tripSubEventRecord = await tx.OPS_PE_TRIP_Sub_Event.create({
                    data: {
                        tripId: segment.trip.id,
                        sbEventId: targetSubEvent.id,
                        eventId: resolvedEventId || targetSubEvent.eventId || null,
                        subEventCode: targetSubEvent.subEventCode || resolvedEventCode || normalizedEventType,
                        tripNumber: segment.trip.tripNumber,
                        subEventName: targetSubEvent.subEventName?.codeValue || targetSubEvent.subEventCode || resolvedEventName || config.label || normalizedEventType,
                        eventDate: eventAt || new Date(),
                        remark: resolvedRemarks || null,
                        clientId,
                        createdBy: resolvedCreatedBy,
                        createdById: resolvedCreatedById,
                        createdByRole: resolvedCreatedByRole,
                    },
                });
            }

            await commonUtility.tripTracking({
                tripId: segment.trip.id,
                tripNumber: segment.trip.tripNumber,
                recordType: "ROUTE_SEGMENT",
                recordValue: savedEvents[0]?.id || segment.id,
                status: config.label,
                eventId: tripEventRecord?.id || resolvedEventId || null,
                source: segment.trip.source,
                destination: segment.trip.destination,
                currentLocation: segment.location,
                remarks: resolvedRemarks || `${config.label} at ${segment.location}`,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: companyId || segment.trip.companyId,
                tx,
            });

            await syncCnTrackingForSegmentEvent(tx, {
                segment: updatedSegment,
                trip: segment.trip,
                eventType: normalizedEventType,
                eventLabel: config.label,
                cnNumbers: resolvedCnNumbers,
                remarks: resolvedRemarks,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: companyId || segment.trip.companyId,
            });

            const suffixCreatedCnSet = new Set();
            const suffixResultsByCn = new Map();
            if (["LOAD", "LOAD_START", "LOAD_END"].includes(normalizedEventType)) {
                for (const item of effectiveOperationItems) {
                    const effectiveLoadedQty = (item.qty !== null && item.qty !== undefined)
                        ? item.qty
                        : (Array.isArray(item.ghus) && item.ghus.length > 0 ? item.ghus.length : null);
                    if (item.cnNumber && effectiveLoadedQty !== null && effectiveLoadedQty !== undefined) {
                        const suffixResult = await suffixGcHelper.processPartialLoadSuffixGc(tx, {
                            gcNumber: item.cnNumber,
                            loadedQty: effectiveLoadedQty,
                            ghus: item.ghus,
                            trip: segment.trip,
                            segment: updatedSegment,
                            createdBy,
                            createdById,
                            createdByRole,
                        });
                        if (suffixResult) {
                            suffixResultsByCn.set(String(item.cnNumber).trim(), suffixResult);
                        }
                        if (suffixResult?.isPartial) {
                            suffixCreatedCnSet.add(String(item.cnNumber).trim());
                        }
                    }
                }

                await handleLoadHubInventory(tx, {
                    segment: updatedSegment,
                    trip: segment.trip,
                    cnNumbers: resolvedCnNumbers,
                    operationItems: effectiveOperationItems,
                    bayId,
                    suffixResultsByCn,
                    clientId,
                    companyId: companyId || segment.trip.companyId,
                    createdBy,
                    createdById,
                    createdByRole,
                });
            }

            if (normalizedEventType === "DEPARTURE") {
                if (isFirstSegment) {
                    let startedStatus = null;
                    if (segment.trip.statusId) {
                        startedStatus = await resolveNextTripStatusFromHandler({
                            tx,
                            currentStatus: segment.trip.statusId,
                            preferredCodeValues: TRIP_TRANSITION_PREFERENCES.START,
                            clientId,
                            companyId: companyId || segment.trip.companyId,
                            actionLabel: "trip start on departure",
                        }).catch(() => null);
                    }

                    if (!startedStatus) {
                        startedStatus = await resolveTripStatusByCodeValues(tx, {
                            codeValues: TRIP_TRANSITION_PREFERENCES.START,
                            clientId,
                        }).catch(() => null);
                    }

                    if (!startedStatus) {
                        startedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                            where: {
                                codeType: "TripStatus",
                                codeValue: { in: ["Started", "started", "STARTED"] },
                                OR: [{ clientId }, { clientId: 1000 }],
                                deleted: false,
                                isActive: true,
                            },
                        }).catch(() => null);
                    }

                    const tripStartDate = segment.trip.startDate || eventAt;
                    await tx.OPS_PE_TRIP_HEADER.update({
                        where: { id: segment.trip.id },
                        data: {
                            ...(!segment.trip.startDate ? { startDate: tripStartDate } : {}),
                            ...(startedStatus ? {
                                status: { connect: { id: startedStatus.id } },
                                previousStatus: segment.trip.status?.codeValue || segment.trip.statusId || null,
                            } : {}),
                        },
                    });

                    if (startedStatus && segment.trip.status?.codeValue !== startedStatus.codeValue) {
                        await trackTripStatusHistory(tx, {
                            trip: { ...segment.trip, startDate: tripStartDate, statusId: startedStatus.id },
                            statusId: startedStatus.id,
                            statusValue: startedStatus.codeValue,
                            remarks: "Trip started automatically on first segment departure",
                            currentLocation: segment.location || segment.trip.source,
                            createdBy,
                            createdById,
                            createdByRole,
                            clientId,
                            companyId: companyId || segment.trip.companyId,
                        }).catch(() => null);
                    }
                }

                const departCnNumbers = parseCnList(updatedSegment.loadCns || segment.loadCns);
                if (departCnNumbers.length > 0) {
                    await handleDepartHubInventory(tx, {
                        segment: updatedSegment,
                        trip: segment.trip,
                        cnNumbers: departCnNumbers,
                        clientId,
                        companyId: companyId || segment.trip.companyId,
                        createdBy,
                        createdById,
                        createdByRole,
                    });
                }

                await handleSkippedLoadAndUnloadOnDepart(tx, {
                    segment: updatedSegment,
                    trip: segment.trip,
                    clientId,
                    companyId: companyId || segment.trip.companyId,
                    createdBy,
                    createdById,
                    createdByRole,
                });
            }

            if (normalizedEventType === "SKIP") {
                await handleSkippedLoadAndUnloadOnDepart(tx, {
                    segment: updatedSegment,
                    trip: segment.trip,
                    clientId,
                    companyId: companyId || segment.trip.companyId,
                    createdBy,
                    createdById,
                    createdByRole,
                    isDirectSkip: true,
                    skippedCnNumbers: resolvedCnNumbers.length > 0 ? resolvedCnNumbers : null,
                });
            }

            if (["ARRIVE", "VEHICLE_ARRIVED"].includes(normalizedEventType)) {
                const maxSeqSegment = await tx.OPS_PE_TRIP_Route_Segment.findFirst({
                    where: { tripId: segment.trip.id },
                    orderBy: { sequence: "desc" },
                    select: { id: true, sequence: true },
                });

                const isLastSegment = maxSeqSegment && segment.sequence === maxSeqSegment.sequence;
                const hasMultipleSegments = minSeqSegment && maxSeqSegment && minSeqSegment.sequence < maxSeqSegment.sequence;
                const shouldEndTrip = isLastSegment && (hasMultipleSegments ? true : Boolean(segment.trip.startDate || updatedSegment.vehicleDepartedAt));

                if (shouldEndTrip) {
                    let endedStatus = null;
                    if (segment.trip.statusId) {
                        endedStatus = await resolveNextTripStatusFromHandler({
                            tx,
                            currentStatus: segment.trip.statusId,
                            preferredCodeValues: TRIP_TRANSITION_PREFERENCES.END,
                            clientId,
                            companyId: companyId || segment.trip.companyId,
                            actionLabel: "trip end on arrival",
                        }).catch(() => null);
                    }

                    if (!endedStatus) {
                        endedStatus = await resolveTripStatusByCodeValues(tx, {
                            codeValues: TRIP_TRANSITION_PREFERENCES.END,
                            clientId,
                        }).catch(() => null);
                    }

                    if (!endedStatus) {
                        endedStatus = await resolveTripEndedStatus(tx, {
                            clientId,
                            companyId: companyId || segment.trip.companyId,
                            createdBy,
                            createdById,
                            createdByRole,
                        }).catch(() => null);
                    }

                    const tripEndDate = segment.trip.endDate || eventAt || new Date();
                    await tx.OPS_PE_TRIP_HEADER.update({
                        where: { id: segment.trip.id },
                        data: {
                            ...(!segment.trip.endDate ? { endDate: tripEndDate } : {}),
                            ...(endedStatus ? {
                                status: { connect: { id: endedStatus.id } },
                                previousStatus: segment.trip.status?.codeValue || segment.trip.statusId || null,
                            } : {}),
                        },
                    });

                    if (endedStatus && segment.trip.status?.codeValue !== endedStatus.codeValue) {
                        await trackTripStatusHistory(tx, {
                            trip: { ...segment.trip, endDate: tripEndDate, statusId: endedStatus.id },
                            statusId: endedStatus.id,
                            statusValue: endedStatus.codeValue,
                            remarks: "Trip ended automatically on last segment arrival",
                            currentLocation: segment.location || segment.trip.destination,
                            createdBy,
                            createdById,
                            createdByRole,
                            clientId,
                            companyId: companyId || segment.trip.companyId,
                        }).catch(() => null);
                    }

                    if (segment.trip.vehicleId) {
                        const availableVehicleStatus = await tripSheetRepository.findAvailableVehicleStatus(tx).catch(() => null);
                        if (availableVehicleStatus) {
                            await tx.MST_FLT_Vehicle.update({
                                where: { id: segment.trip.vehicleId },
                                data: { vehicleStatusId: availableVehicleStatus.id },
                            }).catch(() => null);
                        }
                        await commonUtility.logVehicleEvent(tx, {
                            vehicleId: segment.trip.vehicleId,
                            oldStatus: 'In Trip',
                            newStatus: 'Available',
                            remarks: `Trip ${segment.trip.tripNumber} ended`,
                            createdBy: createdBy || segment.trip.createdBy || 'System',
                            tripId: segment.trip.id,
                            documentType: 'Trip',
                            documentNumber: segment.trip.tripNumber,
                        }).catch(() => null);
                    }
                }
            }

            const isUnloadSegmentEvent = ["UNLOAD", "UNLOAD_START", "UNLOAD_END"].includes(normalizedEventType);

            let unloadAllocationsByCn = null;
            if (isUnloadSegmentEvent) {
                unloadAllocationsByCn = await handleUnloadHubInventory(tx, {
                    segment: updatedSegment,
                    trip: segment.trip,
                    cnNumbers: resolvedCnNumbers,
                    operationItems: effectiveOperationItems,
                    bayId,
                    clientId,
                    companyId: companyId || segment.trip.companyId,
                    createdBy,
                    createdById,
                    createdByRole,
                });
            }

            await processBookingJobsForSegmentEvent(tx, {
                segment: updatedSegment,
                trip: segment.trip,
                eventType: normalizedEventType,
                cnNumbers: resolvedCnNumbers.length ? resolvedCnNumbers : parseCnList(updatedSegment.loadCns || updatedSegment.unloadCns),
                clientId,
                companyId: companyId || segment.trip.companyId,
            }).catch(() => null);

            const depsOperationItems = suffixCreatedCnSet.size > 0
                ? effectiveOperationItems.filter((item) => !suffixCreatedCnSet.has(String(item?.cnNumber || "").trim()))
                : effectiveOperationItems;

            if (depsOperationItems.length > 0) {
                const depsResult = await depsService.checkAndCreateRouteSegmentDeps(tx, {
                    segment: updatedSegment,
                    eventType: normalizedEventType,
                    operationItems: depsOperationItems,
                    tripId: segment.trip.id,
                    user: { clientId, companyId: companyId || segment.trip.companyId, name: createdBy, id: createdById, role: createdByRole },
                    unloadAllocationsByCn,
                });

                if (isUnloadSegmentEvent && depsResult?.createdIncidents?.length > 0) {
                    for (const entry of depsResult.createdIncidents) {
                        const incident = entry?.incident;
                        if (!incident?.id || !["Shortage", "Excess"].includes(entry.depsType)) continue;

                        const alloc = unloadAllocationsByCn?.get?.(String(entry.cnNumber || "").trim());
                        const targetBay = entry.depsType === "Shortage" ? alloc?.shortageBay : alloc?.excessBay;
                        const approvalBranchId = (entry.depsType === "Excess" ? alloc?.excessBranchId : alloc?.targetBranchId)
                            || targetBay?.branchId
                            || entry.branchId
                            || updatedSegment.branchId
                            || segment.trip.branchId;

                        await tx.MA_WF_Approval.deleteMany({
                            where: {
                                depsIncidentId: incident.id,
                                status: { in: ["Pending", "PENDING", "Partially Approved"] },
                            },
                        });

                        await commonUtility.generateApprovalFlow({
                            documentTypeName: "BAY",
                            amount: 0,
                            documentDate: new Date(),
                            clientId: clientId || segment.trip.clientId,
                            createdById: resolvedCreatedById || segment.trip.createdById || "System",
                            createdByRole: resolvedCreatedByRole || segment.trip.createdByRole || "User",
                            documentId: incident.id,
                            bayMasterId: targetBay?.id || null,
                            companyId: companyId || segment.trip.companyId,
                            branchId: approvalBranchId,
                            tx,
                        });
                    }
                }
            }

            // Merge suffix GC back into main GC AFTER DEPS evaluation so suffix GC's pre-merge package count is validated accurately
            if (isUnloadSegmentEvent) {
                await suffixGcHelper.mergeSuffixGcsAtLocation(tx, {
                    gcNumbers: resolvedCnNumbers,
                    locationBranchId: updatedSegment.branchId || segment.trip.branchId,
                    remarks: resolvedRemarks,
                    createdBy,
                    createdById,
                    createdByRole,
                    clientId,
                    companyId: companyId || segment.trip.companyId,
                });
            }

            return {
                message: "Route segment event recorded successfully",
                data: {
                    segment: updatedSegment,
                    events: savedEvents,
                    tripEvent: tripEventRecord,
                    tripSubEvent: tripSubEventRecord || {
                        id: tripEventRecord?.id,
                        tripId: segment.trip.id,
                        tripNumber: segment.trip.tripNumber,
                        eventId: resolvedEventId,
                        eventCode: resolvedEventCode || normalizedEventType,
                        eventName: resolvedEventName || config.label || normalizedEventType,
                        subEventCode: resolvedEventCode || normalizedEventType,
                        subEventName: resolvedEventName || config.label || normalizedEventType,
                        eventDate: eventAt || new Date(),
                        remark: resolvedRemarks || null,
                        createdBy: resolvedCreatedBy,
                        createdById: resolvedCreatedById,
                        createdByRole: resolvedCreatedByRole,
                        createdAt: tripEventRecord?.createdAt || new Date(),
                    },
                },
            };
        }, DEFAULT_TX_OPTIONS);
    } catch (error) {
        throw commonErrorHandler(error, "TripRouteSegment", "recordRouteSegmentEvent");
    }
};

const updateTripEndDate = async ({ tripId, endDate, remark, nextStatusId, clientId, companyId, updatedBy, updatedById, updatedByRole }) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await getTripDetails(tx, tripId, { clientId, companyId });
            if (!existing) throw AppError.notFound("Trip not found");
            if (existing.isCancelled) {
                throw AppError.unprocessable("Cancelled trip cannot be ended.");
            }
            if (!existing.startDate) {
                throw AppError.unprocessable("Trip is not started yet. Start trip first.");
            }
            if (existing.endDate) {
                throw AppError.unprocessable("Trip is already ended and cannot be ended again.");
            }

            let endedStatus = null;
            if (existing.statusId) {
                endedStatus = await resolveNextTripStatusFromHandler({
                    tx,
                    currentStatus: existing.statusId,
                    nextStatusId,
                    preferredCodeValues: TRIP_TRANSITION_PREFERENCES.END,
                    clientId,
                    companyId,
                    actionLabel: "trip end",
                }).catch(() => null);
            }

            if (!endedStatus) {
                endedStatus = await resolveTripStatusByCodeValues(tx, {
                    codeValues: TRIP_TRANSITION_PREFERENCES.END,
                    clientId,
                }).catch(() => null);
            }

            if (!endedStatus) {
                endedStatus = await resolveTripEndedStatus(tx, {
                    clientId,
                    companyId,
                    createdBy: updatedBy || existing.createdBy,
                    createdById: updatedById || existing.createdById,
                    createdByRole: updatedByRole || existing.createdByRole,
                });
            }

            const parsedEndDate = parseDate(endDate, "endDate");
            validateDateRange(existing.startDate, parsedEndDate);

            await assertNoTripOverlap(tx, {
                tripId,
                tripSheetId: existing.tripSheetId,
                vehicleId: existing.vehicleId,
                driverId: existing.driverId,
                startDate: existing.startDate,
                endDate: parsedEndDate,
                clientId,
                companyId,
            });

            const updated = await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: tripId },
                data: {
                    endDate: parsedEndDate,
                    status: { connect: { id: endedStatus.id } },
                },
                include: tripInclude,
            });

            await trackTripHistory(tx, {
                trip: updated,
                status: updated.status?.codeValue || "Updated",
                remarks: `${prefixRemark(remark)}endDate: ${toIsoString(existing.endDate) || "null"} -> ${toIsoString(parsedEndDate)}`,
                currentLocation: updated.destination || updated.source,
                createdBy: updatedBy || existing.createdBy,
                createdById: updatedById || existing.createdById,
                createdByRole: updatedByRole || existing.createdByRole,
                clientId,
                companyId,
            });

            if (existing.vehicleId) {
                const availableVehicleStatus = await tripSheetRepository.findAvailableVehicleStatus(tx);
                if (availableVehicleStatus) {
                    await tx.MST_FLT_Vehicle.update({
                        where: { id: existing.vehicleId },
                        data: { vehicleStatusId: availableVehicleStatus.id },
                    });
                }
                await commonUtility.logVehicleEvent(tx, {
                    vehicleId: existing.vehicleId,
                    oldStatus: 'In Trip',
                    newStatus: 'Available',
                    remarks: `Trip ${existing.tripNumber} ended`,
                    createdBy: updatedBy || existing.createdBy || 'System',
                    tripId: existing.id,
                    documentType: 'Trip',
                    documentNumber: existing.tripNumber,
                });
            }

            return {
                message: "Trip end date updated successfully",
                data: updated,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "Trip", "UpdateTripEndDate");
    }
};

const updateTripStartDate = async ({ tripId, startDate, remark, nextStatusId, clientId, companyId, updatedBy, updatedById, updatedByRole }) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await getTripDetails(tx, tripId, { clientId, companyId });
            if (!existing) throw AppError.notFound("Trip not found");
            if (existing.isCancelled) {
                throw AppError.unprocessable("Cancelled trip cannot be started.");
            }
            if (existing.startDate) {
                throw AppError.unprocessable("Trip is already started and cannot be started again.");
            }
            if (isTripLockedForGeneralUpdate(existing)) {
                throw AppError.unprocessable("Cancelled or ended trip cannot be updated. Only end date can be changed.");
            }

            const startedStatus = await resolveNextTripStatusFromHandler({
                tx,
                currentStatus: existing.statusId,
                nextStatusId,
                preferredCodeValues: TRIP_TRANSITION_PREFERENCES.START,
                clientId,
                companyId,
                actionLabel: "trip start",
            });

            const parsedStartDate = parseDate(startDate, "startDate");
            validateDateRange(parsedStartDate, existing.endDate);

            await assertNoTripOverlap(tx, {
                tripId,
                tripSheetId: existing.tripSheetId,
                vehicleId: existing.vehicleId,
                driverId: existing.driverId,
                startDate: parsedStartDate,
                endDate: existing.endDate,
                clientId,
                companyId,
            });

            const updated = await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: tripId },
                data: {
                    startDate: parsedStartDate,
                    status: { connect: { id: startedStatus.id } },
                },
                include: tripInclude,
            });

            await trackTripHistory(tx, {
                trip: updated,
                status: updated.status?.codeValue || "Updated",
                remarks: `${prefixRemark(remark)}startDate: ${toIsoString(existing.startDate) || "null"} -> ${toIsoString(parsedStartDate)}`,
                currentLocation: updated.source,
                createdBy: updatedBy || existing.createdBy,
                createdById: updatedById || existing.createdById,
                createdByRole: updatedByRole || existing.createdByRole,
                clientId,
                companyId,
            });

            return {
                message: "Trip start date updated successfully",
                data: updated,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "Trip", "UpdateTripStartDate");
    }
};

const cancelTrip = async ({ tripId, clientId, companyId, cancelledBy, cancelledById, cancelledByRole, reason, nextStatusId }) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const trip = await getTripDetails(tx, tripId, { clientId, companyId });
            if (!trip) throw AppError.notFound("Trip not found");

            if (trip.isCancelled) {
                throw AppError.unprocessable("Trip is already cancelled and cannot be cancelled again");
            }

            const cancelledStatus = await resolveCancelTripStatus({
                tx,
                currentStatus: trip.statusId,
                nextStatusId,
                clientId,
                companyId,
            });

            const updated = await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: tripId },
                data: { statusId: cancelledStatus.id, isCancelled: true },
                include: tripInclude,
            });

            await trackTripStatusHistory(tx, {
                trip,
                statusId: cancelledStatus.id,
                statusValue: cancelledStatus.codeValue,
                remarks: reason || "Trip cancelled",
                createdBy: cancelledBy,
                createdById: cancelledById,
                createdByRole: cancelledByRole,
                clientId,
                companyId,
            });

            if (trip.vehicleNumber) {
                await commonUtility.updateGPSCurrentTripStatus(tx, trip.vehicleNumber, {
                    id: trip.id,
                    tripNumber: trip.tripNumber,
                    tripSheetNumber: trip.tripSheet?.tripSheetNumber || null,
                    source: trip.source,
                    destination: trip.destination,
                    statusValue: cancelledStatus.codeValue,
                    driverName: trip.driverName || null,
                    driverContact: trip.driverContact || null,
                    clientId,
                });
            }

            return {
                message: "Trip cancelled successfully",
                data: updated,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "Trip", "CancelTrip");
    }
};

const allocateResources = async (body) => {
    const {
        tripId,
        tripSheetId,
        handlers,
        equipments,
        vehicleSuppliers,
        nextStatusId,
        allocatedBy,
        allocatedById,
        allocatedByRole,
        lastResponseDate,
        clientId,
        companyId,
        branchId,
    } = body;

    if (!tripId) throw AppError.badRequest("Trip ID is required");

    return resourceTripRepository.withTransaction(async (tx) => {
        const [trip, bidStatus, recreatedBidStatus, cancelledBidStatus] = await Promise.all([
            resourceTripRepository.findTripSummary(tx, tripId, { clientId, companyId }),
            resourceTripRepository.findGeneralCode(tx, "Created", "BIDStatus"),
            resourceTripRepository.findGeneralCode(tx, "Recreated", "BIDStatus"),
            resourceTripRepository.findGeneralCode(tx, "Cancelled", "BIDStatus")
                .then(res => res || resourceTripRepository.findGeneralCode(tx, "Canceled", "BIDStatus"))
                .then(res => res || resourceTripRepository.findGeneralCode(tx, "Cancel", "BIDStatus")),
        ]);

        if (!trip) throw AppError.notFound("Trip not found");
        if (trip.isCancelled) {
            throw AppError.unprocessable("Cancelled trip cannot be updated.");
        }
        if (trip.status?.codeValue?.toLowerCase() === "released") {
            throw AppError.unprocessable("Trip has already been released. Resources cannot be updated after release.");
        }
        if (!bidStatus) throw AppError.notFound("BID Status 'Created' not found");
        if (!recreatedBidStatus) throw AppError.notFound("BID Status 'Recreated' not found");
        if (!cancelledBidStatus) throw AppError.notFound("BID Status 'Cancelled' not found");

            const isAlreadyAllocated = Boolean(
                trip.ownershipType
                || trip.tripSheetId
                || trip.vendorId
                || trip.bidId
            );

            if (!isAlreadyAllocated) {
                if (!tripSheetId && !vehicleSuppliers?.suppliers?.length && !vehicleSuppliers?.vendorId) {
                    throw AppError.badRequest("Either TripSheet or Supplier or vendor is required");
                }
                if (tripSheetId && vehicleSuppliers) {
                    throw AppError.badRequest("Vehicle cannot be both Own and Market at the same time");
                }
            }

            if (tripSheetId) {
                const tripSheet = await resourceTripRepository.findTripSheet(tx, tripSheetId);
                if (!tripSheet) throw AppError.notFound("TripSheet not found");

                await assertNoOpenTripInTripSheet(tx, {
                    tripSheetId,
                    excludeTripId: tripId,
                });

                if (trip.startDate) {
                    await assertNoTripOverlap(tx, {
                        tripId,
                        tripSheetId,
                        vehicleId: tripSheet.vehicleId,
                        driverId: tripSheet.driverId,
                        startDate: trip.startDate,
                        endDate: trip.endDate,
                        clientId: trip.clientId,
                        companyId: trip.companyId,
                    });
                }

                if (trip.bidId) {
                    await resourceTripRepository.cancelBid(tx, trip.bidId, cancelledBidStatus?.id);
                }

                await resourceTripRepository.updateTrip(tx, tripId, {
                    tripSheetId,
                    bidId: null,
                    vendorId: null,
                    ownershipType: RESOURCE_OWNERSHIP.OWN,
                    driverId: tripSheet.driverId,
                    vehicleId: tripSheet.vehicleId,
                    vehicleNumber: tripSheet.vehicle?.vehicleNumber || null,
                    driverName: tripSheet.driver?.name || null,
                    driverContact: tripSheet.driver?.mobile || null,
                    allocatedBy,
                    allocatedAt: new Date(),
                });

                if (tripSheet.vehicle?.vehicleNumber) {
                    await commonUtility.updateGPSCurrentTripStatus(tx, tripSheet.vehicle.vehicleNumber, {
                        id: tripId,
                        tripNumber: trip.tripNumber || null,
                        tripSheetNumber: tripSheet.tripSheetNumber || null,
                        source: trip.source || null,
                        destination: trip.destination || null,
                        statusValue: trip.status?.codeValue || null,
                        driverName: tripSheet.driver?.name || null,
                        driverContact: tripSheet.driver?.mobile || null,
                    });
                }
            } else if (vehicleSuppliers || body.ownershipType) {
                const targetOwnershipType = vehicleSuppliers?.ownershipType || body.ownershipType || "";
                const isContracted = String(targetOwnershipType).toLowerCase() === "contracted";
                const isMarket = String(targetOwnershipType).toLowerCase() === "market";
                const isBidding = isMarket || isContracted || Boolean(vehicleSuppliers?.suppliers?.length || vehicleSuppliers?.vendors?.length);

                if (isBidding) {
                    const targetOwnership = isContracted ? RESOURCE_OWNERSHIP.CONTRACTED : RESOURCE_OWNERSHIP.MARKET;
                    const vehicleAskingPrice = (vehicleSuppliers?.askingPrice !== undefined && vehicleSuppliers?.askingPrice !== null)
                        ? Number(vehicleSuppliers.askingPrice)
                        : (body.askingPrice !== undefined ? Number(body.askingPrice) : 0);
                    const vehicleLastResponseDate = vehicleSuppliers?.lastResponseDate || vehicleSuppliers?.lastDateResponse || lastResponseDate;
                    const parsedVehicleLastResponseDate = resolveLastResponseDate(vehicleLastResponseDate);
                    const vehicleRemark = vehicleSuppliers?.remarks || vehicleSuppliers?.remark || body.remarks || body.remark || null;
                    const existingBidId = trip.bidId;

                    const bid = existingBidId
                        ? await resourceTripRepository.updateBid(tx, existingBidId, {
                            lastResponseDate: parsedVehicleLastResponseDate,
                            askingPrice: vehicleAskingPrice,
                            remark: vehicleRemark,
                            statusId: recreatedBidStatus.id,
                        })
                        : await resourceTripRepository.createBid(tx, {
                            bidType: "VEHICLE",
                            bidDate: new Date(),
                            bidNumber: await commonUtility.generateBidNumber(tx, "BID", branchId, clientId, companyId),
                            askingPrice: vehicleAskingPrice,
                            remark: vehicleRemark,
                            lastResponseDate: parsedVehicleLastResponseDate,
                            tripNumber: trip.tripNumber,
                            statusId: bidStatus.id,
                            clientId,
                            companyId,
                            latitude: trip.latitude ?? null,
                            longitude: trip.longitude ?? null,
                            source: trip.entrySource || "WEB",
                        });

                    let rawSuppliers = vehicleSuppliers?.suppliers || vehicleSuppliers?.vendors || body.suppliers || body.vendors || [];
                    if (!Array.isArray(rawSuppliers) && rawSuppliers) {
                        rawSuppliers = [rawSuppliers];
                    }

                    const suppliersList = (rawSuppliers.length > 0)
                        ? rawSuppliers
                        : (vehicleSuppliers?.vendorId || body.vendorId
                            ? [{ vendorId: vehicleSuppliers?.vendorId || body.vendorId }]
                            : []);

                    if (existingBidId || suppliersList.length > 0) {
                        await upsertBidSuppliers(tx, bid.id, suppliersList, existingBidId ? recreatedBidStatus.id : bidStatus.id);
                    }

                    await resourceTripRepository.updateTrip(tx, tripId, {
                        bidId: bid.id,
                        tripSheetId: null,
                        vendorId: vehicleSuppliers?.vendorId || body.vendorId || null,
                        ownershipType: targetOwnership,
                        vehicleId: vehicleSuppliers?.vehicleId || null,
                        driverId: vehicleSuppliers?.driverId || null,
                        vehicleNumber: vehicleSuppliers?.vehicleNumber || null,
                        driverName: vehicleSuppliers?.driverName || null,
                        driverContact: vehicleSuppliers?.driverContact || null,
                        allocatedBy,
                        allocatedAt: new Date(),
                    });
                } else if (vehicleSuppliers?.vendorId || body.vendorId) {
                    if (trip.bidId) {
                        await resourceTripRepository.cancelBid(tx, trip.bidId, cancelledBidStatus?.id);
                    }

                    await resourceTripRepository.updateTrip(tx, tripId, {
                        vendorId: vehicleSuppliers?.vendorId || body.vendorId,
                        bidId: null,
                        tripSheetId: null,
                        ownershipType: RESOURCE_OWNERSHIP.DEDICATED,
                        vehicleId: vehicleSuppliers?.vehicleId || null,
                        driverId: vehicleSuppliers?.driverId || null,
                        vehicleNumber: vehicleSuppliers?.vehicleNumber || null,
                        driverName: vehicleSuppliers?.driverName || null,
                        driverContact: vehicleSuppliers?.driverContact || null,
                        allocatedBy,
                        allocatedAt: new Date(),
                    });
                }
            }

            if (handlers?.details?.length > 0) {
                await sanitizeHandlerDetailsForeignKeys(tx, handlers.details);
                const existingHeader = await resourceTripRepository.findHandlerHeader(tx, tripId);
                const mappedDetails = mapHandlerDetails(handlers.details, trip?.startDate || new Date());
                let handlerHeaderId;

                if (existingHeader) {
                    handlerHeaderId = existingHeader.id;
                    await resourceTripRepository.updateHandlerHeader(tx, existingHeader.id, {
                        ownershipType: handlers.ownershipType,
                        vendorId: handlers.vendorId || body.vendorId || null,
                        details: { deleteMany: {}, ...mappedDetails },
                    });
                } else {
                    const created = await resourceTripRepository.createHandlerHeader(tx, {
                        tripId,
                        ownershipType: handlers.ownershipType,
                        createdBy: allocatedBy,
                        vendorId: handlers.vendorId || body.vendorId || null,
                        details: { ...mappedDetails },
                    });
                    handlerHeaderId = created.id;
                }

                const handlerOwnershipType = handlers.ownershipType || body.ownershipType || "";
                const isHandlerContracted = String(handlerOwnershipType).toLowerCase() === "contracted";
                const isHandlerMarket = String(handlerOwnershipType).toLowerCase() === "market";
                const targetHandlerOwnership = isHandlerContracted ? RESOURCE_OWNERSHIP.CONTRACTED : (isHandlerMarket ? RESOURCE_OWNERSHIP.MARKET : (handlers.ownershipType || RESOURCE_OWNERSHIP.MARKET));

                let rawHandlerSuppliers = handlers?.suppliers || handlers?.vendors || [];
                if (!Array.isArray(rawHandlerSuppliers) && rawHandlerSuppliers) {
                    rawHandlerSuppliers = [rawHandlerSuppliers];
                }

                const isHandlerBidding = isHandlerContracted || isHandlerMarket || Boolean(rawHandlerSuppliers.length);

                if (isHandlerBidding) {
                    const handlerTotalAskingPrice = handlers.details ? handlers.details.reduce((sum, detail) => sum + (detail.askingPrice || 0), 0) : 0;
                    const handlerLastResponseDate = handlers.lastResponseDate || handlers.lastDateResponse || lastResponseDate;
                    const parsedHandlerLastResponseDate = resolveLastResponseDate(handlerLastResponseDate);
                    const handlerRemark = handlers.remarks || handlers.remark || body.remarks || body.remark || null;
                    const existingBidId = existingHeader?.bidId;
                    const bid = existingBidId
                        ? await resourceTripRepository.updateBid(tx, existingBidId, {
                            lastResponseDate: parsedHandlerLastResponseDate,
                            askingPrice: handlerTotalAskingPrice,
                            remark: handlerRemark,
                            statusId: recreatedBidStatus.id,
                        })
                        : await resourceTripRepository.createBid(tx, {
                            bidType: "HANDLER",
                            bidNumber: await commonUtility.generateBidNumber(tx, "BID", branchId, clientId, companyId),
                            askingPrice: handlerTotalAskingPrice,
                            remark: handlerRemark,
                            lastResponseDate: parsedHandlerLastResponseDate,
                            tripNumber: trip.tripNumber,
                            statusId: bidStatus.id,
                            clientId,
                            companyId,
                            latitude: trip.latitude ?? null,
                            longitude: trip.longitude ?? null,
                            source: trip.entrySource || "WEB",
                        });

                    const handlerSuppliersList = (rawHandlerSuppliers.length > 0)
                        ? rawHandlerSuppliers
                        : (handlers.vendorId || body.vendorId
                            ? [{ vendorId: handlers.vendorId || body.vendorId }]
                            : []);

                    if (existingBidId || handlerSuppliersList.length > 0) {
                        await upsertBidSuppliers(tx, bid.id, handlerSuppliersList, existingBidId ? recreatedBidStatus.id : bidStatus.id);
                    }

                    await resourceTripRepository.updateHandlerHeader(tx, handlerHeaderId, {
                        bidId: bid.id,
                        ownershipType: targetHandlerOwnership,
                        vendorId: handlers.vendorId || body.vendorId || null,
                        askingPrice: handlerTotalAskingPrice,
                        createdAt: new Date(),
                    });
                } else {
                    if (existingHeader?.bidId) {
                        await resourceTripRepository.cancelBid(tx, existingHeader.bidId, cancelledBidStatus?.id);
                    }
                    await resourceTripRepository.updateHandlerHeader(tx, handlerHeaderId, {
                        bidId: null,
                        vendorId: handlers.vendorId || body.vendorId || null,
                        ownershipType: targetHandlerOwnership,
                    });
                }
            }

            if (equipments?.details?.length > 0) {
                const existingEquipment = await resourceTripRepository.findEquipmentHeader(tx, tripId);
                const mappedDetails = mapEquipmentDetails(equipments.details, allocatedBy);
                let equipmentHeaderId;

                if (existingEquipment) {
                    equipmentHeaderId = existingEquipment.id;
                    await resourceTripRepository.updateEquipmentHeader(tx, existingEquipment.id, {
                        ownershipType: equipments.ownershipType,
                        vendorId: equipments.vendorId || body.vendorId || null,
                        details: { deleteMany: {}, ...mappedDetails },
                    });
                } else {
                    const created = await resourceTripRepository.createEquipmentHeader(tx, {
                        tripId,
                        ownershipType: equipments.ownershipType,
                        vendorId: equipments.vendorId || body.vendorId || null,
                        details: { ...mappedDetails },
                    });
                    equipmentHeaderId = created.id;
                }

                const equipmentOwnershipType = equipments.ownershipType || body.ownershipType || "";
                const isEquipmentContracted = String(equipmentOwnershipType).toLowerCase() === "contracted";
                const isEquipmentMarket = String(equipmentOwnershipType).toLowerCase() === "market";
                const targetEquipmentOwnership = isEquipmentContracted ? RESOURCE_OWNERSHIP.CONTRACTED : (isEquipmentMarket ? RESOURCE_OWNERSHIP.MARKET : (equipments.ownershipType || RESOURCE_OWNERSHIP.MARKET));

                let rawEquipmentSuppliers = equipments?.suppliers || equipments?.vendors || [];
                if (!Array.isArray(rawEquipmentSuppliers) && rawEquipmentSuppliers) {
                    rawEquipmentSuppliers = [rawEquipmentSuppliers];
                }

                const isEquipmentBidding = isEquipmentContracted || isEquipmentMarket || Boolean(rawEquipmentSuppliers.length);

                if (isEquipmentBidding) {
                    const equipmentTotalAskingPrice = equipments.details ? equipments.details.reduce((sum, detail) => sum + (detail.askingPrice || 0), 0) : 0;
                    const equipmentLastResponseDate = equipments.lastResponseDate || equipments.lastDateResponse || lastResponseDate;
                    const parsedEquipmentLastResponseDate = resolveLastResponseDate(equipmentLastResponseDate);
                    const equipmentRemark = equipments.remarks || equipments.remark || body.remarks || body.remark || null;
                    const existingBidId = existingEquipment?.bidId;
                    const bid = existingBidId
                        ? await resourceTripRepository.updateBid(tx, existingBidId, {
                            lastResponseDate: parsedEquipmentLastResponseDate,
                            askingPrice: equipmentTotalAskingPrice,
                            remark: equipmentRemark,
                            statusId: recreatedBidStatus.id,
                        })
                        : await resourceTripRepository.createBid(tx, {
                            bidType: "EQUIPMENT",
                            bidNumber: await commonUtility.generateBidNumber(tx, "BID", branchId, clientId, companyId),
                            askingPrice: equipmentTotalAskingPrice,
                            remark: equipmentRemark,
                            lastResponseDate: parsedEquipmentLastResponseDate,
                            tripNumber: trip.tripNumber,
                            statusId: bidStatus.id,
                            clientId,
                            companyId,
                            latitude: trip.latitude ?? null,
                            longitude: trip.longitude ?? null,
                            source: trip.entrySource || "WEB",
                        });

                    const equipmentSuppliersList = (rawEquipmentSuppliers.length > 0)
                        ? rawEquipmentSuppliers
                        : (equipments.vendorId || body.vendorId
                            ? [{ vendorId: equipments.vendorId || body.vendorId }]
                            : []);

                    if (existingBidId || equipmentSuppliersList.length > 0) {
                        await upsertBidSuppliers(tx, bid.id, equipmentSuppliersList, existingBidId ? recreatedBidStatus.id : bidStatus.id);
                    }

                    await resourceTripRepository.updateEquipmentHeader(tx, equipmentHeaderId, {
                        bidId: bid.id,
                        ownershipType: targetEquipmentOwnership,
                        vendorId: equipments.vendorId || body.vendorId || null,
                        askingPrice: equipmentTotalAskingPrice,
                        createdAt: new Date(),
                    });
                } else {
                    if (existingEquipment?.bidId) {
                        await resourceTripRepository.cancelBid(tx, existingEquipment.bidId, cancelledBidStatus?.id);
                    }
                    await resourceTripRepository.updateEquipmentHeader(tx, equipmentHeaderId, {
                        bidId: null,
                        vendorId: equipments.vendorId || body.vendorId || null,
                        ownershipType: targetEquipmentOwnership,
                    });
                }
            }

            const allocationRemarks = isAlreadyAllocated ? "Trip allocation updated" : "Trip resources allocated";

            let transitionStatus = null;
            if (nextStatusId) {
                transitionStatus = await resolveNextTripStatusFromHandler({
                    tx,
                    currentStatus: trip.statusId,
                    nextStatusId,
                    preferredCodeValues: TRIP_TRANSITION_PREFERENCES.ALLOCATION,
                    clientId,
                    companyId,
                    actionLabel: "resource allocation",
                });
            }

            if (transitionStatus && transitionStatus.id !== trip.statusId) {
                await resourceTripRepository.updateTrip(tx, tripId, { statusId: transitionStatus.id });

                await trackTripStatusHistory(tx, {
                    trip,
                    statusId: transitionStatus.id,
                    statusValue: transitionStatus.codeValue,
                    remarks: allocationRemarks,
                    createdBy: allocatedBy,
                    createdById: allocatedById,
                    createdByRole: allocatedByRole,
                    clientId,
                    companyId,
                });
            }

            return {
                message: isAlreadyAllocated ? "Allocation updated successfully" : "Resources allocated successfully",
                data: { tripId, status: transitionStatus?.codeValue || trip.status?.codeValue || null },
            };
        });
};

const releaseTrip = async ({ tripId, clientId, companyId, updateBy, updateById, updateByRole, nextStatusId }) => {
    if (!tripId) throw AppError.badRequest("Trip ID is required");

    return resourceTripRepository.withTransaction(async (tx) => {
        const trip = await resourceTripRepository.findTripForRelease(tx, tripId, { clientId });
        if (!trip) throw AppError.notFound("Trip not found");
        if (trip.isCancelled) {
            throw AppError.unprocessable("Cancelled trip cannot be released.");
        }

        if (!trip.ownershipType) {
            throw AppError.unprocessable("Trip cannot be released - Resource not allocated. Please allocate resources first.");
        }

        const errors = [];

        if (trip.ownershipType === RESOURCE_OWNERSHIP.OWN && !trip.tripSheetId) {
            errors.push("Vehicle - TripSheet not linked for Own trip");
        }

        if (trip.ownershipType === RESOURCE_OWNERSHIP.DEDICATED && !trip.vendorId) {
            errors.push("Vehicle - Vendor not assigned for Dedicated trip");
        }

        if (trip.ownershipType === RESOURCE_OWNERSHIP.MARKET || trip.ownershipType === RESOURCE_OWNERSHIP.CONTRACTED) {
            if (!trip.driverName) errors.push("Vehicle - Driver name missing");
            if (!trip.vehicleNumber) errors.push("Vehicle - Vehicle number missing");
        }

        if (trip.tripHandlers.length > 0) {
            const handlerOwnership = trip.tripHandlers[0]?.ownershipType;
            const isBidding = handlerOwnership === RESOURCE_OWNERSHIP.MARKET || handlerOwnership === RESOURCE_OWNERSHIP.CONTRACTED;
            const handlerDetails = trip.tripHandlers.flatMap((handler) => handler.details);

            for (const detail of handlerDetails) {
                if (isBidding) {
                    if (!detail.selectedBidSupplierId) {
                        errors.push(`Handler detail (${detail.id}) - Vendor not selected yet`);
                        continue;
                    }

                    const selectedInfo = detail.handlerInfo.filter(
                        (info) => info.bidSupplierId === detail.selectedBidSupplierId,
                    );

                    if (!selectedInfo.length) {
                        errors.push(`Handler detail (${detail.id}) - Handler info missing`);
                    } else if (selectedInfo.some((handler) => !handler.employeeName || !handler.employeeContact)) {
                        errors.push(`Handler detail (${detail.id}) - Handler name or contact missing`);
                    }
                } else if (!detail.handlerInfo.length) {
                    errors.push(`Handler detail (${detail.id}) - Handler info missing`);
                } else if (detail.handlerInfo.some((handler) => !handler.employeeName || !handler.employeeContact)) {
                    errors.push(`Handler detail (${detail.id}) - Handler name or contact missing`);
                }
            }
        }

        if (trip.tripEquipments.length > 0) {
            const equipmentOwnership = trip.tripEquipments[0]?.ownershipType;
            const isBidding = equipmentOwnership === RESOURCE_OWNERSHIP.MARKET || equipmentOwnership === RESOURCE_OWNERSHIP.CONTRACTED;
            const equipmentDetails = trip.tripEquipments.flatMap((equipment) => equipment.details);

            for (const detail of equipmentDetails) {
                if (isBidding) {
                    if (!detail.selectedBidSupplierId) {
                        errors.push(`Equipment detail (${detail.id}) - Vendor not selected yet`);
                        continue;
                    }

                    const selectedInfo = detail.equipmentInfo.filter(
                        (info) => info.bidSupplierId === detail.selectedBidSupplierId,
                    );

                    if (!selectedInfo.length) {
                        errors.push(`Equipment detail (${detail.id}) - Equipment info missing`);
                    } else if (selectedInfo.some((equipment) => !equipment.operatorName || !equipment.operatorContact || !equipment.equipmentSrNo)) {
                        errors.push(`Equipment detail (${detail.id}) - Equipment operator info incomplete`);
                    }
                } else if (!detail.equipmentInfo.length) {
                    errors.push(`Equipment detail (${detail.id}) - Equipment info missing`);
                } else if (detail.equipmentInfo.some((equipment) => !equipment.operatorName || !equipment.operatorContact || !equipment.equipmentSrNo)) {
                    errors.push(`Equipment detail (${detail.id}) - Equipment operator info incomplete`);
                }
            }
        }

        if (errors.length) {
            throw AppError.unprocessable(`Trip cannot be released:\n${errors.join("\n")}`);
        }

        const executeStatus = await resolveNextTripStatusFromHandler({
            tx,
            currentStatus: trip.statusId,
            nextStatusId,
            preferredCodeValues: TRIP_TRANSITION_PREFERENCES.RELEASE,
            clientId,
            companyId,
            actionLabel: "trip release",
        });

        const budgetMatrix = await assignTripAdvanceBudget(tx, {
            trip,
            routeSegment: trip.routeSegment,
            vehicleId: trip.vehicleId,
            vehicleTypeId: trip.vehicleTypeId,
            clientId,
            companyId,
            createdBy: updateBy,
            createdById: updateById,
            createdByRole: updateByRole,
        });

        await resourceTripRepository.updateTrip(tx, tripId, {
            statusId: executeStatus.id,
            ...(budgetMatrix?.id ? { advanceBudgetMatrixId: budgetMatrix.id } : {}),
        });

        if (trip.ownershipType === RESOURCE_OWNERSHIP.OWN && trip.vehicleNumber) {
            await commonUtility.updateGPSCurrentTripStatus(tx, trip.vehicleNumber, {
                id: tripId,
                tripNumber: trip.tripNumber || null,
                tripSheetNumber: trip.tripSheet?.tripSheetNumber || null,
                source: trip.source || null,
                destination: trip.destination || null,
                statusValue: executeStatus.codeValue,
                driverName: trip.driverName || null,
                driverContact: trip.driverContact || null,
            });
        }

        await trackTripStatusHistory(tx, {
            trip,
            statusId: executeStatus.id,
            statusValue: executeStatus.codeValue,
            remarks: "Trip released successfully",
            currentLocation: trip.destination,
            createdBy: updateBy,
            createdById: updateById,
            createdByRole: updateByRole,
            clientId,
            companyId,
        });

        return {
            message: "Trip released successfully",
            data: { tripId, status: executeStatus.codeValue },
        };
    });
};

const addTripEvent = async ({
    tripId,
    eventId,
    eventName: inputEventName,
    eventCode: inputEventCode,
    sbEventId,
    subEventId,
    eventDate,
    remark,
    clientId,
    companyId,
    createdBy,
    createdById,
    createdByRole,
}) => {
    const effectiveSbEventId = sbEventId || subEventId || null;

    return prisma.$transaction(async (tx) => {
        if (!eventId && !effectiveSbEventId && !inputEventName) {
            throw AppError.badRequest("eventId, eventName, or subEventId/sbEventId is required");
        }

        const trip = await tx.OPS_PE_TRIP_HEADER.findFirst({
            where: {
                id: tripId,
                ...getTripScopedWhere({ clientId, companyId }),
            },
            select: { id: true, statusId: true, isCancelled: true, tripNumber: true, source: true, destination: true, companyId: true, vehicleId: true, vehicleNumber: true },
        });

        if (!trip) throw AppError.notFound("Trip not found");
        if (trip.isCancelled) {
            throw AppError.unprocessable("Cancelled trip cannot be updated.");
        }

        let createdEventRecord = null;
        let createdSubEventRecord = null;

        // 1. Process SubEvent if provided
        if (effectiveSbEventId) {
            const prerequisites = await tx.MST_GBL_Sub_Event_Prerequisite.findMany({
                where: { subEventId: effectiveSbEventId },
                include: {
                    prerequisite: {
                        select: { id: true, subEventCode: true }
                    }
                }
            });

            if (prerequisites.length > 0) {
                const requiredPrereqIds = prerequisites.map(p => p.prerequisiteId);
                const completedSubEvents = await tx.OPS_PE_TRIP_Sub_Event.findMany({
                    where: {
                        tripId,
                        sbEventId: { in: requiredPrereqIds }
                    },
                    select: { sbEventId: true }
                });

                const completedIds = new Set(completedSubEvents.map(e => e.sbEventId));
                const missingPrereqs = prerequisites.filter(p => !completedIds.has(p.prerequisiteId));

                if (missingPrereqs.length > 0) {
                    const missingNames = missingPrereqs.map(p => p.prerequisite?.subEventCode || p.prerequisiteId).join(", ");
                    throw AppError.unprocessable(`Prerequisite sub-event(s) [${missingNames}] must be completed first for this trip.`);
                }
            }

            const subEvent = await tx.MST_GBL_Sub_Event.findUnique({
                where: { id: effectiveSbEventId },
                select: {
                    id: true,
                    subEventCode: true,
                    subEventNameId: true,
                    eventId: true,
                    subEventName: { select: { codeValue: true } },
                },
            });

            if (!subEvent) throw AppError.notFound("SubEvent not found");

            const subEventNameValue = subEvent.subEventName?.codeValue || subEvent.subEventCode || "";

            createdSubEventRecord = await tx.OPS_PE_TRIP_Sub_Event.create({
                data: {
                    tripId,
                    sbEventId: effectiveSbEventId,
                    eventId: eventId || subEvent.eventId || null,
                    subEventCode: subEvent.subEventCode,
                    tripNumber: trip.tripNumber,
                    subEventName: subEventNameValue,
                    eventDate: new Date(eventDate),
                    remark: remark || null,
                    clientId,
                    createdBy,
                    createdById,
                    createdByRole,
                },
            });

            // Auto-resolve parent eventId if not explicitly provided
            if (!eventId && subEvent.eventId) {
                eventId = subEvent.eventId;
            }
        }

        // 2. Process Event if provided or resolved from subEvent or inputEventName
        if (eventId) {
            const prerequisites = await tx.MST_GBL_Event_Prerequisite.findMany({
                where: { eventId },
                include: {
                    prerequisite: {
                        select: { id: true, eventCode: true }
                    }
                }
            });

            if (prerequisites.length > 0) {
                const requiredPrereqIds = prerequisites.map(p => p.prerequisiteId);
                const completedEvents = await tx.OPS_PE_TRIP_Event.findMany({
                    where: {
                        tripId,
                        eventId: { in: requiredPrereqIds }
                    },
                    select: { eventId: true }
                });

                const completedIds = new Set(completedEvents.map(e => e.eventId));
                const missingPrereqs = prerequisites.filter(p => !completedIds.has(p.prerequisiteId));

                if (missingPrereqs.length > 0) {
                    const missingNames = missingPrereqs.map(p => p.prerequisite?.eventCode || p.prerequisiteId).join(", ");
                    throw AppError.unprocessable(`Prerequisite event(s) [${missingNames}] must be completed first for this trip.`);
                }
            }

            const event = await tx.MST_GBL_Event.findUnique({
                where: { id: eventId },
                select: {
                    id: true,
                    eventCode: true,
                    eventNameId: true,
                    eventName: { select: { codeValue: true } },
                },
            });

            if (!event && !inputEventName) throw AppError.notFound("Event not found");

            const eventNameValue = event ? (event.eventName?.codeValue || event.eventCode || "") : (inputEventName || "");
            const eventCodeValue = event ? event.eventCode : (inputEventCode || null);

            createdEventRecord = await createTripEventRecord(tx, {
                tripId,
                eventId,
                eventCode: eventCodeValue,
                tripNumber: trip.tripNumber,
                vehicleId: trip.vehicleId,
                vehicleNumber: trip.vehicleNumber,
                eventName: eventNameValue,
                eventDate: new Date(eventDate),
                remark: remark || null,
                clientId,
                companyId: companyId || trip.companyId || null,
                createdBy,
                createdById,
                createdByRole,
            });
        } else if (inputEventName) {
            createdEventRecord = await createTripEventRecord(tx, {
                tripId,
                eventId: null,
                eventCode: inputEventCode || null,
                tripNumber: trip.tripNumber,
                vehicleId: trip.vehicleId,
                vehicleNumber: trip.vehicleNumber,
                eventName: inputEventName,
                eventDate: new Date(eventDate),
                remark: remark || null,
                clientId,
                companyId: companyId || trip.companyId || null,
                createdBy,
                createdById,
                createdByRole,
            });
        }

        const isBoth = createdEventRecord && createdSubEventRecord;
        return {
            message: `Trip ${isBoth ? "event and sub-event" : createdSubEventRecord ? "sub-event" : "event"} added successfully`,
            data: isBoth
                ? { event: createdEventRecord, subEvent: createdSubEventRecord }
                : (createdSubEventRecord || createdEventRecord),
        };
    });
};

const createTranshipmentTrip = async (body) => {
    try {
        const {
            tripId,
            fromCity,
            toCity,
            km,
            vehicleId,
            driverId,
            reason = "Breakdown",
            transhipmentDateTime,
            remarks,
            remainingKm,
            shiftedGhus = [],
            routeSegment,
            clientId,
            companyId,
            branchId,
            createdBy,
            createdById,
            createdByRole,
        } = body;

        return await prisma.$transaction(async (tx) => {
            const sourceTrip = await tx.OPS_PE_TRIP_HEADER.findFirst({
                where: {
                    id: tripId,
                    ...getTripScopedWhere({ clientId, companyId }),
                },
                include: {
                    status: { select: { id: true, codeValue: true } },
                    vehicle: {
                        select: {
                            id: true,
                            vehicleNumber: true,
                            vehicleStatus: { select: { id: true, codeValue: true } }
                        }
                    },
                    driver: {
                        select: {
                            id: true,
                            name: true,
                            mobile: true,
                            code: true
                        }
                    },
                }
            });

            if (!sourceTrip) throw AppError.notFound("Source trip not found.");
            if (sourceTrip.isCancelled) throw AppError.unprocessable("Cancelled trip cannot undergo transhipment.");

            const newVehicle = await tx.MST_FLT_Vehicle.findFirst({
                where: {
                    id: vehicleId,
                    clientId,
                },
                include: {
                    vehicleType: { select: { id: true, vehicleType: true } },
                    vehicleStatus: { select: { id: true, codeValue: true } },
                }
            });

            if (!newVehicle) throw AppError.notFound("Vehicle not found.");

            let newDriver = null;
            if (driverId) {
                newDriver = await tx.MST_FLT_Driver.findFirst({
                    where: {
                        id: driverId,
                        clientId,
                    },
                    select: {
                        id: true,
                        name: true,
                        mobile: true,
                        code: true
                    }
                });
                if (!newDriver) throw AppError.notFound("Driver not found.");
            }

            const uniqueCnNumbers = [...new Set(shiftedGhus.map((g) => String(g.cnNumber).trim()))];
            const cns = await tx.OM_CN_Header.findMany({
                where: {
                    gcNumber: { in: uniqueCnNumbers },
                    clientId,
                },
                select: {
                    id: true,
                    gcNumber: true,
                    bookingId: true,
                    clientId: true,
                    companyId: true,
                    bookingBranchId: true,
                    servingBranchId: true,
                    deliveryBranchId: true,
                    totalWeight: true,
                    totalVolume: true,
                }
            });

            const foundCnNumbers = new Set(cns.map((c) => c.gcNumber));
            const missingCns = uniqueCnNumbers.filter((num) => !foundCnNumbers.has(num));
            if (missingCns.length > 0) {
                throw AppError.notFound(`Consignment(s) [${missingCns.join(", ")}] not found.`);
            }

            const cnMap = new Map(cns.map((c) => [c.gcNumber, c]));

            const resolvedCompanyId = companyId || sourceTrip.companyId;
            const resolvedBranchId = branchId || sourceTrip.branchId;

            const [createdStatus, prefixType] = await Promise.all([
                resolveInitialTripStatus({ tx, clientId, companyId: resolvedCompanyId }),
                tx.MST_GBL_GeneralCode.findFirst({
                    where: { codeType: "DocumentType", codeValue: "Trip" },
                }),
            ]);

            if (!prefixType) throw AppError.notFound("Prefix type for Trip not found.");

            let closedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: "TripStatus",
                    codeValue: { in: ["Closed", "Close"], mode: "insensitive" },
                    deleted: false,
                },
                select: { id: true, codeValue: true },
            });
            if (!closedStatus) {
                closedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                    where: {
                        codeType: "TripStatus",
                        codeValue: { in: ["Ended", "Completed"], mode: "insensitive" },
                        deleted: false,
                    },
                    select: { id: true, codeValue: true },
                });
            }
            if (!closedStatus) {
                throw AppError.notFound("'Closed' or 'Close' status not found under TripStatus.");
            }

            const newTripNumber = await commonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: resolvedBranchId,
                clientId,
                companyId: resolvedCompanyId,
                tx,
            });

            const resolvedRouteKm = km !== undefined && km !== null
                ? Number(km)
                : (remainingKm !== undefined && remainingKm !== null ? Number(remainingKm) : Number(sourceTrip.routeKm || 0));
            const eventDateTime = transhipmentDateTime ? new Date(transhipmentDateTime) : new Date();

            const totalShiftedWeight = cns.reduce((sum, c) => sum + (c.totalWeight || 0), 0);
            const totalShiftedVolume = cns.reduce((sum, c) => sum + (c.totalVolume || 0), 0);

            const newTrip = await tx.OPS_PE_TRIP_HEADER.create({
                data: {
                    tripNumber: newTripNumber,
                    source: fromCity,
                    destination: toCity,
                    routeName: `${fromCity} - ${toCity}`,
                    routeKm: resolvedRouteKm,
                    mode: sourceTrip.mode || "Road",
                    loadStatus: "LOADED",
                    legBehavior: sourceTrip.legBehavior || "Linehaul",
                    vehicleTypeId: newVehicle.vehicleTypeId || sourceTrip.vehicleTypeId,
                    vehicleId: newVehicle.id,
                    vehicleNumber: newVehicle.vehicleNumber || null,
                    driverId: newDriver ? newDriver.id : null,
                    driverName: newDriver ? newDriver.name : null,
                    driverContact: newDriver ? newDriver.mobile : null,
                    driverCode: newDriver ? newDriver.code : null,
                    ownershipType: newVehicle.ownershipType || sourceTrip.ownershipType || "Own",
                    customerId: sourceTrip.customerId || null,
                    customerName: sourceTrip.customerName || null,
                    branchId: resolvedBranchId,
                    companyId: resolvedCompanyId,
                    clientId,
                    statusId: createdStatus.id,
                    previousStatus: createdStatus.codeValue,
                    startDate: null,
                    tripPlanStartDate: eventDateTime,
                    totalWeight: totalShiftedWeight,
                    totalVolume: totalShiftedVolume,
                    entrySource: "Transhipment",
                    createdBy,
                    createdById,
                    createdByRole,
                },
                include: tripInclude,
            });

            // Track status for new trip as Created
            await trackTripStatusHistory(tx, {
                trip: newTrip,
                statusId: createdStatus.id,
                statusValue: createdStatus.codeValue,
                remarks: `Transhipment trip created from Trip ${sourceTrip.tripNumber}`,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: resolvedCompanyId,
            });

            // Update source trip to Closed status
            await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: sourceTrip.id },
                data: {
                    status: { connect: { id: closedStatus.id } },
                    previousStatus: sourceTrip.status?.codeValue || null,
                    endDate: eventDateTime,
                },
            });

            await trackTripStatusHistory(tx, {
                trip: { ...sourceTrip, status: closedStatus },
                statusId: closedStatus.id,
                statusValue: closedStatus.codeValue,
                remarks: `Trip closed due to transhipment to Trip ${newTrip.tripNumber}`,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: resolvedCompanyId,
            });

            // Record event on source trip
            const transhipmentEvent = await tx.MST_GBL_Event.findFirst({
                where: {
                    OR: [
                        { eventCode: { equals: "TRANSHIPMENT", mode: "insensitive" } },
                        { eventName: { codeValue: { equals: "Transhipment", mode: "insensitive" } } },
                    ],
                },
                select: { id: true, eventCode: true },
            });

            const transhipmentEventName = "Transhipment";
            const eventRemark = `Goods shifted to Trip ${newTrip.tripNumber} (Vehicle: ${newVehicle.vehicleNumber}). Reason: ${reason || "Breakdown"}. ${remarks || ""}`.trim();

            const transhipmentEventRecord = await createTripEventRecord(tx, {
                tripId: sourceTrip.id,
                eventId: transhipmentEvent?.id || null,
                eventCode: "TRANSHIPMENT",
                tripNumber: sourceTrip.tripNumber,
                eventName: transhipmentEventName,
                eventDate: eventDateTime,
                remark: eventRemark,
                clientId,
                companyId: sourceTrip.companyId || companyId || null,
                createdBy,
                createdById,
                createdByRole,
            });

            // Handle Route Segments for Transhipment (move remaining segments to newTrip)
            if (Array.isArray(routeSegment) && routeSegment.length > 0) {
                const normalizedRouteSegment = normalizeRouteSegment(routeSegment);
                await syncRouteSegmentRows(tx, {
                    tripId: newTrip.id,
                    routeSegment: normalizedRouteSegment,
                    clientId,
                    companyId: resolvedCompanyId,
                    createdBy,
                    createdById,
                    createdByRole,
                });
            } else {
                const sourceSegments = await tx.OPS_PE_TRIP_Route_Segment.findMany({
                    where: { tripId: sourceTrip.id },
                    orderBy: { sequence: "asc" },
                });

                if (sourceSegments.length > 0) {
                    const fromCityNorm = String(fromCity || "").trim().toLowerCase();

                    const matchFromIdx = fromCityNorm
                        ? sourceSegments.findIndex((seg) => {
                            const loc = String(seg.location || "").trim().toLowerCase();
                            return loc && (loc === fromCityNorm || loc.includes(fromCityNorm) || fromCityNorm.includes(loc));
                        })
                        : -1;

                    let lastDepartedIdx = -1;
                    sourceSegments.forEach((seg, idx) => {
                        if (seg.vehicleDepartedAt) lastDepartedIdx = idx;
                    });

                    let splitIdx = 0;
                    if (matchFromIdx !== -1) {
                        splitIdx = matchFromIdx;
                    } else if (lastDepartedIdx !== -1) {
                        splitIdx = lastDepartedIdx + 1;
                    }

                    const rawRemaining = sourceSegments.slice(splitIdx);
                    const remainingToMove = rawRemaining.length > 0 ? rawRemaining : sourceSegments;

                    const newSegmentsData = [];
                    const firstRemainingLoc = String(remainingToMove[0]?.location || "").trim().toLowerCase();
                    const needsFromCityOrigin = !firstRemainingLoc || (firstRemainingLoc !== fromCityNorm && !firstRemainingLoc.includes(fromCityNorm) && !fromCityNorm.includes(firstRemainingLoc));

                    if (needsFromCityOrigin) {
                        newSegmentsData.push({
                            location: fromCity,
                            branchId: resolvedBranchId,
                            distance: 0,
                            duration: 0,
                            pickupWeight: totalShiftedWeight,
                            deliveryWeight: 0,
                            balanceWeight: totalShiftedWeight,
                            loadCns: uniqueCnNumbers,
                            unloadCns: [],
                        });
                    }

                    const assignedUnloads = new Set();
                    for (const [idx, seg] of remainingToMove.entries()) {
                        const isFirst = (newSegmentsData.length === 0 && idx === 0);
                        const isLast = (idx === remainingToMove.length - 1);

                        const segUnloads = parseCnList(seg.unloadCns);
                        const shiftedUnloads = segUnloads.filter((c) => uniqueCnNumbers.includes(c));
                        shiftedUnloads.forEach((c) => assignedUnloads.add(c));
                        let finalUnloads = shiftedUnloads;
                        if (isLast) {
                            const remainingUnassigned = uniqueCnNumbers.filter((c) => !assignedUnloads.has(c));
                            finalUnloads = [...new Set([...shiftedUnloads, ...remainingUnassigned])];
                        }

                        let finalLoads = parseCnList(seg.loadCns).filter((c) => uniqueCnNumbers.includes(c));
                        if (isFirst) {
                            finalLoads = [...new Set([...finalLoads, ...uniqueCnNumbers])];
                        }

                        newSegmentsData.push({
                            location: seg.location,
                            branchId: seg.branchId,
                            lat: seg.lat,
                            lng: seg.lng,
                            pickupWeight: isFirst ? totalShiftedWeight : (seg.pickupWeight || 0),
                            deliveryWeight: seg.deliveryWeight || 0,
                            balanceWeight: seg.balanceWeight || 0,
                            distance: seg.distance || 0,
                            duration: seg.duration || 0,
                            loadCns: finalLoads,
                            unloadCns: finalUnloads,
                        });
                    }

                    const transhipmentSeg = matchFromIdx !== -1
                        ? sourceSegments[matchFromIdx]
                        : (lastDepartedIdx !== -1 ? sourceSegments[lastDepartedIdx] : sourceSegments[0]);

                    if (transhipmentSeg) {
                        await tx.OPS_PE_TRIP_Route_Segment.deleteMany({
                            where: {
                                tripId: sourceTrip.id,
                                sequence: { gt: transhipmentSeg.sequence },
                            },
                        });

                        await tx.OPS_PE_TRIP_Route_Segment.update({
                            where: { id: transhipmentSeg.id },
                            data: {
                                lastEventType: "TRANSHIPMENT",
                                lastEventAt: eventDateTime,
                                remarks: eventRemark,
                                updateBy: createdBy,
                                updateAt: new Date(),
                            },
                        });
                    }

                    await syncRouteSegmentRows(tx, {
                        tripId: newTrip.id,
                        routeSegment: newSegmentsData,
                        clientId,
                        companyId: resolvedCompanyId,
                        createdBy,
                        createdById,
                        createdByRole,
                    });
                } else {
                    const defaultSegments = [
                        {
                            location: fromCity,
                            branchId: resolvedBranchId,
                            loadCns: uniqueCnNumbers,
                            unloadCns: [],
                            pickupWeight: totalShiftedWeight,
                            deliveryWeight: 0,
                            balanceWeight: totalShiftedWeight,
                            distance: 0,
                            duration: 0,
                        },
                        {
                            location: toCity,
                            branchId: null,
                            loadCns: [],
                            unloadCns: uniqueCnNumbers,
                            pickupWeight: 0,
                            deliveryWeight: totalShiftedWeight,
                            balanceWeight: 0,
                            distance: resolvedRouteKm,
                            duration: 0,
                        },
                    ];

                    await syncRouteSegmentRows(tx, {
                        tripId: newTrip.id,
                        routeSegment: defaultSegments,
                        clientId,
                        companyId: resolvedCompanyId,
                        createdBy,
                        createdById,
                        createdByRole,
                    });
                }
            }

            await commonUtility.tripTracking({
                tripId: sourceTrip.id,
                tripNumber: sourceTrip.tripNumber,
                recordType: "EVENT",
                recordValue: "TRANSHIPMENT",
                eventId: transhipmentEventRecord?.id || null,
                status: "Transhipped",
                source: sourceTrip.source,
                destination: sourceTrip.destination,
                currentLocation: fromCity,
                remarks: eventRemark,
                createdBy,
                createdById,
                createdByRole,
                clientId,
                companyId: resolvedCompanyId,
                tx,
            });

            // Vehicle status updates
            // 1. New vehicle -> In Trip
            // Vehicle status updates
            // 1. New vehicle -> Scheduled (since new trip is Created)
            const scheduledVehicleStatus = await tripSheetRepository.findScheduledVehicleStatus(tx)
                || await tripSheetRepository.findAvailableVehicleStatus(tx);
            if (scheduledVehicleStatus) {
                await tx.MST_FLT_Vehicle.update({
                    where: { id: newVehicle.id },
                    data: { vehicleStatusId: scheduledVehicleStatus.id },
                });
            }
            await commonUtility.logVehicleEvent(tx, {
                vehicleId: newVehicle.id,
                oldStatus: newVehicle.vehicleStatus?.codeValue || "Available",
                newStatus: scheduledVehicleStatus?.codeValue || "Scheduled",
                remarks: `Trip ${newTrip.tripNumber} (Created) allocated via transhipment from Trip ${sourceTrip.tripNumber}`,
                createdBy,
                tripId: newTrip.id,
                documentType: "Trip",
                documentNumber: newTrip.tripNumber,
            });

            // 2. Source vehicle -> Breakdown if reason is breakdown, else Available
            if (sourceTrip.vehicleId) {
                if (String(reason).toLowerCase().includes("breakdown")) {
                    const breakdownStatus = await tx.MST_GBL_GeneralCode.findFirst({
                        where: {
                            codeType: "VehicleStatus",
                            codeValue: { in: ["Breakdown", "Maintenance", "Under Maintenance", "DNA"] },
                            isActive: true,
                        },
                        select: { id: true, codeValue: true }
                    });

                    if (breakdownStatus) {
                        await tx.MST_FLT_Vehicle.update({
                            where: { id: sourceTrip.vehicleId },
                            data: { vehicleStatusId: breakdownStatus.id }
                        });
                        await commonUtility.logVehicleEvent(tx, {
                            vehicleId: sourceTrip.vehicleId,
                            oldStatus: sourceTrip.vehicle?.vehicleStatus?.codeValue || "In Trip",
                            newStatus: breakdownStatus.codeValue,
                            remarks: `Vehicle breakdown on Trip ${sourceTrip.tripNumber}. Transhipped to ${newTrip.tripNumber}. ${remarks || ""}`.trim(),
                            createdBy,
                            tripId: sourceTrip.id,
                            documentType: "Trip",
                            documentNumber: sourceTrip.tripNumber,
                        });
                    }
                } else {
                    const availableVehicleStatus = await tripSheetRepository.findAvailableVehicleStatus(tx);
                    if (availableVehicleStatus) {
                        await tx.MST_FLT_Vehicle.update({
                            where: { id: sourceTrip.vehicleId },
                            data: { vehicleStatusId: availableVehicleStatus.id }
                        });
                        await commonUtility.logVehicleEvent(tx, {
                            vehicleId: sourceTrip.vehicleId,
                            oldStatus: sourceTrip.vehicle?.vehicleStatus?.codeValue || "In Trip",
                            newStatus: "Available",
                            remarks: `Trip ${sourceTrip.tripNumber} closed via transhipment to Trip ${newTrip.tripNumber}`,
                            createdBy,
                            tripId: sourceTrip.id,
                            documentType: "Trip",
                            documentNumber: sourceTrip.tripNumber,
                        });
                    }
                }

                if (sourceTrip.vehicle?.vehicleNumber) {
                    await commonUtility.updateGPSCurrentTripStatus(tx, sourceTrip.vehicle.vehicleNumber, {
                        id: sourceTrip.id,
                        tripNumber: sourceTrip.tripNumber,
                        tripSheetNumber: null,
                        tripSource: sourceTrip.source,
                        tripDest: sourceTrip.destination,
                        tripStatus: closedStatus.codeValue,
                        driverName: sourceTrip.driverName,
                        driverContact: sourceTrip.driverContact,
                    });
                }
            }

            // CN and Package (GHU) tracking
            const trackingRemarks = `Transhipped from Trip ${sourceTrip.tripNumber} to Trip ${newTrip.tripNumber} (${newVehicle.vehicleNumber}). ${remarks || ""}`.trim();

            for (const cnNumber of uniqueCnNumbers) {
                const cn = cnMap.get(cnNumber);
                await commonUtility.CNTracking({
                    cnNumber,
                    status: "Transhipped",
                    fromBranchId: resolvedBranchId || cn.servingBranchId || cn.bookingBranchId,
                    toBranchId: cn.deliveryBranchId || resolvedBranchId || cn.servingBranchId,
                    createdBy,
                    createdById,
                    createdByRole,
                    remarks: trackingRemarks,
                    gcId: cn.id,
                    bookingId: cn.bookingId,
                    tripId: newTrip.id,
                    clientId,
                    companyId: resolvedCompanyId,
                    tx,
                });
            }

            for (const ghu of shiftedGhus) {
                const cn = cnMap.get(String(ghu.cnNumber).trim());
                await commonUtility.packageTracking({
                    packageNumber: String(ghu.ghuSl).trim(),
                    status: "Transhipped",
                    fromBranchId: resolvedBranchId || cn.servingBranchId || cn.bookingBranchId,
                    toBranchId: cn.deliveryBranchId || resolvedBranchId || cn.servingBranchId,
                    createdBy,
                    createdById,
                    createdByRole,
                    remarks: `GHU ${ghu.ghuSl}${ghu.ghuName ? ` (${ghu.ghuName})` : ""} transhipped to Trip ${newTrip.tripNumber} (${newVehicle.vehicleNumber}). ${remarks || ""}`.trim(),
                    bookingId: cn.bookingId,
                    gcId: cn.id,
                    tripId: newTrip.id,
                    clientId,
                    companyId: resolvedCompanyId,
                    tx,
                });
            }

            // Reassign booking jobs from source trip to new trip for the shifted CNs
            await tx.OPS_BR_Job.updateMany({
                where: {
                    tripId: sourceTrip.id,
                    gcId: { in: cns.map((c) => c.id) },
                },
                data: {
                    tripId: newTrip.id,
                },
            });

            const finalNewTrip = await tx.OPS_PE_TRIP_HEADER.findUnique({
                where: { id: newTrip.id },
                include: tripInclude,
            });

            return {
                message: "Transhipment trip created successfully",
                data: {
                    transhipmentTrip: await mapTripResponse(finalNewTrip || newTrip),
                    sourceTrip: {
                        id: sourceTrip.id,
                        tripNumber: sourceTrip.tripNumber,
                        vehicleNumber: sourceTrip.vehicle?.vehicleNumber || sourceTrip.vehicleNumber,
                        status: closedStatus.codeValue,
                        endDate: eventDateTime,
                        remainingKm: remainingKm !== undefined && remainingKm !== null ? Number(remainingKm) : null,
                        lastEvent: transhipmentEventName,
                        lastEventCode: "TRANSHIPMENT",
                    },
                    shiftedGhusCount: shiftedGhus.length,
                    shiftedCnsCount: uniqueCnNumbers.length,
                    reason,
                    transhipmentDateTime: eventDateTime,
                },
            };
        }, DEFAULT_TX_OPTIONS);
    } catch (error) {
        throw commonErrorHandler(error, "Trip", "CreateTranshipmentTrip");
    }
};

const buildTripSearchSummary = async (where = {}) => {
    const statusSummary = await buildTripStatusSummary(where);
    const totalCount = statusSummary?.total ?? 0;
    const summary = {
        count: totalCount,
        total: totalCount,
        totalCount: totalCount,
    };
    if (Array.isArray(statusSummary?.byStatus)) {
        for (const item of statusSummary.byStatus) {
            if (item.statusName) {
                const cleanName = item.statusName.trim();
                const pascalName = cleanName
                    .split(/[\s_-]+/)
                    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
                    .join('');
                if (pascalName) {
                    summary[`total${pascalName}`] = item.count;
                }
            }
        }
    }
    return summary;
};

const buildTripStatusSummary = async (where = {}) => {
    return statusSummaryHelper.buildStatusSummary({
        model: 'OPS_PE_TRIP_HEADER',
        statusField: 'statusId',
        statusRelations: ['status', 'isCancelled'],
        where,
        moduleName: 'OPS_PE_TRIP_HEADER',
    });
};

const uploadTripDocuments = async ({
    tripId,
    documentType,
    documents,
    documentsMeta = [],
    files = [],
    clientId,
    createdBy,
    createdById,
    createdByRole,
    companyId,
}) => {
    if (!tripId || String(tripId).trim() === "") {
        throw AppError.badRequest("tripId is required");
    }

    const trip = await tripRepository.findTripSummary(prisma, tripId, {
        ...(clientId ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
    });

    if (!trip) {
        throw AppError.notFound("Trip not found");
    }

    let metaList = Array.isArray(documentsMeta) ? [...documentsMeta] : [];

    if (metaList.length === 0 && Array.isArray(documents) && documents.length > 0) {
        metaList = documents.map((d) => ({
            ...d,
            uniqueId: d.uniqueId || d.id,
        }));
    }

    metaList = metaList.map((m) => ({
        ...m,
        uniqueId: m.uniqueId || m.id,
        documentType: m.documentType || documentType || "Trip",
    }));

    const docsToInsert = [];

    if (Array.isArray(files) && files.length > 0) {
        const renamedFiles = files.map((file, idx) => {
            const meta = metaList[idx] || {};
            const key = meta.uniqueId || meta.id;
            if (!key) return file;
            if (file.originalname && file.originalname.startsWith(`${key}_`)) return file;
            return { ...file, originalname: `${key}_${file.originalname}` };
        });

        const uploadedResult = await commonUtility.uploadDocuments(
            metaList,
            renamedFiles,
            {
                clientId: trip.clientId || clientId,
                createdBy,
                createdById,
                createdByRole,
                companyId,
            },
            "Trip"
        );

        const uploadedAttachments = uploadedResult?.attachments?.create || [];
        uploadedAttachments.forEach((doc) => {
            docsToInsert.push({
                ...doc,
                tripId,
            });
        });
    }

    if (Array.isArray(documents)) {
        for (const doc of documents) {
            if (doc.attachmentUrl && !docsToInsert.some((d) => d.attachmentUrl === doc.attachmentUrl)) {
                docsToInsert.push({
                    moduleName: "Trip",
                    documentType: doc.documentType || documentType || "Trip",
                    documentNumber: doc.documentNumber || null,
                    description: doc.description || null,
                    attachmentUrl: doc.attachmentUrl,
                    issueDate: doc.issueDate ? new Date(doc.issueDate) : null,
                    expiryDate: doc.expiryDate ? new Date(doc.expiryDate) : null,
                    clientId: trip.clientId || clientId,
                    createdBy,
                    createdById,
                    createdByRole,
                    tripId,
                });
            }
        }
    }

    if (docsToInsert.length === 0) {
        throw AppError.badRequest("No documents or files provided to upload");
    }

    const createdDocs = await tripRepository.createTripDocuments(docsToInsert);
    const mappedWithSignedUrl = await mapAttachmentsWithSignedUrl(createdDocs);
    const cleanedDocs = mappedWithSignedUrl.map((doc) => {
        const { attachmentUrl: _, ...rest } = doc;
        return rest;
    });

    return {
        message: "Trip documents uploaded successfully",
        tripId,
        count: cleanedDocs.length,
        data: cleanedDocs,
    };
};

module.exports = {
    allocateTrip,
    createTranshipmentTrip,
    fetchJobsForTrip,
    searchTrips,
    getTripById,
    updateTrip,
    recordRouteSegmentEvent,
    updateTripStartDate,
    updateTripEndDate,
    cancelTrip,
    allocateResources,
    releaseTrip,
    addTripEvent,
    assignTripAdvanceBudget,
    resolveBudgetMatrix,
    buildTripStatusSummary,
    buildTripSearchSummary,
    assertNoOpenTripInTripSheet,
    assertNoTripOverlap,
    CLOSED_TRIP_STATUS_VALUES,
    uploadTripDocuments,
};

