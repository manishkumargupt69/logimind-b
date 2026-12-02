const internalStockTransferService = {};
const prisma = require("../../../../shared/prisma/prisma");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const {
  recordInventoryIssue,
  recordInventoryStatusChange,
} = require("../../inventory/onHandInventoryDayWiseHelper");
const {
  TRANSACTION_TIMEOUT,
  batchInsertSafe,
  fetchRequiredQuickCodes,
  fetchRequiredStockStatuses,
  fetchRequiredInventoryStatuses,
  processLotWithSerials,
  processFIFOLots,
  updateOnHandAggregate,
  createInventoryTransaction,
} = require("../../inventory/inventoryCommonHelper");
const { pick } = require("lodash");
const internalStockTransferRepository = require("./internalStockTransfer.repository");
const {
  findDuplicates,
  prepareIstnLines,
  buildIstnSerialRows,
  buildIstnDispatchSerialRows,
  buildIstnReceiveSerialRows,
  buildGcData,
} = require("./internalStockTransfer.mapper");
const { createVoucher } = require("../../../../shared/helpers/accountVoucherHelper");

const ENABLE_ISTN_DISPATCH_VOUCHER = false;
const ISTN_DISPATCH_VOUCHER_CONFIG = {
  debitAccountId: "",
  debitAccountName: "",
  debitAccountDescription: "",
  creditAccountDescription: "",
  narration: "Dispatch voucher for ISTN",
  remarks: "Auto voucher on dispatch",
};

function validateIstnScopeAccess(istn, scope = {}) {
  if (scope.clientId !== undefined && scope.clientId !== istn.clientId) {
    throw AppError.forbidden("You are not authorized to access this ISTN");
  }

  if (scope.companyId !== undefined && scope.companyId !== istn.companyId) {
    throw AppError.forbidden("You are not authorized to access this ISTN");
  }

  if (scope.fromLocationId !== undefined && scope.fromLocationId !== istn.fromLocationId) {
    throw AppError.forbidden("You can only dispatch STN created from your branch");
  }

  if (scope.toLocationId !== undefined && scope.toLocationId !== istn.toLocationId) {
    throw AppError.forbidden("You can only receive STN destined for your branch");
  }
}

function shouldCreateIstnDispatchVoucher(voucherConfig) {
  return Boolean(ENABLE_ISTN_DISPATCH_VOUCHER && voucherConfig?.debitAccountId);
}

function addVoucherAmount(amountMap, itemSubGroupId, amount) {
  const numericAmount = Number(amount || 0);
  if (!itemSubGroupId || !(numericAmount > 0)) return;
  amountMap.set(
    itemSubGroupId,
    Number(((amountMap.get(itemSubGroupId) || 0) + numericAmount).toFixed(2))
  );
}

async function createIstnDispatchVoucher(tx, { istn, voucherConfig, amountBySubGroup }) {
  if (!voucherConfig?.debitAccountId) {
    return null;
  }

  const existingVoucher = await tx.ACT_TRN_Voucher_Header.findFirst({
    where: {
      internalStockTransferId: istn.id,
      voucherType: "ISTN-DISPATCH",
      companyId: istn.companyId,
      clientId: istn.clientId,
    },
    select: { id: true },
  });

  if (existingVoucher) {
    throw AppError.badRequest("Dispatch voucher already exists for this ISTN");
  }

  const subgroupIds = [...amountBySubGroup.keys()];
  if (!subgroupIds.length) {
    return null;
  }

  const itemSubGroups = await tx.MST_INV_Item_Sub_Group.findMany({
    where: {
      id: { in: subgroupIds },
      companyId: istn.companyId,
      clientId: istn.clientId,
    },
    include: {
      ledger: true,
    },
  });

  const subgroupMap = new Map(itemSubGroups.map((row) => [row.id, row]));
  const totalAmount = subgroupIds.reduce(
    (sum, subgroupId) => sum + Number(amountBySubGroup.get(subgroupId) || 0),
    0
  );

  const voucherLines = [
    {
      accountId: voucherConfig.debitAccountId,
      accountName:
        voucherConfig.debitAccountName || voucherConfig.debitAccount?.accountName,
      entryType: "Debit",
      amount: Number(totalAmount.toFixed(2)),
      remarks:
        voucherConfig.debitAccountDescription ||
        `ISTN dispatch debit for ${istn.stnNo}`,
      branchId: istn.toLocationId,
    },
  ];

  for (const subgroupId of subgroupIds) {
    const subgroup = subgroupMap.get(subgroupId);
    if (!subgroup?.ledgerId) {
      return null;
    }

    const amount = Number(amountBySubGroup.get(subgroupId) || 0);
    if (!(amount > 0)) continue;

    voucherLines.push({
      accountId: subgroup.ledgerId,
      accountName: subgroup.ledger?.accountName || subgroup.itemSubGroupName,
      entryType: "Credit",
      amount: Number(amount.toFixed(2)),
      remarks:
        voucherConfig.creditAccountDescription ||
        `Inventory issue for ${subgroup.itemSubGroupName || subgroupId}`,
      branchId: istn.fromLocationId,
    });
  }

  return createVoucher({
    tx,
    voucherDate: new Date(),
    voucherType: "ISTN-DISPATCH",
    referenceType: "ISTN",
    referenceId: istn.id,
    referenceNumber: istn.stnNo,
    branchId: istn.branchId,
    companyId: istn.companyId,
    clientId: istn.clientId,
    narration:
      voucherConfig.narration ||
      `Dispatch voucher generated for ISTN ${istn.stnNo}`,
    remarks:
      voucherConfig.remarks ||
      `Auto-generated on dispatch for ISTN ${istn.stnNo}`,
    status: "POSTED",
    internalStockTransferId: istn.id,
    createdByRole: istn.createdByRole,
    createdById: istn.createdById,
    createdBy: istn.createdBy,
    lines: voucherLines,
  });
}

async function insertIstnSerials(tx, transferId, lines, bodyLines) {
  const allSerialData = buildIstnSerialRows(transferId, lines, bodyLines);

  if (allSerialData.length) {
    await batchInsertSafe(tx, "INV_STN_Serial", allSerialData);
  }
}

async function insertIstnDispatchSerials(tx, transferId, payloadLines, istnLines) {
  const allSerialData = buildIstnDispatchSerialRows(transferId, payloadLines, istnLines);

  if (allSerialData.length) {
    if (tx.INV_STN_Dispatch_Serial) {
      await batchInsertSafe(tx, "INV_STN_Dispatch_Serial", allSerialData);
    } else {
      console.warn("[ISTN] Model 'INV_STN_Dispatch_Serial' not found on Prisma client. Run 'npx prisma generate'.");
    }
  }
}

async function insertIstnReceiveSerials(tx, transferId, payloadLines, istnLines) {
  const allSerialData = buildIstnReceiveSerialRows(transferId, payloadLines, istnLines);

  if (allSerialData.length) {
    if (tx.INV_STN_Receive_Serial) {
      await batchInsertSafe(tx, "INV_STN_Receive_Serial", allSerialData);
    } else {
      console.warn("[ISTN] Model 'INV_STN_Receive_Serial' not found on Prisma client. Run 'npx prisma generate'.");
    }
  }
}

async function createTyreTransferRows(tx, { istn, itemId, serialNos, transferDate }) {
  if (!serialNos?.length) return;

  const tyres = await tx.MST_FLT_Tyre_Master.findMany({
    where: {
      tyreItemId: itemId,
      tyreNumber: { in: serialNos },
      companyId: istn.companyId,
      clientId: istn.clientId,
    },
    select: { id: true, totalKms: true, currentKms: true, currentDepth: true },
  });

  if (!tyres.length) return;

  await batchInsertSafe(tx, "MST_FLT_Tyre_Stock_Transfer", tyres.map((tyre) => ({
    tyreId: tyre.id,
    istnNo: istn.stnNo,
    transferDate: istn.stockTransferDate,
    fromLocationId: istn.fromLocationId,
    toLocationId: istn.toLocationId,
    fromStoreId: istn.fromStoreId,
    toStoreId: istn.toStoreId,
    kmsAtTransfer: tyre.totalKms ?? tyre.currentKms ?? null,
    nsdAtTransfer: tyre.currentDepth ?? null,
    remarks: istn.remarks || null,
  })));
}

async function markTyreTransferMilestone(tx, { istn, serialNos, dateField, dateValue, byField, byIdField, byValue, byIdValue }) {
  if (!serialNos?.length) return;

  const tyres = await tx.MST_FLT_Tyre_Master.findMany({
    where: {
      tyreNumber: { in: serialNos },
      companyId: istn.companyId,
      clientId: istn.clientId,
    },
    select: { id: true },
  });
  if (!tyres.length) return;

  await tx.MST_FLT_Tyre_Stock_Transfer.updateMany({
    where: {
      tyreId: { in: tyres.map((t) => t.id) },
      istnNo: istn.stnNo,
      [dateField]: null,
    },
    data: {
      [dateField]: dateValue,
      ...(byField ? { [byField]: byValue } : {}),
      ...(byIdField ? { [byIdField]: byIdValue } : {}),
    },
  });
}

