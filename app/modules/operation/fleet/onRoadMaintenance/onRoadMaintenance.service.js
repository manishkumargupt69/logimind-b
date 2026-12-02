const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const trendSummaryHelper = require("../../../../shared/helpers/trendSummaryHelper");
const mrService = require("../../procurement/materialRequest/materialRequest.service");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");

// Rename each file so its originalname starts with the matching meta uniqueId,
// which is the key uploadDocuments uses to match files to their metadata.
function renameFilesWithMeta(files, documentsMeta) {
    if (!Array.isArray(files) || !files.length) return files;
    return files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) return file;
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });
}

const DATE_FIELDS = new Set([
    "ormDate",
    "ormCreationDateTime",
    "verificationDate",
    "verifiedDate",
]);

const HEADER_FIELDS = [
    "ormNumber",
    "ormDate",
    "statusId",
    "submit",
    "vehicleId",
    "tripSheetId",
    "tripsheetNo",
    "tripId",
    "driverId",
    "driverName",
    "maintenanceSupervisorId",
    "maintenanceSupervisorName",
    "ormCreationDateTime",
    "currentGPSLocation",
    "ormTypeId",
    "workGroupId",
    "ormNatureId",
    "ormPlace",
    "approxAmount",
    "approvedAmount",
    "paidByDriver",
    "registeredVendor",
    "vendorName",
    "vendorAddress",
    "vendorContactNo",
    "vendorEmail",
    "paidAmount",
    "paidToVendorId",
    "workItemId",
    "gpsLocation",
    "latitude",
    "longitude",
    "source",
    "nearestCityId",
    "driverComments",
    "fleetSupervisorRemarks",
    "maintenanceSupervisorRemarks",
    "verificationDate",
    "verifiedDate",
    "verificationRemarks",
    "verifiedById",
    "verifiedBy",
    "createTripAdvanceForOrm",
    "nearestBranch",
    "companyId",
    "branchId",
    "hubLocationId",
    "ormLocationCityId",
    "fleetTrafficId",
    "remark",
    "clientId",
    "createdByRole",
    "createdById",
    "createdBy",
    "createdAt",
    "updateBy",
    "updateAt",
];

const PART_FIELDS = [
    "lineNo",
    "itemGroupId",
    "itemSubGroupId",
    "itemId",
    "qty",
    "oldPartsReturnRequired",
    "reqQty",
    "availableQty",
    "issueQty",
    "cost",
    "sourceType",
    "locationId",
    "storeId",
    "inventoryStatusId",
    "stockStatusId",
    "inventoryTransactionId",
    "vendorId",
    "unitRate",
    "taxableAmount",
    "gstPercentage",
    "gstAmount",
    "totalAmount",
    "statusId",
    "remarks",
];

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return value;
    return value instanceof Date ? value : new Date(value);
};

const normalizeBoolean = (val) => {
    if (val === undefined || val === null || val === "") return undefined;
    if (typeof val === "boolean") return val;
    if (typeof val === "string") {
        const lower = val.trim().toLowerCase();
        if (lower === "true" || lower === "1") return true;
        if (lower === "false" || lower === "0") return false;
    }
    return Boolean(val);
};

const normalizeOrmHeaderAliases = (payload = {}) => {
    const normalized = { ...payload };

    if (normalized.tripsheetNo === undefined && normalized.tripSheetNo !== undefined) {
        normalized.tripsheetNo = normalized.tripSheetNo;
    }

    // Ensure these optional fields are explicitly null when not provided
    // so pickFields sends NULL to DB instead of omitting them (avoids NOT NULL violation)
    if (normalized.tripSheetId === undefined) normalized.tripSheetId = null;
    if (normalized.tripsheetNo === undefined) normalized.tripsheetNo = null;

    if (normalized.paidByDriver !== undefined) {
        normalized.paidByDriver = normalizeBoolean(normalized.paidByDriver) ?? false;
    }
    if (normalized.submit !== undefined) {
        normalized.submit = normalizeBoolean(normalized.submit) ?? false;
    }
    if (normalized.registeredVendor !== undefined) {
        normalized.registeredVendor = normalizeBoolean(normalized.registeredVendor) ?? false;
    }
    if (normalized.paidAmount !== undefined && normalized.paidAmount !== null && normalized.paidAmount !== "") {
        normalized.paidAmount = parseOptionalNumber(normalized.paidAmount, 0);
    }
    if (normalized.vendorName !== undefined) {
        normalized.vendorName = normalized.vendorName ? String(normalized.vendorName).trim() : null;
    }
    if (normalized.vendorAddress !== undefined) {
        normalized.vendorAddress = normalized.vendorAddress ? String(normalized.vendorAddress).trim() : null;
    }
    if (normalized.vendorContactNo !== undefined) {
        normalized.vendorContactNo = normalized.vendorContactNo ? String(normalized.vendorContactNo).trim() : null;
    }
    if (normalized.vendorEmail !== undefined) {
        normalized.vendorEmail = normalized.vendorEmail ? String(normalized.vendorEmail).trim() : null;
    }
    if (normalized.paidToVendorId !== undefined && (normalized.paidToVendorId === "" || normalized.paidToVendorId === null)) {
        normalized.paidToVendorId = null;
    }

    return normalized;
};

