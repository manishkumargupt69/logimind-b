const vehicleService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const AppError = require('../../../../shared/errors/AppError');
const tableSettingMap = require('../../../../shared/reporting/tableSettingMap');
const { prepareVehicleBusinessPayload } = require('./vehicle.businessValidator');
const {
    fetchRequiredStockStatuses,
    fetchRequiredInventoryStatuses,
} = require("../../../operation/inventory/inventoryCommonHelper");
const { getModelFieldNames } = require("../../../../shared/helpers/dmmfHelper");
const {
    createInitialDailyKmEntry,
    syncVehicleInitialKmUpdate,
    upsertVehicleWorkItemsAgainstJobSheet,
} = require("./vehicleKmSync.helper");

const VEHICLE_LEDGER_INPUT_FIELDS = [
    "accountHeadId",
    "accountGroupId",
    "accountSubGroupId",
    "ledgerBranchId",
    "branchId",
    "accountLedgerName",
    "tallyAccountName",
];

function normalizeTyresPayload(body) {
    if (Array.isArray(body.currentTyres) && !Array.isArray(body.tyres)) {
        body.tyres = body.currentTyres;
    }
    delete body.currentTyres;
}

async function stripVehicleOnlyFields(body) {
    delete body.documentsMeta;
    delete body.files;
    delete body.tyres;
    delete body.currentTyres;
    delete body.workItems;
    delete body.workItemsAgainstJobSheet;

    const relationFields = [
        "vehicleType",
        "fleetTraffic",
        "controllingLocation",
        "make",
        "model",
        "segment",
        "emissionStandard",
        "dealerType",
        "vendor",
        "dealerName",
        "vehicleStatus",
        "company",
        "accountLedger",
    ];
    relationFields.forEach((field) => {
        if (typeof body[field] === "string") {
            delete body[field];
        }
    });

    const validFields = new Set(await getModelFieldNames("MST_FLT_Vehicle"));
    Object.keys(body).forEach((key) => {
        if (!validFields.has(key)) {
            delete body[key];
        }
    });
}

const isUuid = (val) => typeof val === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);


async function resolveWheelPositions(tx) {
    const codes = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            codeType: 'TyreWheelPosition',
            deleted: false,
        },
        select: { id: true, codeValue: true, description: true }
    });

    const map = new Map();
    for (const c of codes) {
        map.set(c.id, c);
        if (c.codeValue) map.set(c.codeValue.toLowerCase(), c);
        if (c.description) map.set(c.description.toLowerCase(), c);
    }
    return map;
}

async function resolveChassisRemarks(tx, body = {}, existingVehicle = {}) {
    const vehMakeId = body.makeId || existingVehicle.makeId || (isUuid(body.make) ? body.make : null) || (isUuid(existingVehicle.make) ? existingVehicle.make : null);
    const vehModelId = body.modelId || existingVehicle.modelId || (isUuid(body.model) ? body.model : null) || (isUuid(existingVehicle.model) ? existingVehicle.model : null);

    let vehMakeName = (!isUuid(body.make) && body.make) || (!isUuid(existingVehicle.make) && existingVehicle.make) || '';
    let vehModelName = (!isUuid(body.model) && body.model) || (!isUuid(existingVehicle.model) && existingVehicle.model) || '';

    if (vehMakeId && !vehMakeName) {
        const oem = await tx.MST_FLT_Oem.findUnique({
            where: { id: vehMakeId },
            select: { name: true },
        });
        if (oem?.name) vehMakeName = oem.name;
    }

    if (vehModelId && !vehModelName) {
        const pm = await tx.MST_FLT_Product_Model.findUnique({
            where: { id: vehModelId },
            select: { modelName: true },
        });
        if (pm?.modelName) vehModelName = pm.modelName;
    }

    const vehNumber = body.vehicleNumber || existingVehicle.vehicleNumber || '';
    let vehicleDesc = '';
    if (vehMakeName && vehModelName) {
        vehicleDesc = `${vehMakeName} and ${vehModelName}`;
    } else if (vehMakeName) {
        vehicleDesc = `${vehMakeName}`;
    } else if (vehModelName) {
        vehicleDesc = `${vehModelName}`;
    }

    return [
        `Chassis Tyre – ${vehNumber}`,
        vehicleDesc ? vehicleDesc : null
    ].filter(Boolean).join(', ');
}

