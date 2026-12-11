const haversine = (lat1, lon1, lat2, lon2) => {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
        * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const msToHHMM = (ms) => {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return `${h}h ${m}m`;
};

const GPS_OFFLINE_THRESHOLD_MS = 30 * 60 * 1000;

const isOnline = (trackingTime) => {
    if (!trackingTime) {
        return false;
    }
    return (Date.now() - new Date(trackingTime)) < GPS_OFFLINE_THRESHOLD_MS;
};

const deriveLiveGpsStatus = (vehicle) => {
    if (!vehicle.gpsProvider) {
        return "No GPS";
    }

    if (!isOnline(vehicle.trackingTime)) {
        return "Offline";
    }

    return Number(vehicle.speed) > 0 ? "Running" : "Stopped";
};

function processHistory(locations) {
    const movements = [];
    const stoppages = [];
    let totalDistanceKm = 0;
    let runningMs = 0;
    let stoppedMs = 0;
    let idleMs = 0;
    let currentSegment = null;

    for (let i = 0; i < locations.length; i += 1) {
        const curr = locations[i];
        const prev = locations[i - 1];

        if (prev) {
            const distKm = haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
            const timeDiffMs = new Date(curr.trackingTime) - new Date(prev.trackingTime);
            totalDistanceKm += distKm;

            if (curr.speed > 5) {
                runningMs += timeDiffMs;
            } else if (curr.speed > 0) {
                idleMs += timeDiffMs;
            } else {
                stoppedMs += timeDiffMs;
            }
        }

        const status = curr.speed > 5 ? "Running" : curr.speed > 0 ? "Idle" : "Stopped";

        if (!currentSegment || currentSegment.status !== status) {
            if (currentSegment) {
                currentSegment.endTime = curr.trackingTime;
                currentSegment.endAddress = curr.address;
                currentSegment.duration = msToHHMM(new Date(curr.trackingTime) - new Date(currentSegment.startTime));
                currentSegment.distanceKm = Math.round(currentSegment.distanceKm * 10) / 10;

                if (currentSegment.status === "Running") {
                    movements.push(currentSegment);
                } else {
                    stoppages.push(currentSegment);
                }
            }

            currentSegment = {
                status,
                startTime: curr.trackingTime,
                startAddress: curr.address,
                lat: curr.latitude,
                lng: curr.longitude,
                distanceKm: 0,
            };
        } else if (prev) {
            currentSegment.distanceKm += haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
        }
    }

    if (currentSegment && locations.length) {
        const last = locations[locations.length - 1];
        currentSegment.endTime = last.trackingTime;
        currentSegment.endAddress = last.address;
        currentSegment.duration = msToHHMM(new Date(last.trackingTime) - new Date(currentSegment.startTime));
        currentSegment.distanceKm = Math.round(currentSegment.distanceKm * 10) / 10;

        if (currentSegment.status === "Running") {
            movements.push(currentSegment);
        } else {
            stoppages.push(currentSegment);
        }
    }

    return {
        summary: {
            totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
            runningTime: msToHHMM(runningMs),
            stoppedTime: msToHHMM(stoppedMs),
            idleTime: msToHHMM(idleMs),
            totalPoints: locations.length,
        },
        route: locations.map((location) => ({
            lat: location.latitude,
            lng: location.longitude,
            speed: location.speed,
            time: location.trackingTime,
        })),
        movements,
        stoppages,
    };
}

function formatDate(date) {
    if (!date) {
        return null;
    }

    return new Date(date).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }).replace(",", "").replace(/\//g, " ");
}

function formatLastUpdate(date) {
    if (!date) {
        return null;
    }

    return new Date(date).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).replace(",", "");
}

function calcStoppedSince(trackingTime) {
    if (!trackingTime) {
        return null;
    }

    const diffMs = Date.now() - new Date(trackingTime).getTime();
    const hrs = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `${String(hrs).padStart(2, "0")} hrs:${String(mins).padStart(2, "0")} min`;
}

