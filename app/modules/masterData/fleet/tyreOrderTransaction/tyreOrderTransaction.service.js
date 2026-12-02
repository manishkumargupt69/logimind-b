const prisma = require("../../../../shared/prisma/prisma");
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const gatePassService = require("../../../../modules/operation/gatePass/gatePass.service");
const tyreOrderService = {};

const {
    batchInsertSafe,
    updateOnHandAggregate,
    createInventoryTransaction,
    fetchRequiredStockStatuses,
    processLotWithSerials,
} = require("../../../operation/inventory/inventoryCommonHelper");

/** Moves ONE tyre's on-hand qty from one inventory status to another (Available -> Allocated etc). */
async function moveTyreOnHandStatus(tx, { tyre, companyId, clientId, statusField, fromStatusId, toStatusId }) {
    const otherField = statusField === "stockStatusId" ? "inventoryStatusId" : "stockStatusId";

    const serial = await tx.INV_OnHand_Serial.findFirst({
        where: {
            serialNo: tyre.tyreNumber,
            itemId: tyre.tyreItemId,
            [statusField]: fromStatusId,
        },
        include: { onHandInventoryLot: true },
    });

    if (!serial) {
        throw AppError.badRequest(
            `Inventory serial not found for tyre ${tyre.tyreNumber} in expected status`
        );
    }

    const fixedValue = serial[otherField];

    const sourceOnHand = await tx.INV_OnHand_Header.findFirst({
        where: {
            itemId: tyre.tyreItemId,
            companyId,
            locationId: serial.locationId,
            storeId: serial.storeId,
            [statusField]: fromStatusId,
            [otherField]: fixedValue,
            stockQty: { gt: 0 },
        },
    });

    if (!sourceOnHand) {
        throw AppError.badRequest(`On-hand inventory not found in source status for tyre ${tyre.tyreNumber}`);
    }

    const targetInventoryStatusId = statusField === "inventoryStatusId" ? toStatusId : fixedValue;
    const targetStockStatusId     = statusField === "stockStatusId"     ? toStatusId : fixedValue;

    const targetOnHand = await tx.INV_OnHand_Header.upsert({
        where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                itemId: tyre.tyreItemId,
                locationId: serial.locationId,
                storeId: serial.storeId,
                inventoryStatusId: targetInventoryStatusId,
                stockStatusId: targetStockStatusId,
                companyId,
            },
        },
        update: { stockQty: { increment: 1 } },
        create: {
            itemId: tyre.tyreItemId,
            itemGroupId: sourceOnHand.itemGroupId,
            itemSubGroupId: sourceOnHand.itemSubGroupId,
            locationId: serial.locationId,
            storeId: serial.storeId,
            companyId,
            clientId,
            stockQty: 1,
            uom: sourceOnHand.uom,
            inventoryStatusId: targetInventoryStatusId,
            stockStatusId: targetStockStatusId,
        },
    });

    // Lot + Serial table 
    const lotGroups = new Map();
    const lot = serial.onHandInventoryLot;
    if (!lot) throw AppError.badRequest(`Serial ${tyre.tyreNumber} has no associated lot`);

    const decLot = await tx.INV_OnHand_Lot.updateMany({
        where: { id: lot.id, qty: { gte: 1 } },
        data: {
            qty: { decrement: 1 },
            totalValue: { decrement: lot.rate },
        },
    });
    if (decLot.count !== 1) {
        throw AppError.unprocessable(`Lot already consumed by concurrent operation: ${lot.lotNo}`);
    }

    const targetLot = await tx.INV_OnHand_Lot.upsert({
        where: {
            itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                itemId: lot.itemId,
                locationId: serial.locationId,
                storeId: serial.storeId,
                lotNo: lot.lotNo,
                inventoryStatusId: targetInventoryStatusId,
                stockStatusId: targetStockStatusId,
            },
        },
        update: {
            qty: { increment: 1 },
            totalValue: { increment: lot.rate },
        },
        create: {
            onHandInventoryId: targetOnHand.id,
            itemGroupId: sourceOnHand.itemGroupId,
            itemSubGroupId: sourceOnHand.itemSubGroupId,
            itemId: lot.itemId,
            itemCode: lot.itemCode,
            locationId: serial.locationId,
            storeId: serial.storeId,
            lotNo: lot.lotNo,
            qty: 1,
            rate: lot.rate,
            totalValue: lot.rate,
            inventoryStatusId: targetInventoryStatusId,
            stockStatusId: targetStockStatusId,
        },
    });

    await tx.INV_OnHand_Serial.update({
        where: { id: serial.id },
        data: {
            inventoryStatusId: targetInventoryStatusId,
            stockStatusId: targetStockStatusId,
            onHandInventoryId: targetOnHand.id,
            onHandInventoryLotId: targetLot.id,
        },
    });

    await updateOnHandAggregate(tx, {
        itemId: tyre.tyreItemId,
        locationId: serial.locationId,
        storeId: serial.storeId,
        stockStatusId: fromStatusId && statusField === "stockStatusId" ? fromStatusId : fixedValue,
        inventoryStatusId: statusField === "inventoryStatusId" ? fromStatusId : fixedValue,
        companyId,
        qty: 1,
        operation: "decrement",
    });

    return {
        lotRecords: [{ lotNum: lot.lotNo, qty: 1, rate: lot.rate, itemId: lot.itemId }],
        storeId: sourceOnHand.storeId,
        itemGroupId: sourceOnHand.itemGroupId,
        itemSubGroupId: sourceOnHand.itemSubGroupId,
        uom: sourceOnHand.uom,
    };
}

/** Moves a WHOLE order's tyres between two inventory statuses, in one INV transaction. */
async function moveOrderOnHandStatus(tx, order, { statusField, fromStatusId, toStatusId, docType, trxDate, companyId, clientId, user }) {
    if (!order.tyres.length) return null;

    const invTxn = await createInventoryTransaction(tx, {
        docType,
        docNumber: order.billNo,
        trxDate,
        itemGroupId: order.tyres[0]?.tyre?.tyreItem?.itemGroupId,
        locationId: order.locationId,
        storeId: order.storeId,
        companyId, clientId, user,
        documentId: order.id,
    });

    const lotRows = [];
    let itemSubGroupId, uom;

    for (const { tyre } of order.tyres) {
        const moved = await moveTyreOnHandStatus(tx, {
            tyre, companyId, clientId, statusField, fromStatusId, toStatusId,
        });
        itemSubGroupId = moved.itemSubGroupId;
        uom = moved.uom;
        lotRows.push(...moved.lotRecords.map((l) => ({ ...l })));
    }

    await batchInsertSafe(tx, "INV_TRX_Lot", lotRows.map((lot) => ({
        transactionId: invTxn.id, lotNum: lot.lotNum, qty: lot.qty, rate: lot.rate, itemId: lot.itemId,
    })));

    await batchInsertSafe(tx, "INV_TRX_Serial", order.tyres.map(({ tyre }) => ({
        transactionId: invTxn.id, itemId: tyre.tyreItemId, serialNo: tyre.tyreNumber,
    })));

    await batchInsertSafe(tx, "INV_TRX_Detail", order.tyres.map(({ tyre }) => ({
        transactionId: invTxn.id, itemId: tyre.tyreItemId, itemSubGroupId,
        qty: 1, uom: uom || "NOS",
        inventoryStatusId: statusField === "inventoryStatusId" ? toStatusId : tyre.inventoryStatusId,
        stockStatusId: statusField === "stockStatusId" ? toStatusId : tyre.stockStatusId,
    })));

    return invTxn;
}