async function resolveTyreRows({
    tx,
    tyresPayload,
    body,
    vehicleId,
    repairableItemTypeId,
    issuedStockStatusId,
    newInvStatusId,
    existingVehicle = {}
}) {
    const itemIds = Array.from(new Set(
        tyresPayload.map(t => t.tyreItemId || t.tyreItem).filter(Boolean)
    ));
    const makeIds = Array.from(new Set(
        tyresPayload.flatMap(t => [
            t.makeId,
            isUuid(t.make) ? t.make : null,
        ]).filter(Boolean)
    ));
    const modelIds = Array.from(new Set(
        tyresPayload.flatMap(t => [
            t.modelId,
            isUuid(t.model) ? t.model : null,
        ]).filter(Boolean)
    ));

    const clientId = body.clientId || existingVehicle.clientId;
    const companyId = body.companyId || existingVehicle.companyId;

    const [items, oems, productModels, wheelPosMap, chassisRemarks] = await Promise.all([
        itemIds.length ? tx.MST_INV_Item.findMany({
            where: { id: { in: itemIds }, deleted: false },
            include: { make: true, model: true },
        }) : [],
        makeIds.length ? tx.MST_FLT_Oem.findMany({
            where: { id: { in: makeIds }, deleted: false },
            select: { id: true, name: true },
        }) : [],
        modelIds.length ? tx.MST_FLT_Product_Model.findMany({
            where: { id: { in: modelIds }, deleted: false },
            include: { make: true },
        }) : [],
        resolveWheelPositions(tx),
        resolveChassisRemarks(tx, body, existingVehicle),
    ]);

    const itemMap = new Map();
    items.forEach(i => itemMap.set(i.id, i));

    const oemMap = new Map();
    oems.forEach(o => oemMap.set(o.id, o.name));

    const productModelMap = new Map();
    productModels.forEach(m => productModelMap.set(m.id, m));

    const rawPurchaseDate = body.purchaseDate || existingVehicle.purchaseDate;
    if (!rawPurchaseDate) {
        throw AppError.badRequest("purchaseDate is required when tyres are provided");
    }
    const tyreIssueDate = new Date(rawPurchaseDate);
    if (isNaN(tyreIssueDate.getTime())) {
        throw AppError.badRequest("Invalid purchaseDate provided");
    }

    return tyresPayload.map((tyre) => {
        const cost = tyre.currentCost ?? tyre.purchaseCost ?? body.currentCost ?? body.purchaseCost ?? null;
        const itemId = tyre.tyreItemId || tyre.tyreItem || null;
        
        const rawWheelPos = tyre.wheelPositionId || tyre.wheelPosition || tyre.position || null;
        let wheelPosId = isUuid(rawWheelPos) ? rawWheelPos : null;
        if (!wheelPosId && typeof rawWheelPos === 'string' && wheelPosMap.get(rawWheelPos.toLowerCase())) {
            wheelPosId = wheelPosMap.get(rawWheelPos.toLowerCase()).id;
        }

        const itemData = itemMap.get(itemId);

        const tyreMakeId = tyre.makeId || (isUuid(tyre.make) ? tyre.make : null) || itemData?.makeId || itemData?.make?.id || null;
        const tyreModelId = tyre.modelId || (isUuid(tyre.model) ? tyre.model : null) || itemData?.modelId || itemData?.model?.id || null;
        const pm = tyreModelId ? productModelMap.get(tyreModelId) : null;

        const make = (!isUuid(tyre.make) && tyre.make)
            || tyre.makeName
            || (tyreMakeId ? oemMap.get(tyreMakeId) : null)
            || itemData?.make?.name
            || pm?.make?.name;

        if (!make || typeof make !== 'string' || !make.trim()) {
            throw AppError.badRequest(
                `Make is required for tyre '${tyre.tyreNumber || 'unnamed'}'. Please provide tyre make or select a valid tyre item with make.`
            );
        }

        const model = (!isUuid(tyre.model) && tyre.model)
            || tyre.modelName
            || pm?.modelName
            || itemData?.model?.modelName
            || itemData?.partModel;

        if (!model || typeof model !== 'string' || !model.trim()) {
            throw AppError.badRequest(
                `Model is required for tyre '${tyre.tyreNumber || 'unnamed'}'. Please provide tyre model or select a valid tyre item with model.`
            );
        }

        const size = tyre.size
            || itemData?.model?.size
            || pm?.size
            || 'Standard';

        const rawDepth = tyre.initialDepth
            ?? tyre.currentDepth
            ?? tyre.nsd
            ?? itemData?.model?.nsd
            ?? pm?.nsd
            ?? body.initialDepth
            ?? body.currentDepth
            ?? 10;

        const currentDepth = (rawDepth !== undefined && rawDepth !== null && rawDepth !== '') ? Number(rawDepth) : 10;
        const initialDepth = (tyre.initialDepth !== undefined && tyre.initialDepth !== null && tyre.initialDepth !== '')
            ? Number(tyre.initialDepth)
            : currentDepth;

        const isStepney = tyre.stepney !== undefined && tyre.stepney !== null
            ? (tyre.stepney === true || tyre.stepney === 'true')
            : (tyre.position === 0);

        // Initial KMs, Total KMs and Current KMs
        const rawInitKm = tyre.initialKm ?? tyre.initialKms ?? tyre.kms ?? body.initialKm ?? existingVehicle.initialKm ?? 0;
        const tyreInitKm = Number(rawInitKm) || 0;

        return {
            tyreNumber:        tyre.tyreNumber,
            tyreItemId:        itemId,
            tyreTypeId:        tyre.tyreTypeId || repairableItemTypeId,
            make,
            model,
            size,
            currentDepth,
            initialDepth,
            purchaseDate:      tyreIssueDate,
            initialKm:         tyreInitKm,
            initialKmDate:     tyre.initialKmDate || body.initialKmDate || tyreIssueDate,
            purchaseBillNo:    tyre.purchaseBillNo  || null,
            purchaseCost:      cost !== null ? Number(cost) : null,
            currentCost:       cost !== null ? Number(cost) : null,
            vendorId:          tyre.vendorId           || tyre.dealerNameId || body.dealerNameId || existingVehicle.dealerNameId || null,
            oemVehicleId:      vehicleId,
            currentVehicleId:  vehicleId,
            currentLocationId: body.controllingLocationId || existingVehicle.controllingLocationId || null,
            currentStoreId:    body.controllingStoreId    || null,
            wheelPositionId:   wheelPosId,
            totalKms:          tyreInitKm,
            currentKms:        tyreInitKm,
            tyreDate:          tyre.tyreDate || null,
            life:              0,
            stepney:           isStepney,
            remarks:           chassisRemarks,
            stockStatusId:     issuedStockStatusId,
            inventoryStatusId: newInvStatusId,
            companyId:         body.companyId || existingVehicle.companyId,
            clientId:          body.clientId || existingVehicle.clientId,
            createdByRole:     body.createdByRole || existingVehicle.createdByRole,
            createdById:       body.createdById || existingVehicle.createdById,
            createdBy:         body.createdBy || existingVehicle.createdBy,
        };
    });
}

function mapVehicleDocuments(documents = [], body = {}) {
    const parseDate = (val) => {
        if (!val) return null;
        const d = new Date(val);
        return isNaN(d.getTime()) ? null : d;
    };

    return {
        create: documents.map((item) => ({
            moduleName: item.moduleName || "Vehicle",
            documentType: item.documentType || item.docType,
            documentNumber: item.documentNumber || item.docNumber,
            description: item.description,
            attachmentUrl: item.attachmentUrl,
            issueDate: parseDate(item.issueDate || item.validFrom),
            expiryDate: parseDate(item.expiryDate || item.validUpto),
            clientId: item.clientId || body.clientId,
            createdByRole: item.createdByRole || body.createdByRole,
            createdById: item.createdById || body.createdById,
            createdBy: item.createdBy || body.createdBy,
        })),
    };
}

async function applyUploadedDocuments(body, documentsMeta, files, context = {}) {
    if (!Array.isArray(documentsMeta) || !documentsMeta.length || !Array.isArray(files) || !files.length) {
        return;
    }

    const renamedFiles = files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) throw AppError.badRequest(`Missing uniqueId for file at index ${index}`);
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });

    const documentData = await commonUtility.uploadDocuments(documentsMeta, renamedFiles, {
        ...body,
        ...context,
    }, "Vehicle");

    if (documentData?.attachments) {
        if (Array.isArray(body.documents)) {
            body.documents = [...body.documents, ...(documentData.attachments.create || [])];
        } else {
            body.documents = documentData.attachments;
        }
    }
}

function applyDefaultOwnershipHistory(body) {
    if (Array.isArray(body.ownershipHistories)) {
        return;
    }

    body.ownershipHistories = [{
        ownerName: body.ownerName,
        ownershipStartDate: body.purchaseDate || body.registrationDate || new Date(),
        ownershipEndDate: null,
    }];
}

function ensureNoDuplicateWheelPositions(tyresPayload) {
    const duplicate = new Map();

    for (const tyre of tyresPayload) {
        const wheelPosId = tyre.wheelPositionId || tyre.wheelPosition || null;

        if (!wheelPosId) continue;

        if (duplicate.has(wheelPosId)) {
            throw AppError.badRequest(
                `Duplicate wheel position: tyre '${tyre.tyreNumber}' and '${duplicate.get(wheelPosId)}' have the same wheel position '${wheelPosId}'`
            );
        }
        duplicate.set(wheelPosId, tyre.tyreNumber);
    }
}

async function applyDefaultVehicleLedger(tx, body) {
    const ledgerName = String(body.ledgerAccountNumber || body.vehicleNumber || "").trim();

    if (!ledgerName) {
        throw AppError.badRequest("vehicleNumber is required to create vehicle ledger");
    }

    const documentType = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DocumentType", codeValue: "Vehicle", 
            OR: [
                { clientId: body.clientId },
                { clientId: 1000 },
            ],
            deleted: false,
        },
        orderBy: {
            clientId: "desc", 
        },
        select: { id: true },
    });

    if (!documentType) {
        throw AppError.badRequest("Document type 'Vehicle' is required to create vehicle ledger");
    }

    const ledgerConfig = await tx.MST_ACT_Ledger_Configuration.findFirst({
        where: {
            documentTypeId: documentType.id,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
        select: {
            accountHeadId: true,
            accountGroupId: true,
            accountSubGroupId: true,
        },
    });

    if (!ledgerConfig) {
        throw AppError.notFound(
            "Ledger configuration not found for the given document type. Please configure it first."
        );
    }

    const ledger = await tx.MST_ACT_AccountMaster.create({
        data: {
            accountHeadId:    ledgerConfig.accountHeadId,
            accountGroupId:   ledgerConfig.accountGroupId,
            accountSubGroupId: ledgerConfig.accountSubGroupId,
            branchId:         body.controllingLocationId,
            companyId:        body.companyId,
            accountName:      ledgerName,
            accountLedgerName: ledgerName,
            tallyAccountName: ledgerName,
            clientId:         body.clientId,
            createdByRole:    body.createdByRole,
            createdById:      body.createdById,
            createdBy:        body.createdBy,
        },
    });

    body.accountLedgerId = ledger.id;
    body.ledgerAccountNumber = ledger.accountName;
}

