const prisma = require("../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");
const AppError = require("../../../shared/errors/AppError");
const CommonUtility = require("../../../shared/helpers/commonUtility");

const gatePassService = {};

async function buildGatePassData(tx, body) {
    const gatePassStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "GatePassStatus", codeValue: "Pending", deleted: false },
    });
    if (!gatePassStatus) {
        throw AppError.notFound("Gate Pass status 'Pending' not found");
    }

    const prefixType = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "GatePass", deleted: false },
    });
    if (!prefixType) {
        throw AppError.notFound("Prefix type for Gate Pass not found");
    }

    const gpNumber = body.gpNumber || await CommonUtility.generatePrefixNumber({
        typeId: prefixType.id,
        branchId: body.locationId,
        clientId: body.clientId,
        companyId: body.companyId,
        model: "MST_Gate_Pass",
        field: "gpNumber",
        tx,
    });

    return {
        gpNumber,
        gpDate: body.gpDate ? new Date(body.gpDate) : new Date(),
        locationId: body.locationId,
        storeId: body.storeId,
        vendorId: body.vendorId,
        vendorName: body.vendorName || null,
        vendorAddress: body.vendorAddress || null,
        purposeId: body.purposeId || null,
        statusId: body.statusId || gatePassStatus.id,
        remarks: body.remarks || null,
        totalValue: body.totalValue || 0,
        isReturnable: body.isReturnable ?? false,
        orderType: body.orderType || null,      // "RepairOrder" | "Scrap" | "Remould" | "Claim" | null (manual)
        companyId: body.companyId,
        clientId: body.clientId,
        createdByRole: body.createdByRole,
        createdById: body.createdById,
        createdBy: body.createdBy,
        dispatchDate: body.dispatchDate ? new Date(body.dispatchDate) : new Date(),
        dispatchBy: body.dispatchBy || body.createdBy,
        dispatchById: body.dispatchById || body.createdById,
        dispatchAt: new Date(),
    };
}

async function insertGatePassItems(tx, gatePassId, items = []) {
    if (!Array.isArray(items) || !items.length) return;

    for (const item of items) {
        const gatePassItem = await tx.MST_Gate_Pass_Item.create({
            data: {
                gatePassId,
                itemId: item.itemId,
                itemName: item.itemName,
                inventoryStatusId: item.inventoryStatusId || null,
                stockStatusId: item.stockStatusId || null,
                stockQuantity: item.dispatchQty,
                uom: item.uom,
                dispatchQty: item.dispatchQty,
                reason: item.reason || null,
                remark: item.remark || null,
            },
        });

        if (item.serialNos?.length) {
            await tx.MST_Gate_Pass_Serial.createMany({
                data: item.serialNos.map((serialNo) => ({
                    gatePassId,
                    gatePassItemId: gatePassItem.id,
                    itemId: item.itemId,
                    serialNo,
                })),
            });
        }
    }
}

gatePassService.addGatePass = async (body, externalTx = null) => {
    try {
        const runner = async (tx) => {
            const items = body.gatePassItems || body.items;

            if (!body.locationId) throw AppError.badRequest("Location is required");
            if (!body.vendorId) throw AppError.badRequest("Vendor is required");
            if (!Array.isArray(items) || !items.length) {
                throw AppError.badRequest("At least one item is required");
            }

            const gatePassData = await buildGatePassData(tx, body);

            const gatePass = await tx.MST_Gate_Pass.create({ data: gatePassData });

            await insertGatePassItems(tx, gatePass.id, items);

            await CommonUtility.generateApprovalFlow({
                documentTypeName: "GatePass",
                documentDate: gatePass.gpDate,
                amount: 0,
                documentId: gatePass.id,
                clientId: gatePass.clientId,
                createdById: gatePass.createdById,
                createdByRole: gatePass.createdByRole,
                companyId: gatePass.companyId,
                branchId: gatePass.locationId,
                tx,
            });

            const gatePassWithItems = await tx.MST_Gate_Pass.findFirst({
                where: { id: gatePass.id },
            });

            return gatePassWithItems;
        };

        const gatePass = externalTx
            ? await runner(externalTx)
            : await prisma.$transaction(runner);

        return {
            message: "Gate Pass added successfully",
            data: { gatePass },
        };
    } catch (err) {
        throw commonErrorHandler(err, "GatePass", "addGatePass");
    }
};

gatePassService.updateGatePass = async (id, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const items = body.gatePassItems || body.items;

            const existing = await tx.MST_Gate_Pass.findFirst({
                where: { id, deleted: false },
            });

            if (!existing) throw AppError.notFound("Gate Pass not found");

            const updateData = {
                gpDate:        body.gpDate ? new Date(body.gpDate) : existing.gpDate,
                locationId:    body.locationId    ?? existing.locationId,
                storeId:       body.storeId       ?? existing.storeId,
                vendorId:      body.vendorId      ?? existing.vendorId,
                vendorName:    body.vendorName    ?? existing.vendorName,
                vendorAddress: body.vendorAddress ?? existing.vendorAddress,
                purposeId:     body.purposeId     ?? existing.purposeId,
                statusId:      body.statusId      ?? existing.statusId,
                remarks:       body.remarks       ?? existing.remarks,
                totalValue:    body.totalValue    ?? existing.totalValue,
                isReturnable:  body.isReturnable  ?? existing.isReturnable,
                orderType:     body.orderType     ?? existing.orderType,
                dispatchDate:  body.dispatchDate ? new Date(body.dispatchDate) : existing.dispatchDate,
                dispatchBy:    body.dispatchBy    ?? existing.dispatchBy,
                dispatchById:  body.dispatchById  ?? existing.dispatchById,
                updateBy:      body.updateBy,
                updateAt:      new Date(),
            };

            const updatedGatePass = await tx.MST_Gate_Pass.update({
                where: { id },
                data: updateData,
            });

            if (Array.isArray(items)) {
                await tx.MST_Gate_Pass_Item.deleteMany({ where: { gatePassId: id } });
                await insertGatePassItems(tx, id, items);
            }

            const gatePassWithItems = await tx.MST_Gate_Pass.findFirst({
                where: { id },
                include: {
                    gatePassItems: {
                        include: { gatePassSerials: true },
                    },
                },
            });

            return {
                message: "Gate Pass updated successfully",
                data: { gatePass: gatePassWithItems },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "GatePass", "updateGatePass");
    }
};

module.exports = gatePassService;