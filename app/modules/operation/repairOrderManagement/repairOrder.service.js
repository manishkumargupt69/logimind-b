const commonHandler = require("../../../shared/errors/commonErrorHandler");
const prisma = require("../../../shared/prisma/prisma");
const CommonUtility = require("../../../shared/helpers/commonUtility");
const AppError = require('../../../shared/errors/AppError');
const statusHandlerService = require("../../masterData/configuration/statusHandler/statusHandler.service");
const repairOrderRepository = require("./repairOrder.repository");
const { mapRepairOrderItems, buildRepairOrderSerialRows } = require("./repairOrder.mapper");
const {
    recordInventoryIssue,
    recordInventoryReceipt,
} = require("../inventory/onHandInventoryDayWiseHelper");
const gatePassService = require("../../../modules/operation/gatePass/gatePass.service");

const {
    createInventoryTransaction,
    processLotWithSerials,
    processFIFOLots,
    updateOnHandAggregate,
    fetchRequiredStockStatuses,
    batchInsertSafe,
    findDuplicates,
} = require("../inventory/inventoryCommonHelper");


const repairOrderService = {};

const resolveRepairOrderItemMeta = (repairOrderLine) => {
    const item = repairOrderLine.item || {};

    return {
        itemCode: item.itemCode || repairOrderLine.itemName || repairOrderLine.itemId,
        itemGroupId: item.itemGroupId,
        itemSubGroupId: item.itemSubGroupId,
    };
};

repairOrderService.addRepairOrder = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {

            const prefixType = await repairOrderRepository.findPrefixType(tx, "RepairOrder");

            if (!prefixType) {
                throw AppError.notFound("Prefix type for Repair Order not found");
            }

            body.roNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.locationId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            if (body.submit) {

                await statusHandlerService.validateNextStatusTransition({
                    documentType: "RepairOrder",
                    currentStatus: "Draft",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });

                const submittedStatus =
                    await repairOrderRepository.findStatus(
                        tx,
                        "RepairOrderStatus",
                        "Submitted"
                    );

                if (!submittedStatus)
                    throw AppError.notFound("Submitted status not found");

                body.statusId = submittedStatus.id;

            } else {

                const draftStatus =
                    await repairOrderRepository.findStatus(
                        tx,
                        "RepairOrderStatus",
                        "Draft"
                    );

                if (!draftStatus)
                    throw AppError.notFound("Draft status not found");

                body.statusId = draftStatus.id;
            }

            const rawItems = Array.isArray(body.repairOrderItems) ? [...body.repairOrderItems] : [];

            if (rawItems.length) {
                body.repairOrderItems =
                    mapRepairOrderItems(rawItems);
            }

            const repairOrder = await repairOrderRepository.createRepairOrder(tx, body);

            if (rawItems.length && repairOrder.repairOrderItems?.length) {
                const roSerialRows = buildRepairOrderSerialRows(repairOrder.id, repairOrder.repairOrderItems, rawItems);
                if (roSerialRows.length) {
                    await batchInsertSafe(tx, "MST_Repair_Order_Serial", roSerialRows);
                }
            }

            let approvalFlow;

            if (body.submit) {
                approvalFlow =
                    await CommonUtility.generateApprovalFlow({
                        documentTypeName: "RepairOrder",
                        documentDate: body.roDate || new Date(),
                        amount: body.totalValue || 0,
                        documentId: repairOrder.id,
                        clientId: body.clientId,
                        createdById: body.createdById,
                        createdByRole: body.createdByRole,
                        companyId: body.companyId,
                        branchId: body.locationId,
                        tx,
                    });

            }

            return {
                message: "Repair Order added successfully",
                data: {
                    repairOrder,
                },
            };

        });

    } catch (err) {
        throw commonHandler(err, "Repair_Order", "addRepairOrder");
    }
};

