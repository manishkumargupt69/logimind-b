const prisma = require('../prisma/prisma');
const utils = {};
const julian = require('julian');
const AppError = require('../errors/AppError');
const { generateApprovalFlow } = require('./approvalFlowService');
const { uploadDocuments } = require('../files/fileAttachmentService');
utils.fetchGeoField = (geo) => {
        switch (geo) {
            case "Country":
                return "countryId";
            case "State":
                return "stateId";
            case "City":
                return "cityId";
            case "Region":
                return "regionId";
            case "Zone":
                return "zoneId";
            case "SubZone":
                return "subZoneId";
            case "Suburb":
                return "suburbId";
            case "PostalCode":
                return "postalCodeId";
            default:
                return null;
        }
};

utils.generateAutoFields = (processType, data, config) => {
    const cfg = config[processType];
    if (!cfg || !cfg.autoFields) return data;
    let newData = { ...data };
    for (const autoField of cfg.autoFields) {
        if (!newData[autoField.key] || newData[autoField.key] === '') {
            // Support function or template string
            if (typeof autoField.generate === 'function') {
                newData[autoField.key] = autoField.generate(newData);
            } else if (typeof autoField.generate === 'string') {
                // Simple template: e.g. "${name}-${code}"
                newData[autoField.key] = autoField.generate.replace(/\$\{(\w+)\}/g, (_, k) => newData[k] || '');
            }
        }
    }
    return newData;
};

// Helper to map errors to user-friendly messages
function mapUserError(err) {
    let userError = 'Unknown error';
    const msg = err.message || '';

    if (msg.includes('Unique constraint failed')) {
        userError = 'This record already exists. Please check for duplicates and try again.';
    } else if (msg.includes('not found for')) {
        userError = msg.replace('not found for', 'not found for field');
    } else if (msg.includes('Missing value for')) {
        userError = msg;
    } else if (msg.includes('Invalid')) {
        userError = msg;
    } else if (msg.toLowerCase().includes('foreign key')) {
        userError = 'Referenced data not found (foreign key error)';
    } else if (msg.toLowerCase().includes('required')) {
        userError = 'Required field missing';
    } else if (msg.toLowerCase().includes('constraint')) {
        userError = 'Constraint violation';
    } else {
        userError = msg.split('\n')[0].replace(/Invalid `prisma.*?` invocation in.*/i, '').trim() || 'Unknown error';
    }

    return userError;
}

utils.mapUserError = mapUserError;

const fetchBookingForTracking = async (prismaClient, bookingId, clientId, companyId) => {
    if (!bookingId) return null;

    return prismaClient.OM_BR_Header.findFirst({
        where: {
            id: bookingId,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            bookingNo: true,
            servingBranchId: true,
            deliveryBranchId: true,
            bookingBranchId: true,
            clientId: true,
            companyId: true,
        },
    });
};

const fetchTripForTracking = async (prismaClient, tripId, clientId, companyId) => {
    if (!tripId) return null;

    return prismaClient.OPS_PE_TRIP_HEADER.findFirst({
        where: {
            id: tripId,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            tripNumber: true,
            source: true,
            destination: true,
            clientId: true,
            companyId: true,
        },
    });
};

const fetchGCPackagesForTracking = async (prismaClient, gcId, clientId, companyId) => {
    if (!gcId) return null;

    return prismaClient.OM_CN_Header.findFirst({
        where: {
            id: gcId,
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
        },
        select: {
            id: true,
            bookingId: true,
            clientId: true,
            companyId: true,
            shipmentDetails: {
                select: {
                    id: true,
                    ghuSrNo: true,
                    ghuCode: true,
                },
            },
        },
    });
};

const resolveTrackingPackageNumber = (shipmentDetail) => (
    shipmentDetail?.ghuSrNo
    || shipmentDetail?.ghuCode
    || shipmentDetail?.id
    || null
);

utils.CNTracking = async ({
    cnNumber,
    status,
    fromBranchId,
    toBranchId,
    locationName,
    eventCode,
    eventTitle,
    metadata,
    createdBy,
    createdById,
    createdByRole,
    remarks,
    gcId,
    tripId,
    bookingId,
    clientId,
    companyId,
    tx,
    syncOrderTracking = true,
    syncTripTracking = true,
    syncPackageTracking = false,
}) => {
    const prismaClient = tx || prisma;
    let trackingRemarks = remarks || eventTitle || status;
    if (metadata && typeof metadata === 'object' && Object.keys(metadata).length > 0) {
        try {
            trackingRemarks = `${trackingRemarks} - [Details: ${JSON.stringify(metadata)}]`;
        } catch (_) {}
    }

    const cnTrack = await prismaClient.VB_CN_Track.create({
        data: {
            cnNumber,
            status,
            bookingId,
            tripId,
            fromBranchId,
            toBranchId,
            createdBy,
            createdById,
            createdByRole,
            remarks: trackingRemarks,
            clientId,
            companyId,
            gcId,
            timeStamp : new Date()
        }
    });

    if (syncOrderTracking && bookingId) {
        const booking = await fetchBookingForTracking(prismaClient, bookingId, clientId, companyId);
        if (booking?.bookingNo) {
            await utils.orderTracking({
                bookingId: booking.id,
                bookingNo: booking.bookingNo,
                status,
                eventCode: eventCode || "CN_UPDATE",
                eventTitle: eventTitle || `CN ${cnNumber}: ${status}`,
                metadata: { cnNumber, tripId, ...(metadata || {}) },
                source: booking.servingBranchId,
                destination: booking.deliveryBranchId,
                currentLocation: locationName || fromBranchId || booking.bookingBranchId || booking.servingBranchId,
                remarks: trackingRemarks,
                createdBy,
                createdById,
                createdByRole,
                clientId: clientId || booking.clientId,
                companyId: companyId || booking.companyId,
                tx,
            });
        }
    }

    if (syncTripTracking && tripId) {
        const trip = await fetchTripForTracking(prismaClient, tripId, clientId, companyId);
        if (trip?.tripNumber) {
            await utils.tripTracking({
                tripId: trip.id,
                tripNumber: trip.tripNumber,
                status,
                eventCode: eventCode || "CN_UPDATE",
                eventTitle: eventTitle || `CN ${cnNumber}: ${status}`,
                metadata: { cnNumber, ...(metadata || {}) },
                source: trip.source,
                destination: trip.destination,
                currentLocation: locationName || fromBranchId || trip.source,
                remarks: trackingRemarks,
                createdBy,
                createdById,
                createdByRole,
                clientId: clientId || trip.clientId,
                companyId: companyId || trip.companyId,
                tx,
            });
        }
    }

    if (syncPackageTracking && gcId) {
        const gcData = await fetchGCPackagesForTracking(prismaClient, gcId, clientId, companyId);
        const packageNumbers = [
            ...new Set((gcData?.shipmentDetails || []).map(resolveTrackingPackageNumber).filter(Boolean)),
        ];
        for (const packageNumber of packageNumbers) {
            await utils.packageTracking({
                packageNumber,
                status,
                fromBranchId,
                toBranchId,
                createdBy,
                createdById,
                createdByRole,
                remarks: trackingRemarks,
                bookingId: bookingId || gcData?.bookingId,
                gcId,
                tripId,
                clientId: clientId || gcData?.clientId,
                companyId: companyId || gcData?.companyId,
                tx,
            });
        }
    }

    return cnTrack;

}