const pickFields = (source, fields) => {
    const data = {};
    fields.forEach((field) => {
        if (source[field] !== undefined) {
            let val = source[field];
            if (DATE_FIELDS.has(field)) {
                val = normalizeDate(val);
            } else if (typeof val === "string" && val.trim() === "" && field.endsWith("Id")) {
                val = null;
            }
            data[field] = val;
        }
    });
    return data;
};

const parseOptionalNumber = (val, defaultVal = 0) => {
    if (val === undefined || val === null || val === "") return defaultVal;
    const num = Number(val);
    return Number.isNaN(num) ? defaultVal : num;
};

const buildPartCreate = (part) => {
    const data = pickFields(part, PART_FIELDS);
    const qty = parseOptionalNumber(part.qty ?? part.reqQty, 0);

    return {
        ...data,
        qty,
        reqQty: part.reqQty !== undefined ? parseOptionalNumber(part.reqQty, qty) : qty,
        availableQty: parseOptionalNumber(part.availableQty, 0),
        issueQty: parseOptionalNumber(part.issueQty, 0),
        cost: parseOptionalNumber(part.cost, 0),
        unitRate: parseOptionalNumber(part.unitRate, 0),
        taxableAmount: parseOptionalNumber(part.taxableAmount, 0),
        gstPercentage: parseOptionalNumber(part.gstPercentage, 0),
        gstAmount: parseOptionalNumber(part.gstAmount, 0),
        totalAmount: parseOptionalNumber(part.totalAmount, 0),
        oldPartsReturnRequired: Boolean(part.oldPartsReturnRequired),
    };
};