function buildLiveTrackingResponse(vehicles) {
    const vehiclesWithStatus = vehicles.map((vehicle) => ({
        ...vehicle,
        gpsStatus: deriveLiveGpsStatus(vehicle),
    }));

    const summary = {
        total: vehiclesWithStatus.length,
        withGPS: vehiclesWithStatus.filter((vehicle) => vehicle.lat).length,
        withoutGPS: vehiclesWithStatus.filter((vehicle) => !vehicle.lat).length,
        noGPS: vehiclesWithStatus.filter((vehicle) => vehicle.gpsStatus === "No GPS").length,
        running: vehiclesWithStatus.filter((vehicle) => vehicle.gpsStatus === "Running").length,
        stopped: vehiclesWithStatus.filter((vehicle) => vehicle.gpsStatus === "Stopped").length,
        offline: vehiclesWithStatus.filter((vehicle) => vehicle.gpsStatus === "Offline").length,
    };

    return {
        message: "Live tracking",
        data: {
            summary,
            vehicles: vehiclesWithStatus.map((vehicle) => {
                const tripDetail = vehicle.tripDetail || null;
                const segments = Array.isArray(tripDetail?.routeSegment) ? tripDetail.routeSegment : [];
                const firstSeg = segments[0] || null;
                const lastSeg = segments.length > 0 ? segments[segments.length - 1] : null;
                const fromLoc = tripDetail?.route?.fromGoogleLoc || null;
                const toLoc = tripDetail?.route?.toGoogleLoc || null;

                const sourceLat = firstSeg?.lat ?? fromLoc?.lat ?? null;
                const sourceLng = firstSeg?.lng ?? fromLoc?.lng ?? null;
                const destinationLat = lastSeg?.lat ?? toLoc?.lat ?? null;
                const destinationLng = lastSeg?.lng ?? toLoc?.lng ?? null;
                const tripStatus = tripDetail?.status?.codeValue || vehicle.tripStatus || "";

                const roundKm = (val) => Math.round(val * 100) / 100;
                const hasCur = vehicle.lat != null && vehicle.lng != null;
                const hasSrc = sourceLat != null && sourceLng != null;
                const hasDest = destinationLat != null && destinationLng != null;

                const totalKm = tripDetail?.routeKm != null && Number(tripDetail.routeKm) > 0
                    ? roundKm(Number(tripDetail.routeKm))
                    : (hasSrc && hasDest ? roundKm(haversine(sourceLat, sourceLng, destinationLat, destinationLng)) : null);
                const rawCoveredKm = hasCur && hasSrc
                    ? roundKm(haversine(sourceLat, sourceLng, vehicle.lat, vehicle.lng))
                    : null;
                const coveredKm = rawCoveredKm != null
                    ? (totalKm != null ? roundKm(Math.min(totalKm, rawCoveredKm)) : rawCoveredKm)
                    : null;
                const remainingKm = totalKm != null && coveredKm != null
                    ? roundKm(Math.max(0, totalKm - coveredKm))
                    : (hasCur && hasDest ? roundKm(haversine(vehicle.lat, vehicle.lng, destinationLat, destinationLng)) : null);

                return {
                    id: String(vehicle.vehicleId),
                    vehicleNo: vehicle.vehicleNumber || "",
                    status: vehicle.vehicleStatus || "",
                    lat: vehicle.lat ?? null,
                    lng: vehicle.lng ?? null,
                    speed: vehicle.speed ?? 0,
                    ignition: vehicle.mainPower ?? false,
                    heading: vehicle.heading ?? 0,
                    vehicleType: vehicle.vehicleType || "",
                    segment: vehicle.segment || "",
                    container: vehicle.container || "",
                    fleet: vehicle.fleetTraffic || "",
                    owner: vehicle.ownershipType || "",
                    customerName: vehicle.customerName || "",
                    statusDate: formatDate(vehicle.statusDate || vehicle.trackingTime),
                    gpsProvider: vehicle.gpsProvider || "",
                    gpsStatus: vehicle.gpsStatus || "",
                    gpsDateTime: formatDate(vehicle.trackingTime),
                    receivedDateTime: formatDate(vehicle.createdTime || vehicle.trackingTime),
                    lastLocationTime: formatDate(vehicle.trackingTime),
                    address: vehicle.address || "",
                    driver: vehicle.driverName || "",
                    driverMobile: vehicle.driverContact || "",
                    tripStatus,
                    trip: vehicle.tripId ? {
                        tripId: vehicle.tripId,
                        tripNumber: tripDetail?.tripNumber || vehicle.tripNumber || "",
                        status: tripStatus,
                        source: tripDetail?.source || vehicle.tripSource || "",
                        destination: tripDetail?.destination || vehicle.tripDest || "",
                        sourceLat,
                        sourceLng,
                        destinationLat,
                        destinationLng,
                        totalKm,
                        coveredKm,
                        remainingKm,
                    } : null,
                    lastUpdate: formatLastUpdate(vehicle.trackingTime),
                    stoppedSince: vehicle.gpsStatus === "Stopped" ? calcStoppedSince(vehicle.trackingTime) : null,
                    alertCount: vehicle.alertCount ?? 0,
                };
            }),
        },
    };
}