/** Moves ONE tyre directly between two full (inventoryStatus, stockStatus) combinations in a single step. */
async function moveTyreOnHandStatusCombined(tx, { tyre, companyId, clientId, fromInventoryStatusId, toInventoryStatusId, toStockStatusId }) {
       console.log("moveTyreOnHandStatusCombined", { tyre, fromInventoryStatusId, toInventoryStatusId, toStockStatusId });
    let serial = await tx.INV_OnHand_Serial.findFirst({
        where: {
            serialNo: tyre.tyreNumber,
            itemId: tyre.tyreItemId,
            inventoryStatusId: fromInventoryStatusId,
        },
        include: { onHandInventoryLot: true },
    }); 

    if (!serial) {
        serial = await tx.INV_OnHand_Serial.findFirst({
            where: {
                serialNo: tyre.tyreNumber,
                itemId: tyre.tyreItemId,
            },
            include: { onHandInventoryLot: true },
        });
    }

    if (!serial) {
        throw AppError.badRequest(
            `Inventory serial not found for tyre ${tyre.tyreNumber} in expected status`
        );
    }

    const fromStockStatusId = serial.stockStatusId;
    const actualFromInvStatusId = serial.inventoryStatusId;

    let sourceOnHand = null;
    if (serial.onHandInventoryId) {
        sourceOnHand = await tx.INV_OnHand_Header.findFirst({
            where: { id: serial.onHandInventoryId, stockQty: { gt: 0 } },
        });
    }
    if (!sourceOnHand) {
        sourceOnHand = await tx.INV_OnHand_Header.findFirst({
            where: {
                itemId: tyre.tyreItemId,
                companyId,
                locationId: serial.locationId,
                storeId: serial.storeId,
                inventoryStatusId: actualFromInvStatusId,
                stockStatusId: fromStockStatusId,
                stockQty: { gt: 0 },
            },
        });
    }

    if (!sourceOnHand) {
        throw AppError.badRequest(`On-hand inventory not found in source status for tyre ${tyre.tyreNumber}`);
    }

    const targetOnHand = await tx.INV_OnHand_Header.upsert({
        where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                itemId: tyre.tyreItemId,
                locationId: serial.locationId,
                storeId: serial.storeId,
                inventoryStatusId: toInventoryStatusId,
                stockStatusId: toStockStatusId,
                companyId,
            },
        },
        update: { stockQty: { increment: 1 } },
        create: {
            itemId: tyre.tyreItemId,
            itemGroupId: sourceOnHand.itemGroupId,
            itemSubGroupId: sourceOnHand.itemSubGroupId,
            locationId: serial.locationId,
            storeId: serial.storeId,
            companyId,
            clientId,
            stockQty: 1,
            uom: sourceOnHand.uom,
            inventoryStatusId: toInventoryStatusId,
            stockStatusId: toStockStatusId,
        },
    });

    const lot = serial.onHandInventoryLot;
    if (!lot) throw AppError.badRequest(`Serial ${tyre.tyreNumber} has no associated lot`);

    const decLot = await tx.INV_OnHand_Lot.updateMany({
        where: { id: lot.id, qty: { gte: 1 } },
        data: {
            qty: { decrement: 1 },
            totalValue: { decrement: lot.rate },
        },
    });
    if (decLot.count !== 1) {
        throw AppError.unprocessable(`Lot already consumed by concurrent operation: ${lot.lotNo}`);
    }

    const targetLot = await tx.INV_OnHand_Lot.upsert({
        where: {
            itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                itemId: lot.itemId,
                locationId: serial.locationId,
                storeId: serial.storeId,
                lotNo: lot.lotNo,
                inventoryStatusId: toInventoryStatusId,
                stockStatusId: toStockStatusId,
            },
        },
        update: {
            qty: { increment: 1 },
            totalValue: { increment: lot.rate },
        },
        create: {
            onHandInventoryId: targetOnHand.id,
            itemGroupId: sourceOnHand.itemGroupId,
            itemSubGroupId: sourceOnHand.itemSubGroupId,
            itemId: lot.itemId,
            itemCode: lot.itemCode,
            locationId: serial.locationId,
            storeId: serial.storeId,
            lotNo: lot.lotNo,
            qty: 1,
            rate: lot.rate,
            totalValue: lot.rate,
            inventoryStatusId: toInventoryStatusId,
            stockStatusId: toStockStatusId,
        },
    });

    await tx.INV_OnHand_Serial.update({
        where: { id: serial.id },
        data: {
            inventoryStatusId: toInventoryStatusId,
            stockStatusId: toStockStatusId,
            onHandInventoryId: targetOnHand.id,
            onHandInventoryLotId: targetLot.id,
        },
    });

    await updateOnHandAggregate(tx, {
        itemId: tyre.tyreItemId,
        locationId: serial.locationId,
        storeId: serial.storeId,
        stockStatusId: fromStockStatusId,
        inventoryStatusId: actualFromInvStatusId,
        companyId,
        qty: 1,
        operation: "decrement",
    });

    return {
        lotRecords: [{ lotNum: lot.lotNo, qty: 1, rate: lot.rate, itemId: lot.itemId }],
        storeId: sourceOnHand.storeId,
        itemGroupId: sourceOnHand.itemGroupId,
        itemSubGroupId: sourceOnHand.itemSubGroupId,
        uom: sourceOnHand.uom,
    };
}

/** Moves a WHOLE order's tyres directly between two full status combinations, in one INV transaction. */
async function moveOrderOnHandStatusCombined(tx, order, { fromInventoryStatusId, toInventoryStatusId, toStockStatusId, docType, trxDate, companyId, clientId, user }) {
    if (!order.tyres.length) return null;

    const invTxn = await createInventoryTransaction(tx, {
        docType,
        docNumber: order.billNo,
        trxDate,
        itemGroupId: order.tyres[0]?.tyre?.tyreItem?.itemGroupId,
        locationId: order.locationId,
        storeId: order.storeId,
        companyId, clientId, user,
        documentId: order.id,
    });

    const lotRows = [];
    let itemSubGroupId, uom;

    for (const { tyre } of order.tyres) {
        const moved = await moveTyreOnHandStatusCombined(tx, {
            tyre, companyId, clientId, fromInventoryStatusId, toInventoryStatusId, toStockStatusId,
        });
        itemSubGroupId = moved.itemSubGroupId;
        uom = moved.uom;
        lotRows.push(...moved.lotRecords.map((l) => ({ ...l })));
    }

    await batchInsertSafe(tx, "INV_TRX_Lot", lotRows.map((lot) => ({
        transactionId: invTxn.id, lotNum: lot.lotNum, qty: lot.qty, rate: lot.rate, itemId: lot.itemId,
    })));

    await batchInsertSafe(tx, "INV_TRX_Serial", order.tyres.map(({ tyre }) => ({
        transactionId: invTxn.id, itemId: tyre.tyreItemId, serialNo: tyre.tyreNumber,
    })));

    await batchInsertSafe(tx, "INV_TRX_Detail", order.tyres.map(({ tyre }) => ({
        transactionId: invTxn.id, itemId: tyre.tyreItemId, itemSubGroupId,
        qty: 1, uom: uom || "NOS",
        inventoryStatusId: toInventoryStatusId,
        stockStatusId: toStockStatusId,
    })));

    return invTxn;
}

