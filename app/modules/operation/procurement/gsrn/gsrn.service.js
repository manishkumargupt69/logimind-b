const gsrnService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const { recordInventoryReceipt , recordInventoryIssue } = require("../../inventory/onHandInventoryDayWiseHelper");
const {
    TRANSACTION_TIMEOUT,
    batchInsertSafe,
    fetchRequiredQuickCodes,
    validateAllSerials,
    createInventoryTransaction,
    fetchRequiredStockStatuses,
    processLotWithSerials,
    processFIFOLots,
    updateOnHandAggregate,
} = require("../../inventory/inventoryCommonHelper");

const { getStrategy, 
    fetchInventoryStatusCodes,
    moveOrderOnHandStatusCombined,
    isId,
    ssId
 } = require("../../../masterData/fleet/tyreOrderTransaction/tyreOrderTransaction.service");

const gsrnRepository = require("./gsrn.repository");

const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");

const {
    prepareGsrnDetails,
    buildGsrnSerialRows,
    calculateTotalAmount,
    buildInventoryDetailRow,
    buildGsrnLotRow,
    buildTransactionLotRow,
    buildDayWiseMovement,
    buildTransactionSerialRow,
    buildOnHandSerialRow,
    buildTyreMasterRow,
} = require("./gsrn.mapper");

const commonUtil = require("../../../../shared/helpers/commonUtil");
const { postToLedger } = require("../../../../shared/helpers/accountLedgerHelper");

async function insertGsrnSerials(tx, gsrnId, gsrnDetails, bodyDetails) {
    const allSerialData = buildGsrnSerialRows(gsrnId, gsrnDetails, bodyDetails);

    if (allSerialData.length) {
        await batchInsertSafe(tx, "PRC_GSRN_Serial", allSerialData);
    }
}

async function handleGsrnSubmission(tx, gsrn, body, user) {
    const totalAmount = calculateTotalAmount(body.gsrnDetails);

    if (body.poId) {
        await gsrnService.finalSubmitGsrn(gsrn.id, user, tx);
        return;
    }

    const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "GSRNStatus",
            codeValue: "Submitted",
        },
        select: { id: true },
    });

    if (!submittedStatus) {
        throw AppError.notFound("Submitted status not found");
    }

    await statusHandlerService.validateNextStatusTransition({
        documentType: "GSRN",
        currentStatus: gsrn.statusId,
        nextStatus: submittedStatus.id,
        clientId: gsrn.clientId,
        companyId: gsrn.companyId,
        tx,
    });

    await gsrnRepository.updateGsrnStatus(tx, gsrn.id, submittedStatus.id);

    await CommonUtility.generateApprovalFlow({
        documentTypeName: "GSRN",
        documentDate: new Date(),
        amount: totalAmount,
        documentId: gsrn.id,
        clientId: body.clientId,
        createdById: body.createdById,
        createdByRole: body.createdByRole,
        companyId: body.companyId,
        branchId: body.branchId,
        tx,
    });
}

async function createFixedAssetRegisterEntries(transaction, gsrn) {
    const fixedAssetRows = [];
    const fixedAssetAssignmentRows = [];
    const storeContact = gsrn.store?.contactPerson;

    const itemIds = [...new Set(gsrn.gsrnDetails.map((d) => d.itemId).filter(Boolean))];
    const items = itemIds.length ? await gsrnRepository.findItemsByIds(transaction, itemIds) : [];
    const itemMap = new Map(items.map((i) => [i.id, i]));

    for (const detail of gsrn.gsrnDetails) {
        const itemData = itemMap.get(detail.itemId);
        if (!itemData?.isFixedAsset) {
            continue;
        }

        const goodsServiceValue = String(itemData.goodsService?.codeValue || "").toLowerCase();
        if (goodsServiceValue !== "goods") {
            continue;
        }

        const assetCodePrefix = String(itemData.assetCodePrefix || "").trim();
        if (!assetCodePrefix) {
            continue;
        }

        const assetCode = await commonUtil.autoGenerateCode(
            "ACT_FA_Register",
            assetCodePrefix,
            "assetCode",
            gsrn.clientId,
            gsrn.companyId,
            transaction,
        );

        fixedAssetRows.push({
            registerDate: gsrn.gsrnDate,
            assetClassCode: itemData.itemSubGroup?.itemSubGroupCode || null,
            assetClassDescription: itemData.itemSubGroup?.itemSubGroupName || null,
            assetCode,
            assetLocation: gsrn.store?.storeName || gsrn.branchId,
            branchId: gsrn.branchId,
            storeId: gsrn.storeId,
            currentAssignedToEmployeeId: storeContact?.employeeId || null,
            currentAssignedToUserId: storeContact?.id || null,
            currentAssignedToName: storeContact?.name || null,
            currentAssignedDepartmentId:
                storeContact?.departmentId || storeContact?.employee?.departmentId || null,
            currentAssignedLocationId: gsrn.branchId,
            currentAssignedStoreId: gsrn.storeId,
            currentAssignmentDate: gsrn.gsrnDate,
            currentAssignmentRemarks: "Default assignment to store manager on goods receipt",
            poId: gsrn.poId || null,
            poNo: gsrn.po?.poNumber || null,
            poDate: gsrn.po?.poDate || null,
            gsrnId: gsrn.id,
            grnNo: gsrn.gsrnNumber || null,
            grnDate: gsrn.gsrnDate,
            vendorId: gsrn.vendorId,
            vendorCode: gsrn.vendor?.code || null,
            vendorName: gsrn.vendor?.name || null,
            vendorBillNo: gsrn.invoice || null,
            vendorBillDate: gsrn.invoiceDate || null,
            itemId: detail.itemId,
            skuCode: itemData.itemCode || detail.itemCode,
            skuName: itemData.itemName || null,
            itemDescription: detail.itemDescription || itemData.description || null,
            qty: detail.gsrnQty,
            rate: detail.gsrnRate,
            taxableValue: detail.amount || 0,
            originalCostOpening: detail.amount || 0,
            additionsDuringYear: detail.amount || 0,
            deductionsDisposal: 0,
            grossBlock: detail.amount || 0,
            usefulLifeYears: itemData.expectedLife || 0,
            residualValue: 0,
            depreciationMethod:
                itemData.depreciationMethod?.codeValue ||
                itemData.depreciationMethod?.codeName ||
                null,
            openingAccumulatedDepreciation: 0,
            depreciationDuringYear: 0,
            deductionsDisposalDuringYear: 0,
            closingAccumulatedDepreciation: 0,
            netBlockOpening: detail.amount || 0,
            netBlockClosing: detail.amount || 0,
            isActive: true,
            salePrice: 0,
            profitLossOnSale: 0,
            companyId: gsrn.companyId,
            clientId: gsrn.clientId,
            createdByRole: gsrn.createdByRole,
            createdById: gsrn.createdById,
            createdBy: gsrn.createdBy,
        });

        fixedAssetAssignmentRows.push({
            assetCode,
            assignmentDate: gsrn.gsrnDate,
            assignedToEmployeeId: storeContact?.employeeId || null,
            assignedToUserId: storeContact?.id || null,
            assignedToName: storeContact?.name || null,
            departmentId:
                storeContact?.departmentId || storeContact?.employee?.departmentId || null,
            locationId: gsrn.branchId,
            storeId: gsrn.storeId,
            status: "ASSIGNED",
            remarks: "Default assignment to store manager on goods receipt",
        });
    }

    if (fixedAssetRows.length) {
        await batchInsertSafe(transaction, "ACT_FA_Register", fixedAssetRows);

        const createdAssets = await transaction.ACT_FA_Register.findMany({
            where: {
                companyId: gsrn.companyId,
                clientId: gsrn.clientId,
                assetCode: { in: fixedAssetRows.map((row) => row.assetCode) },
            },
            select: { id: true, assetCode: true },
        });

        const assetMap = new Map(createdAssets.map((row) => [row.assetCode, row.id]));
        const assignmentRows = fixedAssetAssignmentRows
            .map((row) => ({
                fixedAssetRegisterId: assetMap.get(row.assetCode),
                assignmentDate: row.assignmentDate,
                assignedToEmployeeId: row.assignedToEmployeeId,
                assignedToUserId: row.assignedToUserId,
                assignedToName: row.assignedToName,
                departmentId: row.departmentId,
                locationId: row.locationId,
                storeId: row.storeId,
                status: row.status,
                remarks: row.remarks,
                companyId: gsrn.companyId,
                clientId: gsrn.clientId,
                createdByRole: gsrn.createdByRole,
                createdById: gsrn.createdById,
                createdBy: gsrn.createdBy,
            }))
            .filter((row) => row.fixedAssetRegisterId);

        if (assignmentRows.length) {
            await batchInsertSafe(transaction, "ACT_FA_Assignment_History", assignmentRows);
        }
    }
}

