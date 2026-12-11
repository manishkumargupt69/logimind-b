const moment = require("moment");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const bookingDashboardRepository = require("./bookingDashboard.repository");

const bookingDashboardService = {};

const ORDER_STATUS_KEYS = [
    "DRAFT",
    "SUBMITTED",
    "CONFIRMED",
    "PICKED",
    "IN_TRANSIT",
    "DELIVERED",
    "BILLED",
    "CANCELLED",
];

const DELAY_REASON_RULES = [
    { key: "TRAFFIC_ROAD_CLOSURE", patterns: ["traffic", "road", "jam", "closure", "block"] },
    { key: "VEHICLE_BREAKDOWN", patterns: ["breakdown", "break down", "mechanical", "engine", "puncture", "tyre"] },
    { key: "CUSTOMER_UNAVAILABLE", patterns: ["customer", "consignee", "unavailable", "closed", "refus"] },
    { key: "WEATHER", patterns: ["weather", "rain", "flood", "fog", "storm"] },
    { key: "EWAY_BILL_PERMIT", patterns: ["eway", "e-way", "permit", "border", "checkpost", "rto", "doc"] },
    { key: "LABOUR_SHORTAGE", patterns: ["labour", "labor", "unloading", "loading", "manpower"] },
];

const toNum = (val, fallback = 0) => {
    const num = Number(val);
    return Number.isFinite(num) ? num : fallback;
};

const round1 = (val) => Math.round((toNum(val) + Number.EPSILON) * 10) / 10;
const round2 = (val) => Math.round((toNum(val) + Number.EPSILON) * 100) / 100;

function resolveDateRange(body = {}) {
    const period = String(body.period || "all").trim().toLowerCase();
    const now = moment();
    let start = null;
    let end = null;

    if (body.fromDate || body.toDate) {
        start = body.fromDate ? moment(body.fromDate).startOf("day") : null;
        end = body.toDate ? moment(body.toDate).endOf("day") : null;
        if ((start && !start.isValid()) || (end && !end.isValid())) {
            throw AppError.badRequest("Invalid fromDate or toDate");
        }
    } else if (period === "today") {
        start = now.clone().startOf("day");
        end = now.clone().endOf("day");
    } else if (period === "yesterday") {
        start = now.clone().subtract(1, "day").startOf("day");
        end = now.clone().subtract(1, "day").endOf("day");
    } else if (period === "this_week") {
        start = now.clone().startOf("week");
        end = now.clone().endOf("week");
    } else if (period === "this_month") {
        start = now.clone().startOf("month");
        end = now.clone().endOf("month");
    } else if (period === "this_quarter") {
        start = now.clone().startOf("quarter");
        end = now.clone().endOf("quarter");
    } else if (period === "this_year") {
        start = now.clone().startOf("year");
        end = now.clone().endOf("year");
    }

    const label = start && end
        ? (start.format("MMM YYYY") === end.format("MMM YYYY")
            ? start.format("MMM YYYY")
            : `${start.format("DD MMM YYYY")} - ${end.format("DD MMM YYYY")}`)
        : "All Time";

    return {
        startDate: start ? start.toDate() : null,
        endDate: end ? end.toDate() : null,
        periodMeta: {
            label,
            from: start ? start.format("YYYY-MM-DD") : null,
            to: end ? end.format("YYYY-MM-DD") : null,
        },
    };
}

function classifyOrderFlags(booking) {
    const gc = booking.gc;
    const rawStatus = String(gc?.gcStatus?.codeValue || booking.brStatus?.codeValue || "").toLowerCase();
    const billStatus = String(gc?.billingStatus?.codeValue || "").toLowerCase();

    const isCancelled = rawStatus.includes("cancel");
    const isDelivered = !isCancelled && (
        rawStatus.includes("deliver") ||
        rawStatus.includes("complete") ||
        rawStatus.includes("closed")
    );
    const isInTransit = !isCancelled && !isDelivered && (
        rawStatus.includes("transit") ||
        rawStatus.includes("dispatch") ||
        rawStatus.includes("road")
    );
    const isPicked = !isCancelled && !isDelivered && !isInTransit && rawStatus.includes("pick");
    const isConfirmed = !isCancelled && !isDelivered && !isInTransit && !isPicked && rawStatus.includes("confirm");
    const isSubmitted = !isCancelled && !isDelivered && !isInTransit && !isPicked && !isConfirmed && rawStatus.includes("submit");
    const isDraft = !isCancelled && !isDelivered && !isInTransit && !isPicked && !isConfirmed && !isSubmitted;
    const isBilled = (billStatus.includes("billed") && !billStatus.includes("unbilled")) || rawStatus.includes("billed");

    return {
        isDraft,
        isSubmitted,
        isConfirmed,
        isPicked,
        isInTransit,
        isDelivered,
        isBilled,
        isCancelled,
    };
}

