const prisma = require("../shared/prisma/prisma");
const logger = require("../shared/logging/winstonLogger")("[StandardApiQueue]");
const AppError = require("../shared/errors/AppError");
const standardService = require("./standardApi.service");
const commonUtility = require("../shared/helpers/commonUtility");

function sanitizePayload(data) {
    if (!data || typeof data !== "object") return data || {};
    try {
        return JSON.parse(JSON.stringify(data));
    } catch {
        return { info: "Unserializable data" };
    }
}

const isUuid = (val) =>
    typeof val === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

function buildHandlerForApi({ apiName, endpoint, payload, reqUser, headers = {}, record }) {
    const normalizedApiName = String(apiName || "").toUpperCase();
    const normalizedEndpoint = String(endpoint || "").toLowerCase();

    if (normalizedApiName.includes("BOOKING") || normalizedEndpoint.includes("addbooking")) {
        const bookingRequests = Array.isArray(payload) ? payload : [payload];
        for (const booking of bookingRequests) {
            booking.createdBy = reqUser?.name || record?.createdBy;
            booking.createdByRole = reqUser?.role || record?.createdByRole;
            booking.clientId = reqUser?.clientId || record?.clientId;
            booking.createdById = reqUser?.id || record?.createdById;
            booking.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
            booking.branchId = isUuid(reqUser?.branchId)
                ? reqUser.branchId
                : isUuid(headers?.branch)
                ? headers.branch
                : record?.branchId;
        }
        return async () => {
            const documents = await commonUtility.normalizeFilesMeta(
                payload?.filesMeta || (Array.isArray(payload) ? payload[0]?.filesMeta : null)
            );
            return standardService.addBooking(bookingRequests, documents, []);
        };
    }

    if (normalizedApiName.includes("GSRN") || normalizedEndpoint.includes("addgsrn")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        if (!payload.branchId && (reqUser?.branchId || headers?.branch || record?.branchId)) {
            payload.branchId = isUuid(reqUser?.branchId)
                ? reqUser.branchId
                : isUuid(headers?.branch)
                ? headers.branch
                : record?.branchId;
        }
        return async () => standardService.addGSRN(payload, reqUser);
    }

    if (normalizedApiName.includes("SHIP_POINT") || normalizedEndpoint.includes("addshippoint")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        const codeVal = payload.code || payload.shipPointCode;
        if (
            !codeVal ||
            (!payload.state && !payload.stateName) ||
            (!payload.city && !payload.cityName) ||
            (!payload.postalCode && !payload.pincode)
        ) {
            throw AppError.badRequest("Missing required fields (code, state, city, postalCode).");
        }

        const rawType = String(payload.type || payload.typeName || "Consignor-Consignee").trim();
        const isAllowedType = ["consignor-consignee", "consignor consignee", "customer", "dealer", "own"].includes(
            rawType.toLowerCase()
        );
        if (!isAllowedType) {
            throw AppError.badRequest("Only 'Consignor-Consignee' type is supported in Standard API.");
        }

        return async () => standardService.addShipPoint(payload);
    }

    if (normalizedApiName.includes("ALLOCATE_TRIP") || normalizedEndpoint.includes("allocatetrip")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        if (!payload.vehicleTypeName || !payload.source || !payload.destination || 
            !payload.startDate || !payload.routeName || !payload.routeKm || !payload.loadStatus) {
            throw AppError.badRequest("Missing required fields.");
        }

        return async () => standardService.allocateTrip(payload);
    }

    if (normalizedApiName.includes("GC") || normalizedEndpoint.includes("addgc")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        if (payload.subServiceNames && typeof payload.subServiceNames === "string") {
            payload.subServiceNames = payload.subServiceNames.split(",").map((s) => s.trim());
        }

        return async () => {
            const documents = await commonUtility.normalizeFilesMeta(payload?.filesMeta);
            return standardService.addGC(payload, documents, []);
        };
    }

    if (normalizedApiName.includes("VEHICLE") || normalizedEndpoint.includes("addvehicle")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        if (!payload.vehicleNumber || !payload.ownershipType || (!payload.vehicleType && !payload.vehicleTypeName)) {
            throw AppError.badRequest("Missing required fields (vehicleNumber, ownershipType, vehicleType).");
        }

        return async () => {
            const documents = payload?.filesMeta
                ? await commonUtility.normalizeFilesMeta(payload.filesMeta)
                : (Array.isArray(payload?.documentsMeta) ? payload.documentsMeta : []);
            return standardService.addVehicle(payload, documents, []);
        };
    }

    if (normalizedApiName.includes("DRIVER") || normalizedEndpoint.includes("adddriver")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        if (!payload.name || !payload.licenseNumber || !payload.mobile) {
            throw AppError.badRequest("Missing required fields (name, licenseNumber, mobile).");
        }

        return async () => {
            const documents = payload?.filesMeta
                ? await commonUtility.normalizeFilesMeta(payload.filesMeta)
                : (Array.isArray(payload?.documentsMeta) ? payload.documentsMeta : []);
            return standardService.addDriver(payload, documents, []);
        };
    }

    if (normalizedApiName.includes("CUSTOMER") || normalizedEndpoint.includes("addcustomer")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        if (!payload.name || !payload.address1) {
            throw AppError.badRequest("Missing required fields (name, address1).");
        }

        return async () => standardService.addCustomer(payload);
    }

    if (normalizedApiName.includes("ITEM") || normalizedEndpoint.includes("additem")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        payload.branchId = isUuid(reqUser?.branchId)
            ? reqUser.branchId
            : isUuid(payload.branchId)
            ? payload.branchId
            : isUuid(headers?.branch)
            ? headers.branch
            : record?.branchId;

        // Hard rule: goodsService = "Goods", purpose = "Maintenance"
        payload.goodsService = "Goods";
        payload.purpose = "Maintenance";

        const hasItemType = payload.itemType || payload.itemTypeName || payload.itemTypeId;

        if (!payload.itemName || !payload.itemCode || !hasItemType) {
            throw AppError.badRequest("Missing required fields (itemName, itemCode, itemType).");
        }

        return async () => standardService.addItem(payload);
    }

    if (normalizedApiName.includes("ISTN") || normalizedEndpoint.includes("addistn")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        if (!payload.branchId && (reqUser?.branchId || headers?.branch || record?.branchId)) {
            payload.branchId = isUuid(reqUser?.branchId)
                ? reqUser.branchId
                : isUuid(headers?.branch)
                ? headers.branch
                : record?.branchId;
        }

        const contextUser = reqUser || {
            id: record?.createdById,
            name: record?.createdBy,
            role: record?.createdByRole,
            clientId: record?.clientId,
            branchId: record?.branchId,
        };

        return async () => standardService.addISTN(payload, contextUser);
    }

    if (normalizedApiName.includes("VENDOR") || normalizedEndpoint.includes("addvendor")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        if (!payload.branchId && (reqUser?.branchId || headers?.branch || record?.branchId)) {
            payload.branchId = isUuid(reqUser?.branchId)
                ? reqUser.branchId
                : isUuid(headers?.branch)
                ? headers.branch
                : record?.branchId;
        }
        payload.contextUser = reqUser || {
            id: record?.createdById,
            name: record?.createdBy,
            role: record?.createdByRole,
            clientId: record?.clientId,
            branchId: record?.branchId,
        };

        if (!payload.name || !payload.panNo) {
            throw AppError.badRequest("Missing required fields (name, panNo).");
        }

        return async () => {
            const documents = payload?.filesMeta
                ? await commonUtility.normalizeFilesMeta(payload.filesMeta)
                : (Array.isArray(payload?.documentsMeta) ? payload.documentsMeta : []);
            return standardService.addVendor(payload, documents, []);
        };
    }

    if (normalizedApiName.includes("TYRE_INFORMATION") || normalizedEndpoint.includes("addtyreinformation") || normalizedEndpoint.includes("tyreinformation")) {
        payload.clientId = reqUser?.clientId || record?.clientId;
        payload.companyId = isUuid(headers?.company) ? headers.company : record?.companyId;
        payload.createdBy = reqUser?.name || record?.createdBy;
        payload.createdById = reqUser?.id || record?.createdById;
        payload.createdByRole = reqUser?.role || record?.createdByRole;
        if (!payload.branchId && (reqUser?.branchId || headers?.branch || record?.branchId)) {
            payload.branchId = isUuid(reqUser?.branchId)
                ? reqUser.branchId
                : isUuid(headers?.branch)
                ? headers.branch
                : record?.branchId;
        }

        return async () => standardService.addTyreInformation(payload);
    }

    throw AppError.badRequest(`Resubmission is not supported for API: ${apiName || endpoint}`);
}

