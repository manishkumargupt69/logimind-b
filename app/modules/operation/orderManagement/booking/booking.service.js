const bookingService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const AppError = require('../../../../shared/errors/AppError');
const commonService = require("../common.service");
const bookingRepository = require("./booking.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const {
    buildGcCreateData,
    buildHubInventoryHeader,
    buildHubInventoryDetail,
} = require("./booking.mapper");
const { buildCnInvData } = require("../gc/gc.mapper");
const { prepareBookingBusinessPayload } = require("./booking.businessValidator");

// Rename each file so its originalname starts with the matching meta uniqueId
function renameFilesWithMeta(files, documentsMeta) {
    if (!Array.isArray(files) || !files.length) return files;
    return files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) return file;
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });
}

const BOOKING_TX_OPTIONS = {
    maxWait: 20000,
    timeout: 120000,
};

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

function convertWeightToTon(value, uom) {
    const amount = Number(value || 0);
    if (!amount) return 0;
    return amount;
}

function convertVolumeToCft(value, uom) {
    const amount = Number(value || 0);
    const normalized = normalizeUom(uom);

    if (!amount) return 0;
    if (['cbm', 'cum', 'm3', 'cubicmeter', 'cubicmetre', 'cubicmeters', 'cubicmetres'].includes(normalized)) {
        return amount * 35.3146667;
    }

    return amount;
}

function roundMeasure(value) {
    return Number(Number(value || 0).toFixed(3));
}

function normalizeBookingHeaderMeasures(body) {
    if (!body || typeof body !== "object") return;

    if (body.loadWeight !== undefined && body.loadWeight !== null && body.loadWeight !== "") {
        const parsed = parseFloat(body.loadWeight);
        body.loadWeight = Number.isFinite(parsed) ? Number(parsed.toFixed(3)) : null;
    }
    if (body.totalWeight !== undefined && body.totalWeight !== null && body.totalWeight !== "") {
        const parsed = parseFloat(body.totalWeight);
        body.totalWeight = Number.isFinite(parsed) ? Number(parsed.toFixed(3)) : null;
    }
    if (!body.loadWeightUom) {
        body.loadWeightUom = body.weightUom || body.totalWeightUom || body.uom || null;
    }
}

function resolveJobMeasure(value, fallbackValue) {
    return roundMeasure(value ?? fallbackValue);
}