async function createTyreMasterEntries(transaction, gsrn) {
    const subGroupIds = [...new Set(gsrn.gsrnDetails.map((d) => d.itemSubGroupId).filter(Boolean))];
    const itemIds = [...new Set(gsrn.gsrnDetails.map((d) => d.itemId).filter(Boolean))];

    const [subGroups, items] = await Promise.all([
        subGroupIds.length ? transaction.MST_INV_Item_Sub_Group.findMany({
            where: { id: { in: subGroupIds } },
            select: { id: true, itemSubGroupName: true },
        }) : [],
        itemIds.length ? gsrnRepository.findItemsByIds(transaction, itemIds) : []
    ]);

    const subGroupMap = new Map(subGroups.map((sg) => [sg.id, sg.itemSubGroupName]));
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const tyreDetails = [];
    for (const detail of gsrn.gsrnDetails) {
        const subGroupName = subGroupMap.get(detail.itemSubGroupId);
        const isTyre = String(subGroupName || "").toLowerCase() === "tyre";
        if (!isTyre) continue;

        if (!detail.gsrnSerial?.length) {
            throw AppError.badRequest(
                `Serial number required for tyre item: ${detail.itemCode || detail.itemId}`
            );
        }

        const itemData = itemMap.get(detail.itemId);
        tyreDetails.push({ detail, itemData });
    }

    if (!tyreDetails.length) return;

    const [tyreStatus, StockStatus, tyreMovementType, repairableItemType] = await Promise.all([
        transaction.MST_GBL_GeneralCode.findFirst({
            where: { codeType: "TyreStatus", codeValue: "Stock", deleted: false },
            select: { id: true },
        }),
        transaction.MST_GBL_Stock_Status.findFirst({
            where: { status: "Available", deleted: false },
            select: { id: true },
        }),
        transaction.MST_GBL_GeneralCode.findFirst({
            where: { codeType: "TyreMovementType", codeValue: "Purchase Receipt", deleted: false },
            select: { id: true },
        }),
        transaction.MST_GBL_GeneralCode.findFirst({
            where: { codeType: "ItemType", codeValue: "Repairable", deleted: false },
            select: { id: true },
        }),
    ]);

    if (!tyreStatus)         throw AppError.notFound('Tyre status "Stock" not found');
    if (!StockStatus)        throw AppError.notFound('Stock status "Available" not found');
    if (!repairableItemType) throw AppError.notFound('ItemType "Repairable" not found');
    if (!tyreMovementType)  throw AppError.notFound('TyreMovementType "Purchase Receipt" not found');

    for (const { detail, itemData } of tyreDetails) {
        const make = detail.make || itemData?.make?.name;
        const model = itemData?.model?.modelName || itemData?.partModel;
        const size = itemData?.model?.size;
        const currentDepth = itemData?.model?.nsd;
        const itemIdentifier = detail.itemCode || detail.itemId || 'entry';

        if (!make) {
            throw AppError.badRequest(`Make is required for tyre item '${itemIdentifier}'`);
        }
        if (!model) {
            throw AppError.badRequest(`Model is required for tyre item '${itemIdentifier}'`);
        }
        if (size === undefined || size === null || size === '') {
            throw AppError.badRequest(`Size is required for tyre item '${itemIdentifier}'`);
        }
        if (currentDepth === undefined || currentDepth === null || currentDepth === '') {
            throw AppError.badRequest(`NSD (currentDepth) is required for tyre item '${itemIdentifier}'`);
        }
    }

    const tyreMasterRows = tyreDetails.flatMap(({ detail, itemData }) =>
        detail.gsrnSerial.map((serial) => ({
            ...buildTyreMasterRow(gsrn, detail, itemData, repairableItemType.id),
            tyreNumber:        serial.serialNo,
            inventoryStatusId: detail.invStatusId || null,
            stockStatusId:     detail.itemStatusId || StockStatus.id,
            vendorId:          gsrn.vendorId || gsrn.vendor?.id || gsrn.po?.vendorId || detail.vendorId || null,
        }))
    );

    await batchInsertSafe(transaction, "MST_FLT_Tyre_Master", tyreMasterRows);

    const createdTyres = await transaction.MST_FLT_Tyre_Master.findMany({
        where: {
            companyId: gsrn.companyId,
            clientId:  gsrn.clientId,
            tyreNumber: { in: tyreMasterRows.map((r) => r.tyreNumber) },
        },
        select: { id: true, tyreNumber: true, currentDepth: true },
    });

    const tyreRowMap = new Map(tyreMasterRows.map((r) => [r.tyreNumber, r]));

    const historyRows = createdTyres.map((tyre) => {
        const row = tyreRowMap.get(tyre.tyreNumber);
        const depth = tyre.currentDepth ?? row?.currentDepth ?? null;
        return {
            tyreId:            tyre.id,
            movementTypeId:    tyreMovementType?.id || null,
            receiveDate:       gsrn.gsrnDate,
            receiptLocationId: gsrn.branchId,
            issueNsd:          depth,
            receiptNsd:        depth,
            inventoryStatusId: row?.inventoryStatusId || null,
            stockStatusId:     row?.stockStatusId || null,
        };
    });

    await batchInsertSafe(transaction, "MST_FLT_Tyre_History", historyRows);
}