utils.orderTracking = async ({
    bookingId,
    bookingNo,
    status,
    eventCode,
    eventTitle,
    metadata,
    source,
    destination,
    currentLocation,
    remarks,
    createdBy,
    createdById,
    createdByRole,
    clientId,
    companyId,
    tx
}) => {
    const prismaClient = tx || prisma;
    let trackingRemarks = remarks || eventTitle || status;
    if (metadata && typeof metadata === 'object' && Object.keys(metadata).length > 0) {
        try {
            trackingRemarks = `${trackingRemarks} - [Details: ${JSON.stringify(metadata)}]`;
        } catch (_) {}
    }

    return await prismaClient.VB_Order_Track.create({
        data: {
            bookingId,
            bookingNo,
            status,
            source,
            destination,
            currentLocation,
            remarks: trackingRemarks,
            createdBy,
            createdById,
            createdByRole,
            clientId,
            companyId
        }
    });
}

utils.tripTracking = async ({
    tripId,
    tripNumber,
    recordType,
    recordValue,
    trackingType,
    entryType,
    statusId,
    status,
    eventId,
    eventCode,
    eventTitle,
    metadata,
    source,
    destination,
    currentLocation,
    remarks,
    createdBy,
    createdById,
    createdByRole,
    clientId,
    companyId,
    tx
}) => {
    const prismaClient = tx || prisma;
    const resolvedRecordType = recordType || entryType || trackingType || "STATUS";
    const resolvedRecordValue =
        recordValue
        || eventId
        || status
        || eventCode
        || resolvedRecordType;

    let trackingRemarks = remarks || eventTitle || status || null;
    if (metadata && typeof metadata === 'object' && Object.keys(metadata).length > 0) {
        try {
            trackingRemarks = `${trackingRemarks || ''} - [Details: ${JSON.stringify(metadata)}]`.trim();
        } catch (_) {}
    }

    return await prismaClient.VB_Trip_Track.create({
        data: {
            tripId,
            tripNumber,
            recordType: resolvedRecordType,
            recordValue: String(resolvedRecordValue),
            statusId: statusId || null,
            eventId: eventId || null,
            source,
            destination,
            currentLocation,
            remarks: trackingRemarks,
            createdBy,
            createdById,
            createdByRole,
            clientId,
            companyId
        }
    });
}

utils.packageTracking = async ({
    packageNumber,
    status,
    fromBranchId,
    toBranchId,
    createdBy,
    createdById,
    createdByRole,
    remarks,
    bookingId,
    gcId,
    tripId,
    clientId,
    companyId,
    tx
}) => {
    const prismaClient = tx || prisma;
    const trackingRemarks = remarks || status;
    return await prismaClient.VB_Package_Track.create({
        data: {
            packageNumber,
            status,
            bookingId,
            gcId,
            tripId,
            fromBranchId,
            toBranchId,
            createdBy,
            createdById,
            createdByRole,
            remarks: trackingRemarks,
            clientId,
            companyId,
            timeStamp: new Date()
        }
    })
}

utils.generateApprovalFlow = generateApprovalFlow;

utils.logVehicleEvent = async function(tx, { vehicleId, oldStatus, newStatus, remarks, createdBy, tripId, jobSheetId, tripSheetId, documentType, documentNumber, eventTime }) {
    if (!vehicleId || !newStatus) return;
    await tx.FLT_Vehicle_Status_Log.create({
        data: {
            vehicleId,
            oldStatus: oldStatus || 'N/A',
            newStatus,
            eventTime: eventTime ? new Date(eventTime) : new Date(),
            remarks: remarks || `Status changed from ${oldStatus || 'N/A'} to ${newStatus}`,
            createdBy: createdBy || 'System',
            tripId: tripId || null,
            jobSheetId: jobSheetId || null,
            tripSheetId: tripSheetId || null,
            documentType: documentType || 'Trip',
            documentNumber: documentNumber || '',
        }
    });
};

utils.normalizeFilesMeta = async function normalizeFilesMeta(input) {
    if (!input) return [];

    // Already an array ➜ return parsed values
    if (Array.isArray(input)) {
        return input
            .map(item => {
                if (typeof item === "string") {
                    try { return JSON.parse(item); }
                    catch { return null; }
                }
                return item; // already object
            })
            .filter(Boolean);
    }

    // Single string ➜ convert to array
    if (typeof input === "string") {
        try {
            const parsed = JSON.parse(input);
            return Array.isArray(parsed) ? parsed : [parsed];
        } catch {
            return [];
        }
    }

    // Single object ➜ wrap into array
    if (typeof input === "object") {
        return [input];
    }

    return [];
}

utils.uploadDocuments = uploadDocuments;

const DOC_TYPE_MODEL_MAP = {
    CN: { model: 'OM_CN_Header', field: 'gcNumber' },
    GC: { model: 'OM_CN_Header', field: 'gcNumber' },
    BR: { model: 'OM_BR_Header', field: 'bookingNo' },
    BOOKING: { model: 'OM_BR_Header', field: 'bookingNo' },
    BOOKINGREQUEST: { model: 'OM_BR_Header', field: 'bookingNo' },
    GSRN: { model: 'PRC_GSRN_Header', field: 'gsrnNumber' },
    PO: { model: 'PRC_PO_Header', field: 'poNumber' },
    PR: { model: 'PRC_PR_Header', field: 'prNumber' },
    RFQ: { model: 'PRC_RFQ_Header', field: 'rfqNumber' },
    ORM: { model: 'FLT_ORM_Header', field: 'ormNumber' },
    JOBSHEET: { model: 'FLT_JobSheet_Header', field: 'jobSheetNumber' },
    TRIPSHEET: { model: 'FLT_TripSheet_Header', field: 'tripSheetNumber' },
    TRIP: { model: 'OPS_PE_TRIP_HEADER', field: 'tripNumber' },
    STN: { model: 'INV_STN_Header', field: 'stnNo' },
    ISTN: { model: 'INV_STN_Header', field: 'stnNo' },
    STOCKTRANSFER: { model: 'INV_STN_Header', field: 'stnNo' },
    TRX: { model: 'INV_TRX_Header', field: 'trxNumber' },
    INVENTORYTRANSACTION: { model: 'INV_TRX_Header', field: 'trxNumber' },
    TICKET: { model: 'OPS_ST_Ticket', field: 'ticketNumber' },
    SUPPORTTICKET: { model: 'OPS_ST_Ticket', field: 'ticketNumber' },
    TRIPEXPENSEREQUEST: { model: 'FLT_Trip_Expense_Request', field: 'expenseRequestNo' },
    TRIPADVANCEREQUEST: { model: 'FLT_Trip_Advance_Request', field: 'advanceRequestNo' },
    REPAIRORDER: { model: 'MST_Repair_Order', field: 'roNumber' },
    GATEPASS: { model: 'MST_Gate_Pass', field: 'gpNumber' },
    GP: { model: 'MST_Gate_Pass', field: 'gpNumber' },
    TYREORDER: { model: 'FLT_Tyre_Order_Transaction', field: 'orderNumber' },
    BAY: { model: 'MST_HUB_BayMaster_Header', field: 'bayNumber' },
};

