const rfqService = {};
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const prisma = require("../../../../shared/prisma/prisma");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const rfqRepository = require("./rfq.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const {
    mapRfqItems,
    mapBidSuppliers,
    mapRfqSuppliers,
    mapPrRfqLinks,
    mapSupplierResponses,
} = require("./rfq.mapper");

async function createOrReplaceBid(tx, rfqId, rfqNumber, body, suppliers, bidStatusId) {
    const existingRfq = await rfqRepository.findRfqById(tx, rfqId);

    if (existingRfq?.bidId) {
        await rfqRepository.deleteBidSuppliers(tx, existingRfq.bidId);
        await rfqRepository.deleteBidHeader(tx, existingRfq.bidId);
    }

    const bidNumber = await CommonUtility.generateBidNumber(tx, "BID", body.branchId, body.clientId, body.companyId);
    const rfqBid = await rfqRepository.createBidHeader(tx, {
        bidNumber,
        bidType: "GOODS_AND_SERVICES",
        askingPrice: 0,
        statusId: bidStatusId,
        rfqNumber,
        lastResponseDate: body.lastResponseDate || null,
        clientId: body.clientId,
        companyId: body.companyId,
        latitude: body.latitude ?? null,
        longitude: body.longitude ?? null,
        source: body.source || "WEB",
    });

    await rfqRepository.createBidSuppliers(tx, mapBidSuppliers(rfqBid.id, suppliers, bidStatusId));
    await rfqRepository.updateRfq(tx, rfqId, { bidId: rfqBid.id });

    return rfqBid;
}

async function recalculateItemRanking(tx, rfqId, itemId) {
    const responses = await rfqRepository.findResponsesForRanking(tx, rfqId, itemId);

    if (responses.length === 0) {
        return;
    }

    let rank = 1;
    let prevPrice = null;

    for (let i = 0; i < responses.length; i++) {
        if (prevPrice !== null && responses[i].price > prevPrice) {
            rank = i + 1;
        }

        await rfqRepository.updateSupplierResponseRanking(tx, responses[i].id, {
            scoreRanking: rank,
            ranking: `L${rank}`,
        });

        prevPrice = responses[i].price;
    }
}

rfqService.addRfq = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const prIds = body.prIds;
            delete body.prIds;

            const rfqSuppliers = body.rfqSupplier || [];
            delete body.rfqSupplier;

            const rfqCreatedStatus = await rfqRepository.findStatus(tx, "PRStatus", "RFQ Created");
            if (!rfqCreatedStatus) throw AppError.notFound("RFQ Created status not found");

            const bidStatus = await rfqRepository.findStatus(tx, "BIDStatus", "Created");
            if (!bidStatus) throw AppError.notFound("Bid Created status not found");

            const partialRfqStatus = await rfqRepository.findStatus(tx, "PRStatus", "Partially RFQ Created");
            if (!partialRfqStatus) throw AppError.notFound("Required PR statuses not found");

            const prefixType = await rfqRepository.findPrefixType(tx);
            if (!prefixType) throw AppError.notFound("Prefix type for RFQ not found");

            body.rfqNumber = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            if (prIds && prIds.length > 0) {
                body.rfqDate = new Date();
                body.submit = true;

                const prData = await rfqRepository.findPrById(tx, prIds[0]);
                if (!prData) throw AppError.notFound("PR not found");
                body.deliveryLocationId = prData.requiredBranchId;
            }
 
            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "RFQ",
                    currentStatus: "Draft",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });

                const submittedStatus = await rfqRepository.findStatus(tx, "RFQStatus", "Submitted");
                if (!submittedStatus) throw AppError.notFound("Submitted status not found");
                body.statusId = submittedStatus.id;
            } else {
                const draftStatus = await rfqRepository.findStatus(tx, "RFQStatus", "Draft");
                if (!draftStatus) throw AppError.notFound("Draft status not found");
                body.statusId = draftStatus.id;
            }

            if (Array.isArray(body.rfqItem)) {
                body.rfqItem = mapRfqItems(body.rfqItem);
            }

            const createdRfq = await rfqRepository.createRfq(tx, body);

            if (rfqSuppliers.length > 0) {
                await rfqRepository.createRfqSuppliers(tx, mapRfqSuppliers(createdRfq.id, rfqSuppliers));
                await createOrReplaceBid(tx, createdRfq.id, createdRfq.rfqNumber, body, rfqSuppliers, bidStatus.id);
            }

            if (prIds && prIds.length > 0) {
                if (Array.isArray(body.rfqItem?.create) && body.rfqItem.create.length > 0) {
                    for (const item of body.rfqItem.create) {
                        await rfqRepository.updatePrDetailsStatus(tx, prIds, item.itemId, rfqCreatedStatus.id);
                    }
                }

                await rfqRepository.createPrRfqLinks(tx, mapPrRfqLinks(prIds, createdRfq.id));

                for (const prId of prIds) {
                    const totalLines = await rfqRepository.countPrDetails(tx, prId);
                    const rfqCreatedLines = await rfqRepository.countPrDetailsByStatus(tx, prId, rfqCreatedStatus.id);

                    let prStatusId = null;
                    if (rfqCreatedLines === totalLines && totalLines > 0) {
                        prStatusId = rfqCreatedStatus.id;
                    } else if (rfqCreatedLines > 0) {
                        prStatusId = partialRfqStatus.id;
                    }

                    if (prStatusId) {
                        await rfqRepository.updatePrHeader(tx, prId, prStatusId);
                    }
                }
            }

            return {
                message: "RFQ added successfully",
                data: createdRfq,
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Rfq", "addRfq");
    }
};