async function postGsrnLedger(transaction, gsrn, options = {}) {
    const vendorAccountId = gsrn.vendor?.account?.id;
    if (!vendorAccountId) {
        if (options.directApprove || options.skipLedgerPosting) {
            return;
        }
        throw AppError.badRequest(`Vendor account not mapped for vendor "${gsrn.vendor?.vendorName || gsrn.vendorId}". Please configure the account before submitting GSRN.`);
    }

    // Fetch GST and control account config from MST_CFG_Trx_Configuration
    const [igstConfig, cgstConfig, sgstConfig, controlConfig] = await Promise.all([
        transaction.MST_CFG_Trx_Configuration.findFirst({
            where: { transaction: "GSRN", trxAction: "IGST", clientId: gsrn.clientId, deleted: false },
            select: { debitAccountId: true },
        }),
        transaction.MST_CFG_Trx_Configuration.findFirst({
            where: { transaction: "GSRN", trxAction: "CGST", clientId: gsrn.clientId, deleted: false },
            select: { debitAccountId: true },
        }),
        transaction.MST_CFG_Trx_Configuration.findFirst({
            where: { transaction: "GSRN", trxAction: "SGST", clientId: gsrn.clientId, deleted: false },
            select: { debitAccountId: true },
        }),
        transaction.MST_CFG_Trx_Configuration.findFirst({
            where: { transaction: "GSRN", trxAction: "CONTROL", clientId: gsrn.clientId, deleted: false },
            select: { creditAccountId: true },
        }),
    ]);

    if (!controlConfig?.creditAccountId) {
        if (options.directApprove || options.skipLedgerPosting) {
            return;
        }
        throw AppError.badRequest("GSRN CONTROL account not configured in Transaction Configuration. Please configure it before submitting GSRN.");
    }

    const lines = [];
    let totalWithTax = 0;

    const ledgerItemIds = [...new Set(gsrn.gsrnDetails.map((d) => d.itemId).filter(Boolean))];
    const ledgerItems = ledgerItemIds.length ? await gsrnRepository.findItemsByIds(transaction, ledgerItemIds) : [];
    const ledgerItemMap = new Map(ledgerItems.map((i) => [i.id, i]));

    for (const detail of gsrn.gsrnDetails) {
        const itemData = ledgerItemMap.get(detail.itemId);
        const itemAccountId = itemData?.accountId || itemData?.itemSubGroup?.ledgerId;

        if (!itemAccountId) throw AppError.badRequest(`Account/ledger not mapped for item "${detail.itemCode || detail.itemDescription}". Please configure it before submitting GSRN.`);

        const taxableAmount = detail.amountWithoutTax > 0
            ? detail.amountWithoutTax
            : (detail.gsrnQty * detail.gsrnRate) || 0;
        const igstAmount   = detail.igst || 0;
        const cgstAmount   = detail.cgst || 0;
        const sgstAmount   = detail.sgst || 0;
        const lineTotal    = detail.amount > 0
            ? detail.amount
            : (taxableAmount + igstAmount + cgstAmount + sgstAmount);

        // Item / Stock Account — Dr (taxable value)
        if (taxableAmount > 0) {
            lines.push({
                accountId: itemAccountId,
                entryType: "Debit",
                amount: taxableAmount,
                narration: `GRN - ${detail.itemCode || detail.itemDescription}`,
            });
        }

        // IGST Input — Dr
        if (igstAmount > 0) {
            if (!igstConfig?.debitAccountId) throw AppError.badRequest("GSRN IGST debit account not configured in Transaction Configuration.");
            lines.push({
                accountId: igstConfig.debitAccountId,
                entryType: "Debit",
                amount: igstAmount,
                narration: `GRN IGST Input - ${detail.itemCode || detail.itemDescription}`,
            });
        }

        // CGST Input — Dr
        if (cgstAmount > 0) {
            if (!cgstConfig?.debitAccountId) throw AppError.badRequest("GSRN CGST debit account not configured in Transaction Configuration.");
            lines.push({
                accountId: cgstConfig.debitAccountId,
                entryType: "Debit",
                amount: cgstAmount,
                narration: `GRN CGST Input - ${detail.itemCode || detail.itemDescription}`,
            });
        }

        // SGST Input — Dr
        if (sgstAmount > 0) {
            if (!sgstConfig?.debitAccountId) throw AppError.badRequest("GSRN SGST debit account not configured in Transaction Configuration.");
            lines.push({
                accountId: sgstConfig.debitAccountId,
                entryType: "Debit",
                amount: sgstAmount,
                narration: `GRN SGST Input - ${detail.itemCode || detail.itemDescription}`,
            });
        }

        totalWithTax += lineTotal;
    }

    if (!lines.length || totalWithTax <= 0) throw AppError.badRequest("GSRN account entry cannot be posted: total amount is zero or no valid lines found.");

    // Purchase Control Account — Cr (total payable including tax)
    lines.push({
        accountId: controlConfig.creditAccountId,
        entryType: "Credit",
        amount: totalWithTax,
        narration: `GRN - Purchase Control`,
    });

    // Vendor Account — Cr (sub-ledger, same total)
    lines.push({
        accountId: vendorAccountId,
        entryType: "Credit",
        amount: totalWithTax,
        narration: `GRN - Vendor Payable`,
    });

    await postToLedger(transaction, {
        lines,
        txnDate: gsrn.gsrnDate,
        referenceType: "GSRN",
        referenceId: gsrn.id,
        referenceNumber: gsrn.gsrnNumber,
        companyId: gsrn.companyId,
        clientId: gsrn.clientId,
        branchId: gsrn.branchId,
        createdBy: gsrn.createdBy,
        createdByRole: gsrn.createdByRole,
        createdById: gsrn.createdById,
    });
}

async function fetchTyreReturnCodes(tx, strategy) {
    const invStatusCodes = await fetchInventoryStatusCodes(tx, [
        strategy.inventoryStatus.close,
        strategy.returned.inventoryStatus,
    ]);
    const stockStatusCodes = await fetchRequiredStockStatuses(tx, [
        ...strategy.stockStatusValues,
        strategy.returned.stockStatusValue,
    ]);
    return { invStatusCodes, stockStatusCodes };
}

function buildTyreReturnHistoryRow(orderType, gsrn, tyre, detail) {
    const eventDate = new Date(gsrn.gsrnDate);
    const common = {
        tyreId: tyre.id,
        locationId: gsrn.branchId,
        storeId: gsrn.storeId,
        vendorId: gsrn.vendorId,
        remarks: detail.remarks || null,
    };

    if (orderType === "Remould") {
        return {
            table: "MST_FLT_Tyre_Remould",
            row: {
                ...common,
                orderNo: gsrn.gsrnNumber,
                remouldDate: eventDate,
                kmsAtRemould: tyre.totalKms ?? tyre.currentKms ?? null,
                nsdAtRemould: tyre.currentDepth ?? null,
                remouldCost: detail.amount ?? 0,
            },
        };
    }

    return {
        table: "MST_FLT_Tyre_Claim",
        row: {
            ...common,
            orderNo: gsrn.gsrnNumber,
            claimDate: eventDate,
            kmsAtClaim: tyre.totalKms ?? tyre.currentKms ?? null,
            nsdAtClaim: tyre.currentDepth ?? null,
            claimAmount: detail.claimAmount ?? 0,
        },
    };
}

async function handleTyreReturnGsrn(tx, body, user) {
    const {
        tyreOrderId, gsrnDetails, gsrnTypeId, vendorId, branchId, storeId, gsrnDate,
        clientId, companyId, createdById, createdByRole, createdBy,
    } = body;

    if (!Array.isArray(gsrnDetails) || !gsrnDetails.length)
        throw AppError.badRequest("gsrnDetails array is required");

    const gsrnTypeCode = await tx.MST_GBL_GeneralCode.findFirst({
        where: { id: gsrnTypeId }, select: { codeValue: true },
    });
    const orderType = gsrnTypeCode?.codeValue; // "Remould" or "Claim"

    if (orderType === "Claim") {
        return handleClaimGsrn(tx, body, user);
    }
    const strategy = getStrategy(orderType);

    const { invStatusCodes, stockStatusCodes } = await fetchTyreReturnCodes(tx, strategy);

    const fromInventoryStatusId = isId(invStatusCodes, strategy.inventoryStatus.close);   // "Remould Submitted"
    const toInventoryStatusId   = isId(invStatusCodes, strategy.returned.inventoryStatus); // "Remoulded"
    const toStockStatusId       = ssId(stockStatusCodes, strategy.returned.stockStatusValue); // "Available"

    const tyreIds = gsrnDetails.map((d) => d.tyreId);
    const tyres = await tx.MST_FLT_Tyre_Master.findMany({
        where: { id: { in: tyreIds }, clientId, companyId, deleted: false },
        include: { tyreItem: true },
    });
    if (tyres.length !== tyreIds.length)
        throw AppError.notFound("One or more tyres in gsrnDetails were not found");

    const tyreById = new Map(tyres.map((t) => [t.id, t]));

    const gsrnForMovement = {
        billNo: body.gsrnNumber,
        gsrnNumber: body.gsrnNumber,
        gsrnDate,
        vendorId, branchId, storeId,
        locationId: branchId, 
        storeId,
        tyres: tyres.map((tyre) => ({ tyre })),
    };

    await moveOrderOnHandStatusCombined(tx, gsrnForMovement, {
        fromInventoryStatusId,
        toInventoryStatusId,
        toStockStatusId,
        docType: strategy.closeDocType + "-GSRN-RETURN",
        trxDate: new Date(gsrnDate),
        companyId, clientId, user,
    });

    const historyRowsByTable = new Map();
    const resultingTyreIds = [];

    for (const detail of gsrnDetails) {
        const tyre = tyreById.get(detail.tyreId);

        const updateData = {
            stockStatusId:     toStockStatusId,
            inventoryStatusId: toInventoryStatusId,
            currentLocationId: branchId,
            updateBy: createdBy,
            updateAt: new Date(),
        };

        if (orderType === "Remould") {
            updateData.currentCost = (tyre.purchaseCost || 0) + (detail.amount || 0);
            updateData.life = (tyre.life || 0) + 1;
        } else if (orderType === "Claim") {
            updateData.currentCost = Math.max((detail.amount || 0) - (detail.claimAmount || 0), 0);
        }

        await tx.MST_FLT_Tyre_Master.update({ where: { id: tyre.id }, data: updateData });

        const { table, row } = buildTyreReturnHistoryRow(orderType, gsrnForMovement, tyre, detail);
        if (!historyRowsByTable.has(table)) historyRowsByTable.set(table, []);
        historyRowsByTable.get(table).push(row);

        resultingTyreIds.push(tyre.id);
    }

    for (const [table, rows] of historyRowsByTable) {
        await batchInsertSafe(tx, table, rows);
    }

    await closeTyreOrderTransaction(tx, tyreOrderId, createdBy);


    return {
        message: `Tyre ${orderType.toLowerCase()} return processed via GSRN successfully`,
        data: { tyreOrderId: tyreOrderId || null, resultingTyreIds },
    };
}