utils.generatePrefixNumber = async function ({typeId, branchId, clientId, companyId, model, table, targetModel, targetTable, field, fieldName, targetField, tx} = {}) {
    const prismaClient = tx || prisma;
    let prefixMaster = await prismaClient.MST_ADM_DOC_Number.findFirst({
        where: { typeId, clientId, companyId }
    });

    if (!prefixMaster && companyId) {
        prefixMaster = await prismaClient.MST_ADM_DOC_Number.findFirst({
            where: { typeId, clientId }
        });
    }

    if (!prefixMaster) {
        throw AppError.notFound("Prefix master not configured for this type/client.");
    }

    const now = new Date();
    const prefix = prefixMaster.prefix || "";

    let branchCode = "";
    if (prefixMaster.branch) {
        if (!branchId) throw AppError.badRequest("branchId is required to generate prefix number for this document type.");
        const branch = await prismaClient.MST_ADM_Branch.findUnique({ where: { id: branchId } });
        if (!branch) throw AppError.notFound("Branch not found for the given branchId.");
        branchCode = branch.branchCode || "";
    }

    const lastUpdated = prefixMaster.updateAt ? new Date(prefixMaster.updateAt) : null;
    const format = prefixMaster.dateFormat || `${prefixMaster.year || ""}${prefixMaster.month || ""}${prefixMaster.day || ""}`;
    const frequency = String(prefixMaster.frequency || "").toUpperCase();

    let resetLevel = null;
    if (frequency === "DAILY" || frequency === "DAY" || prefixMaster.day === "DD" || format.includes("DD")) {
        resetLevel = "DAY";
    } else if (frequency === "MONTHLY" || frequency === "MONTH" || prefixMaster.month === "MM" || prefixMaster.month === "MOM" || format.includes("MM") || format.includes("MOM")) {
        resetLevel = "MONTH";
    } else if (frequency === "YEARLY" || frequency === "YEAR" || prefixMaster.year === "YYYY" || prefixMaster.year === "YY" || format.includes("YYYY") || format.includes("YY")) {
        resetLevel = "YEAR";
    }

    let shouldReset = false;
    if (lastUpdated && resetLevel) {
        if (resetLevel === "DAY") {
            shouldReset =
                now.getDate() !== lastUpdated.getDate() ||
                now.getMonth() !== lastUpdated.getMonth() ||
                now.getFullYear() !== lastUpdated.getFullYear();
        } else if (resetLevel === "MONTH") {
            shouldReset =
                now.getMonth() !== lastUpdated.getMonth() ||
                now.getFullYear() !== lastUpdated.getFullYear();
        } else if (resetLevel === "YEAR") {
            shouldReset = now.getFullYear() !== lastUpdated.getFullYear();
        }
    }

    let sequence = shouldReset ? (Number(prefixMaster.startNumber) || 1) : (Number(prefixMaster.currentNumber) || 1);

    let docTypeCodeValue = prefixMaster.type?.codeValue;
    if (!docTypeCodeValue && typeId) {
        const docTypeRec = await prismaClient.MST_GBL_GeneralCode.findUnique({
            where: { id: typeId },
            select: { codeValue: true }
        });
        docTypeCodeValue = docTypeRec?.codeValue;
    }

    const normalizedTypeCode = String(docTypeCodeValue || "").toUpperCase().replace(/[^A-Z]/g, "");
    const targetMap = DOC_TYPE_MODEL_MAP[normalizedTypeCode];

    const targetModelName = targetModel || model || table || targetTable || targetMap?.model;
    const targetFieldName = targetField || field || fieldName || targetMap?.field;

    const getPrismaModelDelegate = (client, name) => {
        if (!client || !name) return null;
        try {
            if (client[name]) return client[name];
        } catch (_) {}

        const candidates = [
            name,
            String(name).trim(),
            'OPS_ST_Ticket',
            'OPS_SupportTicket',
        ];

        for (const c of candidates) {
            try {
                if (client[c]) return client[c];
            } catch (_) {}
        }
        return null;
    };

    const modelDelegate = getPrismaModelDelegate(prismaClient, targetModelName);

    let finalNumber = "";
    let attempts = 0;
    const maxAttempts = 1000;

    while (attempts < maxAttempts) {
        if (Number.isFinite(Number(prefixMaster.endNumber)) && sequence > Number(prefixMaster.endNumber)) {
            throw AppError.unprocessable("Prefix number range exhausted. Please renew this prefix config to continue or create a new one.");
        }

        const safePadding = Number.isFinite(prefixMaster.padding) ? prefixMaster.padding : 4;
        const paddedNumber = String(sequence).padStart(safePadding, "0");

        let dateStr = "";
        if (prefixMaster.julianDate) {
            dateStr = String(Math.floor(julian.toJulianDay(now)));
        } else if (prefixMaster.dateFormat) {
            let dd   = String(now.getDate()).padStart(2, "0");
            let mm   = String(now.getMonth() + 1).padStart(2, "0");
            let yyyy = String(now.getFullYear());
            let yy   = yyyy.slice(-2);
            const monthNames = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
            let mom  = monthNames[now.getMonth()];
            dateStr  = prefixMaster.dateFormat
                .replace("DD", dd).replace("MM", mm)
                .replace("YYYY", yyyy).replace("YY", yy).replace("MOM", mom);
            dateStr  = dateStr.replace(/[^a-zA-Z0-9]/g, "");
        } else {
            if (prefixMaster.day === "DD") dateStr += String(now.getDate()).padStart(2, "0");
            if (prefixMaster.month === "MM") dateStr += String(now.getMonth() + 1).padStart(2, "0");
            else if (prefixMaster.month === "MOM") {
                const monthNames = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
                dateStr += monthNames[now.getMonth()];
            }
            if (prefixMaster.year === "YYYY") dateStr += String(now.getFullYear());
            else if (prefixMaster.year === "YY") dateStr += String(now.getFullYear()).slice(-2);
            else if (prefixMaster.year === "YYYY-YY") dateStr += `${now.getFullYear()}-${String(now.getFullYear()).slice(-2)}`;
        }

        finalNumber =
            prefix +
            (branchCode ? branchCode : "") +
            (dateStr ? dateStr : "") +
            paddedNumber +
            (prefixMaster.suffix ? prefixMaster.suffix : "");

        if (modelDelegate && targetFieldName) {
            const existingRecord = await modelDelegate.findFirst({
                where: {
                    [targetFieldName]: finalNumber,
                },
                select: { id: true }
            });

            if (existingRecord) {
                sequence += 1;
                attempts += 1;
                continue;
            }
        }
        break;
    }

    await prismaClient.MST_ADM_DOC_Number.update({
        where: { id: prefixMaster.id },
        data: {
            currentNumber: sequence + 1,
            updateAt: now
        }
    });

    return finalNumber;
};

utils.getFinalStatusId = async function (
    tx,
    currentStatusId,
    submit,
    statusId,
    options = {}
) {
    const { allowedUpdateInApproval = false, codeType = 'Status', skipWorkflowBlocks = false } = options;

    const statuses = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeValue: {
                in: [
                    'Draft',
                    'Submitted',
                    'Rejected',
                    'Approved',
                    'Created',
                    'Partially Approved'
                ]
            },
            codeType
        }
    });

    const statusMap = Object.fromEntries(
        statuses.map(s => [s.codeValue, s.id])
    );

    const {
        Draft: draftId,
        Submitted: submittedId,
        Rejected: rejectedId,
        Approved: approvedId,
        Created: createdId,
        "Partially Approved": partiallyApprovedId
    } = statusMap;

    if (!skipWorkflowBlocks) {
        if (currentStatusId === submittedId || currentStatusId === partiallyApprovedId) {
            throw AppError.unprocessable("You cannot update because the record is in workflow Process.");
        }
        if (currentStatusId === approvedId && !allowedUpdateInApproval) {
            throw AppError.unprocessable("You cannot update because your document is approved.");
        }
        if (currentStatusId === rejectedId && !allowedUpdateInApproval) {
            throw AppError.unprocessable("You cannot update because the record is rejected.");
        }
    }

    if (submit && [draftId, rejectedId, createdId, approvedId, submittedId, partiallyApprovedId].includes(currentStatusId)) {
        return submittedId;
    }
    if (statusId) return statusId;

    return currentStatusId;
};

