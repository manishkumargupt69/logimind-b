const mrService = {};
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const prisma = require("../../../../shared/prisma/prisma");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const mrRepository = require("./materialRequest.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const { mapMrDetails, calculateMrTotals } = require("./materialRequest.mapper");
const {
    batchInsertSafe,
    createInventoryTransaction,
    fetchRequiredStockStatuses,
    updateOnHandAggregate,
} = require("../../inventory/inventoryCommonHelper");
const {
    recordInventoryIssue,
} = require("../../inventory/onHandInventoryDayWiseHelper");

function isJobSheetMr(mr, detail) {
    if (!mr && !detail) return false;
    const reqType = String(mr?.requestType || detail?.materialRequest?.requestType || "").toUpperCase();
    if (["JOBSHEET", "JOB_SHEET", "JOB SHEET"].includes(reqType)) return true;
    if (mr?.jobSheetId || detail?.materialRequest?.jobSheetId) return true;
    return false;
}

function isOrmMr(mr, detail) {
    if (!mr && !detail) return false;
    const reqType = String(mr?.requestType || detail?.materialRequest?.requestType || "").toUpperCase();
    if (["ORM", "ON_ROAD_MAINTENANCE", "ON ROAD MAINTENANCE"].includes(reqType)) return true;
    if (mr?.ormId || detail?.materialRequest?.ormId || detail?.ormPartId) return true;
    return false;
}

const normalizeMrPayload = (payload = {}) => {
    const data = { ...payload };

    const optionalIds = [
        "jobSheetId",
        "vehicleId",
        "employeeId",
        "driverId",
        "departmentId",
        "supervisorId",
    ];

    for (const key of optionalIds) {
        if (data[key] === "" || data[key] === undefined) {
            data[key] = null;
        }
    }

    if (data.requestType) {
        data.requestType = String(data.requestType).toUpperCase();
    }

    return data;
};

mrService.addMR = async (rawBody) => {
    try {
        const body = normalizeMrPayload(rawBody);
        return await prisma.$transaction(async (tx) => {
            const prefixType = await mrRepository.findPrefixType(tx);
            if (!prefixType) {
                throw AppError.notFound("Prefix type for Material Request not found");
            }

            body.mrNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "MaterialRequest",
                    currentStatus: "Draft",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });

                const submittedStatus = await mrRepository.findStatus(tx, "MaterialRequestStatus", "Submitted");
                if (!submittedStatus) throw AppError.notFound("Submitted status not found");
                body.statusId = submittedStatus.id;
            } else {
                const initialStatus = await mrRepository.findStatus(tx, "MaterialRequestStatus", "Draft")
                    || await mrRepository.findStatus(tx, "MaterialRequestStatus", "Created");
                if (!initialStatus) throw AppError.notFound("Draft/Created status not found for MaterialRequestStatus");
                body.statusId = initialStatus.id;
            }

            if (Array.isArray(body.materialRequestDetails)) {
                const totals = calculateMrTotals(body.materialRequestDetails);
                Object.assign(body, totals);
                body.materialRequestDetails = mapMrDetails(body.materialRequestDetails);
            }

            const createdMR = await mrRepository.createMr(tx, body);

            if (body.submit) {
                await CommonUtility.generateApprovalFlow({
                    documentTypeName: "MaterialRequest",
                    documentDate: new Date(),
                    amount: 0,
                    documentId: createdMR.id,
                    clientId: body.clientId,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId,
                    tx,
                });
            }

            return {
                status: "success",
                message: "Material Request added successfully",
                data: {
                    mr: createdMR,
                },
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });
    } catch (err) {
        throw commonHandler(err, "Inventory_Mr", "addMR");
    }
};

mrService.updateMR = async (rawBody, id) => {
    try {
        const body = normalizeMrPayload(rawBody);
        return await prisma.$transaction(async (tx) => {
            const mr = await mrRepository.findMrById(tx, id);

            if (!mr) {
                throw AppError.notFound("Material Request not found");
            }

            const finalStatus = await CommonUtility.getFinalStatusId(
                tx,
                mr.statusId,
                body.submit,
                body.statusId,
                { allowedUpdateInApproval: true, codeType: "MaterialRequestStatus" },
            );

            if (finalStatus && finalStatus !== mr.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "MaterialRequest",
                    currentStatus: mr.statusId,
                    nextStatus: finalStatus,
                    clientId: mr.clientId,
                    companyId: body.companyId || mr.companyId,
                    tx,
                });
            }

            if (Array.isArray(body.materialRequestDetails)) {
                const totals = calculateMrTotals(body.materialRequestDetails);
                Object.assign(body, totals);
                body.materialRequestDetails = {
                    deleteMany: {},
                    ...mapMrDetails(body.materialRequestDetails),
                };
            }

            if (body.submit) {
                await CommonUtility.generateApprovalFlow({
                    documentTypeName: "MaterialRequest",
                    documentDate: new Date(),
                    amount: 0,
                    documentId: mr.id,
                    clientId: mr.clientId,
                    createdById: mr.createdById,
                    createdByRole: mr.createdByRole,
                    companyId: mr.companyId,
                    branchId: mr.branchId,
                    tx,
                });
            }

            const updatedMR = await mrRepository.updateMr(tx, id, { ...body, statusId: finalStatus });

            return {
                message: "Material Request updated successfully",
                data: {
                    mr: updatedMR,
                },
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });
    } catch (err) {
        throw commonHandler(err, "Inventory_Mr", "updateMR");
    }
};