async function refillAvailableFromAllocated(tx, params) {
  const {
    itemId,
    itemGroupId,
    itemSubGroupId,
    locationId,
    storeId,
    inventoryStatusId,
    companyId,
    clientId,
    refillQty,
    availableStatusId,
    allocatedStatusId,
    excludedLotIds = [],
  } = params;

  // Fetch serials to refill (excluding dispatched lots)
  const refillSerials = await tx.INV_OnHand_Serial.findMany({
    where: {
      locationId,
      storeId,
      stockStatusId: allocatedStatusId,
      itemId,
      inventoryStatusId,
      onHandInventoryLotId: {
        notIn: excludedLotIds,
      },
    },
    include: {
      onHandInventoryLot: true,
    },
    take: refillQty,
    orderBy: { createdAt: "asc" },
  });

  if (refillSerials.length !== refillQty) {
    throw AppError.unprocessable("Insufficient allocated serials to refill available");
  }

  // Get on-hand records
  const [availableOnHand, allocatedOnHand] = await Promise.all([
    tx.INV_OnHand_Header.findUnique({
      where: {
        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
          itemId,
          locationId,
          storeId,
          inventoryStatusId,
          stockStatusId: availableStatusId,
          companyId,
        },
      },
    }),
    tx.INV_OnHand_Header.findUnique({
      where: {
        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
          itemId,
          locationId,
          storeId,
          inventoryStatusId,
          stockStatusId: allocatedStatusId,
          companyId,
        },
      },
    }),
  ]);

  if (!availableOnHand || !allocatedOnHand) {
    throw AppError.notFound("On-hand records not found for refill");
  }

  // Group refill serials by lot
  const refillLotGroups = new Map();
  refillSerials.forEach((serial) => {
    const lotId = serial.onHandInventoryLotId;
    if (!lotId) throw AppError.badRequest(`Refill serial ${serial.serialNo} has no lot`);

    if (!refillLotGroups.has(lotId)) {
      refillLotGroups.set(lotId, {
        lot: serial.onHandInventoryLot,
        serials: [],
      });
    }
    refillLotGroups.get(lotId).serials.push(serial);
  });

  // Process refill by lot
  for (const [lotId, { lot, serials: lotSerials }] of refillLotGroups) {
    const refillLotQty = lotSerials.length;

    // Decrement Allocated lot
    const remainingLotQty = Number(lot.qty) - refillLotQty;

    if (remainingLotQty <= 0) {
      const deletedLot = await tx.INV_OnHand_Lot.deleteMany({
        where: { id: lot.id, qty: refillLotQty },
      });

      if (deletedLot.count !== 1) {
        throw AppError.unprocessable(`Allocated lot consumed during refill: ${lot.lotNo}`);
      }
    } else {
      const decAllocLot = await tx.INV_OnHand_Lot.updateMany({
        where: { id: lot.id, qty: { gte: refillLotQty } },
        data: {
          qty: { decrement: refillLotQty },
          totalValue: { decrement: refillLotQty * lot.rate },
        },
      });

      if (decAllocLot.count !== 1) {
        throw AppError.unprocessable(`Allocated lot consumed during refill: ${lot.lotNo}`);
      }
    }

    // Increment Available lot
    const availableLot = await tx.INV_OnHand_Lot.upsert({
      where: {
        itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
          itemId: lot.itemId,
          locationId,
          storeId,
          lotNo: lot.lotNo,
          inventoryStatusId,
          stockStatusId: availableStatusId,
        },
      },
      update: {
        qty: { increment: refillLotQty },
        totalValue: { increment: refillLotQty * lot.rate },
      },
      create: {
        onHandInventoryId: availableOnHand.id,
        itemGroupId,
        itemSubGroupId,
        itemId: lot.itemId,
        itemCode: lot.itemCode,
        locationId,
        storeId,
        lotNo: lot.lotNo,
        qty: refillLotQty,
        rate: lot.rate,
        totalValue: refillLotQty * lot.rate,
        inventoryStatusId,
        stockStatusId: availableStatusId,
      },
    });

    // Update serials to Available
    for (const serial of lotSerials) {
      await tx.INV_OnHand_Serial.update({
        where: { id: serial.id },
        data: {
          stockStatusId: availableStatusId,
          onHandInventoryId: availableOnHand.id,
          onHandInventoryLotId: availableLot.id,
        },
      });
    }
  }

  // Update aggregates for refill 
  const updatedAllocatedOnHand = await tx.INV_OnHand_Header.update({
    where: { id: allocatedOnHand.id },
    data: { stockQty: { decrement: refillQty } },
  });

  if (Number(updatedAllocatedOnHand.stockQty) <= 0) {
    await tx.INV_OnHand_Header.delete({
      where: { id: allocatedOnHand.id },
    });
  }

  await tx.INV_OnHand_Header.update({
    where: { id: availableOnHand.id },
    data: { stockQty: { increment: refillQty } },
  });
}

async function revertUnDispatchedToAvailable(tx, params) {
  const {
    itemId,
    itemGroupId,
    itemSubGroupId,
    locationId,
    storeId,
    inventoryStatusId,
    companyId,
    clientId,
    revertQty,
    availableStatusId,
    allocatedStatusId,
    targetSerialNos = [],
  } = params;

  if (revertQty <= 0) return;

  // Ensure Available onHand exists (upsert, since Available may not exist yet)
  const availableOnHand = await tx.INV_OnHand_Header.upsert({
    where: {
      itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
        itemId,
        locationId,
        storeId,
        inventoryStatusId,
        stockStatusId: availableStatusId,
        companyId,
      },
    },
    update: {},
    create: {
      clientId,
      itemId,
      itemGroupId,
      itemSubGroupId,
      locationId,
      storeId,
      stockQty: 0,
      inventoryStatusId,
      stockStatusId: availableStatusId,
      companyId,
    },
  });

  // Check if item has Allocated serials (serialized item)
  const allocatedSerials = await tx.INV_OnHand_Serial.findMany({
    where: {
      itemId, locationId, storeId, inventoryStatusId,
      stockStatusId: allocatedStatusId,
      serialNo: { in: targetSerialNos },
    },
    include: { onHandInventoryLot: true },
  });

  if (allocatedSerials.length > 0) {
    if (allocatedSerials.length !== targetSerialNos.length) {
      throw AppError.unprocessable(
        `Insufficient Allocated serials to revert for item ${itemId}`
      );
    }

    await processLotWithSerials(tx, {
      serials: allocatedSerials,
      sourceStatusId: allocatedStatusId,
      targetStatusId: availableStatusId,
      sourceLocation: { locationId, storeId },
      targetLocation: { locationId, storeId },
      targetOnHandId: availableOnHand.id,
      itemGroupId,
      itemSubGroupId,
      inventoryStatusId,
    });
  } else {
    // Non-serial: FIFO revert from Allocated lots
    const allocatedLots = await tx.INV_OnHand_Lot.findMany({
      where: {
        itemId,
        locationId,
        storeId,
        stockStatusId: allocatedStatusId,
        inventoryStatusId,
        qty: { gt: 0 },
      },
      orderBy: { createdAt: "asc" },
    });

    await processFIFOLots(tx, {
      availableLots: allocatedLots,
      requiredQty: revertQty,
      targetStatusId: availableStatusId,
      targetLocation: { locationId, storeId },
      targetOnHandId: availableOnHand.id,
      itemGroupId,
      itemSubGroupId,
      inventoryStatusId,
    });
  }

  // Decrement Allocated aggregate
  await updateOnHandAggregate(tx, {
    itemId,
    locationId,
    storeId,
    stockStatusId: allocatedStatusId,
    inventoryStatusId,
    companyId,
    qty: revertQty,
    operation: "decrement",
  });

  // Increment Available aggregate
  await updateOnHandAggregate(tx, {
    itemId,
    locationId,
    storeId,
    stockStatusId: availableStatusId,
    inventoryStatusId,
    companyId,
    qty: revertQty,
    operation: "increment",
  });
}