async function createVehicleAuditLog(tx, id, oldData, newData, user = {}) {
    if (!oldData || !newData) return;

    const logs = [];
    const table = 'MST_FLT_Vehicle';
    const tableName = tableSettingMap[table] || table;

    const config = await tx.CFG_Audit_Log_Config.findFirst({
        where: { tableName }
    });

    let configuredFields = null;
    if (config?.logFields && Array.isArray(config.logFields)) {
        configuredFields = config.logFields.map((f) => f.field);
    }

    const getNested = (obj, path) => path.split('.').reduce((acc, key) => acc?.[key], obj);

    if (configuredFields?.length) {
        for (const field of configuredFields) {
            const oldValue = getNested(oldData, field);
            const newValue = getNested(newData, field);

            if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
                logs.push({
                    moduleName: table,
                    screenName: table,
                    changeSource: 'API',
                    recordId: id,
                    fieldName: field,
                    oldValue,
                    newValue,
                    changedBy: user?.name || 'System',
                    clientId: user?.clientId || null,
                    changedAt: new Date(),
                    createdByRole: user?.role,
                    createdById: user?.id,
                });
            }
        }
    } else {
        for (const key of Object.keys(newData)) {
            const oldValue = oldData[key];
            const newValue = newData[key];

            if (Array.isArray(newValue) && Array.isArray(oldValue)) {
                newValue.forEach((item, index) => {
                    const oldItem = oldValue[index] || {};
                    Object.keys(item).forEach((field) => {
                        if (item[field] !== oldItem[field]) {
                            logs.push({
                                moduleName: table,
                                screenName: table,
                                changeSource: 'API',
                                recordId: id,
                                fieldName: field,
                                oldValue: oldItem[field],
                                newValue: item[field],
                                changedBy: user?.name || 'System',
                                clientId: user?.clientId || null,
                                changedAt: new Date(),
                                createdByRole: user?.role,
                                createdById: user?.id,
                            });
                        }
                    });
                });
            } else if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
                logs.push({
                    moduleName: table,
                    screenName: table,
                    changeSource: 'API',
                    recordId: id,
                    fieldName: key,
                    oldValue,
                    newValue,
                    changedBy: user?.name || 'System',
                    clientId: user?.clientId || null,
                    changedAt: new Date(),
                    createdByRole: user?.role,
                    createdById: user?.id,
                });
            }
        }
    }

    if (logs.length > 0) {
        await tx.SU_Audit_Log.createMany({ data: logs });
    }
}

async function syncChassisTyresPurchaseDate(tx, vehicleId, newPurchaseDate, updatedBy) {
    if (!newPurchaseDate || isNaN(newPurchaseDate.getTime())) return;

    const chassisTyres = await tx.MST_FLT_Tyre_Master.findMany({
        where: {
            oemVehicleId: vehicleId,
            deleted: false,
        },
        select: { id: true, tyreNumber: true }
    });

    if (!chassisTyres.length) return;

    // 1. Update purchaseDate on MST_FLT_Tyre_Master for all active chassis tyres
    await tx.MST_FLT_Tyre_Master.updateMany({
        where: {
            id: { in: chassisTyres.map((t) => t.id) },
        },
        data: {
            purchaseDate: newPurchaseDate,
            updateBy: updatedBy,
            updateAt: new Date(),
        }
    });

    // 2. Update issueDate on initial history record for each chassis tyre
    await Promise.all(
        chassisTyres.map(async (tyre) => {
            const initialHistory = await tx.MST_FLT_Tyre_History.findFirst({
                where: {
                    tyreId: tyre.id,
                    vehicleId: vehicleId,
                },
                orderBy: { createdAt: "asc" },
                select: { id: true }
            });

            if (initialHistory) {
                await tx.MST_FLT_Tyre_History.update({
                    where: { id: initialHistory.id },
                    data: {
                        issueDate: newPurchaseDate,
                    }
                });
            }
        })
    );
}