mrService.recalculateMrHeaderQuantities = async (tx, materialRequestId, actionType) => {
    if (!materialRequestId) return null;
    const client = tx || prisma;
    const details = await client.INV_Material_Request_Detail.findMany({
        where: { materialRequestId },
        select: {
            requestedQty: true,
            approvedQty: true,
            issuedQty: true,
            consumedQty: true,
            returnedQty: true,
        },
    });

    const totals = calculateMrTotals(details);

    let effectiveAction = actionType;
    if (!effectiveAction) {
        if (totals.totalReturnedQty > 0) {
            effectiveAction = "RETURN";
        } else if (totals.totalConsumedQty > 0) {
            effectiveAction = "CONSUME";
        } else if (totals.totalIssuedQty > 0) {
            effectiveAction = "ISSUE";
        }
    }

    const statusUpdate = {};
    let targetStatusCodeValue = null;

    if (effectiveAction === "ISSUE") {
        const effectiveApproved = totals.totalApprovedQty > 0 ? totals.totalApprovedQty : totals.totalRequestedQty;
        const isFullyIssued = totals.totalIssuedQty >= effectiveApproved && details.every((d) => {
            const target = Number(d.approvedQty) > 0 ? Number(d.approvedQty) : Number(d.requestedQty || 0);
            return Number(d.issuedQty || 0) >= target;
        });
        targetStatusCodeValue = isFullyIssued ? "Issued" : "Partially Issued";
    } else if (effectiveAction === "CONSUME" || effectiveAction === "RETURN") {
        const isFullyAccounted = totals.totalIssuedQty > 0 &&
            (totals.totalConsumedQty + totals.totalReturnedQty) >= totals.totalIssuedQty &&
            details.every((d) => {
                const issued = Number(d.issuedQty || 0);
                const consumed = Number(d.consumedQty || 0);
                const returned = Number(d.returnedQty || 0);
                return (consumed + returned) >= issued;
            });

        if (isFullyAccounted) {
            targetStatusCodeValue = "Closed";
        } else if (effectiveAction === "CONSUME") {
            targetStatusCodeValue = "Partially Consumed";
        } else if (effectiveAction === "RETURN") {
            targetStatusCodeValue = "Partially Returned";
        }
    }

    if (targetStatusCodeValue) {
        const headerStatus = await client.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: "MaterialRequestStatus",
                codeValue: targetStatusCodeValue,
                deleted: false,
            },
        });

        if (!headerStatus) {
            throw AppError.notFound(`Status '${targetStatusCodeValue}' not found for codeType 'MaterialRequestStatus'`);
        }

        statusUpdate.statusId = headerStatus.id;
    }

    await client.INV_Material_Request.update({
        where: { id: materialRequestId },
        data: {
            ...totals,
            ...statusUpdate,
        },
    });

    return totals;
};

mrService.createMRIssueRecords = async (tx, materialRequestId) => {
    const mr = await tx.INV_Material_Request.findUnique({
        where: { id: materialRequestId },
        include: {
            materialRequestDetails: true,
        },
    });

    if (!mr) {
        throw AppError.notFound("Material Request not found");
    }

    if (!mr.materialRequestDetails?.length) return;

    for (const detail of mr.materialRequestDetails) {
        const approvedQty = Number(detail.approvedQty) > 0 ? Number(detail.approvedQty) : Number(detail.requestedQty);
        const issuedQty = Number(detail.issuedQty) || 0;
        const balanceQty = Math.max(0, approvedQty - issuedQty);
        await tx.INV_Material_Request_Detail.update({
            where: { id: detail.id },
            data: {
                approvedQty,
                balanceQty,
            },
        });
    }

    await mrService.recalculateMrHeaderQuantities(tx, materialRequestId);

    if (mr.jobSheetId) {
        for (const detail of mr.materialRequestDetails) {
            const approvedQty = Number(detail.approvedQty) > 0 ? Number(detail.approvedQty) : Number(detail.requestedQty);
            await tx.FLT_Jobsheet_Material_Requirement.updateMany({
                where: {
                    OR: [
                        { mrDetailId: detail.id },
                        { materialRequestId: mr.id, itemId: detail.itemId },
                        { jobSheetId: mr.jobSheetId, itemId: detail.itemId },
                    ],
                },
                data: {
                    approvedQty: approvedQty,
                    pendingQty: approvedQty,
                    status: "Approved",
                },
            });
        }
    }

    if (mr.ormId || mr.requestType === "ORM") {
        for (const detail of mr.materialRequestDetails) {
            const approvedQty = Number(detail.approvedQty) > 0 ? Number(detail.approvedQty) : Number(detail.requestedQty);
            await tx.FLT_ORM_Part.updateMany({
                where: {
                    OR: [
                        ...(detail.ormPartId ? [{ id: detail.ormPartId }] : []),
                        ...(mr.ormId ? [{ ormId: mr.ormId, itemId: detail.itemId }] : []),
                    ],
                },
                data: {
                    reqQty: approvedQty,
                },
            });
        }
    }
};

const extractMaterialsList = (body = {}) => {
    if (Array.isArray(body)) {
        return body;
    }
    const list = Array.isArray(body.materials)
        ? body.materials
        : (Array.isArray(body.items) ? body.items : null);

    if (list) {
        const { materials, items, ...commonFields } = body;
        return list.map(item => ({ ...commonFields, ...item }));
    }

    return [body];
};