async function fetchClaimStatusCodes(tx) {
    const invStatusCodes = await fetchInventoryStatusCodes(tx, [
        "Warranty Claim Accepted",
        "Warranty Claim Rejected",
        "Warranty Claim Accepted",
    ]);
    const stockStatusCodes = await fetchRequiredStockStatuses(tx, ["Claimed"]);
    return { invStatusCodes, stockStatusCodes };
}

async function handleClaimGsrn(tx, body, user) {
    const {
        tyreOrderId, gsrnDetails, vendorId, branchId, storeId, gsrnDate,
        clientId, companyId, createdBy, createdById, createdByRole, gsrnNumber,
    } = body;

    if (!Array.isArray(gsrnDetails) || !gsrnDetails.length)
        throw AppError.badRequest("gsrnDetails array is required");

    const { invStatusCodes, stockStatusCodes } = await fetchClaimStatusCodes(tx);
    const claimedInvId    = isId(invStatusCodes, "Warranty Claim Accepted");
    const claimedStockId  = ssId(stockStatusCodes, "Claimed");
    const rejectedInvId   = isId(invStatusCodes, "Warranty Claim Rejected");
    const acceptedInvId   = isId(invStatusCodes, "Warranty Claim Accepted");

    const tyreIds = gsrnDetails.map((d) => d.tyreId).filter(Boolean);
    const tyres = await tx.MST_FLT_Tyre_Master.findMany({
        where: { id: { in: tyreIds }, clientId, companyId, deleted: false },
        include: { tyreItem: true },
    });
    const tyreById = new Map(tyres.map((t) => [t.id, t]));

    const historyRowsByTable = new Map();
    const pushHistory = (table, row) => {
        if (!historyRowsByTable.has(table)) historyRowsByTable.set(table, []);
        historyRowsByTable.get(table).push(row);
    };

    const resultingTyreIds = [];
    const replacementQueue = []; 

    for (const detail of gsrnDetails) {
        const oldTyre = tyreById.get(detail.tyreId);
        if (!oldTyre) throw AppError.notFound(`Tyre not found for id: ${detail.tyreId}`);

        const incomingSerial = detail.serialNo?.[0];
        const baseHistory = {
            tyreId: oldTyre.id,
            orderNo: gsrnNumber,
            claimDate: new Date(gsrnDate),
            locationId: branchId,
            storeId,
            vendorId,
            kmsAtClaim: oldTyre.totalKms ?? oldTyre.currentKms ?? null,
            nsdAtClaim: oldTyre.currentDepth ?? null,
            claimAmount: detail.claimAmount ?? 0,
        };

        // ---- Case 3: no serial at all => pure credit settlement ----
        if (!incomingSerial) {
            await tx.MST_FLT_Tyre_Master.update({
                where: { id: oldTyre.id },
                data: {
                    inventoryStatusId: acceptedInvId,
                    currentCost: Math.max((oldTyre.purchaseCost || 0) - (detail.claimAmount || 0), 0),
                    updateBy: createdBy,
                    updateAt: new Date(),
                },
            });
            pushHistory("MST_FLT_Tyre_Claim", { ...baseHistory, remarks: detail.remarks || "Claim accepted - credit only, no tyre returned" });
            resultingTyreIds.push(oldTyre.id);
            continue;
        }

        // ---- Case 2: same tyre came back => rejected ----
        if (incomingSerial === oldTyre.tyreNumber) {
            await tx.MST_FLT_Tyre_Master.update({
                where: { id: oldTyre.id },
                data: { inventoryStatusId: rejectedInvId, updateBy: createdBy, updateAt: new Date() },
            });
            pushHistory("MST_FLT_Tyre_Claim", { ...baseHistory, remarks: detail.remarks || "Warranty claim rejected" });
            resultingTyreIds.push(oldTyre.id);
            continue;
        }

        // ---- Case 1: replacement tyre => old tyre parked, new tyre queued ----
        await tx.MST_FLT_Tyre_Master.update({
            where: { id: oldTyre.id },
            data: {
                inventoryStatusId: claimedInvId,
                stockStatusId: claimedStockId,
                updateBy: createdBy,
                updateAt: new Date(),
            },
        });
        pushHistory("MST_FLT_Tyre_Claim", { ...baseHistory, remarks: `Replaced by new tyre serial ${incomingSerial}` });
        resultingTyreIds.push(oldTyre.id);

        replacementQueue.push({ detail, oldTyre });
    }

    if (replacementQueue.length) {
        await receiveReplacementTyres(tx, replacementQueue, {
            vendorId, branchId, storeId, gsrnDate, gsrnNumber, clientId, companyId, createdBy, createdById, createdByRole, user,
        }, resultingTyreIds);
    }

    for (const [table, rows] of historyRowsByTable) {
        await batchInsertSafe(tx, table, rows);
    }

    await closeTyreOrderTransaction(tx, tyreOrderId, createdBy);

    return {
        message: "Tyre claim processed via GSRN successfully",
        data: { tyreOrderId: tyreOrderId || null, resultingTyreIds },
    };
}

async function closeTyreOrderTransaction(tx, tyreOrderId, createdBy) {
    if (!tyreOrderId) return;

    const closedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "TyreOrderStatus", codeValue: "Closed", deleted: false },
        select: { id: true },
    });

    if (!closedStatus) {
        throw AppError.notFound('TyreOrderStatus "Closed" not found');
    }

    await tx.FLT_Tyre_Order_Transaction.update({
        where: { id: tyreOrderId },
        data: {
            statusId: closedStatus.id,
            updateBy: createdBy,
            updateAt: new Date(),
        },
    });
}

