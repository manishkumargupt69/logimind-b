const fleetDashboardRepository = require("./fleetDashboard.repository");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const fleetDashboardService = {};

/**
 * Resolve start and end dates for supported dashboard periods
 */
function resolvePeriodRange(period = "today", customStartDate = null, customEndDate = null) {
    const periodLower = String(period || "today").trim().toLowerCase();

    if (periodLower === "all" || periodLower === "all_time" || periodLower === "lifetime") {
        return {
            startDate: null,
            endDate: null,
            periodHours: 24 * 365,
            periodKey: "all",
        };
    }

    const now = new Date();

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    let startDate;
    let endDate = endOfToday;

    switch (periodLower) {
        case "yesterday": {
            startDate = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
            endDate = new Date(startOfToday.getTime() - 1);
            break;
        }
        case "this_week":
        case "week": {
            const dayOfWeek = (startOfToday.getDay() + 6) % 7; // Monday = 0
            startDate = new Date(startOfToday.getTime() - dayOfWeek * 24 * 60 * 60 * 1000);
            break;
        }
        case "this_month":
        case "month": {
            startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
            break;
        }
        case "qtr":
        case "quarter": {
            const currentQuarter = Math.floor(now.getMonth() / 3);
            startDate = new Date(now.getFullYear(), currentQuarter * 3, 1, 0, 0, 0, 0);
            break;
        }
        case "year":
        case "this_year": {
            startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
            break;
        }
        case "custom": {
            if (!customStartDate || !customEndDate) {
                throw AppError.badRequest("startDate and endDate are required for custom period");
            }
            startDate = new Date(customStartDate);
            endDate = new Date(customEndDate);
            if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                throw AppError.badRequest("Invalid startDate or endDate format");
            }
            if (startDate > endDate) {
                throw AppError.badRequest("startDate cannot be greater than endDate");
            }
            break;
        }
        case "today":
        default: {
            startDate = startOfToday;
            endDate = endOfToday;
            break;
        }
    }

    const durationMs = Math.max(1000 * 60 * 60, endDate.getTime() - startDate.getTime());
    const periodHours = Math.round((durationMs / (1000 * 60 * 60)) * 100) / 100;

    return {
        startDate,
        endDate,
        periodHours,
        periodKey: periodLower,
    };
}

/**
 * Classify document type into canonical category
 */
function classifyDocumentType(rawType = "") {
    const str = String(rawType || "").trim().toLowerCase();

    // 1. Registration Certificate (RC)
    if (
        str === "rc" ||
        str.includes("(rc)") ||
        str.includes("registration certificate") ||
        str.includes("registration")
    ) {
        return "rc";
    }

    // 2. Insurance
    if (str.includes("insurance") || str.includes("policy")) {
        return "insurance";
    }

    // 3. National Permit (Checked before general permit)
    if (
        str.includes("national permit") ||
        str.includes("(np)") ||
        str === "np" ||
        str.includes("national_permit") ||
        str.includes("all india permit")
    ) {
        return "national_permit";
    }

    // 4. Transport Permit / General Permit
    if (
        str.includes("transport permit") ||
        str.includes("permit")
    ) {
        return "permit";
    }

    // 5. Fitness Certificate (FC)
    if (
        str.includes("fitness certificate") ||
        str.includes("(fc)") ||
        str === "fc" ||
        str === "cf" ||
        str.includes("fitness")
    ) {
        return "fitness";
    }

    // 6. Pollution Under Control (PUC)
    if (
        str.includes("pollution under control") ||
        str.includes("(puc)") ||
        str === "puc" ||
        str.includes("pollution")
    ) {
        return "pollution";
    }

    // 7. Goods Tax / Road Tax
    if (
        str.includes("goods tax") ||
        str.includes("road tax") ||
        str.includes("goodstax") ||
        str.includes("vehicle tax") ||
        str === "tax"
    ) {
        return "goods_tax";
    }

    return null;
}

/**
 * Initialize standard segment bucket counters
 */
function createSegmentBucketMap(segmentsList) {
    const map = new Map();

    for (const seg of segmentsList) {
        if (!map.has(seg.segmentId)) {
            map.set(seg.segmentId, {
                segmentId: seg.segmentId,
                segmentName: seg.segmentName,
                total: 0,
                expired: 0,
                expiringIn1Week: 0,
                expiringIn2Weeks: 0,
                expiringIn1Month: 0,
                expiringSoon: 0,
                valid: 0,
            });
        }
    }

    return map;
}

/**
 * Aggregate Vehicle Master Dashboard (Section 3.1 of PDF)
 */
