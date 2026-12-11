const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const prisma = require("../../../../shared/prisma/prisma");
const {
    normalizeInventoryToken,
    summarizeHubCnInvActiveState,
    filterCnGoodsByInventoryState,
    fetchTripHubTransactionSnapshots,
} = require("../../hub/hubMovement.helpers");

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

function mapToCreate(array, mapper) {
    if (!array || array.length === 0) {
        return { create: undefined };
    }

    return {
        create: array.map(mapper),
    };
}

function mapHandlerDetails(details = [], fallbackDate = new Date()) {
    const defaultDate = fallbackDate instanceof Date && !isNaN(fallbackDate.getTime()) ? fallbackDate : new Date();
    return mapToCreate(details, (detail) => {
        const fromDate = detail.timeFrom ? new Date(detail.timeFrom) : defaultDate;
        const toDate = detail.timeTo ? new Date(detail.timeTo) : (detail.timeFrom ? new Date(detail.timeFrom) : defaultDate);

        return {
            handlerCount: detail.handlerCount ? Number(detail.handlerCount) : 0,
            roleId: detail.roleId || null,
            location: detail.location || null,
            timeFrom: !isNaN(fromDate?.getTime()) ? fromDate : defaultDate,
            timeTo: !isNaN(toDate?.getTime()) ? toDate : defaultDate,
            askingPrice: detail.askingPrice ? Number(detail.askingPrice) : 0,
            ...(detail.handlerInfo?.length > 0 && {
                handlerInfo: {
                    create: detail.handlerInfo.map((info) => ({
                        employeeName: info.employeeName || "",
                        employeeContact: info.employeeContact || "",
                        empCode: info.empCode || "",
                        vendorEmployeeId: info.vendorEmployeeId || null,
                        employeeId: info.employeeId || null,
                    })),
                },
            }),
        };
    });
}

function mapEquipmentDetails(details = [], allocatedBy) {
    return mapToCreate(details, (detail) => ({
        quantity: detail.quantity ? Number(detail.quantity) : 0,
        location: detail.location || null,
        timeFrom: detail.timeFrom ? new Date(detail.timeFrom) : null,
        timeTo: detail.timeTo ? new Date(detail.timeTo) : null,
        askingPrice: detail.askingPrice ? Number(detail.askingPrice) : 0,
        createdBy: allocatedBy,
        equipmentId: detail.equipmentId || null,
        ...(detail.equipmentInfo?.length > 0 && {
            equipmentInfo: {
                create: detail.equipmentInfo.map((info) => ({
                    operatorName: info.operatorName || "",
                    operatorContact: info.operatorContact || "",
                    equipmentSrNo: info.equipmentSrNo || "",
                })),
            },
        }),
    }));
}

function mapLegBehaviorToArray(value) {
    if (Array.isArray(value)) {
        return value;
    }

    if (value === undefined || value === null || String(value).trim() === "") {
        return [];
    }

    return String(value)
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
}

function normalizeLocationText(value) {
    return String(value || "")
        .replace(/\([^)]*\)/g, "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "");
}

function normalizeLegBehavior(value) {
    const normalized = String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "");
    if (["PD", "PICKUPDELIVERY", "PICKUPANDDELIVERY"].includes(normalized)) return "PD";
    return normalized;
}

function formatMergedAddress({ address1, address2, city, state, postalCode }) {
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
}

function mapBranchLocation(branch) {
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
}

function mapShipPointLocation(shipPoint) {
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
}

function locationHasCoordinates(location) {
    return location?.latitude != null && location?.longitude != null;
}

function matchesBranchLocationText(value, branch) {
    const normalizedValue = normalizeLocationText(value);
    if (!normalizedValue || !branch) return false;

    return [branch.nameCode, branch.branchName, branch.branchCode]
        .some((item) => normalizeLocationText(item) === normalizedValue);
}

function matchesShipPointLocationText(value, shipPoint) {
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
}

function getJobSourceBranch(job) {
    return (
        job.goodsConsignment?.servingBranch
        || job.goodsConsignment?.bookingBranch
        || job.bookingRequest?.servingBranch
        || job.bookingRequest?.bookingBranch
        || job.branch
        || null
    );
}

function getJobSourceShipPoint(job) {
    return (
        job.goodsConsignment?.consignor
        || job.bookingRequest?.consignor
        || null
    );
}

function getJobDestinationBranch(job) {
    return (
        job.goodsConsignment?.deliveryBranch
        || job.bookingRequest?.deliveryBranch
        || null
    );
}

function getJobDestinationShipPoint(job) {
    return (
        job.goodsConsignment?.consignee
        || job.bookingRequest?.consignee
        || null
    );
}

function resolveJobEndpointLocation(job, endpoint, normalizedJobBehavior) {
    const textValue = endpoint === "source" ? job.from : job.to;
    const branch = endpoint === "source" ? getJobSourceBranch(job) : getJobDestinationBranch(job);
    const shipPoint = endpoint === "source" ? getJobSourceShipPoint(job) : getJobDestinationShipPoint(job);
    const branchLocation = mapBranchLocation(branch);
    const shipPointLocation = mapShipPointLocation(shipPoint);

    if (matchesShipPointLocationText(textValue, shipPoint)) return shipPointLocation;
    if (matchesBranchLocationText(textValue, branch)) return branchLocation;

    if (endpoint === "source" && ["PICKUP", "PD"].includes(normalizedJobBehavior)) {
        return shipPointLocation || branchLocation;
    }

    if (endpoint === "destination" && ["DELIVERY", "PD"].includes(normalizedJobBehavior)) {
        return shipPointLocation || branchLocation;
    }

    if (locationHasCoordinates(branchLocation)) return branchLocation;
    return shipPointLocation || branchLocation;
}

/**
 * Resolves the appropriate Goods Consignment (CN) for a given job.
 */
function resolveJobCn(job, { cnByIdMap, cnsByBookingMap, jobsByBookingMap } = {}) {
    const bookingCns = job.bookingRequestId ? (cnsByBookingMap?.get(job.bookingRequestId) || []) : [];
    const bookingJobsList = job.bookingRequestId ? (jobsByBookingMap?.get(job.bookingRequestId) || []) : [];
    const jobIndexInBooking = bookingJobsList.findIndex((j) => j.id === job.id);

    let resolvedCn = null;
    if (job.gcId) {
        resolvedCn = cnByIdMap?.get(job.gcId) || job.goodsConsignment || null;
    }
    if (!resolvedCn && job.goodsConsignment) {
        resolvedCn = job.goodsConsignment;
    }
    if (!resolvedCn && bookingCns.length > 0) {
        resolvedCn = (jobIndexInBooking >= 0 && bookingCns[jobIndexInBooking])
            ? bookingCns[jobIndexInBooking]
            : bookingCns[0];
    }

    return resolvedCn;
}

/**
 * Resolves job metric totals (weight, volume, packages, distance) and selectedSource
 * based on 2-stage rule: Confirmed CN -> CN data; Unconfirmed -> Max score between Booking & CN.
 */