async function receiveReplacementTyres(tx, queue, ctx, resultingTyreIds) {
    const { vendorId, branchId, storeId, gsrnDate, gsrnNumber, clientId, companyId, createdBy, createdById, createdByRole, user } = ctx;
    const gsrnLike = {
        branchId, storeId, companyId, clientId, gsrnDate, gsrnNumber, vendorId,
        createdBy, createdById, createdByRole,
    };

    const tyreMovementType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "TyreMovementType", codeValue: "Purchase Receipt", deleted: false },
        select: { id: true },
    });

    const invTxn = await createInventoryTransaction(tx, {
        docType: "GSRN-CLAIM-RECEIPT",
        docNumber: gsrnNumber,
        trxDate: new Date(gsrnDate),
        itemGroupId: queue[0].detail.itemGroupId,
        locationId: branchId,
        storeId,
        companyId, clientId, user,
        documentId: null,
    });

    const txnSerialBatch = [];
    const onHandSerialBatch = [];
    const tyreMasterRows = [];
    const tyreMasterMeta = [];

    for (const [index, { detail, oldTyre }] of queue.entries()) {
        const serial = detail.serialNo[0];

        const onHandInventory = await gsrnRepository.upsertOnHandInventory(tx, {
            where: {
                itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                    itemId: detail.itemId, locationId: branchId, storeId,
                    inventoryStatusId: detail.invStatusId, stockStatusId: detail.itemStatusId, companyId,
                },
            },
            update: { stockQty: { increment: detail.gsrnQty || 1 } },
            create: {
                itemGroupId: detail.itemGroupId, itemSubGroupId: detail.itemSubGroupId, itemId: detail.itemId,
                locationId: branchId, storeId, companyId, clientId,
                stockQty: detail.gsrnQty || 1, uom: detail.gsrnUom || "Each",
                inventoryStatusId: detail.invStatusId, stockStatusId: detail.itemStatusId,
            },
        });

        const srNo = detail.srNo || (index + 1);
        const lotNo = `LOT-${gsrnNumber}-${srNo}`;
        const onHandLot = await gsrnRepository.upsertOnHandLot(tx, {
            where: {
                itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                    itemId: detail.itemId, locationId: branchId, storeId, lotNo,
                    inventoryStatusId: detail.invStatusId, stockStatusId: detail.itemStatusId,
                },
            },
            update: { qty: { increment: detail.gsrnQty || 1 }, totalValue: { increment: (detail.gsrnQty || 1) * (detail.gsrnRate || 0) } },
            create: {
                itemId: detail.itemId, itemGroupId: detail.itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                itemCode: detail.itemCode, locationId: branchId, storeId, lotNo,
                qty: detail.gsrnQty || 1, rate: detail.gsrnRate || 0,
                totalValue: (detail.gsrnQty || 1) * (detail.gsrnRate || 0),
                inventoryStatusId: detail.invStatusId, stockStatusId: detail.itemStatusId,
                onHandInventoryId: onHandInventory.id,
            },
        });

        txnSerialBatch.push(buildTransactionSerialRow(invTxn.id, detail.itemId, serial));
        onHandSerialBatch.push(buildOnHandSerialRow(gsrnLike, detail, serial, onHandInventory.id, onHandLot.id));

        const itemData = await gsrnRepository.findItemById(tx, detail.itemId);
        const newRow = {
            ...buildTyreMasterRow(gsrnLike, detail, itemData, oldTyre.tyreTypeId),
            tyreNumber: serial,
            inventoryStatusId: detail.invStatusId,
            stockStatusId: detail.itemStatusId,
            vendorId,
            replacedTyreId: oldTyre.id,
        };
        tyreMasterRows.push(newRow);
        tyreMasterMeta.push({ tyreNumber: serial, row: newRow });
    }

    await batchInsertSafe(tx, "INV_TRX_Serial", txnSerialBatch);
    await batchInsertSafe(tx, "INV_OnHand_Serial", onHandSerialBatch);
    await batchInsertSafe(tx, "MST_FLT_Tyre_Master", tyreMasterRows);

    const created = await tx.MST_FLT_Tyre_Master.findMany({
        where: { companyId, clientId, tyreNumber: { in: tyreMasterRows.map((r) => r.tyreNumber) } },
        select: { id: true, tyreNumber: true, currentDepth: true },
    });

    const metaByNumber = new Map(tyreMasterMeta.map((m) => [m.tyreNumber, m.row]));
    const historyRows = created.map((tyre) => {
        const row = metaByNumber.get(tyre.tyreNumber);
        const depth = tyre.currentDepth ?? row?.currentDepth ?? null;
        return {
            tyreId: tyre.id,
            movementTypeId: tyreMovementType?.id || null,
            receiveDate: new Date(gsrnDate),
            receiptLocationId: branchId,
            issueNsd: depth,
            receiptNsd: depth,
            inventoryStatusId: row?.inventoryStatusId || null,
            stockStatusId: row?.stockStatusId || null,
        };
    });

    if (historyRows.length) {
        await batchInsertSafe(tx, "MST_FLT_Tyre_History", historyRows);
    }

    resultingTyreIds.push(...created.map((c) => c.id));
}