utils.generateBidNumber = async (tx, codeValue, branchId, clientId, companyId) => {
    const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DocumentType",
            codeValue
        }
    });

    if (!prefixType)
        throw AppError.notFound(`Prefix type for ${codeValue} not found`);

    return await utils.generatePrefixNumber({
        typeId: prefixType.id,
        branchId,
        clientId,
        companyId,
        tx
    });
};

utils.updateGPSCurrentTripStatus = async function (tx, vehicleNumber, trip) {
    if (!vehicleNumber) return;

    await tx.GPS_Vehicle_Current_Status.updateMany({
        where: {
            vehicleNumber,
            ...(trip.clientId ? { clientId: Number(trip.clientId) } : {}),
        },
        data: {
            tripId:        trip.id            || null,
            tripNumber:    trip.tripNumber    || null,
            tripSheetNumber: trip.tripSheetNumber || null,
            tripSource:    trip.source        || null,
            tripDest:      trip.destination   || null,
            tripStatus:    trip.statusValue   || null,
            driverName:    trip.driverName    || null,
            driverContact: trip.driverContact || null,
        }
    });
};

utils.updateGPSCurrentVehicleStatus = async function (tx, vehicleNumber, vehicle) {
    if (!vehicleNumber) return;

    const existing = await tx.GPS_Vehicle_Current_Status.findFirst({
        where: {
            vehicleNumber,
            ...(vehicle.clientId ? { clientId: Number(vehicle.clientId) } : {}),
        }
    });

    if (!existing) return;

    await tx.GPS_Vehicle_Current_Status.updateMany({
        where: {
            vehicleNumber,
            ...(vehicle.clientId ? { clientId: Number(vehicle.clientId) } : {}),
        },
        data: {
            vehicleStatus: vehicle.statusValue   || null,
            ownershipType: vehicle.ownershipType || null,
            vehicleType:   vehicle.vehicleType   || null,
            segment:       vehicle.segment       || null,
            fleetTraffic:  vehicle.fleetTraffic  || null,
        }
    });
};

function sortLeavesNumerically(leaves) {
    return leaves.slice().sort((a, b) => {
        const numA = parseInt(String(a.leafNumber || '').replace(/\D/g, ''), 10);
        const numB = parseInt(String(b.leafNumber || '').replace(/\D/g, ''), 10);
        if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
            return numA - numB;
        }
        return String(a.leafNumber || '').localeCompare(String(b.leafNumber || ''));
    });
}

async function resolveUsedLeafStatus(prismaClient, clientId = 1000) {
    let usedStatus = await prismaClient.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: 'LeafStatus',
            codeValue: { equals: 'Used', mode: 'insensitive' },
            deleted: false
        }
    });

    if (!usedStatus) {
        usedStatus = await prismaClient.MST_GBL_GeneralCode.upsert({
            where: { id: '3c8d1b61-0f36-4dc1-b8cf-fe5b975f8886' },
            update: {},
            create: {
                id: '3c8d1b61-0f36-4dc1-b8cf-fe5b975f8886',
                moduleName: 'Operations',
                codeType: 'LeafStatus',
                codeValue: 'Used',
                description: 'Stationary Leaf Status - Used',
                isActive: true,
                clientId: Number(clientId) || 1000,
                createdByRole: 'SUPERADMIN',
                createdById: 'System',
                createdBy: 'System'
            }
        });
    }

    return usedStatus;
}

utils.isCustomerPrePrinted = async function (customerId, tx) {
    return false;
};

function inspectNumberAgainstStationaryBook(numberStr, book) {
    if (!numberStr || !book) return { matches: false };
    const str = String(numberStr).trim();
    const prefix = book.prefix !== undefined && book.prefix !== null ? String(book.prefix).trim() : '';
    const suffix = book.suffix !== undefined && book.suffix !== null ? String(book.suffix).trim() : '';

    let afterPrefix = str;
    if (prefix) {
        if (str.toUpperCase().startsWith(prefix.toUpperCase())) {
            afterPrefix = str.slice(prefix.length);
        } else {
            const cleanPrefix = prefix.replace(/[-/_ ]+$/, '');
            if (cleanPrefix && str.toUpperCase().startsWith(cleanPrefix.toUpperCase())) {
                afterPrefix = str.slice(cleanPrefix.length);
            } else {
                return { matches: false, reason: 'prefix_mismatch' };
            }
        }
    }

    // Strip leading separator if any
    afterPrefix = afterPrefix.replace(/^[-/_ ]+/, '');

    let middle = afterPrefix;
    if (suffix) {
        if (middle.toUpperCase().endsWith(suffix.toUpperCase())) {
            middle = middle.slice(0, middle.length - suffix.length);
        } else {
            const cleanSuffix = suffix.replace(/^[-/_ ]+/, '');
            if (cleanSuffix && middle.toUpperCase().endsWith(cleanSuffix.toUpperCase())) {
                middle = middle.slice(0, middle.length - cleanSuffix.length);
            } else {
                return { matches: false, reason: 'suffix_mismatch' };
            }
        }
        middle = middle.replace(/[-/_ ]+$/, '');
    }

    if (!/^\d+$/.test(middle)) {
        return { matches: false, reason: 'not_numeric' };
    }

    const num = parseInt(middle, 10);
    if (isNaN(num)) return { matches: false, reason: 'not_numeric' };

    const startNum = Number(book.startNumber);
    const endNum = Number(book.endNumber);
    if (num < startNum || num > endNum) {
        return { matches: false, reason: 'out_of_range', num, startNum, endNum, book };
    }

    const padding = Number(book.padding) || 0;
    if (padding > 0 && middle.length !== padding && middle.length !== String(num).length) {
        // Tolerant of unpadded or padded representations within range
    }

    return { matches: true, num, middle, startNum, endNum, book };
}

function isNumberCoveredByStationaryBook(numberStr, book) {
    return inspectNumberAgainstStationaryBook(numberStr, book).matches;
}