async function reconcileReceivedSerials(tx, params) {
  const {
    itemId,
    itemGroupId,
    itemSubGroupId,
    toLocationId,
    toStoreId,
    fromLocationId,
    fromStoreId,
    inventoryStatusId,
    companyId,
    clientId,
    payloadSerialNos,
    inTransitStatusId,
    availableStatusId,
    pendingQty,
    istnId,
  } = params;

  // 1. Identify specific serials in transit for this ISTN if istnId is available
  let istnInTransitSerialNos = null;
  if (istnId) {
    const dispatchTrxList = await tx.INV_TRX_Header.findMany({
      where: { docType: "ISTN-DISPATCH", istnId },
      select: { id: true },
    });
    if (dispatchTrxList.length > 0) {
      const dispatchTrxIds = dispatchTrxList.map((t) => t.id);
      const dispatchedSerials = await tx.INV_TRX_Serial.findMany({
        where: { transactionId: { in: dispatchTrxIds }, itemId },
        select: { serialNo: true },
      });
      const dispatchedSerialNos = dispatchedSerials.map((s) => s.serialNo);

      const receiveTrxList = await tx.INV_TRX_Header.findMany({
        where: { docType: "ISTN-RECEIVE", istnId },
        select: { id: true },
      });
      const receiveTrxIds = receiveTrxList.map((t) => t.id);
      const receivedSerials = await tx.INV_TRX_Serial.findMany({
        where: { transactionId: { in: receiveTrxIds }, itemId },
        select: { serialNo: true },
      });
      const receivedSet = new Set(receivedSerials.map((s) => s.serialNo));
      istnInTransitSerialNos = dispatchedSerialNos.filter((sn) => !receivedSet.has(sn));
    }
  }

  // 2. Fetch in-transit serials at destination (actual physical in-transit stock).
  // Relax storeId check: in-transit stock at dispatch might have storeId: null.
  const inTransitSerials = await tx.INV_OnHand_Serial.findMany({
    where: {
      itemId,
      locationId: toLocationId,
      inventoryStatusId,
      stockStatusId: inTransitStatusId,
      ...(istnInTransitSerialNos && istnInTransitSerialNos.length > 0
        ? { serialNo: { in: istnInTransitSerialNos } }
        : {}),
      ...(toStoreId ? { OR: [{ storeId: toStoreId }, { storeId: null }] } : {}),
    },
    include: { onHandInventoryLot: true },
  });

  const inTransitSerialNoSet = new Set(inTransitSerials.map((s) => s.serialNo));
  const payloadSerialNoSet = new Set(payloadSerialNos);

  const matchedSerials = inTransitSerials.filter((s) => payloadSerialNoSet.has(s.serialNo));
  const unmatchedInTransitSerials = inTransitSerials.filter((s) => !payloadSerialNoSet.has(s.serialNo));
  const extraPayloadSerialNos = payloadSerialNos.filter((sn) => !inTransitSerialNoSet.has(sn));

  // If substitute serials are provided (extra serials not in transit), ensure enough unmatched serials exist to substitute
  if (extraPayloadSerialNos.length > 0) {
    if (unmatchedInTransitSerials.length < extraPayloadSerialNos.length) {
      throw AppError.unprocessable(
        `Serial mismatch between dispatched and received cannot be reconciled for item ${itemId}`
      );
    }
  }

  // Serials to revert: only revert unmatched in-transit serials that are being substituted
  const serialsToRevert = extraPayloadSerialNos.length > 0
    ? unmatchedInTransitSerials.slice(0, extraPayloadSerialNos.length)
    : [];

  // Dispatched-but-not-received serials: In Transit (DESTINATION) -> Available (SOURCE)
  // As if the serial was never actually sent out
  if (serialsToRevert.length > 0) {
    const sourceAvailableOnHand = await tx.INV_OnHand_Header.upsert({
      where: {
        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
          itemId, locationId: fromLocationId, storeId: fromStoreId, inventoryStatusId, stockStatusId: availableStatusId, companyId,
        },
      },
      update: {},
      create: {
        clientId, itemId, itemGroupId, itemSubGroupId,
        locationId: fromLocationId, storeId: fromStoreId,
        stockQty: 0, inventoryStatusId, stockStatusId: availableStatusId, companyId,
      },
    });

    // Move: destination In Transit -> source Available (location change bhi ho raha hai)
    await processLotWithSerials(tx, {
      serials: serialsToRevert,
      sourceStatusId: inTransitStatusId,
      targetStatusId: availableStatusId,
      sourceLocation: { locationId: toLocationId, storeId: toStoreId },
      targetLocation: { locationId: fromLocationId, storeId: fromStoreId },
      targetOnHandId: sourceAvailableOnHand.id,
      itemGroupId, itemSubGroupId, inventoryStatusId,
    });

    // Destination In Transit qty ghatao (omitting storeId as in-transit aggregate is location-level)
    await updateOnHandAggregate(tx, {
      itemId,
      locationId: toLocationId,
      stockStatusId: inTransitStatusId,
      inventoryStatusId,
      companyId,
      qty: serialsToRevert.length,
      operation: "decrement",
    });

    // Source Available qty badhao
    await updateOnHandAggregate(tx, {
      itemId,
      locationId: fromLocationId,
      storeId: fromStoreId,
      stockStatusId: availableStatusId,
      inventoryStatusId,
      companyId,
      qty: serialsToRevert.length,
      operation: "increment",
    });

    // Revert tyre master location if applicable
    const revertedTyres = await tx.MST_FLT_Tyre_Master.findMany({
      where: {
        tyreNumber: { in: serialsToRevert.map((s) => s.serialNo) },
        companyId,
        clientId,
      },
      select: { id: true },
    });
    if (revertedTyres.length) {
      await tx.MST_FLT_Tyre_Master.updateMany({
        where: { id: { in: revertedTyres.map((t) => t.id) } },
        data: {
          currentLocationId: fromLocationId,
          currentStoreId: fromStoreId,
          updateBy: clientId ? String(clientId) : undefined,
          updateAt: new Date(),
        },
      });
    }
  }

  // Substitute serials: must exist as Available at SOURCE -> move to Available at DESTINATION
  let substituteSerials = [];
  if (extraPayloadSerialNos.length > 0) {
    substituteSerials = await tx.INV_OnHand_Serial.findMany({
      where: {
        itemId, locationId: fromLocationId, storeId: fromStoreId, inventoryStatusId,
        stockStatusId: availableStatusId,
        serialNo: { in: extraPayloadSerialNos },
      },
      include: { onHandInventoryLot: true },
    });

    if (substituteSerials.length !== extraPayloadSerialNos.length) {
      const found = substituteSerials.map((s) => s.serialNo);
      const missing = extraPayloadSerialNos.filter((sn) => !found.includes(sn));
      throw AppError.notFound(
        `Substitute serial(s) not found in Available stock at source location: ${missing.join(", ")}`
      );
    }

    const destAvailableOnHand = await tx.INV_OnHand_Header.upsert({
      where: {
        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
          itemId, locationId: toLocationId, storeId: toStoreId, inventoryStatusId, stockStatusId: availableStatusId, companyId,
        },
      },
      update: {},
      create: {
        clientId, itemId, itemGroupId, itemSubGroupId,
        locationId: toLocationId, storeId: toStoreId,
        stockQty: 0, inventoryStatusId, stockStatusId: availableStatusId, companyId,
      },
    });

    // Move: source Available -> destination Available
    await processLotWithSerials(tx, {
      serials: substituteSerials,
      sourceStatusId: availableStatusId,
      targetStatusId: availableStatusId,
      sourceLocation: { locationId: fromLocationId, storeId: fromStoreId },
      targetLocation: { locationId: toLocationId, storeId: toStoreId },
      targetOnHandId: destAvailableOnHand.id,
      itemGroupId, itemSubGroupId, inventoryStatusId,
    });

    await updateOnHandAggregate(tx, {
      itemId, locationId: fromLocationId, storeId: fromStoreId,
      stockStatusId: availableStatusId, inventoryStatusId, companyId,
      qty: substituteSerials.length, operation: "decrement",
    });

    // Note: Destination Available aggregate is already incremented in executeReceive by payloadLine.receivedQty
  }

  return { matchedSerials, substituteSerials };
}