async function stageAndProcessStandardApi({
    apiName,
    endpoint,
    payload,
    reqUser,
    headers = {},
    apiKey = null,
    handlerFn,
    logFn,
}) {
    const clientId = reqUser?.clientId ? Number(reqUser.clientId) : (payload?.clientId ? Number(payload.clientId) : 1000);
    const rawCompanyId = headers["company"] || payload?.companyId || null;
    const rawBranchId = reqUser?.branchId || headers["branch"] || payload?.branchId || null;
    const companyId = isUuid(rawCompanyId) ? rawCompanyId : null;
    const branchId = isUuid(rawBranchId) ? rawBranchId : null;
    const createdById = reqUser?.id ? String(reqUser.id) : null;
    const createdByRole = reqUser?.role || null;
    const createdBy = reqUser?.name || null;

    // 1. Stage raw request into temp table with PENDING status
    const tempRecord = await prisma.STD_API_Temp.create({
        data: {
            apiName,
            endpoint,
            payload: sanitizePayload(payload),
            status: "PENDING",
            clientId,
            companyId,
            branchId,
            createdById,
            createdByRole,
            createdBy,
        },
    });

    // 2. Trigger asynchronous background processing (non-blocking)
    setImmediate(async () => {
        try {
            await prisma.STD_API_Temp.update({
                where: { id: tempRecord.id },
                data: { status: "PROCESSING" },
            });

            const result = await handlerFn();

            await prisma.STD_API_Temp.update({
                where: { id: tempRecord.id },
                data: {
                    status: "SUCCESS",
                    processedAt: new Date(),
                },
            });

            if (typeof logFn === "function") {
                await logFn({
                    clientId,
                    apiName,
                    apiKey,
                    contextType: "STANDARD_API",
                    requestBody: payload,
                    responseBody: result,
                    status: "SUCCESS",
                });
            }

            logger.info(`[${apiName}] Successfully processed temp record ${tempRecord.id}`);
        } catch (err) {
            const errorMsg = err.message || "Failed to process standard API request";
            const errorDetails = err.errors || err.details || null;

            await prisma.STD_API_Temp.update({
                where: { id: tempRecord.id },
                data: {
                    status: "FAILED",
                    errorMessage: errorMsg,
                    errorDetails: errorDetails ? sanitizePayload(errorDetails) : null,
                    processedAt: new Date(),
                },
            });

            if (typeof logFn === "function") {
                await logFn({
                    clientId,
                    apiName,
                    apiKey,
                    contextType: "STANDARD_API",
                    requestBody: payload,
                    responseBody: null,
                    status: "ERROR",
                    errorMessage: errorMsg,
                });
            }

            logger.error(`[${apiName}] Error processing temp record ${tempRecord.id}: ${errorMsg}`);
        }
    });

    // 3. Immediately return acknowledgment response
    return {
        requestId: tempRecord.id,
        apiName,
        status: "PENDING",
        message: "Request accepted and queued for processing",
    };
}