repairOrderService.updateRepairOrder = async (body, id) => {

    try {

        return await prisma.$transaction(async (tx) => {

            const repairOrder =
                await repairOrderRepository.findRepairOrderById(tx, id);

            if (!repairOrder) {
                throw AppError.notFound("Repair Order not found");
            }

            const finalStatus =
                await CommonUtility.getFinalStatusId(
                    tx,
                    repairOrder.statusId,
                    body.submit,
                    body.statusId,
                    {
                        allowedUpdateInApproval: true,
                        codeType: "RepairOrderStatus",
                    },
                );

            if (
                finalStatus &&
                finalStatus !== repairOrder.statusId
            ) {

                await statusHandlerService.validateNextStatusTransition({
                    documentType: "RepairOrder",
                    currentStatus: repairOrder.statusId,
                    nextStatus: finalStatus,
                    clientId: repairOrder.clientId,
                    companyId: body.companyId || repairOrder.companyId,
                    tx,
                });

            }

            if (body.clientId !== repairOrder.clientId) {
                throw AppError.forbidden(
                    "You are not authorized to update this Record. Please contact your admin."
                );
            }

            const rawItems = Array.isArray(body.repairOrderItems) ? [...body.repairOrderItems] : null;

            if (rawItems) {
                await tx.MST_Repair_Order_Serial.deleteMany({
                    where: { repairOrderId: id },
                });

                body.repairOrderItems = {
                    deleteMany: {},
                    ...mapRepairOrderItems(rawItems),
                };
            }

            let approvalFlow;

            if (body.submit) {
                approvalFlow =
                    await CommonUtility.generateApprovalFlow({
                        documentTypeName: "RepairOrder",
                        documentDate: body.roDate || new Date(),
                        amount: body.totalValue || 0,
                        documentId: id,
                        clientId: repairOrder.clientId,
                        createdById: repairOrder.createdById,
                        createdByRole: repairOrder.createdByRole,
                        companyId: body.companyId,
                        branchId: body.locationId,
                        tx,
                    });

            }

            const updatedRepairOrder =
                await repairOrderRepository.updateRepairOrder(
                    tx,
                    id,
                    {
                        ...body,
                        statusId: finalStatus,
                    },
                );

            if (rawItems && updatedRepairOrder.repairOrderItems?.length) {
                const roSerialRows = buildRepairOrderSerialRows(id, updatedRepairOrder.repairOrderItems, rawItems);
                if (roSerialRows.length) {
                    await batchInsertSafe(tx, "MST_Repair_Order_Serial", roSerialRows);
                }
            }

            return {
                message: "Repair Order updated successfully",
                data: {
                    repairOrder: updatedRepairOrder,
                },
            };

        });

    } catch (err) {

        throw commonHandler(
            err,
            "Repair_Order",
            "updateRepairOrder",
        );

    }

};

