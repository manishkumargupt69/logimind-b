const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const { renderPrint } = require("../../../../shared/print/templateEngine");

const fmtDate = (value) => {
    if (!value) return null;
    return new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
    });
};

const fmtDateTime = (value) => {
    if (!value) return null;
    return new Date(value).toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    });
};

async function generateManifestoNo(branchCode, clientId, companyId) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yy = String(now.getFullYear()).slice(-2);
    const datePart = `${dd}${mm}${yy}`;

    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    const countToday = await prisma.OPS_PE_TRIP_HEADER.count({
        where: {
            clientId,
            companyId,
            manifestoNo: { not: null },
            manifestoDate: { gte: startOfDay, lt: endOfDay },
        },
    });

    const sequence = String(countToday + 1).padStart(4, '0');
    return { manifestoNo: `MF${branchCode || 'GEN'}${datePart}-${sequence}`, generatedAt: now };
}

const fetchTripForPrint = (id, clientId, companyId, isSuperAdmin) =>
    prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            id,
            ...(isSuperAdmin ? {} : { clientId, companyId }),
        },
        include: {
            status: { select: { codeValue: true } },
            vehicleType: { select: { vehicleType: true } },
            company: { select: { name: true, code: true } },
            branch: { select: { branchName: true, nameCode: true } },

            vehicle: {
                select: {
                    vehicleNumber: true,
                    chassisNumber: true,
                    engineNumber: true,
                    capacityRcTon: true,
                    make: { select: { name: true } },
                    model: { select: { modelName: true } },
                }
            },

            driver: {
                select: {
                    name: true,
                    fatherName: true,
                    mobile: true,
                    code: true,
                    licenseNumber: true,
                    licenseAuthority: true,
                    licenseValidTill: true,
                    licenseAddress: true,
                    permAddressLine1: true,
                    permAddressLine2: true,
                    // NOTE: no PAN field exists on MST_FLT_Driver — stays "-" until added.
                    // Not mandatory: template must not fail/require this.
                }
            },

            tripSheet: { select: { tripSheetNumber: true } },

            cnTrackings: {
                distinct: ['gcId'],
                orderBy: { timeStamp: 'desc' },
                include: {
                    fromBranch: { select: { branchName: true, nameCode: true } },
                    toLocation: { select: { branchName: true, nameCode: true } },
                    gc: {
                        select: {
                            gcNumber: true,
                            gcDate: true,
                            totalPackages: true,
                            totalWeight: true,
                            loadWeight: true,
                            loadWeightUom: true,
                            remarks: true,
                        }
                    }
                }
            },
        },
    });


const fetchClientBranding = (clientId) =>
    prisma.MST_GBL_Client.findUnique({
        where: { clientId },
        select: { name: true, displayName: true, logo: true, mobile: true },
    });
const GCSUploader = require("../../../../shared/files/GCSUploader");