function isDeliveredOnTime(booking) {
    const gc = booking.gc;
    const deliveryTime = new Date(gc?.confirmAt || gc?.createdAt || booking.confirmAt || booking.updateAt || booking.createdAt);
    const deadlineRaw = gc?.edd || gc?.rdd || booking.edd || booking.rdd;
    if (!deadlineRaw) return true;
    const deadline = new Date(deadlineRaw);
    if (Number.isNaN(deadline.getTime())) return true;
    return deliveryTime.getTime() <= deadline.getTime() + 60 * 60 * 1000;
}

function isRunningOnTime(booking, nowMs) {
    const gc = booking.gc;
    const deadlineRaw = gc?.edd || gc?.rdd || booking.edd || booking.rdd;
    if (!deadlineRaw) return true;
    const deadline = new Date(deadlineRaw);
    if (Number.isNaN(deadline.getTime())) return true;
    return nowMs <= deadline.getTime();
}

function getBookingRevenue(booking) {
    const totalAmount = toNum(booking.TotalAmount);
    if (totalAmount > 0) return totalAmount;
    const freightCharge = toNum(booking.freightCharge);
    if (freightCharge > 0) return freightCharge;
    const gcCharges = Array.isArray(booking.gc?.Charge)
        ? booking.gc.Charge.reduce((sum, c) => sum + toNum(c.totalAmount || c.chargeValue), 0)
        : 0;
    return gcCharges;
}