function extractSerialNumbers(part = {}) {
    const raw = part.ormPartSerials ?? part.serials ?? part.serialNo;
    if (!raw) return [];
    if (Array.isArray(raw)) {
        return raw
            .map((item) => {
                if (typeof item === "string") return item.trim();
                if (item && typeof item === "object" && item.serialNo) return String(item.serialNo).trim();
                return null;
            })
            .filter(Boolean);
    }
    if (typeof raw === "string") {
        return raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
    return [];
}

function buildOrmSerialRows(ormId, createdParts = [], inputParts = []) {
    const serialRows = [];

    inputParts.forEach((inputPart, index) => {
        const serials = extractSerialNumbers(inputPart);
        if (!serials.length) return;

        const matchedPart = createdParts.find(
            (p) => p.lineNo === (index + 1) || (p.itemId === inputPart.itemId && !serialRows.some((sr) => sr.ormPartId === p.id))
        ) || createdParts[index];

        if (!matchedPart) return;

        const uniqueSerials = [...new Set(serials)];
        for (const serialNo of uniqueSerials) {
            serialRows.push({
                ormId,
                ormPartId: matchedPart.id,
                itemId: matchedPart.itemId,
                serialNo,
            });
        }
    });

    return serialRows;
}

async function insertOrmSerials(tx, ormId, createdParts, inputParts) {
    const serialRows = buildOrmSerialRows(ormId, createdParts, inputParts);
    if (serialRows.length > 0) {
        await tx.FLT_ORM_Part_Serial.createMany({
            data: serialRows,
            skipDuplicates: true,
        });
    }
}

const findPrefixType = (tx) => tx.MST_GBL_GeneralCode.findFirst({
    where: {
        codeType: "DocumentType",
        codeValue: { in: ["ORM", "OnRoadMaintenance"] },
        deleted: false,
    },
});

const findStatus = (tx, codeValue, options = {}) => {
    const where = {
        codeType: "ORMStatus",
        codeValue: { equals: codeValue, mode: "insensitive" },
        deleted: false,
    };
    if (options.clientId !== undefined && options.clientId !== null) {
        where.OR = [
            { clientId: options.clientId },
            { clientId: 1000 },
            { clientId: null },
        ];
    }
    return tx.MST_GBL_GeneralCode.findFirst({
        where,
        orderBy: [
            { clientId: "desc" },
            { createdAt: "desc" },
        ],
    });
};

const resolveAddStatusId = async (tx, body) => {
    if (body.submit) {
        await statusHandlerService.validateNextStatusTransition({
            documentType: "ORM",
            currentStatus: "Draft",
            nextStatus: "Submitted",
            clientId: body.clientId,
            companyId: body.companyId,
            tx,
        });

        const submitted = await findStatus(tx, "Submitted", { clientId: body.clientId });
        if (!submitted) throw AppError.notFound("Submitted ORM status not found");
        return submitted.id;
    }

    const draft = await findStatus(tx, "Draft", { clientId: body.clientId });
    if (!draft) throw AppError.notFound("Draft ORM status not found");
    return draft.id;
};

const createTripAdvanceForOrm = async (tx, ormInput) => {
    const orm = typeof ormInput === "string"
        ? await tx.FLT_ORM_Header.findUnique({ where: { id: ormInput } })
        : ormInput;

    if (!orm) throw AppError.notFound("ORM not found");

    // Trip Advance Request is ONLY created when paidByDriver is true
    if (!orm.paidByDriver) return null;
    if (!orm.tripId) return null;

    const [vehicle, trip] = await Promise.all([
        tx.MST_FLT_Vehicle.findUnique({
            where: { id: orm.vehicleId },
            select: {
                vehicleNumber: true,
                fleetTrafficId: true,
                fleetTraffic: { select: { fleetTrafficName: true } },
                segment: { select: { codeValue: true } },
            },
        }),
        tx.OPS_PE_TRIP_HEADER.findUnique({
            where: { id: orm.tripId },
            select: {
                tripNumber: true,
                status: { select: { codeValue: true } },
                driverId: true,
                driver: { select: { id: true, code: true, name: true } },
            },
        }),
    ]);

    if (!vehicle) throw AppError.notFound("Vehicle not found for ORM");
    if (!trip) throw AppError.notFound("Trip not found for ORM");

    const [advanceType, advancePurpose] = await Promise.all([
        tx.MST_FLT_Advance_Type.findFirst({
            where: { advanceType: { codeValue: "Route Advance" } },
        }),
        tx.MST_FLT_Sub_Advance_Type.findFirst({
            where: { subAdvType: "ORM" },
        }),
    ]);

    if (!advanceType) throw AppError.notFound("'Route Advance' advance type not found");
    if (!advancePurpose) throw AppError.notFound("'ORM' advance purpose not found");

    const approvedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "TripAdvanceRequestStatus", codeValue: "Approved" },
    });

    if (!approvedStatus) throw AppError.notFound("'Approved' TripAdvanceRequestStatus not found");

    const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "Trip Advance Request", deleted: false },
    });

    if (!prefixType) throw AppError.notFound("Prefix type for Trip Advance Request not found");

    const advanceRequestNo = await CommonUtility.generatePrefixNumber({
        typeId: prefixType.id,
        branchId: orm.branchId,
        clientId: orm.clientId,
        companyId: orm.companyId,
        tx,
    });

    const rawAmount = Number(orm.paidAmount) > 0
        ? Number(orm.paidAmount)
        : (Number(orm.approvedAmount) > 0 ? Number(orm.approvedAmount) : Number(orm.approxAmount || 0));
    const amountToUse = parseFloat(Number(rawAmount || 0).toFixed(2));

    const finalDriverId = orm.driverId || trip.driverId || trip.driver?.id || null;
    let driverCode = trip.driver?.code || null;
    let driverName = orm.driverName || trip.driver?.name || null;
    if (finalDriverId && (!driverCode || finalDriverId !== trip.driver?.id)) {
        const driverRecord = await tx.MST_FLT_Driver.findUnique({
            where: { id: finalDriverId },
            select: { code: true, name: true },
        });
        if (driverRecord) {
            driverCode = driverRecord.code;
            driverName = driverName || driverRecord.name;
        }
    }

    const advanceRequest = await tx.FLT_Trip_Advance_Request.create({
        data: {
            advanceRequestNo,
            vehicleId: orm.vehicleId,
            vehicleNumber: vehicle.vehicleNumber,
            tripId: orm.tripId,
            tripNumber: trip.tripNumber,
            driverId: finalDriverId,
            driverName,
            advanceAmount: amountToUse,
            approvedAmount: amountToUse,
            advanceTypeId: advanceType.id,
            advancePurposeId: advancePurpose.id,
            statusId: approvedStatus.id,
            submit: true,
            remarks: `Auto-generated from ORM ${orm.ormNumber}`,
            clientId: orm.clientId,
            companyId: orm.companyId,
            branchId: orm.branchId || null,
            createdById: orm.createdById,
            createdBy: orm.createdBy,
            createdByRole: orm.createdByRole,
        },
    });

    // Also auto-create FLT_Trip_Expense_Request with status Approved
    const expensePrefixType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "Trip Expense Request", deleted: false },
    });
    if (!expensePrefixType) throw AppError.notFound("Prefix type for Trip Expense Request not found");

    const expenseRequestNo = await CommonUtility.generatePrefixNumber({
        typeId: expensePrefixType.id,
        branchId: orm.branchId,
        clientId: orm.clientId,
        companyId: orm.companyId,
        tx,
    });

    const expenseType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "ExpenseType", codeValue: { equals: "ORM", mode: "insensitive" }, deleted: false },
    });
    if (!expenseType) throw AppError.notFound("Expense Type 'ORM' not configured in GeneralCode");

    const expenseApprovedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "ExpenseStatus", codeValue: "Approved", deleted: false },
    });
    if (!expenseApprovedStatus) throw AppError.notFound("'Approved' ExpenseStatus not found");

    await tx.FLT_Trip_Expense_Request.create({
        data: {
            expenseRequestNo,
            tripAdvanceRequestId: advanceRequest.id,
            expenseTypeId: expenseType.id,
            expenseDate: orm.ormDate ? new Date(orm.ormDate) : new Date(),
            vehicleId: orm.vehicleId,
            vehicleNumber: vehicle.vehicleNumber,
            tripId: orm.tripId,
            tripNumber: trip.tripNumber,
            tripStatus: trip.status?.codeValue || null,
            driverId: finalDriverId,
            driverCode,
            driverName,
            fleetTrafficId: vehicle.fleetTrafficId || null,
            fleetTrafficName: vehicle.fleetTraffic?.fleetTrafficName || null,
            segment: vehicle.segment?.codeValue || null,
            expenseAmount: amountToUse,
            approvedAmount: amountToUse,
            remarks: `Auto-generated from ORM ${orm.ormNumber}`,
            expenseStatus: "Unsettled",
            statusId: expenseApprovedStatus.id,
            approvalStatus: "Approved",
            submit: true,
            clientId: orm.clientId,
            companyId: orm.companyId,
            branchId: orm.branchId || null,
            createdById: orm.createdById,
            createdBy: orm.createdBy,
            createdByRole: orm.createdByRole,
        },
    });

    return advanceRequest;
};