const ORDER_STATUS_CODES = [
    { codeType: "TyreOrderStatus", codeValue: "Draft" },
    { codeType: "TyreOrderStatus", codeValue: "Submitted" },
];

const SUBMITTED_STATUS_CODE = [{ codeType: "TyreOrderStatus", codeValue: "Submitted" }];

const ORDER_TYPE_STRATEGY = {
    Scrap: {
        billTypeCodeConfig: { codeType: "DocumentType", codeValue: "TyreScrap" },
        quickCodeConfigs: [
            { codeType: "TyreMovementType", codeValue: "Issue To Vendor" },
        ],
        closeCodes: [
            { codeType: "TyreOrderStatus",  codeValue: "Dispatched"  },
            { codeType: "TyreMovementType", codeValue: "Scrap"    },
        ],
        stockStatusValues: ["Available", "Allocated", "Issued"],
        inventoryStatus: {
            initial: "Scrap Marked",
            draft:  "Scrap Created",
            submit: "Scrap Created",
            close:  "Scrap Sold",
        },
        billDocType:     "DocumentType_TyreScrap",
        dispatchDocType: "Tyre Scrap",
        closeDocType:    "Tyre Scrap Close",
        close: {
            stockStatusValue: "Issued",
            movementTypeKey:  "TyreMovementType_Scrap",
            resultKey:        "totalSaleAmount",
            amountLabel:      "Sale",
        },
    },
    Remould: {
        billTypeCodeConfig: { codeType: "DocumentType", codeValue: "TyreRetread" },
        quickCodeConfigs: [
            { codeType: "TyreMovementType", codeValue: "Issue To Vendor" },
        ],
        closeCodes: [
            { codeType: "TyreOrderStatus",  codeValue: "Dispatched"             },
            { codeType: "TyreMovementType", codeValue: "Receipt From Vendor" },
        ],
        stockStatusValues: ["Available", "Allocated", "Issue To Vendor"],
        inventoryStatus: {
            initial: "Remould Marked",
            draft:  "Remould Created",
            submit: "Remould Created",
            close:  "Remould Submitted",
        },
        billDocType:     "DocumentType_TyreRetread",
        dispatchDocType: "Tyre Retread",
        closeDocType:    "Tyre Retread Close",
        close: {
            stockStatusValue: "Issue To Vendor",
            movementTypeKey:  "TyreMovementType_ReceiptFromVendor",
            resultKey:        "totalRetreadCost",
            amountLabel:      "Retread",
        },
        returned: {
            inventoryStatus: "Refurbished",
            stockStatusValue: "Available",
        }
    },
    Claim: {
        billTypeCodeConfig: { codeType: "DocumentType", codeValue: "TyreClaim" },
        quickCodeConfigs: [
            { codeType: "TyreMovementType", codeValue: "Issue To Vendor" },
        ],
        closeCodes: [
            { codeType: "TyreOrderStatus",  codeValue: "Dispatched"  },
            { codeType: "TyreMovementType", codeValue: "Claim"   },
        ],
        stockStatusValues: ["Available", "Allocated", "Issue To Vendor"],
        inventoryStatus: {
            initial: "Warranty Claim Marked",
            draft:  "Warranty Claim Created",
            submit: "Warranty Claim Created",
            close:  "Warranty Claim Submitted",
        },
        billDocType:     "DocumentType_TyreClaim",
        dispatchDocType: "Tyre Claim",
        closeDocType:    "Tyre Claim Close",
        dispatch: { stockStatusValue: "Issue To Vendor" },
        close: {
            stockStatusValue: "Issue To Vendor",
            movementTypeKey:  "TyreMovementType_Claim",
            resultKey:        "totalPurchaseAmount",
            amountLabel:      "Purchase",
        },
    },
};

function getStrategy(orderType) {
    const strategy = ORDER_TYPE_STRATEGY[orderType];
    if (!strategy) throw AppError.badRequest(`Unsupported order type: ${orderType}`);
    return strategy;
}

async function fetchInventoryStatusCodes(tx, statusValues) {
    const results = await Promise.all(
        statusValues.map((val) =>
            tx.MST_GBL_Inventory_Status.findFirst({
                where: {
                    OR: [
                        { code: { equals: val, mode: "insensitive" } },
                        { status: { equals: val, mode: "insensitive" } },
                    ],
                    deleted: false,
                },
            })
        )
    );

    const missing = [];
    const map = {};
    statusValues.forEach((val, i) => {
        if (!results[i]) missing.push(val);
        else map[val] = results[i];
    });

    if (missing.length) {
        throw AppError.notFound(`Required Inventory Status missing: ${missing.join(", ")}`);
    }
    return map;
}

const isId = (invStatusCodes, value) => invStatusCodes[value].id; 
const codeId = (codes, key) => codes[key].id;
const ssId = (stockStatusCodes, value) => {
    if (stockStatusCodes[value]?.id) return stockStatusCodes[value].id;
    if ((value === "Issued To Vendor" || value === "Issue To Vendor") && (stockStatusCodes["Issue To Vendor"]?.id || stockStatusCodes["Issued To Vendor"]?.id || stockStatusCodes["ITV"]?.id)) {
        return (stockStatusCodes["Issue To Vendor"] || stockStatusCodes["Issued To Vendor"] || stockStatusCodes["ITV"]).id;
    }
    if ((value === "Issued" || value === "ISD") && (stockStatusCodes["Issued"]?.id || stockStatusCodes["ISD"]?.id)) {
        return (stockStatusCodes["Issued"] || stockStatusCodes["ISD"]).id;
    }
    return stockStatusCodes[value]?.id;
}; 

async function fetchQuickCodes(tx, codeConfigs) {
    const rows = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            deleted: false,
            OR: codeConfigs.map(({ codeType, codeValue }) => ({ codeType, codeValue })),
        },
    });

    const rowByPair = new Map(rows.map((row) => [`${row.codeType}::${row.codeValue}`, row]));

    const missing = [];
    const codes   = {};

    for (const { codeType, codeValue } of codeConfigs) {
        const row = rowByPair.get(`${codeType}::${codeValue}`);
        const key = `${codeType}_${codeValue.replace(/\s+/g, "")}`;
        if (!row) missing.push(`${codeType}:${codeValue}`);
        else codes[key] = row;
    }

    if (missing.length) throw AppError.notFound(`Required Quick codes missing: ${missing.join(", ")}`);
    return codes;
}

async function loadOrderCodes(tx, strategy, { submit, includeDraftStatus }) {
    const statusCodes = includeDraftStatus ? ORDER_STATUS_CODES : SUBMITTED_STATUS_CODE;

    const quickCodeConfigs = submit
        ? [...statusCodes, strategy.billTypeCodeConfig, ...strategy.quickCodeConfigs]
        : [...statusCodes, strategy.billTypeCodeConfig];

    const codes = await fetchQuickCodes(tx, quickCodeConfigs);

    const invStatusValues = submit
    ? [strategy.inventoryStatus.initial, strategy.inventoryStatus.draft, strategy.inventoryStatus.submit]
    : [strategy.inventoryStatus.initial, strategy.inventoryStatus.draft];

    const invStatusCodes = await fetchInventoryStatusCodes(tx, invStatusValues);

    return { codes, invStatusCodes };
}