vehicleService.addVehicle = async (body, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            normalizeTyresPayload(body);

            const { payload } = await prepareVehicleBusinessPayload(body, {
                clientId: body.clientId,
                companyId: body.companyId,
                createdById: body.createdById
            }, tx, {
                applyCreateDefaults: true
            });
            Object.assign(body, payload);

            applyDefaultOwnershipHistory(body);
            await applyUploadedDocuments(body, documentsMeta, files);

            if (Array.isArray(body.gpsDevices) && (body.gpsDevices.length === 0 || body.gpsDevices.length > 0)) {
                body.gpsDevices = {
                    create: body.gpsDevices.map((item) => ({
                        deviceTypeId: item.deviceTypeId,
                        vendorId: item.vendorId,
                        imeiNumber : item.imeiNumber
                    })),
                };
            }

            if (Array.isArray(body.insurances) && (body.insurances.length === 0 || body.insurances.length > 0)) {
                body.insurances = {
                    create: body.insurances.map((item) => ({
                        insuranceVendorId: item.insuranceVendorId,
                        insuranceCompanyId: item.insuranceCompanyId,
                        policyNumber: item.policyNumber,
                        validFrom: item.validFrom,
                        validUpto: item.validUpto,
                        agentId: item.agentId,
                        lastClaimDate: item.lastClaimDate,
                        insuranceTypeId: item.insuranceTypeId,
                        claimStatusId: item.claimStatusId,
                    })),
                };
            }

            if (Array.isArray(body.ownershipHistories) && (body.ownershipHistories.length === 0 || body.ownershipHistories.length > 0)) {
                body.ownershipHistories = {
                    create: body.ownershipHistories.map((item) => ({
                        ownerName: item.ownerName,
                        ownershipStartDate: item.ownershipStartDate,
                        ownershipEndDate: item.ownershipEndDate,
                    })),
                };
            }

            if (
                Array.isArray(body.preferredCustomers) && (body.preferredCustomers.length === 0 || body.preferredCustomers.length > 0)
            ) {
                body.preferredCustomers = {
                    create: body.preferredCustomers.map((item) => ({
                        customerId: item.customerId
                    })),
                };
            }

            if (Array.isArray(body.documents) && (body.documents.length === 0 || body.documents.length > 0)) {
                body.documents = mapVehicleDocuments(body.documents, body);
            }

            const rawBody = { ...body };
            const tyresPayload = Array.isArray(body.tyres) ? [...body.tyres] : [];
            const workItemsPayload = Array.isArray(body.workItems)
                ? [...body.workItems]
                : (Array.isArray(body.workItemsAgainstJobSheet) ? [...body.workItemsAgainstJobSheet] : []);
            let maxTyres = Number(body.totalTyres);
            if (!maxTyres && body.modelId) {
                const modelRecord = await tx.MST_FLT_Product_Model.findUnique({
                    where: { id: body.modelId },
                    select: { totalTyres: true }
                });
                if (modelRecord?.totalTyres) {
                    maxTyres = Number(modelRecord.totalTyres);
                }
            }
            if (maxTyres && tyresPayload.length > maxTyres) {
               throw AppError.badRequest(`Tyres count (${tyresPayload.length}) must not exceed totalTyres (${maxTyres})`);
            }

            if (tyresPayload.length) {
                ensureNoDuplicateWheelPositions(tyresPayload);
            }

            if(body.ownershipType === "Own"){
                await applyDefaultVehicleLedger(tx, body);
            }

            await stripVehicleOnlyFields(body);

            const createdVehicle = await tx.MST_FLT_Vehicle.create({
                data: body,
            });
            
            if (tyresPayload.length) {
                const isTrailer = Boolean(createdVehicle.trailer ?? (body.trailer === true || body.trailer === "true"));
                const movementCodeValue = isTrailer ? "Issue To Trailer" : "Issued To Vehicle";

                const [stockStatuses, invStatuses, tyreMovementType, repairableItemType] = await Promise.all([
                    fetchRequiredStockStatuses(tx, ["Issued"]),
                    fetchRequiredInventoryStatuses(tx, ["New"]),
                    tx.MST_GBL_GeneralCode.findFirst({
                        where: { codeType: "TyreMovementType", codeValue: movementCodeValue, deleted: false },
                        select: { id: true },
                    }),
                    tx.MST_GBL_GeneralCode.findFirst({
                        where: { codeType: "ItemType", codeValue: "Repairable", deleted: false },
                        select: { id: true },
                    }),
                ]);
            
                if (!repairableItemType) {
                    throw AppError.notFound('ItemType "Repairable" not found');
                }

                const issuedStockStatus = stockStatuses["Issued"];
                const newInvStatus = invStatuses["New"];
            
                const tyreMasterRows = await resolveTyreRows({
                    tx,
                    tyresPayload,
                    body: rawBody,
                    vehicleId: createdVehicle.id,
                    repairableItemTypeId: repairableItemType.id,
                    issuedStockStatusId: issuedStockStatus.id,
                    newInvStatusId: newInvStatus.id,
                });
            
                await tx.MST_FLT_Tyre_Master.createMany({ data: tyreMasterRows });
            
                const createdTyres = await tx.MST_FLT_Tyre_Master.findMany({
                    where: {
                        clientId:        body.clientId,
                        companyId:       body.companyId,
                        oemVehicleId:    createdVehicle.id,
                        tyreNumber: { in: tyreMasterRows.map((r) => r.tyreNumber) },
                    },
                    select: {
                        id: true,
                        currentDepth: true,
                        wheelPositionId: true,
                        currentLocationId: true,
                        initialKm: true,
                        totalKms: true,
                        remarks: true,
                    },
                });
            
                if (!body.purchaseDate) {
                    throw AppError.badRequest("purchaseDate is required when tyres are provided");
                }
                const tyreIssueDate = new Date(body.purchaseDate);
                if (isNaN(tyreIssueDate.getTime())) {
                    throw AppError.badRequest("Invalid purchaseDate provided");
                }

                const historyRows = createdTyres.map((tyre) => {
                    const initKm = tyre.initialKm ?? Number(body.initialKm) ?? 0;
                    return {
                        tyreId:            tyre.id,
                        vehicleId:         createdVehicle.id,
                        issueDate:         tyreIssueDate,
                        movementTypeId:    tyreMovementType?.id || null,
                        issueLocationId:   tyre.currentLocationId || body.controllingLocationId || null,
                        receiptLocationId: null,
                        issueNsd:          tyre.currentDepth ?? null,
                        startKms:          initKm,
                        vehicleStartKms:   Number(body.initialKm || initKm || 0),
                        receiptNsd:        null,
                        tyrePositionId:    tyre.wheelPositionId || null,
                        stockStatusId:     issuedStockStatus.id,
                        inventoryStatusId: newInvStatus.id,
                        remarks:           tyre.remarks || tyreMasterRows[0]?.remarks || null,
                    };
                });
            
                await tx.MST_FLT_Tyre_History.createMany({ data: historyRows });
            }

            // Create initial daily KM entry
            await createInitialDailyKmEntry(tx, createdVehicle, rawBody);

            // Create initial work items if provided
            if (workItemsPayload.length) {
                await upsertVehicleWorkItemsAgainstJobSheet(tx, createdVehicle, workItemsPayload, rawBody);
            }

            // Create VehicleEvent entry
            if (createdVehicle && createdVehicle.id) {
                await commonUtility.logVehicleEvent(tx, {
                    vehicleId: createdVehicle.id,
                    oldStatus: 'N/A',
                    newStatus: 'DNA',
                    remarks: 'Vehicle created',
                    createdBy: body.createdBy || 'System',
                    documentType: 'Vehicle',
                    documentNumber: createdVehicle.vehicleNumber,
                });
            }

            return {
                message: "Vehicle added successfully",
                data: createdVehicle,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vehicle", "addVehicle");
    }
};