utils.validateAndRecordPrePrintedNumber = async function ({
    number,
    bookTypeValues = ['CN', 'GR'],
    bookNatureValues = ['Pre-Printed', 'PrePrinted', 'Pre Printed', 'Series'],
    customerId,
    branchId,
    servingBranchId,
    clientId,
    companyId,
    docNumber,
    docType = 'CN',
    allowedUsedDocs = [],
    user,
    userName,
    tx
} = {}) {
    const effectiveBranchId = servingBranchId || branchId;
    const prismaClient = tx || prisma;
    const now = new Date();
    const str = String(number || '').trim();
    if (!str) {
        throw AppError.badRequest("Number is required for stationary validation");
    }

    const userIdentifier = userName || user?.name || user?.username || (typeof user === 'string' ? user : null) || 'System';

    const findBooks = async (filter) => {
        return await prismaClient.MST_OPS_Stationary.findMany({
            where: {
                ...filter,
                ...(clientId ? { clientId } : {}),
                deleted: false,
                nature: {
                    codeValue: { in: bookNatureValues, mode: 'insensitive' }
                },
                startDate: { lte: now },
                endDate: { gte: now }
            },
            include: {
                nature: { select: { id: true, codeValue: true } },
                bookType: { select: { id: true, codeValue: true } }
            },
            orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }]
        });
    };

    let matchResult = null;
    let outOfRangeInfo = null;

    const testBooks = (books) => {
        for (const book of books) {
            const res = inspectNumberAgainstStationaryBook(str, book);
            if (res.matches) {
                return { book, inspection: res };
            }
            if (res.reason === 'out_of_range' && !outOfRangeInfo) {
                outOfRangeInfo = res;
            }
        }
        return null;
    };

    // 1. Customer level
    if (customerId) {
        const customerBooks = await findBooks({
            customerId,
            bookType: { codeValue: { in: bookTypeValues, mode: 'insensitive' } }
        });
        matchResult = testBooks(customerBooks);
    }

    // 2. Branch level (customerId null)
    if (!matchResult && effectiveBranchId) {
        const branchBooks = await findBooks({
            branchId: effectiveBranchId,
            customerId: null,
            bookType: { codeValue: { in: bookTypeValues, mode: 'insensitive' } }
        });
        matchResult = testBooks(branchBooks);
    }

    // 3. Company level (neither branch nor customer)
    if (!matchResult) {
        const companyBooks = await findBooks({
            branchId: null,
            customerId: null,
            bookType: { codeValue: { in: bookTypeValues, mode: 'insensitive' } }
        });
        matchResult = testBooks(companyBooks);
    }

    if (!matchResult) {
        const docLabel = bookTypeValues.some((v) => /label/i.test(v)) ? 'Label serial' : 'CN number';
        if (outOfRangeInfo) {
            throw AppError.badRequest(
                `${docLabel} '${str}' is out of range. Stationary book '${outOfRangeInfo.book.bookName}' valid range is ${outOfRangeInfo.startNum} - ${outOfRangeInfo.endNum}.`
            );
        }
        throw AppError.badRequest(
            `Invalid or unauthorized ${docLabel} '${str}'. No active stationary book found for customer/branch/company covering this number.`
        );
    }

    const { book: matchingBook, inspection } = matchResult;

    // Check if leaf already used / blocked
    const bookPrefix = matchingBook.prefix !== undefined && matchingBook.prefix !== null ? String(matchingBook.prefix).trim() : '';
    const bookSuffix = matchingBook.suffix !== undefined && matchingBook.suffix !== null ? String(matchingBook.suffix).trim() : '';
    const cleanPrefix = bookPrefix.replace(/[-/_ ]+$/, '');
    const cleanSuffix = bookSuffix.replace(/^[-/_ ]+/, '');
    const padding = Number(matchingBook.padding) || 0;
    const num = inspection && inspection.num !== undefined ? inspection.num : parseInt(str.replace(/\D/g, ''), 10);
    const paddedNum = padding > 0 && !isNaN(num) ? String(num).padStart(padding, '0') : String(num);

    const candidateLeafNumbers = Array.from(new Set([
        str,
        str.replace(/[-/_ ]/g, ''),
        !isNaN(num) ? `${bookPrefix}${num}${bookSuffix}` : null,
        !isNaN(num) ? `${bookPrefix}${paddedNum}${bookSuffix}` : null,
        !isNaN(num) ? `${cleanPrefix}${num}${cleanSuffix}` : null,
        !isNaN(num) ? `${cleanPrefix}${paddedNum}${cleanSuffix}` : null,
        !isNaN(num) ? `${cleanPrefix}-${num}${cleanSuffix}` : null,
        !isNaN(num) ? `${cleanPrefix}-${paddedNum}${cleanSuffix}` : null
    ].filter(Boolean)));

    const existingLeaf = await prismaClient.MST_OPS_Stationary_Leaf.findFirst({
        where: {
            stationaryBookId: matchingBook.id,
            leafNumber: { in: candidateLeafNumbers, mode: 'insensitive' }
        },
        include: {
            status: { select: { id: true, codeValue: true } }
        }
    });

    const usedStatus = await resolveUsedLeafStatus(prismaClient, clientId);
    const isLabelBook = bookTypeValues.some((v) => /label/i.test(v));

    if (existingLeaf) {
        const statusCode = String(existingLeaf.status?.codeValue || '').toLowerCase();
        if (statusCode === 'used') {
            if (docType === 'CN' && !isLabelBook) {
                const existingCn = await prismaClient.OM_CN_Header.findFirst({
                    where: {
                        gcNumber: { equals: str, mode: 'insensitive' },
                        ...(clientId ? { clientId: Number(clientId) } : {}),
                        ...(companyId ? { companyId: String(companyId) } : {})
                    },
                    select: { id: true, gcNumber: true }
                });
                if (existingCn) {
                    const docLabel = isLabelBook ? 'Label serial' : 'CN number';
                    const leafLabel = existingLeaf.leafNumber !== str ? ` (Leaf ${existingLeaf.leafNumber})` : '';
                    throw AppError.badRequest(
                        `${docLabel} '${str}'${leafLabel} has already been used in CN (${existingCn.gcNumber}).`
                    );
                }
            }
            if (
                docNumber &&
                existingLeaf.usedInDocNumber === docNumber &&
                (!docType || existingLeaf.usedInDocType === docType)
            ) {
                return str;
            }
            const normalizedAllowedDocs = Array.isArray(allowedUsedDocs)
                ? allowedUsedDocs.filter((ref) => ref && ref.docNumber)
                : [];
            const matchesAllowedUsedDoc = normalizedAllowedDocs.some((ref) =>
                String(existingLeaf.usedInDocNumber || '').trim().toLowerCase() === String(ref.docNumber).trim().toLowerCase()
                && (!ref.docType || String(existingLeaf.usedInDocType || '').trim().toLowerCase() === String(ref.docType).trim().toLowerCase())
            );
            if (matchesAllowedUsedDoc) {
                const existingDocTypeLower = String(existingLeaf.usedInDocType || '').trim().toLowerCase();
                const shouldUpdateOwnership =
                    docType === 'CN' &&
                    docNumber &&
                    (existingDocTypeLower !== 'cn' || existingLeaf.usedInDocNumber !== docNumber);
                if (shouldUpdateOwnership) {
                    await prismaClient.MST_OPS_Stationary_Leaf.update({
                        where: { id: existingLeaf.id },
                        data: {
                            usedInDocType: docType,
                            usedInDocNumber: docNumber,
                            usedAt: new Date(),
                            usedBy: userIdentifier
                        }
                    });
                }
                return str;
            }
            const docLabel = isLabelBook ? 'Label serial' : 'CN number';
            const leafLabel = existingLeaf.leafNumber !== str ? ` (Leaf ${existingLeaf.leafNumber})` : '';
            throw AppError.badRequest(
                `${docLabel} '${str}'${leafLabel} has already been used in ${existingLeaf.usedInDocType || 'another document'}${existingLeaf.usedInDocNumber ? ` (${existingLeaf.usedInDocNumber})` : ''}.`
            );
        }
        if (statusCode === 'blocked') {
            const docLabel = bookTypeValues.some((v) => /label/i.test(v)) ? 'Label serial' : 'CN number';
            throw AppError.badRequest(
                `${docLabel} '${str}' is marked as Blocked in stationary book '${matchingBook.bookName}'.`
            );
        }

        // Unused leaf -> update to Used
        await prismaClient.MST_OPS_Stationary_Leaf.update({
            where: { id: existingLeaf.id },
            data: {
                statusId: usedStatus.id,
                usedInDocType: docType || (bookTypeValues.some((v) => /label/i.test(v)) ? 'GHULabel' : 'CN'),
                usedInDocNumber: docNumber || str,
                usedAt: new Date(),
                usedBy: userIdentifier
            }
        });
    } else {
        // Create as Used leaf
        await prismaClient.MST_OPS_Stationary_Leaf.create({
            data: {
                leafNumber: str,
                statusId: usedStatus.id,
                stationaryBookId: matchingBook.id,
                usedInDocType: docType || (bookTypeValues.some((v) => /label/i.test(v)) ? 'GHULabel' : 'CN'),
                usedInDocNumber: docNumber || str,
                usedAt: new Date(),
                usedBy: userIdentifier
            }
        });
    }

    return str;
};