function validateSubmitPayload(
    tyres,
    noOfTyres,
    { orderType, requireAmounts = false } = {}
) {
    if (!Array.isArray(tyres))
        throw AppError.badRequest("Tyres must be an array");

    // Tyres are mandatory only when submitting
    if (requireAmounts && !tyres.length)
        throw AppError.badRequest("Tyres array is required for submit");

    // Exact tyre count is mandatory only when submitting
    if (requireAmounts && tyres.length !== noOfTyres) {
        throw AppError.badRequest(
            `Tyre count mismatch. Expected: ${noOfTyres}, Found: ${tyres.length}. Balance: ${noOfTyres - tyres.length}`
        );
    }

    // Amount validation only on submit
    if (!requireAmounts || orderType !== "Scrap") return;

    for (const tyre of tyres) {
        if (orderType === "Claim") {
            if (tyre.claimAmount == null || tyre.claimAmount < 0) {
                throw AppError.badRequest(
                    `Claim amount required for tyre: ${tyre.tyreId}`
                );
            }
        } else if (tyre.saleAmount == null || tyre.saleAmount < 0) {
            throw AppError.badRequest(
                `${orderType} amount required for tyre: ${tyre.tyreId}`
            );
        }
    }
}

async function markTyresInventoryStatus(tx, tyreIds, inventoryStatusId, createdBy) {
    if (!tyreIds.length) return;
    await tx.MST_FLT_Tyre_Master.updateMany({
        where: { id: { in: tyreIds } },
        data: {
            inventoryStatusId,
            updateBy: createdBy,
            updateAt: new Date(),
        },
    });
}

function buildDetailRows(orderId, tyres, saleRemarks = null, masterTyresMap = null) {
    return tyres.map((t) => {
        const master = masterTyresMap ? masterTyresMap.get(t.tyreId) : null;
        return {
            orderId,
            tyreId:       t.tyreId,
            saleAmount:   t.saleAmount   != null ? Number(t.saleAmount)   : null,
            claimAmount:  t.claimAmount  != null ? Number(t.claimAmount)  : null,
            remarks:      t.remarks || saleRemarks || null,
            initialDepth: t.initialDepth != null ? Number(t.initialDepth) : (t.iniatialDepth != null ? Number(t.iniatialDepth) : (master?.initialDepth != null ? Number(master.initialDepth) : null)),
            currentDepth: t.currentDepth != null ? Number(t.currentDepth) : (master?.currentDepth != null ? Number(master.currentDepth) : null),
            initialKm:    t.initialKm != null ? Number(t.initialKm) : (t.initialKms != null ? Number(t.initialKms) : (master?.initialKm != null ? Number(master.initialKm) : null)),
            currentKm:    t.currentKm != null ? Number(t.currentKm) : (t.currentKms != null ? Number(t.currentKms) : (master?.currentKms != null ? Number(master.currentKms) : null)),
        };
    });
}

