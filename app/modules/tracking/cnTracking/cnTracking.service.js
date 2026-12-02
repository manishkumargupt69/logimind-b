const prisma = require("../../../shared/prisma/prisma");
const AppError = require("../../../shared/errors/AppError");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");

const cnTrackingService = {};

const formatDate = (date) => {
    if (!date) return null;
    const d = new Date(date);
    if (isNaN(d.getTime())) return null;
    const day = String(d.getDate()).padStart(2, "0");
    const month = d.toLocaleString("en-US", { month: "short" });
    const year = d.getFullYear();
    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12;
    hours = hours ? hours : 12;
    const formattedHours = String(hours).padStart(2, "0");
    return `${day} ${month} ${year}, ${formattedHours}:${minutes} ${ampm}`;
};

const formatDateOnly = (date) => {
    if (!date) return null;
    const d = new Date(date);
    if (isNaN(d.getTime())) return null;
    const day = String(d.getDate()).padStart(2, "0");
    const month = d.toLocaleString("en-US", { month: "short" });
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
};

const findGcForTracking = async ({ cnNumber, clientId, companyId }) => {
    const scopedWhere = {
        ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
        ...(companyId ? { companyId } : {}),
    };

    return prisma.OM_CN_Header.findFirst({
        where: {
            gcNumber: cnNumber,
            ...scopedWhere,
        },
        include: {
            company: { select: { id: true, name: true, phone: true, email: true } },
            gcType: { select: { codeValue: true, description: true } },
            gcStatus: { select: { codeValue: true, description: true } },
            transportServiceType: { select: { serviceCode: true, nameCode: true, description: true } },
            bookingBranch: { select: { id: true, branchName: true, branchCode: true } },
            servingBranch: { select: { id: true, branchName: true, branchCode: true } },
            deliveryBranch: { select: { id: true, branchName: true, branchCode: true } },
            podStatus: { select: { codeValue: true, description: true } },
            customer: { select: { id: true, name: true, code: true, nameCode: true } },
            booking: {
                select: {
                    id: true,
                    bookingNo: true,
                    customerName: true,
                    customerCode: true,
                    consignorName: true,
                    consignorMobile: true,
                    consignorAddress: true,
                    consigneeName: true,
                    consigneeMobile: true,
                    consigneeAddress: true,
                    loadWeight: true,
                    loadWeightUom: true,
                    totalWeight: true,
                    totalVolume: true,
                    totalPackages: true,
                },
            },
            shipmentDetails: {
                select: {
                    id: true,
                    weight: true,
                    totalWeight: true,
                    weightUom: true,
                    totalVolume: true,
                    volumeUom: true,
                    quantity: true,
                    totalPackages: true,
                },
            },
            articles: {
                include: {
                    article: { select: { articleCode: true, articleName: true, articleDescription: true } },
                    articleCategory: { select: { codeValue: true, description: true } },
                    articleLocation: { select: { codeValue: true, description: true } },
                },
            },
            invoice: true,
            attachments: true,
            hub_CN_Tracking: {
                orderBy: { timeStamp: "asc" },
                include: {
                    booking: { select: { id: true, bookingNo: true } },
                    trip: {
                        include: {
                            vehicle: {
                                select: {
                                    id: true,
                                    vehicleNumber: true,
                                    vehicleType: { select: { vehicleType: true, vehicleTypeDesc: true } },
                                },
                            },
                            driver: { select: { id: true, name: true, nameCode: true, mobile: true } },
                            routeSegment: { orderBy: { sequence: "asc" } },
                        },
                    },
                    fromBranch: { select: { id: true, branchName: true } },
                    toLocation: { select: { id: true, branchName: true } },
                },
            },
            bookingJobs: {
                where: { tripId: { not: null } },
                orderBy: { createdAt: "desc" },
                include: {
                    trip: {
                        include: {
                            vehicle: {
                                select: {
                                    id: true,
                                    vehicleNumber: true,
                                    vehicleType: { select: { vehicleType: true, vehicleTypeDesc: true } },
                                },
                            },
                            driver: { select: { id: true, name: true, nameCode: true, mobile: true } },
                            routeSegment: { orderBy: { sequence: "asc" } },
                        },
                    },
                },
            },
        },
    });
};