const createMaterialRequestForOrm = async (tx, ormInput, user = null) => {
    const orm = typeof ormInput === "string"
        ? await tx.FLT_ORM_Header.findUnique({
            where: { id: ormInput },
            include: {
                parts: {
                    include: {
                        item: {
                            select: {
                                id: true,
                                itemName: true,
                                description: true,
                                outWardUnit: true,
                                inWardUnit: true,
                                itemGroupId: true,
                                itemSubGroupId: true,
                            },
                        },
                    },
                },
                vehicle: {
                    select: {
                        id: true,
                        vehicleNumber: true,
                    },
                },
            },
        })
        : (
            ormInput?.parts && ormInput.parts.length > 0 && ormInput.parts[0]?.item
                ? ormInput
                : await tx.FLT_ORM_Header.findUnique({
                    where: { id: ormInput.id },
                    include: {
                        parts: {
                            include: {
                                item: {
                                    select: {
                                        id: true,
                                        itemName: true,
                                        description: true,
                                        outWardUnit: true,
                                        inWardUnit: true,
                                        itemGroupId: true,
                                        itemSubGroupId: true,
                                    },
                                },
                            },
                        },
                        vehicle: {
                            select: {
                                id: true,
                                vehicleNumber: true,
                            },
                        },
                    },
                })
        );

    if (!orm) throw AppError.notFound("ORM not found");

    const eligibleParts = (orm.parts || []).filter(
        (p) => Number(p.qty) > 0 && String(p.sourceType || "").trim().toUpperCase() === "STORE"
    );
    if (!eligibleParts.length) {
        return null;
    }

    // Idempotency: avoid duplicate MR creation if one already exists for this ORM
    const existingMR = await tx.INV_Material_Request.findFirst({
        where: {
            clientId: orm.clientId,
            companyId: orm.companyId,
            remarks: `Auto-generated from ORM: ${orm.ormNumber}`,
        },
    });
    if (existingMR) {
        return existingMR;
    }

    const branchId = orm.branchId || orm.hubLocationId || eligibleParts.find((p) => p.locationId)?.locationId || user?.branchId;
    if (!branchId) {
        throw AppError.badRequest("Branch is required to generate Material Request for ORM");
    }

    const storeId = eligibleParts.find((p) => p.storeId)?.storeId || null;

    const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "MaterialRequest", deleted: false },
    });

    let mrNumber;
    if (prefixType) {
        mrNumber = await CommonUtility.generatePrefixNumber({
            typeId: prefixType.id,
            branchId,
            clientId: orm.clientId,
            companyId: orm.companyId,
            tx,
        });
    } else {
        mrNumber = await CommonUtility.autoGenerateCode(
            "INV_Material_Request",
            "MR",
            "mrNumber",
            orm.clientId,
            orm.companyId,
            tx
        );
    }

    const approvedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "MaterialRequestStatus", codeValue: "Approved", deleted: false },
    });
    if (!approvedStatus) {
        throw AppError.notFound("'Approved' MaterialRequestStatus not found");
    }

    const defaultStockStatus = await tx.MST_GBL_Stock_Status.findFirst({
        where: {
            OR: [
                { status: { equals: "Available", mode: "insensitive" } },
                { code: { equals: "AVL", mode: "insensitive" } },
            ],
            deleted: false,
        },
    });

    const defaultInventoryStatus = await tx.MST_GBL_Inventory_Status.findFirst({
        where: {
            OR: [
                { status: { equals: "New", mode: "insensitive" } },
                { code: { equals: "NEW", mode: "insensitive" } },
            ],
            deleted: false,
        },
    });

    const totalRequestedQty = eligibleParts.reduce((sum, p) => sum + (Number(p.qty) || 0), 0);
    const totalApprovedQty = totalRequestedQty;

    const createdMR = await tx.INV_Material_Request.create({
        data: {
            mrNumber,
            mrDate: new Date(),
            requestType: "ORM",
            ormId: orm.id,
            vehicleId: orm.vehicleId,
            driverId: orm.driverId || null,
            storeId,
            branchId,
            statusId: approvedStatus.id,
            submit: true,
            totalRequestedQty,
            totalApprovedQty,
            totalIssuedQty: 0,
            totalConsumedQty: 0,
            totalReturnedQty: 0,
            remarks: `Auto-generated from ORM: ${orm.ormNumber}`,
            clientId: orm.clientId,
            companyId: orm.companyId,
            createdById: user?.id ? String(user.id) : (orm.createdById || "system"),
            createdBy: user?.name || user?.userName || (orm.createdBy || "system"),
            createdByRole: user?.role || user?.roleName || (orm.createdByRole || "SYSTEM"),
        },
    });

    for (const part of eligibleParts) {
        const qty = Number(part.qty) || 0;
        const itemGroupId = part.itemGroupId || part.item?.itemGroupId;
        let itemSubGroupId = part.itemSubGroupId || part.item?.itemSubGroupId;

        if (!itemSubGroupId && itemGroupId) {
            const defaultSubGroup = await tx.MST_INV_Item_Sub_Group.findFirst({
                where: { itemGroupId, deleted: false },
                select: { id: true },
            });
            if (defaultSubGroup) itemSubGroupId = defaultSubGroup.id;
        }

        const stockStatusId = part.stockStatusId || defaultStockStatus?.id;
        if (!stockStatusId) {
            throw AppError.notFound("Stock status 'Available' not found for Material Request item");
        }

        const inventoryStatusId = part.inventoryStatusId || defaultInventoryStatus?.id;
        if (!inventoryStatusId) {
            throw AppError.notFound("Inventory status 'New' not found for Material Request item");
        }

        const uom = part.item?.outWardUnit || part.item?.inWardUnit || "NOS";
        const unitRate = Number(part.unitRate) || 0;

        let detail = await tx.INV_Material_Request_Detail.findFirst({
            where: {
                materialRequestId: createdMR.id,
                itemId: part.itemId,
                itemSubGroupId: itemSubGroupId,
            },
        });

        if (detail) {
            await tx.INV_Material_Request_Detail.update({
                where: { id: detail.id },
                data: {
                    requestedQty: (Number(detail.requestedQty) || 0) + qty,
                    approvedQty: (Number(detail.approvedQty) || 0) + qty,
                    balanceQty: (Number(detail.balanceQty) || 0) + qty,
                    totalAmount: (Number(detail.totalAmount) || 0) + (unitRate * qty),
                },
            });
        } else {
            await tx.INV_Material_Request_Detail.create({
                data: {
                    materialRequestId: createdMR.id,
                    ormPartId: part.id,
                    itemId: part.itemId,
                    itemName: part.item?.itemName || null,
                    itemDescription: part.item?.description || null,
                    itemGroupId,
                    itemSubGroupId,
                    requestedQty: qty,
                    approvedQty: qty,
                    issuedQty: 0,
                    consumedQty: 0,
                    returnedQty: 0,
                    balanceQty: qty,
                    isIssued: false,
                    totalAmount: unitRate * qty,
                    stockStatusId,
                    inventoryStatusId,
                    uom,
                    remarks: part.remarks || null,
                },
            });
        }
    }

    await mrService.createMRIssueRecords(tx, createdMR.id);

    return createdMR;
};