function calculateBookingResourceRows(jobResources = [], bookingJob = {}) {
    const rows = [];
    const grouped = new Map();
    const directCopyIds = new Set();

    for (const resource of jobResources) {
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
            ? Number(bookingJob.totalWeight || 0)
            : isVolumeUom(base.baseUom)
                ? Number(bookingJob.totalVolume || 0)
                : 0;

        if (!totalMeasure || !Number(base.baseQty || 0) || !Number(incremental.baseQty || 0)) {
            continue;
        }

        const remainingMeasure = Math.max(totalMeasure - Number(base.baseQty || 0), 0);
        const incrementalBlocks = Math.floor(remainingMeasure / Number(incremental.baseQty || 0));
        const calculatedQty = Number(base.qty || 0) + (incrementalBlocks * Number(incremental.qty || 0));

        rows.push({
            bookingJobId: bookingJob.id,
            resourceType: base.resourceType,
            baseUom: base.baseUom,
            baseQty: base.baseQty,
            roleId: base.roleId,
            qty: calculatedQty,
            remark: base.remark,
        });

        directCopyIds.add(base.id);
        directCopyIds.add(incremental.id);

        rows.push({
            bookingJobId: bookingJob.id,
            resourceType: incremental.resourceType,
            baseUom: incremental.baseUom,
            baseQty: incremental.baseQty,
            roleId: incremental.roleId,
            qty: 0,
            remark: incremental.remark,
        });
    }

    for (const resource of jobResources) {
        if (directCopyIds.has(resource.id)) {
            continue;
        }

        rows.push({
            bookingJobId: bookingJob.id,
            resourceType: resource.resourceType,
            baseUom: resource.baseUom,
            baseQty: resource.baseQty,
            roleId: resource.roleId,
            qty: resource.qty,
            remark: resource.remark,
        });
    }

    return rows;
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

async function resolveGcType(tx, booking, transportService) {
    const gcTypeId = transportService?.cnTypeId;

    if (!gcTypeId) {
        throw AppError.notFound(`CN type not found for this transport service`);
    }

    return gcTypeId;
}

async function generateGC(tx, booking) {
    const gcNumber = await commonUtility.generateCnNumber({
        gcNumber: booking.gcNumber,
        customerId: booking.customerId,
        branchId: booking.servingBranchId || booking.bookingBranchId,
        servingBranchId: booking.servingBranchId,
        clientId: booking.clientId,
        companyId: booking.companyId,
        docType: 'CN',
        user: booking.createdBy,
        userName: booking.createdBy,
        tx,
    });

    const transportService = await bookingRepository.findTransportService(tx, booking.transportServiceTypeId);
    const gcType = await resolveGcType(tx, booking, transportService);
    const gcStatusValue = booking.submit ? "Submitted" : "Draft";
    const gcStatus = await bookingRepository.findStatus(tx, "CNStatus", gcStatusValue);
    if (!gcStatus) {
        throw AppError.notFound(`CN status '${gcStatusValue}' not found`);
    }

    const gc = await bookingRepository.createGc(tx, buildGcCreateData(booking, gcNumber, gcType, gcStatus.id));

    await bookingRepository.updateBookingGcLink(tx, booking.id, gc);

    const gcLinkedTables = [
        "OM_BR_Charge",
        "OM_BR_Goods",
        "OM_BR_Invoice",
        "OM_BR_Service",
        "OM_BR_Article",
        "OM_BR_Instruction",
        "OPS_BR_Job",
        "OM_BR_Transport_SubService",
    ];

    for (const table of gcLinkedTables) {
        await bookingRepository.updateGcLinkedTable(tx, table, booking.id, gc.id);
    }

    await bookingRepository.updateGcLinkedDocuments(tx, booking.id, gc.id);

    await commonUtility.CNTracking({
        cnNumber: gcNumber,
        status: "Draft",
        fromBranchId: booking.servingBranchId,
        toBranchId: booking.deliveryBranchId,
        createdBy: booking.createdBy,
        createdById: booking.createdById,
        createdByRole: booking.createdByRole,
        gcId: gc.id,
        bookingId: booking.id,
        clientId: booking.clientId,
        companyId: booking.companyId,
        syncPackageTracking: true,
        tx,
    });

    if (booking.submit) {
        await commonUtility.CNTracking({
            cnNumber: gcNumber,
            status: "Submit",
            fromBranchId: booking.servingBranchId,
            toBranchId: booking.deliveryBranchId,
            createdBy: booking.createdBy,
            createdById: booking.createdById,
            createdByRole: booking.createdByRole,
            gcId: gc.id,
            bookingId: booking.id,
            clientId: booking.clientId,
            companyId: booking.companyId,
            syncPackageTracking: true,
            tx,
        });
    }

    return gc;
}

async function createHubInventory(tx, booking, gc) {
    const hubInv = await bookingRepository.createHubInventoryHeader(tx, buildHubInventoryHeader(booking, gc));
    const shipmentDetail = await bookingRepository.findBookingGoods(tx, booking.id);

    for (const article of shipmentDetail) {
        await bookingRepository.createHubInventoryDetail(tx, buildHubInventoryDetail(hubInv.id, article));
    }
}

async function copyJobMasterDataToBookingJobs(tx, bookingId) {
    const booking = await tx.OM_BR_Header.findUnique({
        where: { id: bookingId },
        select: {
            totalWeight: true,
            totalVolume: true,
            loadWeight: true,
            loadWeightUom: true,
            shipmentDetails: {
                select: {
                    quantity: true,
                    weight: true,
                    totalWeight: true,
                    totalVolume: true,
                    weightUom: true,
                    volumeUom: true,
                },
            },
        },
    });

    const shipmentDetails = booking?.shipmentDetails || [];
    const firstWeightUom = shipmentDetails.find((item) => item.weightUom)?.weightUom;
    const firstVolumeUom = shipmentDetails.find((item) => item.volumeUom)?.volumeUom;
    const shipmentTotalWeight = shipmentDetails.reduce((sum, item) => {
        const lineWeight = item.totalWeight ?? (Number(item.weight || 0) * Number(item.quantity || 0));
        return sum + convertWeightToTon(lineWeight, item.weightUom || firstWeightUom || booking?.loadWeightUom);
    }, 0);
    const shipmentTotalVolume = shipmentDetails.reduce(
        (sum, item) => sum + convertVolumeToCft(item.totalVolume, item.volumeUom || firstVolumeUom),
        0
    );
    const bookingTotalWeight = roundMeasure(
        convertWeightToTon(booking?.totalWeight ?? booking?.loadWeight, booking?.loadWeightUom || firstWeightUom) || shipmentTotalWeight
    );
    const bookingTotalVolume = roundMeasure(
        convertVolumeToCft(booking?.totalVolume, firstVolumeUom) || shipmentTotalVolume
    );

    const bookingJobs = await tx.OPS_BR_Job.findMany({
        where: {
            bookingRequestId: bookingId,
        },
        select: { id: true, jobId: true, totalWeight: true, totalVolume: true },
    });

    for (const bookingJob of bookingJobs) {
        const normalizedBookingJob = {
            ...bookingJob,
            totalWeight: resolveJobMeasure(bookingJob.totalWeight, bookingTotalWeight),
            totalVolume: resolveJobMeasure(bookingJob.totalVolume, bookingTotalVolume),
        };

        await tx.OPS_BR_Job.update({
            where: { id: bookingJob.id },
            data: {
                totalWeight: normalizedBookingJob.totalWeight,
                totalVolume: normalizedBookingJob.totalVolume,
            },
        });

        const jobId = bookingJob.jobId;
        if (!jobId) continue;

        const [jobEquipments, jobResources, materialIssues, jobInstructions] = await Promise.all([
            tx.MST_OPS_Job_Equipment.findMany({ where: { jobId } }),
            tx.MST_OPS_Job_Resource.findMany({ where: { jobId } }),
            tx.MST_OPS_Job_Material_Issue.findMany({ where: { jobId } }),
            tx.MST_OPS_Job_Instruction.findMany({ where: { jobId } }),
        ]);

        if (jobEquipments.length) {
            await tx.OPS_BR_Job_Equipment.createMany({
                data: jobEquipments.map((item) => ({
                    bookingJobId: bookingJob.id,
                    equipmentId: item.equipmentId,
                    locationId: item.locationId,
                    quantity: item.quantity,
                    remark: item.remark || null,
                })),
            });
        }

        if (jobResources.length) {
            const bookingResourceRows = calculateBookingResourceRows(jobResources, normalizedBookingJob);
            await tx.OPS_BR_Job_Resource.createMany({
                data: bookingResourceRows,
            });
        }

        if (materialIssues.length) {
            await tx.OPS_BR_Job_Material_Issue.createMany({
                data: materialIssues.map((item) => ({
                    bookingJobId: bookingJob.id,
                    buildingConfigurationId: item.buildingConfigurationId || null,
                    articleId: item.articleId || null,
                    itemId: item.itemId,
                    uom: item.uom,
                    quantity: item.quantity,
                })),
            });
        }

        if (jobInstructions.length) {
            await tx.OPS_BR_Job_Instruction.createMany({
                data: jobInstructions.map((item) => ({
                    bookingJobId: bookingJob.id,
                    instructionId: item.instructionId,
                    description: item.description || null,
                })),
            });
        }

        // bookingTask/taskActions/taskInstructions are now sourced from payload only.
    }
}

bookingService.addBooking = async (body, documentsMeta = [], files = []) => {
    try {
        // Upload files BEFORE the transaction to avoid ENOENT on Prisma retry
        const documentData = documentsMeta.length && files.length
            ? await commonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                body,
                "Booking"
            )
            : null;
        const attachmentsCreate = documentData?.attachments?.create?.length ? documentData : {};

        return await prisma.$transaction(async (tx) => {
            normalizeBookingHeaderMeasures(body);

            const { payload } = await prepareBookingBusinessPayload(
                body,
                {
                    clientId: body.clientId,
                    companyId: body.companyId,
                    createdById: body.createdById,
                },
                tx,
                {
                    source: body.source,
                    throwOnError: true,
                    generateBookingNo: true,
                }
            );

            Object.assign(body, payload);
            delete body.branchId;
            delete body.transportServiceName;
            delete body.subServiceNames;
            delete body.riskCoverName;
            delete body.bookingBranchName;
            delete body.servingBranchName;
            delete body.deliveryBranchName;
            delete body.serviceNetwork;
            delete body.billingParty;
            delete body.transportServiceType;
            delete body.vehicleType;
            delete body.riskCover;
            delete body.bookingBranch;
            delete body.contractId;
            delete body.subServiceId;

            await resolveVehicleTypeId(tx, body);

            if (body.submit && Array.isArray(body.shipmentDetails)) {
                await commonUtility.autoGenerateShipmentLabelSerials({
                    shipmentDetails: body.shipmentDetails,
                    customerId: body.customerId,
                    branchId: body.servingBranchId || body.bookingBranchId,
                    servingBranchId: body.servingBranchId,
                    docNumber: body.bookingNo,
                    docType: 'Booking',
                    user: body.createdBy,
                    userName: body.createdBy,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });
            }

            const nestedData = await commonService.prepareNestedData(body);

            const booking = await bookingRepository.createBooking(tx, {
                ...body,
                ...nestedData,
                ...attachmentsCreate,
            });

            await copyJobMasterDataToBookingJobs(tx, booking.id);

            let createdGc = null;
            if (booking.dropByConsignor === true && !booking.gcId) {
                const fullBookingForGc = await bookingRepository.findBookingById(tx, booking.id);
                if (fullBookingForGc) {
                    createdGc = await generateGC(tx, { ...fullBookingForGc, submit: Boolean(body.submit) });
                }
            }

            await commonUtility.orderTracking({
                bookingId: booking.id,
                bookingNo: booking.bookingNo,
                status: body.submit ? "Submitted" : "Draft",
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

            const finalBooking = createdGc ? await bookingRepository.findBookingById(tx, booking.id) : booking;

            return { message: "Booking created successfully", data: finalBooking || booking };
        }, BOOKING_TX_OPTIONS);
    } catch (err) {
        throw commonHandler(err, "BookingRequest", "addBooking");
    }
};

bookingService.updateBooking = async (body, id, documentsMeta = [], files = []) => {
    try {
        // Fetch existing for upload context before the transaction
        const existingForUpload = await prisma.OM_BR_Header.findFirst({
            where: { id },
            select: { createdBy: true, createdById: true, createdByRole: true, clientId: true, companyId: true },
        });

        // Upload files BEFORE the transaction to avoid ENOENT on Prisma retry
        const documentData = documentsMeta.length && files.length
            ? await commonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                {
                    createdBy: existingForUpload?.createdBy,
                    createdById: existingForUpload?.createdById,
                    createdByRole: existingForUpload?.createdByRole,
                    clientId: body.clientId || existingForUpload?.clientId,
                    companyId: body.companyId || existingForUpload?.companyId,
                },
                "Booking"
            )
            : null;
        const attachmentsCreate = documentData?.attachments?.create?.length ? documentData : {};

        return await prisma.$transaction(async (tx) => {
            normalizeBookingHeaderMeasures(body);
            const shouldSyncJobMasterData = Array.isArray(body.bookingJobs) && body.bookingJobs.length > 0;
            const booking = await bookingRepository.findBookingById(tx, id);

            if (!booking) throw AppError.notFound("Booking not found");

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "BR",
                    currentStatus: booking.brStatusId,
                    nextStatus: "Submitted",
                    clientId: booking.clientId,
                    companyId: body.companyId || booking.companyId,
                    tx,
                });

                const status = await bookingRepository.findStatus(tx, "BookingStatus", "Submitted");
                if (!status) throw AppError.notFound("Booking status 'Submitted' not found");
                body.brStatusId = status.id;

                const targetCustomerId = body.customerId || booking.customerId;
                const targetServingBranchId = body.servingBranchId || booking.servingBranchId;
                const targetBranchId = targetServingBranchId || body.bookingBranchId || booking.bookingBranchId;
                const allowedUsedDocs = [
                    ...(booking.gcNumber ? [{ docType: 'CN', docNumber: booking.gcNumber }] : []),
                    ...(Array.isArray(booking.gcs)
                        ? booking.gcs.filter((g) => g.gcNumber).map((g) => ({ docType: 'CN', docNumber: g.gcNumber }))
                        : []),
                ];
                if (Array.isArray(body.shipmentDetails)) {
                    await commonUtility.autoGenerateShipmentLabelSerials({
                        shipmentDetails: body.shipmentDetails,
                        customerId: targetCustomerId,
                        branchId: targetBranchId,
                        servingBranchId: targetServingBranchId,
                        docNumber: body.bookingNo || booking.bookingNo,
                        docType: 'Booking',
                        allowedUsedDocs,
                        user: body.updateBy || body.createdBy,
                        userName: body.updateBy || body.createdBy,
                        clientId: body.clientId || booking.clientId,
                        companyId: body.companyId || booking.companyId,
                        tx,
                    });
                }
            } else {
                const status = await bookingRepository.findStatus(tx, "BookingStatus", "Draft");
                if (!status) throw AppError.notFound("Booking status 'Draft' not found");
                body.brStatusId = status.id;
            }

            if (booking.brStatus && booking.brStatus.codeValue !== "Draft" && booking.brStatus.codeValue !== "Submitted") {
                throw AppError.unprocessable("You can't update this booking. It is either in Approved or Confirmed state.");
            }

            await resolveVehicleTypeId(tx, body);

            const nestedData = await commonService.prepareNestedUpdateData(body, booking, false, true);

            const updatedBooking = await bookingRepository.updateBooking(tx, id, {
                ...body,
                ...nestedData,
                ...attachmentsCreate,
            });

            if (body.submit && !Array.isArray(body.shipmentDetails)) {
                const targetCustomerId = body.customerId || booking.customerId;
                const targetBranchId = body.servingBranchId || booking.servingBranchId || body.bookingBranchId || booking.bookingBranchId;
                await commonUtility.ensureExistingGoodsLabelSerials({
                        headerId: id,
                        foreignKey: 'bookingRequestId',
                        docNumber: updatedBooking.bookingNo || booking.bookingNo,
                        docType: 'Booking',
                        user: body.updateBy || body.createdBy,
                        userName: body.updateBy || body.createdBy,
                        customerId: targetCustomerId,
                        branchId: targetBranchId,
                        servingBranchId: body.servingBranchId || booking.servingBranchId,
                        clientId: body.clientId || booking.clientId,
                        companyId: body.companyId || booking.companyId,
                        tx,
                });
            }

            if (shouldSyncJobMasterData) {
                await copyJobMasterDataToBookingJobs(tx, updatedBooking.id);
            }

            if (updatedBooking.gcId && Object.prototype.hasOwnProperty.call(body, 'pickupByConsignee')) {
                await tx.OM_CN_Header.update({
                    where: { id: updatedBooking.gcId },
                    data: { pickupByConsignee: Boolean(updatedBooking.pickupByConsignee) },
                });
            }

            if (updatedBooking.dropByConsignor === true && !updatedBooking.gcId && body.submit) {
                const fullBookingForGc = await bookingRepository.findBookingById(tx, updatedBooking.id);
                if (fullBookingForGc) {
                    await generateGC(tx, { ...fullBookingForGc, submit: true });
                }
            }

            await commonUtility.orderTracking({
                bookingId: updatedBooking.id,
                bookingNo: updatedBooking.bookingNo,
                status: body.submit ? "Submitted" : "Draft",
                source: updatedBooking.servingBranchId,
                destination: updatedBooking.deliveryBranchId,
                currentLocation: updatedBooking.bookingBranchId || updatedBooking.servingBranchId,
                remarks: "Booking updated",
                createdBy: updatedBooking.createdBy,
                createdById: updatedBooking.createdById,
                createdByRole: updatedBooking.createdByRole,
                clientId: updatedBooking.clientId,
                companyId: updatedBooking.companyId,
                tx,
            });

            return {
                message: "Booking updated successfully",
                data: updatedBooking,
            };
        }, BOOKING_TX_OPTIONS);
    } catch (err) {
        throw commonHandler(err, "OM_BR_Header", "updateBooking");
    }
};