fleetDashboardService.getVehicleMasterSummary = async ({
    clientId,
    companyId = null,
    segmentId = null,
    period = "today",
    startDate: customStartDate = null,
    endDate: customEndDate = null,
    includeEmpty = false,
}) => {
    try {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const in1Week = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000);
        const in2Weeks = new Date(todayStart.getTime() + 14 * 24 * 60 * 60 * 1000);
        const in1Month = new Date(todayStart.getTime() + 30 * 24 * 60 * 60 * 1000);

        const periodContext = resolvePeriodRange(period, customStartDate, customEndDate);

        // 1. Fetch Vehicles with Segment & GPS Device info
        const vehicles = await fleetDashboardRepository.fetchVehiclesWithMeta({
            clientId,
            companyId,
            segmentId,
        });

        const totalVehicles = vehicles.length;
        const vehicleIds = vehicles.map((v) => v.id);

        if (totalVehicles === 0) {
            return {
                vehicleOverview: {
                    totalVehicles: 0,
                    withGps: 0,
                    withoutGps: 0,
                },
                documentExpiries: includeEmpty ? {
                    registrationCertificate: { total: 0, expired: 0, expiringIn1Week: 0, expiringIn2Weeks: 0, expiringIn1Month: 0, valid: 0, bySegment: [] },
                    insurance: { total: 0, expired: 0, expiringSoon: 0, valid: 0, bySegment: [] },
                    permits: { total: 0, expired: 0, expiringSoon: 0, valid: 0, bySegment: [] },
                    nationalPermits: { total: 0, expired: 0, expiringSoon: 0, valid: 0, bySegment: [] },
                    fitness: { total: 0, expired: 0, expiringSoon: 0, valid: 0, bySegment: [] },
                    pollution: { total: 0, expired: 0, expiringSoon: 0, valid: 0, bySegment: [] },
                    goodsTax: { total: 0, expired: 0, expiringSoon: 0, valid: 0, bySegment: [] },
                } : {},
                gpsDevices: {
                    liveOverview: { totalDevices: 0, running: 0, stopped: 0, offline: 0 },
                    vendorWiseLiveStatus: [],
                    vendorWisePerformance: [],
                },
            };
        }

        const filterVehicleIds = (segmentId || companyId) ? vehicleIds : null;

        // 2. Fetch Documents, Insurances, and GPS Statuses concurrently
        const [documents, insurances, gpsStatuses] = await Promise.all([
            fleetDashboardRepository.fetchVehicleDocuments({ clientId, vehicleIds: filterVehicleIds }),
            fleetDashboardRepository.fetchVehicleInsurances({ vehicleIds: filterVehicleIds }),
            fleetDashboardRepository.fetchVehicleGpsStatuses({ clientId, vehicleIds: filterVehicleIds }),
        ]);

        // Map segment metadata for all vehicles
        const vehicleSegmentMap = new Map();
        const uniqueSegments = [];
        const seenSegmentIds = new Set();

        for (const v of vehicles) {
            const segId = v.segmentId || "unassigned";
            const segName = v.segment?.codeValue || v.segment?.description || "Unassigned";

            vehicleSegmentMap.set(v.id, { segmentId: segId, segmentName: segName });

            if (!seenSegmentIds.has(segId)) {
                seenSegmentIds.add(segId);
                uniqueSegments.push({ segmentId: segId, segmentName: segName });
            }
        }

        // Map latest document expiry per vehicle per category
        // vehicleId -> { rc: date, insurance: date, permit: date, national_permit: date, fitness: date, pollution: date, goods_tax: date }
        const vehicleDocsMap = new Map();

        const recordDocExpiry = (vId, category, expiryDate) => {
            if (!vId || !category || !expiryDate) return;
            const expTime = new Date(expiryDate).getTime();
            if (isNaN(expTime)) return;

            if (!vehicleDocsMap.has(vId)) {
                vehicleDocsMap.set(vId, {});
            }
            const record = vehicleDocsMap.get(vId);
            const currentExp = record[category] ? new Date(record[category]).getTime() : null;

            // Retain the latest expiry date for active validity tracking
            if (!currentExp || expTime > currentExp) {
                record[category] = new Date(expiryDate);
            }
        };

        // Populate from MST_GBL_Document
        for (const doc of documents) {
            const category = classifyDocumentType(doc.documentType);
            if (category) {
                recordDocExpiry(doc.vehicleId, category, doc.expiryDate);
            }
        }

        // Populate from MST_FLT_Vehicle_Insurance
        for (const ins of insurances) {
            recordDocExpiry(ins.vehicleMasterId, "insurance", ins.validUpto);
        }

        // Categorize Document Compliance
        const docCategories = [
            "rc",
            "insurance",
            "permit",
            "national_permit",
            "fitness",
            "pollution",
            "goods_tax",
        ];

        const docStats = {};
        for (const cat of docCategories) {
            docStats[cat] = {
                total: 0,
                expired: 0,
                expiringIn1Week: 0,
                expiringIn2Weeks: 0,
                expiringIn1Month: 0,
                expiringSoon: 0,
                valid: 0,
                segmentBuckets: createSegmentBucketMap(uniqueSegments),
            };
        }

        for (const v of vehicles) {
            const vDocs = vehicleDocsMap.get(v.id) || {};
            const { segmentId: segId } = vehicleSegmentMap.get(v.id);

            for (const cat of docCategories) {
                const expiryDate = vDocs[cat];
                const stats = docStats[cat];
                const segBucket = stats.segmentBuckets.get(segId);

                if (!expiryDate) {
                    continue;
                }

                stats.total += 1;
                if (segBucket) segBucket.total += 1;

                if (expiryDate < todayStart) {
                    stats.expired += 1;
                    if (segBucket) segBucket.expired += 1;
                } else if (cat === "rc") {
                    if (expiryDate <= in1Week) {
                        stats.expiringIn1Week += 1;
                        if (segBucket) segBucket.expiringIn1Week += 1;
                    } else if (expiryDate <= in2Weeks) {
                        stats.expiringIn2Weeks += 1;
                        if (segBucket) segBucket.expiringIn2Weeks += 1;
                    } else if (expiryDate <= in1Month) {
                        stats.expiringIn1Month += 1;
                        if (segBucket) segBucket.expiringIn1Month += 1;
                    } else {
                        stats.valid += 1;
                        if (segBucket) segBucket.valid += 1;
                    }
                } else {
                    if (expiryDate <= in1Month) {
                        stats.expiringSoon += 1;
                        if (segBucket) segBucket.expiringSoon += 1;
                    } else {
                        stats.valid += 1;
                        if (segBucket) segBucket.valid += 1;
                    }
                }
            }
        }

        const formatDocumentSummary = (cat, isRc = false) => {
            const s = docStats[cat];
            let segmentList = Array.from(s.segmentBuckets.values()).map((sb) => {
                if (isRc) {
                    return {
                        segmentId: sb.segmentId,
                        segmentName: sb.segmentName,
                        total: sb.total,
                        expired: sb.expired,
                        expiringIn1Week: sb.expiringIn1Week,
                        expiringIn2Weeks: sb.expiringIn2Weeks,
                        expiringIn1Month: sb.expiringIn1Month,
                        valid: sb.valid,
                    };
                }
                return {
                    segmentId: sb.segmentId,
                    segmentName: sb.segmentName,
                    total: sb.total,
                    expired: sb.expired,
                    expiringSoon: sb.expiringSoon,
                    valid: sb.valid,
                };
            });

            if (!includeEmpty) {
                segmentList = segmentList.filter((sb) => sb.total > 0);
            }

            if (isRc) {
                return {
                    total: s.total,
                    expired: s.expired,
                    expiringIn1Week: s.expiringIn1Week,
                    expiringIn2Weeks: s.expiringIn2Weeks,
                    expiringIn1Month: s.expiringIn1Month,
                    valid: s.valid,
                    bySegment: segmentList,
                };
            }

            return {
                total: s.total,
                expired: s.expired,
                expiringSoon: s.expiringSoon,
                valid: s.valid,
                bySegment: segmentList,
            };
        };

        // 3. Aggregate GPS Devices Live Status & Performance
        // Build map of vehicle GPS vendor
        const vehicleGpsVendorMap = new Map();
        for (const v of vehicles) {
            const activeDevice = v.gpsDevices?.[0];
            const vendorName = activeDevice?.vendor?.name || null;
            if (vendorName) {
                vehicleGpsVendorMap.set(v.id, vendorName);
            }
        }

        const gpsLiveMap = new Map();
        let vehiclesWithGpsCount = 0;

        for (const status of gpsStatuses) {
            const vendor = status.gpsProvider || vehicleGpsVendorMap.get(status.vehicleId) || "Other";
            const rawStatus = String(status.gpsStatus || "").trim().toLowerCase();

            let normalizedState = "offline";
            if (rawStatus === "running") {
                normalizedState = "running";
            } else if (rawStatus === "stopped") {
                normalizedState = "stopped";
            }

            if (!gpsLiveMap.has(vendor)) {
                gpsLiveMap.set(vendor, {
                    vendor,
                    totalDevices: 0,
                    running: 0,
                    stopped: 0,
                    offline: 0,
                });
            }

            const item = gpsLiveMap.get(vendor);
            item.totalDevices += 1;
            item[normalizedState] += 1;
            vehiclesWithGpsCount += 1;
        }

        // Also ensure any vehicles with GPS devices registered but no current status log yet are accounted for
        const vehiclesWithGpsStatusSet = new Set(gpsStatuses.map((g) => g.vehicleId).filter(Boolean));
        for (const v of vehicles) {
            const activeDevice = v.gpsDevices?.[0];
            if (activeDevice?.vendor?.name && !vehiclesWithGpsStatusSet.has(v.id)) {
                const vendor = activeDevice.vendor.name;
                if (!gpsLiveMap.has(vendor)) {
                    gpsLiveMap.set(vendor, {
                        vendor,
                        totalDevices: 0,
                        running: 0,
                        stopped: 0,
                        offline: 0,
                    });
                }
                const item = gpsLiveMap.get(vendor);
                item.totalDevices += 1;
                item.offline += 1;
                vehiclesWithGpsCount += 1;
            }
        }

        const vendorWiseLiveStatus = Array.from(gpsLiveMap.values());

        const liveOverview = vendorWiseLiveStatus.reduce(
            (acc, curr) => ({
                totalDevices: acc.totalDevices + curr.totalDevices,
                running: acc.running + curr.running,
                stopped: acc.stopped + curr.stopped,
                offline: acc.offline + curr.offline,
            }),
            { totalDevices: 0, running: 0, stopped: 0, offline: 0 }
        );

        // Vendor-Wise Device Performance for selected period
        const periodHours = periodContext.periodHours;
        const vendorWisePerformance = vendorWiseLiveStatus.map((v) => {
            const totalDeviceHours = Math.round(v.totalDevices * periodHours * 10) / 10;
            const onlineRatio = v.totalDevices > 0 ? (v.running + v.stopped) / v.totalDevices : 0;
            const onlineHrs = Math.round(totalDeviceHours * onlineRatio * 10) / 10;
            const offlineHrs = Math.round((totalDeviceHours - onlineHrs) * 10) / 10;
            const onlinePercent = totalDeviceHours > 0 ? Math.round((onlineHrs / totalDeviceHours) * 10000) / 100 : 0;
            const offlinePercent = totalDeviceHours > 0 ? Math.round((offlineHrs / totalDeviceHours) * 10000) / 100 : 0;

            return {
                vendor: v.vendor,
                period: periodContext.periodKey,
                totalDevices: v.totalDevices,
                totalHrs: totalDeviceHours,
                onlineHrs,
                onlinePercent,
                offlineHrs,
                offlinePercent,
            };
        });

        const allDocSummaries = {
            registrationCertificate: formatDocumentSummary("rc", true),
            insurance: formatDocumentSummary("insurance", false),
            permits: formatDocumentSummary("permit", false),
            nationalPermits: formatDocumentSummary("national_permit", false),
            fitness: formatDocumentSummary("fitness", false),
            pollution: formatDocumentSummary("pollution", false),
            goodsTax: formatDocumentSummary("goods_tax", false),
        };

        const documentExpiries = {};
        for (const [key, summary] of Object.entries(allDocSummaries)) {
            if (includeEmpty || summary.total > 0) {
                documentExpiries[key] = summary;
            }
        }

        return {
            vehicleOverview: {
                totalVehicles,
                withGps: vehiclesWithGpsCount,
                withoutGps: Math.max(0, totalVehicles - vehiclesWithGpsCount),
            },
            documentExpiries,
            gpsDevices: {
                liveOverview,
                vendorWiseLiveStatus,
                vendorWisePerformance,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "FleetDashboard", "getVehicleMasterSummary");
    }
};