rfqService.updateRfq = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            if (!body.rfqDate) throw AppError.badRequest("RFQ Date is required");

            const rfq = await rfqRepository.findRfqById(tx, id);
            if (!rfq) throw AppError.notFound("RFQ not found");

            const bidStatus = await rfqRepository.findStatus(tx, "BIDStatus", "Created");
            if (!bidStatus) throw AppError.notFound("Bid Created status not found");

            const rfqSuppliers = body.rfqSupplier || [];
            delete body.rfqSupplier;

            const finalStatus = await CommonUtility.getFinalStatusId(
                tx,
                rfq.statusId,
                body.submit,
                body.statusId,
            );

            if (finalStatus && finalStatus !== rfq.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "RFQ",
                    currentStatus: rfq.statusId,
                    nextStatus: finalStatus,
                    clientId: rfq.clientId,
                    companyId: body.companyId || rfq.companyId,
                    tx,
                });
            }

            if (Array.isArray(body.rfqItem)) {
                body.rfqItem = {
                    deleteMany: {},
                    ...mapRfqItems(body.rfqItem),
                };
            }

            const updatedRfq = await rfqRepository.updateRfq(tx, id, { ...body, statusId: finalStatus });

            if (rfqSuppliers.length > 0) {
                await rfqRepository.deleteRfqSuppliers(tx, id);
                await rfqRepository.createRfqSuppliers(tx, mapRfqSuppliers(id, rfqSuppliers));
                await createOrReplaceBid(tx, id, updatedRfq.rfqNumber, body, rfqSuppliers, bidStatus.id);
            }

            return {
                message: "RFQ updated successfully",
                data: updatedRfq,
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Rfq", "updateRfq");
    }
};

rfqService.sendVendorRfq = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {
            if (!Array.isArray(body.vendorIds) || body.vendorIds.length === 0) {
                throw AppError.badRequest("Please provide at least one vendor ID to send RFQ.");
            }

            const rfq = await rfqRepository.findRfqWithSuppliers(tx, id);
            if (!rfq) {
                throw AppError.notFound(`RFQ with id ${id} not found`);
            }

            const sentStatus = await rfqRepository.findStatusByCodeValue(tx, "Sent");
            const updatedSuppliers = [];

            for (const vendorId of body.vendorIds) {
                const supplier = rfq.rfqSupplier.find((item) => item.vendorId === vendorId);
                if (supplier) {
                    const updated = await rfqRepository.updateRfqSupplier(tx, supplier.id, {
                        rfqSentDate: new Date(),
                        statusId: sentStatus ? sentStatus.id : supplier.statusId,
                    });
                    updatedSuppliers.push(updated);
                }
            }

            const updatedRfq = await rfqRepository.findRfqWithSuppliers(tx, id);

            return {
                message: "RFQ sent successfully to selected vendors",
                data: {
                    rfqId: updatedRfq.id,
                    sentVendors: updatedSuppliers,
                },
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Rfq", "sendVendorRfq");
    }
};

rfqService.updateVendorResponse = async (body, rfqId) => {
    try {
        if (!body.vendorId) {
            throw AppError.badRequest("Vendor ID is required.");
        }

        return await prisma.$transaction(async (tx) => {
            const rfq = await rfqRepository.findRfqWithSuppliers(tx, rfqId);
            if (!rfq) {
                throw AppError.notFound(`RFQ with id ${rfqId} not found`);
            }

            const supplier = rfq.rfqSupplier.find((item) => item.vendorId === body.vendorId);
            if (!supplier) {
                throw AppError.notFound(`Supplier with vendorId ${body.vendorId} not found in this RFQ`);
            }

            const respondedStatus = await rfqRepository.findStatusByCodeValue(tx, "Quotation Received");
            if (!respondedStatus) {
                throw AppError.notFound('Status with codeValue "Quotation Received" not found');
            }

            if (rfq.statusId !== respondedStatus.id) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "RFQ",
                    currentStatus: rfq.statusId,
                    nextStatus: respondedStatus.id,
                    clientId: rfq.clientId,
                    companyId: rfq.companyId,
                    tx,
                });
            }

            const updatedSupplier = await rfqRepository.updateRfqSupplier(tx, supplier.id, {
                interested: body.interested || false,
                remark: body.remark || "No Remark",
            });

            if (!body.interested) {
                await rfqRepository.deleteSupplierResponses(tx, supplier.id);
            }

            if (Array.isArray(body.responseParty) && body.responseParty.length > 0) {
                await rfqRepository.deleteSupplierResponses(tx, supplier.id);
                await rfqRepository.createSupplierResponses(tx, mapSupplierResponses(supplier.id, body));

                for (const response of body.responseParty) {
                    await recalculateItemRanking(tx, rfqId, response.itemId);
                }
            }

            await rfqRepository.updateRfq(tx, rfqId, { statusId: respondedStatus.id });

            return {
                message: "Vendor interest and response recorded successfully",
                data: {
                    rfqId: rfq.id,
                    vendorId: body.vendorId,
                    supplier: updatedSupplier,
                },
            };
        });
    } catch (err) {
        throw commonHandler(err, "Procurement_Rfq", "updateVendorResponse");
    }
};

module.exports = rfqService;