const createGCFromISTN = async (tx, istn, user) => {
  try {
    // Fetch CNCreated code to check if GC creation is enabled
    const isGCGenerated = await tx.MST_GBL_GeneralCode.findFirst({
      where: { codeType: "CNCreated", codeValue: "true" },
    });

    // If not found, skip GC creation
    if (!isGCGenerated) {
      return null;
    }

    // Fetch DocumentType CN for prefixType
    const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
      where: { codeType: "DocumentType", codeValue: "CN" },
    });

    if (!prefixType) {
      throw AppError.notFound("Prefix type for GC not found");
    }

    const company = await internalStockTransferRepository.findCompany(tx, istn.companyId);
    if (!company) throw AppError.notFound("Company not found");

    const customer = await internalStockTransferRepository.findCustomerByCompanyName(
      tx,
      company.name,
      istn.companyId,
      istn.clientId
    );
    // Fetch ship points for from and to locations
    const consignorShipPoint = await internalStockTransferRepository.findShipPointByBranch(
      tx,
      istn.fromLocationId,
      istn.clientId,
      istn.companyId
    );

    const consigneeShipPoint = await internalStockTransferRepository.findShipPointByBranch(
      tx,
      istn.toLocationId,
      istn.clientId,
      istn.companyId
    );

    if (!consignorShipPoint) {
      throw AppError.notFound(
        `Ship point not found for from location: ${istn.fromLocationName}`
      );
    }

    if (!consigneeShipPoint) {
      throw AppError.notFound(
        `Ship point not found for to location: ${istn.toLocationName}`
      );
    }

    const gcType = await tx.MST_GBL_GeneralCode.findFirst({
      where: { codeType: "GCType", codeValue: "HHG" },
    });

    if (!gcType) {
      throw AppError.notFound("GC Type (HHG) not found");
    }

    // Generate GC Number
    const gcNumber = await CommonUtility.generatePrefixNumber({
      typeId: prefixType.id,
      branchId: istn.branchId,
      clientId: istn.clientId,
      companyId: istn.companyId,
      tx,
    });

    // Create GC
    const gc = await internalStockTransferRepository.createGc(
      tx,
      buildGcData(istn, user, gcNumber, gcType.id, customer, consignorShipPoint, consigneeShipPoint)
    );

    // Update ISTN with GC reference
    await internalStockTransferRepository.updateIstnHeader(tx, istn.id, { gcId: gc.id });

    return gc;
  } catch (error) {
    throw error;
  }
};

internalStockTransferService.addAndSubmitISTN = async (body, user) => {
  try {
    // ✅ Add timeout configuration
    return await prisma.$transaction(
      async (tx) => {
        const codes = await fetchRequiredQuickCodes(tx, [
          { codeType: "InternalStockStatus", codeValue: "Draft" },
          { codeType: "DocumentType", codeValue: "StockTransfer" },
        ]);

        // Generate STN Number
        body.stnNo = await CommonUtility.generatePrefixNumber({
          typeId: codes.StockTransfer.id,
          branchId: body.branchId,
          clientId: body.clientId,
          companyId: body.companyId,
          tx,
        });

        body.statusId = codes.Draft.id;

        // ✅ Validate all serials upfront
        for (const line of body.lines) {
          if (Array.isArray(line.serialNo) && line.serialNo.length) {
            if (line.serialNo.length !== line.requestedQty) {
              throw AppError.badRequest(
                `Serial count (${line.serialNo.length}) mismatch for item ${line.itemCode || line.itemId
                }`
              );
            }

            // ✅ Use findDuplicates helper
            const dup = findDuplicates(line.serialNo);
            if (dup.length) {
              throw AppError.badRequest(
                `Duplicate serial(s) for ${line.itemCode || line.itemId
                }: ${dup.join(", ")}`
              );
            }
          }
        }
        const { autoDispatchReceive, ...istnBody } = body;
        // Create transfer
        const createdTransfer = await internalStockTransferRepository.createIstnHeader(tx, {
          data: {
            ...istnBody,
            lines: { create: prepareIstnLines(body.lines) },
          },
          include: { lines: true },
        });

        // Insert serials
        await insertIstnSerials(
          tx,
          createdTransfer.id,
          createdTransfer.lines,
          body.lines
        );

        if (body.submit || body.autoDispatchReceive) {
          await internalStockTransferService.finalSubmitISTN(
            createdTransfer.id,
            user,
            tx
          );
        }

        if (body.autoDispatchReceive) {

          await internalStockTransferService.dispatchISTN(
            {
              dispatchDate: new Date(),
              lines: createdTransfer.lines.map((l) => ({
                id: l.id,
                itemId: l.itemId,
                dispatchedQty: l.requestedQty,
                serialNo: body.lines.find((bl) => bl.itemId === l.itemId)?.serialNo || [],
              })),
            },
            createdTransfer.id,
            tx
          );

          await internalStockTransferService.receiveISTN(
            {
              receiveDate: new Date(),
              lines: createdTransfer.lines.map((l) => ({
                id: l.id,
                itemId: l.itemId,
                receivedQty: l.requestedQty,
                serialNo: body.lines.find((bl) => bl.itemId === l.itemId)?.serialNo || [],
              })),
            },
            createdTransfer.id,
            tx
          );
        }

        const message =
          body.autoDispatchReceive ? "ISTN created, submitted, dispatched and received successfully"
            : body.submit ? "ISTN submitted successfully"
              : "ISTN draft added successfully";

        return { message, data: { ...createdTransfer } };
      },
      {
        maxWait: TRANSACTION_TIMEOUT,
        timeout: TRANSACTION_TIMEOUT,
      }
    );

  } catch (err) {
    throw commonErrorHandler(err, "ISTN", "addISTN");
  }
};

internalStockTransferService.updateISTN = async (body, user, id) => {
  try {
    // ✅ Add timeout configuration
    return await prisma.$transaction(
      async (tx) => {
        const istn = await internalStockTransferRepository.findIstnHeader(tx, id);
        if (!istn) throw AppError.notFound("ISTN not found");
        validateIstnScopeAccess(istn, body);

        const codes = await fetchRequiredQuickCodes(tx, [
          { codeType: "InternalStockStatus", codeValue: "Draft" },
        ]);

        body.statusId = codes.Draft.id;

        // ✅ Validate all serials upfront
        for (const line of body.lines) {
          if (Array.isArray(line.serialNo) && line.serialNo.length) {
            if (line.serialNo.length !== line.requestedQty) {
              throw AppError.badRequest(
                `Serial count mismatch for ${line.itemCode || line.itemId}`
              );
            }

            const dup = findDuplicates(line.serialNo);
            if (dup.length) {
              throw AppError.badRequest(
                `Duplicate serial(s) for ${line.itemCode || line.itemId
                }: ${dup.join(", ")}`
              );
            }
          }
        }

        // Delete old serials
        await internalStockTransferRepository.deleteIstnSerials(tx, id);

        // Update transfer
        const updatedTransfer = await tx.INV_STN_Header.update({
          where: { id },
          data: {
            ...body,
            lines: { deleteMany: {}, create: prepareIstnLines(body.lines) },
          },
          include: { lines: true },
        });

        // Insert new serials
        await insertIstnSerials(tx, id, updatedTransfer.lines, body.lines);

        if (body.submit) {
          await internalStockTransferService.finalSubmitISTN(id, user, tx);
        }

        return {
          message: "ISTN updated successfully",
          data: updatedTransfer,
        };
      },
      {
        maxWait: TRANSACTION_TIMEOUT,
        timeout: TRANSACTION_TIMEOUT,
      }
    );
  } catch (err) {
    throw commonErrorHandler(err, "ISTN", "updateISTN");
  }
};