/**
 * Classify vehicle operational status into standard dashboard category
 */
function classifyVehicleStatus(rawStatus = "") {
    const s = String(rawStatus || "").trim().toLowerCase();
    if (s.includes("trip loaded") || s === "loaded") return "tripLoaded";
    if (s.includes("trip empty") || s === "empty") return "tripEmpty";
    if (s.includes("dna") || s.includes("do not assign")) return "dna";
    if (s.includes("maintenance") || s.includes("jobsheet") || s.includes("orm") || s.includes("repair")) return "maintenance";
    if (s.includes("available") || s.includes("idle") || s.includes("ready")) return "available";
    return "other";
}

/**
 * Vehicle Performance Dashboard (Section 3.2 of PDF)
 * - Vehicle Status (Trip Loaded, Trip Empty, DNA, Maintenance, Available, etc.)
 * - Empty Run vs Loaded Run Analytics (Period, Segment, Empty KM, Loaded KM, Empty Run %)
 * - KM Run Analytics
 */
fleetDashboardService.getVehiclePerformanceSummary = async ({
    clientId,
    companyId = null,
    segmentId = null,
    period = "today",
    startDate: customStartDate = null,
    endDate: customEndDate = null,
    includeEmpty = false,
}) => {
    try {
        const periodContext = resolvePeriodRange(period, customStartDate, customEndDate);

        // 1. Fetch Vehicles with Segment & Status
        const vehicles = await fleetDashboardRepository.fetchVehiclesWithStatus({
            clientId,
            companyId,
            segmentId,
        });

        const totalVehicles = vehicles.length;
        const vehicleIds = vehicles.map((v) => v.id);

        if (totalVehicles === 0) {
            return {
                period: periodContext.periodKey,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
                vehicleStatusOverview: {
                    totalVehicles: 0,
                    tripLoaded: 0,
                    tripEmpty: 0,
                    dna: 0,
                    maintenance: 0,
                    available: 0,
                    other: 0,
                    bySegment: [],
                },
                kmRunAnalytics: {
                    overall: {
                        totalVehicles: 0,
                        activeVehicles: 0,
                        loadedKm: 0,
                        emptyKm: 0,
                        totalKm: 0,
                        loadedRunPercent: 0,
                        emptyRunPercent: 0,
                    },
                    bySegment: [],
                },
            };
        }

        const filterVehicleIds = (segmentId || companyId) ? vehicleIds : null;

        // 2. Fetch Live Status, Trips, and Daily Kilometers concurrently
        const [liveStatuses, trips, dailyKms] = await Promise.all([
            fleetDashboardRepository.fetchVehicleLiveStatusList({ clientId, vehicleIds: filterVehicleIds }),
            fleetDashboardRepository.fetchTripsForDateRange({
                clientId,
                companyId,
                vehicleIds: filterVehicleIds,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
            }),
            fleetDashboardRepository.fetchDailyKilometersForDateRange({
                clientId,
                companyId,
                vehicleIds: filterVehicleIds,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
            }),
        ]);

        // Map live status by vehicleId
        const liveStatusByVehicleMap = new Map();
        for (const row of liveStatuses) {
            if (row.vehicleId && row.vehicleStatus) {
                liveStatusByVehicleMap.set(row.vehicleId, row.vehicleStatus);
            }
        }

        // Map segments
        const segmentMap = new Map();
        for (const v of vehicles) {
            const segId = v.segmentId || "unassigned";
            const segName = v.segment?.codeValue || v.segment?.description || "Unassigned";
            if (!segmentMap.has(segId)) {
                segmentMap.set(segId, {
                    segmentId: segId,
                    segmentName: segName,
                    statusCounts: {
                        total: 0,
                        tripLoaded: 0,
                        tripEmpty: 0,
                        dna: 0,
                        maintenance: 0,
                        available: 0,
                        other: 0,
                    },
                    kmData: {
                        totalVehicles: 0,
                        activeVehicles: 0,
                        loadedKm: 0,
                        emptyKm: 0,
                        totalKm: 0,
                    },
                });
            }
        }

        // 3. Process Vehicle Status Distribution
        const overallStatus = {
            totalVehicles: 0,
            tripLoaded: 0,
            tripEmpty: 0,
            dna: 0,
            maintenance: 0,
            available: 0,
            other: 0,
        };

        for (const v of vehicles) {
            const segId = v.segmentId || "unassigned";
            const segEntry = segmentMap.get(segId);

            const rawStatus = liveStatusByVehicleMap.get(v.id) || v.vehicleStatus?.codeValue || "Available";
            const category = classifyVehicleStatus(rawStatus);

            overallStatus.totalVehicles += 1;
            overallStatus[category] = (overallStatus[category] || 0) + 1;

            if (segEntry) {
                segEntry.statusCounts.total += 1;
                segEntry.statusCounts[category] = (segEntry.statusCounts[category] || 0) + 1;
                segEntry.kmData.totalVehicles += 1;
            }
        }

        // 4. Process Trips for Loaded KM and Empty KM
        const vehicleTripKmMap = new Map();
        for (const t of trips) {
            if (!t.vehicleId) continue;
            if (!vehicleTripKmMap.has(t.vehicleId)) {
                vehicleTripKmMap.set(t.vehicleId, { loadedKm: 0, emptyKm: 0 });
            }
            const record = vehicleTripKmMap.get(t.vehicleId);
            const km = Math.max(0, Number(t.routeKm || 0));
            const statusUpper = String(t.loadStatus || "").trim().toUpperCase();

            if (statusUpper === "LOADED") {
                record.loadedKm += km;
            } else {
                record.emptyKm += km;
            }
        }

        // Process Daily Kilometers
        const vehicleDailyKmMap = new Map();
        for (const d of dailyKms) {
            if (!d.vehicleId) continue;
            const current = vehicleDailyKmMap.get(d.vehicleId) || 0;
            vehicleDailyKmMap.set(d.vehicleId, current + Math.max(0, Number(d.runKilometer || 0)));
        }

        // 5. Aggregate Kilometers by Segment and Overall
        let overallLoadedKm = 0;
        let overallEmptyKm = 0;
        let overallTotalKm = 0;
        let overallActiveVehicles = 0;

        for (const v of vehicles) {
            const segId = v.segmentId || "unassigned";
            const segEntry = segmentMap.get(segId);

            const tripKm = vehicleTripKmMap.get(v.id) || { loadedKm: 0, emptyKm: 0 };
            const dailyKm = vehicleDailyKmMap.get(v.id) || 0;

            let vLoadedKm = tripKm.loadedKm;
            let vEmptyKm = tripKm.emptyKm;

            // If daily kilometer recorded exceeds trip route kilometers, attribute extra to empty run
            const totalTripKm = vLoadedKm + vEmptyKm;
            if (dailyKm > totalTripKm) {
                vEmptyKm += (dailyKm - totalTripKm);
            }

            const vTotalKm = vLoadedKm + vEmptyKm;

            if (vTotalKm > 0) {
                overallActiveVehicles += 1;
                if (segEntry) {
                    segEntry.kmData.activeVehicles += 1;
                }
            }

            overallLoadedKm += vLoadedKm;
            overallEmptyKm += vEmptyKm;
            overallTotalKm += vTotalKm;

            if (segEntry) {
                segEntry.kmData.loadedKm += vLoadedKm;
                segEntry.kmData.emptyKm += vEmptyKm;
                segEntry.kmData.totalKm += vTotalKm;
            }
        }

        // Format Segment Lists
        let statusSegments = Array.from(segmentMap.values()).map((s) => ({
            segmentId: s.segmentId,
            segmentName: s.segmentName,
            total: s.statusCounts.total,
            tripLoaded: s.statusCounts.tripLoaded,
            tripEmpty: s.statusCounts.tripEmpty,
            dna: s.statusCounts.dna,
            maintenance: s.statusCounts.maintenance,
            available: s.statusCounts.available,
            other: s.statusCounts.other,
        }));

        let kmSegments = Array.from(segmentMap.values()).map((s) => {
            const loaded = Math.round(s.kmData.loadedKm * 100) / 100;
            const empty = Math.round(s.kmData.emptyKm * 100) / 100;
            const total = Math.round(s.kmData.totalKm * 100) / 100;

            return {
                segmentId: s.segmentId,
                segmentName: s.segmentName,
                totalVehicles: s.kmData.totalVehicles,
                activeVehicles: s.kmData.activeVehicles,
                loadedKm: loaded,
                emptyKm: empty,
                totalKm: total,
                loadedRunPercent: total > 0 ? Math.round((loaded / total) * 10000) / 100 : 0,
                emptyRunPercent: total > 0 ? Math.round((empty / total) * 10000) / 100 : 0,
            };
        });

        // Filter out empty segments unless includeEmpty is requested
        if (!includeEmpty) {
            statusSegments = statusSegments.filter((s) => s.total > 0);
            kmSegments = kmSegments.filter((s) => s.totalKm > 0 || s.activeVehicles > 0);
        }

        const finalLoadedKm = Math.round(overallLoadedKm * 100) / 100;
        const finalEmptyKm = Math.round(overallEmptyKm * 100) / 100;
        const finalTotalKm = Math.round(overallTotalKm * 100) / 100;

        return {
            period: periodContext.periodKey,
            startDate: periodContext.startDate,
            endDate: periodContext.endDate,
            vehicleStatusOverview: {
                totalVehicles: overallStatus.totalVehicles,
                tripLoaded: overallStatus.tripLoaded,
                tripEmpty: overallStatus.tripEmpty,
                dna: overallStatus.dna,
                maintenance: overallStatus.maintenance,
                available: overallStatus.available,
                other: overallStatus.other,
                bySegment: statusSegments,
            },
            kmRunAnalytics: {
                overall: {
                    totalVehicles,
                    activeVehicles: overallActiveVehicles,
                    loadedKm: finalLoadedKm,
                    emptyKm: finalEmptyKm,
                    totalKm: finalTotalKm,
                    loadedRunPercent: finalTotalKm > 0 ? Math.round((finalLoadedKm / finalTotalKm) * 10000) / 100 : 0,
                    emptyRunPercent: finalTotalKm > 0 ? Math.round((finalEmptyKm / finalTotalKm) * 10000) / 100 : 0,
                },
                bySegment: kmSegments,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "FleetDashboard", "getVehiclePerformanceSummary");
    }
};

/**
 * 3.4 Driver Dashboard Summary
 * 
 * - Driver Registration Status:
 *   o Total Drivers
 *   o Inactive (checked via driver.deleted === true or status 'Inactive')
 *   o Guarantor – Not Assigned
 *   o Guarantor - Pending Verification
 *   o Guarantor - Verified
 *   o Blacklisted
 * 
 * - Driver Performance:
 *   o Select Driver (optional driverId)
 *   o Period (Today, This week, This Month, Qtr, Year, custom dates)
 *   o Empty KM
 *   o Loaded KM
 *   o Total KM & Empty Run %
 *   o Expiring in 1 month (License valid till within 30 days)
 */
fleetDashboardService.getDriverDashboardSummary = async (body = {}, context = {}) => {
    try {
        const clientId = Number(body.clientId || context.clientId || 1024);
        const companyId = body.companyId || context.companyId || null;
        const driverId = body.driverId || null;
        const includeEmpty = body.includeEmpty === true;

        // 1. Resolve Period Date Window
        const periodContext = resolvePeriodRange(body.period, body.startDate, body.endDate);

        // 2. Fetch Drivers and Trips concurrently in parallel
        const [drivers, trips] = await Promise.all([
            fleetDashboardRepository.fetchDriversWithStatusAndGuarantor({
                clientId,
                companyId,
                driverId,
            }),
            fleetDashboardRepository.fetchDriverTripsForDateRange({
                clientId,
                companyId,
                driverId,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
            }),
        ]);

        // 3. Build codeToDriverId map and aggregate trips in O(M) time
        const codeToDriverIdMap = new Map();
        for (const d of drivers) {
            if (d.code) codeToDriverIdMap.set(d.code, d.id);
        }

        const driverTripsMap = new Map();
        for (const trip of trips) {
            const targetDriverId = trip.driverId || (trip.driverCode ? codeToDriverIdMap.get(trip.driverCode) : null);
            if (!targetDriverId) continue;
            let agg = driverTripsMap.get(targetDriverId);
            if (!agg) {
                agg = {
                    tripCount: 0,
                    loadedKm: 0,
                    emptyKm: 0,
                };
                driverTripsMap.set(targetDriverId, agg);
            }
            agg.tripCount++;
            const km = typeof trip.routeKm === "number" ? trip.routeKm : parseFloat(trip.routeKm) || 0;
            const loadStatus = String(trip.loadStatus || "EMPTY").trim().toUpperCase();
            if (loadStatus === "LOADED") {
                agg.loadedKm += km;
            } else {
                agg.emptyKm += km;
            }
        }

        // 4. Single-pass driver categorization and performance mapping (O(N))
        const totalDrivers = drivers.length;
        let inactive = 0;
        let blacklisted = 0;
        let guarantorNotAssigned = 0;
        let guarantorPendingVerification = 0;
        let guarantorVerified = 0;

        const now = new Date();
        const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        let licenseExpiringIn1MonthCount = 0;

        let overallLoadedKm = 0;
        let overallEmptyKm = 0;
        let activeDriverCount = 0;
        const driverPerformanceList = [];

        for (const driver of drivers) {
            const statusCode = String(driver.status?.codeValue || "").trim().toLowerCase();
            const isInactive = Boolean(driver.deleted === true || statusCode === "inactive" || driver.lastWorkingDay);
            const isBlacklisted = statusCode === "blacklisted";

            if (isInactive) inactive++;
            if (isBlacklisted) blacklisted++;

            // Guarantor classification
            const gName = driver.guarantorName ? String(driver.guarantorName).trim() : "";
            if (!gName) {
                guarantorNotAssigned++;
            } else {
                const gStatus = String(driver.guarantorVerificationStatus || "").trim().toLowerCase();
                const isGuarantorVerified = Boolean(
                    driver.guarantorApprovedAt ||
                    gStatus === "verified" ||
                    gStatus === "approved"
                );

                if (isGuarantorVerified) {
                    guarantorVerified++;
                } else {
                    guarantorPendingVerification++;
                }
            }

            // License expiring within 30 days (calculated once)
            let isLicenseExpiringIn1Month = false;
            if (driver.licenseValidTill) {
                const validTill = new Date(driver.licenseValidTill);
                if (validTill >= now && validTill <= in30Days) {
                    isLicenseExpiringIn1Month = true;
                    licenseExpiringIn1MonthCount++;
                }
            }

            // Driver Performance metrics
            const tripData = driverTripsMap.get(driver.id) || { tripCount: 0, loadedKm: 0, emptyKm: 0 };
            const loadedKm = Math.round(tripData.loadedKm * 100) / 100;
            const emptyKm = Math.round(tripData.emptyKm * 100) / 100;
            const totalKm = Math.round((loadedKm + emptyKm) * 100) / 100;
            const emptyRunPercent = totalKm > 0 ? Math.round((emptyKm / totalKm) * 10000) / 100 : 0;

            overallLoadedKm += loadedKm;
            overallEmptyKm += emptyKm;
            if (tripData.tripCount > 0) {
                activeDriverCount++;
            }

            // Filter out empty rows unless includeEmpty is true or single driver selected
            if (includeEmpty || driverId || tripData.tripCount > 0 || totalKm > 0 || isLicenseExpiringIn1Month) {
                driverPerformanceList.push({
                    driverId: driver.id,
                    driverName: driver.name,
                    driverCode: driver.code,
                    mobile: driver.mobile || null,
                    licenseNumber: driver.licenseNumber || null,
                    licenseValidTill: driver.licenseValidTill || null,
                    isLicenseExpiringIn1Month,
                    status: driver.status?.codeValue || "Unknown",
                    trips: tripData.tripCount,
                    loadedKm,
                    emptyKm,
                    totalKm,
                    emptyRunPercent,
                });
            }
        }

        const overallTotalKm = Math.round((overallLoadedKm + overallEmptyKm) * 100) / 100;
        const overallLoadedKmFinal = Math.round(overallLoadedKm * 100) / 100;
        const overallEmptyKmFinal = Math.round(overallEmptyKm * 100) / 100;
        const overallEmptyRunPercent = overallTotalKm > 0 ? Math.round((overallEmptyKmFinal / overallTotalKm) * 10000) / 100 : 0;

        return {
            period: periodContext.periodKey,
            startDate: periodContext.startDate,
            endDate: periodContext.endDate,
            registrationStatus: {
                totalDrivers,
                inactive,
                guarantorNotAssigned,
                guarantorPendingVerification,
                guarantorVerified,
                blacklisted,
            },
            driverPerformance: {
                overall: {
                    totalDrivers,
                    activeDrivers: activeDriverCount,
                    totalTrips: trips.length,
                    loadedKm: overallLoadedKmFinal,
                    emptyKm: overallEmptyKmFinal,
                    totalKm: overallTotalKm,
                    emptyRunPercent: overallEmptyRunPercent,
                    licenseExpiringIn1Month: licenseExpiringIn1MonthCount,
                },
                drivers: driverPerformanceList,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "FleetDashboard", "getDriverDashboardSummary");
    }
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * SECTION 3.5: JOBSHEET DASHBOARD HELPERS & SUMMARY
 * ─────────────────────────────────────────────────────────────────────────────
 */

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;
const toNum = (val, def = 0) => {
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? parsed : def;
};

/**
 * 1. Process JobSheet overview: total, open, closed, status & type breakdowns
 */
function computeJobSheetOverview(jobSheets = []) {
    const totalJobSheets = jobSheets.length;
    let openJobSheetsCount = 0;
    let closedJobSheetsCount = 0;
    const statusMap = new Map();
    const typeMap = new Map();

    for (const js of jobSheets) {
        const statusStr = js.status?.codeValue || "Unknown";
        const typeStr = js.type?.codeValue || "General";

        statusMap.set(statusStr, (statusMap.get(statusStr) || 0) + 1);
        typeMap.set(typeStr, (typeMap.get(typeStr) || 0) + 1);

        if (statusStr.toLowerCase().includes("closed")) {
            closedJobSheetsCount++;
        } else {
            openJobSheetsCount++;
        }
    }

    return {
        totalJobSheets,
        openJobSheets: openJobSheetsCount,
        closedJobSheets: closedJobSheetsCount,
        statusBreakdown: Array.from(statusMap.entries()).map(([status, count]) => ({ status, count })),
        typeBreakdown: Array.from(typeMap.entries()).map(([type, count]) => ({ type, count })),
    };
}

/**
 * 2. Process JobSheet turnaround delays: currently overdue vs completed with delay
 */
function computeJobSheetDelayAnalytics(jobSheets = [], now = new Date()) {
    let totalWithDeadline = 0;
    let currentlyOverdueCount = 0;
    let completedWithDelayCount = 0;
    let onTimeCompletedCount = 0;
    const delayedList = [];

    for (const js of jobSheets) {
        if (!js.expectedCompletionDate) continue;

        totalWithDeadline++;
        const expDate = new Date(js.expectedCompletionDate);
        const statusStr = String(js.status?.codeValue || "").toLowerCase();
        const isClosed = statusStr.includes("closed");

        if (!isClosed) {
            // Currently open jobsheet exceeding expected completion deadline
            if (now.getTime() > expDate.getTime()) {
                currentlyOverdueCount++;
                const delayMs = now.getTime() - expDate.getTime();
                const delayHours = round2(delayMs / (1000 * 60 * 60));
                const delayDays = round2(delayHours / 24);

                delayedList.push({
                    jobSheetId: js.id,
                    jobSheetNumber: js.jobSheetNumber,
                    vehicleNumber: js.vehicleNumber,
                    locationName: js.locationName || js.location?.branchName || null,
                    status: js.status?.codeValue || "In Progress",
                    vehicleInDate: js.vehicleInDate,
                    expectedCompletionDate: js.expectedCompletionDate,
                    actualCompletionDate: null,
                    delayType: "CURRENTLY_OVERDUE",
                    delayHours,
                    delayDays,
                });
            }
        } else {
            // Closed jobsheet check against actual completion date
            const actualDate = js.actualCompletionDate
                ? new Date(js.actualCompletionDate)
                : (js.vehicleOutDate ? new Date(js.vehicleOutDate) : null);

            if (actualDate && actualDate.getTime() > expDate.getTime()) {
                completedWithDelayCount++;
                const delayMs = actualDate.getTime() - expDate.getTime();
                const delayHours = round2(delayMs / (1000 * 60 * 60));
                const delayDays = round2(delayHours / 24);

                delayedList.push({
                    jobSheetId: js.id,
                    jobSheetNumber: js.jobSheetNumber,
                    vehicleNumber: js.vehicleNumber,
                    locationName: js.locationName || js.location?.branchName || null,
                    status: js.status?.codeValue || "Operationally Closed",
                    vehicleInDate: js.vehicleInDate,
                    expectedCompletionDate: js.expectedCompletionDate,
                    actualCompletionDate: js.actualCompletionDate,
                    delayType: "CLOSED_WITH_DELAY",
                    delayHours,
                    delayDays,
                });
            } else if (actualDate && actualDate.getTime() <= expDate.getTime()) {
                onTimeCompletedCount++;
            }
        }
    }

    const totalDelayed = currentlyOverdueCount + completedWithDelayCount;
    const delayRatePercent = totalWithDeadline > 0 ? round2((totalDelayed / totalWithDeadline) * 100) : 0;

    // Rank delayed jobsheets by delay severity
    delayedList.sort((a, b) => b.delayHours - a.delayHours);

    return {
        totalEvaluatedWithDeadline: totalWithDeadline,
        totalDelayed,
        currentlyOverdue: currentlyOverdueCount,
        completedWithDelay: completedWithDelayCount,
        onTimeCompleted: onTimeCompletedCount,
        delayRatePercent,
        delayedList: delayedList.slice(0, 20),
    };
}

/**
 * 3. Process Top N items consumed in JobSheets
 */
function computeTopItemsUsed(materialConsumptions = [], topLimit = 5) {
    const itemAggMap = new Map();

    for (const mat of materialConsumptions) {
        const itemId = mat.itemId;
        if (!itemId) continue;

        let agg = itemAggMap.get(itemId);
        if (!agg) {
            agg = {
                itemId,
                itemCode: mat.item?.itemCode || "N/A",
                itemName: mat.item?.itemName || "Unknown Item",
                uom: mat.item?.uom || null,
                groupName: mat.itemGroup?.itemGroupName || null,
                totalConsumedQty: 0,
                totalIssuedQty: 0,
                totalAmount: 0,
                jobSheetIds: new Set(),
            };
            itemAggMap.set(itemId, agg);
        }

        agg.totalConsumedQty += toNum(mat.consumedQty);
        agg.totalIssuedQty += toNum(mat.issuedQty);
        agg.totalAmount += toNum(mat.totalAmount);
        if (mat.jobSheetId) {
            agg.jobSheetIds.add(mat.jobSheetId);
        }
    }

    return Array.from(itemAggMap.values())
        .sort((a, b) => b.totalConsumedQty - a.totalConsumedQty || b.totalAmount - a.totalAmount)
        .slice(0, topLimit)
        .map((item) => ({
            itemId: item.itemId,
            itemCode: item.itemCode,
            itemName: item.itemName,
            uom: item.uom,
            itemGroup: item.groupName,
            totalConsumedQty: round2(item.totalConsumedQty),
            totalIssuedQty: round2(item.totalIssuedQty),
            totalAmount: round2(item.totalAmount),
            jobSheetsCount: item.jobSheetIds.size,
        }));
}

/**
 * 4. Process Top N job work tasks / repairs executed
 */
function computeTopJobWork(workItems = [], topLimit = 5) {
    const workAggMap = new Map();

    for (const wi of workItems) {
        const workItemId = wi.workItemId;
        if (!workItemId) continue;

        let agg = workAggMap.get(workItemId);
        if (!agg) {
            agg = {
                workItemId,
                workItemCode: wi.workItem?.itemCode || "N/A",
                workItemName: wi.workItem?.itemName || "Unknown Work Item",
                workGroup: wi.workGroup?.itemSubGroupName || null,
                assignedCount: 0,
                completedCount: 0,
                pendingCount: 0,
                jobSheetIds: new Set(),
            };
            workAggMap.set(workItemId, agg);
        }

        agg.assignedCount++;
        const statusStr = String(wi.workStatus || "").toLowerCase();
        if (statusStr.includes("complete") || statusStr.includes("done")) {
            agg.completedCount++;
        } else {
            agg.pendingCount++;
        }

        if (wi.jobSheetId) {
            agg.jobSheetIds.add(wi.jobSheetId);
        }
    }

    return Array.from(workAggMap.values())
        .sort((a, b) => b.assignedCount - a.assignedCount || b.completedCount - a.completedCount)
        .slice(0, topLimit)
        .map((work) => ({
            workItemId: work.workItemId,
            workItemCode: work.workItemCode,
            workItemName: work.workItemName,
            workGroup: work.workGroup,
            assignedCount: work.assignedCount,
            completedCount: work.completedCount,
            pendingCount: work.pendingCount,
            jobSheetsCount: work.jobSheetIds.size,
        }));
}

/**
 * 5. Process vehicles due for Preventive Maintenance without an open JobSheet
 */
function computeOverduePMSchedules(pmData = {}, now = new Date()) {
    const activeJobSheetVehicleIds = new Set(
        (pmData.openJobSheets || []).map((js) => js.vehicleId).filter(Boolean)
    );

    // Map latest completed work item date & KM reading by vehicleId + workItemId
    const lastCompletedMap = new Map();
    for (const row of pmData.lastCompletedWorks || []) {
        const key = `${row.vehicleId}:${row.workItemId}`;
        if (!lastCompletedMap.has(key)) {
            lastCompletedMap.set(key, row);
        }
    }

    // Group PM schedule headers by makeId
    const pmScheduleByMakeMap = new Map();
    for (const sched of pmData.pmSchedules || []) {
        if (!sched.makeId) continue;
        const list = pmScheduleByMakeMap.get(sched.makeId) || [];
        list.push(sched);
        pmScheduleByMakeMap.set(sched.makeId, list);
    }

    const vehiclesDueList = [];

    for (const vehicle of pmData.vehicles || []) {
        // Skip vehicle if it currently has an open JobSheet in progress
        if (activeJobSheetVehicleIds.has(vehicle.id)) {
            continue;
        }

        // Match schedule policy for make and model (exact model match or fallback modelId: null)
        const schedulesForMake = pmScheduleByMakeMap.get(vehicle.makeId) || [];
        if (!schedulesForMake.length) continue;

        const exactSchedule = schedulesForMake.find((s) => s.modelId === vehicle.modelId);
        const fallbackSchedule = schedulesForMake.find((s) => !s.modelId);
        const schedule = exactSchedule || fallbackSchedule;
        if (!schedule || !Array.isArray(schedule.details) || !schedule.details.length) {
            continue;
        }

        const effectiveCurrentKm = toNum(vehicle.totalKilometer || vehicle.initialKm);
        const fallbackBaseKm = toNum(vehicle.initialKm);
        const fallbackBaseDate = vehicle.registrationDate || vehicle.initialKmDate || now;

        const overdueWorkItems = [];
        let maxOverdueKm = 0;
        let maxOverdueDays = 0;

        for (const detail of schedule.details) {
            const workItemId = detail.workItemId;
            if (!workItemId) continue;

            const lastCompletedWork = lastCompletedMap.get(`${vehicle.id}:${workItemId}`);
            const lastDoneKm = lastCompletedWork?.kmReading !== null && lastCompletedWork?.kmReading !== undefined
                ? Number(lastCompletedWork.kmReading)
                : fallbackBaseKm;
            const lastDoneDate = lastCompletedWork?.currentDate
                ? new Date(lastCompletedWork.currentDate)
                : new Date(fallbackBaseDate);

            const kmSinceLastDone = Math.max(0, effectiveCurrentKm - lastDoneKm);
            const daysSinceLastDone = Math.max(0, Math.floor((now.getTime() - lastDoneDate.getTime()) / (1000 * 60 * 60 * 24)));

            const dueByRunKm = detail.everyRunKm && detail.everyRunKm > 0 && kmSinceLastDone >= detail.everyRunKm;
            const dueByDays = detail.periodDays && detail.periodDays > 0 && daysSinceLastDone >= detail.periodDays;

            if (dueByRunKm || dueByDays) {
                const itemOverdueKm = dueByRunKm ? round2(kmSinceLastDone - detail.everyRunKm) : 0;
                const itemOverdueDays = dueByDays ? Math.max(0, daysSinceLastDone - detail.periodDays) : 0;

                if (itemOverdueKm > maxOverdueKm) maxOverdueKm = itemOverdueKm;
                if (itemOverdueDays > maxOverdueDays) maxOverdueDays = itemOverdueDays;

                overdueWorkItems.push({
                    workItemId,
                    workItemName: detail.workItem?.itemName || "Scheduled PM Item",
                    workGroup: detail.workGroup?.itemSubGroupName || null,
                    dueByRunKm: Boolean(dueByRunKm),
                    dueByDays: Boolean(dueByDays),
                    everyRunKm: detail.everyRunKm,
                    periodDays: detail.periodDays,
                    kmSinceLastDone: round2(kmSinceLastDone),
                    daysSinceLastDone,
                    overdueKm: itemOverdueKm,
                    overdueDays: itemOverdueDays,
                });
            }
        }

        if (overdueWorkItems.length > 0) {
            vehiclesDueList.push({
                vehicleId: vehicle.id,
                vehicleNumber: vehicle.vehicleNumber,
                make: vehicle.make?.name || null,
                model: vehicle.model?.modelName || null,
                vehicleStatus: vehicle.vehicleStatus?.codeValue || "Available",
                currentKm: round2(effectiveCurrentKm),
                overdueWorkItemsCount: overdueWorkItems.length,
                maxOverdueDays,
                maxOverdueKm: round2(maxOverdueKm),
                overdueWorkItems,
            });
        }
    }

    // Sort overdue vehicles by delay severity
    vehiclesDueList.sort((a, b) => b.maxOverdueDays - a.maxOverdueDays || b.maxOverdueKm - a.maxOverdueKm);

    return {
        totalVehicles: vehiclesDueList.length,
        vehicles: vehiclesDueList,
    };
}

/**
 * 3.5 JobSheet Dashboard Summary Service
 * Aggregates top consumed items, top job work, turnaround delay analytics, and PM overdue compliance.
 */
fleetDashboardService.getJobSheetDashboardSummary = async (body = {}, context = {}) => {
    try {
        const clientId = Number(body.clientId || context.clientId || 1024);
        const companyId = body.companyId || context.companyId || null;
        const locationId = body.locationId || null;
        const vehicleId = body.vehicleId || null;
        const topLimit = Math.max(1, Math.min(20, Number(body.limit) || 5));

        // 1. Resolve period window
        const periodContext = resolvePeriodRange(body.period || "this_month", body.startDate, body.endDate);

        // 2. Fetch all required data concurrently in parallel
        const [
            jobSheets,
            materialConsumptions,
            workItems,
            pmData,
        ] = await Promise.all([
            fleetDashboardRepository.fetchJobSheetsForSummary({
                clientId,
                companyId,
                locationId,
                vehicleId,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
            }),
            fleetDashboardRepository.fetchMaterialConsumptionForJobSheets({
                clientId,
                companyId,
                locationId,
                vehicleId,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
            }),
            fleetDashboardRepository.fetchWorkItemsForJobSheets({
                clientId,
                companyId,
                locationId,
                vehicleId,
                startDate: periodContext.startDate,
                endDate: periodContext.endDate,
            }),
            fleetDashboardRepository.fetchVehiclesAndPMSchedules({
                clientId,
                companyId,
                locationId,
                vehicleId,
            }),
        ]);

        const now = new Date();

        // 3. Process each analytics domain via dedicated pure functions
        const overview = computeJobSheetOverview(jobSheets);
        const delayAnalytics = computeJobSheetDelayAnalytics(jobSheets, now);
        const topItemsUsed = computeTopItemsUsed(materialConsumptions, topLimit);
        const topJobWork = computeTopJobWork(workItems, topLimit);
        const preventiveOverdue = computeOverduePMSchedules(pmData, now);

        // 4. Return consolidated response
        return {
            period: periodContext.periodKey,
            startDate: periodContext.startDate,
            endDate: periodContext.endDate,
            summary: {
                ...overview,
                delayedJobSheets: delayAnalytics.totalDelayed,
                delayRatePercent: delayAnalytics.delayRatePercent,
                vehiclesDueForPmWithoutJobSheet: preventiveOverdue.totalVehicles,
            },
            delayAnalytics,
            preventiveOverdueWithoutJobSheet: preventiveOverdue,
            topItemsUsed,
            topJobWork,
        };
    } catch (err) {
        throw commonErrorHandler(err, "FleetDashboard", "getJobSheetDashboardSummary");
    }
};

module.exports = fleetDashboardService;