cnTrackingService.getCnTrackingDetails = async ({ cnNumber, clientId, companyId }) => {
    try {
        const normalizedCnNumber = String(cnNumber || "").trim();

        if (!normalizedCnNumber) {
            throw AppError.badRequest("cnNumber is required");
        }

        const gc = await findGcForTracking({ cnNumber: normalizedCnNumber, clientId, companyId });

        if (!gc) {
            throw AppError.notFound("CN tracking details not found");
        }

        const tracks = Array.isArray(gc.hub_CN_Tracking) ? gc.hub_CN_Tracking : [];
        const latestTrack = tracks.length > 0 ? tracks[tracks.length - 1] : null;
        const tripFromTrack = [...tracks].reverse().find((t) => t.trip)?.trip || null;
        const tripFromJob = Array.isArray(gc.bookingJobs) ? gc.bookingJobs.find((j) => j.trip)?.trip || null : null;
        const latestTrip = tripFromTrack || tripFromJob || null;

        const bookingBranchName = gc.bookingBranch?.branchName || null;
        const destBranchName = gc.deliveryBranch?.branchName || null;
        const currentLocName = latestTrack?.toLocation?.branchName || latestTrack?.fromBranch?.branchName || gc.servingBranch?.branchName || bookingBranchName;

        const totalTracks = tracks.length;
        const completedTracksCount = tracks.filter((t) => t.timeStamp).length;
        const journeyProgress = totalTracks > 0 ? Math.min(Math.round((completedTracksCount / Math.max(totalTracks, 1)) * 100), 100) : 0;

        const cn = {
            cnNumber: gc.gcNumber,
            cnType: gc.gcType?.codeValue || gc.gcType?.description || null,
            status: gc.gcStatus?.codeValue || gc.gcStatus?.description || null,
            customer: gc.customerName || gc.customer?.name || gc.booking?.customerName || null,
            customerCode: gc.customerCode || gc.customer?.code || gc.booking?.customerCode || null,
            bookingDate: formatDate(gc.gcDate || gc.createdAt),
            service: gc.transportServiceType?.description || gc.transportServiceType?.nameCode || gc.transportServiceType?.serviceCode || null,
        };

        const route = {
            bookingBranch: gc.bookingBranch?.branchName ? {
                name: gc.bookingBranch.branchName,
                type: "Booking Branch",
            } : null,
            currentLocation: currentLocName ? {
                name: currentLocName,
                type: "Transit Hub",
            } : null,
            destinationBranch: gc.deliveryBranch?.branchName ? {
                name: gc.deliveryBranch.branchName,
                type: "Delivery Branch",
            } : null,
            totalDistance: gc.totalDistance !== null && gc.totalDistance !== undefined ? `${gc.totalDistance.toLocaleString()} KM` : null,
            journeyProgress,
            progressLabel: journeyProgress > 0 ? `${journeyProgress}% of route completed` : null,
        };

        const goodsList = Array.isArray(gc.shipmentDetails) ? gc.shipmentDetails : [];
        const articlesList = Array.isArray(gc.articles) ? gc.articles : [];

        let calcWeightFromGoods = 0;
        let calcVolumeFromGoods = 0;
        let goodsWeightUom = null;

        if (goodsList.length > 0) {
            goodsList.forEach((item) => {
                const qty = Number(item.quantity || 1);
                const lineW = item.totalWeight ?? (item.weight !== null && item.weight !== undefined ? Number(item.weight) * qty : 0);
                calcWeightFromGoods += Number(lineW || 0);
                calcVolumeFromGoods += Number(item.totalVolume || 0);
                if (!goodsWeightUom && item.weightUom) {
                    goodsWeightUom = item.weightUom;
                }
            });
        }

        let totalWeight = null;
        if (calcWeightFromGoods > 0) {
            totalWeight = calcWeightFromGoods;
        } else if (gc.totalWeight !== null && gc.totalWeight !== undefined && Number(gc.totalWeight) > 0) {
            totalWeight = Number(gc.totalWeight);
        } else if (gc.loadWeight !== null && gc.loadWeight !== undefined && Number(gc.loadWeight) > 0) {
            totalWeight = Number(gc.loadWeight);
        } else if (gc.booking?.totalWeight !== null && gc.booking?.totalWeight !== undefined && Number(gc.booking?.totalWeight) > 0) {
            totalWeight = Number(gc.booking.totalWeight);
        } else if (gc.booking?.loadWeight !== null && gc.booking?.loadWeight !== undefined && Number(gc.booking?.loadWeight) > 0) {
            totalWeight = Number(gc.booking.loadWeight);
        }

        if (totalWeight !== null) {
            totalWeight = Number(Number(totalWeight).toFixed(3));
        }

        let totalVolume = null;
        if (calcVolumeFromGoods > 0) {
            totalVolume = calcVolumeFromGoods;
        } else if (gc.totalVolume !== null && gc.totalVolume !== undefined && Number(gc.totalVolume) > 0) {
            totalVolume = Number(gc.totalVolume);
        } else if (gc.booking?.totalVolume !== null && gc.booking?.totalVolume !== undefined && Number(gc.booking?.totalVolume) > 0) {
            totalVolume = Number(gc.booking.totalVolume);
        }

        if (totalVolume !== null) {
            totalVolume = Number(Number(totalVolume).toFixed(3));
        }

        const weightUom = goodsWeightUom || gc.loadWeightUom || gc.booking?.loadWeightUom || null;

        const calcPackagesFromGoods = goodsList.reduce((sum, g) => sum + Number(g.totalPackages || g.quantity || 0), 0);
        const calcPackagesFromArticles = articlesList.reduce((sum, a) => sum + Number(a.quantity || 0), 0);

        const totalPackages = gc.totalPackages ?? gc.booking?.totalPackages ?? (calcPackagesFromGoods > 0 ? calcPackagesFromGoods : (calcPackagesFromArticles > 0 ? calcPackagesFromArticles : null));

        const shipment = {
            totalPackages,
            totalWeight,
            weightUom,
            totalVolume,
            articleCount: articlesList.length,
        };

        const delivery = {
            rdd: formatDate(gc.rdd),
            edd: formatDate(gc.edd),
            podStatus: gc.podStatus?.codeValue || gc.podStatus?.description || null,
        };

        const vehicleNumber = latestTrip?.vehicle?.vehicleNumber || latestTrip?.vehicleNumber || null;
        const vehicleType = latestTrip?.vehicle?.vehicleType?.vehicleType || latestTrip?.vehicle?.vehicleType?.vehicleTypeDesc || null;
        const driverName = latestTrip?.driver?.name || latestTrip?.driverName || null;
        const driverContact = latestTrip?.driver?.mobile || latestTrip?.driverContact || null;

        const currentMovement = {
            tripNumber: latestTrip?.tripNumber || null,
            status: latestTrack?.status || gc.gcStatus?.codeValue || null,
            vehicle: (vehicleNumber || vehicleType) ? {
                number: vehicleNumber,
                type: vehicleType,
            } : null,
            deliveryExecutive: (driverName || driverContact) ? {
                name: driverName,
                contact: driverContact,
            } : null,
            currentLocation: latestTrack?.fromBranch?.branchName || gc.servingBranch?.branchName || bookingBranchName || null,
            nextDestination: latestTrack?.toLocation?.branchName || destBranchName || null,
            eta: formatDate(latestTrip?.endDate || gc.edd || gc.rdd),
            lastUpdated: formatDate(latestTrack?.timeStamp || gc.updateAt || gc.createdAt),
        };

        let journey = [];
        if (tracks.length > 0) {
            tracks.forEach((track, idx) => {
                const isLast = idx === tracks.length - 1;
                journey.push({
                    id: idx + 1,
                    title: track.status || track.remarks || null,
                    location: track.fromBranch?.branchName || null,
                    dateTime: formatDate(track.timeStamp || track.createdAt),
                    status: isLast ? "current" : "completed",
                    description: track.remarks || null,
                });
            });
        }

        const articles = articlesList.map((art) => {
            const qty = art.quantity !== null && art.quantity !== undefined ? Number(art.quantity) : null;
            const unitPrice = art.unitPrice !== null && art.unitPrice !== undefined ? Number(art.unitPrice) : null;
            const totalPrice = art.totalPrice !== null && art.totalPrice !== undefined ? Number(art.totalPrice) : null;

            return {
                articleNumber: art.article?.articleCode || art.articleId || null,
                description: art.articleName || art.article?.articleName || art.article?.articleDescription || null,
                articleCategory: art.articleCategory?.codeValue || art.articleCategory?.description || null,
                quantity: qty,
                unitPrice,
                totalPrice,
            };
        });

        const documents = [];
        if (gc.gcNumber) {
            documents.push({
                id: documents.length + 1,
                name: "Consignment Note",
                type: "CN",
                documentNumber: gc.gcNumber,
                status: "Available",
                date: formatDateOnly(gc.gcDate || gc.createdAt),
            });
        }
        if (Array.isArray(gc.invoice) && gc.invoice.length > 0) {
            gc.invoice.forEach((inv) => {
                documents.push({
                    id: documents.length + 1,
                    name: "Invoice",
                    type: "Invoice",
                    documentNumber: inv.invoiceNumber || inv.id,
                    status: "Available",
                    date: formatDateOnly(inv.invoiceDate || inv.createdAt || gc.createdAt),
                });
            });
        }
        if (latestTrip?.tripNumber) {
            documents.push({
                id: documents.length + 1,
                name: "Transport Document",
                type: "Transport",
                documentNumber: latestTrip.tripNumber,
                status: "Available",
                date: formatDateOnly(latestTrip.startDate || gc.createdAt),
            });
        }
        if (Array.isArray(gc.attachments) && gc.attachments.length > 0) {
            gc.attachments.forEach((att) => {
                documents.push({
                    id: documents.length + 1,
                    name: att.documentName || att.fileName || "Attachment",
                    type: att.documentType || "Attachment",
                    documentNumber: att.documentNumber || att.id,
                    status: "Available",
                    date: formatDateOnly(att.createdAt || gc.createdAt),
                });
            });
        }

        const support = {
            contactName: gc.company?.name || null,
            phone: gc.company?.phone || null,
            email: gc.company?.email || null,
        };

        const lastUpdated = formatDate(latestTrack?.timeStamp || gc.updateAt || gc.createdAt);

        return {
            message: "CN tracking details retrieved successfully",
            data: {
                cn,
                route,
                shipment,
                delivery,
                currentMovement,
                journey,
                articles,
                documents,
                support,
                lastUpdated,
            },
        };
    } catch (err) {
        commonErrorHandler(err, "VB_CN_Track", "getCnTrackingDetails");
    }
};

module.exports = cnTrackingService;