internalStockTransferService.finalSubmitISTN = async (id, user, tx) => {
  try {
    const executeInTransaction = async (transaction) => {
      const istn = await transaction.INV_STN_Header.findUnique({
        where: { id },
        include: { lines: { include: { internalStockSerial: true } } },
      });
      if (!istn) throw AppError.notFound("ISTN not found");

      // Fetch required codes
      const codes = await fetchRequiredQuickCodes(transaction, [
        { codeType: "InternalStockStatus", codeValue: "Submitted" },
      ]);
      const stockStatuses = await fetchRequiredStockStatuses(transaction, ["Available", "Allocated"]);
      codes["Available"] = stockStatuses["Available"];
      codes["Allocated"] = stockStatuses["Allocated"];

      if (istn.statusId !== codes.Submitted.id) {
        await statusHandlerService.validateNextStatusTransition({
          documentType: "StockTransfer",
          currentStatus: istn.statusId,
          nextStatus: codes.Submitted.id,
          clientId: istn.clientId,
          companyId: istn.companyId,
          tx: transaction,
        });
      }

      // Create inventory transaction for submit/allocation
      const trxRecord = await createInventoryTransaction(transaction, {
        docType: "ISTN-SUBMIT",
        docNumber: istn.stnNo,
        trxDate: new Date(),
        itemGroupId: istn.itemGroupId,
        locationId: istn.fromLocationId,
        storeId: istn.fromStoreId,
        companyId: istn.companyId,
        clientId: istn.clientId,
        user: {
          id: user.id,
          role: user.role,
          name: user.name,
        },
        documentId: istn.id,
      });

      const internalStockLotData = [];
      const txnLotData = [];
      const txnSerialData = [];
      const txnItemData = [];

      for (const line of istn.lines) {
        const availableOnHand = await transaction.INV_OnHand_Header.findFirst({
          where: {
            itemId: line.itemId,
            locationId: istn.fromLocationId,
            storeId: istn.fromStoreId,
            companyId: istn.companyId,
            inventoryStatusId: line.inventoryStatusId,
            stockStatusId: codes.Available.id,
          },
        });

        if (!availableOnHand || availableOnHand.stockQty < line.requestedQty) {
          throw AppError.unprocessable(
            `Insufficient stock for item ${line.itemCode || line.itemId}`
          );
        }

        const allocatedOnHand = await transaction.INV_OnHand_Header.upsert({
          where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId:
            {
              itemId: line.itemId,
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              inventoryStatusId: line.inventoryStatusId,
              stockStatusId: codes.Allocated.id,
              companyId: istn.companyId,
            },
          },
          update: { stockQty: { increment: line.requestedQty } },
          create: {
            clientId: istn.clientId,
            itemId: line.itemId,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: line.itemSubGroupId,
            locationId: istn.fromLocationId,
            storeId: istn.fromStoreId,
            stockQty: line.requestedQty,
            uom: line.uom,
            inventoryStatusId: line.inventoryStatusId,
            stockStatusId: codes.Allocated.id,
            companyId: istn.companyId,
          },
        });

        // ✅ CHECK IF ITEM HAS SERIALS
        const hasSerials = line.internalStockSerial?.length > 0;

        if (hasSerials) {
          const serialNos = line.internalStockSerial.map((sn) => sn.serialNo);

          const availableSerials = await transaction.INV_OnHand_Serial.findMany({
            where: {
              itemId: line.itemId,
              serialNo: { in: serialNos },
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              inventoryStatusId: line.inventoryStatusId,
              stockStatusId: codes.Available.id,
            },
            include: { onHandInventoryLot: true },
          });

          if (availableSerials.length < serialNos.length) {
            const found = availableSerials.map((s) => s.serialNo);
            const missing = serialNos.filter((sn) => !found.includes(sn));
            throw AppError.unprocessable(
              `Insufficient available serials for ${line.itemCode || line.itemId}. Missing: ${missing.join(", ")}`
            );
          }
          // Process lots with serials
          const lotRecords = await processLotWithSerials(transaction, {
            serials: availableSerials,
            sourceStatusId: codes.Available.id,
            targetStatusId: codes.Allocated.id,
            sourceLocation: {
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
            },
            targetLocation: {
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
            },
            sourceOnHandId: availableOnHand.id,
            targetOnHandId: allocatedOnHand.id,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: line.itemSubGroupId,
            inventoryStatusId: line.inventoryStatusId,
            itemCode: line.itemCode,
          });


          await createTyreTransferRows(transaction, {
            istn,
            itemId: line.itemId,
            serialNos,
          });

          internalStockLotData.push(
            ...lotRecords.map((lr) => ({
              internalStockTransferId: istn.id,
              ...lr,
              uom: line.uom,
            }))
          );

          txnLotData.push(
            ...lotRecords.map((lr) => ({
              transactionId: trxRecord.id,
              ...lr,
            }))
          );

          txnSerialData.push(
            ...serialNos.map((sn) => ({
              transactionId: trxRecord.id,
              itemId: line.itemId,
              serialNo: sn,
            }))
          );
        } else {
          // FIFO lot allocation (no serials)
          const availableLots = await transaction.INV_OnHand_Lot.findMany({
            where: { onHandInventoryId: availableOnHand.id, qty: { gt: 0 } },
            orderBy: { createdAt: "asc" },
          });

          const lotRecords = await processFIFOLots(transaction, {
            availableLots,
            requiredQty: line.requestedQty,
            targetStatusId: codes.Allocated.id,
            targetLocation: { locationId: istn.fromLocationId, storeId: istn.fromStoreId },
            targetOnHandId: allocatedOnHand.id,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: line.itemSubGroupId,
            inventoryStatusId: line.inventoryStatusId,
            itemCode: line.itemCode,
          });

          internalStockLotData.push(
            ...lotRecords.map((lr) => ({
              internalStockTransferId: istn.id,
              ...lr,
              uom: line.uom,
            }))
          );

          txnLotData.push(
            ...lotRecords.map((lr) => ({
              transactionId: trxRecord.id,
              ...lr,
            }))
          );
        }

        // Decrement Available with optimistic locking AFTER serials/lots are safely moved to Allocated
        await updateOnHandAggregate(transaction, {
          itemId: line.itemId,
          locationId: istn.fromLocationId,
          storeId: istn.fromStoreId,
          inventoryStatusId: line.inventoryStatusId,
          stockStatusId: codes.Available.id,
          companyId: istn.companyId,
          qty: line.requestedQty,
          operation: "decrement",
        });

        txnItemData.push({
          transactionId: trxRecord.id,
          itemId: line.itemId,
          itemSubGroupId: line.itemSubGroupId,
          qty: line.requestedQty,
          uom: line.uom,
          inventoryStatusId: line.inventoryStatusId,
          stockStatusId: codes.Allocated.id,
        });
      }

      if (internalStockLotData.length) {
        await batchInsertSafe(transaction, "INV_STN_Lot", internalStockLotData);
      }

      await Promise.all([
        batchInsertSafe(transaction, "INV_TRX_Lot", txnLotData),
        batchInsertSafe(transaction, "INV_TRX_Serial", txnSerialData),
        batchInsertSafe(transaction, "INV_TRX_Detail", txnItemData),
      ]);

      // Update status
      await transaction.INV_STN_Header.update({
        where: { id },
        data: { statusId: codes.Submitted.id },
      });

      return {
        message: "ISTN final submitted and inventory allocated successfully",
      };
    };

    return tx
      ? await executeInTransaction(tx)
      : await prisma.$transaction(executeInTransaction, {
        maxWait: TRANSACTION_TIMEOUT,
        timeout: TRANSACTION_TIMEOUT,
      });
  } catch (err) {
    throw commonErrorHandler(err, "ISTN", "finalSubmitISTN");
  }
};

internalStockTransferService.pickISTN = async (body, id, externalTx = null) => {
  try {
    const executePick = async (tx) => {
      const istn = await internalStockTransferRepository.findIstnHeader(tx, id, {
        lines: {
          include: {
            internalStockSerial: true,
            item: { select: { id: true, itemCode: true, itemName: true } },
          },
        },
        status: { select: { id: true, codeValue: true } },
      });

      if (!istn) throw AppError.notFound("ISTN not found");
      validateIstnScopeAccess(istn, body);

      const currentStatus = istn.status?.codeValue;
      if (currentStatus === "Picked") {
        throw AppError.unprocessable("ISTN is already picked");
      }
      if (["Dispatched", "In-Transit", "In Transit"].includes(currentStatus)) {
        throw AppError.unprocessable("Cannot pick — ISTN is already dispatched");
      }
      if (currentStatus === "Received") {
        throw AppError.unprocessable("Cannot pick — ISTN is already received");
      }
      if (currentStatus === "Cancelled") {
        throw AppError.unprocessable("Cannot pick — ISTN is cancelled");
      }

      if (!Array.isArray(body.lines) || !body.lines.length) {
        throw AppError.badRequest("lines must be a non-empty array");
      }

      // Validate that all lines are picked — partial picking is not allowed
      if (body.lines.length !== istn.lines.length) {
        throw AppError.badRequest(
          `All line items must be picked. ISTN contains ${istn.lines.length} line item(s), but ${body.lines.length} provided. Partial picking is not allowed.`
        );
      }

      for (const istnLine of istn.lines) {
        const payloadLine = body.lines.find(
          (pl) => (pl.id && pl.id === istnLine.id) || (pl.itemId && pl.itemId === istnLine.itemId)
        );

        if (!payloadLine) {
          throw AppError.badRequest(
            `Missing pick details for item ${istnLine.item?.itemCode || istnLine.itemId}. All line items must be picked.`
          );
        }

        const pickQty = Number(
          payloadLine.pickQty !== undefined ? payloadLine.pickQty : payloadLine.pickedQty
        );

        if (!Number.isFinite(pickQty) || pickQty <= 0) {
          throw AppError.badRequest(
            `Valid pickQty is required for item ${istnLine.item?.itemCode || istnLine.itemId}`
          );
        }

        // Validate serials if serialized
        if (istnLine.internalStockSerial?.length > 0) {
          if (Array.isArray(payloadLine.serialNo) && payloadLine.serialNo.length > 0) {
            if (payloadLine.serialNo.length !== pickQty) {
              throw AppError.badRequest(
                `Picked serial count (${payloadLine.serialNo.length}) does not match pickQty (${pickQty}) for item ${istnLine.item?.itemCode || istnLine.itemId}`
              );
            }
            const existingSerials = new Set(istnLine.internalStockSerial.map((s) => s.serialNo));
            const invalidSerials = payloadLine.serialNo.filter((sn) => !existingSerials.has(sn));
            if (invalidSerials.length > 0) {
              throw AppError.badRequest(
                `Invalid serial number(s) for item ${istnLine.item?.itemCode || istnLine.itemId}: ${invalidSerials.join(", ")}`
              );
            }
          }
        }

        await tx.INV_STN_Detail.update({
          where: { id: istnLine.id },
          data: {
            pickedQty: pickQty,
            pickRemarks: payloadLine.pickRemarks || payloadLine.remarks || null,
          },
        });
      }

      // Resolve 'Picked' status code
      let pickedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
          codeType: "InternalStockStatus",
          codeValue: { equals: "Picked", mode: "insensitive" },
          deleted: false,
        },
      });

      if (!pickedStatus) {
        throw AppError.notFound("Required Quick code 'Picked' not found for InternalStockStatus");
      }

      // Validate status transition if configured
      if (istn.statusId !== pickedStatus.id) {
        try {
          await statusHandlerService.validateNextStatusTransition({
            documentType: "StockTransfer",
            currentStatus: istn.statusId,
            nextStatus: pickedStatus.id,
            clientId: istn.clientId,
            companyId: istn.companyId,
            tx,
          });
        } catch (shErr) {
          if (shErr.message && shErr.message.includes("Status handler is not defined")) {
            const currentCode = istn.status?.codeValue || '';
            if (currentCode && !['Submitted', 'Draft'].includes(currentCode)) {
              throw shErr;
            }
          } else {
            throw shErr;
          }
        }
      }

      const updatedIstn = await tx.INV_STN_Header.update({
        where: { id },
        data: {
          statusId: pickedStatus.id,
          pickedBy: body.pickedBy || null,
          pickedById: body.pickedById || null,
          pickedAt: new Date(body.pickDate || body.pickedAt || new Date()),
        },
      });

      return {
        message: "ISTN items picked successfully",
        data: updatedIstn,
      };
    };

    return externalTx
      ? await executePick(externalTx)
      : await prisma.$transaction(executePick, {
        maxWait: TRANSACTION_TIMEOUT,
        timeout: TRANSACTION_TIMEOUT,
      });
  } catch (err) {
    throw commonErrorHandler(err, "ISTN", "pickISTN");
  }
};

