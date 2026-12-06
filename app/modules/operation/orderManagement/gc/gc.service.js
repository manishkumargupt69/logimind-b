const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const gcService = {};
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonService = require("../common.service");
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require('../../../../shared/errors/AppError');
const gcRepository = require("./gc.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const { buildAutoBookingData, mapGcStatusCounts, buildCnInvData } = require("./gc.mapper");
const GCSUploader = require("../../../../shared/files/GCSUploader");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");

const GC_TX_OPTIONS = {
    maxWait: 20000,
    timeout: 120000,
};

function normalizeBookingReference(body) {
    if (!body || typeof body !== "object") {
        return;
    }

    if (!body.bookingId && body.bookingRequestId) {
        body.bookingId = body.bookingRequestId;
    }

    delete body.bookingRequestId;
}

async function resolveVehicleTypeId(tx, body) {
    if (!Object.prototype.hasOwnProperty.call(body, "vehicleTypeId") && !Object.prototype.hasOwnProperty.call(body, "vehicleType")) {
        return;
    }

    const vehicleTypeId = typeof body.vehicleTypeId === "string" ? body.vehicleTypeId.trim() : body.vehicleTypeId;
    const vehicleTypeName = typeof body.vehicleType === "string" ? body.vehicleType.trim() : body.vehicleType;

    if (!vehicleTypeId && !vehicleTypeName) {
        body.vehicleTypeId = null;
        delete body.vehicleType;
        return;
    }

    const accessibleClientIds = Array.from(new Set([body.clientId, 1000].filter((value) => value !== undefined && value !== null)));
    const companyScope = [];

    if (body.companyId) {
        companyScope.push({ companyId: body.companyId });
    }

    companyScope.push({ companyId: "" });
    companyScope.push({ companyId: null });

    let vehicleTypeRecord = null;

    if (vehicleTypeId) {
        vehicleTypeRecord = await tx.MST_FLT_Vehicle_Type.findFirst({
            where: {
                id: vehicleTypeId,
                clientId: { in: accessibleClientIds },
                OR: companyScope,
            },
            orderBy: [
                { clientId: "desc" },
                { companyId: "desc" },
            ],
            select: { id: true },
        });
    } else if (vehicleTypeName) {
        vehicleTypeRecord = await tx.MST_FLT_Vehicle_Type.findFirst({
            where: {
                vehicleType: { equals: vehicleTypeName, mode: "insensitive" },
                clientId: { in: accessibleClientIds },
                OR: companyScope,
            },
            orderBy: [
                { clientId: "desc" },
                { companyId: "desc" },
            ],
            select: { id: true },
        });
    }

    if (!vehicleTypeRecord) {
        throw AppError.notFound(`Vehicle type '${vehicleTypeId || vehicleTypeName}' not found`);
    }

    body.vehicleTypeId = vehicleTypeRecord.id;
    delete body.vehicleType;
}

async function resolveCnTypeFromTransportService(tx, body) {
    // cnType removed from OM_CN_Header — nothing to resolve
}

async function syncGCToBooking(tx, gc, options = {}) {
    const { updatePrimaryGcLink = true, syncPickupByConsignee = false, updatedBy = null } = options;
    const data = {
        customerId: gc.customerId,
        billingPartyId: gc.billingPartyId,
        customerCode: gc.customerCode,
        customerName: gc.customerName,
        consignorId: gc.consignorId,
        consignorName: gc.consignorName,
        consignorCode: gc.consignorCode,
        consignorMobile: gc.consignorMobile,
        consignorEmail: gc.consignorEmail,
        consignorAddress: gc.consignorAddress,
        consigneeId: gc.consigneeId,
        consigneeName: gc.consigneeName,
        consigneeCode: gc.consigneeCode,
        consigneeMobile: gc.consigneeMobile,
        consigneeEmail: gc.consigneeEmail,
        consigneeAddress: gc.consigneeAddress,
        rdd: gc.rdd,
        edd: gc.edd,
        pickupDateTime: gc.pickupDateTime,
        servingBranchId: gc.servingBranchId,
        deliveryBranchId: gc.deliveryBranchId,
        bookingBranchId: gc.bookingBranchId,
        riskCoverId: gc.riskCoverId,
        riskCoverAmount: gc.riskCoverAmount,
        transportServiceTypeId: gc.transportServiceTypeId,
        vehicleTypeId: gc.vehicleTypeId,
        customerContractId: gc.customerContractId,
        ...(syncPickupByConsignee ? { pickupByConsignee: Boolean(gc.pickupByConsignee) } : {}),
        isGCGenerated: true,
        updateBy: updatedBy || gc.updateBy || gc.createdBy || null,
        updateAt: new Date(),
    };

    if (updatePrimaryGcLink) {
        data.gcId = gc.id;
        data.gcNumber = gc.gcNumber;
    }

    return gcRepository.updateBooking(tx, gc.bookingId, data);
}

async function linkPrimaryBookingJobsToGc(tx, gc, shouldLink) {
    if (!shouldLink || !gc.bookingId) {
        return;
    }

    await gcRepository.linkBookingJobsToGc(tx, gc.id, gc.bookingId);
}

function convertWeightToTon(value, uom) {
    const amount = Number(value || 0);
    if (!amount) return 0;
    const normalized = String(uom || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

    if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(normalized)) {
        return amount / 1000;
    }
    if (['gram', 'grams', 'gm', 'gms'].includes(normalized)) {
        return amount / 1000000;
    }
    if (['lb', 'lbs', 'pound', 'pounds'].includes(normalized)) {
        return amount * 0.00045359237;
    }
    if (['quintal', 'quintals', 'qtl'].includes(normalized)) {
        return amount / 10;
    }
    return amount;
}

function convertVolumeToCft(value, uom) {
    const amount = Number(value || 0);
    if (!amount) return 0;
    const normalized = String(uom || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

    if (['cbm', 'cum', 'm3', 'cubicmeter', 'cubicmetre', 'cubicmeters', 'cubicmetres'].includes(normalized)) {
        return amount * 35.3146667;
    }

    return amount;
}

function calculateHeaderTotalsFromShipmentDetails(shipmentDetails = [], fallbackWeightUom = null, fallbackVolumeUom = null) {
    if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) {
        return { totalWeight: 0, totalVolume: 0 };
    }

    let sumWeightInTon = 0;
    let sumVolumeInCft = 0;

    for (const item of shipmentDetails) {
        const qty = Number(item.quantity || 1);
        const itemWeight = item.totalWeight !== undefined && item.totalWeight !== null && item.totalWeight !== ""
            ? Number(item.totalWeight)
            : Number(item.weight || 0) * qty;
        const itemVolume = Number(item.totalVolume || 0);

        const weightUom = item.weightUom || fallbackWeightUom;
        const volumeUom = item.volumeUom || fallbackVolumeUom;

        sumWeightInTon += convertWeightToTon(itemWeight, weightUom);
        sumVolumeInCft += convertVolumeToCft(itemVolume, volumeUom);
    }

    return {
        totalWeight: Number(sumWeightInTon.toFixed(3)),
        totalVolume: Number(sumVolumeInCft.toFixed(3)),
    };
}

function normalizeHeaderMeasures(body) {
    if (!body || typeof body !== "object") return;

    if (body.loadWeight !== undefined && body.loadWeight !== null) {
        body.loadWeight = Number(Number(body.loadWeight || 0).toFixed(3));
    }
    if (body.totalWeight !== undefined && body.totalWeight !== null) {
        body.totalWeight = Number(Number(body.totalWeight || 0).toFixed(3));
    }
    if (!body.loadWeightUom) {
        body.loadWeightUom = body.weightUom || body.totalWeightUom || body.uom || null;
    }

    if (body.totalVolume !== undefined && body.totalVolume !== null) {
        body.totalVolume = Number(Number(body.totalVolume || 0).toFixed(3));
    }
}

async function syncBookingTotalsFromLinkedGcs(tx, bookingId) {
    if (!bookingId) return;

    const gcs = await gcRepository.findGcLinkedHeaders(tx, bookingId);
    const totals = gcs.reduce((sum, gc) => {
        sum.totalPackages += Number(gc.totalPackages || 0);
        sum.totalWeight += Number(gc.totalWeight ?? gc.loadWeight ?? 0);
        sum.totalVolume += Number(gc.totalVolume || 0);
        return sum;
    }, {
        totalPackages: 0,
        totalWeight: 0,
        totalVolume: 0,
    });

    totals.totalWeight = roundJobMeasure(totals.totalWeight);
    totals.totalVolume = roundJobMeasure(totals.totalVolume);
    totals.loadWeight = totals.totalWeight;
    const firstGcWithUom = gcs.find((g) => g.loadWeightUom);
    totals.loadWeightUom = firstGcWithUom?.loadWeightUom || null;

    return gcRepository.updateBooking(tx, bookingId, totals);
}

function roundJobMeasure(value) {
    return Number(Number(value || 0).toFixed(3));
}

function normalizeUom(value) {
    return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isWeightUom(value) {
    const normalized = normalizeUom(value);
    return ['ton', 'tons', 'tonne', 'tonnes', 'mt', 'metricton', 'metrictons', 'kg', 'kgs', 'kilogram', 'kilograms'].includes(normalized);
}

function isVolumeUom(value) {
    const normalized = normalizeUom(value);
    return ['cft', 'cuft', 'cubicfeet', 'cubicfoot', 'ft3', 'cbm', 'cum', 'm3', 'cubicmeter', 'cubicmetre', 'cubicmeters', 'cubicmetres'].includes(normalized);
}

function calculateGcJobTotals(gc) {
    const shipmentDetails = gc.shipmentDetails || [];
    const firstWeightUom = shipmentDetails.find((item) => item.weightUom)?.weightUom;
    const firstVolumeUom = shipmentDetails.find((item) => item.volumeUom)?.volumeUom;

    const shipmentTotals = shipmentDetails.reduce((sum, item) => {
        const quantity = Number(item.quantity || 0);
        const lineWeight = item.totalWeight ?? (Number(item.weight || 0) * quantity);
        const weightInTon = convertWeightToTon(lineWeight, item.weightUom || firstWeightUom || gc.loadWeightUom);
        const volumeInCft = convertVolumeToCft(item.totalVolume, item.volumeUom || firstVolumeUom);

        sum.totalWeight += Number(weightInTon || 0);
        sum.totalVolume += Number(volumeInCft || 0);
        return sum;
    }, {
        totalWeight: 0,
        totalVolume: 0,
    });

    const headerWeightInTon = Number(gc.totalWeight ?? gc.loadWeight ?? 0);
    const headerVolumeInCft = Number(gc.totalVolume ?? 0);

    return {
        totalWeight: roundJobMeasure(headerWeightInTon || shipmentTotals.totalWeight),
        totalVolume: roundJobMeasure(headerVolumeInCft || shipmentTotals.totalVolume),
    };
}

function calculateResourceQty(masterResources = [], bookingJobTotals = {}) {
    const rows = [];
    const grouped = new Map();

    for (const resource of masterResources) {
        const key = `${resource.roleId || ''}::${normalizeUom(resource.baseUom)}`;
        const group = grouped.get(key) || [];
        group.push(resource);
        grouped.set(key, group);
    }

    for (const group of grouped.values()) {
        const base = group.find((item) => item.resourceType === 'BASE');
        const incremental = group.find((item) => item.resourceType === 'INCREMENTAL');

        if (!base || !incremental) {
            continue;
        }

        const totalMeasure = isWeightUom(base.baseUom)
            ? Number(bookingJobTotals.totalWeight || 0)
            : isVolumeUom(base.baseUom)
                ? Number(bookingJobTotals.totalVolume || 0)
                : 0;

        if (!totalMeasure || !Number(base.baseQty || 0) || !Number(incremental.baseQty || 0)) {
            continue;
        }

        const remainingMeasure = Math.max(totalMeasure - Number(base.baseQty || 0), 0);
        const incrementalBlocks = Math.floor(remainingMeasure / Number(incremental.baseQty || 0));

        rows.push({
            roleId: base.roleId,
            baseUom: base.baseUom,
            resourceType: base.resourceType,
            baseQty: base.baseQty,
            incrementalBaseUom: incremental.baseUom,
            incrementalBaseQty: incremental.baseQty,
            qty: Number(base.qty || 0) + (incrementalBlocks * Number(incremental.qty || 0)),
        });
    }

    return rows;
}

async function syncBookingJobResourceQty(tx, bookingJob, totals) {
    if (!bookingJob?.jobId) {
        return;
    }

    const [masterResources, bookingResources] = await Promise.all([
        tx.MST_OPS_Job_Resource.findMany({
            where: { jobId: bookingJob.jobId },
        }),
        tx.OPS_BR_Job_Resource.findMany({
            where: { bookingJobId: bookingJob.id },
            select: {
                id: true,
                roleId: true,
                baseUom: true,
                resourceType: true,
                baseQty: true,
            },
        }),
    ]);
    const calculatedResources = calculateResourceQty(masterResources, totals);

    for (const resource of calculatedResources) {
        const bookingResource = bookingResources.find((item) => (
            item.roleId === resource.roleId
            && item.resourceType === resource.resourceType
            && Number(item.baseQty || 0) === Number(resource.baseQty || 0)
            && normalizeUom(item.baseUom) === normalizeUom(resource.baseUom)
        ));

        if (!bookingResource) {
            continue;
        }

        await tx.OPS_BR_Job_Resource.update({
            where: { id: bookingResource.id },
            data: { qty: resource.qty },
        });

        const incrementalBookingResource = bookingResources.find((item) => (
            item.roleId === resource.roleId
            && item.resourceType === 'INCREMENTAL'
            && Number(item.baseQty || 0) === Number(resource.incrementalBaseQty || 0)
            && normalizeUom(item.baseUom) === normalizeUom(resource.incrementalBaseUom)
        ));

        if (incrementalBookingResource) {
            await tx.OPS_BR_Job_Resource.update({
                where: { id: incrementalBookingResource.id },
                data: { qty: 0 },
            });
        }
    }
}

async function syncConfirmedGcTotalsToBookingJobs(tx, gc) {
    const totals = calculateGcJobTotals(gc);
    const where = gc.bookingId
        ? {
            OR: [
                { gcId: gc.id },
                {
                    bookingRequestId: gc.bookingId,
                    gcId: null,
                },
            ],
        }
        : { gcId: gc.id };

    const bookingJobs = await tx.OPS_BR_Job.findMany({
        where,
        select: {
            id: true,
            jobId: true,
        },
    });

    const { syncBookingJobMetrics } = require("../../fleet/trip/trip.mapper");

    for (const bookingJob of bookingJobs) {
        await tx.OPS_BR_Job.update({
            where: { id: bookingJob.id },
            data: totals,
        });
        await syncBookingJobResourceQty(tx, bookingJob, totals);
    }

    if (bookingJobs.length > 0) {
        await syncBookingJobMetrics(tx, bookingJobs.map((j) => j.id));
    }
}

const GC_REPLACEABLE_CHILD_TABLES = {
    Charge: "OM_BR_Charge",
    shipmentDetails: "OM_BR_Goods",
    invoice: "OM_BR_Invoice",
    articles: "OM_BR_Article",
    instructions: "OM_BR_Instruction",
    transportSubService: "OM_BR_Transport_SubService",
};

const GC_BOOKING_ONLY_CHILD_KEYS = ["BookingService", "bookingJobs"];

function getPresentKeys(body, keys) {
    return keys.filter((key) => Object.prototype.hasOwnProperty.call(body, key));
}

function removeBookingOnlyChildrenForGc(body) {
    for (const key of GC_BOOKING_ONLY_CHILD_KEYS) {
        delete body[key];
    }
}

async function resolveSelectedBookingPolicy(tx, bookingId) {
    const policy = await gcRepository.getBookingCnPolicy(tx, bookingId);
    if (!policy) {
        throw AppError.notFound("Booking not found");
    }

    if (!policy.multiCNAllowed && policy.existingCnCount > 0) {
        throw AppError.unprocessable("Multiple CN is not allowed for this customer against the selected booking");
    }

    return {
        shouldMergeWithBooking: policy.multiCNAllowed && policy.existingCnCount > 0,
        shouldUpdatePrimaryGcLink: policy.existingCnCount === 0,
    };
}

async function syncGCChildTables(tx, gc, replacementKeys = [], replaceDocuments = false) {
    for (const key of replacementKeys) {
        const table = GC_REPLACEABLE_CHILD_TABLES[key];
        if (!table) {
            continue;
        }

        await gcRepository.linkGcChildRowsToBooking(tx, table, gc.id, gc.bookingId);
        await gcRepository.deleteBookingOnlyChildRows(tx, table, gc.bookingId);
    }

    if (replaceDocuments) {
        await gcRepository.linkGcDocumentsToBooking(tx, gc.id, gc.bookingId);
        await gcRepository.deleteBookingOnlyDocuments(tx, gc.bookingId);
    }
}

async function linkGcChildTablesToBooking(tx, gc, replacementKeys = [], linkDocuments = false) {
    for (const key of replacementKeys) {
        const table = GC_REPLACEABLE_CHILD_TABLES[key];
        if (!table) {
            continue;
        }

        await gcRepository.linkGcChildRowsToBooking(tx, table, gc.id, gc.bookingId);
    }

    if (linkDocuments) {
        await gcRepository.linkGcDocumentsToBooking(tx, gc.id, gc.bookingId);
    }
}

async function unlinkAdditionalCnServiceRowsFromBooking(tx, gc) {
    await Promise.all([
        gcRepository.unlinkGcChildRowsFromBooking(tx, "OM_BR_Service", gc.id),
        gcRepository.unlinkGcChildRowsFromBooking(tx, "OM_BR_Transport_SubService", gc.id),
    ]);
}

async function autoCreateBookingFromGC(tx, gcBody) {
    const prefixType = await gcRepository.findStatus(tx, "DocumentType", "BR");
    if (!prefixType) throw AppError.notFound("Prefix type for PR not found");

    const bookingNo = await commonUtility.generatePrefixNumber({
        typeId: prefixType.id,
        branchId: gcBody.bookingBranchId,
        clientId: gcBody.clientId,
        companyId: gcBody.companyId,
        tx,
    });

    const statusValue = gcBody.submit ? "Submitted" : "Draft";
    const brStatus = await gcRepository.findStatus(tx, "BookingStatus", statusValue);
    if (!brStatus) {
        throw AppError.notFound(`Booking status '${statusValue}' not found`);
    }

    if (!gcBody.riskCoverId) {
        const defaultRisk = await gcRepository.findStatus(tx, "RiskCover", "Carrier")
            || await gcRepository.findStatus(tx, "RiskCover", "Owner")
            || await tx.mST_GBL_GeneralCode.findFirst({ where: { type: "RiskCover" } });
        if (defaultRisk) gcBody.riskCoverId = defaultRisk.id;
    }

    if (!gcBody.serviceNetworkId) {
        const defaultNetwork = await tx.mST_OPS_Service_Network.findFirst({ where: { deleted: false } })
            || await tx.mST_OPS_Service_Network.findFirst();
        if (defaultNetwork) gcBody.serviceNetworkId = defaultNetwork.id;
    }

    const booking = await gcRepository.createBooking(tx, buildAutoBookingData(gcBody, bookingNo, brStatus.id));

    await commonUtility.orderTracking({
        bookingId: booking.id,
        bookingNo: booking.bookingNo,
        status: statusValue,
        source: booking.servingBranchId,
        destination: booking.deliveryBranchId,
        currentLocation: booking.bookingBranchId || booking.servingBranchId,
        createdBy: booking.createdBy,
        createdById: booking.createdById,
        createdByRole: booking.createdByRole,
        clientId: booking.clientId,
        companyId: booking.companyId,
        tx,
    });

    return booking;
}

async function checkDuplicateSerials(shipmentDetails, excludeGcId = null) {

    if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) return;
    const incomingSerials = shipmentDetails.flatMap(item =>
        Array.isArray(item.serialNo)
            ? item.serialNo.map(s => String(s || "").trim()).filter(Boolean)
            : []
    );

    if (incomingSerials.length === 0) return;

    const existing = await prisma.oM_CN_Goods_Serial.findMany({
        where: {
            serialNo: { in: incomingSerials },
            ...(excludeGcId && {
                shipmentDetail: {
                    NOT: { gcId: excludeGcId }  
                }
            })
        },
        select: { serialNo: true }
    });

    if (existing.length > 0) {
        const dupes = existing.map(e => e.serialNo).join(", ");
        throw AppError.badRequest(
            `Serial number(s) already used in another CN: ${dupes}`
        );
    }
}

async function checkDuplicateLabelSerials(tx, shipmentDetails, excludeGcId = null) {
    if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) return;

    const incomingSerials = shipmentDetails.flatMap((item) => {
        const raw = item.labelSerialNo || item.labelSerial || item.labelSerials;
        if (Array.isArray(raw)) {
            return raw.map((s) => String(s || "").trim()).filter(Boolean);
        }
        return typeof raw === "string" && raw.trim() ? [raw.trim()] : [];
    });

    if (incomingSerials.length === 0) return;

    const existing = await tx.OM_CN_Goods_Label_Serial.findMany({
        where: {
            serialNo: { in: incomingSerials },
            shipmentDetail: {
                gcId: { not: null },
                ...(excludeGcId ? { NOT: { gcId: excludeGcId } } : {}),
            },
        },
        select: { serialNo: true },
    });

    if (existing.length > 0) {
        const dupes = [...new Set(existing.map((e) => e.serialNo))].join(", ");
        throw AppError.badRequest(
            `Label serial(s) already used in another CN: ${dupes}`
        );
    }
}