utils.generateTempCnNumber = async function ({ clientId, companyId, tx } = {}) {
    const prismaClient = tx || prisma;
    const where = {
        gcNumber: { startsWith: 'TEMP', mode: 'insensitive' },
        ...(clientId ? { clientId: Number(clientId) } : {}),
        ...(companyId ? { companyId: String(companyId) } : {})
    };

    const latest = await prismaClient.OM_CN_Header.findFirst({
        where,
        orderBy: { createdAt: 'desc' },
        select: { gcNumber: true }
    });

    let nextSeq = 1;
    if (latest?.gcNumber) {
        const match = latest.gcNumber.match(/\d+/);
        if (match) {
            nextSeq = parseInt(match[0], 10) + 1;
        }
    }

    let candidate = `Temp${String(nextSeq).padStart(3, '0')}`;
    let exists = await prismaClient.OM_CN_Header.findFirst({
        where: {
            gcNumber: { equals: candidate, mode: 'insensitive' },
            ...(clientId ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId: String(companyId) } : {})
        },
        select: { id: true }
    });

    while (exists) {
        nextSeq++;
        candidate = `Temp${String(nextSeq).padStart(3, '0')}`;
        exists = await prismaClient.OM_CN_Header.findFirst({
            where: {
                gcNumber: { equals: candidate, mode: 'insensitive' },
                ...(clientId ? { clientId: Number(clientId) } : {}),
                ...(companyId ? { companyId: String(companyId) } : {})
            },
            select: { id: true }
        });
    }

    return candidate;
};

utils.generateCnNumber = async function ({
    gcNumber,
    cnNumber,
    customerId,
    branchId,
    servingBranchId,
    clientId,
    companyId,
    docType = 'CN',
    user,
    userName,
    tx
} = {}) {
    const effectiveBranchId = servingBranchId || branchId;
    const inputNumber = gcNumber || cnNumber;
    // If inputNumber is provided -> Pre-Printed verification & leaf creation!
    if (inputNumber && String(inputNumber).trim()) {
        const trimmed = String(inputNumber).trim();
        if (/^TEMP/i.test(trimmed)) {
            return trimmed;
        }
        return await utils.validateAndRecordPrePrintedNumber({
            number: trimmed,
            bookTypeValues: ['CN', 'GR', 'ConsignmentNote'],
            customerId,
            branchId: effectiveBranchId,
            servingBranchId: effectiveBranchId,
            clientId,
            companyId,
            docNumber: trimmed,
            docType,
            user,
            userName,
            tx
        });
    }

    // Otherwise -> No inputNumber provided!
    const prismaClient = tx || prisma;
    const now = new Date();
    const userIdentifier = userName || user?.name || user?.username || (typeof user === 'string' ? user : null) || 'System';

    // 1. Check whether Pre-Printed stationary applies for this CN
    const findBookNature = async (filter) => {
        const base = {
            ...filter,
            ...(clientId ? { clientId: Number(clientId) } : {}),
            deleted: false,
            status: {
                codeValue: { notIn: ['Blocked', 'Cancelled'] }
            }
        };

        const activeBook = await prismaClient.MST_OPS_Stationary.findFirst({
            where: {
                ...base,
                startDate: { lte: now },
                endDate: { gte: now },
            },
            include: {
                nature: { select: { codeValue: true } }
            },
            orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }]
        });
        if (activeBook?.nature?.codeValue) return String(activeBook.nature.codeValue).trim();

        const fallbackBook = await prismaClient.MST_OPS_Stationary.findFirst({
            where: base,
            include: {
                nature: { select: { codeValue: true } }
            },
            orderBy: [{ createdAt: 'desc' }]
        });
        return fallbackBook?.nature?.codeValue ? String(fallbackBook.nature.codeValue).trim() : null;
    };

    const bookTypeFilter = ['CN', 'GR', 'ConsignmentNote'];

    let applicableNature = null;
    if (customerId) {
        applicableNature = await findBookNature({
            customerId,
            bookType: { codeValue: { in: bookTypeFilter, mode: 'insensitive' } }
        });
    }
    if (!applicableNature && effectiveBranchId) {
        applicableNature = await findBookNature({
            branchId: effectiveBranchId,
            customerId: null,
            bookType: { codeValue: { in: bookTypeFilter, mode: 'insensitive' } }
        });
    }
    if (!applicableNature) {
        applicableNature = await findBookNature({
            branchId: null,
            customerId: null,
            bookType: { codeValue: { in: bookTypeFilter, mode: 'insensitive' } }
        });
    }

    // If Pre-Printed applies -> generate temporary number (Temp001...)
    if (applicableNature && /pre-?printed/i.test(applicableNature)) {
        return await utils.generateTempCnNumber({ clientId, companyId, tx: prismaClient });
    }

    // Otherwise -> Series auto-generation!
    const findAvailableBooks = async (filter) => {
        const baseWhere = {
            ...filter,
            ...(clientId ? { clientId } : {}),
            deleted: false,
            nature: {
                codeValue: { equals: 'Series', mode: 'insensitive' }
            }
        };

        const dateActiveBooks = await prismaClient.MST_OPS_Stationary.findMany({
            where: {
                ...baseWhere,
                startDate: { lte: now },
                endDate: { gte: now },
                leaves: {
                    some: {
                        status: { codeValue: { equals: 'Unused', mode: 'insensitive' } }
                    }
                }
            },
            orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }]
        });

        if (dateActiveBooks.length > 0) return dateActiveBooks;

        return await prismaClient.MST_OPS_Stationary.findMany({
            where: {
                ...baseWhere,
                leaves: {
                    some: {
                        status: { codeValue: { equals: 'Unused', mode: 'insensitive' } }
                    }
                }
            },
            orderBy: [{ createdAt: 'asc' }]
        });
    };

    const consumeNextLeaf = async (books) => {
        const usedStatus = await resolveUsedLeafStatus(prismaClient, clientId);
        const unusedStatus = await prismaClient.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: 'LeafStatus',
                codeValue: { equals: 'Unused', mode: 'insensitive' },
                deleted: false
            }
        });

        for (const book of books) {
            let nextLeaf = null;
            if (unusedStatus) {
                const rows = await prismaClient.$queryRaw`
                    SELECT "id", "leafNumber"
                    FROM "MST_OPS_Stationary_Leaf"
                    WHERE "stationaryBookId" = ${book.id}
                      AND "statusId" = ${unusedStatus.id}
                    ORDER BY CAST(NULLIF(SUBSTRING("leafNumber" FROM '[0-9]+'), '') AS BIGINT) ASC, "leafNumber" ASC
                    LIMIT 1
                `;
                if (rows && rows.length > 0) {
                    nextLeaf = rows[0];
                }
            }

            if (nextLeaf) {
                const usedTimestamp = new Date();
                await prismaClient.$executeRaw`
                    UPDATE "MST_OPS_Stationary_Leaf"
                    SET "statusId" = ${usedStatus.id},
                        "usedInDocType" = ${docType || 'CN'},
                        "usedInDocNumber" = ${nextLeaf.leafNumber},
                        "usedAt" = ${usedTimestamp},
                        "usedBy" = ${userIdentifier}
                    WHERE "id" = ${nextLeaf.id}
                `;
                return nextLeaf.leafNumber;
            } else {
                // If Series book has no leaves rows generated yet, generate and consume first number
                const totalLeavesForBook = await prismaClient.MST_OPS_Stationary_Leaf.count({
                    where: { stationaryBookId: book.id }
                });
                if (totalLeavesForBook === 0 && Number(book.startNumber) <= Number(book.endNumber)) {
                    const prefix = book.prefix !== undefined && book.prefix !== null ? String(book.prefix).trim() : '';
                    const suffix = book.suffix !== undefined && book.suffix !== null ? String(book.suffix).trim() : '';
                    const padding = Number(book.padding) || 0;
                    const num = Number(book.startNumber);
                    const paddedNum = padding > 0 ? String(num).padStart(padding, '0') : String(num);
                    const leafNumber = `${prefix}${paddedNum}${suffix}`;
                    const createdLeaf = await prismaClient.MST_OPS_Stationary_Leaf.create({
                        data: {
                            leafNumber,
                            statusId: usedStatus.id,
                            stationaryBookId: book.id,
                            usedInDocType: docType || 'CN',
                            usedInDocNumber: leafNumber,
                            usedAt: new Date(),
                            usedBy: userIdentifier
                        }
                    });
                    return createdLeaf.leafNumber;
                }
            }
        }
        return null;
    };

    // 1. Customer level: check with customer and Book type 'CN' / 'GR'
    if (customerId) {
        const customerBooks = await findAvailableBooks({
            customerId,
            bookType: { codeValue: { in: ['CN', 'GR', 'ConsignmentNote'], mode: 'insensitive' } }
        });
        const leafNumber = await consumeNextLeaf(customerBooks);
        if (leafNumber) return leafNumber;
    }

    // 2. Branch level: check with branch and Book type 'CN' / 'GR' (customer null)
    if (effectiveBranchId) {
        const branchBooks = await findAvailableBooks({
            branchId: effectiveBranchId,
            customerId: null,
            bookType: { codeValue: { in: ['CN', 'GR', 'ConsignmentNote'], mode: 'insensitive' } }
        });
        const leafNumber = await consumeNextLeaf(branchBooks);
        if (leafNumber) return leafNumber;
    }

    // 3. Company level: check with neither branch nor customer
    const companyBooks = await findAvailableBooks({
        branchId: null,
        customerId: null,
        bookType: { codeValue: { in: ['CN', 'GR', 'ConsignmentNote'], mode: 'insensitive' } }
    });
    const companyLeafNumber = await consumeNextLeaf(companyBooks);
    if (companyLeafNumber) return companyLeafNumber;

    // 4. Do not fallback to prefix master / document number - throw explicit error
    throw AppError.badRequest(
        "No unused stationary leaves available for CN (checked customer, branch, and company level books with nature 'Series')."
    );
};