mrService.issueMaterial = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const materialsList = extractMaterialsList(body);
            if (!materialsList.length) {
                throw AppError.badRequest("No materials provided for issue");
            }

            const affectedMrIds = new Set();
            const results = [];

            for (const item of materialsList) {
                const {
                    mrIssueId,
                    mrDetailId,
                    issueQty,
                    issuedBy,
                    issuedById,
                    issuedByRole,
                    remarks,
                    serialNos = [],
                } = item;

                const targetIssueId = mrIssueId || mrDetailId;

                if (!targetIssueId) {
                    throw AppError.badRequest("mrIssueId or mrDetailId is required");
                }

                const qty = Number(issueQty);

                if (!issueQty || Number.isNaN(qty) || qty <= 0) {
                    throw AppError.badRequest("issueQty must be greater than 0");
                }

                const material = await mrRepository.findMrDetailById(tx, targetIssueId);

                if (!material) {
                    throw AppError.notFound("Material request detail record not found");
                }

                const availableToIssue = Number(material.balanceQty) > 0
                    ? Number(material.balanceQty)
                    : Math.max(0, (Number(material.approvedQty) > 0 ? Number(material.approvedQty) : Number(material.requestedQty)) - Number(material.issuedQty || 0));

                if (material.isIssued && availableToIssue <= 0) {
                    throw AppError.badRequest("Material already fully issued");
                }

                if (qty > availableToIssue) {
                    throw AppError.badRequest(
                        `issueQty (${qty}) cannot exceed balanceQty (${availableToIssue})`
                    );
                }

                const mr = material.materialRequest;
                const companyId = mr?.companyId || material.companyId;
                const clientId = mr?.clientId || material.clientId;
                const locationId = mr?.branchId;
                const storeId = material.storeId || mr?.storeId;

                if (!locationId || !storeId) {
                    throw AppError.badRequest("Location and Store are required to issue material");
                }

                const defaultUom = material.uom || material.item?.uom;

                const stockCodes = await fetchRequiredStockStatuses(tx, ["Available"]);

                const lots = await mrRepository.findAvailableLots(
                    tx,
                    material.itemId,
                    storeId,
                    locationId,
                    stockCodes.Available.id
                );

                if (!lots.length) {
                    throw AppError.badRequest("No stock available in lots");
                }

                const issueTimeStockQty = lots.reduce((sum, lot) => sum + Number(lot.qty || 0), 0);

                const isSerialized = lots.some(lot => lot.onHandInventorySerials?.length > 0);

                let allocations = [];
                let totalAmount = 0;

                if (isSerialized) {
                    if (!serialNos.length) {
                        throw AppError.badRequest("serialNos are required for serialized items");
                    }
                    if (serialNos.length !== qty) {
                        throw AppError.badRequest(`Serial count (${serialNos.length}) must match issueQty (${qty})`);
                    }

                    const uniqueSerials = new Set(serialNos);
                    if (uniqueSerials.size !== serialNos.length) {
                        throw AppError.badRequest("Duplicate serial numbers found");
                    }

                    const matchedSerials = await tx.INV_OnHand_Serial.findMany({
                        where: {
                            itemId: material.itemId,
                            stockStatusId: stockCodes.Available.id,
                            onHandInventoryLotId: { in: lots.map(l => l.id) },
                            serialNo: { in: serialNos },
                        },
                    });

                    if (matchedSerials.length !== serialNos.length) {
                        const foundSet = new Set(matchedSerials.map(s => s.serialNo));
                        const missing = serialNos.filter(s => !foundSet.has(s));
                        throw AppError.badRequest(`Serial(s) not available: ${missing.join(", ")}`);
                    }

                    const lotMap = new Map(lots.map(l => [l.id, l]));
                    const groupedByLot = new Map();

                    for (const serial of matchedSerials) {
                        const lotId = serial.onHandInventoryLotId;
                        if (!groupedByLot.has(lotId)) {
                            groupedByLot.set(lotId, { lot: lotMap.get(lotId), serials: [] });
                        }
                        groupedByLot.get(lotId).serials.push(serial);
                    }

                    for (const { lot, serials } of groupedByLot.values()) {
                        const allocatedQty = serials.length;
                        const amount = allocatedQty * lot.rate;
                        allocations.push({ lot, issuedQty: allocatedQty, amount, serials });
                        totalAmount += amount;
                    }
                } else {
                    const fifoResult = mrRepository.calculateFIFOAmount(lots, qty);

                    if (fifoResult.remainingQty > 0) {
                        throw AppError.badRequest(`Insufficient stock. Short by ${fifoResult.remainingQty} qty`);
                    }

                    totalAmount = fifoResult.totalAmount;
                    allocations = fifoResult.allocations;
                }

                const lotDetails = [];
                const issueHistory = [];
                const trxDetails = [];
                const trxLots = [];
                const dayWiseMovements = [];
                const updateLotPromises = [];
                const issueSerialRows = [];
                const txnSerialData = [];

                const inventoryTransaction = await createInventoryTransaction(tx, {
                    docType: "MR-MATERIAL-ISSUE",
                    docNumber: mr?.mrNumber || material.materialRequestId,
                    trxDate: new Date(),
                    itemGroupId: material.itemGroupId,
                    locationId,
                    storeId,
                    companyId,
                    clientId,
                    user: {
                        id: issuedById || mr?.createdById,
                        role: issuedByRole || mr?.createdByRole,
                        name: issuedBy || mr?.createdBy,
                    },
                });

                const issuedStockStatus = await tx.MST_GBL_Stock_Status.findFirst({
                    where: {
                        OR: [
                            { status: { equals: "Issued", mode: "insensitive" } },
                            { code: { equals: "Issued", mode: "insensitive" } },
                        ],
                        deleted: false,
                    },
                });

                if (!issuedStockStatus) throw AppError.notFound("Issued stock status not found");

                for (const allocation of allocations) {
                    const lot = allocation.lot;
                    const allocatedQty = Number(allocation.issuedQty);
                    const uom = defaultUom || lot.uom || lot.onHandInventory?.uom;

                    if (isSerialized) {
                        const serialsForLot = allocation.serials;

                        const issuedOnHand = await tx.INV_OnHand_Header.upsert({
                            where: {
                                itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                                    itemId: material.itemId,
                                    locationId,
                                    storeId,
                                    inventoryStatusId: lot.inventoryStatusId,
                                    stockStatusId: issuedStockStatus.id,
                                    companyId,
                                },
                            },
                            update: {
                                stockQty: { increment: serialsForLot.length },
                            },
                            create: {
                                itemId: material.itemId,
                                itemGroupId: material.itemGroupId || material.item?.itemGroupId || lot.itemGroupId,
                                itemSubGroupId: material.itemSubGroupId || material.item?.itemSubGroupId || lot.itemSubGroupId,
                                locationId,
                                storeId,
                                companyId,
                                clientId,
                                stockQty: serialsForLot.length,
                                inventoryStatusId: lot.inventoryStatusId,
                                stockStatusId: issuedStockStatus.id,
                            },
                        });

                        const issuedLot = await tx.INV_OnHand_Lot.upsert({
                            where: {
                                itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                                    itemId: material.itemId,
                                    locationId,
                                    storeId,
                                    lotNo: lot.lotNo,
                                    inventoryStatusId: lot.inventoryStatusId,
                                    stockStatusId: issuedStockStatus.id,
                                },
                            },
                            update: {
                                qty: { increment: serialsForLot.length },
                                totalValue: { increment: serialsForLot.length * lot.rate },
                            },
                            create: {
                                itemId: material.itemId,
                                itemGroupId: material.itemGroupId || material.item?.itemGroupId || lot.itemGroupId,
                                itemSubGroupId: material.itemSubGroupId || material.item?.itemSubGroupId || lot.itemSubGroupId,
                                itemCode: material.item?.itemCode || lot.itemCode,
                                locationId,
                                storeId,
                                lotNo: lot.lotNo,
                                qty: serialsForLot.length,
                                rate: lot.rate,
                                totalValue: serialsForLot.length * lot.rate,
                                inventoryStatusId: lot.inventoryStatusId,
                                stockStatusId: issuedStockStatus.id,
                                onHandInventoryId: issuedOnHand.id,
                            },
                        });

                        for (const serial of serialsForLot) {
                            await tx.INV_OnHand_Serial.update({
                                where: { id: serial.id },
                                data: {
                                    stockStatusId: issuedStockStatus.id,
                                    onHandInventoryId: issuedOnHand.id,
                                    onHandInventoryLotId: issuedLot.id,
                                },
                            });

                            issueSerialRows.push({
                                materialRequestId: material.materialRequestId,
                                mrDetailId: material.id,
                                lotId: issuedLot.id,
                                lotNo: lot.lotNo,
                                serialNo: serial.serialNo,
                            });

                            txnSerialData.push({
                                transactionId: inventoryTransaction.id,
                                itemId: material.itemId,
                                serialNo: serial.serialNo,
                            });
                        }

                        lotDetails.push({
                            materialRequestId: material.materialRequestId,
                            mrDetailId: material.id,
                            lotId: lot.id,
                            lotNo: lot.lotNo,
                            issuedQty: allocatedQty,
                            rate: lot.rate,
                            amount: allocation.amount,
                        });

                        issueHistory.push({
                            materialRequestId: material.materialRequestId,
                            mrDetailId: material.id,
                            itemId: material.itemId,
                            storeId,
                            lotId: lot.id,
                            lotNo: lot.lotNo,
                            rate: lot.rate,
                            amount: allocation.amount,
                            issueQty: allocatedQty,
                            issuedBy: issuedBy || material.createdBy,
                            remarks: remarks ?? null,
                        });

                        trxDetails.push({
                            transactionId: inventoryTransaction.id,
                            itemSubGroupId: material.itemSubGroupId,
                            itemId: material.itemId,
                            itemCode: material.item?.itemCode,
                            qty: allocatedQty,
                            uom,
                            inventoryStatusId: lot.inventoryStatusId,
                            stockStatusId: lot.stockStatusId,
                        });

                        trxLots.push({
                            transactionId: inventoryTransaction.id,
                            itemId: material.itemId,
                            lotNum: lot.lotNo,
                            qty: allocatedQty,
                            rate: lot.rate,
                        });

                        dayWiseMovements.push({
                            itemId: material.itemId,
                            itemGroupId: material.itemGroupId,
                            itemSubGroupId: material.itemSubGroupId,
                            locationId,
                            storeId,
                            inventoryStatusId: lot.inventoryStatusId,
                            stockStatusId: lot.stockStatusId,
                            qty: allocatedQty,
                            date: new Date(),
                            companyId,
                            clientId,
                        });
                    } else {
                        lotDetails.push({
                            materialRequestId: material.materialRequestId,
                            mrDetailId: material.id,
                            lotId: lot.id,
                            lotNo: lot.lotNo,
                            issuedQty: allocatedQty,
                            rate: lot.rate,
                            amount: allocation.amount,
                        });

                        issueHistory.push({
                            materialRequestId: material.materialRequestId,
                            mrDetailId: material.id,
                            itemId: material.itemId,
                            storeId,
                            lotId: lot.id,
                            lotNo: lot.lotNo,
                            rate: lot.rate,
                            amount: allocation.amount,
                            issueQty: allocatedQty,
                            issuedBy: issuedBy || material.createdBy,
                            remarks: remarks ?? null,
                        });

                        trxDetails.push({
                            transactionId: inventoryTransaction.id,
                            itemSubGroupId: material.itemSubGroupId,
                            itemId: material.itemId,
                            itemCode: material.item?.itemCode,
                            qty: allocatedQty,
                            uom,
                            inventoryStatusId: lot.inventoryStatusId,
                            stockStatusId: lot.stockStatusId,
                        });

                        trxLots.push({
                            transactionId: inventoryTransaction.id,
                            itemId: material.itemId,
                            lotNum: lot.lotNo,
                            qty: allocatedQty,
                            rate: lot.rate,
                        });

                        dayWiseMovements.push({
                            itemId: material.itemId,
                            itemGroupId: material.itemGroupId,
                            itemSubGroupId: material.itemSubGroupId,
                            locationId,
                            storeId,
                            inventoryStatusId: lot.inventoryStatusId,
                            stockStatusId: lot.stockStatusId,
                            qty: allocatedQty,
                            date: new Date(),
                            companyId,
                            clientId,
                        });
                    }

                    const newQty = Number(lot.qty) - allocatedQty;

                    updateLotPromises.push(
                        mrRepository.updateLot(tx, lot.id, newQty, newQty * lot.rate)
                    );

                    updateLotPromises.push(
                        updateOnHandAggregate(tx, {
                            itemId: material.itemId,
                            locationId,
                            storeId,
                            inventoryStatusId: lot.inventoryStatusId,
                            stockStatusId: lot.stockStatusId,
                            companyId,
                            qty: allocatedQty,
                            operation: "decrement",
                        })
                    );
                }

                const newIssuedQty = Number(material.issuedQty || 0) + qty;
                const effectiveApprovedQty = Number(material.approvedQty) > 0 ? Number(material.approvedQty) : Number(material.requestedQty);
                const newBalanceQty = Math.max(0, effectiveApprovedQty - newIssuedQty);

                await Promise.all([
                    mrRepository.updateMrDetail(tx, material.id, {
                        issuedQty: newIssuedQty,
                        balanceQty: newBalanceQty,
                        issuedBy,
                        issuedByRole,
                        issuedById,
                        isIssued: true,
                        issuedAt: new Date(),
                        totalAmount: Number(material.totalAmount || 0) + totalAmount,
                    }),

                    mrRepository.createMrIssueHistory(tx, issueHistory),

                    mrRepository.createMrIssueLotDetails(tx, lotDetails),

                    batchInsertSafe(tx, "INV_TRX_Detail", trxDetails),

                    batchInsertSafe(tx, "INV_TRX_Lot", trxLots),

                    ...(issueSerialRows.length
                        ? [batchInsertSafe(tx, "INV_MR_Issue_Serial", issueSerialRows)]
                        : []),
                    ...(txnSerialData.length
                        ? [batchInsertSafe(tx, "INV_TRX_Serial", txnSerialData)]
                        : []),

                    ...updateLotPromises,
                ]);

                affectedMrIds.add(material.materialRequestId);

                for (const movement of dayWiseMovements) {
                    await recordInventoryIssue(tx, movement);
                }

                if (isJobSheetMr(mr, material)) {
                    // Sync JobSheet material requirements and FLT_Material_Against_Jobsheet
                    const jsReqs = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                        where: {
                            OR: [
                                { mrDetailId: material.id },
                                ...(material.materialRequestId ? [{ materialRequestId: material.materialRequestId, itemId: material.itemId }] : []),
                                ...(mr?.id ? [{ materialRequestId: mr.id, itemId: material.itemId }] : []),
                                ...(mr?.jobSheetId ? [{ jobSheetId: mr.jobSheetId, itemId: material.itemId }] : []),
                            ],
                        },
                    });

                    const affectedJsIds = new Set();
                    if (mr?.jobSheetId) affectedJsIds.add(mr.jobSheetId);

                    const jsStatus = newBalanceQty <= 0 ? "Issued" : "Partially Issued";

                    for (const jsReq of jsReqs) {
                        if (jsReq.jobSheetId) affectedJsIds.add(jsReq.jobSheetId);

                        const reqApproved = Number(jsReq.approvedQty) > 0 ? Number(jsReq.approvedQty) : (Number(jsReq.requiredQty) || Number(material.approvedQty));
                        const reqIssued = Number(newIssuedQty);
                        const reqPending = Math.max(0, reqApproved - reqIssued);

                        await tx.FLT_Jobsheet_Material_Requirement.update({
                            where: { id: jsReq.id },
                            data: {
                                issuedQty: reqIssued,
                                pendingQty: reqPending,
                                status: jsStatus,
                            },
                        });
                    }

                    const jsReqIds = jsReqs.map((r) => r.id).filter(Boolean);
                    const jsJobSheetIds = Array.from(affectedJsIds);

                    const jsMaterials = await tx.FLT_Material_Against_Jobsheet.findMany({
                        where: {
                            OR: [
                                ...(jsReqIds.length ? [{ materialRequestId: { in: jsReqIds } }] : []),
                                ...(jsJobSheetIds.length ? [{ jobSheetId: { in: jsJobSheetIds }, itemId: material.itemId }] : []),
                                { materialRequest: { mrDetailId: material.id } },
                            ],
                        },
                    });

                    for (const jsMat of jsMaterials) {
                        const currentIssued = Number(newIssuedQty);
                        const approvedQty = Number(jsMat.approvedQty || 0);
                        const balanceQty = Math.max(0, approvedQty - currentIssued);
                        const consumedQty = Number(jsMat.consumedQty || 0);
                        const returnedQty = Number(jsMat.returnedQty || 0);
                        const toBeReturned = Math.max(0, currentIssued - consumedQty - returnedQty);

                        await tx.FLT_Material_Against_Jobsheet.update({
                            where: { id: jsMat.id },
                            data: {
                                stockQty: issueTimeStockQty,
                                issuedQty: currentIssued,
                                balanceQty: balanceQty,
                                toBeReturnedQty: toBeReturned,
                                isIssued: currentIssued >= approvedQty,
                                issuedBy: issuedBy || mr?.createdBy || null,
                                issuedByRole: issuedByRole || mr?.createdByRole || null,
                                issuedAt: new Date(),
                                updateAt: new Date(),
                            },
                        });
                    }
                } else if (isOrmMr(mr, material)) {
                    const ormId = mr?.ormId || material.ormPart?.ormId;
                    const ormParts = await tx.FLT_ORM_Part.findMany({
                        where: {
                            OR: [
                                ...(material.ormPartId ? [{ id: material.ormPartId }] : []),
                                ...(ormId ? [{ ormId, itemId: material.itemId }] : []),
                            ],
                        },
                    });

                    for (const ormPart of ormParts) {
                        const currentIssued = Number(ormPart.issueQty || 0) + qty;
                        await tx.FLT_ORM_Part.update({
                            where: { id: ormPart.id },
                            data: {
                                issueQty: currentIssued,
                            },
                        });

                        if (issueSerialRows.length) {
                            for (const s of issueSerialRows) {
                                const existingSerial = await tx.FLT_ORM_Part_Serial.findFirst({
                                    where: {
                                        ormPartId: ormPart.id,
                                        serialNo: s.serialNo,
                                    },
                                });
                                if (!existingSerial) {
                                    await tx.FLT_ORM_Part_Serial.create({
                                        data: {
                                            ormId: ormPart.ormId,
                                            ormPartId: ormPart.id,
                                            itemId: ormPart.itemId,
                                            serialNo: s.serialNo,
                                        },
                                    });
                                }
                            }
                        }
                    }
                }

                const reqType = String(mr?.requestType || material?.materialRequest?.requestType || "").toUpperCase();
                const targetVehicleId = mr?.vehicleId || mr?.jobSheet?.vehicleId;
                if (targetVehicleId && reqType === "VEHICLE") {
                    if (issueSerialRows.length) {
                        const vehicleToolRows = issueSerialRows.map(s => ({
                            vehicleId: targetVehicleId,
                            itemId: material.itemId,
                            itemGroupId: material.itemGroupId || null,
                            itemSubGroupId: material.itemSubGroupId || null,
                            serialNo: s.serialNo,
                            quantity: 1,
                            uom: defaultUom || null,
                            materialRequestId: mr?.id || material.materialRequestId,
                            mrDetailId: material.id,
                            issuedDate: new Date(),
                            status: "Active",
                            clientId,
                            companyId,
                            createdBy: issuedBy || mr?.createdBy,
                            createdById: issuedById || mr?.createdById,
                            createdByRole: issuedByRole || mr?.createdByRole,
                        }));
                        await batchInsertSafe(tx, "FLT_Vehicle_Tool", vehicleToolRows);
                    } else {
                        await tx.FLT_Vehicle_Tool.create({
                            data: {
                                vehicleId: targetVehicleId,
                                itemId: material.itemId,
                                itemGroupId: material.itemGroupId || null,
                                itemSubGroupId: material.itemSubGroupId || null,
                                serialNo: null,
                                quantity: qty,
                                uom: defaultUom || null,
                                materialRequestId: mr?.id || material.materialRequestId,
                                mrDetailId: material.id,
                                issuedDate: new Date(),
                                status: "Active",
                                clientId,
                                companyId,
                                createdBy: issuedBy || mr?.createdBy,
                                createdById: issuedById || mr?.createdById,
                                createdByRole: issuedByRole || mr?.createdByRole,
                            },
                        });
                    }
                }

                results.push({
                    mrDetailId: material.id,
                    totalIssued: qty,
                    totalAmount,
                    lots: lotDetails.map((lot) => ({
                        lotNo: lot.lotNo,
                        issuedQty: lot.issuedQty,
                        rate: lot.rate,
                        amount: lot.amount,
                    })),
                });
            }

            for (const mrId of affectedMrIds) {
                await mrService.recalculateMrHeaderQuantities(tx, mrId, "ISSUE");
            }

            const isBatch = Array.isArray(body) || Array.isArray(body.materials) || Array.isArray(body.items);

            return {
                message: "Material issued successfully",
                data: isBatch ? results : results[0],
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });
    } catch (err) {
        throw commonHandler(err, "Inventory_Mr", "issueMaterial");
    }
};