async function resubmitStandardApiTemp({
    id,
    updatedPayload,
    reqUser,
    headers = {},
    apiKey = null,
    logFn,
}) {
    const record = await prisma.STD_API_Temp.findUnique({
        where: { id },
    });

    if (!record) {
        throw AppError.notFound("Staged record not found");
    }

    if (reqUser?.role !== "Super Admin" && record.clientId !== Number(reqUser?.clientId)) {
        throw AppError.forbidden("You are not authorized to resubmit this record");
    }

    if (record.status === "PROCESSING") {
        throw AppError.badRequest("Record is currently being processed. Please wait for completion before resubmitting.");
    }

    if (record.status === "SUCCESS") {
        throw AppError.badRequest("This record has already been successfully processed and cannot be resubmitted.");
    }

    const hasNewPayload =
        updatedPayload !== undefined &&
        updatedPayload !== null &&
        (typeof updatedPayload === "object" ? Object.keys(updatedPayload).length > 0 : true);

    const finalPayload = hasNewPayload
        ? sanitizePayload(updatedPayload)
        : sanitizePayload(record.payload);

    const handlerFn = buildHandlerForApi({
        apiName: record.apiName,
        endpoint: record.endpoint,
        payload: finalPayload,
        reqUser,
        headers,
        record,
    });

    // 1. Update temp record with updated payload and reset status to PENDING
    await prisma.STD_API_Temp.update({
        where: { id },
        data: {
            payload: finalPayload,
            status: "PENDING",
            errorMessage: null,
            errorDetails: null,
            updatedAt: new Date(),
        },
    });

    // 2. Trigger asynchronous background processing (non-blocking)
    setImmediate(async () => {
        try {
            await prisma.STD_API_Temp.update({
                where: { id },
                data: { status: "PROCESSING" },
            });

            const result = await handlerFn();

            await prisma.STD_API_Temp.update({
                where: { id },
                data: {
                    status: "SUCCESS",
                    processedAt: new Date(),
                },
            });

            if (typeof logFn === "function") {
                await logFn({
                    clientId: record.clientId,
                    apiName: record.apiName,
                    apiKey,
                    contextType: "STANDARD_API",
                    requestBody: finalPayload,
                    responseBody: result,
                    status: "SUCCESS",
                });
            }

            logger.info(`[${record.apiName}] Successfully reprocessed temp record ${id}`);
        } catch (err) {
            const errorMsg = err.message || "Failed to reprocess standard API request";
            const errorDetails = err.errors || err.details || null;

            await prisma.STD_API_Temp.update({
                where: { id },
                data: {
                    status: "FAILED",
                    errorMessage: errorMsg,
                    errorDetails: errorDetails ? sanitizePayload(errorDetails) : null,
                    processedAt: new Date(),
                },
            });

            if (typeof logFn === "function") {
                await logFn({
                    clientId: record.clientId,
                    apiName: record.apiName,
                    apiKey,
                    contextType: "STANDARD_API",
                    requestBody: finalPayload,
                    responseBody: null,
                    status: "ERROR",
                    errorMessage: errorMsg,
                });
            }

            logger.error(`[${record.apiName}] Error reprocessing temp record ${id}: ${errorMsg}`);
        }
    });

    // 3. Immediately return acknowledgment response
    return {
        requestId: record.id,
        apiName: record.apiName,
        status: "PENDING",
        message: "Record re-submitted and queued for processing",
    };
}

module.exports = {
    stageAndProcessStandardApi,
    resubmitStandardApiTemp,
};