async function insertOrderDetailsSafe(tx, details) {
    if (!details?.length) return;
    try {
        await batchInsertSafe(tx, "FLT_Tyre_Order_Transaction_Detail", details);
    } catch (err) {
        const { v4: uuidv4 } = require("uuid");
        for (const row of details) {
            await tx.$executeRawUnsafe(
                `INSERT INTO "FLT_Tyre_Order_Transaction_Detail" 
                ("id", "orderId", "tyreId", "saleAmount", "claimAmount", "remarks", "initialDepth", "currentDepth", "initialKm", "currentKm") 
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
                row.id || uuidv4(),
                row.orderId,
                row.tyreId,
                row.saleAmount ?? null,
                row.claimAmount ?? null,
                row.remarks ?? null,
                row.initialDepth ?? null,
                row.currentDepth ?? null,
                row.initialKm ?? null,
                row.currentKm ?? null
            );
        }
    }
}

function buildOrderData(fields, statusId) {
    return {
        billNo:        fields.billNo       ?? null,
        billDate:      fields.billDate     ?? new Date(),
        vendorId:      fields.vendorId,
        locationId:    fields.locationId,
        storeId:       fields.storeId,
        orderType:     fields.orderType    ?? undefined,
        noOfTyres:     fields.noOfTyres,
        balanceQty:    fields.balanceQty,
        scrapDate:     new Date(fields.scrapDate),
        saleRemarks:   fields.saleRemarks  || null,
        statusId,
        companyId:     fields.companyId,
        clientId:      fields.clientId,
        createdById:   fields.createdById,
        createdByRole: fields.createdByRole,
        createdBy:     fields.createdBy,
        ...(fields.updateBy ? { updateBy: fields.updateBy, updateAt: new Date() } : {}),
    };
}

function extractItemDetails(orderTyres) {
    const first = orderTyres[0];
    if (!first?.tyre?.tyreItem) throw AppError.notFound("Item details not found for tyre");

    const { itemGroupId, itemSubGroupId, uom, id: itemId, itemCode } = first.tyre.tyreItem;
    if (!itemGroupId)    throw AppError.notFound("Item group not found");
    if (!itemSubGroupId) throw AppError.notFound("Item sub group not found");

    return { itemGroupId, itemSubGroupId, uom, itemId, itemCode };
}

async function fetchOrderWithTyres(tx, orderId) {
    return tx.FLT_Tyre_Order_Transaction.findFirst({
        where: { id: orderId },
           include: {
            tyres: {
                include: {
                    tyre: { include: { stockStatus: true, inventoryStatus: true, tyreItem: true } },
                },
            },
        },
    });
}

async function generateBillNo(tx, { typeId, locationId, clientId, companyId }) {
    return CommonUtility.generatePrefixNumber({ typeId, branchId: locationId, clientId, companyId, tx });
}

async function resolveBillNo(tx, { submit, existing, codes, strategy, locationId, clientId, companyId }) {
    if (existing?.billNo) return existing.billNo;
    if (!submit) return null;
    return generateBillNo(tx, { typeId: codeId(codes, strategy.billDocType), locationId, clientId, companyId });
}

/** Applies the same partial update to several tyres, each with its own data (per-tyre cost/life differ). */
async function updateTyresIndividually(tx, updates, buildData, createdBy) {
    await Promise.all(
        updates.map(({ tyreId, ...rest }) =>
            tx.MST_FLT_Tyre_Master.update({
                where: { id: tyreId },
                data:  { ...buildData(rest), updateBy: createdBy, updateAt: new Date() },
            })
        )
    );
}

async function createInvTxnWithDetails(tx, { order, docType, trxDate, itemDetails, stockStatusId, companyId, clientId, user }) {
    const { itemGroupId, itemSubGroupId, uom, itemId, itemCode } = itemDetails;

    const invTxn = await createInventoryTransaction(tx, {
        docType,
        docNumber:  order.billNo,
        trxDate,
        itemGroupId,
        locationId: order.locationId,
        storeId:    order.storeId,
        companyId,
        clientId,
        user,
        documentId: order.id,
    });

    await batchInsertSafe(tx, "INV_TRX_Detail",
        order.tyres.map(({ tyre }) => ({
            transactionId: invTxn.id,
            itemSubGroupId,
            itemId,
            itemCode:      itemCode || null,
            qty:           1,
            uom:           uom || "NOS",
            inventoryStatusId: tyre.inventoryStatusId,
            stockStatusId,
        }))
    );

    return invTxn;
}

function validateTyreForDispatch(tyre, orderType, cost) {
    // if (orderType === "Scrap") {
    //     if (tyre.stockStatus?.status !== "Not Useable")
    //         throw AppError.badRequest(`Tyre ${tyre.tyreNumber} is not marked 'Not Useable'. Cannot scrap.`);
    //     if (tyre.status?.codeValue === "Scrapped")
    //         throw AppError.badRequest(`Tyre ${tyre.tyreNumber} is already scrapped`);
    // }

    // if (orderType === "Remould") {
    //     if (tyre.status?.codeValue !== "Stock")
    //         throw AppError.badRequest(`Tyre ${tyre.tyreNumber} must be in Stock to send for remoulding`);
    // }

    // if (orderType === "Claim") {
    //     if (tyre.status?.codeValue !== "Stock")
    //         throw AppError.badRequest(`Tyre ${tyre.tyreNumber} must be in Stock to raise a claim`);
    //     if (tyre.status?.codeValue === "Claimed")
    //         throw AppError.badRequest(`Tyre ${tyre.tyreNumber} is already claimed`);
    // }
}

function getTyreKms(tyre) {
    return tyre.totalKms ?? tyre.currentKms ?? null;
}

function buildSpecialTyreHistoryRows(order) {
    const eventDate = new Date(order.scrapDate);

    if (order.orderType === "Scrap") {
        return {
            table: "MST_FLT_Tyre_Scrap",
            rows: order.tyres.map(({ tyre, saleAmount, remarks }) => ({
                tyreId: tyre.id,
                orderNo: order.billNo,
                scrapDate: eventDate,
                locationId: order.locationId,
                storeId: order.storeId,
                kmsAtScrap: getTyreKms(tyre),
                nsdAtScrap: tyre.currentDepth ?? null,
                scrapValue: saleAmount,
                vendorId: order.vendorId,
                remarks: remarks || order.saleRemarks || null,
            })),
        };
    }

    if (order.orderType === "Remould") {
        return {
            table: "MST_FLT_Tyre_Remould",
            rows: order.tyres.map(({ tyre, saleAmount, remarks }) => ({
                tyreId: tyre.id,
                orderNo: order.billNo,
                remouldDate: eventDate,
                kmsAtRemould: getTyreKms(tyre),
                nsdAtRemould: tyre.currentDepth ?? null,
                locationId: order.locationId,
                storeId: order.storeId,
                vendorId: order.vendorId,
                remouldCost: saleAmount,
                remarks: remarks || order.saleRemarks || null,
            })),
        };
    }

    if (order.orderType === "Claim") {
        return {
            table: "MST_FLT_Tyre_Claim",
            rows: order.tyres.map(({ tyre, claimAmount, remarks }) => ({
                tyreId: tyre.id,
                orderNo: order.billNo,
                claimDate: eventDate,
                vendorId: order.vendorId,
                locationId: order.locationId,
                storeId: order.storeId,
                kmsAtClaim: getTyreKms(tyre),
                nsdAtClaim: tyre.currentDepth ?? null,
                claimAmount,
                remarks: remarks || order.saleRemarks || null,
            })),
        };
    }

    throw AppError.badRequest(`Unsupported order type: ${order.orderType}`);
}

/**
 * Common inventory allocation for tyre order submit (Available -> Allocated).
 * Moves serials, lots, and on-hand headers from Available to Allocated,
 * creates the inventory transaction (INV_TRX_*), records special tyre history,
 * and updates tyre master stockStatusId to Allocated.
 */
async function allocateTyreOrderInventory(
    tx,
    order,
    { stockStatuses, invStatusCodes, companyId, clientId, createdBy, user }
) {
    if (!order.tyres || !order.tyres.length) return null;

    const availableStatus = stockStatuses["Available"];
    const allocatedStatus = stockStatuses["Allocated"];

    if (!availableStatus || !allocatedStatus) {
        throw AppError.notFound("Stock statuses Available and/or Allocated not found");
    }

    const availableStatusId = availableStatus.id;
    const allocatedStatusId = allocatedStatus.id;
    const strategy = getStrategy(order.orderType);
    const submitInventoryStatusId = invStatusCodes ? isId(invStatusCodes, strategy.inventoryStatus.submit) : null;

    // 1. Validate tyres
    for (const { tyre, saleAmount, claimAmount } of order.tyres) {
        if (order.orderType === "Scrap") {
            if (saleAmount == null || saleAmount < 0) {
                throw AppError.badRequest(`Scrap amount required for tyre: ${tyre.tyreNumber}`);
            }
        } else if (order.orderType === "Claim") {
            if (claimAmount == null || claimAmount < 0) {
                throw AppError.badRequest(`Claim amount required for tyre: ${tyre.tyreNumber}`);
            }
        }

        if (tyre.stockStatusId && tyre.stockStatusId !== availableStatusId) {
            const currentStatusName = tyre.stockStatus?.status || "Non-Available";
            throw AppError.badRequest(
                `Tyre ${tyre.tyreNumber} is not Available (current stock status: ${currentStatusName}). Only Available tyres can be submitted.`
            );
        }
    }

    // 2. Create common Inventory Transaction for submit / allocation
    const invTxn = await createInventoryTransaction(tx, {
        docType: strategy.dispatchDocType || "Tyre Order",
        docNumber: order.billNo,
        trxDate: new Date(order.scrapDate || Date.now()),
        itemGroupId: order.tyres[0]?.tyre?.tyreItem?.itemGroupId,
        locationId: order.locationId,
        storeId: order.storeId,
        companyId,
        clientId,
        user,
        documentId: order.id,
    });

    const txnLotData = [];
    const txnSerialData = [];
    const txnItemData = [];
    const allTyreIds = [];

    // Group order tyres by itemId
    const tyresByItem = new Map();
    for (const { tyre } of order.tyres) {
        allTyreIds.push(tyre.id);
        const key = tyre.tyreItemId;
        if (!tyresByItem.has(key)) {
            tyresByItem.set(key, []);
        }
        tyresByItem.get(key).push(tyre);
    }

    for (const [itemId, tyreList] of tyresByItem) {
        const serialNos = tyreList.map((t) => t.tyreNumber);

        // Fetch serials in Available status with their current onHand and lot relations
        const availableSerials = await tx.INV_OnHand_Serial.findMany({
            where: {
                itemId,
                serialNo: { in: serialNos },
                stockStatusId: availableStatusId,
            },
            include: { onHandInventory: true, onHandInventoryLot: true },
        });

        if (availableSerials.length < serialNos.length) {
            const foundNos = availableSerials.map((s) => s.serialNo);
            const missing = serialNos.filter((sn) => !foundNos.includes(sn));
            throw AppError.unprocessable(
                `Available inventory serial not found for tyre(s): ${missing.join(", ")}`
            );
        }

        for (const serial of availableSerials) {
            // 1. Resolve source on-hand header
            let sourceOnHand = serial.onHandInventory;
            if (!sourceOnHand || sourceOnHand.stockQty <= 0) {
                sourceOnHand = await tx.INV_OnHand_Header.findFirst({
                    where: {
                        itemId,
                        locationId: serial.locationId || order.locationId,
                        storeId: serial.storeId || order.storeId,
                        companyId,
                        stockStatusId: availableStatusId,
                        stockQty: { gt: 0 },
                    },
                });
            }

            if (!sourceOnHand) {
                throw AppError.unprocessable(
                    `Insufficient available on-hand stock for item ${itemId} at location ${serial.locationId || order.locationId}`
                );
            }

            const fromInvStatusId = sourceOnHand.inventoryStatusId || serial.inventoryStatusId;
            const targetInvStatusId = submitInventoryStatusId || fromInvStatusId;
            const locId = serial.locationId || sourceOnHand.locationId || order.locationId;
            const strId = serial.storeId || sourceOnHand.storeId || order.storeId;

            // 2. Resolve source lot
            let lot = serial.onHandInventoryLot;
            if (!lot) {
                lot = await tx.INV_OnHand_Lot.findFirst({
                    where: {
                        itemId,
                        locationId: locId,
                        storeId: strId,
                        stockStatusId: availableStatusId,
                        qty: { gt: 0 },
                    },
                });
            }
            if (!lot) {
                throw AppError.badRequest(`Serial ${serial.serialNo} has no associated lot with available stock`);
            }

            // 3. Upsert target on-hand header in Allocated status FIRST
            const targetOnHand = await tx.INV_OnHand_Header.upsert({
                where: {
                    itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                        itemId,
                        locationId: locId,
                        storeId: strId,
                        inventoryStatusId: targetInvStatusId,
                        stockStatusId: allocatedStatusId,
                        companyId,
                    },
                },
                update: { stockQty: { increment: 1 } },
                create: {
                    clientId,
                    companyId,
                    itemId,
                    itemGroupId: sourceOnHand.itemGroupId,
                    itemSubGroupId: sourceOnHand.itemSubGroupId,
                    locationId: locId,
                    storeId: strId,
                    stockQty: 1,
                    uom: sourceOnHand.uom || "NOS",
                    inventoryStatusId: targetInvStatusId,
                    stockStatusId: allocatedStatusId,
                },
            });

            // 4. Upsert target lot in Allocated status
            const targetLot = await tx.INV_OnHand_Lot.upsert({
                where: {
                    itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                        itemId: lot.itemId,
                        locationId: locId,
                        storeId: strId,
                        lotNo: lot.lotNo,
                        inventoryStatusId: targetInvStatusId,
                        stockStatusId: allocatedStatusId,
                    },
                },
                update: {
                    qty: { increment: 1 },
                    totalValue: { increment: lot.rate },
                },
                create: {
                    onHandInventoryId: targetOnHand.id,
                    itemGroupId: sourceOnHand.itemGroupId,
                    itemSubGroupId: sourceOnHand.itemSubGroupId,
                    itemId: lot.itemId,
                    itemCode: lot.itemCode,
                    locationId: locId,
                    storeId: strId,
                    lotNo: lot.lotNo,
                    qty: 1,
                    rate: lot.rate,
                    totalValue: lot.rate,
                    inventoryStatusId: targetInvStatusId,
                    stockStatusId: allocatedStatusId,
                },
            });

            // 5. Repoint serial to targetOnHand and targetLot FIRST (before decrementing source)
            await tx.INV_OnHand_Serial.update({
                where: { id: serial.id },
                data: {
                    stockStatusId: allocatedStatusId,
                    inventoryStatusId: targetInvStatusId,
                    onHandInventoryId: targetOnHand.id,
                    onHandInventoryLotId: targetLot.id,
                },
            });

            // 6. Decrement source lot safely
            await tx.INV_OnHand_Lot.updateMany({
                where: { id: lot.id, qty: { gte: 1 } },
                data: {
                    qty: { decrement: 1 },
                    totalValue: { decrement: lot.rate },
                },
            });

            // 7. Decrement source on-hand header safely
            await updateOnHandAggregate(tx, {
                itemId,
                locationId: locId,
                storeId: strId,
                inventoryStatusId: fromInvStatusId,
                stockStatusId: availableStatusId,
                companyId,
                qty: 1,
                operation: "decrement",
            });

            txnLotData.push({
                transactionId: invTxn.id,
                lotNum: lot.lotNo,
                qty: 1,
                rate: lot.rate,
                itemId: lot.itemId,
            });

            txnSerialData.push({
                transactionId: invTxn.id,
                itemId,
                serialNo: serial.serialNo,
            });

            txnItemData.push({
                transactionId: invTxn.id,
                itemId,
                itemSubGroupId: sourceOnHand.itemSubGroupId,
                qty: 1,
                uom: sourceOnHand.uom || "NOS",
                inventoryStatusId: targetInvStatusId,
                stockStatusId: allocatedStatusId,
            });
        }
    }

    if (txnLotData.length) {
        await batchInsertSafe(tx, "INV_TRX_Lot", txnLotData);
    }
    if (txnSerialData.length) {
        await batchInsertSafe(tx, "INV_TRX_Serial", txnSerialData);
    }
    if (txnItemData.length) {
        await batchInsertSafe(tx, "INV_TRX_Detail", txnItemData);
    }

    // 3. Update tyre master stock status to Allocated
    await tx.MST_FLT_Tyre_Master.updateMany({
        where: { id: { in: allTyreIds } },
        data: {
            stockStatusId: allocatedStatusId,
            ...(submitInventoryStatusId ? { inventoryStatusId: submitInventoryStatusId } : {}),
            updateBy: createdBy || user?.name || "System",
            updateAt: new Date(),
        },
    });

    // 4. Create special history records (Scrap / Remould / Claim)
    const specialHistory = buildSpecialTyreHistoryRows(order);
    if (specialHistory && specialHistory.rows?.length) {
        await batchInsertSafe(tx, specialHistory.table, specialHistory.rows);
    }

    return { inventoryTransactionId: invTxn?.id || null };
}

async function executeClose(
    tx,
    order,
    stockStatusCodes,
    invStatusCodes,
    { clientId, companyId, createdById, createdByRole, createdBy, user }
) {
    const strategy = getStrategy(order.orderType);
    const closeDate = new Date();
    const itemDetails = extractItemDetails(order.tyres);

    const closeStockStatusId = ssId(stockStatusCodes, strategy.close.stockStatusValue);
    const closeInventoryStatusId = isId(invStatusCodes, strategy.inventoryStatus.close);
    const submitInventoryStatusId = isId(invStatusCodes, strategy.inventoryStatus.submit);

    await moveOrderOnHandStatusCombined(tx, order, {
        fromInventoryStatusId: submitInventoryStatusId,
        toInventoryStatusId: closeInventoryStatusId,
        toStockStatusId: closeStockStatusId,
        docType: strategy.closeDocType + "-CLOSE",
        trxDate: closeDate,
        companyId, clientId, user,
    });

    const tyreIds = [];
    let totalAmount = 0;

    for (const { tyre, saleAmount } of order.tyres) {
        if (order.orderType === "Scrap") {
            if (saleAmount == null || saleAmount < 0) {
                throw AppError.badRequest(
                    `${strategy.close.amountLabel} amount required for tyre: ${tyre.tyreNumber}`
                );
            }
            totalAmount += saleAmount;
        }

        tyreIds.push(tyre.id);
    }

    if (order.orderType === "Scrap") {
        await tx.MST_FLT_Tyre_Master.updateMany({
            where: { id: { in: tyreIds } },
            data: {
                stockStatusId: closeStockStatusId,
                inventoryStatusId: closeInventoryStatusId,
                currentVehicleId: null,
                currentLocationId: order.locationId,
                updateBy: createdBy,
                updateAt: new Date(),
            },
        });
    } else {
        await tx.MST_FLT_Tyre_Master.updateMany({
            where: { id: { in: tyreIds } },
            data: {
                stockStatusId: closeStockStatusId,
                inventoryStatusId: closeInventoryStatusId,
                currentLocationId: order.locationId,
                updateBy: createdBy,
                updateAt: new Date(),
            },
        });
    }

    const invTxn = await createInvTxnWithDetails(tx, {
        order,
        docType: strategy.closeDocType,
        trxDate: closeDate,
        itemDetails,
        stockStatusId: closeStockStatusId,
        companyId,
        clientId,
        user,
    });

    const tyreGroups = new Map();

    for (const { tyre, remarks } of order.tyres) {
        const key = tyre.tyreItemId;

        if (!tyreGroups.has(key)) {
            tyreGroups.set(key, {
                itemId: tyre.tyreItemId,
                itemName: tyre.tyreItem?.itemCode || tyre.tyreItem?.itemName || null,
                uom: tyre.tyreItem?.uom || "NOS",
                serialNos: [],
                remarks: [],
            });
        }

        const group = tyreGroups.get(key);
        group.serialNos.push(tyre.tyreNumber);
        if (remarks) group.remarks.push(remarks);
    }

    const isReturnable = order.orderType !== "Scrap";

    const gatePassItems = Array.from(tyreGroups.values()).map((group) => ({
        itemId: group.itemId,
        itemName: group.itemName,
        inventoryStatusId: closeInventoryStatusId,
        stockStatusId: closeStockStatusId,
        uom: group.uom,
        dispatchQty: group.serialNos.length,
        reason: order.orderType,
        remark: group.remarks.length ? group.remarks.join("; ") : (order.saleRemarks || null),
        serialNos: group.serialNos,
    }));

    await gatePassService.addGatePass({
        locationId: order.locationId,
        storeId: order.storeId,
        vendorId: order.vendorId,
        remarks: order.saleRemarks,
        totalValue: 0,
        isReturnable,
        orderType: order.orderType,
        companyId,
        clientId,
        createdByRole,
        createdById,
        createdBy,
        items: gatePassItems,
    }, tx);

    return {
        [strategy.close.resultKey]: totalAmount,
        inventoryTransactionId: invTxn?.id || null,
    };
}

tyreOrderService.createTyreOrder = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                submit = false, vendorId, locationId, storeId,
                orderType, noOfTyres, balanceQty, scrapDate, saleRemarks,
                tyres, clientId, companyId, createdById, createdByRole, createdBy, user,
            } = body;

            if (!vendorId)   throw AppError.badRequest("Vendor is required");
            if (!locationId) throw AppError.badRequest("Location is required");
            if (!storeId)    throw AppError.badRequest("Store is required");
            if (!orderType)  throw AppError.badRequest("Order type is required");
            if (!noOfTyres)  throw AppError.badRequest("No of tyres is required");
            if (!scrapDate)  throw AppError.badRequest("Scrap date is required");

            validateSubmitPayload(tyres, noOfTyres, { orderType, requireAmounts: submit });

            const strategy = getStrategy(orderType);
            const { codes, invStatusCodes } = await loadOrderCodes(tx, strategy, { submit, includeDraftStatus: true });
            const stockStatuses = submit ? await fetchRequiredStockStatuses(tx, ["Available", "Allocated"]) : null;

            const billNo = await resolveBillNo(tx, {
                submit, existing: null, codes, strategy, locationId, clientId, companyId,
            });

            const order = await tx.FLT_Tyre_Order_Transaction.create({
                data: buildOrderData({
                    billNo, vendorId, locationId, storeId, orderType, noOfTyres,
                    balanceQty: submit ? 0 : (balanceQty ?? noOfTyres),
                    scrapDate, saleRemarks, clientId, companyId, createdById, createdByRole, createdBy,
                }, submit ? codeId(codes, "TyreOrderStatus_Submitted") : codeId(codes, "TyreOrderStatus_Draft")),
            });

            if (Array.isArray(tyres) && tyres.length) {
                const tyreIds = tyres.map((t) => t.tyreId).filter(Boolean);
                let masterTyresMap = null;
                if (tyreIds.length) {
                    const masterTyres = await tx.MST_FLT_Tyre_Master.findMany({
                        where: { id: { in: tyreIds } },
                        select: { id: true, initialDepth: true, currentDepth: true, initialKm: true, currentKms: true },
                    });
                    masterTyresMap = new Map(masterTyres.map((m) => [m.id, m]));
                }
                await insertOrderDetailsSafe(tx,
                    buildDetailRows(order.id, tyres, saleRemarks, masterTyresMap)
                );
            }

            let submitResult = null;
            if (submit) {
                const orderWithTyres = await fetchOrderWithTyres(tx, order.id);

                submitResult = await allocateTyreOrderInventory(tx, orderWithTyres, {
                    stockStatuses,
                    invStatusCodes,
                    companyId,
                    clientId,
                    user,
                    createdBy,
                });

                await CommonUtility.generateApprovalFlow({
                    documentTypeName: "TyreOrder",
                    documentDate: order.scrapDate,
                    amount: 0,
                    documentId: order.id,
                    clientId,
                    createdById,
                    createdByRole,
                    companyId,
                    branchId: locationId,
                    tx,
                });
            }

            return {
                message: submit ? "Tyre order submitted successfully" : "Tyre order saved as draft successfully",
                data: { orderId: order.id, billNo, ...(submitResult || {}) },
            };
        });
    } catch (err) {
        throw commonHandler(err, "TyreOrder", "createTyreOrder");
    }
};

tyreOrderService.updateTyreOrder = async (orderId, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                submit = false, vendorId, locationId, storeId,
                noOfTyres, balanceQty, scrapDate, saleRemarks,
                tyres, clientId, companyId, createdById, createdByRole, createdBy, updateBy, user,
            } = body;

            const existing = await tx.FLT_Tyre_Order_Transaction.findFirst({
                where: { id: orderId, clientId, companyId, deleted: false },
                include: { status: true, tyres: { select: { tyreId: true } } },
            });
            if (!existing) throw AppError.notFound("Tyre order not found");

            if (existing.status?.codeValue !== "Draft")
                throw AppError.badRequest(`Order cannot be edited. Current status: ${existing.status?.codeValue}`);

            const updatedNoOfTyres = noOfTyres ?? existing.noOfTyres;
            validateSubmitPayload(tyres, updatedNoOfTyres, { orderType: existing.orderType, requireAmounts: submit }); 

            const strategy = getStrategy(existing.orderType);
            const { codes, invStatusCodes } = await loadOrderCodes(tx, strategy, { submit, includeDraftStatus: false });
            const stockStatuses = submit ? await fetchRequiredStockStatuses(tx, ["Available", "Allocated"]) : null;

            const billNo = await resolveBillNo(tx, {
                submit, existing, codes, strategy,
                locationId: locationId || existing.locationId,
                clientId, companyId,
            });

            await tx.FLT_Tyre_Order_Transaction.update({
                where: { id: orderId },
                data: buildOrderData({
                    billNo,
                    vendorId:    vendorId    || existing.vendorId,
                    locationId:  locationId  || existing.locationId,
                    storeId:     storeId     || existing.storeId,
                    noOfTyres:   updatedNoOfTyres,
                    balanceQty:  submit ? 0 : (balanceQty ?? existing.balanceQty),
                    scrapDate:   scrapDate   || existing.scrapDate,
                    saleRemarks: saleRemarks ?? existing.saleRemarks,
                    clientId, companyId, createdById, createdByRole, createdBy, updateBy,
                }, submit ? codeId(codes, "TyreOrderStatus_Submitted") : existing.statusId),
            });

            await tx.FLT_Tyre_Order_Transaction_Detail.deleteMany({ where: { orderId } });
            if (Array.isArray(tyres) && tyres.length) {
                const tyreIds = tyres.map((t) => t.tyreId).filter(Boolean);
                let masterTyresMap = null;
                if (tyreIds.length) {
                    const masterTyres = await tx.MST_FLT_Tyre_Master.findMany({
                        where: { id: { in: tyreIds } },
                        select: { id: true, initialDepth: true, currentDepth: true, initialKm: true, currentKms: true },
                    });
                    masterTyresMap = new Map(masterTyres.map((m) => [m.id, m]));
                }
                await insertOrderDetailsSafe(tx,
                    buildDetailRows(orderId, tyres, saleRemarks, masterTyresMap)
                );
            }

            let submitResult = null;
            if (submit) {
                const orderWithTyres = await fetchOrderWithTyres(tx, orderId);

                submitResult = await allocateTyreOrderInventory(tx, orderWithTyres, {
                    stockStatuses,
                    invStatusCodes,
                    companyId,
                    clientId,
                    user,
                    createdBy: updateBy || createdBy,
                });

                await CommonUtility.generateApprovalFlow({
                    documentTypeName: "TyreOrder",
                    documentDate: orderWithTyres.scrapDate,
                    amount: 0,
                    documentId: orderWithTyres.id,
                    clientId,
                    createdById,
                    createdByRole,
                    companyId,
                    branchId: locationId || existing.locationId,
                    tx,
                });
            }

            return {
                message: submit ? "Tyre order updated and submitted successfully" : "Tyre order updated successfully",
                data: { orderId, billNo, ...(submitResult || {}) },
            };
        });
    } catch (err) {
        throw commonHandler(err, "TyreOrder", "updateTyreOrder");
    }
};

tyreOrderService.closeTyreOrder = async (orderId, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const { clientId, companyId, createdById, createdByRole, createdBy, user, tyres } = body;

            const order = await tx.FLT_Tyre_Order_Transaction.findFirst({
                where: { id: orderId, clientId, companyId, deleted: false },
                include: {
                    status: true,
                    tyres: {
                        include: {
                            tyre: { include: { stockStatus: true, inventoryStatus: true, tyreItem: true } },
                        },
                    },
                },
            });
            if (!order) throw AppError.notFound("Tyre order not found");

            const allowedStatuses = ["Submitted", "Approved"];
            if (!allowedStatuses.includes(order.status?.codeValue)) {
                throw AppError.badRequest(`Order cannot be closed. Current status: ${order.status?.codeValue}`);
            }

            if (Array.isArray(tyres) && tyres.length) {
                await Promise.all(
                    tyres.map(async ({ tyreId, saleAmount, claimAmount, remarks, initialDepth, iniatialDepth, currentDepth, initialKm, initialKms, currentKm, currentKms }) => {
                        const resolvedInitialDepth = initialDepth != null ? Number(initialDepth) : (iniatialDepth != null ? Number(iniatialDepth) : undefined);
                        const resolvedCurrentDepth = currentDepth != null ? Number(currentDepth) : undefined;
                        const resolvedInitialKm = initialKm != null ? Number(initialKm) : (initialKms != null ? Number(initialKms) : undefined);
                        const resolvedCurrentKm = currentKm != null ? Number(currentKm) : (currentKms != null ? Number(currentKms) : undefined);

                        const updateData = {
                            ...(saleAmount  != null ? { saleAmount: Number(saleAmount) }  : {}),
                            ...(claimAmount != null ? { claimAmount: Number(claimAmount) } : {}),
                            ...(remarks ? { remarks } : {}),
                            ...(resolvedInitialDepth !== undefined ? { initialDepth: resolvedInitialDepth } : {}),
                            ...(resolvedCurrentDepth !== undefined ? { currentDepth: resolvedCurrentDepth } : {}),
                            ...(resolvedInitialKm !== undefined ? { initialKm: resolvedInitialKm } : {}),
                            ...(resolvedCurrentKm !== undefined ? { currentKm: resolvedCurrentKm } : {}),
                        };

                        try {
                            await tx.FLT_Tyre_Order_Transaction_Detail.updateMany({
                                where: { orderId, tyreId },
                                data: updateData,
                            });
                        } catch (err) {
                            const sets = [];
                            const params = [orderId, tyreId];
                            let pIdx = 3;
                            for (const [k, v] of Object.entries(updateData)) {
                                sets.push(`"${k}" = $${pIdx++}`);
                                params.push(v);
                            }
                            if (sets.length) {
                                await tx.$executeRawUnsafe(
                                    `UPDATE "FLT_Tyre_Order_Transaction_Detail" SET ${sets.join(", ")} WHERE "orderId" = $1 AND "tyreId" = $2`,
                                    ...params
                                );
                            }
                        }
                    })
                );
            }

            const orderWithTyres = await fetchOrderWithTyres(tx, orderId);

            const strategy = getStrategy(order.orderType);
            const codes = await fetchQuickCodes(tx, strategy.closeCodes);
            const stockStatusCodes = await fetchRequiredStockStatuses(tx, strategy.stockStatusValues);  
            if (stockStatusCodes["Issue To Vendor"]) {
                stockStatusCodes["Issued To Vendor"] = stockStatusCodes["Issue To Vendor"];
            }  
            const invStatusCodes = await fetchInventoryStatusCodes(tx, [
                strategy.inventoryStatus.submit,  
                strategy.inventoryStatus.close,
            ]);

            const closeResult = await executeClose(tx, orderWithTyres, stockStatusCodes, invStatusCodes, { 
                clientId, companyId, createdById, createdByRole, createdBy, user,
            });

            await tx.FLT_Tyre_Order_Transaction.update({
                where: { id: orderId },
                data: {
                    statusId: codeId(codes, "TyreOrderStatus_Dispatched"),
                    updateBy: createdBy,
                    updateAt: new Date(),
                },
            });

            return {
                message: `Tyre ${order.orderType.toLowerCase()} order closed successfully`,
                data: { orderId, billNo: order.billNo, ...closeResult },
            };
        });
    } catch (err) {
        throw commonHandler(err, "TyreOrder", "closeTyreOrder");
    }
};

module.exports = tyreOrderService;
module.exports.getStrategy = getStrategy;
module.exports.fetchInventoryStatusCodes = fetchInventoryStatusCodes;     
module.exports.moveOrderOnHandStatusCombined = moveOrderOnHandStatusCombined;
module.exports.isId = isId;                                               
module.exports.ssId = ssId; 