function buildVehicleDetailResponse(vehicle) {
    const gpsStatus = deriveLiveGpsStatus(vehicle);

    return {
        message: "Vehicle detail",
        data: {
            vehicleId: vehicle.vehicleId,
            vehicleNumber: vehicle.vehicleNumber,
            vehicleCode: vehicle.vehicleCode,
            vehicleType: vehicle.vehicleType,
            segment: vehicle.segment,
            fleetTraffic: vehicle.fleetTraffic,
            vehicleStatus: vehicle.vehicleStatus,
            ownershipType: vehicle.ownershipType,
            gpsProvider: vehicle.gpsProvider,
            trip: vehicle.tripId ? {
                tripId: vehicle.tripId,
                tripNumber: vehicle.tripNumber,
                source: vehicle.tripSource,
                destination: vehicle.tripDest,
                status: vehicle.tripStatus,
                driverName: vehicle.driverName,
                driverContact: vehicle.driverContact,
            } : null,
            gps: vehicle.lat ? {
                lat: vehicle.lat,
                lng: vehicle.lng,
                speed: vehicle.speed,
                address: vehicle.address,
                city: vehicle.city,
                status: gpsStatus,
                mainPower: vehicle.mainPower,
                odometer: vehicle.odometer,
                trackingTime: vehicle.trackingTime,
                isOnline: isOnline(vehicle.trackingTime),
            } : null,
            updatedAt: vehicle.updatedAt,
        },
    };
}

function buildTripTrackingResponse(trip, vehicleNumber, historyData) {
    return {
        message: "Trip tracking data",
        data: {
            trip: {
                tripId: trip.id,
                tripNumber: trip.tripNumber,
                source: trip.source,
                destination: trip.destination,
                startDate: trip.startDate,
                endDate: trip.endDate,
                status: trip.status?.codeValue || null,
                vehicleNumber,
                driverName: trip.driverName || null,
                driverContact: trip.driverContact || null,
                driverCode: trip.driverCode || null,
            },
            ...(historyData.data || {}),
        },
    };
}

