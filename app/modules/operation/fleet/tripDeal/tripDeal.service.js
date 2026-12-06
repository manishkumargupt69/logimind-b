const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const tripDealRepository = require("./tripDeal.repository");
const {
    mapDealCharges,
    mapDealDeductions,
    mapDealBankFields,
    mapDealPaymentDetails,
} = require("./tripDeal.mapper");

const TABLE_NAME = "FLT_Trip_Deal_Header";
const DOCUMENT_TYPE = "TripDeal";
const STATUS_CODE_TYPE = "TripDealStatus";

async function resolveStatus(tx, codeValue) {
    const status = await tripDealRepository.findGeneralCode(tx, STATUS_CODE_TYPE, codeValue);
    if (!status) {
        throw AppError.notFound(`${STATUS_CODE_TYPE} "${codeValue}" status not found`);
    }
    return status;
}

async function validateReferences(tx, { tripId, charges, deductions, bankAccountId, clientId, companyId }) {
    if (tripId) {
        const trip = await tripDealRepository.findTripById(tx, { tripId, clientId, companyId });
        if (!trip) {
            throw AppError.notFound("Trip not found");
        }
    }

    if (Array.isArray(charges) && charges.length > 0) {
        const uniqueItemIds = [...new Set(charges.map((c) => c.itemId))];
        const foundItems = await tripDealRepository.findItemsByIds(tx, uniqueItemIds);
        if (foundItems.length !== uniqueItemIds.length) {
            throw AppError.notFound("One or more charge items not found");
        }
    }

    if (Array.isArray(deductions) && deductions.length > 0) {
        const uniqueSlaIds = [...new Set(deductions.map((d) => d.slaMasterId))];
        const foundSlas = await tripDealRepository.findSlaMastersByIds(tx, uniqueSlaIds);
        if (foundSlas.length !== uniqueSlaIds.length) {
            throw AppError.notFound("One or more SLA deduction masters not found");
        }
    }

    if (bankAccountId) {
        const vendorBank = await tripDealRepository.findVendorBankById(tx, bankAccountId);
        if (!vendorBank) {
            throw AppError.notFound("Vendor bank account not found");
        }
    }
}

/**
 * Builds an update object for scalar deal fields present on the request body.
 */
function buildScalarUpdateData(body) {
    const scalarData = {};

    if (body.tripId !== undefined) scalarData.tripId = body.tripId;
    if (body.voucherDate !== undefined) scalarData.voucherDate = new Date(body.voucherDate);
    if (body.dueDate !== undefined) {
        scalarData.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    }

    const numericFields = [
        "freight",
        "totalCharges",
        "totalDeduction",
        "totalDealAmount",
        "tdsPercentage",
        "tdsAmount",
        "finalDealAmount",
    ];
    for (const field of numericFields) {
        if (body[field] !== undefined) {
            scalarData[field] = Number(body[field]);
        }
    }

    if (body.remarks !== undefined) scalarData.remarks = body.remarks;
    if (body.bankDetails !== undefined) {
        Object.assign(scalarData, mapDealBankFields(body.bankDetails));
    }

    return scalarData;
}