function normalizeServiceKey(serviceType) {
    const rawName = typeof serviceType === "string"
        ? serviceType
        : (serviceType?.serviceName?.itemName || serviceType?.nameCode || serviceType?.serviceCode);
    if (!rawName) return "UNSPECIFIED";
    return String(rawName).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function classifyDelayReason(text) {
    const lower = String(text || "").toLowerCase();
    for (const rule of DELAY_REASON_RULES) {
        if (rule.patterns.some((p) => lower.includes(p))) {
            return rule.key;
        }
    }
    return null;
}

bookingDashboardService.getOrdersDashboard = async (body = {}, scope = {}) => {
    try {
        const { clientId, companyId, branchId } = scope;
        const { startDate, endDate, periodMeta } = resolveDateRange(body);

        const requestedCustomer = scope.customerId
            ? await bookingDashboardRepository.fetchCustomerById({
                customerId: scope.customerId,
                clientId,
                companyId,
            })
            : null;

        const filterCustomerId = requestedCustomer?.id || scope.customerId || null;

        const [bookings, trips, counsellingIncidents, depsIncidents] = await Promise.all([
            bookingDashboardRepository.fetchBookingsForDashboard({
                clientId,
                companyId,
                branchId,
                customerId: filterCustomerId,
                startDate,
                endDate,
            }),
            bookingDashboardRepository.fetchTripsForDashboard({
                clientId,
                companyId,
                branchId,
                customerId: filterCustomerId,
                startDate,
                endDate,
            }),
            bookingDashboardRepository.fetchCounsellingIncidents({
                clientId,
                companyId,
                startDate,
                endDate,
            }),
            bookingDashboardRepository.fetchDepsAccidentIncidents({
                clientId,
                companyId,
                startDate,
                endDate,
            }),
        ]);

        // Map trip cost by tripId
        const tripCostMap = new Map();
        const delayReasonCounts = new Map();
        let totalDelayedTrips = 0;
        let transhipmentCount = 0;

        for (const trip of trips) {
            const dealCost = (trip.tripDeals || []).reduce((s, d) => s + toNum(d.finalDealAmount), 0);
            const expenseCost = (trip.tripExpenseRequests || []).reduce(
                (s, e) => s + toNum(e.approvedAmount || e.expenseAmount),
                0
            );
            const ormCost = (trip.ormHeaders || []).reduce(
                (s, o) => s + toNum(o.approvedAmount || o.approxAmount),
                0
            );
            tripCostMap.set(trip.id, dealCost + expenseCost + ormCost);

            const isTranshipment =
                String(trip.entrySource || "").toLowerCase() === "transhipment" ||
                (trip.tripEvents || []).some(
                    (ev) => String(ev.eventCode || "").toUpperCase() === "TRANSHIPMENT"
                );
            if (isTranshipment) transhipmentCount++;

            let tripDelayed = false;
            for (const ev of trip.tripEvents || []) {
                const combined = `${ev.eventCode || ""} ${ev.eventName || ""} ${ev.remark || ""}`;
                const reasonKey = classifyDelayReason(combined);
                if (reasonKey || combined.toLowerCase().includes("delay")) {
                    const finalKey = reasonKey || "OTHER";
                    delayReasonCounts.set(finalKey, (delayReasonCounts.get(finalKey) || 0) + 1);
                    tripDelayed = true;
                }
            }
            if (tripDelayed) totalDelayedTrips++;
        }

        // Order status, performance, financials, and customer grouping
        const statusCounts = Object.fromEntries(ORDER_STATUS_KEYS.map((k) => [k, 0]));
        let deliveredOnTime = 0;
        let deliveredLate = 0;
        let runningOnTime = 0;
        let runningLate = 0;

        let totalRevenue = 0;
        let totalCost = 0;
        const serviceStats = new Map();
        const locationStats = new Map();
        const customerOrderMap = new Map();

        const nowMs = Date.now();

        for (const booking of bookings) {
            const flags = classifyOrderFlags(booking);
            if (flags.isDraft) statusCounts.DRAFT++;
            if (flags.isSubmitted) statusCounts.SUBMITTED++;
            if (flags.isConfirmed) statusCounts.CONFIRMED++;
            if (flags.isPicked) statusCounts.PICKED++;
            if (flags.isInTransit) statusCounts.IN_TRANSIT++;
            if (flags.isDelivered) statusCounts.DELIVERED++;
            if (flags.isBilled) statusCounts.BILLED++;
            if (flags.isCancelled) statusCounts.CANCELLED++;

            if (flags.isDelivered) {
                if (isDeliveredOnTime(booking)) deliveredOnTime++;
                else deliveredLate++;
            } else if (flags.isInTransit) {
                if (isRunningOnTime(booking, nowMs)) runningOnTime++;
                else runningLate++;
            }

            const revenue = getBookingRevenue(booking);
            const tripIds = new Set((booking.gc?.bookingJobs || []).map((j) => j.tripId).filter(Boolean));
            let bookingCost = 0;
            for (const tid of tripIds) {
                bookingCost += tripCostMap.get(tid) || 0;
            }

            totalRevenue += revenue;
            totalCost += bookingCost;

            const serviceKey = normalizeServiceKey(booking.transportServiceType);
            const srv = serviceStats.get(serviceKey) || { revenue: 0, cost: 0 };
            srv.revenue += revenue;
            srv.cost += bookingCost;
            serviceStats.set(serviceKey, srv);

            const locationName =
                booking.servingBranch?.city?.name ||
                booking.servingBranch?.branchName ||
                booking.bookingBranch?.city?.name ||
                booking.bookingBranch?.branchName ||
                "Unknown";
            const loc = locationStats.get(locationName) || { revenue: 0, cost: 0 };
            loc.revenue += revenue;
            loc.cost += bookingCost;
            locationStats.set(locationName, loc);

            if (booking.customerId) {
                const custEntry = customerOrderMap.get(booking.customerId) || {
                    customerId: booking.customer?.code || booking.customerCode || booking.customerId,
                    customerName: booking.customer?.name || booking.customerName,
                    bookings: [],
                    revenue: 0,
                    cost: 0,
                };
                custEntry.bookings.push({ booking, flags });
                custEntry.revenue += revenue;
                custEntry.cost += bookingCost;
                customerOrderMap.set(booking.customerId, custEntry);
            }
        }

        const totalDelivered = deliveredOnTime + deliveredLate;
        const totalRunning = runningOnTime + runningLate;
        const calcProfitability = (rev, cost) => (rev > 0 ? round1(((rev - cost) / rev) * 100) : 0);

        const byService = Array.from(serviceStats.entries()).map(([service, s]) => ({
            service,
            profitabilityPercent: calcProfitability(s.revenue, s.cost),
        }));

        const byLocation = Array.from(locationStats.entries())
            .sort((a, b) => b[1].revenue - a[1].revenue)
            .slice(0, 10)
            .map(([location, l]) => ({
                location,
                profitabilityPercent: calcProfitability(l.revenue, l.cost),
            }));

        // Customer performance
        let selectedCustomerEntry = null;
        if (requestedCustomer) {
            selectedCustomerEntry = customerOrderMap.get(requestedCustomer.id) || {
                customerId: requestedCustomer.code || requestedCustomer.id,
                customerName: requestedCustomer.name,
                bookings: [],
                revenue: 0,
                cost: 0,
            };
        } else if (customerOrderMap.size > 0) {
            selectedCustomerEntry = Array.from(customerOrderMap.values()).sort(
                (a, b) => b.revenue - a.revenue || b.bookings.length - a.bookings.length
            )[0];
        }

        let custDelivered = 0;
        let custOnTime = 0;
        let custLate = 0;
        let custCancelled = 0;
        if (selectedCustomerEntry) {
            for (const item of selectedCustomerEntry.bookings) {
                if (item.flags.isDelivered) {
                    custDelivered++;
                    if (isDeliveredOnTime(item.booking)) custOnTime++;
                    else custLate++;
                } else if (item.flags.isCancelled) {
                    custCancelled++;
                }
            }
        }

        // Trip accidents (Minor / Major / Transhipments)
        let minorCount = 0;
        let majorCount = 0;
        for (const inc of counsellingIncidents) {
            const cat = String(inc.incidentCategory?.codeValue || "").toLowerCase();
            if (cat.includes("minor")) minorCount++;
            else if (cat.includes("major")) majorCount++;
        }
        for (const inc of depsIncidents) {
            const sev = String(inc.damageSeverity || "").toLowerCase();
            if (sev.includes("minor")) minorCount++;
            else if (sev.includes("major")) majorCount++;
        }

        const totalTrips = trips.length;
        const pctOfTrips = (count) => (totalTrips > 0 ? round2((count / totalTrips) * 100) : 0);

        const delayItems = Array.from(delayReasonCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([reason, count]) => ({ reason, count }));

        return {
            dashboard: "ORDERS_DASHBOARD",
            orderStatus: {
                total: bookings.length,
                items: ORDER_STATUS_KEYS.map((status) => ({
                    status,
                    count: statusCounts[status],
                })),
            },
            orderPerformance: {
                deliveredOnTime: {
                    count: deliveredOnTime,
                    percent: totalDelivered > 0 ? round1((deliveredOnTime / totalDelivered) * 100) : 0,
                },
                deliveredLate: {
                    count: deliveredLate,
                    percent: totalDelivered > 0 ? round1((deliveredLate / totalDelivered) * 100) : 0,
                },
                runningOnTime: {
                    count: runningOnTime,
                    percentOfInTransit: totalRunning > 0 ? round1((runningOnTime / totalRunning) * 100) : 0,
                },
                runningLate: {
                    count: runningLate,
                    percentOfInTransit: totalRunning > 0 ? round1((runningLate / totalRunning) * 100) : 0,
                },
            },
            financialPerformance: {
                currency: "INR",
                revenue: round2(totalRevenue),
                overallProfitabilityPercent: calcProfitability(totalRevenue, totalCost),
                byService,
                byLocation,
            },
            customerPerformance: {
                filters: {
                    customerId: selectedCustomerEntry?.customerId || null,
                    customerName: selectedCustomerEntry?.customerName || null,
                    period: periodMeta,
                },
                totalOrders: selectedCustomerEntry?.bookings.length || 0,
                delivered: custDelivered,
                deliveredOnTime: custOnTime,
                deliveredLate: custLate,
                cancelled: custCancelled,
                revenue: round2(selectedCustomerEntry?.revenue || 0),
                profitabilityPercent: calcProfitability(
                    selectedCustomerEntry?.revenue || 0,
                    selectedCustomerEntry?.cost || 0
                ),
            },
            tripDelayReasons: {
                totalDelayedTrips,
                items: delayItems,
            },
            tripAccidents: {
                totalTrips,
                minor: {
                    count: minorCount,
                    percentOfTrips: pctOfTrips(minorCount),
                },
                major: {
                    count: majorCount,
                    percentOfTrips: pctOfTrips(majorCount),
                },
                transhipments: {
                    count: transhipmentCount,
                    percentOfTrips: pctOfTrips(transhipmentCount),
                },
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "OM_BR_Header", "getOrdersDashboard");
    }
};

module.exports = bookingDashboardService;