function buildPlaybackResponse({ vehicleId, vehicleNo, fromDate, toDate, locations = [] }) {
    const movements = [];
    const stoppages = [];
    let totalDistanceKm = 0;
    let runningMs = 0;
    let stoppedMs = 0;
    let idleMs = 0;
    let maxSpeed = 0;
    let totalRunningSpeed = 0;
    let runningPointsCount = 0;
    let currentSegment = null;

    for (let i = 0; i < locations.length; i += 1) {
        const curr = locations[i];
        const prev = locations[i - 1];
        const speed = Number(curr.speed) || 0;

        if (speed > maxSpeed) {
            maxSpeed = speed;
        }

        if (prev) {
            const distKm = haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
            const timeDiffMs = new Date(curr.trackingTime) - new Date(prev.trackingTime);
            totalDistanceKm += distKm;

            if (speed > 5) {
                runningMs += timeDiffMs;
                totalRunningSpeed += speed;
                runningPointsCount += 1;
            } else if (speed > 0) {
                idleMs += timeDiffMs;
            } else {
                stoppedMs += timeDiffMs;
            }
        } else if (speed > 5) {
            totalRunningSpeed += speed;
            runningPointsCount += 1;
        }

        const status = speed > 5 ? "Running" : speed > 0 ? "Idle" : "Stopped";

        if (!currentSegment || currentSegment.status !== status) {
            if (currentSegment) {
                currentSegment.endTime = curr.trackingTime;
                currentSegment.endAddress = curr.address || "";
                currentSegment.duration = msToHHMM(new Date(curr.trackingTime) - new Date(currentSegment.startTime));
                currentSegment.distanceKm = Math.round(currentSegment.distanceKm * 10) / 10;

                if (currentSegment.status === "Running") {
                    movements.push(currentSegment);
                } else {
                    stoppages.push(currentSegment);
                }
            }

            currentSegment = {
                status,
                startTime: curr.trackingTime,
                startAddress: curr.address || "",
                lat: curr.latitude,
                lng: curr.longitude,
                distanceKm: 0,
            };
        } else if (prev) {
            currentSegment.distanceKm += haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
        }
    }

    if (currentSegment && locations.length) {
        const last = locations[locations.length - 1];
        currentSegment.endTime = last.trackingTime;
        currentSegment.endAddress = last.address || "";
        currentSegment.duration = msToHHMM(new Date(last.trackingTime) - new Date(currentSegment.startTime));
        currentSegment.distanceKm = Math.round(currentSegment.distanceKm * 10) / 10;

        if (currentSegment.status === "Running") {
            movements.push(currentSegment);
        } else {
            stoppages.push(currentSegment);
        }
    }

    const firstPoint = locations.length > 0 ? locations[0] : null;
    const lastPoint = locations.length > 0 ? locations[locations.length - 1] : null;

    const roundedTotalDist = Math.round(totalDistanceKm * 10) / 10;
    const avgSpeed = runningPointsCount > 0
        ? Math.round((totalRunningSpeed / runningPointsCount) * 10) / 10
        : (runningMs > 0 ? Math.round((roundedTotalDist / (runningMs / 3600000)) * 10) / 10 : 0);

    return {
        vehicleId: vehicleId ?? null,
        vehicleNo: vehicleNo ?? null,
        fromDate: fromDate ?? null,
        toDate: toDate ?? null,
        summary: {
            totalDistanceKm: roundedTotalDist,
            runningTime: msToHHMM(runningMs),
            stoppedTime: msToHHMM(stoppedMs),
            idleTime: msToHHMM(idleMs),
            maxSpeed: Math.round(maxSpeed * 10) / 10,
            avgSpeed,
            totalPoints: locations.length,
            startLocation: firstPoint ? {
                lat: firstPoint.latitude,
                lng: firstPoint.longitude,
                address: firstPoint.address || "",
                time: firstPoint.trackingTime,
            } : null,
            endLocation: lastPoint ? {
                lat: lastPoint.latitude,
                lng: lastPoint.longitude,
                address: lastPoint.address || "",
                time: lastPoint.trackingTime,
            } : null,
            startTime: firstPoint ? firstPoint.trackingTime : (fromDate || null),
            endTime: lastPoint ? lastPoint.trackingTime : (toDate || null),
        },
        route: locations.map((loc) => ({
            lat: loc.latitude,
            lng: loc.longitude,
            speed: loc.speed ?? 0,
            time: loc.trackingTime,
            address: loc.address || "",
            odometer: loc.odometer ?? null,
        })),
        movements,
        stoppages,
    };
}

function cleanAddress(addr) {
    if (!addr || addr === "undefined" || addr === "null") return "";
    return addr.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

function shortLocation(addr) {
    const cleaned = cleanAddress(addr);
    if (!cleaned) return "Unknown Location";
    const parts = cleaned.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length <= 2) return cleaned;
    return `${parts[0]}, ${parts[1]}`;
}

function formatTimelineDate(date) {
    if (!date) return "";
    const d = new Date(date);
    const formatter = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
    const parts = formatter.formatToParts(d);
    const map = {};
    for (const p of parts) {
        map[p.type] = p.value;
    }
    return `${map.day}-${map.month}-${map.year} ${map.hour}:${map.minute} ${(map.dayPeriod || "").toUpperCase()}`;
}

function formatDurationLong(ms) {
    if (!ms || ms <= 0) return "0 Mins";
    const totalMinutes = Math.round(ms / 60000);
    if (totalMinutes <= 0) return "1 Min";
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    if (h > 0 && m > 0) return `${h} Hour${h > 1 ? "s" : ""} ${m} Min${m > 1 ? "s" : ""}`;
    if (h > 0) return `${h} Hour${h > 1 ? "s" : ""}`;
    return `${m} Min${m > 1 ? "s" : ""}`;
}

function formatDurationShort(ms) {
    if (!ms || ms <= 0) return "0m";
    const totalMinutes = Math.round(ms / 60000);
    if (totalMinutes <= 0) return "1m";
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}

function formatSummaryDuration(ms) {
    if (!ms || ms <= 0) return "0h 0m";
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return `${h}h ${m}m`;
}