const addOrm = async (body, documentsMeta = [], files = []) => {
    try {
        const { parts = [], ...header } = body;
        const normalizedHeader = normalizeOrmHeaderAliases(header);

        // Upload files BEFORE the transaction to avoid ENOENT on Prisma retry
        const documentData = documentsMeta.length && files.length
            ? await CommonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                normalizedHeader,
                "ORM"
            )
            : null;
        const attachmentsCreate = documentData?.attachments?.create?.length
            ? documentData
            : {};

        return await prisma.$transaction(async (tx) => {
            const prefixType = await findPrefixType(tx);
            if (!prefixType) throw AppError.notFound("Prefix type for ORM not found");

            const ormNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: normalizedHeader.branchId,
                clientId: normalizedHeader.clientId,
                companyId: normalizedHeader.companyId,
                tx,
            });

            const statusId = await resolveAddStatusId(tx, body);

            const created = await tx.FLT_ORM_Header.create({
                data: {
                    ...pickFields(normalizedHeader, HEADER_FIELDS),
                    ormNumber,
                    statusId,
                    ...attachmentsCreate,
                    parts: {
                        create: parts.map((part, index) => buildPartCreate({ lineNo: index + 1, ...part })),
                    },
                },
                include: {
                    parts: true,
                },
            });

            if (parts.length > 0) {
                await insertOrmSerials(tx, created.id, created.parts, parts);
            }

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "ORM",
                    documentDate: new Date(),
                    amount: normalizedHeader.approxAmount || 0,
                    documentId: created.id,
                    clientId: normalizedHeader.clientId,
                    createdById: normalizedHeader.createdById,
                    createdByRole: normalizedHeader.createdByRole,
                    companyId: normalizedHeader.companyId,
                    branchId: normalizedHeader.branchId,
                    tx,
                });
            }

            const fullOrm = await tx.FLT_ORM_Header.findUnique({
                where: { id: created.id },
                include: {
                    paidToVendor: {
                        select: {
                            id: true,
                            name: true,
                            code: true,
                        },
                    },
                    parts: {
                        include: {
                            ormPartSerials: true,
                            item: true,
                            itemGroup: true,
                            itemSubGroup: true,
                            store: true,
                            vendor: true,
                            location: true,
                            inventoryStatus: true,
                            stockStatus: true,
                            status: true,
                        },
                    },
                    attachments: true,
                },
            });

            return {
                message: "ORM added successfully",
                data: {
                    orm: fullOrm || created,
                    approvalLevels: approvalFlow,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "addOrm");
    }
};