repairOrderService.dispatchRepairOrder = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {

            const repairOrder =
                await repairOrderRepository.findRepairOrderForDispatch(tx, id);

            if (!repairOrder) {
                throw AppError.notFound("Repair Order not found.");
            }

            if (repairOrder.status?.codeValue !== "Approved") {
                throw AppError.badRequest(
                    "Only Approved Repair Orders can be dispatched."
                );
            }

            if (!body.dueDate) {
                throw AppError.badRequest("Due Date is required.");
            }

            const dueDate = new Date(body.dueDate);
            
            if (Number.isNaN(dueDate.getTime())) {
                throw AppError.badRequest("Invalid Due Date.");
            }

            if (!Array.isArray(body.items) || body.items.length === 0) {
                throw AppError.badRequest(
                    "At least one dispatch item is required."
                );
            }

            const repairOrderItemMap = new Map(
                    repairOrder.repairOrderItems.map(item => [item.id, item])
                );

            const dispatchItems = body.items.map((dispatchItem) => {
                const repairOrderLine = repairOrderItemMap.get(dispatchItem.repairOrderItemId);
                if (!repairOrderLine) {
                    throw AppError.badRequest(
                        `Repair Order Item ${dispatchItem.repairOrderItemId} not found.`
                    );
                }

                const itemMeta = resolveRepairOrderItemMeta(repairOrderLine);
                if (!repairOrderLine.itemId || !itemMeta.itemGroupId || !itemMeta.itemSubGroupId) {
                    throw AppError.badRequest(
                        `Item group/sub group is missing for repair order item ${itemMeta.itemCode}.`
                    );
                }

                return { dispatchItem, repairOrderLine, itemMeta };
            });

            if (!repairOrder.locationId || !repairOrder.storeId) {
                throw AppError.badRequest("Repair order location and store are required for dispatch.");
            }

            const targetLocationId = repairOrder.vendor?.branchId || repairOrder.locationId;
            const targetStoreId = repairOrder.storeId;

            const codes = await fetchRequiredStockStatuses(tx, [
                "Available",
                "Allocated",
                "In Transit",
            ]);

            const dispatchedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: "RepairOrderStatus",
                    codeValue: "Dispatched",
                },
            });

            if (!dispatchedStatus) {
                throw AppError.notFound("Repair Order Dispatch status not found.");
            }

            await statusHandlerService.validateNextStatusTransition({
                documentType: "RepairOrder",
                currentStatus: repairOrder.statusId,
                nextStatus: dispatchedStatus.id,
                clientId: repairOrder.clientId,
                companyId: repairOrder.companyId,
                tx,
            });
            
            const transaction = await createInventoryTransaction(tx, {
                docType: "REPAIR-ORDER-DISPATCH",
                docNumber: repairOrder.roNumber,
                trxDate: new Date(),
                itemGroupId: dispatchItems[0].itemMeta.itemGroupId,
                locationId: repairOrder.locationId,
                storeId: repairOrder.storeId,
                companyId: repairOrder.companyId,
                clientId: repairOrder.clientId,
                user: {
                    id: repairOrder.createdById,
                    role: repairOrder.createdByRole,
                    name: repairOrder.createdBy,
                },
                documentId: repairOrder.id,
            });
            
            const dayWiseMovements = [];
            const trxLotData = [];
            const trxSerialData = [];
            const trxItemData = [];
            const gatePassItems = [];
            const roSerialRows = [];
            
            for (const { dispatchItem, repairOrderLine, itemMeta } of dispatchItems) {
            
                const dispatchQty = Number(dispatchItem.dispatchQty);
            
                if (
                    dispatchItem.dispatchQty === undefined ||
                    dispatchItem.dispatchQty === null
                ) {
                    throw AppError.badRequest(
                        `Dispatch Qty is required for item ${repairOrderLine.itemName}.`
                    );
                }
            
                if (Number.isNaN(dispatchQty)) {
                    throw AppError.badRequest(
                        `Invalid Dispatch Qty for item ${repairOrderLine.itemName}.`
                    );
                }
            
                if (dispatchQty <= 0) {
                    throw AppError.badRequest(
                        `Dispatch Qty must be greater than zero for item ${repairOrderLine.itemName}.`
                    );
                }
            
                const alreadyDispatched = Number(repairOrderLine.dispatchQty || 0);
                
                if (alreadyDispatched + dispatchQty > repairOrderLine.plannedQty) {
                    throw AppError.badRequest(
                        `Dispatch Qty cannot be greater than Planned Qty for item ${repairOrderLine.itemName}.`
                    );
                }
            
            // =====================================================
            // PART 2 : Inventory Movement
            // =====================================================
            
            // Create / Update In-Transit OnHand
            const inTransitOnHand = await tx.INV_OnHand_Header.upsert({
                where: {
                    itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                        itemId: repairOrderLine.itemId,
                        locationId: targetLocationId,
                        storeId: targetStoreId,
                        stockStatusId: codes["In Transit"].id,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        companyId: repairOrder.companyId,
                    },
                },
                update: {
                    stockQty: {
                        increment: dispatchQty,
                    },
                },
                create: {
                    itemGroupId: itemMeta.itemGroupId,
                    itemSubGroupId: itemMeta.itemSubGroupId,
                    itemId: repairOrderLine.itemId,
                    locationId: targetLocationId,
                    storeId: targetStoreId,
                    companyId: repairOrder.companyId,
                    clientId: repairOrder.clientId,
                    stockQty: dispatchQty,
                    uom: repairOrderLine.uom,
                    stockStatusId: codes["In Transit"].id,
                    inventoryStatusId: repairOrderLine.inventoryStatusId,
                },
            });
            
            
            // =====================================================
            // SERIAL ITEMS
            // =====================================================
            
            const candidateSerials = dispatchItem.serialNo?.length
                ? dispatchItem.serialNo
                : (repairOrderLine.repairOrderSerials?.map((s) => s.serialNo) || []);

            if (candidateSerials.length) {
                const serialNos = candidateSerials
                    .map((serialNo) => String(serialNo || "").trim())
                    .filter(Boolean);

                if (serialNos.length !== dispatchQty) {
                    throw AppError.badRequest(
                        `Serial count (${serialNos.length}) does not match Dispatch Qty (${dispatchQty}) for item ${itemMeta.itemCode}.`
                    );
                }

                const duplicateSerials = findDuplicates(serialNos);
                if (duplicateSerials.length) {
                    throw AppError.badRequest(
                        `Duplicate serial(s) in request for ${itemMeta.itemCode}: ${duplicateSerials.join(", ")}`
                    );
                }

                const serialsToDispatch = await tx.INV_OnHand_Serial.findMany({
                    where: {
                        itemId: repairOrderLine.itemId,
                        serialNo: {
                            in: serialNos,
                        },
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: {
                            in: [codes.Allocated.id, codes.Available.id],
                        },
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                    },
                    include: {
                        onHandInventoryLot: true,
                    },
                });

                if (serialsToDispatch.length !== serialNos.length) {
                    const foundSerials = new Set(serialsToDispatch.map((serial) => serial.serialNo));
                    const missingSerials = serialNos.filter((serialNo) => !foundSerials.has(serialNo));
                    throw AppError.badRequest(
                        `Some serial numbers are not available for ${itemMeta.itemCode}: ${missingSerials.join(", ")}`
                    );
                }

                const serialsByStatus = [
                    {
                        statusId: codes.Allocated.id,
                        serials: serialsToDispatch.filter(
                            (serial) => serial.stockStatusId === codes.Allocated.id
                        ),
                    },
                    {
                        statusId: codes.Available.id,
                        serials: serialsToDispatch.filter(
                            (serial) => serial.stockStatusId === codes.Available.id
                        ),
                    },
                ];

                for (const statusSerialGroup of serialsByStatus) {
                    if (!statusSerialGroup.serials.length) continue;

                    const lotRecords = await processLotWithSerials(tx, {
                        serials: statusSerialGroup.serials,
                        sourceStatusId: statusSerialGroup.statusId,
                        targetStatusId: codes["In Transit"].id,
                        sourceLocation: {
                            locationId: repairOrder.locationId,
                            storeId: repairOrder.storeId,
                        },
                        targetLocation: {
                            locationId: targetLocationId,
                            storeId: targetStoreId,
                        },
                        targetOnHandId: inTransitOnHand.id,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        itemCode: itemMeta.itemCode,
                    });

                    trxLotData.push(
                        ...lotRecords.map((l) => ({
                            transactionId: transaction.id,
                            ...l,
                        }))
                    );

                    await updateOnHandAggregate(tx, {
                        itemId: repairOrderLine.itemId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: statusSerialGroup.statusId,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        companyId: repairOrder.companyId,
                        qty: statusSerialGroup.serials.length,
                        operation: "decrement",
                    });

                    dayWiseMovements.push({
                        type: "issue",
                        itemId: repairOrderLine.itemId,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: statusSerialGroup.statusId,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        qty: statusSerialGroup.serials.length,
                        companyId: repairOrder.companyId,
                        clientId: repairOrder.clientId,
                        date: new Date(),
                    });
                }

                trxSerialData.push(
                    ...serialNos.map((sn) => ({
                        transactionId: transaction.id,
                        itemId: repairOrderLine.itemId,
                        serialNo: sn,
                    }))
                );

                roSerialRows.push(
                    ...serialNos.map((sn) => ({
                        repairOrderId: repairOrder.id,
                        repairOrderItemId: repairOrderLine.id,
                        itemId: repairOrderLine.itemId,
                        serialNo: sn,
                    }))
                );

                dayWiseMovements.push({
                    type: "receipt",
                    itemId: repairOrderLine.itemId,
                    itemGroupId: itemMeta.itemGroupId,
                    itemSubGroupId: itemMeta.itemSubGroupId,
                    locationId: targetLocationId,
                    storeId: targetStoreId,
                    stockStatusId: codes["In Transit"].id,
                    inventoryStatusId: repairOrderLine.inventoryStatusId,
                    qty: dispatchQty,
                    companyId: repairOrder.companyId,
                    clientId: repairOrder.clientId,
                    date: new Date(),
                });

            } else {
            
                // =====================================================
                // NON SERIAL (FIFO)
                // =====================================================
            
                const allocatedLots = await tx.INV_OnHand_Lot.findMany({
                    where: {
                        itemId: repairOrderLine.itemId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: codes.Allocated.id,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        qty: {
                            gt: 0,
                        },
                    },
                    orderBy: {
                        createdAt: "asc",
                    },
                });

                if (!allocatedLots.length) {
                    throw AppError.badRequest(
                       `No allocated inventory found for item ${itemMeta.itemCode}.`
                    );
                }                
            
                const lotRecords = await processFIFOLots(tx, {
                    availableLots: allocatedLots,
                    requiredQty: dispatchQty,
                    targetStatusId: codes["In Transit"].id,
                    targetLocation: {
                        locationId: targetLocationId,
                        storeId: targetStoreId,
                    },
                    targetOnHandId: inTransitOnHand.id,
                    itemGroupId: itemMeta.itemGroupId,
                    itemSubGroupId: itemMeta.itemSubGroupId,
                    inventoryStatusId: repairOrderLine.inventoryStatusId,
                    itemCode: itemMeta.itemCode,
                });
            
                trxLotData.push(
                    ...lotRecords.map((l) => ({
                        transactionId: transaction.id,
                        ...l,
                    }))
                );
            
                await updateOnHandAggregate(tx, {
                    itemId: repairOrderLine.itemId,
                    locationId: repairOrder.locationId,
                    storeId: repairOrder.storeId,
                    stockStatusId: codes.Allocated.id,
                    inventoryStatusId: repairOrderLine.inventoryStatusId,
                    companyId: repairOrder.companyId,
                    qty: dispatchQty,
                    operation: "decrement",
                });

                dayWiseMovements.push(
                    {
                        type: "issue",
                        itemId: repairOrderLine.itemId,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: codes.Allocated.id,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        qty: dispatchQty,
                        companyId: repairOrder.companyId,
                        clientId: repairOrder.clientId,
                        date: new Date(),
                    },
                    {
                        type: "receipt",
                        itemId: repairOrderLine.itemId,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        locationId: targetLocationId,
                        storeId: targetStoreId,
                        stockStatusId: codes["In Transit"].id,
                        inventoryStatusId: repairOrderLine.inventoryStatusId,
                        qty: dispatchQty,
                        companyId: repairOrder.companyId,
                        clientId: repairOrder.clientId,
                        date: new Date(),
                    }
                );
            }
            
            
            // ===============================================
            // STEP 3 : Transaction Detail + Day Wise
            // ===============================================
            
            // Transaction Detail
            trxItemData.push({
                transactionId: transaction.id,
                itemId: repairOrderLine.itemId,
                itemSubGroupId: itemMeta.itemSubGroupId,
                itemCode: itemMeta.itemCode,
                qty: dispatchQty,
                uom: repairOrderLine.uom,
                stockStatusId: repairOrderLine.stockStatusId || codes.Allocated.id || codes.Available.id,
                inventoryStatusId: repairOrderLine.inventoryStatusId,
            });

            gatePassItems.push({
                itemId: repairOrderLine.itemId,
                itemName: repairOrderLine.itemName,
                inventoryStatusId: repairOrderLine.inventoryStatusId,
                stockStatusId: repairOrderLine.stockStatusId,
                uom: repairOrderLine.uom,
                dispatchQty,
                reason: dispatchItem.reason ?? repairOrderLine.reason,
                remark: dispatchItem.remarks ?? dispatchItem.remark ?? repairOrderLine.remark,
                serialNos: dispatchItem.serialNo?.length
                    ? dispatchItem.serialNo.map((s) => String(s || "").trim()).filter(Boolean)
                    : undefined,
            });
            
            // Update Repair Order Item Dispatch Qty
            await tx.MST_Repair_Order_Item.update({
                where: {
                    id: repairOrderLine.id,
                },
                data: {
                    dispatchQty: {
                        increment: dispatchQty,
                    },
                    remark: dispatchItem.remarks ?? dispatchItem.remark ?? repairOrderLine.remark,
                    reason: dispatchItem.reason ?? repairOrderLine.reason,
                },
            });
            
        }
            // =====================================================
            // STEP 4 : Save Inventory Transaction & Update Header
            // =====================================================
            
            // Save Transaction Data
            if (trxLotData.length) {
                await batchInsertSafe(tx, "INV_TRX_Lot", trxLotData);
            }
            
            if (trxSerialData.length) {
                await batchInsertSafe(tx, "INV_TRX_Serial", trxSerialData);
            }
            
            if (trxItemData.length) {
                await batchInsertSafe(tx, "INV_TRX_Detail", trxItemData);
            }

            if (roSerialRows.length) {
                const existingRoSerials = await tx.MST_Repair_Order_Serial.findMany({
                    where: { repairOrderId: repairOrder.id },
                    select: { repairOrderItemId: true, serialNo: true },
                });
                const existingKeys = new Set(existingRoSerials.map((s) => `${s.repairOrderItemId}_${s.serialNo}`));
                const toInsert = roSerialRows.filter((r) => !existingKeys.has(`${r.repairOrderItemId}_${r.serialNo}`));
                if (toInsert.length) {
                    await batchInsertSafe(tx, "MST_Repair_Order_Serial", toInsert);
                }
            }
            
            // Update Day Wise Inventory
            for (const movement of dayWiseMovements) {
                if (movement.type === "issue") {
                    await recordInventoryIssue(tx, movement);
                } else if (movement.type === "receipt") {
                    await recordInventoryReceipt(tx, movement);
                }
            }
            
            // Update Repair Order Header
            await tx.MST_Repair_Order.update({
                where: {
                    id: repairOrder.id,
                },
                data: {
                    dueDate: dueDate,
                    dispatchDate: new Date(),
                    statusId: dispatchedStatus.id,
                },
                
            });

            await gatePassService.addGatePass({
                locationId: targetLocationId,
                locationName: repairOrder.location?.branchName || null,
                storeId: targetStoreId,
                vendorId: repairOrder.vendorId,
                vendorName: repairOrder.vendorName,
                vendorAddress: repairOrder.vendorAddress,
                remarks: repairOrder.remarks,
                purposeId: repairOrder.purposeId,
                totalValue: 0,
                isReturnable: repairOrder.isReturnable,
                orderType: "RepairOrder",
                companyId: repairOrder.companyId,
                clientId: repairOrder.clientId,
                createdByRole: repairOrder.createdByRole,
                createdById: repairOrder.createdById,
                createdBy: repairOrder.createdBy,
                dispatchBy: repairOrder.dispatchBy,
                dispatchById: repairOrder.dispatchById,
                items: gatePassItems,
            }, tx);

            return {
                message: "Repair Order dispatched successfully.",
                data: repairOrder,
            };
        });

    } catch (err) { 
        throw commonHandler( err, "Repair_Order","dispatchRepairOrder" );
    }
};