async function resolveAllowedLabelSerialDocs(tx, { bookingId = null, existingBooking = null, existingGcNumber = null } = {}) {
    const allowedUsedDocs = [];
    if (existingGcNumber) {
        allowedUsedDocs.push({ docType: 'CN', docNumber: existingGcNumber });
    }
    if (bookingId) {
        let bookingNo = existingBooking?.id === bookingId ? existingBooking?.bookingNo : null;
        if (!bookingNo) {
            const linkedBooking = await tx.OM_BR_Header.findUnique({
                where: { id: bookingId },
                select: { bookingNo: true },
            });
            bookingNo = linkedBooking?.bookingNo || null;
        }
        if (bookingNo) {
            allowedUsedDocs.push({ docType: 'Booking', docNumber: bookingNo });
        }
    }
    return allowedUsedDocs;
}

gcService.addGC = async (body, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            normalizeBookingReference(body);
            normalizeHeaderMeasures(body);

            body.gcNumber = await commonUtility.generateCnNumber({
                gcNumber: body.gcNumber,
                customerId: body.customerId,
                branchId: body.servingBranchId || body.bookingBranchId,
                servingBranchId: body.servingBranchId,
                clientId: body.clientId,
                companyId: body.companyId,
                user: body.createdBy,
                userName: body.createdBy,
                docType: 'CN',
                tx,
            });

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "CN",
                    currentStatus: "Draft",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });

                const status = await gcRepository.findStatus(tx, "CNStatus", "Submitted");
                if (!status) throw AppError.notFound("CN status 'SUBMITTED' not found");
                body.gcStatusId = status.id;

                if (Array.isArray(body.shipmentDetails)) {
                    await checkDuplicateLabelSerials(tx, body.shipmentDetails);
                    const allowedUsedDocs = await resolveAllowedLabelSerialDocs(tx, {
                        bookingId: body.bookingId,
                    });
                    await commonUtility.autoGenerateShipmentLabelSerials({
                        shipmentDetails: body.shipmentDetails,
                        customerId: body.customerId,
                        branchId: body.servingBranchId || body.bookingBranchId,
                        servingBranchId: body.servingBranchId,
                        docNumber: body.gcNumber,
                        docType: 'CN',
                        allowedUsedDocs,
                        user: body.createdBy,
                        userName: body.createdBy,
                        clientId: body.clientId,
                        companyId: body.companyId,
                        tx,
                    });
                }
            } else {
                const status = await gcRepository.findStatus(tx, "CNStatus", "Draft");
                if (!status) throw AppError.notFound("CN status 'DRAFT' not found");
                body.gcStatusId = status.id;
            }

            await resolveVehicleTypeId(tx, body);
            await resolveCnTypeFromTransportService(tx, body);

            const documentData = await commonUtility.uploadDocuments(documentsMeta, files, body, "CN");
            if (documentData) {
                body.attachments = documentData.attachments;
            }

            const hasSelectedBooking = Boolean(body.bookingId);

            const selectedBookingPolicy = hasSelectedBooking
                ? await resolveSelectedBookingPolicy(tx, body.bookingId)
                : {
                    shouldMergeWithBooking: false,
                    shouldUpdatePrimaryGcLink: true,
                };

            if (!body.bookingId && body.submit) {
                body.dropByConsignor = true;
                const booking = await autoCreateBookingFromGC(tx, body);
                body.bookingId = booking.id;
            } else if (body.bookingId && body.submit) {
                const linkedBooking = await tx.OM_BR_Header.findUnique({
                    where: { id: body.bookingId },
                    include: { brStatus: { select: { codeValue: true } } },
                });
                if (linkedBooking && linkedBooking.brStatus?.codeValue === "Draft") {
                    const submittedBrStatus = await gcRepository.findStatus(tx, "BookingStatus", "Submitted");
                    if (submittedBrStatus) {
                        await gcRepository.updateBooking(tx, body.bookingId, {
                            brStatusId: submittedBrStatus.id,
                            submit: true,
                        });
                        await commonUtility.orderTracking({
                            bookingId: body.bookingId,
                            bookingNo: linkedBooking.bookingNo,
                            status: "Submitted",
                            source: linkedBooking.servingBranchId,
                            destination: linkedBooking.deliveryBranchId,
                            currentLocation: linkedBooking.bookingBranchId || linkedBooking.servingBranchId,
                            createdBy: body.createdBy || linkedBooking.createdBy,
                            createdById: body.createdById || linkedBooking.createdById,
                            createdByRole: body.createdByRole || linkedBooking.createdByRole,
                            clientId: linkedBooking.clientId,
                            companyId: linkedBooking.companyId,
                            tx,
                        });
                    }
                }
            }

            const replacementKeys = getPresentKeys(body, Object.keys(GC_REPLACEABLE_CHILD_TABLES));
            const replaceDocuments = Array.isArray(documentsMeta) && documentsMeta.length > 0;
            const isAdditionalSelectedBookingCn = hasSelectedBooking && selectedBookingPolicy.shouldMergeWithBooking;
            const bookingMergeReplacementKeys = isAdditionalSelectedBookingCn
                ? replacementKeys.filter((key) => key !== "transportSubService")
                : replacementKeys;

            if (hasSelectedBooking && !selectedBookingPolicy.shouldMergeWithBooking) {
                removeBookingOnlyChildrenForGc(body);
            }

            await checkDuplicateSerials(body.shipmentDetails);

            if ('shipmentDetails' in body && Array.isArray(body.shipmentDetails)) {
                const totals = calculateHeaderTotalsFromShipmentDetails(
                    body.shipmentDetails,
                    body.loadWeightUom || body.weightUom,
                    body.volumeUom
                );
                body.totalWeight = totals.totalWeight;
                body.loadWeight = totals.totalWeight;
                body.totalVolume = totals.totalVolume;
            }

            const hasPickupByConsignee = Object.prototype.hasOwnProperty.call(body, "pickupByConsignee");
            const nestedData = await commonService.prepareNestedData(body);
            const gc = await gcRepository.createGc(tx, { ...body, ...nestedData, ...documentData });

            if (gc.bookingId) {
                await syncGCToBooking(tx, gc, {
                    updatePrimaryGcLink: selectedBookingPolicy.shouldUpdatePrimaryGcLink,
                    syncPickupByConsignee: hasPickupByConsignee,
                    updatedBy: body.createdBy || gc.createdBy || null,
                });
                await linkPrimaryBookingJobsToGc(tx, gc, selectedBookingPolicy.shouldUpdatePrimaryGcLink);

                if (selectedBookingPolicy.shouldMergeWithBooking) {
                    await linkGcChildTablesToBooking(tx, gc, bookingMergeReplacementKeys, replaceDocuments);
                    await unlinkAdditionalCnServiceRowsFromBooking(tx, gc);
                } else {
                    await syncGCChildTables(tx, gc, bookingMergeReplacementKeys, replaceDocuments);
                }

                await syncBookingTotalsFromLinkedGcs(tx, gc.bookingId);
            }

            await commonUtility.CNTracking({
                cnNumber: body.gcNumber,
                status: "Draft",
                fromBranchId: body.servingBranchId,
                toBranchId: body.deliveryBranchId,
                createdBy: body.createdBy,
                createdById: body.createdById,
                createdByRole: body.createdByRole,
                gcId: gc.id,
                bookingId: gc.bookingId,
                clientId: body.clientId,
                companyId: body.companyId,
                syncPackageTracking: true,
                tx,
            });

            return { message: "CN created successfully", data: gc };
        }, GC_TX_OPTIONS);
    } catch (err) {
        throw commonHandler(err, "OM_CN_Header", "addGC");
    }
};