bookingService.confirmBooking = async (body, id) => {
    let targetIds = [];
    if (Array.isArray(body?.ids) && body.ids.length > 0) {
        targetIds = [...new Set(body.ids.map(item => String(item).trim()).filter(Boolean))];
    } else if (id) {
        targetIds = [String(id).trim()];
    } else if (body?.id) {
        targetIds = [String(body.id).trim()];
    }

    if (!targetIds.length) {
        throw AppError.badRequest("No valid booking ID(s) provided");
    }

    const isBatch = Array.isArray(body?.ids);

    return prisma.$transaction(async (tx) => {
        const status = await bookingRepository.findStatus(tx, "BookingStatus", "Confirmed");
        if (!status) {
            throw AppError.notFound("Booking status 'Confirmed' not found");
        }

        const updatedBookings = [];

        for (const targetId of targetIds) {
            const booking = await bookingRepository.findBookingById(tx, targetId);

            if (!booking) {
                throw AppError.notFound(targetIds.length > 1 ? `Booking not found: ${targetId}` : "Booking not found");
            }

            await statusHandlerService.validateNextStatusTransition({
                documentType: "BR",
                currentStatus: booking.brStatusId,
                nextStatus: status.id,
                clientId: booking.clientId,
                companyId: booking.companyId,
                tx,
            });

            const updatedBooking = await bookingRepository.updateBooking(tx, targetId, {
                brStatusId: status.id,
                confirmById: body.confirmById || booking.confirmById || null,
                confirmBy: body.confirmBy || booking.confirmBy || null,
                confirmAt: body.confirmAt || new Date(),
                updateBy: body.confirmBy || booking.updateBy || booking.createdBy || null,
                updateAt: new Date(),
            });

            await commonUtility.orderTracking({
                bookingId: updatedBooking.id,
                bookingNo: updatedBooking.bookingNo,
                status: "Confirmed",
                source: updatedBooking.servingBranchId,
                destination: updatedBooking.deliveryBranchId,
                currentLocation: updatedBooking.bookingBranchId || updatedBooking.servingBranchId,
                createdBy: body.confirmBy || updatedBooking.createdBy,
                createdById: body.confirmById || updatedBooking.createdById,
                createdByRole: body.confirmByRole || updatedBooking.createdByRole,
                clientId: updatedBooking.clientId,
                companyId: updatedBooking.companyId,
                tx,
            });

            // Generate or confirm GC at confirm time
            const fullBookingForGc = await bookingRepository.findBookingById(tx, updatedBooking.id);
            let linkedGcId = booking.gcId;

            if (!linkedGcId) {
                if (booking.dropByConsignor === true) {
                    const shipmentDetails = fullBookingForGc?.shipmentDetails || [];
                    if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) {
                        throw AppError.unprocessable(
                            `Goods Handling Unit (GHU / Shipment Details) are required. CN cannot be confirmed without GHU details.`
                        );
                    }

                    if (!fullBookingForGc?.billingPartyId) {
                        throw AppError.unprocessable(
                            `Billing Party is required. CN cannot be confirmed without Billing Party.`
                        );
                    }

                    // dropByConsignor: create GC and immediately confirm it (unless it has a temporary pre-printed number)
                    const gc = await generateGC(tx, { ...fullBookingForGc, submit: true });
                    linkedGcId = gc.id;
                } else {
                    // Normal booking: create GC in Submitted state
                    const gc = await generateGC(tx, { ...fullBookingForGc, submit: true });
                    linkedGcId = gc.id;
                }
            }

            if (booking.dropByConsignor === true && linkedGcId) {
                const isTempNumber = /^TEMP/i.test(String(fullBookingForGc?.gcNumber || booking.gcNumber || '').trim());
                const confirmedCnStatus = !isTempNumber ? await bookingRepository.findStatus(tx, "CNStatus", "Confirmed") : null;
                if (confirmedCnStatus) {
                    await tx.OM_CN_Header.update({
                        where: { id: linkedGcId },
                        data: { gcStatusId: confirmedCnStatus.id },
                    });
                    await commonUtility.CNTracking({
                        cnNumber: fullBookingForGc?.gcNumber || booking.gcNumber,
                        status: "Confirmed",
                        fromBranchId: updatedBooking.servingBranchId,
                        toBranchId: updatedBooking.deliveryBranchId,
                        createdBy: body.confirmBy || updatedBooking.createdBy,
                        createdById: body.confirmById || updatedBooking.createdById,
                        createdByRole: body.confirmByRole || updatedBooking.createdByRole,
                        gcId: linkedGcId,
                        bookingId: updatedBooking.id,
                        clientId: updatedBooking.clientId,
                        companyId: updatedBooking.companyId,
                        syncPackageTracking: true,
                        tx,
                    });

                    // Fetch full GC for hub inventory
                    const linkedGc = await tx.OM_CN_Header.findUnique({
                        where: { id: linkedGcId },
                        select: {
                            id: true,
                            gcStatusId: true,
                            gcNumber: true,
                            servingBranchId: true,
                            servingBranch: { select: { branchName: true } },
                            deliveryBranchId: true,
                            deliveryBranch: { select: { branchName: true } },
                            clientId: true,
                            companyId: true,
                            serviceNetworkId: true,
                            createdBy: true,
                            createdById: true,
                            createdByRole: true,
                            customerId: true,
                            customerName: true,
                            customerCode: true,
                            consignorId: true,
                            consignorName: true,
                            consignorMobile: true,
                            consignorEmail: true,
                            consignorAddress: true,
                            consigneeId: true,
                            consigneeName: true,
                            consigneeMobile: true,
                            consigneeEmail: true,
                            consigneeAddress: true,
                            totalPackages: true,
                            totalWeight: true,
                            totalVolume: true,
                            shipmentDetails: {
                                select: {
                                    id: true,
                                    ghuSrNo: true,
                                    ghuCode: true,
                                    ghuDescription: true,
                                    totalWeight: true,
                                    weight: true,
                                    totalVolume: true,
                                },
                            },
                        },
                    });

                    if (linkedGc) {
                        const existingInv = await tx.HUB_INV_CN_Header.findFirst({
                            where: { gcId: linkedGcId },
                        });
                        if (!existingInv) {
                            const cnInvData = buildCnInvData(
                                { ...linkedGc, booking: { bookingBranchId: updatedBooking.bookingBranchId } },
                                { isDropByConsignor: true }
                            );
                            await tx.HUB_INV_CN_Header.create({ data: cnInvData });
                        }
                    }
                }
            }

            const refreshedBooking = await tx.OM_BR_Header.findUnique({ where: { id: targetId } });
            updatedBookings.push(refreshedBooking || updatedBooking);
        }

        return {
            message: isBatch
                ? (updatedBookings.length > 1 ? "Bookings confirmed successfully" : "Booking confirmed successfully")
                : "Booking confirmed successfully",
            data: isBatch ? updatedBookings : updatedBookings[0],
        };
    }, BOOKING_TX_OPTIONS);
};

bookingService.buildBookingSearchSummary = async (where = {}) => {
    const statusSummary = await bookingService.buildBookingStatusSummary(where);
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

bookingService.buildBookingStatusSummary = async (where = {}) => {
    return statusSummaryHelper.buildStatusSummary({
        model: 'OM_BR_Header',
        statusField: 'brStatusId',
        statusRelations: ['brStatus'],
        where,
        moduleName: 'OM_BR_Header',
    });
};

module.exports = bookingService;