async function handleRepairOrderGsrn(tx, body, user) {
    const {
        repairOrderId, gsrnDetails, gsrnDate,
        clientId, companyId,  createdBy, gsrnNumber, itemGroupId,
    } = body;

    if (!repairOrderId) throw AppError.badRequest("repairOrderId is required for RO GSRN");
    if (!Array.isArray(gsrnDetails) || !gsrnDetails.length)
        throw AppError.badRequest("gsrnDetails array is required");

    const repairOrder = await tx.MST_Repair_Order.findFirst({
        where: { id: repairOrderId, clientId, companyId, deleted: false },
        include: {
            status: true,
            vendor: true,
            repairOrderItems: true,
        },
    });
    if (!repairOrder) throw AppError.notFound("Repair Order not found");

    if (repairOrder.status?.codeValue !== "Dispatched") {
        throw AppError.badRequest(
            `Repair Order must be Dispatched to receive goods. Current status: ${repairOrder.status?.codeValue}`
        );
    }

    const roItemMap = new Map(repairOrder.repairOrderItems.map((i) => [i.itemId, i]));
    const { "Refurbished": refurbishedCode } = await fetchInventoryStatusCodes(tx, [
        "Refurbished",
    ]);
    const refurbishedInvStatusId = refurbishedCode.id;

    const stockStatusCodes = await fetchRequiredStockStatuses(tx, ["In Transit", "Available"]);
    const inTransitId = stockStatusCodes["In Transit"].id;
    const availableId = stockStatusCodes["Available"].id;

    // Same source location used during dispatch — see dispatchRepairOrder
    const sourceLocationId = repairOrder.vendor?.branchId || repairOrder.locationId;
    const sourceStoreId    = repairOrder.storeId;
    const targetLocationId = repairOrder.locationId;
    const targetStoreId    = repairOrder.storeId;

    const invTxn = await createInventoryTransaction(tx, {
        docType: "GSRN-RO-RECEIPT",
        docNumber: gsrnNumber,
        trxDate: new Date(gsrnDate),
        itemGroupId: itemGroupId,
        locationId: targetLocationId,
        storeId: targetStoreId,
        companyId, clientId, user,
        documentId: body.gsrnId,
    });

    const trxLotData = [];
    const trxSerialData = [];
    const trxItemData = [];
    const dayWiseMovements = [];
    let allFullyReceived = true;

    for (const detail of gsrnDetails) {
        const roLine = roItemMap.get(detail.itemId);
        if (!roLine) throw AppError.notFound(`Repair Order item not found: ${detail.itemId}`);

        const receivedQty = Number(detail.gsrnQty || detail.receivedQty || 0);
        if (!receivedQty || receivedQty <= 0)
            throw AppError.badRequest(`Received qty must be greater than zero for item ${roLine.itemName}`);

        const alreadyReceived = Number(roLine.receivedQty || 0);
        const dispatched = Number(roLine.dispatchQty || 0);

        if (alreadyReceived + receivedQty > dispatched) {
            throw AppError.badRequest(
                `Received qty cannot exceed dispatched qty for item ${roLine.itemName}. Dispatched: ${dispatched}, Already received: ${alreadyReceived}`
            );
        }

        if (alreadyReceived + receivedQty < dispatched) {
            allFullyReceived = false;
        }

        // ---- SERIAL ITEMS ----
        if (detail.serialNo?.length) {
            const serialNos = detail.serialNo.map((s) => String(s || "").trim()).filter(Boolean);
            if (serialNos.length !== receivedQty) {
                throw AppError.badRequest(`Serial count mismatch for item ${roLine.itemName}`);
            }

            const serialsToReceive = await tx.INV_OnHand_Serial.findMany({
                where: {
                    itemId: roLine.itemId,
                    serialNo: { in: serialNos },
                    locationId: sourceLocationId,
                    storeId: sourceStoreId,
                    stockStatusId: inTransitId,
                    inventoryStatusId: roLine.inventoryStatusId,
                },
                include: { onHandInventoryLot: true },
            });

            if (serialsToReceive.length !== serialNos.length) {
                const found = new Set(serialsToReceive.map((s) => s.serialNo));
                const missing = serialNos.filter((s) => !found.has(s));
                throw AppError.badRequest(`Serials not in-transit for ${roLine.itemName}: ${missing.join(", ")}`);
            }

            const targetOnHand = await tx.INV_OnHand_Header.upsert({
                where: {
                    itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                        itemId: roLine.itemId, locationId: targetLocationId, storeId: targetStoreId,
                        stockStatusId: availableId, inventoryStatusId: refurbishedInvStatusId, companyId,
                    },
                },
                update: { stockQty: { increment: receivedQty } },
                create: {
                    itemGroupId: itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                    itemId: roLine.itemId, locationId: targetLocationId, storeId: targetStoreId,
                    companyId, clientId, stockQty: receivedQty, uom: roLine.uom,
                    stockStatusId: availableId, inventoryStatusId: refurbishedInvStatusId,
                },
            });

            const lotRecords = await processLotWithSerials(tx, {
                serials: serialsToReceive,
                sourceStatusId: inTransitId,
                targetStatusId: availableId,
                sourceLocation: { locationId: sourceLocationId, storeId: sourceStoreId },
                targetLocation: { locationId: targetLocationId, storeId: targetStoreId },
                targetOnHandId: targetOnHand.id,
                itemGroupId: itemGroupId,
                itemSubGroupId: detail.itemSubGroupId,
                inventoryStatusId: refurbishedInvStatusId,
                itemCode: detail.itemCode,
            });

            trxLotData.push(...lotRecords.map((l) => ({ transactionId: invTxn.id, ...l })));

            await updateOnHandAggregate(tx, {
                itemId: roLine.itemId, locationId: sourceLocationId, storeId: sourceStoreId,
                stockStatusId: inTransitId, inventoryStatusId: roLine.inventoryStatusId,
                companyId, qty: receivedQty, operation: "decrement",
            });

            trxSerialData.push(...serialNos.map((sn) => ({
                transactionId: invTxn.id, itemId: roLine.itemId, serialNo: sn,
            })));

            dayWiseMovements.push(
                { type: "issue", itemId: roLine.itemId, itemGroupId: itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                  locationId: sourceLocationId, storeId: sourceStoreId, stockStatusId: inTransitId,
                  inventoryStatusId: roLine.inventoryStatusId, qty: receivedQty, companyId, clientId, date: new Date() },
                { type: "receipt", itemId: roLine.itemId, itemGroupId: itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                  locationId: targetLocationId, storeId: targetStoreId, stockStatusId: availableId,
                  inventoryStatusId: refurbishedInvStatusId, qty: receivedQty, companyId, clientId, date: new Date() },
            );

        } else {
            // ---- NON-SERIAL (FIFO) ----
            const inTransitLots = await tx.INV_OnHand_Lot.findMany({
                where: {
                    itemId: roLine.itemId, locationId: sourceLocationId, storeId: sourceStoreId,
                    stockStatusId: inTransitId, inventoryStatusId: roLine.inventoryStatusId,
                    qty: { gt: 0 },
                },
                orderBy: { createdAt: "asc" },
            });
            if (!inTransitLots.length) throw AppError.badRequest(`No in-transit inventory found for ${roLine.itemName}`);

            const targetOnHand = await tx.INV_OnHand_Header.upsert({
                where: {
                    itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                        itemId: roLine.itemId, locationId: targetLocationId, storeId: targetStoreId,
                        stockStatusId: availableId, inventoryStatusId: refurbishedInvStatusId, companyId,
                    },
                },
                update: { stockQty: { increment: receivedQty } },
                create: {
                    itemGroupId: itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                    itemId: roLine.itemId, locationId: targetLocationId, storeId: targetStoreId,
                    companyId, clientId, stockQty: receivedQty, uom: roLine.uom,
                    stockStatusId: availableId, inventoryStatusId: refurbishedInvStatusId,
                },
            });

            const lotRecords = await processFIFOLots(tx, {
                availableLots: inTransitLots,
                requiredQty: receivedQty,
                targetStatusId: availableId,
                targetLocation: { locationId: targetLocationId, storeId: targetStoreId },
                targetOnHandId: targetOnHand.id,
                itemGroupId: itemGroupId,
                itemSubGroupId: detail.itemSubGroupId,
                inventoryStatusId: refurbishedInvStatusId,
                itemCode: detail.itemCode,
            });

            trxLotData.push(...lotRecords.map((l) => ({ transactionId: invTxn.id, ...l })));

            await updateOnHandAggregate(tx, {
                itemId: roLine.itemId, locationId: sourceLocationId, storeId: sourceStoreId,
                stockStatusId: inTransitId, inventoryStatusId: roLine.inventoryStatusId,
                companyId, qty: receivedQty, operation: "decrement",
            });

            dayWiseMovements.push(
                { type: "issue", itemId: roLine.itemId, itemGroupId: itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                  locationId: sourceLocationId, storeId: sourceStoreId, stockStatusId: inTransitId,
                  inventoryStatusId: roLine.inventoryStatusId, qty: receivedQty, companyId, clientId, date: new Date() },
                { type: "receipt", itemId: roLine.itemId, itemGroupId: itemGroupId, itemSubGroupId: detail.itemSubGroupId,
                  locationId: targetLocationId, storeId: targetStoreId, stockStatusId: availableId,
                  inventoryStatusId: refurbishedInvStatusId, qty: receivedQty, companyId, clientId, date: new Date() },
            );
        }

        trxItemData.push({
            transactionId: invTxn.id, itemId: roLine.itemId, itemSubGroupId: detail.itemSubGroupId,
            itemCode: detail.itemCode, qty: receivedQty, uom: roLine.uom,
            stockStatusId: availableId, inventoryStatusId: refurbishedInvStatusId,
        });

        await tx.MST_Repair_Order_Item.update({
            where: { id: roLine.id },
            data: { receivedQty: { increment: receivedQty } },
        });
    }

    if (trxLotData.length)    await batchInsertSafe(tx, "INV_TRX_Lot", trxLotData);
    if (trxSerialData.length) await batchInsertSafe(tx, "INV_TRX_Serial", trxSerialData);
    if (trxItemData.length)   await batchInsertSafe(tx, "INV_TRX_Detail", trxItemData);

    for (const movement of dayWiseMovements) {
        if (movement.type === "issue") await recordInventoryIssue(tx, movement);
        else await recordInventoryReceipt(tx, movement);
    }

    if (allFullyReceived) {
        const closedStatus = await tx.MST_GBL_GeneralCode.findFirst({
            where: { codeType: "RepairOrderStatus", codeValue: "Closed", deleted: false },
            select: { id: true },
        });
        if (!closedStatus) throw AppError.notFound('RepairOrderStatus "Closed" not found');

        await tx.MST_Repair_Order.update({
            where: { id: repairOrder.id },
            data: { statusId: closedStatus.id, updateBy: createdBy, updateAt: new Date() },
        });
    }

    return {
        message: allFullyReceived
            ? "Repair Order goods received and order closed successfully"
            : "Repair Order goods partially received",
        data: { repairOrderId: repairOrder.id, fullyReceived: allFullyReceived },
    };
}