vehicleService.updateVehicle = async (body, id, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {

            normalizeTyresPayload(body); 
            const existingVehicle = await tx.MST_FLT_Vehicle.findFirst({
                where: {id},
            });
            if (!existingVehicle) {
                throw AppError.notFound("Vehicle data not exists");
            }

            if(body.clientId !== existingVehicle.clientId){
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            const { payload } = await prepareVehicleBusinessPayload({
                vehicleNumber: body.vehicleNumber || existingVehicle.vehicleNumber,
                fleetTrafficId: body.fleetTrafficId,
                modelId: body.modelId,
                initialKm: body.initialKm,
                initialKmDate: body.initialKmDate,
                registrationDate: body.registrationDate,
                purchaseDate: body.purchaseDate,
                yearOfManufacturing: body.yearOfManufacturing
            }, {
                clientId: existingVehicle.clientId,
                companyId: existingVehicle.companyId,
                createdById: body.createdById || existingVehicle.createdById
            }, tx, {
                applyCreateDefaults: false,
                resolveDnaStatus: false,
                excludeVehicleId: id
            });
            Object.assign(body, payload);

            await applyUploadedDocuments(body, documentsMeta, files, {
                clientId: existingVehicle.clientId,
                createdBy: existingVehicle.createdBy,
                createdByRole: existingVehicle.createdByRole,
                createdById: existingVehicle.createdById,
            });

            if (Array.isArray(body.gpsDevices) &&  (body.gpsDevices.length === 0 || body.gpsDevices.length > 0)) {
                body.gpsDevices = {
                    deleteMany: {},
                    create: body.gpsDevices.map((item) => ({
                        deviceTypeId: item.deviceTypeId,
                        vendorId: item.vendorId,
                        imeiNumber : item.imeiNumber
                    })),
                };
            }

            if (Array.isArray(body.insurances) &&  (body.insurances.length === 0 || body.insurances.length > 0)) {
                body.insurances = {
                    deleteMany: {},
                    create: body.insurances.map((item) => ({
                        insuranceVendorId: item.insuranceVendorId,
                        insuranceCompanyId: item.insuranceCompanyId,
                        policyNumber: item.policyNumber,
                        validFrom: item.validFrom,
                        validUpto: item.validUpto,
                        agentId: item.agentId,
                        lastClaimDate: item.lastClaimDate,
                        insuranceTypeId: item.insuranceTypeId,
                        claimStatusId: item.claimStatusId
                    })),
                };
            }

            if (Array.isArray(body.ownershipHistories) &&  (body.ownershipHistories.length === 0 || body.ownershipHistories.length > 0)) {
                body.ownershipHistories = {
                    deleteMany: {},
                    create: body.ownershipHistories.map((item) => ({
                        ownerName: item.ownerName,
                        ownershipStartDate: item.ownershipStartDate,
                        ownershipEndDate: item.ownershipEndDate,
                    })),
                };
            }

            if (Array.isArray(body.preferredCustomers) &&  (body.preferredCustomers.length === 0 || body.preferredCustomers.length > 0)) {
                body.preferredCustomers = {
                    deleteMany: {},
                    create: body.preferredCustomers.map((item) => ({
                        customerId: item.customerId
                    }))
                };
            }

            if (Array.isArray(body.documents) &&  (body.documents.length === 0 || body.documents.length > 0)) {
                body.documents = {
                    deleteMany: {},
                    ...mapVehicleDocuments(body.documents, {
                        ...existingVehicle,
                        ...body,
                        createdByRole: existingVehicle.createdByRole,
                        createdById: existingVehicle.createdById,
                        createdBy: existingVehicle.createdBy,
                    }),
                };
            }
            
            // ── Account Ledger: check-or-create for Own vehicles ──────────────────────
            const resolvedOwnershipType = body.ownershipType ?? existingVehicle.ownershipType;
            
            if (resolvedOwnershipType === "Own") {
                const existingLedger = existingVehicle.accountLedgerId
                    ? await tx.MST_ACT_AccountMaster.findFirst({
                          where: {
                              id: existingVehicle.accountLedgerId,
                              deleted: false,
                          },
                          select: { id: true },
                      })
                    : null;
            
                if (!existingLedger) {
                    await applyDefaultVehicleLedger(tx, body);
                } else {
                    body.accountLedgerId = existingVehicle.accountLedgerId;
                }
            }

            const rawBody = { ...body };
            const isTyresPayloadProvided = Array.isArray(body.tyres);
            const tyresPayload = isTyresPayloadProvided ? [...body.tyres] : [];
            const workItemsPayload = Array.isArray(body.workItems)
                ? [...body.workItems]
                : (Array.isArray(body.workItemsAgainstJobSheet) ? [...body.workItemsAgainstJobSheet] : []);
            let maxTyres = Number(body.totalTyres || existingVehicle.totalTyres);
            if (!maxTyres && (body.modelId || existingVehicle.modelId)) {
                const modelRecord = await tx.MST_FLT_Product_Model.findUnique({
                    where: { id: body.modelId || existingVehicle.modelId },
                    select: { totalTyres: true }
                });
                if (modelRecord?.totalTyres) {
                    maxTyres = Number(modelRecord.totalTyres);
                }
            }
            if (maxTyres && tyresPayload.length > maxTyres) {
                throw AppError.badRequest(`Tyres count (${tyresPayload.length}) must not exceed totalTyres (${maxTyres})`);
            }

            if (tyresPayload.length) {
                ensureNoDuplicateWheelPositions(tyresPayload);
            }
            await stripVehicleOnlyFields(body);

            // Detect status change
            let oldStatus = existingVehicle.vehicleStatusId;
            let newStatus = body.vehicleStatusId || existingVehicle.vehicleStatusId;

            const updateVehicle = await tx.MST_FLT_Vehicle.update({
                where: { id },
                data: body,
            });

            // Detect purchaseDate change on vehicle
            const hasPurchaseDateInBody = rawBody.purchaseDate !== undefined && rawBody.purchaseDate !== null && rawBody.purchaseDate !== '';
            let isPurchaseDateChanged = false;
            let newPurchaseDate = null;
            if (hasPurchaseDateInBody) {
                newPurchaseDate = new Date(rawBody.purchaseDate);
                if (!isNaN(newPurchaseDate.getTime())) {
                    const oldPurchaseDate = existingVehicle.purchaseDate ? new Date(existingVehicle.purchaseDate) : null;
                    isPurchaseDateChanged = !oldPurchaseDate || oldPurchaseDate.getTime() !== newPurchaseDate.getTime();
                }
            }

            if (isTyresPayloadProvided) {
                const existingTyres = await tx.MST_FLT_Tyre_Master.findMany({
                    where: { currentVehicleId: id, deleted: false },
                    select: {
                        id: true,
                        tyreNumber: true,
                        totalKms: true,
                        currentKms: true,
                        currentDepth: true,
                        wheelPositionId: true,
                        vendorId: true,
                        stepney: true,
                        initialKm: true,
                        tyreItemId: true,
                        histories: { select: { id: true } },
                        tyreOrders: { select: { id: true } },
                    }
                });
            
                const existingTyreMap = new Map(existingTyres.map((t) => [t.tyreNumber, t]));
                const tyresToUpdate = tyresPayload.filter((t) => existingTyreMap.has(t.tyreNumber));
                const tyresToCreate = tyresPayload.filter((t) => !existingTyreMap.has(t.tyreNumber));
                const incomingTyreNumbers = new Set(tyresPayload.map((t) => t.tyreNumber));
                const tyresToRemove = existingTyres.filter((t) => !incomingTyreNumbers.has(t.tyreNumber));

                // 0. Check tyres to remove (delete attempt)
                if (tyresToRemove.length) {
                    for (const t of tyresToRemove) {
                        const initKm = Number(t.initialKm || 0);
                        const hasOps = (t.totalKms || 0) > initKm || (t.currentKms || 0) > initKm || (t.histories && t.histories.length > 1) || (t.tyreOrders && t.tyreOrders.length > 0);
                        if (hasOps) {
                            throw AppError.badRequest(
                                `Tyre '${t.tyreNumber}' cannot be removed from vehicle because further operations have already been performed on it.`
                            );
                        }
                    }

                    await tx.MST_FLT_Tyre_Master.updateMany({
                        where: { id: { in: tyresToRemove.map((t) => t.id) } },
                        data: {
                            deleted: true,
                            deletedAt: new Date(),
                            deletedBy: body.createdBy,
                        },
                    });
                }
            
                // 1. Same tyre → check operation lock then update master & history
                if (tyresToUpdate.length) {
                    const wheelPosMap = await resolveWheelPositions(tx);
                    for (const tyrePayload of tyresToUpdate) {
                        const existing = existingTyreMap.get(tyrePayload.tyreNumber);
                        const initKm = Number(existing.initialKm || 0);
                        const hasOps = (existing.totalKms || 0) > initKm || (existing.currentKms || 0) > initKm || (existing.histories && existing.histories.length > 1) || (existing.tyreOrders && existing.tyreOrders.length > 0);
                        if (hasOps) {
                            const rawWheelPos = tyrePayload.wheelPositionId || tyrePayload.wheelPosition || tyrePayload.position || existing.wheelPositionId || null;
                            let wheelPosId = isUuid(rawWheelPos) ? rawWheelPos : null;
                            if (!wheelPosId && typeof rawWheelPos === 'string' && wheelPosMap.get(rawWheelPos.toLowerCase())) {
                                wheelPosId = wheelPosMap.get(rawWheelPos.toLowerCase()).id;
                            }
                            const isStepney = tyrePayload.stepney !== undefined && tyrePayload.stepney !== null
                                ? (tyrePayload.stepney === true || tyrePayload.stepney === 'true')
                                : (tyrePayload.position === 0 || existing.stepney);
                            const rawInitKm = tyrePayload.initialKm ?? tyrePayload.initialKms ?? tyrePayload.kms ?? body.initialKm ?? existingVehicle?.initialKm ?? existing.initialKm ?? 0;
                            const tyreInitKm = Number(rawInitKm) || 0;
                            const payloadItemId = tyrePayload.tyreItemId || tyrePayload.tyreItem || null;

                            const isPosChanged = wheelPosId && wheelPosId !== existing.wheelPositionId;
                            const isStepneyChanged = isStepney !== Boolean(existing.stepney);
                            const isKmChanged = tyreInitKm !== Number(existing.initialKm || 0);
                            const isItemChanged = Boolean(payloadItemId && payloadItemId !== existing.tyreItemId);

                            if (isPosChanged || isStepneyChanged || isKmChanged || isItemChanged) {
                                throw AppError.badRequest(
                                    `Tyre '${existing.tyreNumber}' cannot be edited because further operations have already been performed on it.`
                                );
                            }
                        }
                    }

                    const chassisRemarks = await resolveChassisRemarks(tx, rawBody, existingVehicle);
                    const rawPurchaseDate = rawBody.purchaseDate || existingVehicle.purchaseDate;
                    const tyreIssueDate = rawPurchaseDate ? new Date(rawPurchaseDate) : null;

                    await Promise.all(
                        tyresToUpdate.map(async (tyre) => {
                            const existing = existingTyreMap.get(tyre.tyreNumber);
                            const initKm = Number(existing.initialKm || 0);
                            const hasOps = (existing.totalKms || 0) > initKm || (existing.currentKms || 0) > initKm || (existing.histories && existing.histories.length > 1) || (existing.tyreOrders && existing.tyreOrders.length > 0);
                            const rawWheelPos = tyre.wheelPositionId || tyre.wheelPosition || tyre.position || existing.wheelPositionId || null;
                            let wheelPosId = isUuid(rawWheelPos) ? rawWheelPos : null;
                            if (!wheelPosId && typeof rawWheelPos === 'string' && wheelPosMap.get(rawWheelPos.toLowerCase())) {
                                wheelPosId = wheelPosMap.get(rawWheelPos.toLowerCase()).id;
                            }

                            const isStepney = tyre.stepney !== undefined && tyre.stepney !== null
                                ? (tyre.stepney === true || tyre.stepney === 'true')
                                : (tyre.position === 0 || existing.stepney);

                            const rawInitKm = tyre.initialKm ?? tyre.initialKms ?? tyre.kms ?? body.initialKm ?? existingVehicle?.initialKm ?? existing.initialKm ?? 0;
                            const tyreInitKm = Number(rawInitKm) || 0;

                            await tx.MST_FLT_Tyre_Master.update({
                                where: { id: existing.id },
                                data: {
                                    tyreItemId:      tyre.tyreItemId       || tyre.tyreItem      || null,
                                    purchaseCost:    tyre.currentCost      ?? tyre.purchaseCost  ?? null,
                                    currentCost:     tyre.currentCost      ?? tyre.purchaseCost  ?? null,
                                    vendorId:        tyre.vendorId         || tyre.dealerNameId  || body.dealerNameId  || existingVehicle.dealerNameId || existing.vendorId || null,
                                    wheelPositionId: wheelPosId,
                                    stepney:         isStepney,
                                    initialKm:       tyreInitKm,
                                    totalKms:        hasOps ? existing.totalKms : tyreInitKm,
                                    currentKms:      hasOps ? existing.currentKms : tyreInitKm,
                                    remarks:         chassisRemarks,
                                    ...(tyreIssueDate && !isNaN(tyreIssueDate.getTime()) ? { purchaseDate: tyreIssueDate } : {}),
                                    updateBy:        body.createdBy,
                                    updateAt:        new Date(),
                                }
                            });

                            // Update only the specific active history record for this tyre & vehicle
                            const activeHistory = await tx.MST_FLT_Tyre_History.findFirst({
                                where: {
                                    tyreId: existing.id,
                                    vehicleId: id,
                                    receiveDate: null,
                                },
                                orderBy: { issueDate: "desc" },
                                select: { id: true, startKms: true },
                            });

                            if (activeHistory) {
                                await tx.MST_FLT_Tyre_History.update({
                                    where: { id: activeHistory.id },
                                    data: {
                                        tyrePositionId:    wheelPosId,
                                        issueLocationId:   existingVehicle.controllingLocationId || body.controllingLocationId || null,
                                        receiptLocationId: null,
                                        issueNsd:          existing.currentDepth ?? null,
                                        receiptNsd:        null,
                                        startKms:          hasOps ? (activeHistory.startKms ?? tyreInitKm) : tyreInitKm,
                                        vehicleStartKms:   Number(body.initialKm || existingVehicle.initialKm || tyreInitKm || 0),
                                        remarks:           chassisRemarks,
                                        ...(tyreIssueDate && !isNaN(tyreIssueDate.getTime()) ? { issueDate: tyreIssueDate } : {}),
                                    }
                                });
                            }
                        })
                    );
                }
            
                // 2. Naye tyre → create + fresh history
                if (tyresToCreate.length) {
                    const isTrailer = body.trailer !== undefined
                        ? (body.trailer === true || body.trailer === "true")
                        : Boolean(existingVehicle.trailer);
                    const movementCodeValue = isTrailer ? "Issue To Trailer" : "Issued To Vehicle";

                    const [stockStatuses, invStatuses, tyreMovementType, repairableItemType] = await Promise.all([
                        fetchRequiredStockStatuses(tx, ["Issued", "Available"]),
                        fetchRequiredInventoryStatuses(tx, ["New"]),
                        tx.MST_GBL_GeneralCode.findFirst({
                            where: { codeType: "TyreMovementType", codeValue: movementCodeValue, deleted: false },
                            select: { id: true },
                        }),
                        tx.MST_GBL_GeneralCode.findFirst({
                            where: { codeType: "ItemType", codeValue: "Repairable", deleted: false },
                            select: { id: true },
                        }),
                    ]);

                    if (!repairableItemType) {
                        throw AppError.notFound('ItemType "Repairable" not found');
                    }

                    const issuedStockStatus = stockStatuses["Issued"];
                    const availableStockStatus = stockStatuses["Available"];
                    const newInvStatus = invStatuses["New"];
            
                    const newTyreRows = await resolveTyreRows({
                        tx,
                        tyresPayload: tyresToCreate,
                        body: rawBody,
                        vehicleId: id,
                        repairableItemTypeId: repairableItemType.id,
                        issuedStockStatusId: issuedStockStatus.id,
                        newInvStatusId: newInvStatus.id,
                        existingVehicle,
                    });
            
                    await tx.MST_FLT_Tyre_Master.createMany({ data: newTyreRows });
            
                    const createdTyres = await tx.MST_FLT_Tyre_Master.findMany({
                        where: {
                            clientId:     existingVehicle.clientId,
                            companyId:    existingVehicle.companyId,
                            oemVehicleId: id,
                            tyreNumber:   { in: newTyreRows.map((r) => r.tyreNumber) },
                        },
                        select: {
                            id: true,
                            currentDepth: true,
                            wheelPositionId: true,
                            currentLocationId: true,
                            initialKm: true,
                            totalKms: true,
                            remarks: true,
                        },
                    });
            
                    const rawPurchaseDate = rawBody.purchaseDate || existingVehicle.purchaseDate;
                    if (!rawPurchaseDate) {
                        throw AppError.badRequest("purchaseDate is required when tyres are provided");
                    }
                    const tyreIssueDate = new Date(rawPurchaseDate);
                    if (isNaN(tyreIssueDate.getTime())) {
                        throw AppError.badRequest("Invalid purchaseDate provided");
                    }

                    await tx.MST_FLT_Tyre_History.createMany({
                        data: createdTyres.map((tyre) => ({
                            tyreId:            tyre.id,
                            vehicleId:         id,
                            issueDate:         tyreIssueDate,
                            movementTypeId:    tyreMovementType?.id || null,
                            issueLocationId:   tyre.currentLocationId || existingVehicle.controllingLocationId || body.controllingLocationId || null,
                            receiptLocationId: null,
                            issueNsd:          tyre.currentDepth ?? null,
                            receiptNsd:        null,
                            tyrePositionId:    tyre.wheelPositionId || null,
                            startKms:          tyre.initialKm ?? 0,
                            vehicleStartKms:   Number(rawBody.initialKm || existingVehicle.initialKm || tyre.initialKm || 0),
                            stockStatusId:     issuedStockStatus.id,
                            inventoryStatusId: newInvStatus.id,
                            remarks:           tyre.remarks || newTyreRows[0]?.remarks || null,
                        }))
                    });
                }
            
                // 3. Remove Tyres → soft delete + history close
                if (tyresToRemove.length) {
                    const removeIds = tyresToRemove.map((t) => t.id);
                    const stockStatuses = await fetchRequiredStockStatuses(tx, ["Available"]);
                    const availableStockStatus = stockStatuses["Available"];
            
                    await tx.MST_FLT_Tyre_Master.updateMany({
                        where: { id: { in: removeIds } },
                        data: {
                            stockStatusId:     availableStockStatus.id,
                            currentVehicleId:  null,
                            wheelPositionId:   null,
                            stepney:           false,
                            deleted:           true,
                            deletedAt:         new Date(),
                            deletedBy:         body.createdBy,
                        }
                    });
            
                    await tx.MST_FLT_Tyre_History.updateMany({
                        where: { tyreId: { in: removeIds }, receiveDate: null },
                        data: {
                            receiveDate:       new Date(),
                            receiptLocationId: existingVehicle.controllingLocationId || body.controllingLocationId || null,
                            stockStatusId:     availableStockStatus.id,
                        }
                    });
                }
            }

            // ── Auto-sync chassis tyres purchaseDate & initial history issueDate ──
            if (isPurchaseDateChanged) {
                await syncChassisTyresPurchaseDate(tx, id, newPurchaseDate, body.createdBy);
            }

            // Sync initial KM & daily KM changes
            await syncVehicleInitialKmUpdate(tx, {
                vehicleId: id,
                oldVehicle: existingVehicle,
                newPayload: rawBody,
                user: rawBody,
            });

            // Sync work items against job sheet if provided
            if (workItemsPayload.length) {
                await upsertVehicleWorkItemsAgainstJobSheet(tx, updateVehicle, workItemsPayload, rawBody);
            }
           
            await createVehicleAuditLog(tx, id, existingVehicle, updateVehicle, {
                name: body.updateBy || body.createdBy || 'System',
                clientId: body.clientId,
                role: body.createdByRole,
                id: body.updatedById || body.createdById,
            });

            // If status changed, create VehicleEvent
            if (oldStatus && newStatus && oldStatus !== newStatus) {
                const [oldStatusRecord, newStatusRecord] = await Promise.all([
                    tx.MST_GBL_GeneralCode.findUnique({ where: { id: oldStatus }, select: { codeValue: true } }),
                    tx.MST_GBL_GeneralCode.findUnique({ where: { id: newStatus }, select: { codeValue: true } }),
                ]);
                const oldStatusValue = oldStatusRecord?.codeValue || oldStatus;
                const newStatusValue = newStatusRecord?.codeValue || newStatus;
                await commonUtility.logVehicleEvent(tx, {
                    vehicleId: id,
                    oldStatus: oldStatusValue,
                    newStatus: newStatusValue,
                    remarks: body.remarks || `Status changed from ${oldStatusValue} to ${newStatusValue}`,
                    createdBy: body.updatedBy || body.updateBy || body.createdBy || 'System',
                    documentType: 'Vehicle',
                    documentNumber: existingVehicle.vehicleNumber,
                });
            }

            const resolvedVehicleStatusId = body.vehicleStatusId || existingVehicle.vehicleStatusId;
            const resolvedVehicleTypeId = body.vehicleTypeId || existingVehicle.vehicleTypeId;
            const resolvedSegmentId = body.segmentId || existingVehicle.segmentId;
            const resolvedFleetTrafficId = body.fleetTrafficId || existingVehicle.fleetTrafficId;

            const [statusRecord, vehicleTypeRecord, segmentRecord, fleetTrafficRecord] = await Promise.all([
                resolvedVehicleStatusId ? tx.MST_GBL_GeneralCode.findUnique({
                    where: { id: resolvedVehicleStatusId },
                    select: { codeValue: true }
                }) : null,
                resolvedVehicleTypeId ? tx.MST_FLT_Vehicle_Type.findUnique({
                    where: { id: resolvedVehicleTypeId },
                    select: { vehicleType: true }  
                }) : null,
                resolvedSegmentId ? tx.MST_GBL_GeneralCode.findUnique({
                    where: { id: resolvedSegmentId },
                    select: { codeValue: true }
                }) : null,
                resolvedFleetTrafficId ? tx.MST_FLT_Fleet_Traffic.findUnique({
                    where: { id: resolvedFleetTrafficId },
                    select: { fleetTrafficName: true } 
                }) : null,
            ]);
              
            await commonUtility.updateGPSCurrentVehicleStatus(tx, updateVehicle.vehicleNumber, {
                statusValue:   statusRecord?.codeValue || null,
                vehicleType:   vehicleTypeRecord?.vehicleType || null,
                segment:       segmentRecord?.codeValue || null,
                fleetTraffic:  fleetTrafficRecord?.fleetTrafficName || null,
                ownershipType: body.ownershipType || null,
            }); 

            return {
                message: "Vehicle updated successfully",
                data: updateVehicle,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vehicle", "updateVehicle");
    }
};

vehicleService.attachVehicleToTrailer = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                vehicleId,
                vehicleNumber,
                trailerId,
                trailerVehicleId,
                trailerNumber,
                fromDate,
                remarks,
                clientId,
                companyId,
                updateBy,
            } = body;

            const targetTrailerId = trailerId || trailerVehicleId;

            // 1. Find tractor vehicle
            let tractorVehicle = null;
            if (vehicleId) {
                tractorVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: vehicleId } });
            } else if (vehicleNumber) {
                tractorVehicle = await tx.MST_FLT_Vehicle.findFirst({
                    where: { vehicleNumber, ...(clientId ? { clientId } : {}) }
                });
            }

            if (!tractorVehicle) {
                throw AppError.notFound("Tractor vehicle not found");
            }

            // Check 1: Tractor vehicle cannot be a trailer itself
            if (tractorVehicle.trailer === true) {
                throw AppError.badRequest(`Vehicle ${tractorVehicle.vehicleNumber} is a trailer; cannot attach a trailer to another trailer`);
            }

            // 2. Find trailer vehicle
            let trailerVehicle = null;
            if (targetTrailerId) {
                trailerVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: targetTrailerId } });
            } else if (trailerNumber) {
                trailerVehicle = await tx.MST_FLT_Vehicle.findFirst({
                    where: { vehicleNumber: trailerNumber, ...(clientId ? { clientId } : {}) }
                });
            }

            if (!trailerVehicle) {
                throw AppError.notFound("Trailer vehicle not found");
            }

            // Check 2: Target vehicle MUST be a trailer
            if (trailerVehicle.trailer !== true) {
                throw AppError.badRequest(`Selected vehicle ${trailerVehicle.vehicleNumber} is not marked as a trailer`);
            }

            if (tractorVehicle.id === trailerVehicle.id) {
                throw AppError.badRequest("Cannot attach a vehicle to itself");
            }

            const attachDate = fromDate ? new Date(fromDate) : new Date();

            // Check 3: Same trailer cannot be attached to 2 vehicles at the same time
            const existingAttachedVehicle = await tx.MST_FLT_Vehicle.findFirst({
                where: {
                    trailerId: trailerVehicle.id,
                    id: { not: tractorVehicle.id },
                },
                select: { id: true, vehicleNumber: true },
            });

            if (existingAttachedVehicle) {
                throw AppError.badRequest(
                    `Trailer ${trailerVehicle.vehicleNumber} is already attached to vehicle ${existingAttachedVehicle.vehicleNumber}. Please detach it first.`
                );
            }

            const activeTrailerHistory = await tx.MST_FLT_Vehicle_Trailer_History.findFirst({
                where: {
                    trailerVehicleId: trailerVehicle.id,
                    toDate: null,
                    vehicleId: { not: tractorVehicle.id },
                },
            });

            if (activeTrailerHistory) {
                throw AppError.badRequest(
                    `Trailer ${trailerVehicle.vehicleNumber} is currently attached in history to vehicle ${activeTrailerHistory.vehicleNumber || 'another vehicle'}. Please detach it first.`
                );
            }

            // Check 4: Date overlap check
            if (tractorVehicle.trailerId) {
                const activeHistory = await tx.MST_FLT_Vehicle_Trailer_History.findFirst({
                    where: { vehicleId: tractorVehicle.id, toDate: null },
                });

                if (activeHistory && new Date(activeHistory.fromDate) > attachDate) {
                    throw AppError.badRequest(
                        `Attach date (${attachDate.toISOString()}) cannot be earlier than previous attachment start date (${new Date(activeHistory.fromDate).toISOString()})`
                    );
                }

                // Close existing active history on tractor vehicle
                await tx.MST_FLT_Vehicle_Trailer_History.updateMany({
                    where: { vehicleId: tractorVehicle.id, toDate: null },
                    data: { toDate: attachDate },
                });

                // Clear previous trailer's attachedVehicle reference if it was different
                if (tractorVehicle.trailerId !== trailerVehicle.id) {
                    await tx.MST_FLT_Vehicle.update({
                        where: { id: tractorVehicle.trailerId },
                        data: { attachedVehicleId: null, attachedVehicleNumber: null },
                    });
                }
            }

            // 5. Update MUTUAL REFERENCES on BOTH Tractor Vehicle & Trailer Vehicle
            const updatedTractor = await tx.MST_FLT_Vehicle.update({
                where: { id: tractorVehicle.id },
                data: {
                    trailerId: trailerVehicle.id,
                    trailerNumber: trailerVehicle.vehicleNumber,
                    updateBy: updateBy || "System",
                    updateAt: new Date(),
                },
            });

            await tx.MST_FLT_Vehicle.update({
                where: { id: trailerVehicle.id },
                data: {
                    attachedVehicleId: tractorVehicle.id,
                    attachedVehicleNumber: tractorVehicle.vehicleNumber,
                    updateBy: updateBy || "System",
                    updateAt: new Date(),
                },
            });

            // 6. Record history entry
            const history = await tx.MST_FLT_Vehicle_Trailer_History.create({
                data: {
                    vehicleId: tractorVehicle.id,
                    vehicleNumber: tractorVehicle.vehicleNumber,
                    trailerVehicleId: trailerVehicle.id,
                    trailerVehicleNumber: trailerVehicle.vehicleNumber,
                    fromDate: attachDate,
                    remarks: remarks || null,
                },
            });

            return {
                message: "Trailer attached to vehicle successfully",
                data: {
                    vehicle: updatedTractor,
                    history,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vehicle", "attachVehicleToTrailer");
    }
};