internalStockTransferService.dispatchISTN = async (body, id, externalTx = null) => {
  try {
    const executeDispatch = async (tx) => {
      const istn = await internalStockTransferRepository.findIstnHeader(tx, id, { lines: true });
      if (!istn) throw AppError.notFound("ISTN not found");
      validateIstnScopeAccess(istn, body);

      // Fetch required codes
      const stockStatuses = await fetchRequiredStockStatuses(tx, ["In Transit", "Allocated", "Available"]);
      const codes = { ...stockStatuses };
      const inTransitDocumentStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
          codeType: "InternalStockStatus",
          OR: [
            { codeValue: { equals: "Dispatched", mode: "insensitive" } },
            { codeValue: { equals: "In-Transit", mode: "insensitive" } },
            { codeValue: { equals: "In Transit", mode: "insensitive" } },
          ],
          deleted: false,
        },
      });

      if (!inTransitDocumentStatus) {
        throw AppError.notFound("Required Quick codes missing: Dispatched / In-Transit");
      }

      const voucherConfig = ISTN_DISPATCH_VOUCHER_CONFIG;
      const transaction = await createInventoryTransaction(tx, {
        docType: "ISTN-DISPATCH",
        docNumber: istn.stnNo,
        trxDate: new Date(),
        itemGroupId: istn.itemGroupId,
        locationId: istn.fromLocationId,
        storeId: istn.fromStoreId,
        companyId: istn.companyId,
        clientId: istn.clientId,
        user: {
          id: istn.createdById,
          role: istn.createdByRole,
          name: istn.createdBy,
        },
        documentId: istn.id,
      });

      const dayWiseMovements = [];
      const txnLotData = [];
      const txnSerialData = [];
      const txnItemData = [];
      const dispatchValueBySubGroup = new Map();

      for (const payloadLine of body.lines) {
        const istnLine = istn.lines.find((l) => l.id === payloadLine.id);
        if (!istnLine) throw AppError.badRequest("Invalid ISTN line");

        const hasSerials = payloadLine.serialNo?.length > 0;

        // ---------------- UPSERT IN TRANSIT AGGREGATE ----------------
        const intransitOnHand = await tx.INV_OnHand_Header.upsert({
          where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId:
            {
              itemId: istnLine.itemId,
              locationId: istn.toLocationId,
              storeId: istn.toStoreId,
              inventoryStatusId: istnLine.inventoryStatusId,
              stockStatusId: codes["In Transit"].id,
              companyId: istn.companyId,
            },
          },
          update: { stockQty: { increment: payloadLine.dispatchedQty } },
          create: {
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            itemId: istnLine.itemId,
            locationId: istn.toLocationId,
            storeId: istn.toStoreId,
            companyId: istn.companyId,
            clientId: istn.clientId,
            stockQty: payloadLine.dispatchedQty,
            uom: istnLine.uom,
            inventoryStatusId: istnLine.inventoryStatusId,
            stockStatusId: codes["In Transit"].id,
          },
        });
        // ✅ RECORD DISPATCH MOVEMENTS

        // Issue from source location (Allocated/Available)
        // Record day-wise movements
        dayWiseMovements.push(
          {
            type: "issue",
            itemId: istnLine.itemId,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            locationId: istn.fromLocationId,
            storeId: istn.fromStoreId,
            inventoryStatusId: istnLine.inventoryStatusId,
            stockStatusId: codes.Available.id,
            qty: payloadLine.dispatchedQty,
            date: new Date(),
            companyId: istn.companyId,
            clientId: istn.clientId,
          },
        );

        if (hasSerials) {
          // ================== SERIAL-DRIVEN LOT DISPATCH ==================
          // Serial dispatch logic
          const serialsToDispatch = await tx.INV_OnHand_Serial.findMany({
            where: {
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              inventoryStatusId: istnLine.inventoryStatusId,
              itemId: istnLine.itemId,
              serialNo: { in: payloadLine.serialNo },
              stockStatusId: {
                in: [codes.Allocated.id, codes.Available.id],
              },
            },
            include: { onHandInventoryLot: true },
          });

          if (serialsToDispatch.length !== payloadLine.serialNo.length) {
            throw AppError.notFound("Some serials not found in Allocated/Available");
          }

          const allocatedSerials = serialsToDispatch.filter(
            (s) => s.stockStatusId === codes.Allocated.id
          );
          const availableSerials = serialsToDispatch.filter(
            (s) => s.stockStatusId === codes.Available.id
          );

          // Move Allocated serials
          if (allocatedSerials.length > 0) {
            const lotRecords = await processLotWithSerials(tx, {
              serials: allocatedSerials,
              sourceStatusId: codes.Allocated.id,
              targetStatusId: codes["In Transit"].id,
              sourceLocation: {
                locationId: istn.fromLocationId,
                storeId: istn.fromStoreId,
              },
              targetLocation: {
                locationId: istn.toLocationId,
                storeId: istn.toStoreId,
              },
              targetOnHandId: intransitOnHand.id,
              itemGroupId: istn.itemGroupId,
              itemSubGroupId: istnLine.itemSubGroupId,
              inventoryStatusId: istnLine.inventoryStatusId,
            });

            txnLotData.push(
              ...lotRecords.map((lr) => ({
                transactionId: transaction.id,
                ...lr,
              }))
            );
            lotRecords.forEach((lr) =>
              addVoucherAmount(
                dispatchValueBySubGroup,
                istnLine.itemSubGroupId,
                Number(lr.qty || 0) * Number(lr.rate || 0)
              )
            );

            await updateOnHandAggregate(tx, {
              itemId: istnLine.itemId,
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              stockStatusId: codes.Allocated.id,
              inventoryStatusId: istnLine.inventoryStatusId,
              companyId: istn.companyId,
              qty: allocatedSerials.length,
              operation: "decrement",
            });
          }

          // Move Available serials and refill
          if (availableSerials.length > 0) {
            // Track dispatched lot IDs
            const dispatchedLotIds = new Set(
              availableSerials
                .map((s) => s.onHandInventoryLotId)
                .filter(Boolean)
            );

            const lotRecords = await processLotWithSerials(tx, {
              serials: availableSerials,
              sourceStatusId: codes.Available.id,
              targetStatusId: codes["In Transit"].id,
              sourceLocation: {
                locationId: istn.fromLocationId,
                storeId: istn.fromStoreId,
              },
              targetLocation: {
                locationId: istn.toLocationId,
                storeId: istn.toStoreId,
              },
              targetOnHandId: intransitOnHand.id,
              itemGroupId: istn.itemGroupId,
              itemSubGroupId: istnLine.itemSubGroupId,
              inventoryStatusId: istnLine.inventoryStatusId,
            });

            txnLotData.push(
              ...lotRecords.map((lr) => ({
                transactionId: transaction.id,
                ...lr,
              }))
            );
            lotRecords.forEach((lr) =>
              addVoucherAmount(
                dispatchValueBySubGroup,
                istnLine.itemSubGroupId,
                Number(lr.qty || 0) * Number(lr.rate || 0)
              )
            );

            await updateOnHandAggregate(tx, {
              itemId: istnLine.itemId,
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              stockStatusId: codes.Available.id,
              inventoryStatusId: istnLine.inventoryStatusId,
              companyId: istn.companyId,
              qty: availableSerials.length,
              operation: "decrement",
            });

            // Refill Available from Allocated
            await refillAvailableFromAllocated(tx, {
              itemId: istnLine.itemId,
              itemGroupId: istn.itemGroupId,
              itemSubGroupId: istnLine.itemSubGroupId,
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              inventoryStatusId: istnLine.inventoryStatusId,
              companyId: istn.companyId,
              clientId: istn.clientId,
              refillQty: availableSerials.length,
              availableStatusId: codes.Available.id,
              allocatedStatusId: codes.Allocated.id,
              excludedLotIds: Array.from(dispatchedLotIds),
            });
          }

          // Record transaction serials
          txnSerialData.push(
            ...payloadLine.serialNo.map((sn) => ({
              transactionId: transaction.id,
              itemId: payloadLine.itemId,
              serialNo: sn,
            }))
          );

          await markTyreTransferMilestone(tx, {
            istn,
            serialNos: payloadLine.serialNo,
            dateField: "dispatchDate",
            dateValue: new Date(body.dispatchDate || new Date()),
            byField: "dispatchBy",
            byIdField: "dispatchById",
            byValue: body.dispatchBy || istn.createdBy,
            byIdValue: body.dispatchById || istn.createdById,
          });

        } else {
          // ================== FIFO LOT DISPATCH (NO SERIALS) ==================
          const allocatedLots = await tx.INV_OnHand_Lot.findMany({
            where: {
              itemId: istnLine.itemId,
              locationId: istn.fromLocationId,
              storeId: istn.fromStoreId,
              stockStatusId: codes.Allocated.id,
              inventoryStatusId: istnLine.inventoryStatusId,
              qty: { gt: 0 },
            },
            orderBy: { createdAt: "asc" },
          });

          const lotRecords = await processFIFOLots(tx, {
            availableLots: allocatedLots,
            requiredQty: payloadLine.dispatchedQty,
            targetStatusId: codes["In Transit"].id,
            targetLocation: {
              locationId: istn.toLocationId,
              storeId: istn.toStoreId,
            },
            targetOnHandId: intransitOnHand.id,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            inventoryStatusId: istnLine.inventoryStatusId,
            itemCode: istnLine.itemCode,
          });

          txnLotData.push(
            ...lotRecords.map((lr) => ({
              transactionId: transaction.id,
              ...lr,
            }))
          );
          lotRecords.forEach((lr) =>
            addVoucherAmount(
              dispatchValueBySubGroup,
              istnLine.itemSubGroupId,
              Number(lr.qty || 0) * Number(lr.rate || 0)
            )
          );

          await updateOnHandAggregate(tx, {
            itemId: istnLine.itemId,
            locationId: istn.fromLocationId,
            storeId: istn.fromStoreId,
            stockStatusId: codes.Allocated.id,
            inventoryStatusId: istnLine.inventoryStatusId,
            companyId: istn.companyId,
            qty: payloadLine.dispatchedQty,
            operation: "decrement",
          });
        }

        const remainingQty = istnLine.requestedQty - payloadLine.dispatchedQty;

        if (remainingQty > 0) {

          const lineSerials = await tx.INV_STN_Serial.findMany({
            where: { internalStockLineId: istnLine.id },
            select: { serialNo: true },
          });
          const allLineSerialNos = lineSerials.map((s) => s.serialNo);

          // Identify undispatched serials
          const dispatchedSerialNos = payloadLine.serialNo || [];
          const undispatchedSerialNos = allLineSerialNos.filter(
            (sn) => !dispatchedSerialNos.includes(sn)
          );

          await revertUnDispatchedToAvailable(tx, {
            itemId: istnLine.itemId,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            locationId: istn.fromLocationId,
            storeId: istn.fromStoreId,
            inventoryStatusId: istnLine.inventoryStatusId,
            companyId: istn.companyId,
            clientId: istn.clientId,
            revertQty: remainingQty,
            availableStatusId: codes.Available.id,
            allocatedStatusId: codes.Allocated.id,
            targetSerialNos: undispatchedSerialNos,
          });
        }

        // Update ISTN line
        await internalStockTransferRepository.updateIstnDetail(tx, istnLine.id, {
          dispatchedQty: istnLine.dispatchedQty + payloadLine.dispatchedQty,
        });

        // Record transaction detail
        txnItemData.push({
          transactionId: transaction.id,
          itemId: istnLine.itemId,
          itemSubGroupId: istnLine.itemSubGroupId,
          qty: payloadLine.dispatchedQty,
          uom: istnLine.uom,
          inventoryStatusId: istnLine.inventoryStatusId,
          stockStatusId: codes.Available.id,
        });
      }

      // Batch insert
      await Promise.all([
        batchInsertSafe(tx, "INV_TRX_Lot", txnLotData),
        batchInsertSafe(tx, "INV_TRX_Serial", txnSerialData),
        batchInsertSafe(tx, "INV_TRX_Detail", txnItemData),
        insertIstnDispatchSerials(tx, istn.id, body.lines, istn.lines),
      ]);

      // Update day-wise inventory
      for (const movement of dayWiseMovements) {
        if (movement.type === "issue") {
          await recordInventoryIssue(tx, movement);
        }
      }

      if (shouldCreateIstnDispatchVoucher(voucherConfig)) {
        try {
          await createIstnDispatchVoucher(tx, {
            istn,
            voucherConfig,
            amountBySubGroup: dispatchValueBySubGroup,
          });
        } catch (_voucherError) {
          // Dispatch flow must continue even if voucher creation is skipped or fails.
        }
      }

      // Update ISTN status
      if (istn.statusId !== inTransitDocumentStatus.id) {
        await statusHandlerService.validateNextStatusTransition({
          documentType: "StockTransfer",
          currentStatus: istn.statusId,
          nextStatus: inTransitDocumentStatus.id,
          clientId: istn.clientId,
          companyId: istn.companyId,
          tx,
        });
      }

      await internalStockTransferRepository.updateIstnHeader(tx, id, {
        dispatchDate: new Date(body.dispatchDate || new Date()),
        statusId: inTransitDocumentStatus.id,
      });
      await createGCFromISTN(tx, istn, {
        id: istn.createdById,
        role: istn.createdByRole,
        name: istn.createdBy,
      });

      if (body.autoReceive) {
        const receiveLines = istn.lines.map((l) => {
          const payloadLine = body.lines.find((bl) => bl.id === l.id);
          return {
            id: l.id,
            itemId: l.itemId,
            receivedQty: payloadLine?.dispatchedQty || l.requestedQty,
            serialNo: payloadLine?.serialNo || [],
          };
        });

        await internalStockTransferService.receiveISTN(
          { receiveDate: new Date(), lines: receiveLines },
          id,
          tx
        );
        return { message: "ISTN dispatched and received successfully" };
      }

      return { message: "ISTN dispatched successfully" };
    };

    return externalTx
      ? await executeDispatch(externalTx)
      : await prisma.$transaction(executeDispatch, {
        maxWait: TRANSACTION_TIMEOUT,
        timeout: TRANSACTION_TIMEOUT,
      });

  } catch (err) {
    throw commonErrorHandler(err, "ISTN", "ISTN dispatch");
  }
};