utils.generateLabelSerials = async function ({
    customerId,
    branchId,
    servingBranchId,
    quantity,
    docNumber,
    docType = 'GHULabel',
    user,
    userName,
    clientId,
    companyId,
    tx
} = {}) {
    const effectiveBranchId = servingBranchId || branchId;
    const prismaClient = tx || prisma;
    const now = new Date();
    const qtyNeeded = Math.max(Number(quantity) || 0, 0);
    if (qtyNeeded === 0) return [];

    const allocatedSerials = [];
    const leafIdsToConsume = [];

    const findAvailableBooks = async (filter) => {
        const baseWhere = {
            ...filter,
            ...(clientId ? { clientId } : {}),
            deleted: false,
            nature: {
                codeValue: { equals: 'Series', mode: 'insensitive' }
            }
        };

        const dateActiveBooks = await prismaClient.MST_OPS_Stationary.findMany({
            where: {
                ...baseWhere,
                startDate: { lte: now },
                endDate: { gte: now },
                leaves: {
                    some: {
                        status: { codeValue: { equals: 'Unused', mode: 'insensitive' } }
                    }
                }
            },
            orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }]
        });

        if (dateActiveBooks.length > 0) return dateActiveBooks;

        return await prismaClient.MST_OPS_Stationary.findMany({
            where: {
                ...baseWhere,
                leaves: {
                    some: {
                        status: { codeValue: { equals: 'Unused', mode: 'insensitive' } }
                    }
                }
            },
            orderBy: [{ createdAt: 'asc' }]
        });
    };

    const collectLeavesFromBooks = async (books) => {
        const unusedStatus = await prismaClient.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: 'LeafStatus',
                codeValue: { equals: 'Unused', mode: 'insensitive' },
                deleted: false
            }
        });

        for (const book of books) {
            if (allocatedSerials.length >= qtyNeeded) break;
            const remaining = qtyNeeded - allocatedSerials.length;

            let nextLeaves = [];
            if (unusedStatus) {
                if (leafIdsToConsume.length > 0) {
                    nextLeaves = await prismaClient.$queryRaw`
                        SELECT "id", "leafNumber"
                        FROM "MST_OPS_Stationary_Leaf"
                        WHERE "stationaryBookId" = ${book.id}
                          AND "statusId" = ${unusedStatus.id}
                          AND "id" != ALL(${leafIdsToConsume}::text[])
                        ORDER BY CAST(NULLIF(SUBSTRING("leafNumber" FROM '[0-9]+'), '') AS BIGINT) ASC, "leafNumber" ASC
                        LIMIT ${remaining}
                    `;
                } else {
                    nextLeaves = await prismaClient.$queryRaw`
                        SELECT "id", "leafNumber"
                        FROM "MST_OPS_Stationary_Leaf"
                        WHERE "stationaryBookId" = ${book.id}
                          AND "statusId" = ${unusedStatus.id}
                        ORDER BY CAST(NULLIF(SUBSTRING("leafNumber" FROM '[0-9]+'), '') AS BIGINT) ASC, "leafNumber" ASC
                        LIMIT ${remaining}
                    `;
                }
            }

            if (nextLeaves && nextLeaves.length > 0) {
                for (const l of nextLeaves) {
                    leafIdsToConsume.push(l.id);
                    allocatedSerials.push(l.leafNumber);
                }
            } else {
                // If book has no leaves generated yet in DB
                const totalLeavesForBook = await prismaClient.MST_OPS_Stationary_Leaf.count({
                    where: { stationaryBookId: book.id }
                });
                if (totalLeavesForBook === 0) {
                    const prefix = book.prefix !== undefined && book.prefix !== null ? String(book.prefix).trim() : '';
                    const suffix = book.suffix !== undefined && book.suffix !== null ? String(book.suffix).trim() : '';
                    const padding = Number(book.padding) || 0;
                    const usedStatus = await resolveUsedLeafStatus(prismaClient, clientId);
                    const userIdentifier = userName || user?.name || user?.username || (typeof user === 'string' ? user : null) || 'System';
                    const startNum = Number(book.startNumber);
                    const endNum = Number(book.endNumber);
                    const canTake = Math.min(remaining, endNum - startNum + 1);
                    for (let i = 0; i < canTake; i++) {
                        const num = startNum + i;
                        const paddedNum = padding > 0 ? String(num).padStart(padding, '0') : String(num);
                        const leafNumber = `${prefix}${paddedNum}${suffix}`;
                        const created = await prismaClient.MST_OPS_Stationary_Leaf.create({
                            data: {
                                leafNumber,
                                statusId: usedStatus.id,
                                stationaryBookId: book.id,
                                usedInDocType: docType || 'GHULabel',
                                usedInDocNumber: docNumber || null,
                                usedAt: new Date(),
                                usedBy: userIdentifier
                            }
                        });
                        allocatedSerials.push(created.leafNumber);
                    }
                }
            }
        }
    };

    // 1. Customer level: check with customer and Book type 'GHULabel'
    if (customerId) {
        const customerBooks = await findAvailableBooks({
            customerId,
            bookType: { codeValue: { in: ['GHULabel', 'CNLabel', 'Label'], mode: 'insensitive' } }
        });
        await collectLeavesFromBooks(customerBooks);
    }

    // 2. Branch level: check with branch and Book type 'GHULabel' (customer null)
    if (allocatedSerials.length < qtyNeeded && effectiveBranchId) {
        const branchBooks = await findAvailableBooks({
            branchId: effectiveBranchId,
            customerId: null,
            bookType: { codeValue: { in: ['GHULabel', 'CNLabel', 'Label'], mode: 'insensitive' } }
        });
        await collectLeavesFromBooks(branchBooks);
    }

    // 3. Company level: neither branch nor customer
    if (allocatedSerials.length < qtyNeeded) {
        const companyBooks = await findAvailableBooks({
            branchId: null,
            customerId: null,
            bookType: { codeValue: { in: ['GHULabel', 'CNLabel', 'Label'], mode: 'insensitive' } }
        });
        await collectLeavesFromBooks(companyBooks);
    }

    // 4. Fallback to prefix master if configured for GHULabel
    if (allocatedSerials.length < qtyNeeded) {
        const prefixType = await prismaClient.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: 'DocumentType',
                codeValue: { in: ['GHULabel', 'CNLabel', 'Label'], mode: 'insensitive' },
                deleted: false
            }
        });

        if (prefixType) {
            const hasPrefixConfig = await prismaClient.MST_ADM_DOC_Number.findFirst({
                where: { typeId: prefixType.id, ...(clientId ? { clientId } : {}) }
            });

            if (hasPrefixConfig) {
                while (allocatedSerials.length < qtyNeeded) {
                    const generatedNo = await utils.generatePrefixNumber({
                        typeId: prefixType.id,
                        branchId: effectiveBranchId,
                        clientId,
                        companyId,
                        tx: prismaClient
                    });
                    allocatedSerials.push(generatedNo);
                }
            }
        }
    }

    // If still insufficient
    if (allocatedSerials.length < qtyNeeded) {
        throw AppError.badRequest(
            `Insufficient unused GHULabel leaves in stationary books for customer/branch/company (needed ${qtyNeeded}, found ${allocatedSerials.length}).`
        );
    }

    // Mark consumed leaves as 'Used'
    if (leafIdsToConsume.length > 0) {
        const usedStatus = await resolveUsedLeafStatus(prismaClient, clientId);
        const userIdentifier = userName || user?.name || user?.username || (typeof user === 'string' ? user : null) || 'System';
        const usedTimestamp = new Date();
        await prismaClient.$executeRaw`
            UPDATE "MST_OPS_Stationary_Leaf"
            SET "statusId" = ${usedStatus.id},
                "usedInDocType" = ${docType || 'GHULabel'},
                "usedInDocNumber" = ${docNumber || null},
                "usedAt" = ${usedTimestamp},
                "usedBy" = ${userIdentifier}
            WHERE "id" = ANY(${leafIdsToConsume}::text[])
        `;
    }

    return allocatedSerials;
};