async function resolveLogoUrl(logoPath) {
    if (!logoPath) {  console.log('[resolveLogoUrl] logoPath is empty/null:', logoPath); return null;}
    if (/^https?:\/\//i.test(logoPath)) return logoPath; 

    try {
        const url = await GCSUploader.generateSignedUrl(logoPath, 60);
        console.log('[resolveLogoUrl] SUCCESS, signed URL:', url);
        return url;
    } catch (err) {
        console.error('[resolveLogoUrl] FAILED for path:', logoPath, '| error:', err.message);
        return null;
    }
}
const mapTripToTemplate = (trip, ewayBillMap , client,companyLogo) => {

    const consignments = trip.cnTrackings || [];

    return {
        copies: ['Advance Copy', 'Balance copy', 'Lorry Copy'],
        title: `Trip Print View - ${trip.tripNumber}`,

        // manifestoNo: trip.manifestoNo,
        // manifestoDate: fmtDate(trip.manifestoDate),

        companyName: client?.displayName || client?.name || "-",
        companyLogo: companyLogo,
        companyMobile: client?.mobile || "-",
        manifestoNo: trip.tripNumber,          
        manifestoDate: fmtDate(trip.createdAt),
        manifestoType: consignments.length > 1 ? "Combined" : "Single",

        originCity: trip.source,
        destinationCity: trip.destination,
        tripSheetNumber: trip.tripSheet?.tripSheetNumber || "-",
        totalKm: trip.routeKm,

        ocb: trip.branch?.nameCode || trip.branch?.branchName || "-",
        dcb: consignments[0]?.toLocation?.nameCode || consignments[0]?.toLocation?.branchName || "-",
        contOffices: `${trip.branch?.nameCode || "-"}-${consignments[0]?.toLocation?.nameCode || "-"}`,

        vehicleNumber: trip.vehicle?.vehicleNumber || trip.vehicleNumber,
        regdAt: "-",
        make: trip.vehicle?.make?.name || "-",
        typeOfBody: trip.vehicleType?.vehicleType || "-",
        model: trip.vehicle?.model?.modelName || "-",
        color: "-",
        chassisNumber: trip.vehicle?.chassisNumber || "-",
        engineNumber: trip.vehicle?.engineNumber || "-",
        capacity: trip.vehicleType?.vehicleType || "-",

        consignmentRows: consignments.map((track, index) => ({
            srNo: index + 1,
            gcnNo: track.gc?.gcNumber || "-",
            date: fmtDate(track.gc?.gcDate),
            noOfItems: track.gc?.totalPackages ?? "-",
            fromCity: track.fromBranch?.branchName || "-",
            toCity: track.toLocation?.branchName || "-",
            // Fetched from OPS_Eway_Bill via docNo = gcNumber. Optional — blank if not filed yet.
            eWayBillNo: ewayBillMap.get(track.gc?.gcNumber) || "-",
            actualWeight: track.gc?.totalWeight ?? track.gc?.loadWeight ?? "-",
            descriptionOfGoods: track.gc?.remarks || "-",
            controllingOffices: `${track.fromBranch?.nameCode || "-"}-${track.toLocation?.nameCode || "-"}`,
            // No truckingCube field on OM_CN_Header — optional, stays blank.
            truckingCube: "-",
        })),

        driverName: trip.driver?.name || trip.driverName || "-",
        driverSo: trip.driver?.fatherName || "-",
        driverMobile: trip.driver?.mobile || trip.driverContact || "-",
        // PAN is optional — no field on MST_FLT_Driver yet, so always "-" for now, never required.
        driverPan: "-",
        driverAddress: trip.driver?.licenseAddress
            || [trip.driver?.permAddressLine1, trip.driver?.permAddressLine2].filter(Boolean).join(', ')
            || "-",
        drivingLicenceNo: trip.driver?.licenseNumber || "-",
        licenceIssuedBy: trip.driver?.licenseAuthority || "-",
        licenceValidUpto: fmtDate(trip.driver?.licenseValidTill),
        driverECode: trip.driver?.code || trip.driverCode || "-",

        source: trip.source,
        destination: trip.destination,
        via: trip.via || "-",
        routeName: trip.routeName,
        routeKm: trip.routeKm,
        mode: trip.mode,
        tripStatus: trip.status?.codeValue,
        createdBy: trip.createdBy,
        createdAt: fmtDateTime(trip.createdAt),
        companyCode: trip.company?.code,
    };
};

const printTrip = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest("Trip id is required");

    const isSuperAdmin = req.user.role === "Super Admin";

    let trip = await fetchTripForPrint(
        id,
        req.user.clientId,
        req.headers.company || req.user.companyId,
        isSuperAdmin
    );

    if (!trip) throw AppError.notFound("Trip not found");

    // Generate + persist Manifesto No only once, on first print — never regenerated after.
    // if (!trip.manifestoNo) {
    //     const branchCode = trip.branch?.nameCode || trip.branch?.branchName || 'GEN';
    //     const { manifestoNo, generatedAt } = await generateManifestoNo(
    //         branchCode, trip.clientId, trip.companyId
    //     );

    //     await prisma.OPS_PE_TRIP_HEADER.update({
    //         where: { id: trip.id },
    //         data: { manifestoNo, manifestoDate: generatedAt },
    //     });

    //     trip.manifestoNo = manifestoNo;
    //     trip.manifestoDate = generatedAt;
    // }

    const gcNumbers = (trip.cnTrackings || []).map(t => t.gc?.gcNumber).filter(Boolean);
    const ewayBills = gcNumbers.length
        ? await prisma.OPS_Eway_Bill.findMany({
            where: { docNo: { in: gcNumbers }, clientId: trip.clientId },
            select: { docNo: true, ewbNo: true },
        })
        : [];
    const ewayBillMap = new Map(ewayBills.map(e => [e.docNo, e.ewbNo]));
    const client = await fetchClientBranding(trip.clientId);
    const companyLogo = await resolveLogoUrl(client?.logo);
    const data = mapTripToTemplate(trip, ewayBillMap , client,companyLogo);

    return renderPrint("tripManifest", data);
};

module.exports = { printTrip };