repairOrderService.allocateInventoryOnApproval = async (tx, repairOrderId, user) => {
    try {
        const executeAllocation = async (transaction) => {
            const repairOrder = await repairOrderRepository.findRepairOrderForAllocation(transaction, repairOrderId);
            if (!repairOrder) {
                throw AppError.notFound("Repair Order not found for inventory allocation");
            }

            const existingAllocationTrx = await transaction.INV_TRX_Header.findFirst({
                where: {
                    docType: "RO-ALLOCATION",
                    docNumber: repairOrder.roNumber,
                },
            });

            if (existingAllocationTrx) {
                return { message: "Inventory already allocated for this Repair Order" };
            }

            const codes = await fetchRequiredStockStatuses(transaction, ["Available", "Allocated"]);

            const trxRecord = await createInventoryTransaction(transaction, {
                docType: "RO-ALLOCATION",
                docNumber: repairOrder.roNumber || "RO",
                trxDate: new Date(),
                itemGroupId: repairOrder.repairOrderItems?.[0]?.item?.itemGroupId || null,
                locationId: repairOrder.locationId,
                storeId: repairOrder.storeId,
                companyId: repairOrder.companyId,
                clientId: repairOrder.clientId,
                user: {
                    id: user?.id,
                    role: user?.role,
                    name: user?.name,
                },
                documentId: repairOrder.id,
            });

            const txnLotData = [];
            const txnSerialData = [];
            const txnItemData = [];
            const dayWiseMovements = [];

            for (const line of repairOrder.repairOrderItems || []) {
                const plannedQty = Number(line.plannedQty) || 0;
                if (plannedQty <= 0) continue;

                const itemMeta = resolveRepairOrderItemMeta(line);

                const availableOnHand = await transaction.INV_OnHand_Header.findFirst({
                    where: {
                        itemId: line.itemId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        companyId: repairOrder.companyId,
                        inventoryStatusId: line.inventoryStatusId,
                        stockStatusId: codes.Available.id,
                    },
                });

                if (!availableOnHand || (Number(availableOnHand.stockQty) || 0) < plannedQty) {
                    throw AppError.unprocessable(
                        `Insufficient available stock for item ${itemMeta.itemCode}. Required: ${plannedQty}, Available: ${availableOnHand?.stockQty || 0}`
                    );
                }

                // Decrement Available
                await updateOnHandAggregate(transaction, {
                    itemId: line.itemId,
                    locationId: repairOrder.locationId,
                    storeId: repairOrder.storeId,
                    inventoryStatusId: line.inventoryStatusId,
                    stockStatusId: codes.Available.id,
                    companyId: repairOrder.companyId,
                    qty: plannedQty,
                    operation: "decrement",
                });

                // Increment Allocated
                const allocatedOnHand = await transaction.INV_OnHand_Header.upsert({
                    where: {
                        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                            itemId: line.itemId,
                            locationId: repairOrder.locationId,
                            storeId: repairOrder.storeId,
                            inventoryStatusId: line.inventoryStatusId,
                            stockStatusId: codes.Allocated.id,
                            companyId: repairOrder.companyId,
                        },
                    },
                    update: { stockQty: { increment: plannedQty } },
                    create: {
                        clientId: repairOrder.clientId,
                        itemId: line.itemId,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockQty: plannedQty,
                        uom: line.uom,
                        inventoryStatusId: line.inventoryStatusId,
                        stockStatusId: codes.Allocated.id,
                        companyId: repairOrder.companyId,
                    },
                });

                dayWiseMovements.push(
                    {
                        type: "issue",
                        itemId: line.itemId,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: codes.Available.id,
                        inventoryStatusId: line.inventoryStatusId,
                        qty: plannedQty,
                        companyId: repairOrder.companyId,
                        clientId: repairOrder.clientId,
                        date: new Date(),
                    },
                    {
                        type: "receipt",
                        itemId: line.itemId,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        locationId: repairOrder.locationId,
                        storeId: repairOrder.storeId,
                        stockStatusId: codes.Allocated.id,
                        inventoryStatusId: line.inventoryStatusId,
                        qty: plannedQty,
                        companyId: repairOrder.companyId,
                        clientId: repairOrder.clientId,
                        date: new Date(),
                    }
                );

                const hasSerials = line.repairOrderSerials && line.repairOrderSerials.length > 0;

                if (hasSerials) {
                    const serialNos = line.repairOrderSerials.map((s) => s.serialNo);

                    const availableSerials = await transaction.INV_OnHand_Serial.findMany({
                        where: {
                            itemId: line.itemId,
                            serialNo: { in: serialNos },
                            locationId: repairOrder.locationId,
                            storeId: repairOrder.storeId,
                            inventoryStatusId: line.inventoryStatusId,
                            stockStatusId: codes.Available.id,
                        },
                        include: { onHandInventoryLot: true },
                    });

                    if (availableSerials.length < serialNos.length) {
                        const found = new Set(availableSerials.map((s) => s.serialNo));
                        const missing = serialNos.filter((sn) => !found.has(sn));
                        throw AppError.unprocessable(
                            `Insufficient available serials for ${itemMeta.itemCode}. Missing: ${missing.join(", ")}`
                        );
                    }

                    const lotRecords = await processLotWithSerials(transaction, {
                        serials: availableSerials,
                        sourceStatusId: codes.Available.id,
                        targetStatusId: codes.Allocated.id,
                        sourceLocation: {
                            locationId: repairOrder.locationId,
                            storeId: repairOrder.storeId,
                        },
                        targetLocation: {
                            locationId: repairOrder.locationId,
                            storeId: repairOrder.storeId,
                        },
                        sourceOnHandId: availableOnHand.id,
                        targetOnHandId: allocatedOnHand.id,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        inventoryStatusId: line.inventoryStatusId,
                        itemCode: itemMeta.itemCode,
                    });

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
                    const availableLots = await transaction.INV_OnHand_Lot.findMany({
                        where: { onHandInventoryId: availableOnHand.id, qty: { gt: 0 } },
                        orderBy: { createdAt: "asc" },
                    });

                    const lotRecords = await processFIFOLots(transaction, {
                        availableLots,
                        requiredQty: plannedQty,
                        targetStatusId: codes.Allocated.id,
                        targetLocation: {
                            locationId: repairOrder.locationId,
                            storeId: repairOrder.storeId,
                        },
                        targetOnHandId: allocatedOnHand.id,
                        itemGroupId: itemMeta.itemGroupId,
                        itemSubGroupId: itemMeta.itemSubGroupId,
                        inventoryStatusId: line.inventoryStatusId,
                        itemCode: itemMeta.itemCode,
                    });

                    txnLotData.push(
                        ...lotRecords.map((lr) => ({
                            transactionId: trxRecord.id,
                            ...lr,
                        }))
                    );
                }

                txnItemData.push({
                    transactionId: trxRecord.id,
                    itemId: line.itemId,
                    itemSubGroupId: itemMeta.itemSubGroupId,
                    itemCode: itemMeta.itemCode,
                    qty: plannedQty,
                    uom: line.uom,
                    inventoryStatusId: line.inventoryStatusId,
                    stockStatusId: codes.Allocated.id,
                });
            }

            if (txnLotData.length) {
                await batchInsertSafe(transaction, "INV_TRX_Lot", txnLotData);
            }
            if (txnSerialData.length) {
                await batchInsertSafe(transaction, "INV_TRX_Serial", txnSerialData);
            }
            if (txnItemData.length) {
                await batchInsertSafe(transaction, "INV_TRX_Detail", txnItemData);
            }

            for (const movement of dayWiseMovements) {
                if (movement.type === "issue") {
                    await recordInventoryIssue(transaction, movement);
                } else if (movement.type === "receipt") {
                    await recordInventoryReceipt(transaction, movement);
                }
            }

            return { message: "Repair Order inventory allocated successfully" };
        };

        return tx ? await executeAllocation(tx) : await prisma.$transaction(executeAllocation);
    } catch (err) {
        throw commonHandler(err, "Repair_Order", "allocateInventoryOnApproval");
    }
};

module.exports = repairOrderService;