function resolveJobMetricsAndSource(job, resolvedCn) {
    const cnStatus = String(resolvedCn?.gcStatus?.codeValue || "").trim().toLowerCase();
    const isCnConfirmed = Boolean(resolvedCn) && (cnStatus === "confirmed");

    let selectedSource = null;

    if (isCnConfirmed) {
        selectedSource = resolvedCn;
    } else if (job.bookingRequest && resolvedCn) {
        const bookingScore = (Number(job.bookingRequest.totalWeight) || Number(job.bookingRequest.loadWeight) || 0)
            + (Number(job.bookingRequest.totalVolume) || 0)
            + (Number(job.bookingRequest.totalPackages) || 0)
            + (Number(job.bookingRequest.totalDistance) || 0);

        const cnScore = (Number(resolvedCn.totalWeight) || Number(resolvedCn.loadWeight) || 0)
            + (Number(resolvedCn.totalVolume) || 0)
            + (Number(resolvedCn.totalPackages) || 0)
            + (Number(resolvedCn.totalDistance) || 0);

        selectedSource = cnScore >= bookingScore ? resolvedCn : job.bookingRequest;
    } else {
        selectedSource = resolvedCn || job.bookingRequest || job;
    }

    const totalWeight = selectedSource?.totalWeight ?? selectedSource?.loadWeight ?? job.goodsConsignment?.totalWeight ?? job.goodsConsignment?.loadWeight ?? job.bookingRequest?.totalWeight ?? job.bookingRequest?.loadWeight ?? job.totalWeight ?? 0;
    const totalVolume = selectedSource?.totalVolume ?? job.goodsConsignment?.totalVolume ?? job.bookingRequest?.totalVolume ?? job.totalVolume ?? 0;
    const totalPackages = selectedSource?.totalPackages ?? selectedSource?.totalPackage ?? job.goodsConsignment?.totalPackages ?? job.bookingRequest?.totalPackages ?? job.totalPackages ?? job.totalPackage ?? 0;
    const totalDistance = selectedSource?.totalDistance ?? job.goodsConsignment?.totalDistance ?? job.bookingRequest?.totalDistance ?? job.totalDistance ?? 0;

    return {
        selectedSource,
        totalWeight,
        totalVolume,
        totalPackages,
        totalPackage: totalPackages,
        totalDistance,
    };
}

/**
 * Formats job payload with resolved CN, metric fields, merged locations, consigneeName, etc.
 */
function mapJobResponsePayload(job, options = {}) {
    if (!job || typeof job !== "object" || Array.isArray(job)) {
        return job;
    }

    const { cnByIdMap, cnsByBookingMap, jobsByBookingMap, matchedLeg } = options;

    const normalizedJobBehavior = normalizeLegBehavior(job.legBehavior || job.jobType);
    const resolvedCn = resolveJobCn(job, { cnByIdMap, cnsByBookingMap, jobsByBookingMap });

    const cnId = job.gcId || resolvedCn?.id || job.goodsConsignment?.id || null;
    const cnNumber = resolvedCn?.gcNumber || (job.gcId ? cnByIdMap?.get(job.gcId)?.gcNumber : null) || null;
    const cnType = resolvedCn?.gcType?.codeValue ||
        job.goodsConsignment?.gcType?.codeValue ||
        job.bookingRequest?.gc?.gcType?.codeValue ||
        job.cnType || null;

    const cnTypeId = resolvedCn?.gcTypeId ||
        resolvedCn?.gcType?.id ||
        job.goodsConsignment?.gcTypeId ||
        job.goodsConsignment?.gcType?.id ||
        job.bookingRequest?.gc?.gcTypeId ||
        job.bookingRequest?.gc?.gcType?.id ||
        job.cnTypeId || null;

    const effectiveJobForLocation = { ...job, goodsConsignment: resolvedCn || job.goodsConsignment };
    const sourceLocation = resolveJobEndpointLocation(effectiveJobForLocation, "source", normalizedJobBehavior);
    const destinationLocation = resolveJobEndpointLocation(effectiveJobForLocation, "destination", normalizedJobBehavior);

    const metrics = resolveJobMetricsAndSource(job, resolvedCn);

    return {
        ...job,
        ...(matchedLeg && { matchedLeg }),
        consigneeName: resolvedCn?.consigneeName || job.goodsConsignment?.consigneeName || job.bookingRequest?.consigneeName || null,
        ageingDays: job.ageingDays ?? null,
        ageingDay: job.ageingDays ?? null,
        cnId,
        cnNumber,
        cnType,
        cnTypeId,
        gcType: cnType,
        gcTypeId: cnTypeId,
        depsCount: Number(resolvedCn?.depsCount ?? job.goodsConsignment?.depsCount ?? job.bookingRequest?.gc?.depsCount ?? 0),
        goodsConsignment: resolvedCn || job.goodsConsignment || null,
        expectedDeliveryDate: job.expectedDeliveryDate || resolvedCn?.edd || job.goodsConsignment?.edd || job.bookingRequest?.edd || null,
        ...metrics,
        sourceLocation,
        destinationLocation,
        sourceLatitude: sourceLocation?.latitude ?? null,
        sourceLongitude: sourceLocation?.longitude ?? null,
        destinationLatitude: destinationLocation?.latitude ?? null,
        destinationLongitude: destinationLocation?.longitude ?? null,
    };
}

function mapBookingJobLocation(job) {
    return mapJobResponsePayload(job);
}

const CN_HEADER_DETAILS_SELECT = {
    id: true,
    gcNumber: true,
    gcDate: true,
    totalPackages: true,
    totalWeight: true,
    loadWeight: true,
    loadWeightUom: true,
    totalVolume: true,
    totalDistance: true,
    customerName: true,
    consignorName: true,
    consigneeName: true,
    rdd: true,
    edd: true,
    depsCount: true,
    gcStatus: { select: { id: true, codeValue: true } },
    gcType: { select: { id: true, codeValue: true } },
    podStatusId: true,
    podStatus: { select: { id: true, codeValue: true, description: true } },
    attachments: true,
    bookingBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
    servingBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
    deliveryBranch: { select: { id: true, branchName: true, branchCode: true, nameCode: true } },
    shipmentDetails: {
        select: {
            id: true,
            gcId: true,
            ghuid: true,
            ghuName: true,
            ghuCode: true,
            ghuDescription: true,
            quantity: true,
            weight: true,
            totalWeight: true,
            totalVolume: true,
            totalPackages: true,
            weightUom: true,
            volumeUom: true,
            ghu: {
                select: {
                    id: true,
                    code: true,
                    nameCode: true,
                    description: true,
                    ghuCode: {
                        select: {
                            id: true,
                            itemName: true,
                            itemCode: true,
                            nameCode: true,
                        },
                    },
                },
            },
            serials: {
                orderBy: { serialNo: "asc" },
                select: {
                    id: true,
                    serialNo: true,
                    ghuid: true,
                },
            },
            labelSerials: {
                orderBy: { serialNo: "asc" },
                select: {
                    id: true,
                    serialNo: true,
                    ghuid: true,
                    depsCount: true,
                },
            },
        },
    },
    hub_CNInv: {
        orderBy: { createdAt: "desc" },
        select: {
            id: true,
            docNumber: true,
            gcId: true,
            branchId: true,
            status: true,
            receiptDate: true,
            receiveByDocNumber: true,
            totalPackages: true,
            totalWeight: true,
            totalVolume: true,
            createdAt: true,
            transactions: {
                select: {
                    packageNumber: true,
                    activityType: true,
                    scan: true,
                    weight: true,
                    volume: true,
                    bayNumberId: true,
                },
            },
        },
    },
};