const updateOrm = async (id, body, documentsMeta = [], files = []) => {
    try {
        // Fetch existing record for upload context and status check before the transaction
        const existingForUpload = await prisma.FLT_ORM_Header.findFirst({
            where: { id },
            select: {
                createdBy: true,
                createdByRole: true,
                createdById: true,
                clientId: true,
                companyId: true,
                status: { select: { codeValue: true } },
            },
        });
        if (!existingForUpload) throw AppError.notFound("ORM not found");

        const existingStatusCode = existingForUpload.status?.codeValue?.toLowerCase();
        if (existingStatusCode === "complete" || existingStatusCode === "completed") {
            throw AppError.badRequest("ORM is completed. No further changes are allowed.");
        }

        const { parts, ...header } = body;
        const normalizedHeader = normalizeOrmHeaderAliases(header);

        // Upload files BEFORE the transaction to avoid ENOENT on Prisma retry
        const documentData = documentsMeta.length && files.length
            ? await CommonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                {
                    ...normalizedHeader,
                    createdBy: existingForUpload?.createdBy,
                    createdByRole: existingForUpload?.createdByRole,
                    createdById: existingForUpload?.createdById,
                    clientId: body.clientId || existingForUpload?.clientId,
                    companyId: body.companyId || existingForUpload?.companyId,
                },
                "ORM"
            )
            : null;
        const attachmentsCreate = documentData?.attachments?.create?.length
            ? documentData
            : {};

        return await prisma.$transaction(async (tx) => {
            const existing = await tx.FLT_ORM_Header.findFirst({
                where: { id },
                include: { attachments: true, parts: true, status: true },
            });
            if (!existing) throw AppError.notFound("ORM not found");

            const currentStatusCode = existing.status?.codeValue?.toLowerCase();
            if (currentStatusCode === "complete" || currentStatusCode === "completed") {
                throw AppError.badRequest("ORM is completed. No further changes are allowed.");
            }

            if (body.clientId !== undefined && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this ORM");
            }

            let finalStatus = existing.statusId;

            if (existing.submit) {
                normalizedHeader.submit = true;
            }

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "ORM",
                    currentStatus: existing.statusId,
                    nextStatus: "Submitted",
                    clientId: existing.clientId,
                    companyId: existing.companyId,
                    tx,
                });

                const submitted = await findStatus(tx, "Submitted", { clientId: existing.clientId });
                if (!submitted) throw AppError.notFound("Submitted ORM status not found");
                finalStatus = submitted.id;
                normalizedHeader.submit = true;
            } else if (body.statusId) {
                finalStatus = await CommonUtility.getFinalStatusId(
                    tx,
                    existing.statusId,
                    body.submit,
                    body.statusId,
                    { allowedUpdateInApproval: true, codeType: "ORMStatus" },
                );

                if (finalStatus && finalStatus !== existing.statusId) {
                    await statusHandlerService.validateNextStatusTransition({
                        documentType: "ORM",
                        currentStatus: existing.statusId,
                        nextStatus: finalStatus,
                        clientId: existing.clientId,
                        companyId: existing.companyId,
                        tx,
                    });
                }
            }
            
            const data = {
                ...pickFields(normalizedHeader, HEADER_FIELDS),
                statusId: finalStatus,
                updateAt: new Date(),
                ...attachmentsCreate,         
            };

            if (Array.isArray(parts)) {
                await tx.FLT_ORM_Part_Serial.deleteMany({ where: { ormId: id } });
                await tx.FLT_ORM_Part.deleteMany({ where: { ormId: id } });
                data.parts = {
                    create: parts.map((part, index) => buildPartCreate(
                        { lineNo: index + 1, ...part }
                    )),
                };
            }

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "ORM",
                    documentDate: new Date(),
                    amount: normalizedHeader.approxAmount || existing.approxAmount || 0,
                    documentId: id,
                    clientId: existing.clientId,
                    createdById: existing.createdById,
                    createdByRole: existing.createdByRole,
                    companyId: existing.companyId,
                    branchId: existing.branchId,
                    tx,
                });
            }

            const updated = await tx.FLT_ORM_Header.update({
                where: { id },
                data,
                include: {
                    parts: true,
                },
            });

            if (Array.isArray(parts) && parts.length > 0) {
                await insertOrmSerials(tx, id, updated.parts, parts);
            }

            const fullOrm = await tx.FLT_ORM_Header.findUnique({
                where: { id },
                include: {
                    paidToVendor: {
                        select: {
                            id: true,
                            name: true,
                            code: true,
                        },
                    },
                    parts: {
                        include: {
                            ormPartSerials: true,
                            item: true,
                            itemGroup: true,
                            itemSubGroup: true,
                            store: true,
                            vendor: true,
                            location: true,
                            inventoryStatus: true,
                            stockStatus: true,
                            status: true,
                        },
                    },
                    attachments: true,
                },
            });

            return {
                message: "ORM updated successfully",
                data: {
                    orm: fullOrm || updated,
                    approvalLevels: approvalFlow,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "updateOrm");
    }
};