gsrnService.addAndSubmitGsrn = async (body, user, options = {}) => {
    try {
        const isDirectApprove = Boolean(options.directApprove || body.directApprove);
        delete body.directApprove;

        return await prisma.$transaction(async (tx) => {
            const gsrnTypeCode = body.gsrnTypeId
                ? await tx.MST_GBL_GeneralCode.findFirst({
                    where: { id: body.gsrnTypeId },
                    select: { codeValue: true }
                })
                : null;

            const isTyreReturn = gsrnTypeCode?.codeValue === "Claim" || gsrnTypeCode?.codeValue === "Remould";
            const isRepairOrderReturn = gsrnTypeCode?.codeValue === "RO";  

            const skipsNormalFlow = isTyreReturn || isRepairOrderReturn;

            if (!skipsNormalFlow && Array.isArray(body.gsrnDetails)) {
                await validateAllSerials(tx, body.gsrnDetails);
            }

            const initialStatusCode = isDirectApprove ? "Approved" : "Draft";
            const codes = await fetchRequiredQuickCodes(tx, [
                { codeType: "DocumentType", codeValue: "GSRN" },
                { codeType: "GSRNStatus", codeValue: initialStatusCode },
            ]);

            if (!body.gsrnNumber) {
                body.gsrnNumber = await CommonUtility.generatePrefixNumber({
                    typeId: codes.GSRN.id,
                    branchId: body.branchId,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });
            }
            body.statusId = codes[initialStatusCode].id;
            if (isDirectApprove) {
                body.submit = true;
                if (!body.approvedAmount && Array.isArray(body.gsrnDetails)) {
                    body.approvedAmount = calculateTotalAmount(body.gsrnDetails);
                }
            }

            const createdGsrn = await gsrnRepository.createGsrn(tx, {
                ...body,
                gsrnDetails: { create: prepareGsrnDetails(body.gsrnDetails) },
            });

            await insertGsrnSerials(tx, createdGsrn.id, createdGsrn.gsrnDetails, body.gsrnDetails);

            if (isTyreReturn) {
                if (body.submit) {
                    const returnResult = await handleTyreReturnGsrn(tx, {
                        ...body,
                        gsrnNumber: createdGsrn.gsrnNumber
                    }, user);

                    const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                        where: { codeType: "GSRNStatus", codeValue: "Submitted" },
                        select: { id: true },
                    });

                    if (!submittedStatus) throw AppError.notFound("Submitted status not found");

                    await gsrnRepository.updateGsrnStatus(tx, createdGsrn.id, submittedStatus.id);

                    return {
                        message: returnResult.message,
                        data: { ...createdGsrn, ...returnResult.data },
                    };
                }

                return {
                    message: "GSRN draft added successfully",
                    data: createdGsrn,
                };
            }

            if (isRepairOrderReturn) {
                if (body.submit) {
                    const returnResult = await handleRepairOrderGsrn(tx, {
                        ...body,
                        repairOrderId: createdGsrn.repairOrderId,
                        gsrnNumber: createdGsrn.gsrnNumber,
                        gsrnId: createdGsrn.id,
                    }, user);
            
                    const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                        where: { codeType: "GSRNStatus", codeValue: "Submitted" },
                        select: { id: true },
                    });
                    if (!submittedStatus) throw AppError.notFound("Submitted status not found");
                    await gsrnRepository.updateGsrnStatus(tx, createdGsrn.id, submittedStatus.id);
            
                    return { message: returnResult.message, data: { ...createdGsrn, ...returnResult.data } };
                }
                return { message: "GSRN draft added successfully", data: createdGsrn };
            }

            if (isDirectApprove) {
                await gsrnService.finalSubmitGsrn(createdGsrn.id, user, tx, "Approved", {
                    skipStatusValidation: true,
                    directApprove: true,
                });
                if (options.headerOnly) {
                    const approvedHeader = await tx.PRC_GSRN_Header.findUnique({
                        where: { id: createdGsrn.id },
                    });
                    return {
                        message: "GSRN created and approved successfully",
                        data: approvedHeader || createdGsrn,
                    };
                }
                const fullApprovedGsrn = await gsrnRepository.findGsrnById(tx, createdGsrn.id);
                return {
                    message: "GSRN created and approved successfully",
                    data: fullApprovedGsrn || createdGsrn,
                };
            }

            if (body.submit) {
                await handleGsrnSubmission(tx, createdGsrn, body, user);
            }

            return {
                message: body.submit ? "GSRN submitted successfully" : "GSRN draft added successfully",
                data: createdGsrn,
            };
        }, { maxWait: TRANSACTION_TIMEOUT, timeout: TRANSACTION_TIMEOUT });
    } catch (err) {
        throw commonHandler(err, "GSRN", "addAndSubmitGsrn");
    }
};

gsrnService.updateGsrn = async (body, user, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const gsrnTypeCode = body.gsrnTypeId
                ? await tx.MST_GBL_GeneralCode.findFirst({
                    where: { id: body.gsrnTypeId },
                    select: { codeValue: true }
                })
                : null;

            const isTyreReturn = gsrnTypeCode?.codeValue === "Claim" || gsrnTypeCode?.codeValue === "Remould";
            const isRepairOrderReturn = gsrnTypeCode?.codeValue === "RO";
            const skipsNormalFlow = isTyreReturn || isRepairOrderReturn;

            if (!skipsNormalFlow && Array.isArray(body.gsrnDetails)) {
                await validateAllSerials(tx, body.gsrnDetails);
            }

            const codes = await fetchRequiredQuickCodes(tx, [
                { codeType: "GSRNStatus", codeValue: "Submitted" },
            ]);

            const existingGsrn = await gsrnRepository.findGsrnById(tx, id);

            if (!existingGsrn) {
                throw AppError.notFound("GSRN not found");
            }

            if (body.submit && existingGsrn.statusId !== codes.Submitted.id) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "GSRN",
                    currentStatus: existingGsrn.statusId,
                    nextStatus: codes.Submitted.id,
                    clientId: existingGsrn.clientId,
                    companyId: existingGsrn.companyId,
                    tx,
                });
            }

            body.statusId = body.submit ? codes.Submitted.id : existingGsrn.statusId;

            await gsrnRepository.deleteGsrnSerials(tx, id);

            const updatedGsrn = await gsrnRepository.updateGsrn(tx, id, {
                ...body,
                gsrnDetails: {
                    deleteMany: {},
                    create: prepareGsrnDetails(body.gsrnDetails),
                },
            });

            await insertGsrnSerials(tx, id, updatedGsrn.gsrnDetails, body.gsrnDetails);

            if (isTyreReturn) {
                if (body.submit) {
                    const returnResult = await handleTyreReturnGsrn(tx, {
                        ...body,
                        gsrnNumber: updatedGsrn.gsrnNumber,
                        createdBy: body.createdBy ?? existingGsrn.createdBy,
                        createdById: body.createdById ?? existingGsrn.createdById,
                        createdByRole: body.createdByRole ?? existingGsrn.createdByRole,
                    }, user);

                    await gsrnRepository.updateGsrnStatus(tx, updatedGsrn.id, codes.Submitted.id);

                    return {
                        message: returnResult.message,
                        data: { ...updatedGsrn, ...returnResult.data },
                    };
                }

                return {
                    message: "GSRN updated successfully",
                    data: updatedGsrn,
                };
            }

            if (isRepairOrderReturn) {
                if (body.submit) {
                    const returnResult = await handleRepairOrderGsrn(tx, {
                        ...body,
                        gsrnNumber: updatedGsrn.gsrnNumber,
                    }, user);
            
                    const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                        where: { codeType: "GSRNStatus", codeValue: "Submitted" },
                        select: { id: true },
                    });
                    if (!submittedStatus) throw AppError.notFound("Submitted status not found");
                    await gsrnRepository.updateGsrnStatus(tx, updatedGsrn.id, submittedStatus.id);
            
                    return { message: returnResult.message, data: { ...updatedGsrn, ...returnResult.data } };
                }
                return { message: "GSRN draft added successfully", data: updatedGsrn };
            }

            if (body.submit) {
                if (!body.isPo) {
                    await CommonUtility.generateApprovalFlow({
                        documentTypeName: "GSRN",
                        documentDate: body.gsrnDate,
                        amount: calculateTotalAmount(body.gsrnDetails),
                        documentId: id,
                        clientId: updatedGsrn.clientId,
                        createdById: updatedGsrn.createdById,
                        createdByRole: updatedGsrn.createdByRole,
                        companyId: updatedGsrn.companyId,
                        branchId: updatedGsrn.branchId,
                        tx,
                    });
                } else {
                    await gsrnService.finalSubmitGsrn(id, user, tx);
                }
            }

            return {
                message: body.submit ? "GSRN submitted successfully" : "GSRN updated successfully",
                data: updatedGsrn,
            };
        }, { maxWait: TRANSACTION_TIMEOUT, timeout: TRANSACTION_TIMEOUT });
    } catch (err) {
        throw commonHandler(err, "GSRN", "updateGsrn");
    }
};