function resolveSegmentCnActualState(found, { trip, segment, mode, tripTxSnapMap }) {
    if (!found || !segment) return null;

    const tripId = trip?.id || null;
    const tripNumber = trip?.tripNumber ? String(trip.tripNumber).trim() : null;
    const branchId = segment?.branchId || null;
    const docKey = normalizeInventoryToken(found.gcNumber);

    const getTx = (action, bId) => {
        if (!tripId || !docKey || !(tripTxSnapMap instanceof Map)) return null;
        if (bId) {
            const byBranch = tripTxSnapMap.get(`${tripId}::${action}::${docKey}::${bId}`);
            if (byBranch) return byBranch;
        }
        return tripTxSnapMap.get(`${tripId}::${action}::${docKey}`) || null;
    };

    const cnInvs = Array.isArray(found.hub_CNInv)
        ? found.hub_CNInv.filter((inv) => inv.gcId === found.id || normalizeInventoryToken(inv.docNumber) === docKey)
        : [];

    const findInvAtBranch = (bId, preferredStatus = "received") => {
        if (!bId) return null;
        return cnInvs.find((inv) => inv.branchId === bId && inv.status === preferredStatus)
            || cnInvs.find((inv) => inv.branchId === bId && inv.status !== "transferred")
            || null;
    };

    const invInTransitOnTrip = tripNumber
        ? cnInvs.find((inv) => inv.status === "in-transit" && inv.receiveByDocNumber === tripNumber)
        : null;

    const collectKnownShortageTokens = (state) => {
        const tokens = new Set();
        const cutoffMs = Number(state?.latestAt || 0);
        for (const inv of cnInvs) {
            // During LOAD on a trip, ignore downstream unload headers created at other branches for this same trip
            if (mode === "LOAD" && tripNumber && inv.receiveByDocNumber === tripNumber && branchId && inv.branchId !== branchId) {
                continue;
            }
            if (cutoffMs > 0) {
                const invTs = Math.max(
                    inv.receiptDate ? new Date(inv.receiptDate).getTime() : 0,
                    inv.createdAt ? new Date(inv.createdAt).getTime() : 0
                );
                // Allow a small tolerance only for the same branch record updated alongside the unload event
                const toleranceMs = inv.branchId === branchId ? 5000 : 0;
                if (invTs > cutoffMs + toleranceMs) {
                    continue;
                }
            }
            const snap = summarizeHubCnInvActiveState(inv);
            if (snap?.shortageTokenSet) {
                snap.shortageTokenSet.forEach((t) => tokens.add(t));
            }
        }
        return tokens;
    };

    const withKnownShortages = (state) => {
        if (!state) return null;
        const cnTotal = Number(found.totalPackages || 0);
        if (cnTotal > 0 && state.activePackageCount >= cnTotal) {
            return state;
        }
        const knownShortages = collectKnownShortageTokens(state);
        if (knownShortages.size === 0) return state;
        const mergedShortages = new Set(state.shortageTokenSet || []);
        knownShortages.forEach((t) => {
            if (!state.activeTokenSet?.has(t)) mergedShortages.add(t);
        });
        return { ...state, shortageTokenSet: mergedShortages };
    };

    if (mode === "LOAD") {
        const tripLoadTx = getTx("trip-load", branchId);
        if (tripLoadTx) return withKnownShortages(tripLoadTx);

        if (invInTransitOnTrip) {
            return withKnownShortages(summarizeHubCnInvActiveState(invInTransitOnTrip));
        }

        const invAtLoadBranch = findInvAtBranch(branchId, "received");
        if (invAtLoadBranch) {
            return summarizeHubCnInvActiveState(invAtLoadBranch);
        }
        return null;
    }

    // mode === "UNLOAD"
    const tripUnloadTx = getTx("trip-unload", branchId);
    if (tripUnloadTx) return withKnownShortages(tripUnloadTx);

    const tripLoadTxAnyBranch = getTx("trip-load", null);
    if (tripLoadTxAnyBranch) return withKnownShortages(tripLoadTxAnyBranch);

    if (invInTransitOnTrip) {
        return withKnownShortages(summarizeHubCnInvActiveState(invInTransitOnTrip));
    }

    const invReceivedForThisTrip = tripNumber
        ? cnInvs.find((inv) => inv.branchId === branchId && inv.status === "received" && inv.receiveByDocNumber === tripNumber)
        : null;
    if (invReceivedForThisTrip) {
        return summarizeHubCnInvActiveState(invReceivedForThisTrip);
    }

    // Planned unload before Load has executed: inspect the earlier Load segment's hub stock on this trip
    const segments = Array.isArray(trip?.routeSegment) ? trip.routeSegment : [];
    const loadSeg = segments.find((s) => {
        if (!s?.branchId) return false;
        const loadIds = parseCnList(s.loadCns).map(normalizeInventoryToken);
        return loadIds.includes(docKey) || (found.id && loadIds.includes(normalizeInventoryToken(found.id)));
    });
    if (loadSeg) {
        const invAtPlannedLoadBranch = findInvAtBranch(loadSeg.branchId, "received");
        if (invAtPlannedLoadBranch) {
            return summarizeHubCnInvActiveState(invAtPlannedLoadBranch);
        }
    }

    return null;
}

async function mapVehicleGps(vehicle, clientId, options = {}) {
    if (!vehicle || typeof vehicle !== "object") return vehicle;

    let gpsStatus = Array.isArray(vehicle.currentGPSStatus)
        ? vehicle.currentGPSStatus[0]
        : (vehicle.currentGPSStatus || null);

    if (!gpsStatus && options?.gpsMap) {
        gpsStatus = (vehicle.id && options.gpsMap.get(vehicle.id)) ||
            (vehicle.vehicleNumber && options.gpsMap.get(vehicle.vehicleNumber)) ||
            null;
    }

    if (!gpsStatus && !options?.isBatch && vehicle.currentGPSStatus === undefined && (vehicle.id || vehicle.vehicleNumber)) {
        const prisma = require("../../../../shared/prisma/prisma");
        gpsStatus = await prisma.GPS_Vehicle_Current_Status.findFirst({
            where: {
                OR: [
                    ...(vehicle.id ? [{ vehicleId: vehicle.id }] : []),
                    ...(vehicle.vehicleNumber ? [{ vehicleNumber: vehicle.vehicleNumber }] : []),
                ],
                ...(clientId ? { clientId: Number(clientId) } : {}),
            },
            select: {
                lat: true,
                lng: true,
                address: true,
            },
            orderBy: { updatedAt: "desc" },
        });
    }

    const lat = gpsStatus?.lat ?? null;
    const lng = gpsStatus?.lng ?? null;
    const address = gpsStatus?.address || vehicle.gpsLastLocation || null;

    return {
        ...vehicle,
        lat,
        long: lng,
        lng,
        address,
    };
}

const compareNatural = (a, b) => String(a || "").trim().localeCompare(
    String(b || "").trim(),
    undefined,
    { numeric: true, sensitivity: "base" }
);

const cleanTripDocuments = (docs) => {
    if (!Array.isArray(docs)) return docs;
    return docs.map((doc) => {
        if (!doc || typeof doc !== "object") return doc;
        const { attachmentUrl: _a, normalUrl: _n, ...rest } = doc;
        return rest;
    });
};

const resolveFinalizedBidPrice = (selectedBidSupplier, detailField = null, detailId = null) => {
    const responses = Array.isArray(selectedBidSupplier?.bidSupplierResponses)
        ? selectedBidSupplier.bidSupplierResponses
        : [];
    if (!responses.length) return null;

    const match = detailField && detailId
        ? responses.find((res) => res[detailField] === detailId)
        : (responses.find((res) => !res.tripHandlerDetailId && !res.tripEquipmentDetailId) || responses[0]);

    return match && match.price !== undefined && match.price !== null ? Number(match.price) : null;
};

const attachDetailFinalBidAmount = (headers, detailField) => {
    if (!Array.isArray(headers)) return headers;
    return headers.map((header) => ({
        ...header,
        details: Array.isArray(header.details)
            ? header.details.map((detail) => ({
                ...detail,
                finalBidAmount: resolveFinalizedBidPrice(detail.selectedBidSupplier, detailField, detail.id),
            }))
            : header.details,
    }));
};