mrService.consumeMaterial = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const materialsList = extractMaterialsList(body);
            if (!materialsList.length) {
                throw AppError.badRequest("No materials provided for consumption");
            }

            const affectedMrIds = new Set();
            const results = [];

            for (const item of materialsList) {
                const { updateBy, updateById } = item;
                const mrDetailId = item.mrDetailId || item.id || item.detailId;
                if (!mrDetailId) throw AppError.badRequest("mrDetailId is required");

                const rawQty = item.consumeQty !== undefined
                    ? item.consumeQty
                    : (item.consumedQty !== undefined ? item.consumedQty : (item.qty !== undefined ? item.qty : null));

                if (rawQty === undefined || rawQty === null || rawQty === "" || Number.isNaN(Number(rawQty)) || Number(rawQty) < 0) {
                    throw AppError.badRequest("consumeQty (or consumedQty) must be a valid non-negative number");
                }

                const qty = Number(rawQty);

                const detail = await tx.INV_Material_Request_Detail.findUnique({
                    where: { id: mrDetailId },
                    include: {
                        materialRequest: true,
                    },
                });

                if (!detail) throw AppError.notFound(`Material Request Detail not found: ${mrDetailId}`);

                const issuedQty = Number(detail.issuedQty || 0);
                if (issuedQty <= 0) {
                    throw AppError.badRequest("Material has not been issued yet. Cannot consume unissued material.");
                }

                const returnedQty = Number(detail.returnedQty || 0);
                const maxConsumable = Math.max(0, issuedQty - returnedQty);

                if (qty > maxConsumable) {
                    throw AppError.badRequest(
                        `consumedQty (${qty}) cannot exceed issued minus returned quantity (${maxConsumable})`
                    );
                }

                const updated = await tx.INV_Material_Request_Detail.update({
                    where: { id: mrDetailId },
                    data: {
                        consumedQty: qty,
                    },
                });

                const mr = detail.materialRequest;
                if (isJobSheetMr(mr, detail)) {
                    const jsReqs = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                        where: {
                            OR: [
                                { mrDetailId: detail.id },
                                ...(detail.materialRequestId ? [{ materialRequestId: detail.materialRequestId, itemId: detail.itemId }] : []),
                                ...(mr?.id ? [{ materialRequestId: mr.id, itemId: detail.itemId }] : []),
                                ...(mr?.jobSheetId ? [{ jobSheetId: mr.jobSheetId, itemId: detail.itemId }] : []),
                            ],
                        },
                    });

                    for (const jsReq of jsReqs) {
                        await tx.FLT_Jobsheet_Material_Requirement.update({
                            where: { id: jsReq.id },
                            data: { consumedQty: qty },
                        });
                    }

                    const jsReqIds = jsReqs.map((r) => r.id).filter(Boolean);

                    const jsMaterials = await tx.FLT_Material_Against_Jobsheet.findMany({
                        where: {
                            OR: [
                                ...(jsReqIds.length ? [{ materialRequestId: { in: jsReqIds } }] : []),
                                ...(mr?.jobSheetId ? [{ jobSheetId: mr.jobSheetId, itemId: detail.itemId }] : []),
                                { materialRequest: { mrDetailId: detail.id } },
                            ],
                        },
                    });

                    for (const jsMaterial of jsMaterials) {
                        const jsIssued = Number(jsMaterial.issuedQty || 0);
                        const jsReturned = Number(jsMaterial.returnedQty || 0);
                        const jsRemaining = Math.max(0, jsIssued - jsReturned);
                        const toBeReturned = Math.max(0, jsRemaining - qty);
                        await tx.FLT_Material_Against_Jobsheet.update({
                            where: { id: jsMaterial.id },
                            data: {
                                consumedQty: qty,
                                toBeReturnedQty: toBeReturned,
                                isReturned: toBeReturned === 0 && (jsReturned > 0 || qty === jsIssued),
                                updateAt: new Date(),
                                updateBy: updateBy || null,
                            },
                        });
                    }
                } else if (isOrmMr(mr, detail)) {
                    // FLT_ORM_Part has no consumedQty column; ORM consumption tracked on MR detail
                }

                affectedMrIds.add(detail.materialRequestId);
                results.push(updated);
            }

            for (const mrId of affectedMrIds) {
                await mrService.recalculateMrHeaderQuantities(tx, mrId, "CONSUME");
            }

            const isBatch = Array.isArray(body) || Array.isArray(body.materials) || Array.isArray(body.items);

            return {
                message: "Material consumed successfully",
                data: isBatch ? results : results[0],
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });
    } catch (err) {
        throw commonHandler(err, "Inventory_Mr", "consumeMaterial");
    }
};

