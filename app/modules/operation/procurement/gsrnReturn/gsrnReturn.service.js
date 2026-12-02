const prisma = require('../../../../shared/prisma/prisma');
const commonHandler = require('../../../../shared/errors/commonErrorHandler');
const AppError = require('../../../../shared/errors/AppError');
const CommonUtility = require('../../../../shared/helpers/commonUtility');
const gsrnReturnRepository = require('./gsrnReturn.repository');
const { recordInventoryIssue } = require('../../inventory/onHandInventoryDayWiseHelper');

const gsrnReturnService = {};

const TRANSACTION_TIMEOUT = 2 * 60 * 1000;

function findDuplicates(arr) {
    const seen = new Set();
    const duplicates = new Set();
    for (const item of arr) {
        if (seen.has(item)) duplicates.add(item);
        else seen.add(item);
    }
    return Array.from(duplicates);
}

async function validateAndPrepareReturnLines(tx, returnItems, excludeHeaderId = null) {
    const gsrnDetailIds = returnItems.map((it) => it.gsrnDetailId);

    const [gsrnDetailsList, alreadyReturnedMap] = await Promise.all([
        gsrnReturnRepository.findGsrnDetailsByIds(tx, gsrnDetailIds),
        gsrnReturnRepository.getAlreadyReturnedQuantities(tx, gsrnDetailIds, excludeHeaderId)
    ]);

    const gsrnDetailMap = new Map();
    for (const d of gsrnDetailsList) {
        gsrnDetailMap.set(d.id, d);
    }

    const allItemIds = [...new Set(returnItems.map((it) => it.itemId))];
    const allSerialNos = returnItems.flatMap((it) => (Array.isArray(it.serialNos) ? it.serialNos : []));

    let alreadyReturnedSerialsSet = new Set();
    if (allSerialNos.length > 0) {
        const returnedSerials = await gsrnReturnRepository.getAlreadyReturnedSerials(
            tx,
            allItemIds,
            allSerialNos,
            excludeHeaderId
        );
        alreadyReturnedSerialsSet = new Set(returnedSerials.map((s) => `${s.itemId}_${s.serialNo}`));
    }

    const validatedLines = [];
    let totalAmount = 0;

    for (let i = 0; i < returnItems.length; i++) {
        const item = returnItems[i];
        const returnQty = Number(item.returnQty);

        const gsrnDetail = gsrnDetailMap.get(item.gsrnDetailId);
        if (!gsrnDetail) {
            throw AppError.badRequest(`GSRN detail line ${item.gsrnDetailId} not found`);
        }

        const alreadyReturned = alreadyReturnedMap.get(item.gsrnDetailId) || 0;
        const gsrnTotalQty = Number(
            gsrnDetail.gsrnQty || gsrnDetail.receivedQty || 0
        );
        const maxReturnable = Math.max(0, gsrnTotalQty - alreadyReturned);

        if (returnQty > maxReturnable) {
            throw AppError.badRequest(
                `Return quantity (${returnQty}) exceeds maximum returnable quantity (${maxReturnable}) for item '${gsrnDetail.item?.itemName || item.itemCode}'`
            );
        }

        const isSerialized = Boolean(gsrnDetail.item?.serialNumber);
        const serialNos = Array.isArray(item.serialNos) ? item.serialNos : [];

        if (isSerialized) {
            if (serialNos.length !== returnQty) {
                throw AppError.badRequest(
                    `Item '${gsrnDetail.item?.itemName || item.itemCode}' is serialized. Exactly ${returnQty} serial number(s) required, but ${serialNos.length} provided.`
                );
            }

            const dups = findDuplicates(serialNos);
            if (dups.length > 0) {
                throw AppError.badRequest(
                    `Duplicate serial number(s) provided for item '${gsrnDetail.item?.itemName || item.itemCode}': ${dups.join(', ')}`
                );
            }

            for (const sn of serialNos) {
                if (alreadyReturnedSerialsSet.has(`${item.itemId}_${sn}`)) {
                    throw AppError.badRequest(
                        `Serial number '${sn}' has already been returned for item '${gsrnDetail.item?.itemName || item.itemCode}'`
                    );
                }
            }
        }

        const rate = Number(item.rate ?? gsrnDetail.gsrnRate ?? 0);
        const amount = Number(item.amount ?? (returnQty * rate));
        totalAmount += amount;

        const gsrnHeader = gsrnDetail.gsrn || gsrnDetail.gsrnHeader;
        const deliveryChallan = item.deliveryChallan ?? item.challanNumber ?? gsrnHeader?.deliveryChallan ?? null;
        const invoice = item.invoice ?? item.invoiceNumber ?? gsrnHeader?.invoice ?? null;

        validatedLines.push({
            srNo: item.srNo || (i + 1),
            gsrnId: item.gsrnId || gsrnHeader?.id || gsrnDetail.gsrnId,
            gsrnDetailId: item.gsrnDetailId,
            deliveryChallan,
            invoice,
            itemGroupId: item.itemGroupId || gsrnDetail.item?.itemGroupId || gsrnHeader?.itemGroupId,
            itemSubGroupId: item.itemSubGroupId || gsrnDetail.itemSubGroupId || gsrnDetail.item?.itemSubGroupId || null,
            itemId: item.itemId,
            itemCode: item.itemCode || gsrnDetail.item?.itemCode,
            itemDescription: item.itemDescription || gsrnDetail.item?.description || gsrnDetail.item?.itemName,
            make: item.make || null,
            uom: item.uom || gsrnDetail.gsrnUom || 'EA',
            gsrnQty: gsrnTotalQty,
            returnQty,
            rate,
            amount,
            remarks: item.remarks || null,
            serialNos,
            isSerialized,
            gsrnDetail
        });
    }

    return { validatedLines, totalAmount };
}

