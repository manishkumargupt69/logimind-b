const poService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const poRepository = require("./po.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const {
    groupByVendor,
    calculatePoAmount,
    mapPoDetailsCreate,
    mapPoDetailsUpdate,
} = require("./po.mapper");

poService.addPo = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const createdStatus = await poRepository.findStatus(tx, "POStatus", "Draft");
            const prefixType = await poRepository.findPrefixType(tx);

            if (!createdStatus || !prefixType) {
                throw AppError.notFound("Required master data not found");
            }

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "PO",
                    currentStatus: "Draft",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });

                const submittedStatus = await poRepository.findStatus(tx, "POStatus", "Submitted");
                body.statusId = submittedStatus.id;
            } else {
                body.statusId = createdStatus.id;
            }

            if (body.rfqId) {
                const vendorWiseDetails = groupByVendor(body.PODetails);
                const createdPOs = [];

                for (const vendorId of Object.keys(vendorWiseDetails)) {
                    const vendorItems = vendorWiseDetails[vendorId];
                    const { vendorCode, vendoraddress } = vendorItems[0];
                    const poAmount = calculatePoAmount(vendorItems);
                    const poNumber = await CommonUtility.generatePrefixNumber({
                        typeId: prefixType.id,
                        branchId: body.branchId,
                        clientId: body.clientId,
                        companyId: body.companyId,
                        tx,
                    });

                    const poData = {
                        ...body,
                        poNumber,
                        vendorId,
                        vendorCode,
                        vendoraddress,
                        poAmount,
                        PODetails: mapPoDetailsCreate(vendorItems, createdStatus.id),
                    };

                    const createdPO = await poRepository.createPo(tx, poData);

                    for (const item of vendorItems) {
                        await poRepository.updateRfqDetailVendor(tx, body.rfqId, item.itemId, vendorId);
                    }

                    createdPOs.push(createdPO);
                }

                return {
                    message: "RFQ based vendor-wise Purchase Orders created successfully",
                    data: createdPOs,
                };
            }

            body.poAmount = calculatePoAmount(body.PODetails);

            body.poNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            if (Array.isArray(body.PODetails)) {
                body.PODetails = mapPoDetailsCreate(body.PODetails, createdStatus.id);
            }

            const createdPurchaseOrder = await poRepository.createPo(tx, body);

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "PO",
                    documentDate: new Date(),
                    amount: body.poAmount || 0,
                    documentId: createdPurchaseOrder.id,
                    clientId: body.clientId,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId,
                    tx,
                });
            }

            return {
                message: "Purchase Order added successfully",
                data: createdPurchaseOrder,
                approvalLevels: approvalFlow,
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Po", "addPo");
    }
};

poService.updatePo = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const poData = await poRepository.findPoById(tx, id);
            if (!poData) {
                throw AppError.notFound("Purchase Order not found");
            }

            const finalStatus = await CommonUtility.getFinalStatusId(
                tx,
                poData.statusId,
                body.submit,
                body.statusId,
                { allowedUpdateInApproval: true, codeType: "POStatus" },
            );

            if (finalStatus && finalStatus !== poData.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "PO",
                    currentStatus: poData.statusId,
                    nextStatus: finalStatus,
                    clientId: poData.clientId,
                    companyId: body.companyId || poData.companyId,
                    tx,
                });
            }

            if (Array.isArray(body.PODetails)) {
                body.PODetails = mapPoDetailsUpdate(body.PODetails);
            }

            const updatePurchaseOrder = await poRepository.updatePo(tx, id, { ...body, statusId: finalStatus });

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: "PO",
                    documentDate: new Date(),
                    amount: body.poAmount || 0,
                    documentId: id,
                    clientId: updatePurchaseOrder.clientId,
                    createdById: updatePurchaseOrder.createdById,
                    createdByRole: updatePurchaseOrder.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId || updatePurchaseOrder.branchId,
                    tx,
                });
            }

            return {
                message: "Purchase Order updated successfully",
                data: updatePurchaseOrder,
                approvalLevels: approvalFlow,
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Po", "updatePo");
    }
};

module.exports = poService;