async function mapTripResponse(trip, options = {}) {
    if (!trip || typeof trip !== "object" || Array.isArray(trip)) {
        return trip;
    }

    const mappedTrip = { ...trip };

    if (mappedTrip.vehicle && typeof mappedTrip.vehicle === "object") {
        mappedTrip.vehicle = await mapVehicleGps(mappedTrip.vehicle, mappedTrip.clientId, options);
    }

    if (mappedTrip.tripSheet?.vehicle && typeof mappedTrip.tripSheet.vehicle === "object") {
        mappedTrip.tripSheet.vehicle = await mapVehicleGps(mappedTrip.tripSheet.vehicle, mappedTrip.clientId, options);
    }

    if (Object.prototype.hasOwnProperty.call(mappedTrip, "legBehavior")) {
        mappedTrip.legBehavior = mapLegBehaviorToArray(mappedTrip.legBehavior);
    }

    if (Array.isArray(mappedTrip.bookingJobs)) {
        mappedTrip.bookingJobs = mappedTrip.bookingJobs.map(mapBookingJobLocation);
    }

    if (Array.isArray(mappedTrip.attachments)) {
        mappedTrip.attachments = cleanTripDocuments(await mapAttachmentsWithSignedUrl(mappedTrip.attachments));
    }
    if (Array.isArray(mappedTrip.documents)) {
        mappedTrip.documents = cleanTripDocuments(await mapAttachmentsWithSignedUrl(mappedTrip.documents));
    }

    if (Array.isArray(mappedTrip.tripEquipments) && mappedTrip.tripEquipments.length > 0) {
        let ghuMap = options.ghuMap;
        if (!ghuMap) {
            const prisma = require("../../../../shared/prisma/prisma");
            const allSrNos = new Set();
            mappedTrip.tripEquipments.forEach((eqHeader) => {
                if (Array.isArray(eqHeader.details)) {
                    eqHeader.details.forEach((dt) => {
                        if (Array.isArray(dt.equipmentInfo)) {
                            dt.equipmentInfo.forEach((info) => {
                                if (info.equipmentSrNo) allSrNos.add(info.equipmentSrNo);
                            });
                        }
                    });
                }
            });

            ghuMap = new Map();
            if (allSrNos.size > 0) {
                const srNosArray = Array.from(allSrNos);
                const ghuRecords = await prisma.MST_OPS_GHU.findMany({
                    where: {
                        OR: [
                            { code: { in: srNosArray } },
                            { id: { in: srNosArray } },
                        ],
                        deleted: false,
                    },
                    select: {
                        id: true,
                        code: true,
                        description: true,
                        ghuCode: { select: { id: true, itemName: true, itemCode: true } },
                    },
                });

                ghuRecords.forEach((ghu) => {
                    const name = ghu.ghuCode?.itemName || ghu.description || ghu.code;
                    if (ghu.code) ghuMap.set(ghu.code, name);
                    if (ghu.id) ghuMap.set(ghu.id, name);
                });
            }
        }

        mappedTrip.tripEquipments.forEach((eqHeader) => {
            if (Array.isArray(eqHeader.details)) {
                eqHeader.details.forEach((dt) => {
                    const fallbackName = dt.equipment?.itemName || dt.equipment?.itemCode || null;
                    if (Array.isArray(dt.equipmentInfo)) {
                        dt.equipmentInfo.forEach((info) => {
                            const name = ghuMap.get(info.equipmentSrNo) || fallbackName || info.equipmentSrNo;
                            info.equipmentName = name;
                            info.ghuName = name;
                        });
                    }
                });
            }
        });
    }

    if (Array.isArray(mappedTrip.routeSegment)) {
        let cnDetailsMap = options.cnDetailsMap;
        if (!cnDetailsMap) {
            const prisma = require("../../../../shared/prisma/prisma");
            const allCnIdentifiers = new Set();

            mappedTrip.routeSegment.forEach((segment) => {
                const loadList = parseCnList(segment.loadCns);
                const unloadList = parseCnList(segment.unloadCns);
                loadList.forEach((cn) => allCnIdentifiers.add(cn));
                unloadList.forEach((cn) => allCnIdentifiers.add(cn));
            });

            cnDetailsMap = new Map();
            if (allCnIdentifiers.size > 0) {
                const cns = await prisma.OM_CN_Header.findMany({
                    where: {
                        OR: [
                            { id: { in: Array.from(allCnIdentifiers) } },
                            { gcNumber: { in: Array.from(allCnIdentifiers) } },
                        ],
                        ...(mappedTrip.clientId ? { clientId: mappedTrip.clientId } : {}),
                    },
                    select: CN_HEADER_DETAILS_SELECT,
                });
                cns.forEach((c) => {
                    if (c.id) cnDetailsMap.set(c.id, c);
                    if (c.gcNumber) cnDetailsMap.set(c.gcNumber, c);
                });

                if (!options.labelSerialDepsMap) {
                    try {
                        const rawLabelDeps = await prisma.$queryRawUnsafe(`
                            SELECT ls.id, ls."serialNo", COALESCE(ls."depsCount", 0)::int AS "depsCount"
                            FROM "OM_CN_Goods_Label_Serial" ls
                            JOIN "OM_BR_Goods" g ON ls."shipmentDetailId" = g.id
                            WHERE g."gcId" = ANY($1::text[]) AND COALESCE(ls."depsCount", 0) > 0
                        `, Array.from(allCnIdentifiers));
                        options.labelSerialDepsMap = new Map();
                        if (Array.isArray(rawLabelDeps)) {
                            rawLabelDeps.forEach((r) => {
                                if (r.id) options.labelSerialDepsMap.set(r.id, Number(r.depsCount || 0));
                                if (r.serialNo) options.labelSerialDepsMap.set(String(r.serialNo).trim(), Number(r.depsCount || 0));
                            });
                        }
                    } catch {}
                }
            }
        }

        let tripTxSnapMap = options.tripTxSnapMap;
        if (!tripTxSnapMap && mappedTrip.id && !options.isBatch) {
            const docNumbers = Array.from(new Set(
                Array.from(cnDetailsMap.values())
                    .map((c) => c?.gcNumber)
                    .filter(Boolean)
            ));
            tripTxSnapMap = await fetchTripHubTransactionSnapshots(prisma, {
                tripIds: [mappedTrip.id],
                docNumbers,
            }).catch(() => new Map());
        }

        const mapCnDetailWithSerials = (identifier, segment, mode) => {
            const rawFound = cnDetailsMap.get(identifier);
            if (!rawFound) {
                return {
                    cnId: identifier && identifier.includes("-") && identifier.length > 20 ? identifier : null,
                    cnNumber: identifier,
                    totalPackages: 0,
                    totalWeight: 0,
                    totalVolume: 0,
                    depsCount: 0,
                    consignorName: null,
                    consigneeName: null,
                    gcStatus: null,
                    podStatusId: null,
                    podStatus: null,
                    podStatusValue: null,
                    podStatusName: null,
                    podStatusDetails: null,
                    attachments: [],
                    ghuName: null,
                    ghuCode: null,
                    ghuDetails: [],
                };
            }

            const actualState = resolveSegmentCnActualState(rawFound, {
                trip: mappedTrip,
                segment,
                mode,
                tripTxSnapMap,
            });
            const found = actualState ? filterCnGoodsByInventoryState(rawFound, actualState) : rawFound;

            const targetGcNumber = String(found.gcNumber || "").trim().toUpperCase();
            const shipmentDetailsList = Array.isArray(found.shipmentDetails) ? found.shipmentDetails : [];

            const ghuDetailsList = shipmentDetailsList.map((g, index) => {
                const ghuId = g.ghuid || g.ghu?.id || null;
                const ghuName = g.ghu?.ghuCode?.itemName || g.ghuDescription || g.ghuName || g.ghu?.description || g.ghu?.nameCode || null;
                const ghuCode = g.ghu?.code || g.ghuCode || null;
                const ghuDescription = g.ghuDescription || g.ghu?.description || null;
                const ghuNameCode = g.ghu?.nameCode || (ghuName && ghuCode ? `${ghuName} (${ghuCode})` : (ghuName || null));

                const ghuSerials = [];
                if (Array.isArray(g.serials)) {
                    g.serials.forEach((s) => {
                        if (!s || !s.serialNo) return;
                        const str = String(s.serialNo).trim();
                        if (!str) return;
                        if (str.includes("-") || str.includes("/")) {
                            const prefix = str.split(/[-/]/)[0].trim().toUpperCase();
                            if ((prefix.startsWith("CN") || prefix.startsWith("GC")) && prefix !== targetGcNumber) {
                                return;
                            }
                        }
                        ghuSerials.push(str);
                    });
                }

                if (ghuSerials.length === 0 && index === 0) {
                    const fallbackSerials = actualState?.activeTokenSet?.size > 0
                        ? Array.from(actualState.activeTokenSet)
                        : (Array.isArray(found.hub_CNInv)
                            ? found.hub_CNInv
                                .filter((inv) => inv.gcId === found.id && inv.status !== "transferred")
                                .flatMap((inv) => (Array.isArray(inv.transactions)
                                    ? inv.transactions
                                        .filter((t) => !["shortage", "excess"].includes(normalizeInventoryToken(t.activityType)))
                                        .map((t) => (t.packageNumber ? String(t.packageNumber).trim() : null))
                                    : []))
                                .filter(Boolean)
                            : []);
                    if (fallbackSerials.length > 0) {
                        ghuSerials.push(...fallbackSerials);
                    }
                }

                const ghuLabelSerials = [];
                const labelSerialDetails = [];
                if (Array.isArray(g.labelSerials)) {
                    g.labelSerials.forEach((s) => {
                        if (!s || !s.serialNo) return;
                        const str = String(s.serialNo).trim();
                        if (str) {
                            ghuLabelSerials.push(str);
                            const lsDepsCount = Number(s.depsCount ?? (options?.labelSerialDepsMap?.get(s.id) || options?.labelSerialDepsMap?.get(str) || 0));
                            labelSerialDetails.push({
                                id: s.id || null,
                                serialNo: str,
                                packageNumber: str,
                                depsCount: lsDepsCount,
                            });
                        }
                    });
                }

                const totalGhuLabelDeps = labelSerialDetails.reduce((sum, ls) => sum + (ls.depsCount || 0), 0);

                return {
                    ghuId,
                    ghuName,
                    ghuCode,
                    ghuDescription,
                    ghuNameCode,
                    depsCount: totalGhuLabelDeps > 0 ? totalGhuLabelDeps : Number(g.depsCount || 0),
                    quantity: g.quantity ?? null,
                    totalPackages: g.totalPackages ?? null,
                    weight: g.weight ?? null,
                    totalWeight: g.totalWeight ?? null,
                    totalVolume: g.totalVolume ?? null,
                    weightUom: g.weightUom || found.loadWeightUom || null,
                    volumeUom: g.volumeUom || null,
                    serials: Array.from(new Set(ghuSerials)).sort(compareNatural),
                    labelSerials: Array.from(new Set(ghuLabelSerials)).sort(compareNatural),
                    labelSerialDetails: labelSerialDetails.sort((a, b) => compareNatural(a.serialNo, b.serialNo)),
                };
            });

            ghuDetailsList.sort((a, b) => {
                const codeCmp = compareNatural(a.ghuCode || a.ghuName, b.ghuCode || b.ghuName);
                if (codeCmp !== 0) return codeCmp;
                const firstLabelA = a.labelSerials?.[0] || a.serials?.[0] || "";
                const firstLabelB = b.labelSerials?.[0] || b.serials?.[0] || "";
                return compareNatural(firstLabelA, firstLabelB);
            });

            if (ghuDetailsList.length === 0) {
                const hubSerials = actualState?.activeTokenSet?.size > 0
                    ? Array.from(actualState.activeTokenSet)
                    : (Array.isArray(found.hub_CNInv)
                        ? found.hub_CNInv
                            .filter((inv) => inv.gcId === found.id && inv.status !== "transferred")
                            .flatMap((inv) => (Array.isArray(inv.transactions)
                                ? inv.transactions
                                    .filter((t) => !["shortage", "excess"].includes(normalizeInventoryToken(t.activityType)))
                                    .map((t) => (t.packageNumber ? String(t.packageNumber).trim() : null))
                                : []))
                            .filter(Boolean)
                        : []);
                if (hubSerials.length > 0) {
                    ghuDetailsList.push({
                        ghuId: null,
                        ghuName: null,
                        ghuCode: null,
                        ghuDescription: null,
                        ghuNameCode: null,
                        quantity: actualState?.activePackageCount ?? hubSerials.length,
                        totalPackages: actualState?.activePackageCount ?? hubSerials.length,
                        weight: null,
                        totalWeight: actualState?.activeWeight ?? null,
                        totalVolume: actualState?.activeVolume ?? null,
                        weightUom: found.loadWeightUom || null,
                        volumeUom: null,
                        serials: Array.from(new Set(hubSerials)).sort(compareNatural),
                        labelSerials: [],
                    });
                }
            }

            const mainGhuName = ghuDetailsList[0]?.ghuName || found.shipmentDetails?.[0]?.ghuName || found.shipmentDetails?.[0]?.ghu?.ghuCode?.itemName || found.shipmentDetails?.[0]?.ghu?.description || null;
            const mainGhuCode = ghuDetailsList[0]?.ghuCode || found.shipmentDetails?.[0]?.ghuCode || found.shipmentDetails?.[0]?.ghu?.code || null;

            const podStatusValue = found.podStatus?.codeValue || null;
            const podStatusName = found.podStatus?.description || podStatusValue;
            const podStatusObj = found.podStatus ? {
                id: found.podStatus.id,
                codeValue: found.podStatus.codeValue,
                description: found.podStatus.description,
            } : null;

            return {
                cnId: found.id,
                cnNumber: found.gcNumber,
                depsCount: Number(found.depsCount || 0),
                totalPackages: found.totalPackages || 0,
                totalWeight: found.totalWeight ?? found.loadWeight ?? 0,
                weightUom: found.loadWeightUom || ghuDetailsList[0]?.weightUom || null,
                totalVolume: found.totalVolume || 0,
                consignorName: found.consignorName || null,
                consigneeName: found.consigneeName || null,
                gcStatus: found.gcStatus?.codeValue || null,
                podStatusId: found.podStatusId || null,
                podStatus: podStatusValue || podStatusObj,
                podStatusValue: podStatusValue,
                podStatusName: podStatusName,
                podStatusDetails: podStatusObj,
                attachments: found.attachments || [],
                ghuName: mainGhuName,
                ghuCode: mainGhuCode,
                ghuDetails: ghuDetailsList,
            };
        };

        mappedTrip.routeSegment = await Promise.all(
            mappedTrip.routeSegment.map(async (segment) => {
                const mappedSegment = { ...segment };

                const loadCnIdentifiers = parseCnList(segment.loadCns);
                const loadCnsDetails = loadCnIdentifiers.map((id) => mapCnDetailWithSerials(id, segment, "LOAD"));
                mappedSegment.loadCnsDetails = loadCnsDetails;
                mappedSegment.loadCns = loadCnsDetails;
                mappedSegment.totalLoadPackages = loadCnsDetails.reduce((sum, c) => sum + (c.totalPackages || 0), 0);
                mappedSegment.totalLoadWeight = loadCnsDetails.reduce((sum, c) => sum + (c.totalWeight || 0), 0);
                mappedSegment.totalLoadVolume = loadCnsDetails.reduce((sum, c) => sum + (c.totalVolume || 0), 0);
                mappedSegment.totalLoadDepsCount = loadCnsDetails.reduce((sum, c) => sum + (c.depsCount || 0), 0);

                const unloadCnIdentifiers = parseCnList(segment.unloadCns);
                const unloadCnsDetails = unloadCnIdentifiers.map((id) => mapCnDetailWithSerials(id, segment, "UNLOAD"));
                mappedSegment.unloadCnsDetails = unloadCnsDetails;
                mappedSegment.unloadCns = unloadCnsDetails;
                mappedSegment.totalUnloadPackages = unloadCnsDetails.reduce((sum, c) => sum + (c.totalPackages || 0), 0);
                mappedSegment.totalUnloadWeight = unloadCnsDetails.reduce((sum, c) => sum + (c.totalWeight || 0), 0);
                mappedSegment.totalUnloadVolume = unloadCnsDetails.reduce((sum, c) => sum + (c.totalVolume || 0), 0);
                mappedSegment.totalUnloadDepsCount = unloadCnsDetails.reduce((sum, c) => sum + (c.depsCount || 0), 0);

                const rawEvents = Array.isArray(mappedSegment.operationEvents)
                    ? mappedSegment.operationEvents
                    : Array.isArray(mappedSegment.events)
                    ? mappedSegment.events
                    : [];

                const mappedEvents = await Promise.all(
                    rawEvents.map(async (evt) => {
                        const mappedEvt = { ...evt };
                        if (Array.isArray(mappedEvt.podDocuments)) {
                            mappedEvt.podDocuments = await mapAttachmentsWithSignedUrl(mappedEvt.podDocuments);
                        }
                        return mappedEvt;
                    })
                );

                mappedSegment.operationEvents = mappedEvents;
                mappedSegment.events = mappedEvents;
                return mappedSegment;
            })
        );
    }

    if (Array.isArray(mappedTrip.routeSegmentEvents)) {
        mappedTrip.routeSegmentEvents = await Promise.all(
            mappedTrip.routeSegmentEvents.map(async (evt) => {
                const mappedEvt = { ...evt };
                if (Array.isArray(mappedEvt.podDocuments)) {
                    mappedEvt.podDocuments = await mapAttachmentsWithSignedUrl(mappedEvt.podDocuments);
                }
                return mappedEvt;
            })
        );
    }

    if (Array.isArray(mappedTrip.tripEvents)) {
        mappedTrip.tripEvents = mappedTrip.tripEvents.map((evt) => ({
            id: evt.id,
            tripId: evt.tripId,
            eventId: evt.eventId,
            eventCode: evt.eventCode || evt.event?.eventCode || null,
            eventName: evt.eventName || evt.event?.eventName?.codeValue || evt.event?.nameCode || null,
            eventDate: evt.eventDate,
            remark: evt.remark,
            createdBy: evt.createdBy || null,
            createdById: evt.createdById || null,
            createdByRole: evt.createdByRole || null,
            createdAt: evt.createdAt,
            event: evt.event || null,
        }));
    }

    if (Array.isArray(mappedTrip.tripSubEvents)) {
        mappedTrip.tripSubEvents = mappedTrip.tripSubEvents.map((se) => ({
            id: se.id,
            tripId: se.tripId,
            subEventId: se.sbEventId || se.id,
            sbEventId: se.sbEventId,
            subEventCode: se.subEventCode || se.sbEvent?.subEventCode || null,
            subEventName: se.subEventName || se.sbEvent?.subEventName?.codeValue || se.sbEvent?.nameCode || null,
            eventId: se.sbEvent?.eventId || se.sbEvent?.event?.id || se.eventId || null,
            eventCode: se.sbEvent?.event?.eventCode || null,
            eventName: se.sbEvent?.event?.eventName?.codeValue || se.sbEvent?.event?.nameCode || null,
            eventDate: se.eventDate,
            remark: se.remark,
            createdBy: se.createdBy || null,
            createdById: se.createdById || null,
            createdByRole: se.createdByRole || null,
            createdAt: se.createdAt,
            sbEvent: se.sbEvent || null,
        }));
    }

    if (Array.isArray(mappedTrip.tripEvents)) {
        mappedTrip.tripEvents = mappedTrip.tripEvents.map((evt) => {
            const matchingSubEvents = Array.isArray(mappedTrip.tripSubEvents)
                ? mappedTrip.tripSubEvents.filter((se) => (se.eventId && se.eventId === evt.eventId) || (se.sbEvent && se.sbEvent.eventId === evt.eventId))
                : [];

            const effectiveSubEvents = matchingSubEvents.length > 0 ? matchingSubEvents : [{
                id: evt.id,
                tripId: evt.tripId,
                subEventId: evt.eventId || evt.id,
                sbEventId: evt.eventId || evt.id,
                subEventCode: evt.eventCode,
                subEventName: evt.eventName,
                eventId: evt.eventId,
                eventCode: evt.eventCode,
                eventName: evt.eventName,
                eventDate: evt.eventDate,
                remark: evt.remark,
                createdBy: evt.createdBy || null,
                createdById: evt.createdById || null,
                createdByRole: evt.createdByRole || null,
                createdAt: evt.createdAt,
                sbEvent: null,
            }];

            return {
                id: evt.id,
                tripId: evt.tripId,
                eventId: evt.eventId,
                eventCode: evt.eventCode || evt.event?.eventCode || null,
                eventName: evt.eventName || evt.event?.eventName?.codeValue || evt.event?.nameCode || null,
                eventDate: evt.eventDate,
                remark: evt.remark,
                createdBy: evt.createdBy || null,
                createdById: evt.createdById || null,
                createdByRole: evt.createdByRole || null,
                createdAt: evt.createdAt,
                subEvents: effectiveSubEvents,
                tripSubEvents: effectiveSubEvents,
                event: evt.event || null,
            };
        });
    }

    const latestEvent = Array.isArray(mappedTrip.tripEvents) && mappedTrip.tripEvents.length > 0
        ? mappedTrip.tripEvents[0]
        : null;

    let latestSubEvent = Array.isArray(mappedTrip.tripSubEvents) && mappedTrip.tripSubEvents.length > 0
        ? mappedTrip.tripSubEvents[0]
        : null;

    if (!latestSubEvent && latestEvent) {
        latestSubEvent = {
            id: latestEvent.id,
            tripId: latestEvent.tripId,
            subEventId: latestEvent.eventId || latestEvent.id,
            sbEventId: latestEvent.eventId || latestEvent.id,
            subEventCode: latestEvent.eventCode,
            subEventName: latestEvent.eventName,
            eventId: latestEvent.eventId,
            eventCode: latestEvent.eventCode,
            eventName: latestEvent.eventName,
            eventDate: latestEvent.eventDate,
            remark: latestEvent.remark,
            createdBy: latestEvent.createdBy || null,
            createdById: latestEvent.createdById || null,
            createdByRole: latestEvent.createdByRole || null,
            createdAt: latestEvent.createdAt,
            sbEvent: null,
        };
    }

    let formattedEventSubEventName = null;
    if (latestEvent?.eventName && latestSubEvent?.subEventName && latestEvent.eventName !== latestSubEvent.subEventName) {
        formattedEventSubEventName = `${latestEvent.eventName} - ${latestSubEvent.subEventName}`;
    } else if (latestEvent?.eventName) {
        formattedEventSubEventName = latestEvent.eventName;
    } else if (latestSubEvent?.subEventName) {
        formattedEventSubEventName = latestSubEvent.subEventName;
    }

    const lastEventObj = latestEvent ? {
        id: latestEvent.id,
        eventId: latestEvent.eventId,
        eventCode: latestEvent.eventCode,
        eventName: latestEvent.eventName,
        eventDate: latestEvent.eventDate,
        remark: latestEvent.remark,
        createdBy: latestEvent.createdBy || null,
        createdById: latestEvent.createdById || null,
        createdByRole: latestEvent.createdByRole || null,
        createdAt: latestEvent.createdAt,
    } : null;

    const lastSubEventObj = latestSubEvent ? {
        id: latestSubEvent.id,
        subEventId: latestSubEvent.subEventId || latestSubEvent.sbEventId,
        sbEventId: latestSubEvent.sbEventId,
        subEventCode: latestSubEvent.subEventCode,
        subEventName: latestSubEvent.subEventName,
        eventId: latestSubEvent.eventId,
        eventCode: latestSubEvent.eventCode,
        eventName: latestSubEvent.eventName,
        eventDate: latestSubEvent.eventDate,
        remark: latestSubEvent.remark,
        createdBy: latestSubEvent.createdBy || null,
        createdById: latestSubEvent.createdById || null,
        createdByRole: latestSubEvent.createdByRole || null,
        createdAt: latestSubEvent.createdAt,
    } : null;

    let lastEventSubEventObj = null;
    if (lastEventObj || lastSubEventObj) {
        lastEventSubEventObj = {
            name: formattedEventSubEventName,
            eventId: lastEventObj?.eventId || lastSubEventObj?.eventId || null,
            eventCode: lastEventObj?.eventCode || lastSubEventObj?.eventCode || null,
            eventName: lastEventObj?.eventName || lastSubEventObj?.eventName || null,
            subEventId: lastSubEventObj?.subEventId || lastEventObj?.eventId || null,
            subEventCode: lastSubEventObj?.subEventCode || lastEventObj?.eventCode || null,
            subEventName: lastSubEventObj?.subEventName || lastEventObj?.eventName || null,
            eventDate: (latestSubEvent && latestEvent)
                ? (new Date(latestSubEvent.eventDate) > new Date(latestEvent.eventDate) ? latestSubEvent.eventDate : latestEvent.eventDate)
                : (latestSubEvent?.eventDate || latestEvent?.eventDate || null),
            remark: lastSubEventObj?.remark || lastEventObj?.remark || null,
            createdBy: lastSubEventObj?.createdBy || lastEventObj?.createdBy || null,
            createdById: lastSubEventObj?.createdById || lastEventObj?.createdById || null,
            createdByRole: lastSubEventObj?.createdByRole || lastEventObj?.createdByRole || null,
        };
    }

    mappedTrip.lastEventName = formattedEventSubEventName;
    mappedTrip.lastEventSubEventName = formattedEventSubEventName;
    mappedTrip.lastEvent = formattedEventSubEventName || lastEventObj;
    mappedTrip.lastSubEvent = lastSubEventObj;
    mappedTrip.lastEventSubEvent = formattedEventSubEventName || lastEventSubEventObj;
    mappedTrip.lastEventDetails = lastEventSubEventObj;

    // Calculate total depsCount for the trip
    try {
        const directIncidentsCount = Array.isArray(mappedTrip.depsIncidents) ? mappedTrip.depsIncidents.length : 0;
        const segmentCnDepsCount = Array.isArray(mappedTrip.routeSegment)
            ? mappedTrip.routeSegment.reduce((sum, s) => sum + (s.totalLoadDepsCount || 0), 0)
            : 0;

        if (directIncidentsCount > 0 || segmentCnDepsCount > 0 || Array.isArray(mappedTrip.depsIncidents) || options.isBatch) {
            mappedTrip.depsCount = Math.max(directIncidentsCount, segmentCnDepsCount);
        } else {
            const prisma = require("../../../../shared/prisma/prisma");
            const tripCnIds = new Set();
            if (Array.isArray(mappedTrip.routeSegment)) {
                mappedTrip.routeSegment.forEach((segment) => {
                    const loadList = Array.isArray(segment.loadCnsDetails) ? segment.loadCnsDetails : [];
                    const unloadList = Array.isArray(segment.unloadCnsDetails) ? segment.unloadCnsDetails : [];
                    loadList.forEach((c) => { if (c.cnId) tripCnIds.add(c.cnId); });
                    unloadList.forEach((c) => { if (c.cnId) tripCnIds.add(c.cnId); });
                });
            }
            if (Array.isArray(mappedTrip.bookingJobs)) {
                mappedTrip.bookingJobs.forEach((job) => {
                    const cnId = job.cnId || job.gcId || job.goodsConsignment?.id;
                    if (cnId) tripCnIds.add(cnId);
                });
            }

            const cnIdsArray = Array.from(tripCnIds);
            const totalTripDepsCount = await prisma.OM_DEPS_Incident.count({
                where: {
                    OR: [
                        { tripId: mappedTrip.id },
                        ...(cnIdsArray.length > 0 ? [{ depsCase: { cnId: { in: cnIdsArray } } }] : []),
                    ],
                },
            });
            mappedTrip.depsCount = totalTripDepsCount;
        }
    } catch {
        mappedTrip.depsCount = Array.isArray(mappedTrip.depsIncidents) ? mappedTrip.depsIncidents.length : 0;
    }

    let effectiveTripId = mappedTrip.id || options?.tripId || mappedTrip.VB_Trip_Track?.[0]?.tripId || mappedTrip.routeSegmentEvents?.[0]?.tripId;

    if (!effectiveTripId && mappedTrip.tripNumber) {
        try {
            const found = await prisma.OPS_PE_TRIP_HEADER.findFirst({
                where: { tripNumber: mappedTrip.tripNumber },
                select: { id: true },
            });
            if (found?.id) effectiveTripId = found.id;
        } catch { /* ignore */ }
    }

    if (effectiveTripId && !options?.isBatch) {
        try {
            let docs = mappedTrip.attachments || mappedTrip.documents;
            if (!Array.isArray(docs) || docs.length === 0) {
                const rawDocs = await prisma.$queryRawUnsafe(
                    `SELECT * FROM "MST_GBL_Document" WHERE "tripId" = $1 ORDER BY "createdAt" DESC`,
                    effectiveTripId
                );
                docs = Array.isArray(rawDocs) ? rawDocs : [];
            }
            const cleaned = cleanTripDocuments(await mapAttachmentsWithSignedUrl(docs));
            mappedTrip.attachments = cleaned;
            mappedTrip.documents = cleaned;
        } catch {
            mappedTrip.attachments = Array.isArray(mappedTrip.attachments)
                ? cleanTripDocuments(await mapAttachmentsWithSignedUrl(mappedTrip.attachments))
                : [];
            mappedTrip.documents = mappedTrip.attachments;
        }
    } else {
        if (Array.isArray(mappedTrip.attachments)) {
            mappedTrip.attachments = cleanTripDocuments(await mapAttachmentsWithSignedUrl(mappedTrip.attachments));
        }
        if (Array.isArray(mappedTrip.documents)) {
            mappedTrip.documents = cleanTripDocuments(await mapAttachmentsWithSignedUrl(mappedTrip.documents));
        }
    }

    if (Array.isArray(mappedTrip.vendor?.documents)) {
        mappedTrip.vendor = {
            ...mappedTrip.vendor,
            documents: await mapAttachmentsWithSignedUrl(mappedTrip.vendor.documents),
        };
    }

    mappedTrip.finalBidAmount = resolveFinalizedBidPrice(mappedTrip.selectedBidSupplier);
    mappedTrip.tripHandlers = attachDetailFinalBidAmount(mappedTrip.tripHandlers, "tripHandlerDetailId");
    mappedTrip.tripEquipments = attachDetailFinalBidAmount(mappedTrip.tripEquipments, "tripEquipmentDetailId");

    if (Array.isArray(mappedTrip.tripDeals)) {
        mappedTrip.tripDeal = mappedTrip.tripDeals[0] || null;
        delete mappedTrip.tripDeals;
    }

    return mappedTrip;
}