mrService.returnMaterial = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const materialsList = extractMaterialsList(body);
            if (!materialsList.length) {
                throw AppError.badRequest("No materials provided for return");
            }

            const affectedMrIds = new Set();
            const results = [];

            for (const item of materialsList) {
                const {
                    returnedBy,
                    returnedById,
                    returnedByRole,
                    remarks,
                } = item;

                const mrDetailId = item.mrDetailId || item.id || item.detailId;
                if (!mrDetailId) throw AppError.badRequest("mrDetailId is required");

                const rawReturnedQty = item.returnQty !== undefined
                    ? item.returnQty
                    : (item.returnedQty !== undefined ? item.returnedQty : (item.qty !== undefined ? item.qty : null));

                if (rawReturnedQty === undefined || rawReturnedQty === null || rawReturnedQty === "" || Number.isNaN(Number(rawReturnedQty)) || Number(rawReturnedQty) <= 0) {
                    throw AppError.badRequest("returnQty (or returnedQty) must be greater than 0");
                }

                const qty = Number(rawReturnedQty);

                const detail = await tx.INV_Material_Request_Detail.findUnique({
                    where: { id: mrDetailId },
                    include: {
                        materialRequest: {
                            include: {
                                status: true,
                                branch: {
                                    select: {
                                        id: true,
                                        branchCode: true,
                                        branchName: true,
                                    },
                                },
                                jobSheet: {
                                    select: {
                                        id: true,
                                        jobSheetNumber: true,
                                        vehicleInDate: true,
                                        createdAt: true,
                                        vehicleId: true,
                                        location: {
                                            select: {
                                                id: true,
                                                branchCode: true,
                                                branchName: true,
                                            },
                                        },
                                    },
                                },
                                orm: {
                                    select: {
                                        id: true,
                                        ormNumber: true,
                                        ormDate: true,
                                    },
                                },
                            },
                        },
                        item: true,
                        inventoryStatus: true,
                    },
                });

                if (!detail) throw AppError.notFound(`Material Request Detail not found: ${mrDetailId}`);

                const issuedQty = Number(detail.issuedQty || 0);
                if (issuedQty <= 0) {
                    throw AppError.badRequest("Material has not been issued yet. Cannot return unissued material.");
                }

                const consumedQty = Number(detail.consumedQty || 0);
                const mrStatus = detail.materialRequest?.status?.codeValue;
                const hasBeenConsumed = mrStatus === "Partially Consumed" || mrStatus === "Consumed" || consumedQty > 0;
                if (!hasBeenConsumed) {
                    throw AppError.badRequest("Material must be consumed or partially consumed before it can be returned.");
                }

                const currentReturnedQty = Number(detail.returnedQty || 0);
                const maxReturnable = Math.max(0, issuedQty - consumedQty - currentReturnedQty);

                if (qty > maxReturnable) {
                    throw AppError.badRequest(
                        `returnedQty (${qty}) cannot exceed returnable quantity (${maxReturnable})`
                    );
                }

                const newReturnedQty = currentReturnedQty + qty;

                const mr = detail.materialRequest;
                const companyId = mr.companyId;
                const clientId = mr.clientId;
                const locationId = mr.branchId;
                const storeId = detail.storeId || mr.storeId;

                const availableStockStatus = await tx.MST_GBL_Stock_Status.findFirst({
                    where: {
                        OR: [
                            { status: { equals: "Available", mode: "insensitive" } },
                            { code: { equals: "Available", mode: "insensitive" } },
                        ],
                        deleted: false,
                    },
                });

                if (!availableStockStatus) {
                    throw AppError.badRequest("Available stock status not found.");
                }

                const returnTxn = await createInventoryTransaction(tx, {
                    docType: "MR-MATERIAL-RETURN",
                    docNumber: mr.mrNumber,
                    trxDate: new Date(),
                    itemGroupId: detail.itemGroupId,
                    locationId,
                    storeId,
                    companyId,
                    clientId,
                    user: {
                        id: returnedById,
                        role: returnedByRole,
                        name: returnedBy,
                    },
                    documentId: mr.id,
                });

                const issueLots = await tx.INV_MR_Issue_Lot_Details.findMany({
                    where: { mrDetailId: detail.id },
                    orderBy: { createdAt: "desc" },
                });

                let remainingToReturn = qty;
                const lotReturnRows = [];
                const lotUpdateOps = [];
                let totalReturnAmount = 0;
                const availableLotsMap = new Map();
                let lastAvailableOnHand = null;

                for (const issueLot of issueLots) {
                    if (remainingToReturn <= 0) break;
                    const canReturnThisLot = Math.min(remainingToReturn, Number(issueLot.issuedQty));
                    const lotRate = Number(issueLot.rate || 0);
                    const amount = canReturnThisLot * lotRate;
                    totalReturnAmount += amount;

                    lotReturnRows.push({
                        materialRequestId: mr.id,
                        mrDetailId: detail.id,
                        itemId: detail.itemId,
                        storeId,
                        lotId: issueLot.lotId,
                        lotNo: issueLot.lotNo,
                        rate: lotRate,
                        amount,
                        issueQty: -canReturnThisLot,
                        issuedBy: returnedBy,
                        remarks: remarks || "Material Returned",
                    });

                    const invStatusId = detail.inventoryStatusId;

                    // Available OnHand Header upsert (Guarantees Available stock is restored)
                    const availableOnHand = await tx.INV_OnHand_Header.upsert({
                        where: {
                            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                                itemId: detail.itemId,
                                locationId,
                                storeId,
                                inventoryStatusId: invStatusId,
                                stockStatusId: availableStockStatus.id,
                                companyId,
                            },
                        },
                        update: { stockQty: { increment: canReturnThisLot } },
                        create: {
                            itemId: detail.itemId,
                            itemGroupId: detail.itemGroupId,
                            itemSubGroupId: detail.itemSubGroupId,
                            locationId,
                            storeId,
                            companyId,
                            clientId,
                            stockQty: canReturnThisLot,
                            inventoryStatusId: invStatusId,
                            stockStatusId: availableStockStatus.id,
                        },
                    });
                    lastAvailableOnHand = availableOnHand;

                    // Available Lot upsert (Guarantees Lot stock is restored)
                    const availableLot = await tx.INV_OnHand_Lot.upsert({
                        where: {
                            itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                                itemId: detail.itemId,
                                locationId,
                                storeId,
                                lotNo: issueLot.lotNo,
                                inventoryStatusId: invStatusId,
                                stockStatusId: availableStockStatus.id,
                            },
                        },
                        update: {
                            qty: { increment: canReturnThisLot },
                            totalValue: { increment: amount },
                        },
                        create: {
                            itemId: detail.itemId,
                            itemGroupId: detail.itemGroupId,
                            itemSubGroupId: detail.itemSubGroupId,
                            locationId,
                            storeId,
                            lotNo: issueLot.lotNo,
                            qty: canReturnThisLot,
                            rate: lotRate,
                            totalValue: amount,
                            inventoryStatusId: invStatusId,
                            stockStatusId: availableStockStatus.id,
                            onHandInventoryId: availableOnHand.id,
                        },
                    });
                    availableLotsMap.set(issueLot.lotNo, availableLot);

                    remainingToReturn -= canReturnThisLot;
                }

                // Handle serial numbers if provided
                const serialNos = item.serialNos || (Array.isArray(body.serialNos) ? body.serialNos : []);
                if (serialNos.length > 0) {
                    for (const sn of serialNos) {
                        const existingSerial = await tx.INV_OnHand_Serial.findUnique({
                            where: {
                                serialNo_itemId: {
                                    serialNo: sn,
                                    itemId: detail.itemId,
                                },
                            },
                            include: {
                                onHandInventory: true,
                                onHandInventoryLot: true,
                            },
                        });

                        if (existingSerial) {
                            const serialLotNo = existingSerial.onHandInventoryLot?.lotNo || issueLots[0]?.lotNo;
                            const invStatusId = existingSerial.inventoryStatusId || detail.inventoryStatusId;

                            let targetOnHand = lastAvailableOnHand;
                            if (!targetOnHand || targetOnHand.inventoryStatusId !== invStatusId) {
                                targetOnHand = await tx.INV_OnHand_Header.upsert({
                                    where: {
                                        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                                            itemId: detail.itemId,
                                            locationId,
                                            storeId,
                                            inventoryStatusId: invStatusId,
                                            stockStatusId: availableStockStatus.id,
                                            companyId,
                                        },
                                    },
                                    update: {},
                                    create: {
                                        itemId: detail.itemId,
                                        itemGroupId: detail.itemGroupId,
                                        itemSubGroupId: detail.itemSubGroupId,
                                        locationId,
                                        storeId,
                                        companyId,
                                        clientId,
                                        stockQty: 0,
                                        inventoryStatusId: invStatusId,
                                        stockStatusId: availableStockStatus.id,
                                    },
                                });
                            }

                            let targetLot = serialLotNo ? availableLotsMap.get(serialLotNo) : null;
                            if (!targetLot && serialLotNo) {
                                const lotRate = Number(existingSerial.onHandInventoryLot?.rate || issueLots[0]?.rate || 0);
                                targetLot = await tx.INV_OnHand_Lot.upsert({
                                    where: {
                                        itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                                            itemId: detail.itemId,
                                            locationId,
                                            storeId,
                                            lotNo: serialLotNo,
                                            inventoryStatusId: invStatusId,
                                            stockStatusId: availableStockStatus.id,
                                        },
                                    },
                                    update: {},
                                    create: {
                                        itemId: detail.itemId,
                                        itemGroupId: detail.itemGroupId,
                                        itemSubGroupId: detail.itemSubGroupId,
                                        locationId,
                                        storeId,
                                        lotNo: serialLotNo,
                                        qty: 0,
                                        rate: lotRate,
                                        totalValue: 0,
                                        inventoryStatusId: invStatusId,
                                        stockStatusId: availableStockStatus.id,
                                        onHandInventoryId: targetOnHand.id,
                                    },
                                });
                                availableLotsMap.set(serialLotNo, targetLot);
                            }

                            // 1. Decrement previous Issued/Consumed Header
                            if (existingSerial.onHandInventoryId && existingSerial.onHandInventoryId !== targetOnHand.id) {
                                await tx.INV_OnHand_Header.update({
                                    where: { id: existingSerial.onHandInventoryId },
                                    data: {
                                        stockQty: { decrement: 1 },
                                    },
                                });
                            }

                            // 2. Decrement previous Issued/Consumed Lot
                            if (existingSerial.onHandInventoryLotId && (!targetLot || existingSerial.onHandInventoryLotId !== targetLot.id)) {
                                const prevLotRate = Number(existingSerial.onHandInventoryLot?.rate || 0);
                                await tx.INV_OnHand_Lot.update({
                                    where: { id: existingSerial.onHandInventoryLotId },
                                    data: {
                                        qty: { decrement: 1 },
                                        totalValue: { decrement: prevLotRate },
                                    },
                                });
                            }

                            // 3. Move serial to Available status and point to target Available OnHand Header and Lot
                            await tx.INV_OnHand_Serial.update({
                                where: { id: existingSerial.id },
                                data: {
                                    stockStatusId: availableStockStatus.id,
                                    onHandInventoryId: targetOnHand.id,
                                    ...(targetLot ? { onHandInventoryLotId: targetLot.id } : {}),
                                },
                            });
                        }

                        // 4. Remove from active issued serials
                        await tx.INV_MR_Issue_Serial.deleteMany({
                            where: {
                                mrDetailId: detail.id,
                                serialNo: sn,
                            },
                        });

                        // 5. Update JobSheet issue serial as returned
                        await tx.FLT_Material_Issue_Serial.updateMany({
                            where: {
                                serialNo: sn,
                                isReturned: false,
                            },
                            data: {
                                isReturned: true,
                                returnedAt: new Date(),
                            },
                        });
                    }
                }

                await Promise.all([
                    tx.INV_Material_Request_Detail.update({
                        where: { id: mrDetailId },
                        data: {
                            returnedQty: newReturnedQty,
                        },
                    }),
                    ...(lotReturnRows.length
                        ? [tx.INV_MR_Issue_History.createMany({ data: lotReturnRows })]
                        : []),
                    batchInsertSafe(tx, "INV_TRX_Detail", [{
                        transactionId: returnTxn.id,
                        itemId: detail.itemId,
                        itemSubGroupId: detail.itemSubGroupId,
                        qty,
                        uom: detail.uom || "NOS",
                        inventoryStatusId: detail.inventoryStatusId,
                        stockStatusId: availableStockStatus.id,
                    }]),
                    ...lotUpdateOps,
                ]);

                if (isJobSheetMr(mr, detail)) {
                    const jsReqs = await tx.FLT_Jobsheet_Material_Requirement.findMany({
                        where: {
                            OR: [
                                { mrDetailId: detail.id },
                                ...(detail.materialRequestId ? [{ materialRequestId: detail.materialRequestId, itemId: detail.itemId }] : []),
                                ...(mr?.id ? [{ materialRequestId: mr.id, itemId: detail.itemId }] : []),
                                ...(mr?.jobSheetId ? [{ jobSheetId: mr.jobSheetId, itemId: detail.itemId }] : []),
                            ],
                        },
                    });
                    const jsReqIds = jsReqs.map((r) => r.id).filter(Boolean);

                    const jsMaterials = await tx.FLT_Material_Against_Jobsheet.findMany({
                        where: {
                            OR: [
                                ...(jsReqIds.length ? [{ materialRequestId: { in: jsReqIds } }] : []),
                                ...(mr?.jobSheetId ? [{ jobSheetId: mr.jobSheetId, itemId: detail.itemId }] : []),
                                { materialRequest: { mrDetailId: detail.id } },
                            ],
                        },
                    });

                    for (const jsMaterial of jsMaterials) {
                        const jsIssued = Number(jsMaterial.issuedQty || 0);
                        const jsCurrentReturned = Number(jsMaterial.returnedQty || 0);
                        const jsNewReturned = jsCurrentReturned + qty;
                        const jsConsumed = Number(jsMaterial.consumedQty || 0);
                        const jsToBeReturned = Math.max(0, jsIssued - jsConsumed - jsNewReturned);

                        await tx.FLT_Material_Against_Jobsheet.update({
                            where: { id: jsMaterial.id },
                            data: {
                                returnedQty: jsNewReturned,
                                toBeReturnedQty: jsToBeReturned,
                                isReturned: jsToBeReturned === 0,
                                updateAt: new Date(),
                                updateBy: returnedBy || null,
                            },
                        });
                    }

                    for (const jsReq of jsReqs) {
                        await tx.FLT_Jobsheet_Material_Requirement.update({
                            where: { id: jsReq.id },
                            data: {
                                pendingQty: Math.max(0, Number(jsReq.approvedQty || 0) - (Number(jsReq.issuedQty || 0) - (Number(jsReq.returnedQty || 0) + qty))),
                            },
                        });
                    }
                } else if (isOrmMr(mr, detail)) {
                    // FLT_ORM_Part has no returnedQty column; ORM returns tracked on MR detail & inventory transaction
                }

                affectedMrIds.add(detail.materialRequestId);
                results.push({
                    mrDetailId,
                    totalReturned: qty,
                    totalReturnAmount,
                });
            }

            for (const mrId of affectedMrIds) {
                await mrService.recalculateMrHeaderQuantities(tx, mrId, "RETURN");
            }

            const isBatch = Array.isArray(body) || Array.isArray(body.materials) || Array.isArray(body.items);

            return {
                message: "Material returned successfully",
                data: isBatch ? results : results[0],
            };
        }, {
            maxWait: 15000,
            timeout: 30000,
        });
    } catch (err) {
        throw commonHandler(err, "Inventory_Mr", "returnMaterial");
    }
};

module.exports = mrService;