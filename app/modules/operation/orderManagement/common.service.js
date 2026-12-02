function mapToCreate(array, mapper) {
    if (!Array.isArray(array) || array.length === 0) {
        return undefined;
    }

    return {
        create: array.map(mapper)
    };
}

function mapToCreateWithFilter(array, mapper) {
    if (!Array.isArray(array) || array.length === 0) {
        return null;
    }

    const create = array
        .map(mapper)
        .filter((item) => item !== null && item !== undefined);

    if (create.length === 0) {
        return null;
    }

    return { create };
}

function normalizeArray(value) {
    return Array.isArray(value)
        ? value.map((item) => String(item || "").trim()).filter(Boolean)
        : String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function normalizeSerialNo(value) {
    return Array.isArray(value)
        ? value.map((item) => String(item || "").trim()).filter(Boolean)
        : [];
}

function mapGoodsSerials(item) {
    const serialNo = normalizeSerialNo(item.serialNo);

    return serialNo.length
        ? {
            create: serialNo.map((serialNo) => ({
                ghuid: item.ghuid,
                serialNo,
            })),
        }
        : undefined;
}

function mapGoodsLabelSerials(item) {
    const labelSerialNo = normalizeSerialNo(item.labelSerialNo || item.labelSerial || item.labelSerials);

    return labelSerialNo.length
        ? {
            create: labelSerialNo.map((serialNo) => ({
                ghuid: item.ghuid,
                serialNo,
            })),
        }
        : undefined;
}

function mapIncludingCharge(value) {
    const chargeTypeIds = normalizeArray(value);

    return chargeTypeIds.length
        ? {
            create: chargeTypeIds.map((chargeTypeId) => ({
                chargeTypeId,
            })),
        }
        : undefined;
}

function mapCharge(item, linkIds = {}) {
    return {
        chargeTypeId: item.chargeTypeId,
        chargeName: item.chargeName,
        chargeRate: item.chargeRate,
        chargeable: item.chargeable,
        rateBasisCode: item.rateBasisCode,
        materialGroup: item.materialGroup || null,
        chargeValue: item.chargeValue,
        taxRate: item.taxRate,
        taxValue: item.taxValue,
        totalAmount: item.totalAmount,
        isAutoPopulated: item.isAutoPopulated || false,
        includingCharge: mapIncludingCharge(item.includingCharge ?? item.includingChargeType),
        ...linkIds,
    };
}

function mapBookingTask(item = {}) {
    return {
        name: item.name,
        sequence: item.sequence,
        mandatory: item.mandatory,
        status: item.status || "Pending",
        taskActions: mapToCreate(item.taskActions, (action) => ({
            actionType: action.actionType,
            actionText: action.actionText,
            mandatory: action.mandatory,
        })),
        taskInstructions: mapToCreate(item.taskInstructions, (instruction) => ({
            instructionId: instruction.instructionId,
            remarks: instruction.remarks || null,
        })),
    };
}

async function prepareNestedData(body) {
    let bookingRequestId;
    if(body.bookingId){
        bookingRequestId = body.bookingId;
    }

    const result = {};

    // transportSubService - check if exists in body
    if ('transportSubService' in body) {
        const transportSubServiceData = mapToCreate(body.transportSubService, item => ({
            subServiceId: item,
            ...(bookingRequestId && { bookingRequestId }),
        }));
        if (transportSubServiceData) result.transportSubService = transportSubServiceData;
        delete body.transportSubService;
    }

    // Charge - check if exists in body
    if ('Charge' in body) {
        const chargeData = mapToCreate(body.Charge, item => mapCharge(item, {
            ...(bookingRequestId && { bookingRequestId }),
        }));
        if (chargeData) result.Charge = chargeData;
        delete body.Charge;
    }

    // instructions - check if exists in body
    if ('instructions' in body) {
        const instructionsData = mapToCreate(body.instructions, item => ({
            instructionName: item.instructionName,
            instructionType: item.instructionType,
            description: item.description,
            isAutoPopulated : item.isAutoPopulated || false,
            ...(bookingRequestId && { bookingRequestId }),
        }));
        if (instructionsData) result.instructions = instructionsData;
        delete body.instructions;
    }

    // shipmentDetails - check if exists in body
    if ('shipmentDetails' in body) {
        const shipmentDetailsData = mapToCreate(body.shipmentDetails, item => ({
            ghuid: item.ghuid,
            ghuName: item.ghuName,
            ghuCode: item.ghuCode,
            ghuDescription: item.ghuDescription,
            ghuSrNo: item.ghuSrNo,
            quantity: item.quantity,
            dimensions: item.dimensions,
            weight: item.weight !== undefined && item.weight !== null && item.weight !== "" ? Number(item.weight) : 0,
            totalWeight: item.totalWeight !== undefined && item.totalWeight !== null && item.totalWeight !== "" 
                ? Number(item.totalWeight) 
                : Number((Number(item.weight || 0) * Number(item.quantity || 1)).toFixed(3)),
            totalVolume: item.totalVolume !== undefined && item.totalVolume !== null && item.totalVolume !== "" ? Number(item.totalVolume) : 0,
            goodsValue: item.goodsValue || 0,
            weightUom: item.weightUom || null,
            volumeUom: item.volumeUom || null,
            hsnCode: item.hsnCode,
            isHazardous: item.isHazardous,
            materialId: item.materialId,
            materialGroup: item.materialGroup,
            serials: mapGoodsSerials(item),
            labelSerials: mapGoodsLabelSerials(item),
            ...(bookingRequestId && { bookingRequestId }),
        }));
        if (shipmentDetailsData) result.shipmentDetails = shipmentDetailsData;
        delete body.shipmentDetails;
    }

    // articles - check if exists in body
    if ('articles' in body) {
        const articlesData = mapToCreate(body.articles, item => ({
            articleId: item.articleId,
            articleLocationId: item.articleLocationId,
            articleCategoryId: item.articleCategoryId,
            packingRequired: item.packingRequired,
            articleName: item.articleName,
            quantity: item.quantity,
            unitPrice: item.unitPrice || 0,
            totalPrice: item.totalPrice || 0,
            ...(bookingRequestId && { bookingRequestId }),
        }));
        if (articlesData) result.articles = articlesData;
        delete body.articles;
    }

    // invoice - check if exists in body
    if ('invoice' in body) {
        const invoiceData = mapToCreate(body.invoice, item => ({
            invoiceNumber: item.invoiceNumber,
            invoiceDate: item.invoiceDate,
            value: item.value,
            eWaybill: item.eWaybill || null,
            expiryDate: item.expiryDate || null,
            ...(bookingRequestId && { bookingRequestId }),
        }));
        if (invoiceData) result.invoice = invoiceData;
        delete body.invoice;
    }

    // BookingService with nested bookingServiceJob
    if ('BookingService' in body && body.BookingService && body.BookingService.length > 0) {
        result.BookingService = {
            create: body.BookingService.map(item => {
                const serviceData = {
                    startDate: item.startDate || null,
                    endDate: item.endDate || null,
                    serviceId: item.serviceId,
                    subServiceId: item.subServiceId,
                    isReadOnly: item.isReadOnly || false,
                    ...(bookingRequestId && { bookingRequestId }),
                };

                const jobData = mapToCreateWithFilter(item.bookingServiceJob, (j) => {
                    const jobId = typeof j === "string" ? j.trim() : j;
                    if (!jobId) {
                        return null;
                    }

                    return { jobId };
                });
                if (jobData) {
                    serviceData.bookingServiceJob = jobData;
                }

                return serviceData;
            })
        };
    }
    delete body.BookingService;

    // bookingJobs with nested bookingTask
    if ('bookingJobs' in body && body.bookingJobs && body.bookingJobs.length > 0) {
        const sortedJobs = [...body.bookingJobs].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
        result.bookingJobs = {
            create: sortedJobs.map(item => {
                const jobData = {
                    startDate: item.startDate || null,
                    endDate: item.endDate || null,
                    serviceName: item.serviceName,
                    subServiceName: item.subServiceName,
                    jobId: item.jobId || null,
                    jobName: item.jobName,
                    jobType: item.jobType,
                    jobLocation : item.jobLocation || null,
                    descriptions: item.descriptions || null,
                    instructions: item.instructions || null,
                    sequence: item.sequence,
                    mandatory: item.mandatory,
                    expectedDeliveryDate: item.expectedDeliveryDate || null,
                    totalPackages: item.totalPackages !== undefined && item.totalPackages !== null ? Number(item.totalPackages) : (body.totalPackages ? Number(body.totalPackages) : null),
                    totalWeight: item.totalWeight !== undefined && item.totalWeight !== null ? Number(item.totalWeight) : (body.totalWeight ? Number(body.totalWeight) : (body.loadWeight ? Number(body.loadWeight) : null)),
                    totalVolume: item.totalVolume !== undefined && item.totalVolume !== null ? Number(item.totalVolume) : (body.totalVolume ? Number(body.totalVolume) : null),
                    totalDistance: item.totalDistance !== undefined && item.totalDistance !== null ? Number(item.totalDistance) : (body.totalDistance ? Number(body.totalDistance) : null),
                    distance : item.distance !== undefined && item.distance !== null ? Number(item.distance) : (item.totalDistance !== undefined && item.totalDistance !== null ? Number(item.totalDistance) : (body.totalDistance ? Number(body.totalDistance) : null)),
                    from: item.from || null,
                    to: item.to || null,
                    transitTime: item.transitTime || null,
                    mode: item.mode || null,
                    legBehavior: item.legBehavior || null,
                    status: item.status || "Pending",
                    companyId: body.companyId,
                    branchId: body.bookingBranchId,
                    clientId: body.clientId,
                    ...(bookingRequestId && { bookingRequestId }),
                };

                const taskData = mapToCreate(item.bookingTask, mapBookingTask);
                if (taskData) {
                    jobData.bookingTask = taskData;
                }

                return jobData;
            })
        };
    }
    delete body.bookingJobs;

    return result;
}

async function prepareNestedUpdateData(body, booking, gc = false, br = false) {
    let gcId, bookingRequestId;
    if (gc && booking.bookingId) {
        bookingRequestId = booking.bookingId;
    }
    if (br && booking.gcId) {
        gcId = booking.gcId;
    }

    const result = {};

    // ✅ FIXED: Check if field exists in body (user sent it)
    // If it exists, delete old data. If it has items, create new ones.

    if ('transportSubService' in body) {
        result.transportSubService = { deleteMany: {} };
        if (body.transportSubService && body.transportSubService.length > 0) {
            result.transportSubService = {
                deleteMany: {},
                ...mapToCreate(body.transportSubService, item => ({
                    subServiceId: item,
                    ...(gc && bookingRequestId && { bookingRequestId }),
                    ...(br && gcId && { gcId })
                }))
            };
        }
    }

    if ('Charge' in body) {
        result.Charge = { deleteMany: {} };
        if (body.Charge && body.Charge.length > 0) {
            result.Charge = {
                deleteMany: {},
                ...mapToCreate(body.Charge, item => mapCharge(item, {
                    ...(gc && bookingRequestId && { bookingRequestId }),
                    ...(br && gcId && { gcId })
                }))
            };
        }
    }

    if ('instructions' in body) {
        result.instructions = { deleteMany: {} };
        if (body.instructions && body.instructions.length > 0) {
            result.instructions = {
                deleteMany: {},
                ...mapToCreate(body.instructions, item => ({
                    instructionName: item.instructionName,
                    instructionType: item.instructionType,
                    description: item.description,
                    isAutoPopulated: item.isAutoPopulated || false,
                    ...(gc && bookingRequestId && { bookingRequestId }),
                    ...(br && gcId && { gcId })
                }))
            };
        }
    }

    if ('shipmentDetails' in body) {
        result.shipmentDetails = { deleteMany: {} };
        if (body.shipmentDetails && body.shipmentDetails.length > 0) {
            result.shipmentDetails = {
                deleteMany: {},
                ...mapToCreate(body.shipmentDetails, item => ({
                    ghuid: item.ghuid,
                    ghuName: item.ghuName,
                    ghuCode: item.ghuCode,
                    ghuDescription: item.ghuDescription,
                    ghuSrNo: item.ghuSrNo || null,
                    quantity: item.quantity,
                    dimensions: item.dimensions,
                    weightUom: item.weightUom || null,
                    volumeUom: item.volumeUom || null,
                    weight: item.weight !== undefined && item.weight !== null && item.weight !== "" ? Number(item.weight) : 0,
                    totalWeight: item.totalWeight !== undefined && item.totalWeight !== null && item.totalWeight !== "" 
                        ? Number(item.totalWeight) 
                        : Number((Number(item.weight || 0) * Number(item.quantity || 1)).toFixed(3)),
                    totalVolume: item.totalVolume !== undefined && item.totalVolume !== null && item.totalVolume !== "" ? Number(item.totalVolume) : 0,
                    goodsValue: item.goodsValue || 0,
                    hsnCode: item.hsnCode,
                    isHazardous: item.isHazardous,
                    materialId: item.materialId,
                    materialGroup: item.materialGroup,
                    serials: mapGoodsSerials(item),
                    labelSerials: mapGoodsLabelSerials(item),
                    ...(gc && bookingRequestId && { bookingRequestId }),
                    ...(br && gcId && { gcId })
                }))
            };
        }
    }

    if ('articles' in body) {
        result.articles = { deleteMany: {} };
        if (body.articles && body.articles.length > 0) {
            result.articles = {
                deleteMany: {},
                ...mapToCreate(body.articles, item => ({
                    articleId: item.articleId,
                    articleLocationId: item.articleLocationId,
                    articleCategoryId: item.articleCategoryId,
                    packingRequired: item.packingRequired,
                    articleName: item.articleName,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice || 0,
                    totalPrice: item.totalPrice || 0,
                    ...(gc && bookingRequestId && { bookingRequestId }),
                    ...(br && gcId && { gcId })
                }))
            };
        }
    }

    if ('invoice' in body) {
        result.invoice = { deleteMany: {} };
        if (body.invoice && body.invoice.length > 0) {
            result.invoice = {
                deleteMany: {},
                ...mapToCreate(body.invoice, item => ({
                    invoiceNumber: item.invoiceNumber,
                    invoiceDate: item.invoiceDate,
                    value: item.value,
                    eWaybill: item.eWaybill || null,
                    expiryDate: item.expiryDate || null,
                    ...(gc && bookingRequestId && { bookingRequestId }),
                    ...(br && gcId && { gcId })
                }))
            };
        }
    }

    if ('BookingService' in body) {
        result.BookingService = { deleteMany: {} };
        if (body.BookingService && body.BookingService.length > 0) {
            result.BookingService = {
                deleteMany: {},
                create: body.BookingService.map(item => {
                    const serviceData = {
                        startDate: item.startDate || null,
                        endDate: item.endDate || null,
                        serviceId: item.serviceId,
                        subServiceId: item.subServiceId,
                        isReadOnly: item.isReadOnly || false,
                        ...(gc && bookingRequestId && { bookingRequestId }),
                        ...(br && gcId && { gcId })
                    };

                    const jobData = mapToCreateWithFilter(item.bookingServiceJob, (j) => {
                        const jobId = typeof j === "string" ? j.trim() : j;
                        if (!jobId) {
                            return null;
                        }

                        return { jobId };
                    });
                    if (jobData) {
                        serviceData.bookingServiceJob = jobData;
                    }

                    return serviceData;
                })
            };
        }
    }

    if ('bookingJobs' in body) {
        result.bookingJobs = { deleteMany: {} };
        if (body.bookingJobs && body.bookingJobs.length > 0) {
            const sortedJobs = [...body.bookingJobs].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
            result.bookingJobs = {
                deleteMany: {},
                create: sortedJobs.map(item => {
                    const jobData = {
                        startDate: item.startDate || null,
                        endDate: item.endDate || null,
                        serviceName: item.serviceName,
                        subServiceName: item.subServiceName,
                        jobId: item.jobId || null,
                        jobName: item.jobName,
                        jobType: item.jobType,
                        jobLocation: item.jobLocation || null,
                        descriptions: item.descriptions || null,
                        instructions: item.instructions || null,
                        sequence: item.sequence,
                        mandatory: item.mandatory,
                        expectedDeliveryDate: item.expectedDeliveryDate || null,
                        totalPackages: item.totalPackages !== undefined && item.totalPackages !== null ? Number(item.totalPackages) : (body.totalPackages ? Number(body.totalPackages) : null),
                        totalWeight: item.totalWeight !== undefined && item.totalWeight !== null ? Number(item.totalWeight) : (body.totalWeight ? Number(body.totalWeight) : (body.loadWeight ? Number(body.loadWeight) : null)),
                        totalVolume: item.totalVolume !== undefined && item.totalVolume !== null ? Number(item.totalVolume) : (body.totalVolume ? Number(body.totalVolume) : null),
                        totalDistance: item.totalDistance !== undefined && item.totalDistance !== null ? Number(item.totalDistance) : (body.totalDistance ? Number(body.totalDistance) : null),
                        distance: item.distance !== undefined && item.distance !== null ? Number(item.distance) : (item.totalDistance !== undefined && item.totalDistance !== null ? Number(item.totalDistance) : (body.totalDistance ? Number(body.totalDistance) : null)),
                        from: item.from || null,
                        to: item.to || null,
                        transitTime: item.transitTime || null,
                        mode: item.mode || null,
                        legBehavior: item.legBehavior || null,
                        status: item.status || "Pending",
                        companyId: body.companyId,
                        branchId: body.bookingBranchId,
                        clientId: body.clientId,
                        ...(gc && bookingRequestId && { bookingRequestId }),
                        ...(br && gcId && { gcId }),
                    };

                    const taskData = mapToCreate(item.bookingTask, mapBookingTask);
                    if (taskData) {
                        jobData.bookingTask = taskData;
                    }

                    return jobData;
                })
            };
        }
    }

    return result;
}

module.exports = {
    prepareNestedUpdateData,
    prepareNestedData,
};