function buildPlaybackDetailResponse({ vehicleId, vehicleNo, fromDate, toDate, locations = [] }) {
    const SPEED_LIMIT = 50;
    const OFFLINE_GAP_MS = 15 * 60 * 1000;

    const rawItems = [];
    let runningMs = 0;
    let stoppedMs = 0;
    let totalDistKm = 0;

    let currentSegment = null;
    let overspeedBurst = null;

    for (let i = 0; i < locations.length; i += 1) {
        const curr = locations[i];
        const prev = locations[i - 1];
        const speed = Number(curr.speed) || 0;

        if (prev) {
            const dist = haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
            const timeDiff = new Date(curr.trackingTime) - new Date(prev.trackingTime);
            totalDistKm += dist;

            if (speed > 5) {
                runningMs += timeDiff;
            } else {
                stoppedMs += timeDiff;
            }

            if (timeDiff >= OFFLINE_GAP_MS) {
                rawItems.push({
                    type: "alert",
                    title: "GPS offline alert",
                    subtitle: `Device lost GPS satellite signal for ${formatDurationShort(timeDiff)}`,
                    sortTime: new Date(prev.trackingTime).getTime() + 1000,
                    timestamp: formatTimelineDate(prev.trackingTime),
                    duration: formatDurationShort(timeDiff),
                    distance: "",
                    location: cleanAddress(prev.address) || "Unknown Location",
                });
            }
        }

        if (speed > SPEED_LIMIT) {
            if (!overspeedBurst || speed > overspeedBurst.peakSpeed) {
                overspeedBurst = {
                    peakSpeed: speed,
                    point: curr,
                };
            }
        } else if (overspeedBurst) {
            rawItems.push({
                type: "alert",
                title: "Overspeed alert detected",
                subtitle: `Speed crossed ${Math.round(overspeedBurst.peakSpeed)} km/h (speed limit: ${SPEED_LIMIT} km/h)`,
                sortTime: new Date(overspeedBurst.point.trackingTime).getTime(),
                timestamp: formatTimelineDate(overspeedBurst.point.trackingTime),
                duration: "",
                distance: "",
                location: cleanAddress(overspeedBurst.point.address) || "Unknown Location",
            });
            overspeedBurst = null;
        }

        const isRunning = speed > 5;
        const segStatus = isRunning ? "movement" : "stoppage";

        if (!currentSegment || currentSegment.type !== segStatus) {
            if (currentSegment) {
                const durationMs = new Date(curr.trackingTime) - new Date(currentSegment.startTime);
                currentSegment.endTime = curr.trackingTime;
                currentSegment.endAddress = curr.address;
                currentSegment.duration = formatDurationShort(durationMs);
                currentSegment.distance = currentSegment.type === "movement"
                    ? `${Math.round(currentSegment.distanceKm * 10) / 10} KM`
                    : "";
                if (currentSegment.type === "movement") {
                    currentSegment.title = `Ran for ${formatDurationLong(durationMs)}`;
                    const startLoc = shortLocation(currentSegment.startAddress);
                    const endLoc = shortLocation(currentSegment.endAddress);
                    currentSegment.subtitle = startLoc !== endLoc ? `${startLoc} to ${endLoc}` : `Movement near ${startLoc}`;
                } else {
                    currentSegment.title = `Stopped for ${formatDurationLong(durationMs)}`;
                    currentSegment.subtitle = `Vehicle remained ${currentSegment.lastSpeed === 0 ? "stopped" : "idle"} at ${shortLocation(currentSegment.startAddress)}`;
                }
                rawItems.push(currentSegment);
            }

            currentSegment = {
                type: segStatus,
                startTime: curr.trackingTime,
                startAddress: curr.address,
                sortTime: new Date(curr.trackingTime).getTime(),
                timestamp: formatTimelineDate(curr.trackingTime),
                distanceKm: 0,
                lastSpeed: speed,
                location: cleanAddress(curr.address) || "Unknown Location",
            };
        } else if (prev) {
            currentSegment.distanceKm += haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
            currentSegment.lastSpeed = speed;
        }
    }

    if (overspeedBurst) {
        rawItems.push({
            type: "alert",
            title: "Overspeed alert detected",
            subtitle: `Speed crossed ${Math.round(overspeedBurst.peakSpeed)} km/h (speed limit: ${SPEED_LIMIT} km/h)`,
            sortTime: new Date(overspeedBurst.point.trackingTime).getTime(),
            timestamp: formatTimelineDate(overspeedBurst.point.trackingTime),
            duration: "",
            distance: "",
            location: cleanAddress(overspeedBurst.point.address) || "Unknown Location",
        });
    }

    if (currentSegment && locations.length) {
        const last = locations[locations.length - 1];
        const durationMs = new Date(last.trackingTime) - new Date(currentSegment.startTime);
        currentSegment.endTime = last.trackingTime;
        currentSegment.endAddress = last.address;
        currentSegment.duration = formatDurationShort(durationMs);
        currentSegment.distance = currentSegment.type === "movement"
            ? `${Math.round(currentSegment.distanceKm * 10) / 10} KM`
            : "";
        if (currentSegment.type === "movement") {
            currentSegment.title = `Ran for ${formatDurationLong(durationMs)}`;
            const startLoc = shortLocation(currentSegment.startAddress);
            const endLoc = shortLocation(currentSegment.endAddress);
            currentSegment.subtitle = startLoc !== endLoc ? `${startLoc} to ${endLoc}` : `Movement near ${startLoc}`;
        } else {
            currentSegment.title = `Stopped for ${formatDurationLong(durationMs)}`;
            currentSegment.subtitle = `Vehicle remained ${currentSegment.lastSpeed === 0 ? "stopped" : "idle"} at ${shortLocation(currentSegment.startAddress)}`;
        }
        rawItems.push(currentSegment);
    }

    rawItems.sort((a, b) => a.sortTime - b.sortTime);

    let alertCount = 0;
    let movementCount = 0;
    let stoppageCount = 0;

    const items = rawItems.map((item, idx) => {
        if (item.type === "alert") alertCount += 1;
        else if (item.type === "movement") movementCount += 1;
        else if (item.type === "stoppage") stoppageCount += 1;

        return {
            id: idx + 1,
            type: item.type,
            title: item.title,
            subtitle: item.subtitle,
            timestamp: item.timestamp,
            duration: item.duration || "",
            distance: item.distance || "",
            location: item.location,
        };
    });

    const summary = {
        runningTime: formatSummaryDuration(runningMs),
        stoppedTime: formatSummaryDuration(stoppedMs),
        totalDistance: `${Math.round(totalDistKm * 10) / 10} KM`,
        alertCount,
        movementCount,
        stoppageCount,
    };

    return {
        vehicleId: vehicleId ?? null,
        vehicleNo: vehicleNo ?? null,
        fromDate: fromDate ?? null,
        toDate: toDate ?? null,
        summary,
        items,
    };
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

function buildLiveTripPathResponse({ vehicle, trip, locations = [] }) {
    const segments = Array.isArray(trip?.routeSegment) ? trip.routeSegment : [];
    const firstSeg = segments[0] || null;
    const fromLoc = trip?.route?.fromGoogleLoc || null;
    const lastGps = locations.length > 0 ? locations[locations.length - 1] : null;

    const path = [];
    let lastIncludedMs = null;
    for (const loc of locations) {
        const ts = new Date(loc.trackingTime).getTime();
        if (Number.isNaN(ts)) continue;
        if (lastIncludedMs === null || (ts - lastIncludedMs) >= TEN_MINUTES_MS) {
            path.push({
                lat: loc.latitude,
                lng: loc.longitude,
                speed: loc.speed ?? 0,
                trackingTime: loc.trackingTime,
            });
            lastIncludedMs = ts;
        }
    }

    return {
        message: "Live trip path retrieved successfully",
        data: {
            vehicleNumber: vehicle.vehicleNumber,
            tripId: trip.id,
            tripNumber: trip.tripNumber,
            tripStatus: trip.status?.codeValue || vehicle.tripStatus || "",
            startPoint: {
                location: trip.source || firstSeg?.location || "",
                lat: firstSeg?.lat ?? fromLoc?.lat ?? locations[0]?.latitude ?? null,
                lng: firstSeg?.lng ?? fromLoc?.lng ?? locations[0]?.longitude ?? null,
                time: trip.startDate || trip.tripPlanStartDate || trip.createdAt || null,
            },
            currentPoint: {
                lat: vehicle.lat ?? lastGps?.latitude ?? null,
                lng: vehicle.lng ?? lastGps?.longitude ?? null,
                speed: vehicle.speed ?? lastGps?.speed ?? 0,
                address: vehicle.address || lastGps?.address || "",
                trackingTime: vehicle.trackingTime || lastGps?.trackingTime || null,
            },
            path,
            totalPoints: path.length,
        },
    };
}

module.exports = {
    processHistory,
    buildLiveTrackingResponse,
    buildVehicleDetailResponse,
    buildTripTrackingResponse,
    buildPlaybackResponse,
    buildPlaybackDetailResponse,
    buildLiveTripPathResponse,
};