async function saveReturnLines(tx, returnHeaderId, validatedLines) {
    for (const line of validatedLines) {
        const detailRecord = await gsrnReturnRepository.createReturnDetail(tx, {
            returnHeaderId,
            gsrnId: line.gsrnId,
            gsrnDetailId: line.gsrnDetailId,
            deliveryChallan: line.deliveryChallan,
            invoice: line.invoice,
            srNo: line.srNo,
            itemGroupId: line.itemGroupId,
            itemSubGroupId: line.itemSubGroupId,
            itemId: line.itemId,
            itemCode: line.itemCode,
            itemDescription: line.itemDescription,
            make: line.make,
            uom: line.uom,
            gsrnQty: line.gsrnQty,
            returnQty: line.returnQty,
            rate: line.rate,
            amount: line.amount,
            remarks: line.remarks
        });

        if (line.serialNos && line.serialNos.length > 0) {
            const serialRows = line.serialNos.map((sn) => ({
                returnDetailId: detailRecord.id,
                serialNo: sn,
                itemId: line.itemId,
                createdAt: new Date()
            }));
            await gsrnReturnRepository.createReturnSerials(tx, serialRows);
        }
    }
}

async function applyStockDeduction(tx, validatedLines, branchId, companyId, clientId) {
    const hasSerialized = validatedLines.some((l) => l.isSerialized && l.serialNos?.length > 0);
    let returnedStatusId = null;
    if (hasSerialized) {
        const returnedStatus = await gsrnReturnRepository.findStockStatus(tx, 'Returned');
        if (returnedStatus) {
            returnedStatusId = returnedStatus.id;
        } else {
            const fallbackStatus = await tx.MST_GBL_Stock_Status.findFirst({
                where: {
                    OR: [
                        { status: { in: ['Returned', 'Inactive', 'Scrap', 'Consumed'], mode: 'insensitive' } },
                        { code: { in: ['Returned', 'Inactive', 'Scrap', 'Consumed'], mode: 'insensitive' } }
                    ],
                    deleted: false
                },
                select: { id: true }
            });
            returnedStatusId = fallbackStatus?.id || null;
        }
    }

    for (const line of validatedLines) {
        const gsrnHeader = line.gsrnDetail.gsrn || line.gsrnDetail.gsrnHeader;
        const lotNo = `LOT-${gsrnHeader?.gsrnNumber}-${line.gsrnDetail.srNo}`;

        // 1. Decrement On-Hand Lot
        const onHandLot = await gsrnReturnRepository.findOnHandLot(tx, line.itemId, branchId, lotNo);
        if (onHandLot) {
            const newLotQty = Math.max(0, onHandLot.qty - line.returnQty);
            const newLotValue = Math.max(0, onHandLot.totalValue - (line.returnQty * (onHandLot.rate || line.rate)));
            await gsrnReturnRepository.updateOnHandLot(tx, onHandLot.id, {
                qty: newLotQty,
                totalValue: newLotValue
            });
        }

        // 2. Decrement On-Hand Header
        const onHandHeader = await gsrnReturnRepository.findOnHandHeader(tx, line.itemId, branchId, companyId);
        if (onHandHeader) {
            const newStockQty = Math.max(0, onHandHeader.stockQty - line.returnQty);
            await gsrnReturnRepository.updateOnHandHeader(tx, onHandHeader.id, {
                stockQty: newStockQty
            });
        }

        // 3. Update Serials to 'Returned'
        if (line.isSerialized && line.serialNos.length > 0 && returnedStatusId) {
            await gsrnReturnRepository.updateOnHandSerialsStatus(
                tx,
                line.itemId,
                line.serialNos,
                returnedStatusId
            );
        }

        // 4. Record day-wise issue movement
        try {
            await recordInventoryIssue(tx, {
                itemId: line.itemId,
                itemGroupId: line.itemGroupId,
                itemSubGroupId: line.itemSubGroupId,
                locationId: branchId,
                storeId: gsrnHeader?.storeId,
                inventoryStatusId: onHandLot?.inventoryStatusId || onHandHeader?.inventoryStatusId,
                stockStatusId: onHandLot?.stockStatusId || onHandHeader?.stockStatusId,
                qty: line.returnQty,
                companyId,
                clientId,
                date: new Date()
            });
        } catch (issueError) {
            console.warn('recordInventoryIssue warning:', issueError.message);
        }
    }
}