gcService.updateGC = async (body, id, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            normalizeBookingReference(body);
            normalizeHeaderMeasures(body);

            const existing = await gcRepository.findGcById(tx, id, {
                gcStatus: true,
                booking: {
                    select: {
                        id: true,
                        gcId: true,
                        bookingNo: true,
                    },
                },
            });
            if (!existing) throw AppError.notFound("CN not found");

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "CN",
                    currentStatus: existing.gcStatusId,
                    nextStatus: "Submitted",
                    clientId: existing.clientId,
                    companyId: body.companyId || existing.companyId,
                    tx,
                });

                const status = await gcRepository.findStatus(tx, "CNStatus", "Submitted");
                if (!status) throw AppError.notFound("CN status 'SUBMITTED' not found");
                body.gcStatusId = status.id;

                const targetCustomerId = body.customerId || existing.customerId;
                const targetBranchId = body.servingBranchId || existing.servingBranchId || body.bookingBranchId || existing.bookingBranchId;
                const targetServingBranchId = body.servingBranchId || existing.servingBranchId;

                if (body.gcNumber && body.gcNumber !== existing.gcNumber) {
                    body.gcNumber = await commonUtility.generateCnNumber({
                        gcNumber: body.gcNumber,
                        customerId: targetCustomerId,
                        branchId: targetBranchId,
                        servingBranchId: targetServingBranchId,
                        clientId: body.clientId || existing.clientId,
                        companyId: body.companyId || existing.companyId,
                        user: body.updateBy || body.createdBy,
                        userName: body.updateBy || body.createdBy,
                        docType: 'CN',
                        tx,
                    });
                } else if (body.submit && !existing.gcNumber && !body.gcNumber) {
                    body.gcNumber = await commonUtility.generateCnNumber({
                        customerId: targetCustomerId,
                        branchId: targetBranchId,
                        servingBranchId: targetServingBranchId,
                        clientId: body.clientId || existing.clientId,
                        companyId: body.companyId || existing.companyId,
                        user: body.updateBy || body.createdBy,
                        userName: body.updateBy || body.createdBy,
                        docType: 'CN',
                        tx,
                    });
                }

                if (Array.isArray(body.shipmentDetails)) {
                    await checkDuplicateLabelSerials(tx, body.shipmentDetails, id);
                    const allowedUsedDocs = await resolveAllowedLabelSerialDocs(tx, {
                        bookingId: body.bookingId || existing.bookingId,
                        existingBooking: existing.booking,
                        existingGcNumber: existing.gcNumber,
                    });
                    await commonUtility.autoGenerateShipmentLabelSerials({
                        shipmentDetails: body.shipmentDetails,
                        customerId: targetCustomerId,
                        branchId: targetBranchId,
                        servingBranchId: targetServingBranchId,
                        docNumber: body.gcNumber || existing.gcNumber,
                        docType: 'CN',
                        allowedUsedDocs,
                        user: body.updateBy || body.createdBy,
                        userName: body.updateBy || body.createdBy,
                        clientId: body.clientId || existing.clientId,
                        companyId: body.companyId || existing.companyId,
                        tx,
                    });
                }

                if (!existing.bookingId && !body.bookingId) {
                    body.dropByConsignor = true;
                    const booking = await autoCreateBookingFromGC(tx, { ...existing, ...body, submit: true });
                    body.bookingId = booking.id;
                } else if (existing.bookingId || body.bookingId) {
                    const targetBookingId = body.bookingId || existing.bookingId;
                    const linkedBooking = await tx.OM_BR_Header.findUnique({
                        where: { id: targetBookingId },
                        include: { brStatus: { select: { codeValue: true } } },
                    });
                    if (linkedBooking && linkedBooking.brStatus?.codeValue === "Draft") {
                        const submittedBrStatus = await gcRepository.findStatus(tx, "BookingStatus", "Submitted");
                        if (submittedBrStatus) {
                            await gcRepository.updateBooking(tx, targetBookingId, {
                                brStatusId: submittedBrStatus.id,
                                submit: true,
                            });
                            await commonUtility.orderTracking({
                                bookingId: targetBookingId,
                                bookingNo: linkedBooking.bookingNo,
                                status: "Submitted",
                                source: linkedBooking.servingBranchId,
                                destination: linkedBooking.deliveryBranchId,
                                currentLocation: linkedBooking.bookingBranchId || linkedBooking.servingBranchId,
                                createdBy: body.updateBy || body.createdBy || linkedBooking.createdBy,
                                createdById: body.updateById || body.createdById || linkedBooking.createdById,
                                createdByRole: body.updateByRole || body.createdByRole || linkedBooking.createdByRole,
                                clientId: linkedBooking.clientId,
                                companyId: linkedBooking.companyId,
                                tx,
                            });
                        }
                    }
                }
            } else {
                const status = await gcRepository.findStatus(tx, "CNStatus", "Draft");
                if (!status) throw AppError.notFound("CN status 'DRAFT' not found");
                body.gcStatusId = status.id;
            }

            if (existing.gcStatus && existing.gcStatus.codeValue !== "Draft" && existing.gcStatus.codeValue !== "Submitted") {
                throw AppError.unprocessable("You can't update this CN. It is either in Approved or Confirmed state.");
            }

            await resolveVehicleTypeId(tx, body);
            await resolveCnTypeFromTransportService(tx, body);

            const replacementKeys = getPresentKeys(body, Object.keys(GC_REPLACEABLE_CHILD_TABLES));
            const replaceDocuments = Array.isArray(documentsMeta) && documentsMeta.length > 0;
            const isAdditionalBookingCn = Boolean(existing.booking?.gcId && existing.booking.gcId !== existing.id);
            const bookingMergeReplacementKeys = isAdditionalBookingCn
                ? replacementKeys.filter((key) => key !== "transportSubService")
                : replacementKeys;

            if ((body.bookingId || existing.bookingId) && (!existing.booking?.gcId || existing.booking.gcId === existing.id)) {
                removeBookingOnlyChildrenForGc(body);
            }

            if ('shipmentDetails' in body && Array.isArray(body.shipmentDetails)) {
                const totals = calculateHeaderTotalsFromShipmentDetails(
                    body.shipmentDetails,
                    body.loadWeightUom || body.weightUom || existing.loadWeightUom,
                    body.volumeUom
                );
                body.totalWeight = totals.totalWeight;
                body.loadWeight = totals.totalWeight;
                body.totalVolume = totals.totalVolume;
            }

            const hasPickupByConsignee = Object.prototype.hasOwnProperty.call(body, "pickupByConsignee");
            const nestedData = await commonService.prepareNestedUpdateData(body, existing, true, false);
            const documentData = await commonUtility.uploadDocuments(documentsMeta, files, existing, "CN");
            if (documentData) {
                body.attachments = documentData.attachments;
            }
            await checkDuplicateSerials(body.shipmentDetails, id);
            const updated = await gcRepository.updateGc(tx, id, { ...body, ...nestedData, ...documentData });

            if (body.submit && !Array.isArray(body.shipmentDetails)) {
                const targetCustomerId = body.customerId || existing.customerId;
                const targetBranchId = body.bookingBranchId || existing.bookingBranchId;
                await commonUtility.ensureExistingGoodsLabelSerials({
                        headerId: id,
                        foreignKey: 'gcId',
                        docNumber: updated.gcNumber || existing.gcNumber,
                        docType: 'CN',
                        user: body.updateBy || body.createdBy,
                        userName: body.updateBy || body.createdBy,
                        customerId: targetCustomerId,
                        branchId: targetBranchId,
                        clientId: body.clientId || existing.clientId,
                        companyId: body.companyId || existing.companyId,
                        tx,
                });
            }

            if (updated.bookingId) {
                const shouldUpdatePrimaryGcLink = !existing.booking?.gcId || existing.booking.gcId === existing.id;
                await syncGCToBooking(tx, updated, {
                    updatePrimaryGcLink: shouldUpdatePrimaryGcLink,
                    syncPickupByConsignee: hasPickupByConsignee,
                    updatedBy: body.updateBy || updated.updateBy || existing.createdBy || null,
                });
                await linkPrimaryBookingJobsToGc(tx, updated, shouldUpdatePrimaryGcLink);
                await linkGcChildTablesToBooking(tx, updated, bookingMergeReplacementKeys, replaceDocuments);
                if (isAdditionalBookingCn) {
                    await unlinkAdditionalCnServiceRowsFromBooking(tx, updated);
                }
                await syncBookingTotalsFromLinkedGcs(tx, updated.bookingId);
            }

            await gcRepository.deleteGcTracking(tx, id);

            await commonUtility.CNTracking({
                cnNumber: updated.gcNumber || existing.gcNumber,
                status: "Draft",
                fromBranchId: body.servingBranchId,
                toBranchId: body.deliveryBranchId,
                createdBy: existing.createdBy,
                createdById: existing.createdById,
                createdByRole: existing.createdByRole,
                gcId: existing.id,
                bookingId: existing.bookingId,
                clientId: existing.clientId,
                companyId: existing.companyId,
                syncPackageTracking: true,
                tx,
            });

            return { message: "CN updated successfully", data: updated };
        }, GC_TX_OPTIONS);
    } catch (err) {
        throw commonHandler(err, "OM_CN_Header", "updateGC");
    }
};

