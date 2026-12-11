const customerDashboardRepository = require("./customerDashboard.repository");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");
const AppError = require("../../../shared/errors/AppError");

const customerDashboardService = {};

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;
const toNum = (val, def = 0) => {
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? parsed : def;
};

function parseDateBoundary(value, isEnd = false) {
    if (value === undefined || value === null || value === "") return null;
    const raw = String(value).trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
        ? new Date(`${raw}T${isEnd ? "23:59:59.999" : "00:00:00.000"}Z`)
        : new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
        throw AppError.badRequest("Invalid date format (expected ISO date string)");
    }
    return parsed;
}

/**
 * Resolve start and end dates for dashboard periods
 */
function resolvePeriodRange(period = "all", customStartDate = null, customEndDate = null) {
    if (customStartDate || customEndDate) {
        const startDate = parseDateBoundary(customStartDate, false);
        const endDate = parseDateBoundary(customEndDate, true);
        if (startDate && endDate && startDate > endDate) {
            throw AppError.badRequest("fromDate cannot be greater than toDate");
        }
        return { startDate, endDate, periodKey: "custom" };
    }

    const periodLower = String(period || "all").trim().toLowerCase();

    if (periodLower === "all" || periodLower === "all_time" || periodLower === "lifetime") {
        return { startDate: null, endDate: null, periodKey: "all" };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    let startDate;
    let endDate = endOfToday;

    switch (periodLower) {
        case "today": {
            startDate = startOfToday;
            endDate = endOfToday;
            break;
        }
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
        case "this_quarter":
        case "quarter":
        case "qtr": {
            const currentQuarter = Math.floor(now.getMonth() / 3);
            startDate = new Date(now.getFullYear(), currentQuarter * 3, 1, 0, 0, 0, 0);
            break;
        }
        case "this_year":
        case "year": {
            startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
            break;
        }
        case "custom": {
            throw AppError.badRequest("fromDate or toDate is required when period is 'custom'");
        }
        default: {
            return { startDate: null, endDate: null, periodKey: "all" };
        }
    }

    return { startDate, endDate, periodKey: periodLower };
}

/**
 * Main customer dashboard overview calculation
 */
customerDashboardService.getOverviewSummary = async (body = {}, context = {}) => {
    try {
        const customerId = body.customerId || context.customerId;
        if (!customerId) {
            throw AppError.badRequest("Customer ID (customerId) is required.");
        }

        const clientId = context.clientId || body.clientId;
        const companyId = context.companyId || body.companyId;
        const branchId = body.branchId || context.branchId || null;

        const { startDate, endDate, periodKey } = resolvePeriodRange(
            body.period || "all",
            body.fromDate,
            body.toDate
        );

        // Concurrently fetch all customer-related records
        const [
            customerProfile,
            bookings,
            consignments,
            depsCases,
            contracts,
            trendData,
        ] = await Promise.all([
            customerDashboardRepository.fetchCustomerProfile({ customerId, clientId, companyId }),
            customerDashboardRepository.fetchCustomerBookings({
                customerId,
                clientId,
                companyId,
                startDate,
                endDate,
                branchId,
            }),
            customerDashboardRepository.fetchCustomerConsignments({
                customerId,
                clientId,
                companyId,
                startDate,
                endDate,
                branchId,
            }),
            customerDashboardRepository.fetchCustomerDepsCases({
                customerId,
                clientId,
                companyId,
                startDate,
                endDate,
            }),
            customerDashboardRepository.fetchCustomerContracts({ customerId, clientId, companyId }),
            customerDashboardRepository.fetchMonthlyTrendData({ customerId, clientId, companyId, branchId, monthsBack: 6 }),
        ]);

        if (!customerProfile) {
            throw AppError.notFound(`Customer with ID '${customerId}' not found.`);
        }

        // ─────────────────────────────────────────────────────────────
        // 1. BOOKINGS ANALYTICS
        // ─────────────────────────────────────────────────────────────
        const totalBookings = bookings.length;
        let bookingDraft = 0;
        let bookingConfirmed = 0;
        let bookingCompleted = 0;
        let bookingCancelled = 0;
        let bookingOther = 0;
        let convertedToCNCount = 0;

        let totalBookingWeightKg = 0;
        let totalBookingPackages = 0;
        let totalBookingVolume = 0;
        let totalBookingFreight = 0;

        for (const b of bookings) {
            const statusStr = String(b.brStatus?.codeValue || "").toLowerCase();

            if (statusStr.includes("draft")) bookingDraft++;
            else if (statusStr.includes("confirm")) bookingConfirmed++;
            else if (statusStr.includes("complete") || statusStr.includes("close")) bookingCompleted++;
            else if (statusStr.includes("cancel")) bookingCancelled++;
            else bookingOther++;

            if (b.isGCGenerated === true || b.gcNumber) {
                convertedToCNCount++;
            }

            const wt = toNum(b.totalWeight || b.loadWeight);
            totalBookingWeightKg += wt;
            totalBookingPackages += toNum(b.totalPackages);
            totalBookingVolume += toNum(b.totalVolume);
            totalBookingFreight += toNum(b.TotalAmount || b.freightCharge);
        }

        const bookingConversionRate = totalBookings > 0
            ? round2((convertedToCNCount / totalBookings) * 100)
            : 0;

        // ─────────────────────────────────────────────────────────────
        // 2. CONSIGNMENTS (CN / GC / LR) & OPERATIONS
        // ─────────────────────────────────────────────────────────────
        const totalConsignments = consignments.length;
        let cnInTransit = 0;
        let cnDelivered = 0;
        let cnCancelled = 0;
        let cnActive = 0;

        let totalCnWeightKg = 0;
        let totalCnPackages = 0;
        let totalCnVolume = 0;
        let totalCnFreight = 0;

        // SLA & OTD
        let onTimeDeliveryCount = 0;
        let delayedDeliveryCount = 0;

        // POD Lifecycle
        let podCollectedCount = 0;
        let podVerifiedCount = 0;
        let podPendingCount = 0;
        let podRejectedCount = 0;

        // Billing
        let billedCnCount = 0;
        let unbilledCnCount = 0;
        let unbilledFreightAmount = 0;

        // Lane groupings: "fromCity -> toCity"
        const laneMap = new Map();

        for (const cn of consignments) {
            const statusStr = String(cn.gcStatus?.codeValue || "").toLowerCase();
            const podStr = String(cn.podStatus?.codeValue || "").toLowerCase();
            const billStr = String(cn.billingStatus?.codeValue || "").toLowerCase();

            const isDelivered = statusStr.includes("deliver") || statusStr.includes("complete") || statusStr.includes("closed");
            const isCancelled = statusStr.includes("cancel");
            const isInTransit = statusStr.includes("transit") || statusStr.includes("dispatch") || statusStr.includes("pickup") || statusStr.includes("road");

            if (isDelivered) cnDelivered++;
            else if (isCancelled) cnCancelled++;
            else if (isInTransit) cnInTransit++;

            if (!isDelivered && !isCancelled) {
                cnActive++;
            }

            // Weights & packages
            const wt = toNum(cn.totalWeight || cn.loadWeight);
            totalCnWeightKg += wt;
            totalCnPackages += toNum(cn.totalPackages);
            totalCnVolume += toNum(cn.totalVolume);

            // Freight from charges
            let cnFreight = 0;
            if (Array.isArray(cn.Charge) && cn.Charge.length) {
                for (const c of cn.Charge) {
                    cnFreight += toNum(c.totalAmount || c.chargeValue);
                }
            }
            totalCnFreight += cnFreight;

            // SLA / On-Time Delivery calculation
            if (isDelivered) {
                const deliveryTime = cn.confirmAt ? new Date(cn.confirmAt) : new Date(cn.createdAt);
                const targetDeadline = cn.edd ? new Date(cn.edd) : (cn.rdd ? new Date(cn.rdd) : null);

                if (targetDeadline && !isNaN(targetDeadline.getTime())) {
                    if (deliveryTime.getTime() <= targetDeadline.getTime() + 60 * 60 * 1000) {
                        onTimeDeliveryCount++;
                    } else {
                        delayedDeliveryCount++;
                    }
                } else {
                    onTimeDeliveryCount++;
                }
            }

            // POD Analysis
            if (podStr.includes("verif") || podStr.includes("approv")) {
                podVerifiedCount++;
                podCollectedCount++;
            } else if (podStr.includes("collect") || podStr.includes("upload") || podStr.includes("receiv")) {
                podCollectedCount++;
            } else if (podStr.includes("reject")) {
                podRejectedCount++;
            } else if (isDelivered) {
                podPendingCount++;
            }

            // Billing Status
            if (billStr.includes("billed") && !billStr.includes("unbilled")) {
                billedCnCount++;
            } else {
                unbilledCnCount++;
                unbilledFreightAmount += cnFreight;
            }

            // Top Lanes tracking
            const fromCity = cn.consignor?.city?.name || "Unknown";
            const toCity = cn.consignee?.city?.name || "Unknown";
            const laneKey = `${fromCity} -> ${toCity}`;
            const existingLane = laneMap.get(laneKey) || { fromCity, toCity, count: 0, weightKg: 0, freight: 0 };
            existingLane.count += 1;
            existingLane.weightKg += wt;
            existingLane.freight += cnFreight;
            laneMap.set(laneKey, existingLane);
        }

        const totalEvaluatedDelivered = onTimeDeliveryCount + delayedDeliveryCount;
        const onTimeDeliveryPercent = totalEvaluatedDelivered > 0
            ? round2((onTimeDeliveryCount / totalEvaluatedDelivered) * 100)
            : 100;

        const podCompliancePercent = cnDelivered > 0
            ? round2((podCollectedCount / cnDelivered) * 100)
            : 100;

        // ─────────────────────────────────────────────────────────────
        // 3. QUALITY, CLAIMS & DEPS
        // ─────────────────────────────────────────────────────────────
        const totalDepsCases = depsCases.length;
        let totalClaimAmount = 0;
        let totalSettledAmount = 0;
        let totalIncidentItems = 0;

        for (const d of depsCases) {
            totalClaimAmount += toNum(d.totalClaimAmount);
            totalSettledAmount += toNum(d.totalSettledAmount);
            totalIncidentItems += toNum(d.totalIncidents, 1);
        }

        const safeDeliveryPercent = totalConsignments > 0
            ? round2((Math.max(0, totalConsignments - totalDepsCases) / totalConsignments) * 100)
            : 100;

        // ─────────────────────────────────────────────────────────────
        // 4. TOP SHIPPING LANES
        // ─────────────────────────────────────────────────────────────
        const topLanes = Array.from(laneMap.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
            .map((lane) => ({
                fromCity: lane.fromCity,
                toCity: lane.toCity,
                lane: `${lane.fromCity} → ${lane.toCity}`,
                shipmentCount: lane.count,
                totalWeightMT: round2(lane.weightKg / 1000),
                totalFreight: round2(lane.freight),
            }));

        // ─────────────────────────────────────────────────────────────
        // 5. CONTRACTS & CREDIT EXPOSURE
        // ─────────────────────────────────────────────────────────────
        const creditLimit = toNum(customerProfile.creditLimit);
        const creditUtilized = round2(unbilledFreightAmount);
        const creditAvailable = creditLimit > 0 ? round2(Math.max(0, creditLimit - creditUtilized)) : null;
        const creditUtilizationPercent = creditLimit > 0 ? round2((creditUtilized / creditLimit) * 100) : 0;

        const now = new Date();
        const contractList = contracts.map((c) => {
            const endDate = new Date(c.contractEndDate);
            const daysRemaining = Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            return {
                id: c.id,
                contractName: c.contractName,
                version: c.contractVersion,
                startDate: c.contractStartDate,
                endDate: c.contractEndDate,
                isActive: Boolean(c.isActive),
                status: c.status?.codeValue || "Active",
                daysRemaining,
                isExpiringSoon: daysRemaining > 0 && daysRemaining <= 30,
            };
        });

        // ─────────────────────────────────────────────────────────────
        // 6. MONTHLY PERFORMANCE TREND (Last 6 Months)
        // ─────────────────────────────────────────────────────────────
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const trendMap = new Map();

        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const key = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
            trendMap.set(key, { month: key, bookings: 0, consignments: 0, revenue: 0, weightMT: 0 });
        }

        for (const mb of trendData.monthlyBookings) {
            const d = new Date(mb.brDateTime);
            const key = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
            if (trendMap.has(key)) {
                const item = trendMap.get(key);
                item.bookings += 1;
                item.revenue += toNum(mb.TotalAmount);
                item.weightMT += toNum(mb.totalWeight) / 1000;
            }
        }

        for (const mc of trendData.monthlyCNs) {
            const d = new Date(mc.gcDate);
            const key = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
            if (trendMap.has(key)) {
                const item = trendMap.get(key);
                item.consignments += 1;
                let fr = 0;
                if (Array.isArray(mc.Charge)) {
                    for (const c of mc.Charge) fr += toNum(c.totalAmount);
                }
                item.revenue += fr;
                item.weightMT += toNum(mc.totalWeight) / 1000;
            }
        }

        const monthlyTrend = Array.from(trendMap.values()).map((t) => ({
            month: t.month,
            bookings: t.bookings,
            consignments: t.consignments,
            revenue: round2(t.revenue),
            weightMT: round2(t.weightMT),
        }));

        // ─────────────────────────────────────────────────────────────
        // RETURN CONSOLIDATED RESPONSE
        // ─────────────────────────────────────────────────────────────
        return {
            customer: {
                id: customerProfile.id,
                name: customerProfile.name,
                code: customerProfile.code,
                nameCode: customerProfile.nameCode,
                mobile: customerProfile.mobile,
                email: customerProfile.email,
                panNo: customerProfile.panNo,
                city: customerProfile.city?.name || null,
                state: customerProfile.state?.name || null,
                accountManager: customerProfile.accountManager?.name || null,
                creditLimit,
                creditUtilized,
                creditAvailable,
                creditUtilizationPercent,
            },
            period: {
                appliedPeriod: periodKey,
                startDate: startDate ? startDate.toISOString() : null,
                endDate: endDate ? endDate.toISOString() : null,
            },
            kpiSummary: {
                totalBookings,
                totalConsignments,
                activeShipments: cnActive,
                deliveredShipments: cnDelivered,
                cancelledShipments: cnCancelled,
                totalWeightKg: round2(totalCnWeightKg || totalBookingWeightKg),
                totalWeightMT: round2((totalCnWeightKg || totalBookingWeightKg) / 1000),
                totalPackages: totalCnPackages || totalBookingPackages,
                totalVolume: round2(totalCnVolume || totalBookingVolume),
                totalFreightRevenue: round2(totalCnFreight || totalBookingFreight),
                bookingToCnConversionPercent: bookingConversionRate,
            },
            bookingsBreakdown: {
                total: totalBookings,
                draft: bookingDraft,
                confirmed: bookingConfirmed,
                completed: bookingCompleted,
                cancelled: bookingCancelled,
                other: bookingOther,
                convertedToCN: convertedToCNCount,
            },
            consignmentsBreakdown: {
                total: totalConsignments,
                active: cnActive,
                inTransit: cnInTransit,
                delivered: cnDelivered,
                cancelled: cnCancelled,
            },
            slaPerformance: {
                onTimeDeliveryPercent,
                onTimeCount: onTimeDeliveryCount,
                delayedCount: delayedDeliveryCount,
                totalDeliveredEvaluated: totalEvaluatedDelivered,
            },
            podAndBilling: {
                totalDelivered: cnDelivered,
                podCollected: podCollectedCount,
                podVerified: podVerifiedCount,
                podPending: podPendingCount,
                podRejected: podRejectedCount,
                podCompliancePercent,
                billedCount: billedCnCount,
                unbilledCount: unbilledCnCount,
                unbilledFreightAmount: round2(unbilledFreightAmount),
            },
            qualityAndClaims: {
                safeDeliveryPercent,
                totalDepsCases,
                totalIncidentItems,
                totalClaimAmount: round2(totalClaimAmount),
                totalSettledAmount: round2(totalSettledAmount),
            },
            topLanes,
            contracts: contractList,
            monthlyTrend,
        };
    } catch (err) {
        throw commonErrorHandler(err, "CustomerDashboard", "getOverviewSummary");
    }
};

const formatDateOnly = (value) => {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const formatDateTimeIso = (value) => {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19);
};

const classifyCnStatus = (cn, now = new Date()) => {
    const statusStr = String(cn.gcStatus?.codeValue || "").toLowerCase();
    const isDelivered = statusStr.includes("deliver") || statusStr.includes("complete") || statusStr.includes("closed");
    const isCancelled = statusStr.includes("cancel");
    const isInTransit = statusStr.includes("transit") || statusStr.includes("dispatch") || statusStr.includes("pickup") || statusStr.includes("road");
    const deadline = cn.edd ? new Date(cn.edd) : (cn.rdd ? new Date(cn.rdd) : null);
    const isDelayed = !isDelivered && !isCancelled && deadline && !Number.isNaN(deadline.getTime()) && deadline < now;

    return { isDelivered, isCancelled, isInTransit, isDelayed };
};

customerDashboardService.getDashboard = async (body = {}, context = {}) => {
    try {
        const customerId = body.customerId || context.customerId;
        if (!customerId) {
            throw AppError.badRequest("Customer ID (customerId) is required.");
        }

        const clientId = context.clientId || body.clientId;
        const companyId = context.companyId || body.companyId;
        const branchId = body.branchId || context.branchId || null;
        const monthsBack = Math.max(1, Math.min(12, Number(body.monthsBack || 5)));

        const { startDate, endDate } = resolvePeriodRange(
            body.period || "all",
            body.fromDate,
            body.toDate
        );

        const [
            customerProfile,
            bookings,
            consignments,
            trendData,
            recentTracks,
        ] = await Promise.all([
            customerDashboardRepository.fetchCustomerProfile({ customerId, clientId, companyId }),
            customerDashboardRepository.fetchCustomerBookings({
                customerId,
                clientId,
                companyId,
                startDate,
                endDate,
                branchId,
            }),
            customerDashboardRepository.fetchCustomerConsignments({
                customerId,
                clientId,
                companyId,
                startDate,
                endDate,
                branchId,
            }),
            customerDashboardRepository.fetchMonthlyTrendData({
                customerId,
                clientId,
                companyId,
                branchId,
                monthsBack,
            }),
            customerDashboardRepository.fetchCustomerRecentTracking({
                customerId,
                clientId,
                companyId,
                branchId,
                limit: 30,
            }),
        ]);

        if (!customerProfile) {
            throw AppError.notFound(`Customer with ID '${customerId}' not found.`);
        }

        const now = new Date();
        let activeShipments = 0;
        let inTransit = 0;
        let delivered = 0;
        let pending = 0;
        let delayed = 0;
        let totalPackages = 0;
        let totalWeight = 0;
        let totalDistance = 0;
        let weightUnit = "KG";

        const latestTrackByGcId = new Map();
        for (const tr of recentTracks) {
            if (tr.gcId && !latestTrackByGcId.has(tr.gcId)) {
                latestTrackByGcId.set(tr.gcId, tr);
            }
        }

        const liveTracking = [];
        for (const cn of consignments) {
            const { isDelivered, isCancelled, isInTransit, isDelayed } = classifyCnStatus(cn, now);

            if (isDelivered) {
                delivered += 1;
            } else if (!isCancelled) {
                activeShipments += 1;
                if (isInTransit) {
                    inTransit += 1;
                    if (liveTracking.length < 5) {
                        const latestTrack = latestTrackByGcId.get(cn.id);
                        const origin = cn.consignor?.city?.name || null;
                        const destination = cn.consignee?.city?.name || null;
                        liveTracking.push({
                            cnNumber: cn.gcNumber,
                            origin,
                            destination,
                            currentLocation:
                                latestTrack?.locationName ||
                                latestTrack?.toLocation?.branchName ||
                                latestTrack?.fromBranch?.branchName ||
                                origin,
                            status: cn.gcStatus?.codeValue || "In Transit",
                            expectedDeliveryDate: formatDateOnly(cn.edd || cn.rdd),
                        });
                    }
                } else {
                    pending += 1;
                }
                if (isDelayed) {
                    delayed += 1;
                }
            }

            totalPackages += toNum(cn.totalPackages);
            totalWeight += toNum(cn.totalWeight || cn.loadWeight);
            totalDistance += toNum(cn.totalDistance);
            if (cn.loadWeightUom) {
                weightUnit = cn.loadWeightUom;
            }
        }

        // Build upcomingShipments from non-delivered/non-cancelled bookings
        const upcomingShipments = [];
        for (const bk of bookings) {
            const statusStr = String(bk.brStatus?.codeValue || "").toLowerCase();
            if (statusStr.includes("cancel") || statusStr.includes("deliver") || statusStr.includes("complete")) {
                continue;
            }
            upcomingShipments.push({
                bookingNo: bk.bookingNo,
                cnNumber: bk.gcNumber || null,
                origin: bk.consignor?.city?.name || null,
                destination: bk.consignee?.city?.name || null,
                pickupDate: formatDateOnly(bk.brDateTime || bk.rdd),
                status: bk.brStatus?.codeValue || "Pending",
            });
            if (upcomingShipments.length >= 5) break;
        }

        // Build monthly shipmentPerformance
        const monthBuckets = [];
        const bucketMap = new Map();
        const refDate = new Date();
        for (let i = monthsBack - 1; i >= 0; i--) {
            const d = new Date(refDate.getFullYear(), refDate.getMonth() - i, 1);
            const key = `${d.getFullYear()}-${d.getMonth()}`;
            const label = d.toLocaleString("en-US", { month: "long" });
            const entry = { label, bookings: 0, deliveries: 0 };
            monthBuckets.push(entry);
            bucketMap.set(key, entry);
        }

        for (const bk of trendData.monthlyBookings || []) {
            if (!bk.brDateTime) continue;
            const d = new Date(bk.brDateTime);
            const bucket = bucketMap.get(`${d.getFullYear()}-${d.getMonth()}`);
            if (bucket) bucket.bookings += 1;
        }

        for (const cn of trendData.monthlyCNs || []) {
            if (!cn.gcDate) continue;
            const statusStr = String(cn.gcStatus?.codeValue || "").toLowerCase();
            const isDelivered = statusStr.includes("deliver") || statusStr.includes("complete") || statusStr.includes("closed");
            if (!isDelivered) continue;
            const d = new Date(cn.gcDate);
            const bucket = bucketMap.get(`${d.getFullYear()}-${d.getMonth()}`);
            if (bucket) bucket.deliveries += 1;
        }

        const recentActivities = recentTracks.slice(0, 5).map((tr) => ({
            cnNumber: tr.cnNumber,
            activity: tr.eventTitle || tr.status,
            description: tr.remarks || tr.status,
            dateTime: formatDateTimeIso(tr.timeStamp),
        }));

        return {
            summary: {
                totalBookings: {
                    count: bookings.length,
                    label: "Total Bookings",
                    description: "All-time bookings",
                    icon: "pi pi-box",
                    color: "blue",
                },
                activeShipments: {
                    count: activeShipments,
                    label: "Active Shipments",
                    description: "Currently active shipments",
                    icon: "pi pi-truck",
                    color: "orange",
                },
                inTransit: {
                    count: inTransit,
                    label: "In Transit",
                    description: "Currently in transit",
                    icon: "pi pi-send",
                    color: "purple",
                },
                delivered: {
                    count: delivered,
                    label: "Delivered",
                    description: "Successfully delivered shipments",
                    icon: "pi pi-check-circle",
                    color: "green",
                },
            },
            shipmentAnalytics: {
                shipmentPerformance: {
                    labels: monthBuckets.map((m) => m.label),
                    bookings: monthBuckets.map((m) => m.bookings),
                    deliveries: monthBuckets.map((m) => m.deliveries),
                },
                shipmentDistribution: {
                    delivered,
                    inTransit,
                    pending,
                    delayed,
                },
                shipmentOverview: {
                    totalPackages,
                    totalWeight: round2(totalWeight),
                    weightUnit,
                    totalDistance: round2(totalDistance),
                    distanceUnit: "KM",
                },
            },
            operationalDetails: {
                upcomingShipments,
                liveTracking,
                recentActivities,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, "CustomerDashboard", "getDashboard");
    }
};

module.exports = customerDashboardService;
