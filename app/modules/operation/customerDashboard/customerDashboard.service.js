const customerDashboardRepository = require("./customerDashboard.repository");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");
const AppError = require("../../../shared/errors/AppError");

const customerDashboardService = {};

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;
const toNum = (val, def = 0) => {
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? parsed : def;
};

/**
 * Resolve start and end dates for dashboard periods
 */
function resolvePeriodRange(period = "this_month", customStartDate = null, customEndDate = null) {
    const periodLower = String(period || "this_month").trim().toLowerCase();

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
            if (!customStartDate || !customEndDate) {
                throw AppError.badRequest("startDate and endDate are required when period is 'custom'");
            }
            startDate = new Date(customStartDate);
            endDate = new Date(customEndDate);
            if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                throw AppError.badRequest("Invalid startDate or endDate format (expected ISO date string)");
            }
            if (startDate > endDate) {
                throw AppError.badRequest("startDate cannot be greater than endDate");
            }
            break;
        }
        default: {
            startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
            break;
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
        const branchId = body.branchId || null;

        const { startDate, endDate, periodKey } = resolvePeriodRange(
            body.period || "this_month",
            body.startDate,
            body.endDate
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
            customerDashboardRepository.fetchMonthlyTrendData({ customerId, clientId, companyId, monthsBack: 6 }),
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

module.exports = customerDashboardService;