gcService.confirmGC = async (data, id) => {
    try {
        const existing = await gcRepository.findGcById(prisma, id, {
            shipmentDetails: true,
            servingBranch: { select: { branchName: true } },
            deliveryBranch: { select: { branchName: true } },
            booking: {
                select: {
                    dropByConsignor: true,
                    bookingBranchId: true,
                    brStatusId: true,
                    bookingNo: true,
                    createdBy: true,
                    createdById: true,
                    createdByRole: true,
                    serviceNetwork: {
                        select: {
                            pickupAndDelivery: true,
                        },
                    },
                    brStatus: {
                        select: { codeValue: true },
                    },
                },
            },
        });
        if (!existing) throw AppError.notFound("CN not found");

        const shipmentDetails = existing.shipmentDetails || [];
        if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) {
            throw AppError.unprocessable(
                "Goods Handling Unit (GHU / Shipment Details) are required. CN cannot be confirmed without GHU details."
            );
        }

        if (!existing.billingPartyId) {
            throw AppError.unprocessable(
                "Billing Party is required. CN cannot be confirmed without Billing Party."
            );
        }

        const incomingNumber = data.gcNumber || data.cnNumber;
        const isCurrentTemp = /^TEMP/i.test(String(existing.gcNumber || '').trim());

        if (isCurrentTemp) {
            if (!incomingNumber || !String(incomingNumber).trim() || /^TEMP/i.test(String(incomingNumber).trim())) {
                throw AppError.badRequest(
                    `This CN has a temporary number ('${existing.gcNumber}'). A valid pre-printed CN number is required to confirm.`
                );
            }
        }

        if (incomingNumber && String(incomingNumber).trim() !== existing.gcNumber) {
            const trimmedNumber = String(incomingNumber).trim();
            const verifiedNumber = await commonUtility.validateAndRecordPrePrintedNumber({
                number: trimmedNumber,
                bookTypeValues: ['CN', 'GR', 'ConsignmentNote'],
                customerId: existing.customerId,
                branchId: existing.servingBranchId || existing.booking?.servingBranchId || existing.booking?.bookingBranchId,
                servingBranchId: existing.servingBranchId || existing.booking?.servingBranchId,
                clientId: existing.clientId,
                companyId: existing.companyId,
                docNumber: trimmedNumber,
                docType: 'CN',
                user: data.confirmBy,
                userName: data.confirmBy,
                tx: prisma,
            });

            await prisma.OM_CN_Header.update({
                where: { id: existing.id },
                data: { gcNumber: verifiedNumber },
            });

            if (existing.bookingId) {
                await prisma.OM_BR_Header.update({
                    where: { id: existing.bookingId },
                    data: {
                        gcNumber: verifiedNumber,
                        ...(data.confirmBy ? { updateBy: data.confirmBy } : {}),
                        updateAt: new Date(),
                    },
                });
            }

            existing.gcNumber = verifiedNumber;
        }

        const confirmedGcStatus = await gcRepository.findStatus(prisma, "CNStatus", "Confirmed");
        if (!confirmedGcStatus) throw AppError.notFound("CNStatus not found");

        await statusHandlerService.validateNextStatusTransition({
            documentType: "CN",
            currentStatus: existing.gcStatusId,
            nextStatus: confirmedGcStatus.id,
            clientId: existing.clientId,
            companyId: existing.companyId,
        });

        const updatedGC = await gcRepository.updateGc(prisma, id, {
            gcStatusId: confirmedGcStatus.id,
            confirmById: data.confirmById || existing.createdById,
            confirmBy: data.confirmBy,
            confirmAt: data.confirmAt || new Date(),
        });
        const isPickupAndDeliveryNetwork = existing.booking?.serviceNetwork?.pickupAndDelivery === true;

        await syncConfirmedGcTotalsToBookingJobs(prisma, existing);

        await commonUtility.CNTracking({
            cnNumber: existing.gcNumber,
            status: "Confirmed",
            fromBranchId: existing.servingBranchId,
            toBranchId: existing.deliveryBranchId,
            createdBy: data.confirmBy,
            createdById: data.confirmById || existing.createdById,
            createdByRole: data.confirmByRole || existing.createdByRole,
            gcId: existing.id,
            bookingId: existing.bookingId,
            clientId: existing.clientId,
            companyId: existing.companyId,
            syncPackageTracking: true,
        });

        // dropByConsignor: confirm the linked booking when CN is confirmed
        const isDropByConsignor = existing.dropByConsignor === true || existing.booking?.dropByConsignor === true;
        if (isDropByConsignor) {
            const existingInv = await prisma.HUB_INV_CN_Header.findFirst({
                where: { gcId: id },
            });
            if (!existingInv) {
                const cnInvData = buildCnInvData(
                    { ...existing, booking: { bookingBranchId: existing.booking?.bookingBranchId || existing.bookingBranchId } },
                    { isDropByConsignor: true }
                );
                await prisma.HUB_INV_CN_Header.create({ data: cnInvData });
            }
        }

        if (existing.bookingId) {
            const confirmedBrStatus = await gcRepository.findStatus(prisma, "BookingStatus", "Confirmed");
            if (confirmedBrStatus && existing.booking?.brStatusId !== confirmedBrStatus.id) {
                try {
                    await gcRepository.updateBooking(prisma, existing.bookingId, {
                        brStatusId: confirmedBrStatus.id,
                        confirmById: data.confirmById || existing.createdById,
                        confirmBy: data.confirmBy,
                        confirmAt: data.confirmAt || new Date(),
                        updateBy: data.confirmBy || existing.booking?.createdBy || null,
                        updateAt: new Date(),
                    });
                    await commonUtility.orderTracking({
                        bookingId: existing.bookingId,
                        bookingNo: existing.booking?.bookingNo,
                        status: "Confirmed",
                        source: existing.servingBranchId,
                        destination: existing.deliveryBranchId,
                        currentLocation: existing.bookingBranchId || existing.servingBranchId,
                        createdBy: data.confirmBy || existing.booking?.createdBy,
                        createdById: data.confirmById || existing.createdById,
                        createdByRole: data.confirmByRole || existing.createdByRole,
                        clientId: existing.clientId,
                        companyId: existing.companyId,
                    });
                } catch (bookingConfirmErr) {
                    // Booking confirm failed (e.g. invalid transition) — GC confirm still succeeds
                    const logger = require('../../../../shared/logging/winstonLogger')('[GCConfirm]');
                    logger.warn(`Auto-confirm booking ${existing.bookingId} failed: ${bookingConfirmErr.message}`);
                }
            }
        }

        return {
            message: "CN confirmed successfully",
            data: { updatedGC },
        };
    } catch (err) {
        throw commonHandler(err, "OM_CN_Header", "confirmGC");
    }
};