async function mapTripListResponse(trips) {
    if (!Array.isArray(trips) || trips.length === 0) return [];

    const prisma = require("../../../../shared/prisma/prisma");

    const allBatchCnIdentifiers = new Set();
    const allBatchGhuSrNos = new Set();
    const vehiclesNeedingGps = [];

    trips.forEach((trip) => {
        if (!trip || typeof trip !== "object") return;

        if (Array.isArray(trip.routeSegment)) {
            trip.routeSegment.forEach((segment) => {
                const loadList = parseCnList(segment.loadCns);
                const unloadList = parseCnList(segment.unloadCns);
                loadList.forEach((cn) => allBatchCnIdentifiers.add(cn));
                unloadList.forEach((cn) => allBatchCnIdentifiers.add(cn));
            });
        }

        if (Array.isArray(trip.tripEquipments)) {
            trip.tripEquipments.forEach((eqHeader) => {
                if (Array.isArray(eqHeader.details)) {
                    eqHeader.details.forEach((dt) => {
                        if (Array.isArray(dt.equipmentInfo)) {
                            dt.equipmentInfo.forEach((info) => {
                                if (info.equipmentSrNo) allBatchGhuSrNos.add(info.equipmentSrNo);
                            });
                        }
                    });
                }
            });
        }

        const v = trip.vehicle;
        if (v && !v.currentGPSStatus && v.currentGPSStatus === undefined && (v.id || v.vehicleNumber)) {
            vehiclesNeedingGps.push(v);
        }
        const tv = trip.tripSheet?.vehicle;
        if (tv && !tv.currentGPSStatus && tv.currentGPSStatus === undefined && (tv.id || tv.vehicleNumber)) {
            vehiclesNeedingGps.push(tv);
        }
    });

    const [cns, ghuRecords, gpsRecords] = await Promise.all([
        allBatchCnIdentifiers.size > 0
            ? prisma.OM_CN_Header.findMany({
                where: {
                    OR: [
                        { id: { in: Array.from(allBatchCnIdentifiers) } },
                        { gcNumber: { in: Array.from(allBatchCnIdentifiers) } },
                    ],
                },
                select: CN_HEADER_DETAILS_SELECT,
            })
            : Promise.resolve([]),

        allBatchGhuSrNos.size > 0
            ? prisma.MST_OPS_GHU.findMany({
                where: {
                    OR: [
                        { code: { in: Array.from(allBatchGhuSrNos) } },
                        { id: { in: Array.from(allBatchGhuSrNos) } },
                    ],
                    deleted: false,
                },
                select: {
                    id: true,
                    code: true,
                    description: true,
                    ghuCode: { select: { id: true, itemName: true, itemCode: true } },
                },
            })
            : Promise.resolve([]),

        vehiclesNeedingGps.length > 0
            ? prisma.GPS_Vehicle_Current_Status.findMany({
                where: {
                    OR: [
                        ...(vehiclesNeedingGps.map((v) => v.id).filter(Boolean).length > 0
                            ? [{ vehicleId: { in: vehiclesNeedingGps.map((v) => v.id).filter(Boolean) } }]
                            : []),
                        ...(vehiclesNeedingGps.map((v) => v.vehicleNumber).filter(Boolean).length > 0
                            ? [{ vehicleNumber: { in: vehiclesNeedingGps.map((v) => v.vehicleNumber).filter(Boolean) } }]
                            : []),
                    ],
                },
                select: {
                    vehicleId: true,
                    vehicleNumber: true,
                    lat: true,
                    lng: true,
                    address: true,
                    updatedAt: true,
                },
                orderBy: { updatedAt: "desc" },
            })
            : Promise.resolve([]),
    ]);

    const sharedCnDetailsMap = new Map();
    cns.forEach((c) => {
        if (c.id) sharedCnDetailsMap.set(c.id, c);
        if (c.gcNumber) sharedCnDetailsMap.set(c.gcNumber, c);
    });

    const sharedGhuMap = new Map();
    ghuRecords.forEach((ghu) => {
        const name = ghu.ghuCode?.itemName || ghu.description || ghu.code;
        if (ghu.code) sharedGhuMap.set(ghu.code, name);
        if (ghu.id) sharedGhuMap.set(ghu.id, name);
    });

    const sharedGpsMap = new Map();
    gpsRecords.forEach((rec) => {
        if (rec.vehicleId && !sharedGpsMap.has(rec.vehicleId)) sharedGpsMap.set(rec.vehicleId, rec);
        if (rec.vehicleNumber && !sharedGpsMap.has(rec.vehicleNumber)) sharedGpsMap.set(rec.vehicleNumber, rec);
    });

    const labelSerialDepsMap = new Map();
    if (allBatchCnIdentifiers.size > 0) {
        try {
            const rawLabelDeps = await prisma.$queryRawUnsafe(`
                SELECT ls.id, ls."serialNo", COALESCE(ls."depsCount", 0)::int AS "depsCount"
                FROM "OM_CN_Goods_Label_Serial" ls
                JOIN "OM_BR_Goods" g ON ls."shipmentDetailId" = g.id
                WHERE g."gcId" = ANY($1::text[]) AND COALESCE(ls."depsCount", 0) > 0
            `, Array.from(allBatchCnIdentifiers));
            if (Array.isArray(rawLabelDeps)) {
                rawLabelDeps.forEach((r) => {
                    if (r.id) labelSerialDepsMap.set(r.id, Number(r.depsCount || 0));
                    if (r.serialNo) labelSerialDepsMap.set(String(r.serialNo).trim(), Number(r.depsCount || 0));
                });
            }
        } catch {}
    }

    const batchTripIds = trips.map((t) => t?.id).filter(Boolean);
    const batchDocNumbers = cns.map((c) => c?.gcNumber).filter(Boolean);
    const sharedTripTxSnapMap = batchTripIds.length > 0 && batchDocNumbers.length > 0
        ? await fetchTripHubTransactionSnapshots(prisma, { tripIds: batchTripIds, docNumbers: batchDocNumbers }).catch(() => new Map())
        : new Map();

    const batchOptions = {
        cnDetailsMap: sharedCnDetailsMap,
        ghuMap: sharedGhuMap,
        gpsMap: sharedGpsMap,
        labelSerialDepsMap,
        tripTxSnapMap: sharedTripTxSnapMap,
        isBatch: true,
    };

    return Promise.all(trips.map((trip) => mapTripResponse(trip, batchOptions)));
}