vehicleService.detachVehicleFromTrailer = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                vehicleId,
                vehicleNumber,
                trailerId,
                trailerVehicleId,
                toDate,
                remarks,
                updateBy,
            } = body;

            let tractorVehicle = null;
            let trailerVehicle = null;

            const inputId = vehicleId || body.id;
            const inputTrailerId = trailerId || trailerVehicleId;

            if (inputId) {
                const foundVeh = await tx.MST_FLT_Vehicle.findUnique({ where: { id: inputId } });
                if (foundVeh) {
                    if (foundVeh.trailer === true && foundVeh.attachedVehicleId) {
                        trailerVehicle = foundVeh;
                        tractorVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: foundVeh.attachedVehicleId } });
                    } else {
                        tractorVehicle = foundVeh;
                    }
                }
            } else if (vehicleNumber) {
                const foundVeh = await tx.MST_FLT_Vehicle.findFirst({ where: { vehicleNumber } });
                if (foundVeh) {
                    if (foundVeh.trailer === true && foundVeh.attachedVehicleId) {
                        trailerVehicle = foundVeh;
                        tractorVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: foundVeh.attachedVehicleId } });
                    } else {
                        tractorVehicle = foundVeh;
                    }
                }
            }

            if (inputTrailerId && !trailerVehicle) {
                trailerVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: inputTrailerId } });
            }

            if (tractorVehicle?.trailerId && !trailerVehicle) {
                trailerVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: tractorVehicle.trailerId } });
            }

            if (!tractorVehicle && trailerVehicle?.attachedVehicleId) {
                tractorVehicle = await tx.MST_FLT_Vehicle.findUnique({ where: { id: trailerVehicle.attachedVehicleId } });
            }

            if (!tractorVehicle && !trailerVehicle) {
                throw AppError.notFound("Vehicle or Trailer not found");
            }

            const detachDate = toDate ? new Date(toDate) : new Date();

            // Push/close history entry ONLY under main vehicle (tractorVehicle)
            if (tractorVehicle) {
                const activeHistory = await tx.MST_FLT_Vehicle_Trailer_History.findFirst({
                    where: {
                        vehicleId: tractorVehicle.id,
                        toDate: null,
                    },
                    orderBy: { fromDate: "desc" },
                });

                if (activeHistory) {
                    if (new Date(activeHistory.fromDate) > detachDate) {
                        throw AppError.badRequest(
                            `Detach date (${detachDate.toISOString()}) cannot be earlier than attachment start date (${new Date(activeHistory.fromDate).toISOString()})`
                        );
                    }
                    await tx.MST_FLT_Vehicle_Trailer_History.update({
                        where: { id: activeHistory.id },
                        data: {
                            toDate: detachDate,
                            ...(remarks ? { remarks } : {}),
                            updateAt: new Date(),
                        },
                    });
                } else {
                    await tx.MST_FLT_Vehicle_Trailer_History.create({
                        data: {
                            vehicleId: tractorVehicle.id,
                            vehicleNumber: tractorVehicle.vehicleNumber,
                            trailerVehicleId: trailerVehicle?.id || null,
                            trailerVehicleNumber: trailerVehicle?.vehicleNumber || tractorVehicle.trailerNumber || null,
                            fromDate: tractorVehicle.updatedAt || detachDate,
                            toDate: detachDate,
                            remarks: remarks || "Detached",
                        },
                    });
                }
            }

            // Remove references from BOTH Tractor Vehicle and Trailer Vehicle
            if (tractorVehicle) {
                await tx.MST_FLT_Vehicle.update({
                    where: { id: tractorVehicle.id },
                    data: {
                        trailerId: null,
                        trailerNumber: null,
                        updateBy: updateBy || "System",
                        updateAt: new Date(),
                    },
                });
            }

            if (trailerVehicle) {
                await tx.MST_FLT_Vehicle.update({
                    where: { id: trailerVehicle.id },
                    data: {
                        attachedVehicleId: null,
                        attachedVehicleNumber: null,
                        updateBy: updateBy || "System",
                        updateAt: new Date(),
                    },
                });
            }

            return {
                message: "Trailer detached from vehicle successfully",
                data: {
                    vehicleId: tractorVehicle?.id || null,
                    trailerId: trailerVehicle?.id || null,
                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vehicle", "detachVehicleFromTrailer");
    }
};

vehicleService.getVehicleTrailerHistory = async (vehicleId, clientId, companyId) => {
    try {
        const history = await prisma.MST_FLT_Vehicle_Trailer_History.findMany({
            where: {
                OR: [
                    { vehicleId },
                    { trailerVehicleId: vehicleId },
                ],
            },
            orderBy: { fromDate: "desc" },
        });

        return {
            message: "Vehicle trailer history fetched successfully",
            data: history,
        };
    } catch (err) {
        throw commonErrorHandler(err, "Vehicle", "getVehicleTrailerHistory");
    }
};

vehicleService.buildVehicleStatusSummary = async (where = {}) => {
    return statusSummaryHelper.buildStatusSummary({
        model: 'MST_FLT_Vehicle',
        statusField: 'vehicleStatusId',
        statusRelations: ['vehicleStatus'],
        where,
        moduleName: 'Vehicle',
    });
};

module.exports = vehicleService;