gsrnService.finalSubmitGsrn = async (gsrnId, user, tx, finalStatusCode = "Submitted", options = {}) => {
    console.log("this function is called");
    try {
        const executeInTransaction = async (transaction) => {
            const gsrn = await gsrnRepository.findGsrnById(transaction, gsrnId);
            if (!gsrn) throw AppError.notFound("GSRN not found");

            const codes = await fetchRequiredQuickCodes(transaction, [
                { codeType: "GSRNStatus", codeValue: finalStatusCode },
                { codeType: "POStatus", codeValue: "Short Closed" },
                { codeType: "POStatus", codeValue: "Fully Closed" },
            ]);

            if (!options.skipStatusValidation && gsrn.statusId !== codes[finalStatusCode].id) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "GSRN",
                    currentStatus: gsrn.statusId,
                    nextStatus: codes[finalStatusCode].id,
                    clientId: gsrn.clientId,
                    companyId: gsrn.companyId,
                    tx: transaction,
                });
            }

            const invTxn = await createInventoryTransaction(transaction, {
                docType: "GSRN",
                docNumber: gsrn.gsrnNumber,
                trxDate: gsrn.gsrnDate,
                itemGroupId: gsrn.itemGroupId,
                locationId: gsrn.branchId,
                storeId: gsrn.storeId,
                companyId: gsrn.companyId,
                clientId: gsrn.clientId,
                user,
                documentId: gsrn.id,
            });

            const inventoryDetails = [];
            const gsrnLotData = [];
            const txnLotData = [];
            const txnSerialBatch = [];
            const onHandSerialBatch = [];
            const dayWiseMovements = [];

            if (!gsrn.storeId) {
                const defaultStore = await transaction.MST_INV_Store.findFirst({
                    where: { locationId: gsrn.branchId, deleted: false, ...(gsrn.companyId ? { companyId: gsrn.companyId } : {}) },
                    orderBy: { createdAt: "asc" },
                    select: { id: true },
                });
                if (defaultStore) {
                    gsrn.storeId = defaultStore.id;
                    await transaction.PRC_GSRN_Header.update({
                        where: { id: gsrn.id },
                        data: { storeId: gsrn.storeId },
                    });
                }
            }

            for (const [index, detail] of gsrn.gsrnDetails.entries()) {
                const srNo = detail.srNo || (index + 1);
                const lotNo = `LOT-${gsrn.gsrnNumber}-${srNo}`;

                const onHandInventory = await gsrnRepository.upsertOnHandInventory(transaction, {
                    where: {
                        itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                            itemId: detail.itemId,
                            locationId: gsrn.branchId,
                            storeId: gsrn.storeId,
                            inventoryStatusId: detail.invStatusId,
                            stockStatusId: detail.itemStatusId,
                            companyId: gsrn.companyId,
                        },
                    },
                    update: { stockQty: { increment: detail.gsrnQty } },
                    create: {
                        itemGroupId: gsrn.itemGroupId,
                        itemSubGroupId: detail.itemSubGroupId,
                        itemId: detail.itemId,
                        locationId: gsrn.branchId,
                        storeId: gsrn.storeId,
                        companyId: gsrn.companyId,
                        clientId: gsrn.clientId,
                        stockQty: detail.gsrnQty,
                        uom: detail.gsrnUom,
                        inventoryStatusId: detail.invStatusId,
                        stockStatusId: detail.itemStatusId,
                    },
                });

                const onHandLot = await gsrnRepository.upsertOnHandLot(transaction, {
                    where: {
                        itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                            itemId: detail.itemId,
                            locationId: gsrn.branchId,
                            storeId: gsrn.storeId,
                            lotNo,
                            inventoryStatusId: detail.invStatusId,
                            stockStatusId: detail.itemStatusId,
                        },
                    },
                    update: {
                        qty: { increment: detail.gsrnQty },
                        totalValue: { increment: detail.gsrnQty * detail.gsrnRate },
                    },
                    create: {
                        itemId: detail.itemId,
                        itemGroupId: gsrn.itemGroupId,
                        itemSubGroupId: detail.itemSubGroupId,
                        itemCode: detail.itemCode,
                        locationId: gsrn.branchId,
                        storeId: gsrn.storeId,
                        lotNo,
                        qty: detail.gsrnQty,
                        rate: detail.gsrnRate,
                        totalValue: detail.gsrnQty * detail.gsrnRate,
                        inventoryStatusId: detail.invStatusId,
                        stockStatusId: detail.itemStatusId,
                        onHandInventoryId: onHandInventory.id,
                    },
                });

                if (detail.gsrnSerial?.length) {
                    const itemData = await gsrnRepository.findItemById(transaction, detail.itemId);

                    if (itemData.serialNumber) {
                        if (detail.gsrnSerial.length !== detail.gsrnQty) {
                            throw AppError.badRequest(`Serial count mismatch for item ${detail.itemCode}`);
                        }

                        for (const serial of detail.gsrnSerial) {
                            txnSerialBatch.push(buildTransactionSerialRow(invTxn.id, detail.itemId, serial.serialNo));
                            onHandSerialBatch.push(
                                buildOnHandSerialRow(
                                    gsrn,
                                    detail,
                                    serial.serialNo,
                                    onHandInventory.id,
                                    onHandLot.id,
                                ),
                            );
                        }
                    }
                }

                inventoryDetails.push(buildInventoryDetailRow(invTxn.id, detail));
                gsrnLotData.push(buildGsrnLotRow(gsrn.id, gsrn.gsrnNumber, detail, index));
                txnLotData.push(buildTransactionLotRow(invTxn.id, gsrn.gsrnNumber, detail, index));
                dayWiseMovements.push(buildDayWiseMovement(gsrn, detail));

                if (gsrn.poId) {
                    const poDetail = await gsrnRepository.findPoDetail(transaction, gsrn.poId, detail.itemId);

                    if (poDetail) {
                        const received = (poDetail.receivedQuantity || 0) + detail.gsrnQty;
                        const balance = poDetail.orderedQuantity - received;

                        await gsrnRepository.updatePoDetail(transaction, poDetail.id, {
                            receivedQuantity: received,
                            balanceQuantity: balance,
                        });

                        await gsrnRepository.updatePoHeader(transaction, gsrn.poId, {
                            statusId: balance > 0 ? codes["Short Closed"].id : codes["Fully Closed"].id,
                        });
                    }
                }
            }

            await Promise.all([
                batchInsertSafe(transaction, "INV_TRX_Detail", inventoryDetails),
                batchInsertSafe(transaction, "INV_TRX_Serial", txnSerialBatch),
                batchInsertSafe(transaction, "INV_OnHand_Serial", onHandSerialBatch),
                batchInsertSafe(transaction, "PRC_GSRN_Lot", gsrnLotData),
                batchInsertSafe(transaction, "INV_TRX_Lot", txnLotData),
            ]);

            for (const movement of dayWiseMovements) {
                await recordInventoryReceipt(transaction, movement);
            }

            await createFixedAssetRegisterEntries(transaction, gsrn);
            await createTyreMasterEntries(transaction, gsrn);
            await postGsrnLedger(transaction, gsrn, options);

            await gsrnRepository.updateGsrnStatus(transaction, gsrn.id, codes[finalStatusCode].id);
            console.log("GSRN final submitted successfully");
            return { message: "GSRN final submitted successfully" };
        };

        return tx
            ? await executeInTransaction(tx)
            : await prisma.$transaction(executeInTransaction, {
                maxWait: TRANSACTION_TIMEOUT,
                timeout: TRANSACTION_TIMEOUT,
            });
    } catch (err) {
        throw commonHandler(err, "GSRN", "finalSubmitGsrn");
    }
};

gsrnService.buildGsrnStatusSummary = async (where = {}) => {
    return statusSummaryHelper.buildStatusSummary({
        model: 'PRC_GSRN_Header',
        statusField: 'statusId',
        statusRelations: ['status'],
        where,
        moduleName: 'GSRN',
    });
};

module.exports = gsrnService;