gcService.getGCCountByStatus = async (filters = {}) => {
    try {
        const where = {};
        if (filters.clientId) where.clientId = Number(filters.clientId);
        if (filters.companyId) where.companyId = filters.companyId;
        if (filters.branchId) where.bookingBranchId = filters.branchId;

        const grouped = await gcRepository.groupGcByStatus(where);
        const statusIds = grouped.map((group) => group.gcStatusId);
        const statuses = await gcRepository.findStatusesByIds(statusIds);

        return {
            message: "CN status count retrieved successfully",
            data: mapGcStatusCounts(grouped, statuses),
        };
    } catch (err) {
        throw commonHandler(err, "OM_CN_Header", "getGCCountByStatus");
    }
};

gcService.updateCNPodStatus = async (cnId, payload = {}, files = [], user = {}, headers = {}) => {
    try {
        let filesMetaRaw = payload.filesMeta;
        let normalizedFilesMeta = [];
        if (filesMetaRaw) {
            if (typeof filesMetaRaw === 'string') {
                try { normalizedFilesMeta = JSON.parse(filesMetaRaw); } catch (e) { normalizedFilesMeta = [filesMetaRaw]; }
            } else if (Array.isArray(filesMetaRaw)) {
                normalizedFilesMeta = filesMetaRaw.map(m => {
                    if (typeof m === 'string') {
                        try { return JSON.parse(m); } catch (e) { return m; }
                    }
                    return m;
                });
            } else if (typeof filesMetaRaw === 'object' && filesMetaRaw !== null) {
                normalizedFilesMeta = [filesMetaRaw];
            }
        }
        if (!Array.isArray(normalizedFilesMeta)) normalizedFilesMeta = [normalizedFilesMeta];

        const targetCnId = String(cnId || payload.cnId || payload.gcId || payload.id || (normalizedFilesMeta[0]?.cnId) || '').trim();
        const targetCnNumber = String(payload.cnNumber || payload.gcNumber || (normalizedFilesMeta[0]?.cnNumber) || '').trim();

        if (!targetCnId && !targetCnNumber) {
            throw AppError.badRequest("cnId or cnNumber is required");
        }

        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetCnId);
        const isSuperAdmin = user.role === 'Super Admin' || user.isSuperAdmin;
        const filterClientId = (!isSuperAdmin && user.clientId) ? Number(user.clientId) : undefined;

        let cn = await prisma.OM_CN_Header.findFirst({
            where: {
                OR: [
                    isUuid ? { id: targetCnId } : null,
                    targetCnNumber ? { gcNumber: { equals: targetCnNumber, mode: "insensitive" } } : null,
                    !isUuid && targetCnId ? { gcNumber: { equals: targetCnId, mode: "insensitive" } } : null,
                ].filter(Boolean),
                ...(filterClientId ? { clientId: filterClientId } : {}),
            },
            include: {
                podStatus: true,
                attachments: true,
            }
        });

        if (!cn) {
            cn = await prisma.OM_CN_Header.findFirst({
                where: {
                    OR: [
                        isUuid ? { id: targetCnId } : null,
                        targetCnNumber ? { gcNumber: { equals: targetCnNumber, mode: "insensitive" } } : null,
                        !isUuid && targetCnId ? { gcNumber: { equals: targetCnId, mode: "insensitive" } } : null,
                    ].filter(Boolean),
                },
                include: {
                    podStatus: true,
                    attachments: true,
                }
            });
        }

        if (!cn) {
            throw AppError.notFound(`CN record '${targetCnNumber || targetCnId}' not found`);
        }

        const clientId = cn.clientId || user.clientId || 1000;
        const companyId = headers['company'] || user.companyId || cn.companyId;

        let podStatusId = payload.podStatusId || null;
        const rawPodStatus = payload.podStatus || (payload.podOk === true ? 'OK' : (payload.podOk === false ? 'NOT OK' : null)) || payload.status || payload.podState;

        if (!podStatusId && rawPodStatus) {
            let codeVal = String(rawPodStatus).trim();
            if (codeVal.toUpperCase() === 'OK') codeVal = 'OK';
            else if (codeVal.toUpperCase() === 'NOT OK' || codeVal.toUpperCase() === 'NOTOK') codeVal = 'NOT OK';

            if (codeVal.length > 25 && codeVal.includes('-')) {
                const existingGc = await prisma.MST_GBL_GeneralCode.findFirst({
                    where: { id: codeVal, deleted: false }
                });
                if (existingGc) podStatusId = existingGc.id;
            }

            if (!podStatusId) {
                let gc = await prisma.MST_GBL_GeneralCode.findFirst({
                    where: {
                        codeType: 'CNPodStatus',
                        codeValue: { equals: codeVal, mode: 'insensitive' },
                        deleted: false,
                        isActive: true,
                    }
                });

                if (!gc) {
                    gc = await prisma.MST_GBL_GeneralCode.create({
                        data: {
                            codeType: 'CNPodStatus',
                            codeValue: codeVal,
                            description: `CN POD Status - ${codeVal}`,
                            clientId: Number(clientId),
                            companyId: companyId || cn.companyId || null,
                            createdBy: user.name || 'System',
                            createdById: user.id || 'System',
                            createdByRole: user.role || 'System',
                            isActive: true,
                            deleted: false,
                        }
                    });
                }
                podStatusId = gc.id;
            }
        }

        let uploadedDocuments = [];
        if (Array.isArray(files) && files.length > 0) {
            const uploadedResults = await GCSUploader.uploadMultipleToGCS(files, `${clientId}/CN/POD/`);

            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const result = uploadedResults[i];
                const gcsUrl = typeof result === 'string' ? result : (result?.signedUrl || result?.publicUrl || result?.gcsPath);
                const meta = normalizedFilesMeta.find(m => m && (
                    (m.uniqueId && (file.fieldname === m.uniqueId || file.originalname?.includes(m.uniqueId) || file.filename?.includes(m.uniqueId))) ||
                    (m.id && (file.fieldname === m.id || file.originalname?.includes(m.id) || file.filename?.includes(m.id)))
                )) || normalizedFilesMeta[i] || {};

                const docRecord = await prisma.MST_GBL_Document.create({
                    data: {
                        moduleName: 'GoodsConsignment',
                        documentType: meta.documentType || 'POD',
                        documentNumber: meta.documentNumber || null,
                        description: meta.description || payload.remarks || `POD Document (${rawPodStatus || 'Uploaded'})`,
                        attachmentUrl: gcsUrl,
                        goodsConsignmentId: cn.id,
                        clientId: Number(clientId),
                        createdBy: user.name || 'System',
                        createdById: user.id || 'System',
                        createdByRole: user.role || 'System',
                    }
                });
                uploadedDocuments.push(docRecord);
            }
        }

        // Also handle pre-existing URLs in filesMeta if supplied
        for (const meta of normalizedFilesMeta) {
            const existingUrl = meta.attachmentUrl || meta.documentUrl || meta.url;
            if (existingUrl && !uploadedDocuments.some(d => d.attachmentUrl === existingUrl)) {
                const docRecord = await prisma.MST_GBL_Document.create({
                    data: {
                        moduleName: 'GoodsConsignment',
                        documentType: meta.documentType || 'POD',
                        documentNumber: meta.documentNumber || null,
                        description: meta.description || payload.remarks || `POD Document (${rawPodStatus || 'Uploaded'})`,
                        attachmentUrl: existingUrl,
                        goodsConsignmentId: cn.id,
                        clientId: Number(clientId),
                        createdBy: user.name || 'System',
                        createdById: user.id || 'System',
                        createdByRole: user.role || 'System',
                    }
                });
                uploadedDocuments.push(docRecord);
            }
        }

        const updatedCn = await prisma.OM_CN_Header.update({
            where: { id: cn.id },
            data: {
                ...(podStatusId ? { podStatusId } : {}),
                ...(payload.remarks ? { remarks: payload.remarks } : {}),
                updateBy: user.id || user.name || 'System',
                updateAt: new Date(),
            },
            include: {
                podStatus: true,
                attachments: true,
            }
        });

        if (Array.isArray(updatedCn.attachments) && updatedCn.attachments.length > 0) {
            updatedCn.attachments = await mapAttachmentsWithSignedUrl(updatedCn.attachments);
        }

        if (uploadedDocuments.length > 0) {
            uploadedDocuments = await mapAttachmentsWithSignedUrl(uploadedDocuments);
        }

        const podDocuments = (updatedCn.attachments || []).filter(
            doc => String(doc.documentType || '').toUpperCase() === 'POD'
        );

        return {
            message: "CN POD status updated successfully",
            data: {
                ...updatedCn,
                podStatus: updatedCn.podStatus?.codeValue || rawPodStatus || "OK",
                podCount: podDocuments.length,
                uploadedDocuments,
            }
        };
    } catch (err) {
        throw commonHandler(err, "OM_CN_Header", "updateCNPodStatus");
    }
};