const tripDealService = {
    /**
     * Creates a trip deal as Draft (`submit: false`) or Submitted (`submit: true`),
     * triggering the approval workflow on submission.
     */
    async addTripDeal(body, lang = "en") {
        try {
            const {
                tripId,
                voucherDate,
                dueDate = null,
                freight,
                totalCharges,
                totalDeduction,
                totalDealAmount,
                tdsPercentage,
                tdsAmount,
                finalDealAmount,
                remarks = null,
                charges = [],
                deductions = [],
                bankDetails,
                submit = false,
                clientId,
                companyId,
                branchId,
                createdBy,
                createdById,
                createdByRole,
            } = body;

            const result = await prisma.$transaction(async (tx) => {
                const prefixType = await tripDealRepository.findGeneralCode(tx, "DocumentType", DOCUMENT_TYPE);
                if (!prefixType) {
                    throw AppError.notFound(`Prefix type for ${DOCUMENT_TYPE} not found`);
                }

                await validateReferences(tx, {
                    tripId,
                    charges,
                    deductions,
                    bankAccountId: bankDetails?.bankAccountId,
                    clientId,
                    companyId,
                });

                const duplicateDeal = await tripDealRepository.findActiveDealByTripId(tx, { tripId });
                if (duplicateDeal) {
                    throw AppError.badRequest(
                        `Trip deal (${duplicateDeal.dealNumber}) already exists for this trip`
                    );
                }

                const draftStatus = await resolveStatus(tx, "Draft");
                let targetStatusId = draftStatus.id;

                if (submit) {
                    const submittedStatus = await resolveStatus(tx, "Submitted");
                    targetStatusId = submittedStatus.id;
                    await statusHandlerService.validateNextStatusTransition({
                        documentType: DOCUMENT_TYPE,
                        currentStatus: draftStatus.id,
                        nextStatus: targetStatusId,
                        clientId,
                        companyId,
                        tx,
                    });
                }

                const dealNumber = await CommonUtility.generatePrefixNumber({
                    typeId: prefixType.id,
                    branchId,
                    clientId,
                    companyId,
                    tx,
                });

                const mappedCharges = mapDealCharges(charges);
                const mappedDeductions = mapDealDeductions(deductions);
                const bankFields = mapDealBankFields(bankDetails);

                const createdDeal = await tripDealRepository.createDeal(tx, {
                    dealNumber,
                    voucherDate: new Date(voucherDate),
                    dueDate: dueDate ? new Date(dueDate) : null,
                    tripId,
                    freight: Number(freight),
                    totalCharges: Number(totalCharges),
                    totalDeduction: Number(totalDeduction),
                    totalDealAmount: Number(totalDealAmount),
                    tdsPercentage: Number(tdsPercentage),
                    tdsAmount: Number(tdsAmount),
                    finalDealAmount: Number(finalDealAmount),
                    remarks,
                    ...bankFields,
                    statusId: targetStatusId,
                    submit,
                    clientId,
                    companyId,
                    branchId,
                    createdBy,
                    createdById,
                    createdByRole,
                    charges: mappedCharges.length ? { create: mappedCharges } : undefined,
                    deductions: mappedDeductions.length ? { create: mappedDeductions } : undefined,
                });

                if (submit) {
                    await CommonUtility.generateApprovalFlow({
                        documentTypeName: DOCUMENT_TYPE,
                        documentDate: createdDeal.voucherDate,
                        amount: createdDeal.finalDealAmount,
                        documentId: createdDeal.id,
                        clientId,
                        createdById,
                        createdByRole,
                        companyId,
                        branchId,
                        tx,
                    });
                }

                return createdDeal;
            });

            return {
                message: submit ? "Trip deal submitted successfully" : "Trip deal saved as draft successfully",
                data: result,
            };
        } catch (error) {
            commonErrorHandler(error, TABLE_NAME, "AddTripDeal", lang);
        }
    },

    /**
     * Updates a trip deal and optionally transitions/submits it into the approval workflow.
     */
    async updateTripDeal(id, body, lang = "en") {
        try {
            const {
                submit = false,
                statusId,
                charges,
                deductions,
                clientId,
                companyId,
                branchId,
                updateBy,
                updatedById,
                updatedByRole,
            } = body;

            const result = await prisma.$transaction(async (tx) => {
                const existing = await tripDealRepository.findDealById(tx, {
                    id,
                    clientId,
                    companyId,
                });
                if (!existing) {
                    throw AppError.notFound("Trip deal not found");
                }

                await validateReferences(tx, {
                    tripId: body.tripId,
                    charges,
                    deductions,
                    bankAccountId: body.bankDetails?.bankAccountId,
                    clientId,
                    companyId,
                });

                if (body.tripId && body.tripId !== existing.tripId) {
                    const duplicateDeal = await tripDealRepository.findActiveDealByTripId(tx, {
                        tripId: body.tripId,
                        excludeId: id,
                    });
                    if (duplicateDeal) {
                        throw AppError.badRequest(
                            `Trip deal (${duplicateDeal.dealNumber}) already exists for this trip`
                        );
                    }
                }

                const finalStatusId = await CommonUtility.getFinalStatusId(
                    tx,
                    existing.statusId,
                    submit,
                    statusId,
                    {
                        allowedUpdateInApproval: true,
                        codeType: STATUS_CODE_TYPE,
                    }
                );

                await statusHandlerService.validateNextStatusTransition({
                    documentType: DOCUMENT_TYPE,
                    currentStatus: existing.statusId,
                    nextStatus: finalStatusId,
                    clientId,
                    companyId,
                    tx,
                });

                const submittedStatus = await resolveStatus(tx, "Submitted");
                const effectiveBranchId = existing.branchId || branchId;

                const updatePayload = {
                    ...buildScalarUpdateData(body),
                    statusId: finalStatusId,
                    submit: submit || finalStatusId === submittedStatus.id,
                    updateBy,
                    updateAt: new Date(),
                };

                if (charges !== undefined) {
                    const mappedCharges = mapDealCharges(charges);
                    updatePayload.charges = {
                        deleteMany: {},
                        ...(mappedCharges.length ? { create: mappedCharges } : {}),
                    };
                }

                if (deductions !== undefined) {
                    const mappedDeductions = mapDealDeductions(deductions);
                    updatePayload.deductions = {
                        deleteMany: {},
                        ...(mappedDeductions.length ? { create: mappedDeductions } : {}),
                    };
                }

                const updatedDeal = await tripDealRepository.updateDeal(tx, id, updatePayload);

                if (finalStatusId === submittedStatus.id) {
                    await CommonUtility.generateApprovalFlow({
                        documentTypeName: DOCUMENT_TYPE,
                        documentDate: updatedDeal.voucherDate,
                        amount: updatedDeal.finalDealAmount,
                        documentId: updatedDeal.id,
                        clientId,
                        createdById: updatedById,
                        createdByRole: updatedByRole,
                        companyId,
                        branchId: effectiveBranchId,
                        tx,
                    });
                }

                return updatedDeal;
            });

            return {
                message: submit ? "Trip deal updated and submitted successfully" : "Trip deal updated successfully",
                data: result,
            };
        } catch (error) {
            commonErrorHandler(error, TABLE_NAME, "UpdateTripDeal", lang);
        }
    },

    /**
     * Records a multi-line payment against an approved trip deal and updates paidAmount and balanceAmount.
     */
    async addTripDealPayment(body, lang = "en") {
        try {
            const {
                dealId,
                dealNumber,
                paymentDate,
                totalPaidAmount,
                payments,
                remark = null,
                clientId,
                companyId,
                branchId,
                createdBy,
                createdById,
                createdByRole,
            } = body;

            const result = await prisma.$transaction(async (tx) => {
                const deal = await tripDealRepository.findDealById(tx, {
                    id: dealId,
                    clientId,
                    companyId,
                });
                if (!deal) {
                    throw AppError.notFound("Trip deal not found");
                }

                if (deal.dealNumber !== String(dealNumber).trim()) {
                    throw AppError.badRequest("dealNumber does not match trip deal");
                }

                if (deal.status?.codeValue !== "Approved") {
                    throw AppError.unprocessable("Only Approved trip deals can be paid");
                }

                const approvedAmount = Number(deal.approvedAmount || 0);
                const alreadyPaid = Number(deal.paidAmount || 0);
                const remainingBalance = parseFloat(Math.max(0, approvedAmount - alreadyPaid).toFixed(2));

                if (approvedAmount <= 0 || remainingBalance <= 0) {
                    throw AppError.unprocessable("No remaining balance to pay for this trip deal");
                }

                const payTotal = Number(totalPaidAmount);
                if (payTotal > remainingBalance + 0.01) {
                    throw AppError.badRequest(
                        `totalPaidAmount (${payTotal}) exceeds remaining deal balance (${remainingBalance})`
                    );
                }

                const uniqueBankAccountIds = [...new Set(payments.map((p) => p.bankAccountId).filter(Boolean))];
                if (uniqueBankAccountIds.length > 0) {
                    const foundBanks = await tripDealRepository.findVendorBanksByIds(tx, uniqueBankAccountIds);
                    if (foundBanks.length !== uniqueBankAccountIds.length) {
                        throw AppError.notFound("One or more bank accounts not found");
                    }
                }

                const newPaidAmount = parseFloat((alreadyPaid + payTotal).toFixed(2));
                const newBalanceAmount = parseFloat(Math.max(0, approvedAmount - newPaidAmount).toFixed(2));

                const createdPayment = await tripDealRepository.createDealPayment(tx, {
                    dealId: deal.id,
                    dealNumber: deal.dealNumber,
                    paymentDate: new Date(paymentDate),
                    totalPaidAmount: payTotal,
                    remark,
                    clientId,
                    companyId,
                    branchId: deal.branchId || branchId,
                    createdBy,
                    createdById,
                    createdByRole,
                    payments: {
                        create: mapDealPaymentDetails(payments),
                    },
                });

                const updatedDeal = await tripDealRepository.updateDealBalances(tx, deal.id, {
                    paidAmount: newPaidAmount,
                    balanceAmount: newBalanceAmount,
                    updateBy: createdBy,
                    updateAt: new Date(),
                });

                return {
                    ...createdPayment,
                    deal: {
                        id: updatedDeal.id,
                        dealNumber: updatedDeal.dealNumber,
                        approvedAmount: updatedDeal.approvedAmount,
                        paidAmount: updatedDeal.paidAmount,
                        balanceAmount: updatedDeal.balanceAmount,
                    },
                };
            });

            return {
                message: "Trip deal payment recorded successfully",
                data: result,
            };
        } catch (error) {
            commonErrorHandler(error, "FLT_Trip_Deal_Payment", "AddTripDealPayment", lang);
        }
    },
};

module.exports = tripDealService;