utils.autoGenerateShipmentLabelSerials = async function ({
    shipmentDetails,
    customerId,
    branchId,
    servingBranchId,
    docNumber,
    docType = 'GHULabel',
    allowedUsedDocs = [],
    user,
    userName,
    clientId,
    companyId,
    tx
} = {}) {
    const effectiveBranchId = servingBranchId || branchId;
    if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) return;

    for (const item of shipmentDetails) {
        const qty = Math.max(Number(item.quantity) || 1, 1);
        const existingRaw = item.labelSerialNo || item.labelSerial || item.labelSerials;
        const existingSerials = Array.isArray(existingRaw)
            ? existingRaw.map((s) => String(s || '').trim()).filter(Boolean)
            : (typeof existingRaw === 'string' && existingRaw.trim() ? [existingRaw.trim()] : []);

        // 1. Pre-Printed case: validate & record all user-input label serials in stationary leaf
        for (const serial of existingSerials) {
            await utils.validateAndRecordPrePrintedNumber({
                number: serial,
                bookTypeValues: ['GHULabel', 'CNLabel', 'Label'],
                customerId,
                branchId: effectiveBranchId,
                servingBranchId: effectiveBranchId,
                clientId,
                companyId,
                docNumber,
                docType,
                allowedUsedDocs,
                user,
                userName,
                tx
            });
        }

        // 2. Series case: auto-create missing label serials from Series books
        if (existingSerials.length < qty) {
            const neededQty = qty - existingSerials.length;
            const newSerials = await utils.generateLabelSerials({
                customerId,
                branchId: effectiveBranchId,
                servingBranchId: effectiveBranchId,
                quantity: neededQty,
                docNumber,
                docType,
                user,
                userName,
                clientId,
                companyId,
                tx
            });
            item.labelSerialNo = [...existingSerials, ...newSerials];
        }
    }
};

utils.ensureExistingGoodsLabelSerials = async function ({
    headerId,
    foreignKey = 'gcId',
    docNumber,
    docType = 'GHULabel',
    user,
    userName,
    customerId,
    branchId,
    servingBranchId,
    clientId,
    companyId,
    tx
} = {}) {
    const effectiveBranchId = servingBranchId || branchId;
    const prismaClient = tx || prisma;
    const goodsList = await prismaClient.OM_BR_Goods.findMany({
        where: { [foreignKey]: headerId },
        include: { labelSerials: true }
    });

    for (const goods of goodsList) {
        const qty = Math.max(Number(goods.quantity) || 1, 1);
        const currentCount = Array.isArray(goods.labelSerials) ? goods.labelSerials.length : 0;
        if (currentCount < qty) {
            const neededQty = qty - currentCount;
            const newSerials = await utils.generateLabelSerials({
                customerId,
                branchId: effectiveBranchId,
                servingBranchId: effectiveBranchId,
                quantity: neededQty,
                docNumber,
                docType,
                user,
                userName,
                clientId,
                companyId,
                tx: prismaClient
            });

            await prismaClient.OM_CN_Goods_Label_Serial.createMany({
                data: newSerials.map(serialNo => ({
                    shipmentDetailId: goods.id,
                    ghuid: goods.ghuid,
                    serialNo
                }))
            });
        }
    }
};

utils.parseCoordinate = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
};

module.exports = utils;


 