gcService.buildGcSearchSummary = async (where = {}) => {
    const statusSummary = await gcService.buildGcStatusSummary(where);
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

gcService.buildGcStatusSummary = async (where = {}) => {
    return statusSummaryHelper.buildStatusSummary({
        model: 'OM_CN_Header',
        statusField: 'gcStatusId',
        statusRelations: ['gcStatus'],
        where,
        moduleName: 'OM_CN_Header',
    });
};

gcService.checkCustomerPrePrinted = async ({
    customerId,
    date,
    branchId,
    servingBranchId,
    clientId,
    companyId,
    tx,
} = {}) => {
    const effectiveBranchId = servingBranchId || branchId;
    if (!customerId || !String(customerId).trim()) {
        throw AppError.badRequest("customerId is required");
    }
    if (!date) {
        throw AppError.badRequest("date is required");
    }

    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
        throw AppError.badRequest("Invalid date format");
    }

    const prismaClient = tx || prisma;

    let resolvedCustomerId = String(customerId).trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resolvedCustomerId)) {
        const cust = await prismaClient.MST_CC_Customer.findFirst({
            where: { code: resolvedCustomerId, deleted: false },
            select: { id: true }
        });
        if (cust) {
            resolvedCustomerId = cust.id;
        }
    }

    const startOfDay = new Date(parsedDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(parsedDate);
    endOfDay.setHours(23, 59, 59, 999);

    const isDocPrePrinted = async (bookTypeFilter) => {
        const baseWhere = {
            deleted: false,
            bookType: {
                codeValue: { in: bookTypeFilter, mode: 'insensitive' }
            },
            startDate: { lte: endOfDay },
            endDate: { gte: startOfDay },
            status: {
                codeValue: { notIn: ['Blocked', 'Cancelled'] }
            },
            ...(clientId ? { clientId: Number(clientId) } : {})
        };

        const findBookNature = async (filter) => {
            const prePrintedBook = await prismaClient.MST_OPS_Stationary.findFirst({
                where: {
                    ...baseWhere,
                    ...filter,
                    nature: {
                        codeValue: { in: ['Pre-Printed', 'PrePrinted', 'Pre Printed'], mode: 'insensitive' }
                    }
                },
                include: {
                    nature: { select: { codeValue: true } }
                },
                orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }]
            });
            if (prePrintedBook?.nature?.codeValue) {
                return String(prePrintedBook.nature.codeValue).trim();
            }

            const book = await prismaClient.MST_OPS_Stationary.findFirst({
                where: {
                    ...baseWhere,
                    ...filter,
                },
                include: {
                    nature: { select: { codeValue: true } }
                },
                orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }]
            });
            return book?.nature?.codeValue ? String(book.nature.codeValue).trim() : null;
        };

        // 1. Customer level check
        const customerNature = await findBookNature({ customerId: resolvedCustomerId });
        if (customerNature) {
            return /pre-?printed/i.test(customerNature);
        }

        // 2. Branch level check (customerId is null)
        if (effectiveBranchId) {
            const branchNature = await findBookNature({ branchId: effectiveBranchId, customerId: null });
            if (branchNature) {
                return /pre-?printed/i.test(branchNature);
            }
        }

        // 3. Company level check (neither branch nor customer)
        const companyNature = await findBookNature({ branchId: null, customerId: null });
        if (companyNature) {
            return /pre-?printed/i.test(companyNature);
        }

        return false;
    };

    const [cn, ghu] = await Promise.all([
        isDocPrePrinted(['CN', 'GR', 'ConsignmentNote']),
        isDocPrePrinted(['GHULabel', 'Label', 'GHU_Label'])
    ]);

    return { cn, ghu };
};

module.exports = {
    ...gcService,
    autoCreateBookingFromGC
};