internalStockTransferService.receiveISTN = async (body, id, externalTx = null) => {
  try {
    const executeReceive = async (tx) => {
      const istn = await internalStockTransferRepository.findIstnHeader(tx, id, { lines: true });

      if (!istn) throw AppError.notFound("ISTN not found");
      validateIstnScopeAccess(istn, body);

      const targetToStoreId = body.toStoreId || istn.toStoreId;

      if (!targetToStoreId) {
        throw AppError.badRequest("To store (toStoreId) is required for receiving STN");
      }

      if (body.toStoreId && body.toStoreId !== istn.toStoreId) {
        await tx.INV_STN_Header.update({
          where: { id },
          data: { toStoreId: body.toStoreId },
        });
        istn.toStoreId = body.toStoreId;
      }

      const stockStatuses = await fetchRequiredStockStatuses(tx, ["In Transit", "Available", "Received"]);
      const codes = { ...stockStatuses };

      const receivedDocumentStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "InternalStockStatus", codeValue: "Received" },
      });

      if (!receivedDocumentStatus) {
        throw AppError.notFound("Required Quick codes missing: Received");
      }

      const receiveTransaction = await createInventoryTransaction(tx, {
        docType: "ISTN-RECEIVE",
        docNumber: istn.stnNo,
        trxDate: new Date(),
        itemGroupId: istn.itemGroupId,
        locationId: istn.toLocationId,
        storeId: istn.toStoreId,
        companyId: istn.companyId,
        clientId: istn.clientId,
        user: {
          id: istn.createdById,
          role: istn.createdByRole,
          name: istn.createdBy,
        },
        documentId: istn.id,
      });

      const dayWiseMovements = [];
      const txnLotData = [];
      const txnSerialData = [];
      const txnDetailData = [];

      for (const payloadLine of body.lines) {
        const istnLine = istn.lines.find((l) => l.id === payloadLine.id);
        if (!istnLine) throw AppError.badRequest("Invalid ISTN line");

        const pendingQty = istnLine.dispatchedQty - istnLine.receivedQty;
        if (payloadLine.receivedQty > pendingQty) {
          throw AppError.badRequest("Receive qty exceeds dispatched qty");
        }

        const hasSerials = payloadLine.serialNo?.length > 0;

        if (
          hasSerials &&
          payloadLine.serialNo.length !== payloadLine.receivedQty
        ) {
          throw AppError.badRequest("Serial count must match received quantity");
        }

        // Upsert Available aggregate at destination
        const availableOnHand = await tx.INV_OnHand_Header.upsert({
          where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
              itemId: istnLine.itemId,
              locationId: istn.toLocationId,
              storeId: targetToStoreId,
              inventoryStatusId: istnLine.inventoryStatusId,
              stockStatusId: codes.Available.id,
              companyId: istn.companyId,
            },
          },
          update: { stockQty: { increment: payloadLine.receivedQty } },
          create: {
            itemId: istnLine.itemId,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            locationId: istn.toLocationId,
            storeId: targetToStoreId,
            companyId: istn.companyId,
            clientId: istn.clientId,
            stockQty: payloadLine.receivedQty,
            uom: istnLine.uom,
            inventoryStatusId: istnLine.inventoryStatusId,
            stockStatusId: codes.Available.id,
          },
        });

        // RECORD STOCK MOVEMENTS (In Transit → Available)
        dayWiseMovements.push(
          {
            type: "receipt",
            itemId: istnLine.itemId,
            itemGroupId: istn.itemGroupId,
              itemSubGroupId: istnLine.itemSubGroupId,
              locationId: istn.toLocationId,
              storeId: targetToStoreId,
              inventoryStatusId: istnLine.inventoryStatusId,
              stockStatusId: codes.Available.id,
              qty: payloadLine.receivedQty,
              date: new Date(),
              companyId: istn.companyId,
              clientId: istn.clientId,
            }
        );

        if (hasSerials) {

          const { matchedSerials } = await reconcileReceivedSerials(tx, {
            itemId: istnLine.itemId,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            toLocationId: istn.toLocationId,
            toStoreId: targetToStoreId,
            fromLocationId: istn.fromLocationId,
            fromStoreId: istn.fromStoreId,
            inventoryStatusId: istnLine.inventoryStatusId,
            companyId: istn.companyId,
            clientId: istn.clientId,
            payloadSerialNos: payloadLine.serialNo,
            inTransitStatusId: codes["In Transit"].id,
            availableStatusId: codes.Available.id,
            istnId: istn.id,
          });

          // Matched serials: normal In Transit -> Available receive flow
          if (matchedSerials.length > 0) {
            const lotRecords = await processLotWithSerials(tx, {
              serials: matchedSerials,
              sourceStatusId: codes["In Transit"].id,
              targetStatusId: codes.Available.id,
              sourceLocation: {
                locationId: istn.toLocationId,
                storeId: targetToStoreId,
              },
              targetLocation: {
                locationId: istn.toLocationId,
                storeId: targetToStoreId,
              },
              targetOnHandId: availableOnHand.id,
              itemGroupId: istn.itemGroupId,
              itemSubGroupId: istnLine.itemSubGroupId,
              inventoryStatusId: istnLine.inventoryStatusId,
            });

            txnLotData.push(
              ...lotRecords.map((lr) => ({
                transactionId: receiveTransaction.id,
                ...lr,
              }))
            );

            await updateOnHandAggregate(tx, {
              itemId: istnLine.itemId,
              locationId: istn.toLocationId,
              inventoryStatusId: istnLine.inventoryStatusId,
              stockStatusId: codes["In Transit"].id,
              companyId: istn.companyId,
              qty: matchedSerials.length,
              operation: "decrement",
            });
          }

          txnSerialData.push(
            ...payloadLine.serialNo.map((sn) => ({
              transactionId: receiveTransaction.id,
              itemId: payloadLine.itemId,
              serialNo: sn,
            }))
          );

          await markTyreTransferMilestone(tx, {
            istn,
            serialNos: payloadLine.serialNo,
            dateField: "receivedDate",
            dateValue: new Date(body.receiveDate || new Date()),
            byField: "receivedBy",
            byIdField: "receivedById",
            byValue: body.receiveBy || istn.createdBy,
            byIdValue: body.receiveById || istn.createdById,
          });

          if (hasSerials && payloadLine.serialNo?.length) {
            const tyres = await tx.MST_FLT_Tyre_Master.findMany({
              where: {
                tyreNumber: { in: payloadLine.serialNo },
                companyId: istn.companyId,
                clientId: istn.clientId,
              },
              select: { id: true },
            });

            if (tyres.length) {
              await tx.MST_FLT_Tyre_Master.updateMany({
                where: { id: { in: tyres.map(t => t.id) } },
                data: {
                  currentLocationId: istn.toLocationId,
                  currentStoreId: targetToStoreId,
                  updateBy: istn.createdBy,
                  updateAt: new Date(),
                },
              });
            }
          }

        } else {
          // ================== FIFO LOT RECEIVE (NO SERIALS) ==================
          const intransitLots = await tx.INV_OnHand_Lot.findMany({
            where: {
              itemId: istnLine.itemId,
              locationId: istn.toLocationId,
              inventoryStatusId: istnLine.inventoryStatusId,
              stockStatusId: codes["In Transit"].id,
              qty: { gt: 0 },
              ...(targetToStoreId
                ? { OR: [{ storeId: targetToStoreId }, { storeId: null }] }
                : {}),
            },
            orderBy: { createdAt: "asc" },
          });

          const lotRecords = await processFIFOLots(tx, {
            availableLots: intransitLots,
            requiredQty: payloadLine.receivedQty,
            targetStatusId: codes.Available.id,
            targetLocation: {
              locationId: istn.toLocationId,
              storeId: targetToStoreId,
            },
            targetOnHandId: availableOnHand.id,
            itemGroupId: istn.itemGroupId,
            itemSubGroupId: istnLine.itemSubGroupId,
            inventoryStatusId: istnLine.inventoryStatusId,
            itemCode: istnLine.itemCode,
          });

          txnLotData.push(
            ...lotRecords.map((lr) => ({
              transactionId: receiveTransaction.id,
              ...lr,
            }))
          );

          await updateOnHandAggregate(tx, {
            itemId: istnLine.itemId,
            locationId: istn.toLocationId,
            inventoryStatusId: istnLine.inventoryStatusId,
            stockStatusId: codes["In Transit"].id,
            companyId: istn.companyId,
            qty: payloadLine.receivedQty,
            operation: "decrement",
          });
        }

        // Update ISTN line
        await internalStockTransferRepository.updateIstnDetail(tx, istnLine.id, {
          receivedQty: istnLine.receivedQty + payloadLine.receivedQty,
        });

        // Record transaction detail
        txnDetailData.push({
          transactionId: receiveTransaction.id,
          itemId: istnLine.itemId,
          itemSubGroupId: istnLine.itemSubGroupId,
          qty: payloadLine.receivedQty,
          uom: istnLine.uom,
          inventoryStatusId: istnLine.inventoryStatusId,
          stockStatusId: codes.Available.id,
        });
      }



      // Batch insert
      await Promise.all([
        batchInsertSafe(tx, "INV_TRX_Lot", txnLotData),
        batchInsertSafe(tx, "INV_TRX_Serial", txnSerialData),
        batchInsertSafe(tx, "INV_TRX_Detail", txnDetailData),
        insertIstnReceiveSerials(tx, istn.id, body.lines, istn.lines),
      ]);

      await statusHandlerService.validateNextStatusTransition({
        documentType: "StockTransfer",
        currentStatus: istn.statusId,
        nextStatus: receivedDocumentStatus.id,
        clientId: istn.clientId,
        companyId: istn.companyId,
        tx,
      });

      // Update ISTN
      await internalStockTransferRepository.updateIstnHeader(tx, id, {
        receiveDate: new Date(body.receiveDate || new Date()),
        receiveBy: body.receiveBy,
        receiveById: body.receiveById,
        statusId: receivedDocumentStatus.id,
      });

      return {
        message: "ISTN received successfully (In Transit → Available)",
      };
    };

    return externalTx
      ? await executeReceive(externalTx)
      : await prisma.$transaction(executeReceive, {
        maxWait: TRANSACTION_TIMEOUT,
        timeout: TRANSACTION_TIMEOUT,
      });
  } catch (err) {
    throw commonErrorHandler(err, "ISTN", "ISTN Receive");
  }
};

module.exports = internalStockTransferService;