gsrnReturnService.addGsrnReturn = async (body, user) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const isSubmit = Boolean(body.submit);
            const targetStatusValue = isSubmit ? 'Submitted' : 'Draft';
            const status = await gsrnReturnRepository.findStatusByValue(tx, targetStatusValue, body.clientId);
            if (!status) {
                throw AppError.notFound(`Status '${targetStatusValue}' not found in system codes`);
            }

            const prefixDocType = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: 'DocumentType',
                    codeValue: 'GSRNReturn'
                },
                select: { id: true }
            });

            const typeId = prefixDocType?.id;

            const returnNumber = await CommonUtility.generatePrefixNumber({
                typeId,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx
            });

            const { validatedLines, totalAmount } = await validateAndPrepareReturnLines(tx, body.returnItems);

            const returnHeader = await gsrnReturnRepository.createReturnHeader(tx, {
                returnNumber,
                returnDate: body.returnDate ? new Date(body.returnDate) : new Date(),
                vendorId: body.vendorId,
                branchId: body.branchId,
                returnReason: body.returnReason,
                description: body.description || null,
                statusId: status.id,
                totalAmount,
                clientId: body.clientId,
                companyId: body.companyId,
                createdById: body.createdById || user?.id,
                createdByRole: body.createdByRole || user?.role,
                createdBy: body.createdBy || user?.name,
                createdAt: new Date()
            });

            await saveReturnLines(tx, returnHeader.id, validatedLines);

            if (isSubmit) {
                await applyStockDeduction(tx, validatedLines, body.branchId, body.companyId, body.clientId);
            }

            return {
                message: isSubmit
                    ? 'Supplier return submitted successfully'
                    : 'Supplier return saved as draft successfully',
                data: returnHeader
            };
        }, {
            maxWait: TRANSACTION_TIMEOUT,
            timeout: TRANSACTION_TIMEOUT
        });
    } catch (err) {
        throw commonHandler(err, 'GSRN_Return', 'addGsrnReturn');
    }
};

gsrnReturnService.updateGsrnReturn = async (id, body, user) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await gsrnReturnRepository.findReturnHeaderForUpdate(tx, id, body.clientId, body.companyId);
            if (!existing) {
                throw AppError.notFound('Supplier return document not found');
            }

            if (existing.status?.codeValue === 'Submitted') {
                throw AppError.badRequest('Submitted return document cannot be modified');
            }

            const isSubmit = Boolean(body.submit);
            let statusId = existing.statusId;
            if (isSubmit) {
                const submittedStatus = await gsrnReturnRepository.findStatusByValue(tx, 'Submitted', body.clientId);
                if (!submittedStatus) {
                    throw AppError.notFound("Status 'Submitted' not found in system codes");
                }
                statusId = submittedStatus.id;
            }

            const { validatedLines, totalAmount } = await validateAndPrepareReturnLines(tx, body.returnItems, id);

            // Delete old details & serials (serials cascade)
            await gsrnReturnRepository.deleteReturnDetailsByHeaderId(tx, id);

            // Update Header
            const updatedHeader = await gsrnReturnRepository.updateReturnHeader(tx, id, {
                returnReason: body.returnReason,
                description: body.description !== undefined ? body.description : undefined,
                returnDate: body.returnDate ? new Date(body.returnDate) : undefined,
                totalAmount,
                statusId,
                updateBy: body.updateBy || user?.name,
                updateAt: new Date()
            });

            // Re-insert lines & serials
            await saveReturnLines(tx, id, validatedLines);

            // Deduct stock if submitted
            if (isSubmit) {
                await applyStockDeduction(tx, validatedLines, existing.branchId, body.companyId, body.clientId);
            }

            return {
                message: isSubmit
                    ? 'Supplier return submitted successfully'
                    : 'Supplier return updated successfully',
                data: updatedHeader
            };
        }, {
            maxWait: TRANSACTION_TIMEOUT,
            timeout: TRANSACTION_TIMEOUT
        });
    } catch (err) {
        throw commonHandler(err, 'GSRN_Return', 'updateGsrnReturn');
    }
};

module.exports = gsrnReturnService;