const verifyOrm = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.FLT_ORM_Header.findFirst({
                where: { id },
                include: { attachments: true, parts: true, status: true },
            });
            if (!existing) throw AppError.notFound("ORM not found");

            const currentStatusCode = existing.status?.codeValue?.toLowerCase();
            if (currentStatusCode === "complete" || currentStatusCode === "completed") {
                throw AppError.badRequest("ORM is completed. No further changes are allowed.");
            }

            if (body.clientId !== undefined && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to verify this ORM");
            }

            // Resolve "Verified" status
            const settledStatus = await findStatus(tx, "Settled", { clientId: existing.clientId });
            if (!settledStatus) throw AppError.notFound("Settled ORM status not found");

            // Validate transition: current → Verified
            await statusHandlerService.validateNextStatusTransition({
                documentType: "ORM",
                currentStatus: existing.statusId,
                nextStatus: settledStatus.id,
                clientId: existing.clientId,
                companyId: existing.companyId,
                tx,
            });

            const now = new Date();

            const updated = await tx.FLT_ORM_Header.update({
                where: { id },
                data: {
                    statusId: settledStatus.id,
                    verifiedDate: now,
                    verificationRemarks: body.verificationRemarks ?? existing.verificationRemarks,
                    verifiedById: body.verifiedById,
                    verifiedBy: body.verifiedBy,
                    updateBy: body.updateBy,
                    updateAt: now,
                },
            });

            return {
                message: "ORM verified successfully",
                data: { orm: updated },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "verifyOrm");
    }
};

const completeOrm = async (id, body = {}) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.FLT_ORM_Header.findFirst({
                where: { id },
                include: { status: true },
            });
            if (!existing) throw AppError.notFound("ORM not found");

            if (body.clientId !== undefined && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to complete this ORM");
            }

            const currentStatusCode = existing.status?.codeValue?.toLowerCase();
            if (currentStatusCode === "complete" || currentStatusCode === "completed") {
                throw AppError.badRequest("ORM is already marked as Complete");
            }

            // Quick code se Complete status fetch karo, fallback mat lagao
            const completeStatus = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: "ORMStatus",
                    codeValue: { equals: "Complete", mode: "insensitive" },
                    deleted: false,
                },
            });

            if (!completeStatus) {
                throw AppError.notFound("Complete ORM status not found in Quick Codes");
            }

            const now = new Date();
            const remarks = body.remarks || body.remark || body.completedRemarks || null;

            const updated = await tx.FLT_ORM_Header.update({
                where: { id },
                data: {
                    statusId: completeStatus.id,
                    updateBy: body.updateBy,
                    updateAt: now,
                    ...(remarks ? { remark: remarks } : {}),
                },
                include: {
                    status: true,
                    vehicle: true,
                    driver: true,
                    parts: true,
                    attachments: true,
                },
            });

            return {
                message: "ORM marked as Complete successfully",
                data: { orm: updated },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "completeOrm");
    }
};