async function mapTripResponsePayload(payload, options = {}) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return payload;
    }

    const mapped = { ...payload };

    if (mapped.trip) {
        mapped.trip = await mapTripResponse(mapped.trip, options);
    }

    if (Array.isArray(mapped.data?.data)) {
        mapped.data = {
            ...mapped.data,
            data: await mapTripListResponse(mapped.data.data),
        };
    } else if (Array.isArray(mapped.data)) {
        mapped.data = await mapTripListResponse(mapped.data);
    } else if (mapped.data?.data && typeof mapped.data.data === "object") {
        mapped.data = {
            ...mapped.data,
            data: await mapTripResponse(mapped.data.data, options),
        };
    } else if (mapped.data && typeof mapped.data === "object" && !Array.isArray(mapped.data)) {
        mapped.data = await mapTripResponse(mapped.data, options);
    }

    return mapped;
}

/**
 * Synchronizes synced metric fields (totalWeight, totalVolume, totalPackages, totalDistance)
 * directly into the DB table `OPS_BR_Job` for fast direct reads.
 */
async function syncBookingJobMetrics(tx, jobIdsInput) {
    const prisma = require("../../../../shared/prisma/prisma");
    const db = tx || prisma;
    const ids = Array.isArray(jobIdsInput) ? jobIdsInput.filter(Boolean) : [jobIdsInput].filter(Boolean);
    if (!ids.length) return [];

    const jobs = await db.OPS_BR_Job.findMany({
        where: { id: { in: ids } },
        select: {
            id: true,
            gcId: true,
            bookingRequestId: true,
            totalWeight: true,
            totalVolume: true,
            totalPackages: true,
            totalDistance: true,
            bookingRequest: {
                select: {
                    id: true,
                    totalWeight: true,
                    loadWeight: true,
                    totalVolume: true,
                    totalPackages: true,
                    totalDistance: true,
                },
            },
            goodsConsignment: {
                select: {
                    id: true,
                    totalWeight: true,
                    loadWeight: true,
                    totalVolume: true,
                    totalPackages: true,
                    totalDistance: true,
                    gcStatus: { select: { codeValue: true } },
                },
            },
        },
    });

    if (!jobs.length) return [];

    const bookingIds = [...new Set(jobs.map((j) => j.bookingRequestId).filter(Boolean))];
    const jobGcIds = [...new Set(jobs.map((j) => j.gcId).filter(Boolean))];

    const linkedCns = (bookingIds.length || jobGcIds.length)
        ? await db.OM_CN_Header.findMany({
            where: {
                OR: [
                    ...(bookingIds.length ? [{ bookingId: { in: bookingIds } }] : []),
                    ...(jobGcIds.length ? [{ id: { in: jobGcIds } }] : []),
                ],
            },
            select: {
                id: true,
                bookingId: true,
                gcNumber: true,
                gcTypeId: true,
                gcType: { select: { id: true, codeValue: true } },
                totalWeight: true,
                loadWeight: true,
                totalVolume: true,
                totalPackages: true,
                totalDistance: true,
                gcStatus: { select: { codeValue: true } },
                depsCount: true,
            },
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

    const updates = [];
    for (const job of jobs) {
        const resolvedCn = resolveJobCn(job, { cnByIdMap, cnsByBookingMap, jobsByBookingMap });
        const metrics = resolveJobMetricsAndSource(job, resolvedCn);

        const updated = await db.OPS_BR_Job.update({
            where: { id: job.id },
            data: {
                totalWeight: metrics.totalWeight,
                totalVolume: metrics.totalVolume,
                totalPackages: metrics.totalPackages,
                totalDistance: metrics.totalDistance,
            },
        });
        updates.push(updated);
    }

    return updates;
}

module.exports = {
    mapHandlerDetails,
    mapEquipmentDetails,
    mapTripResponse,
    mapTripListResponse,
    mapTripResponsePayload,
    mapVehicleGps,
    formatMergedAddress,
    mapBranchLocation,
    mapShipPointLocation,
    normalizeLocationText,
    normalizeLegBehavior,
    resolveJobEndpointLocation,
    resolveJobCn,
    resolveJobMetricsAndSource,
    mapJobResponsePayload,
    syncBookingJobMetrics,
};