const updateOrmRemark = async (ormId, remark, userContext = {}, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const orm = await tx.FLT_ORM_Header.findUnique({
                where: { id: ormId },
            });

            if (!orm) {
                throw AppError.notFound("ORM record not found");
            }

            let historyAttachmentsCreate;
            if (documentsMeta.length && files.length) {
                const documentData = await CommonUtility.uploadDocuments(
                    documentsMeta,
                    renameFilesWithMeta(files, documentsMeta),
                    {
                        createdBy: userContext.createdBy,
                        createdByRole: userContext.createdByRole,
                        createdById: userContext.createdById,
                        clientId: userContext.clientId || orm.clientId,
                        companyId: userContext.companyId || orm.companyId,
                        branchId: userContext.branchId || orm.branchId,
                    },
                    "ORM"
                );
                if (documentData?.attachments?.create?.length) {
                    const docsWithOrmId = documentData.attachments.create.map((doc) => ({
                        ...doc,
                        onRoadMaintenanceId: ormId,
                    }));
                    historyAttachmentsCreate = { attachments: { create: docsWithOrmId } };
                }
            }

            const previousRemark = orm.remark || null;

            const remarkHistory = await tx.FLT_ORM_Remark_History.create({
                data: {
                    ormId,
                    remark,
                    previousRemark,
                    createdById: userContext.createdById ? String(userContext.createdById) : null,
                    createdBy: userContext.createdBy || null,
                    createdByRole: userContext.createdByRole || null,
                    clientId: userContext.clientId || orm.clientId,
                    companyId: userContext.companyId || orm.companyId,
                    branchId: userContext.branchId || orm.branchId || null,
                    ...(historyAttachmentsCreate || {}),
                },
                include: {
                    attachments: true,
                },
            });

            const updatedOrm = await tx.FLT_ORM_Header.update({
                where: { id: ormId },
                data: {
                    remark,
                    updateBy: userContext.createdBy || null,
                    updateAt: new Date(),
                },
                include: {
                    attachments: true,
                },
            });

            if (remarkHistory.attachments && Array.isArray(remarkHistory.attachments)) {
                remarkHistory.attachments = await mapAttachmentsWithSignedUrl(remarkHistory.attachments);
            }

            if (updatedOrm.attachments && Array.isArray(updatedOrm.attachments)) {
                updatedOrm.attachments = await mapAttachmentsWithSignedUrl(updatedOrm.attachments);
            }

            return {
                message: "ORM remark updated successfully",
                data: {
                    orm: updatedOrm,
                    remarkHistory,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "updateOrmRemark");
    }
};

const getOrmRemarkHistory = async (ormId) => {
    try {
        const history = await prisma.FLT_ORM_Remark_History.findMany({
            where: { ormId },
            include: {
                attachments: true,
            },
            orderBy: { createdAt: "desc" },
        });

        const historyWithSignedUrls = await Promise.all(
            history.map(async (item) => {
                if (item.attachments && Array.isArray(item.attachments)) {
                    item.attachments = await mapAttachmentsWithSignedUrl(item.attachments);
                }
                return item;
            })
        );

        return {
            message: "ORM remark history fetched successfully",
            data: historyWithSignedUrls,
        };
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "getOrmRemarkHistory");
    }
};

const buildOrmTypeSummary = async (where = {}) => {
    try {
        const summary = await statusSummaryHelper.buildStatusSummary({
            model: "FLT_ORM_Header",
            statusField: "ormTypeId",
            statusRelations: ["ormType"],
            where,
            moduleName: "OnRoadMaintenance",
        });

        const byType = summary.byStatus.map((item) => ({
            typeId: item.statusId,
            typeName: item.statusName,
            typeCode: item.statusCode,
            count: item.count,
        }));

        return {
            total: summary.total,
            byType,
        };
    } catch (err) {
        throw commonErrorHandler(err, "OnRoadMaintenance", "buildOrmTypeSummary");
    }
};

const buildOrmTrendSummary = async ({
    where = {},
    period = 'WEEKLY',
    date,
    view = 'DAY_WISE',
    dateField = 'createdAt',
    typeField = 'ormTypeId',
    typeCodeType = 'OrmType',
} = {}) => {
    return trendSummaryHelper.buildTrendSummary({
        model: 'FLT_ORM_Header',
        dateField,
        typeField,
        typeCodeType,
        period,
        date,
        view,
        where,
        moduleName: 'OnRoadMaintenance',
    });
};

module.exports = {
    addOrm,
    updateOrm,
    verifyOrm,
    completeOrm,
    createTripAdvanceForOrm,
    createMaterialRequestForOrm,
    updateOrmRemark,
    getOrmRemarkHistory,
    buildOrmTypeSummary,
    buildOrmTrendSummary,
};
