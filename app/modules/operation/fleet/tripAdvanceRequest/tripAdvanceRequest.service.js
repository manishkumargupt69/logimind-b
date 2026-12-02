const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const { generateOtp } = require("../../../../shared/auth/authSecurity");
const sms = require("../../../../shared/integrations/sms");
const whatsapp = require("../../../../shared/integrations/whatsApp");
const bulkUploadService = require("../../../upload/bulkUpload/bulkUpload.service");
const { persistBulkUploadProgress } = bulkUploadService;
const bulkconfig = require("../../../upload/bulkUpload/bulkUploadMasterConfig");
const tripAdvanceRequestRepository = require("./tripAdvanceRequest.repository");
const { buildHappayRow, buildHsdRow } = require("./tripAdvanceRequest.mapper");
const { validateCreatePayload, validateCancelPayload, validateDisbursePayload } = require("./tripAdvanceRequest.validator");
const { readExcelFile } = require("../../../../shared/reporting/excelService");

// Advance purposes that behave like fuel advances — need fuel vendor, rate, source, and litres.
const FUEL_ADVANCE_SUB_TYPES = ["HSD", "Bio Fuel", "CNG"];

function renameFilesWithMeta(files, documentsMeta) {
    if (!Array.isArray(files) || !files.length) return files;
    return files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) return file;
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });
}

function validateAdvanceRequest(advanceRequest) {
    if (!advanceRequest) {
        return "Advance request not found";
    }

    if (advanceRequest.status?.codeValue === "Cancelled") {
        return "Cannot disburse — request has been cancelled";
    }

    if (advanceRequest.status?.codeValue === "Disbursed") {
        return "Cannot disburse — request is already fully disbursed";
    }

    return null;
}

// ─── OTP Sender (outside transaction) ────────────────────────────────────────
async function sendOtpIfNeeded({ shouldSendOtp, mobile, otp }) {
    if (!shouldSendOtp || !mobile || !otp) return;

    await Promise.allSettled([
        sms.sendSms(mobile, otp),
        whatsapp.sendWhatsAppMtalkOtp(mobile, otp),
    ]);
}

async function getFuelInformation(tx, { fuelVendorId, fuelTypeId = null, clientId, companyId }) {
    if (!fuelVendorId) throw AppError.badRequest("fuelVendorId is required for HSD advance");

    const fuelVendor = await tripAdvanceRequestRepository.findFuelVendor(tx, { fuelVendorId, clientId, companyId });
    if (!fuelVendor) throw AppError.notFound("Credit pump / fuel company not found");

    const fuelType = fuelTypeId
        ? await tripAdvanceRequestRepository.findGeneralCodeById(tx, fuelTypeId)
        : await tripAdvanceRequestRepository.findDefaultDieselFuelType(tx);
    if (!fuelType) throw AppError.notFound("HSD/Diesel fuel type not configured in General Codes");

    const rate = await tripAdvanceRequestRepository.findLatestFuelRate(tx, {
        fuelCompanyId: fuelVendor.id,
        clientId,
        companyId,
    });

     if (!rate) {
        throw AppError.notFound("Latest diesel daily rate not found for this vendor/fuel type");
    }

    return { fuelVendor, rate, fuelType, cityId: rate.cityId };
}

// ─── HSD RESOLVER ─────────────────────────────────────────────────────────────
async function resolveHsdFields(tx, { fuelVendorId, fuelTypeId, hsdSourceId, hsdLtr, clientId, companyId }) {
    const hsdSource = await tripAdvanceRequestRepository.findGeneralCodeById(tx, hsdSourceId);
    if (!hsdSource) throw AppError.notFound("HSD source not found");

    const hsdSourceCode     = String(hsdSource.codeValue || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "");
    const fuelInfo          = await getFuelInformation(tx, { fuelVendorId, fuelTypeId, clientId, companyId });
    const advanceAmount     = parseFloat((hsdLtr * fuelInfo.rate.ratePerLitre).toFixed(2));
    const shouldGenerateOtp = hsdSourceCode.includes("PUMP") || hsdSourceCode.includes("CREDIT") || hsdSourceCode.includes("OTP");

    return {
        hsdSourceId:     hsdSource.id,
        fuelVendorId:    fuelInfo.fuelVendor.id,
        fuelCityId:      fuelInfo.cityId,
        fuelTypeId:      fuelInfo.fuelType.id,
        hsdRatePerLitre: fuelInfo.rate.ratePerLitre,
        advanceAmount,
        shouldGenerateOtp,
    };
}

// ─── BUDGET ASSIGNMENT UPDATE ON SUBMIT ───────────────────────────────────────
async function updateBudgetAssignmentOnSubmit(tx, { tripId, clientId, companyId, isHsd, isOther, hsdLtr, advanceAmount, budgetAssignment }) {
    if (!tripId) return;

    if (isHsd) {
        await tx.FLT_Trip_Budget_Assignment.updateMany({
            where: { tripId, clientId, companyId },
            data: {
                advReqHSD:       { increment: hsdLtr || 0 },
                advReqHSDAmount: { increment: advanceAmount || 0 },
            },
        });
    } else if (isOther) {
        await tx.FLT_Trip_Budget_Assignment.updateMany({
            where: { tripId, clientId, companyId },
            data: { advReqOtherAmount: { increment: advanceAmount || 0 } },
        });
    } else {
        await tx.FLT_Trip_Budget_Assignment.updateMany({
            where: { tripId, clientId, companyId },
            data: { advReqAmount: { increment: advanceAmount || 0 } },
        });
    }
}

// ─── RESOLVE POST-SUBMIT STATUS ───────────────────────────────────────────────
async function resolvePostSubmitStatus(tx, { documentId, isHsd, isOther, advanceAmount, advancePurposeRecord, budgetAssignment, clientId, companyId, branchId, createdById, createdByRole }) {
    let shouldGenerateApproval = false;

    if (advancePurposeRecord?.budgeted) {
        if (isHsd) {
            const budgetedHSD = budgetAssignment?.budgetedHSD || 0;
            shouldGenerateApproval = budgetedHSD > 0 && (budgetAssignment?.advReqHSD || 0) > budgetedHSD;
        } else if (isOther) {
        const budgetedOther = budgetAssignment?.otherBudgetedCash || 0;
        shouldGenerateApproval = budgetedOther > 0 && (budgetAssignment?.advReqOtherAmount || 0) > budgetedOther;
        }
        else {
            const budgetAmount = budgetAssignment?.budgetAmount || 0;
            shouldGenerateApproval = budgetAmount > 0 && (budgetAssignment?.advReqAmount || 0) > budgetAmount;
        }
    } else {
        const limit = advancePurposeRecord?.perDayApproveLimit || 0;
        shouldGenerateApproval = limit > 0 && advanceAmount > limit;
    }

    if (shouldGenerateApproval) {
        await CommonUtility.generateApprovalFlow({
            documentTypeName: "Trip Advance Request",
            documentDate:     new Date(),
            amount:           advanceAmount,
            documentId,
            clientId,
            createdById,
            createdByRole,
            companyId,
            branchId,
            tx,
        });
        const pendingStatus = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Pending");
        if (!pendingStatus) throw AppError.notFound("Status 'Pending' not configured in GeneralCode");
        return pendingStatus.id;
    }

    const approvedStatus = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Approved");
    if(!approvedStatus) throw AppError.notFound("Status 'Approved' not configured in GeneralCode");
    return approvedStatus.id;
}

async function resolveAdvanceTypeAndPurpose(tx, { advanceTypeId, advancePurposeId, clientId }) {
    const advanceTypeRecord = await tripAdvanceRequestRepository.findAdvanceType(tx, {
        advanceTypeId,
        clientId,
    });
    if (!advanceTypeRecord) throw AppError.notFound("Advance type not found");

    const advancePurposeRecord = await tripAdvanceRequestRepository.findAdvancePurpose(tx, {
        advancePurposeId,
        clientId,
    });
    if (!advancePurposeRecord) throw AppError.notFound("Advance purpose not found");

    return { advanceTypeRecord, advancePurposeRecord };
}

// ─── CREATE ───────────────────────────────────────────────────────────────────
async function createTripAdvanceRequest(body, documentsMeta = [], files = []) {
    validateCreatePayload(body);

    // Upload files BEFORE the transaction to avoid ENOENT on Prisma retry
    const documentData = documentsMeta.length && files.length
        ? await CommonUtility.uploadDocuments(
            documentsMeta,
            renameFilesWithMeta(files, documentsMeta),
            { clientId: body.clientId, companyId: body.companyId, createdBy: body.createdBy, createdById: body.createdById, createdByRole: body.createdByRole },
            "TripAdvanceRequest"
        )
        : null;
    const attachmentsCreate = documentData?.attachments?.create?.length ? documentData : {};

    let otpToSend = null;

    try {
        const result = await prisma.$transaction(async (tx) => {
            // ── Resolve advance type and purpose ──────────────────────────────          
        const { advanceTypeRecord, advancePurposeRecord } = await resolveAdvanceTypeAndPurpose(tx, {
             advanceTypeId:     body.advanceTypeId,
             advancePurposeId:  body.advancePurposeId,
             clientId:          body.clientId,
             });

            const isHsd = String(advanceTypeRecord.advanceType?.codeValue || "") === "Fuel"
                       && FUEL_ADVANCE_SUB_TYPES.includes(String(advancePurposeRecord.subAdvType || ""));
             
            const isOther = String(advanceTypeRecord.advanceType?.codeValue || "") === "Other";          

            // only 1 pending request for same vehicle , additional request only after first is disbursed
            const blockingRequest = await tx.FLT_Trip_Advance_Request.findFirst({
                where:{
                    vehicleId: body.vehicleId,
                    advancePurposeId: body.advancePurposeId, 
                    clientId: body.clientId,
                    companyId: body.companyId,
                    status : {codeValue:{notIn:["Rejected", "Disbursed", "Cancelled"]}},
                },
                select:{id:true, advanceRequestNo: true, status:{select:{codeValue:true}}},
            });
            if(blockingRequest){
                throw AppError.badRequest(`Cannot create a new advance request — vehicle already has an active request (${blockingRequest.advanceRequestNo}, status: ${blockingRequest.status?.codeValue}). A new request can only be raised after that one is Disbursed.`);
            }
                   

            // ── Generate prefix number ────────────────────────────────────────
            const prefixType = await tripAdvanceRequestRepository.findPrefixType(tx);
            if (!prefixType) throw AppError.notFound("Prefix type for Trip Advance Request not found");

            const requestNo = await CommonUtility.generatePrefixNumber({
                typeId:    prefixType.id,
                branchId:  body.branchId,
                clientId:  body.clientId,
                companyId: body.companyId,
                tx,
            });

            // ── Resolve status (always Draft on create) ───────────────────────
            const draftStatus = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Draft");
            if (!draftStatus) throw AppError.notFound("Status 'Draft' not configured in GeneralCode");

            // ── Resolve HSD-specific fields if applicable ─────────────────────
            let hsdComputed       = {};
            let shouldGenerateOtp = false;
            let otp               = null;

            if (isHsd) {
                if (!body.hsdSourceId) throw AppError.badRequest("hsdSourceId is required for HSD advance");
                if (!(body.hsdLtr > 0)) throw AppError.badRequest("hsdLtr is required and must be > 0 for HSD advance");

                const resolved    = await resolveHsdFields(tx, {
                    fuelVendorId: body.fuelVendorId,
                    fuelTypeId:   body.fuelTypeId,
                    hsdSourceId:  body.hsdSourceId,
                    hsdLtr:       body.hsdLtr,
                    clientId:     body.clientId,
                    companyId:    body.companyId,
                });
                const { shouldGenerateOtp: _otp, ...hsdFields } = resolved;
                hsdComputed       = hsdFields;
                shouldGenerateOtp = resolved.shouldGenerateOtp;
                otp               = shouldGenerateOtp ? generateOtp() : null;
            }

            // updating the Other(Advance Type) as well.
            let advanceAmount;
            if (isHsd) {
                advanceAmount = hsdComputed.advanceAmount;
                } else if (isOther) {
                advanceAmount = body.otherCashAdvance || 0;
                } else {
                advanceAmount = body.advanceAmount || 0;
                }

            // ── Fetch budget assignment (only needed on submit) ───────────────
            const budgetAssignment = body.submit ? await tx.FLT_Trip_Budget_Assignment.findFirst({
                where:  { tripId: body.tripId, clientId: body.clientId, companyId: body.companyId },
                select: { budgetedAdvCash: true, budgetedHSD: true, advReqAmount: true, advReqHSDAmount: true, otherBudgetedCash: true, advReqOtherAmount: true },            }) : null;

            // ── Create the record ─────────────────────────────────────────────
            const created = await tripAdvanceRequestRepository.createTripAdvanceRequest(tx, {
                ...body,
                ...attachmentsCreate,
                ...hsdComputed,
                advanceAmount,
                disburseAmount:   0,
                balanceAmount:    advanceAmount,
                balanceLitre:     isHsd ? (body.hsdLtr ||0):0,
                advanceRequestNo: requestNo,
                requestDate:      new Date(),
                statusId:         draftStatus.id,
                priority:         body.priority === true,
                submit:           body.submit   === true,
                otp,
                otpGeneratedAt: otp ? new Date() : null,
                otpSentTo:      otp ? body.driverMobile : null,
            });

            // ── On submit: update budget assignment + resolve final status ────
            if (body.submit) {
                await updateBudgetAssignmentOnSubmit(tx, {
                    tripId:          body.tripId,
                    clientId:        body.clientId,
                    companyId:       body.companyId,
                    isHsd,
                    isOther,
                    hsdLtr:          body.hsdLtr,
                    advanceAmount,
                    budgetAssignment,
                });

                const updatedBudget = await tx.FLT_Trip_Budget_Assignment.findFirst({
                    where:  { tripId: body.tripId, clientId: body.clientId, companyId: body.companyId },
                    select: { budgetAmount: true, budgetedHSD: true, advReqHSD: true, advReqAmount: true, otherBudgetedCash: true, advReqOtherAmount: true },
                });

                const newStatusId = await resolvePostSubmitStatus(tx, {
                    documentId:          created.id,
                    isHsd,
                    isOther,
                    advanceAmount,
                    advancePurposeRecord,
                    budgetAssignment:    updatedBudget,
                    clientId:            body.clientId,
                    companyId:           body.companyId,
                    branchId:            body.branchId,
                    createdById:         body.createdById,
                    createdByRole:       body.createdByRole,
                });

                //if the request doesnt needs to go for approval then we are changing status directly to approved from draft
                const approvedStatusRecord = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Approved");
                const isDirectApprove = newStatusId === approvedStatusRecord?.id;

                await tx.FLT_Trip_Advance_Request.update({
                    where: { id: created.id },
                    data:  { statusId: newStatusId,
                        ...(isDirectApprove? {approvedAmount : advanceAmount}: {}),
                     },
                });
            }

            otpToSend = { shouldSendOtp: shouldGenerateOtp, mobile: body.driverMobile, otp };

            return { message: "Trip advance request created successfully", data: created };
        });

        await sendOtpIfNeeded(otpToSend || {});
        return result;
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "CreateTripAdvanceRequest");
    }
}

// ─── UPDATE ───────────────────────────────────────────────────────────────────
async function updateTripAdvanceRequest(id, body, documentsMeta = [], files = []) {
    try {
        // Fetch existing for upload context before the transaction
        const existingForUpload = await prisma.FLT_Trip_Advance_Request.findFirst({
            where:  { id },
            select: { createdBy: true, createdById: true, createdByRole: true, clientId: true, companyId: true },
        });

        // Upload files BEFORE the transaction to avoid ENOENT on Prisma retry
        const documentData = documentsMeta.length && files.length
            ? await CommonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                {
                    clientId:     body.clientId     || existingForUpload?.clientId,
                    companyId:    body.companyId    || existingForUpload?.companyId,
                    createdBy:    existingForUpload?.createdBy,
                    createdById:  existingForUpload?.createdById,
                    createdByRole: existingForUpload?.createdByRole,
                },
                "TripAdvanceRequest"
            )
            : null;
        const attachmentsCreate = documentData?.attachments?.create?.length ? documentData : {};

        return await prisma.$transaction(async (tx) => {
            // ── Fetch and validate existing ───────────────────────────────────
            const existing = await tripAdvanceRequestRepository.findTripAdvanceRequestById(tx, id);
            if (!existing) throw AppError.notFound("Trip advance request not found");


        const { advanceTypeRecord, advancePurposeRecord } = await resolveAdvanceTypeAndPurpose(tx, {
              advanceTypeId:     body.advanceTypeId,
              advancePurposeId:  body.advancePurposeId,
              clientId:          body.clientId,
              });

            const nonEditableStatuses = ["Disbursed", "Partially Disbursed", "Cancelled"];
            if(nonEditableStatuses.includes(existing.status?.codeValue)){
                throw AppError.unprocessable(`Cannot edit - request is '${existing.status?.codeValue}'. Disbursed ( fully or partially) or cancelled requests cannot be edited.`);
            }

            
            const clientId  = body.clientId  || existing.clientId;
            const companyId = body.companyId || existing.companyId;

            if (existing.status?.codeValue === "Rejected" && body.submit) {
            const duplicateRequest = await tx.FLT_Trip_Advance_Request.findFirst({
                where: {
                    vehicleId: existing.vehicleId,
                    advancePurposeId: existing.advancePurposeId,
                    clientId,
                    companyId,
                    id: { not: id },   
                    status: { codeValue: { notIn: ["Rejected", "Disbursed", "Cancelled"] } },
                },
                select: { id: true, advanceRequestNo: true, status: { select: { codeValue: true } } },
            });
            if (duplicateRequest) {
                throw AppError.badRequest(`Cannot resubmit — another active request already exists for this vehicle/advance purpose (${duplicateRequest.advanceRequestNo}, status: ${duplicateRequest.status?.codeValue}).`);
            }
        }

            const isHsd     = String(existing.advanceType?.advanceType?.codeValue || "") === "Fuel"
             && FUEL_ADVANCE_SUB_TYPES.includes(String(existing.advancePurpose?.subAdvType || ""));
             
            const isOther = String(existing.advanceType?.advanceType?.codeValue || "") === "Other";               

            // ── Resolve HSD fields if hsdLtr provided ────────────────────────
            let hsdComputed = {};
            if (isHsd && body.hsdLtr > 0 && (body.fuelVendorId || existing.fuelVendorId)) {
                const resolved = await resolveHsdFields(tx, {
                    fuelVendorId: body.fuelVendorId  || existing.fuelVendorId,
                    fuelTypeId:   existing.fuelTypeId,
                    hsdSourceId:  body.hsdSourceId   || existing.hsdSourceId,
                    hsdLtr:       body.hsdLtr,
                    clientId,
                    companyId,
                });
                hsdComputed = {
                    fuelVendorId:    resolved.fuelVendorId,
                    fuelCityId:      resolved.fuelCityId,
                    fuelTypeId:      resolved.fuelTypeId,
                    hsdRatePerLitre: resolved.hsdRatePerLitre,
                    advanceAmount:   resolved.advanceAmount,
                };
            }

            
            const advanceAmount = isHsd? (hsdComputed.advanceAmount ?? existing.advanceAmount): isOther? (body.otherCashAdvance ?? existing.otherCashAdvance ?? 0): (body.advanceAmount ?? existing.advanceAmount);
            const balanceAmount = parseFloat((advanceAmount - (existing.disburseAmount || 0)).toFixed(2));
            const newHsdLtr = body.hsdLtr ?? 0;
            const balanceLitre = isHsd? parseFloat((newHsdLtr-(existing.givenDiesel || 0)).toFixed(2)) :0;

            // ── Update the record ─────────────────────────────────────────────
            const updated = await tripAdvanceRequestRepository.updateTripAdvanceRequest(tx, id, {
                ...body,
                ...attachmentsCreate,
                ...hsdComputed,
                advanceAmount,
                balanceAmount,
                balanceLitre,
                updateAt: new Date(),
            });

            // ── On submit: update budget assignment + resolve final status ────
            if (body.submit === true) {
                const tripId = existing.tripId;

                // a req has already contributed to the budget assignment if it was ever submitted before ( status was draft )
                const alreadyContributed = !["Draft", "Rejected"].includes(existing.status?.codeValue);
                const budgetAssignment = tripId ? await tx.FLT_Trip_Budget_Assignment.findFirst({
                    where:  { tripId, clientId, companyId },
                    select: { id: true, budgetedHSD: true, budgetedAdvCash: true, advReqHSD: true, advReqHSDAmount: true, advReqAmount: true, advReqOtherAmount: true },
                }) : null;

                if (tripId && budgetAssignment) {

                    // revert what this req previously contributed:
                    let revertData = {};
                    if(alreadyContributed){
                        if(isHsd){
                            revertData={
                                advReqHSD :  parseFloat(((budgetAssignment.advReqHSD || 0) -(existing.hsdLtr || 0)).toFixed(2)),
                                advReqHSDAmount: parseFloat(((budgetAssignment.advReqHSDAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            };
                        } else if (isOther) {
                                revertData = {
                                    advReqOtherAmount: parseFloat(((budgetAssignment.advReqOtherAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                                };
                        } else{
                            revertData ={
                            advReqAmount: parseFloat(((budgetAssignment.advReqAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            };
                        }
                    }

                    // commiting the base to reapply on top of ( post-revert, if reverted) -
                    const baseHSD          = alreadyContributed ? (revertData.advReqHSD ?? budgetAssignment.advReqHSD ?? 0)             : (budgetAssignment.advReqHSD || 0);
                    const baseHSDAmount    = alreadyContributed ? (revertData.advReqHSDAmount ?? budgetAssignment.advReqHSDAmount ?? 0) : (budgetAssignment.advReqHSDAmount || 0);
                    const baseReqAmount    = alreadyContributed ? (revertData.advReqAmount ?? budgetAssignment.advReqAmount ?? 0)       : (budgetAssignment.advReqAmount || 0);
                    const baseOtherAmount  = alreadyContributed ? (revertData.advReqOtherAmount ?? budgetAssignment.advReqOtherAmount ?? 0) : (budgetAssignment.advReqOtherAmount || 0);

                    const newHsdLtr        = body.hsdLtr ?? existing.hsdLtr ?? 0;

                    await tx.FLT_Trip_Budget_Assignment.update({
                        where: { id: budgetAssignment.id },
                        data: isHsd ? {
                            advReqHSD:       parseFloat((baseHSD + newHsdLtr).toFixed(2)),
                            advReqHSDAmount: parseFloat((baseHSDAmount + advanceAmount).toFixed(2)),  
                        } : isOther ? {
                            advReqOtherAmount: parseFloat((baseOtherAmount + advanceAmount).toFixed(2)),
                        }
                        : {
                            advReqAmount: parseFloat((baseReqAmount + advanceAmount).toFixed(2)),
                        },
                    });
                }

                const updatedBudget = tripId ? await tx.FLT_Trip_Budget_Assignment.findFirst({
                    where:  { tripId, clientId, companyId },
                    select: { budgetAmount: true, budgetedHSD: true, advReqHSD: true, advReqAmount: true, advReqOtherAmount: true, otherBudgetedCash: true },
                }) : null;

                const advancePurposeRecord = await tripAdvanceRequestRepository.findAdvancePurpose(tx, {
                    advancePurposeId: existing.advancePurposeId,
                    clientId,
                });

                const newStatusId = await resolvePostSubmitStatus(tx, {
                    documentId:          updated.id,
                    isHsd,
                    isOther,
                    advanceAmount,
                    advancePurposeRecord,
                    budgetAssignment:    updatedBudget,
                    clientId,
                    companyId,
                    branchId:            body.branchId,
                    createdById:         body.createdById  || existing.createdById,
                    createdByRole:       body.createdByRole || existing.createdByRole,
                });

                const approvedStatusRecord = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Approved");
                const isDirectApprove = newStatusId === approvedStatusRecord?.id;


                await tx.FLT_Trip_Advance_Request.update({
                    where: { id: updated.id },
                    data:  { statusId: newStatusId,
                        ...(isDirectApprove? {approvedAmount: advanceAmount}: {}),
                     },
                });
            }  else {
            
                const tripId = existing.tripId;
                const alreadyContributed = !["Draft", "Rejected"].includes(existing.status?.codeValue);
            
                // 1. Agar pehle contribute kiya tha budget mein, to revert karo
                if (tripId && alreadyContributed) {
                    const budgetAssignment = await tx.FLT_Trip_Budget_Assignment.findFirst({
                        where: { tripId, clientId, companyId },
                        select: { id: true, advReqHSD: true, advReqHSDAmount: true, advReqAmount: true, advReqOtherAmount: true },
                    });
            
                    if (budgetAssignment) {
                        let revertData = {};
                        if (isHsd) {
                            revertData = {
                                advReqHSD:       parseFloat(((budgetAssignment.advReqHSD || 0) - (existing.hsdLtr || 0)).toFixed(2)),
                                advReqHSDAmount: parseFloat(((budgetAssignment.advReqHSDAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            };
                        } else if (isOther) {
                            revertData = {
                                advReqOtherAmount: parseFloat(((budgetAssignment.advReqOtherAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            };
                        } else {
                            revertData = {
                                advReqAmount: parseFloat(((budgetAssignment.advReqAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            };
                        }
            
                        await tx.FLT_Trip_Budget_Assignment.update({
                            where: { id: budgetAssignment.id },
                            data: revertData,
                        });
                    }
                }
            
                await tx.MA_WF_Approval.updateMany({
                    where: { tripAdvanceRequestId: id, status: 'Pending' },
                    data: { status: 'Cancelled', updateAt: new Date() },
                });
            
                const draftStatus = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Draft");
                if (!draftStatus) throw AppError.notFound("Status 'Draft' not configured in GeneralCode");
            
                await tx.FLT_Trip_Advance_Request.update({
                    where: { id: updated.id },
                    data: { statusId: draftStatus.id },
                });
            }

            return { message: "Trip advance request updated successfully", data: updated };
        });
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "UpdateTripAdvanceRequest");
    }
}

// ─── CANCEL ───────────────────────────────────────────────────────────────────
async function cancelTripAdvanceRequest(id, body = {}) {
    try {
        const remark = validateCancelPayload(body);

        return await prisma.$transaction(async (tx) => {
            const existing = await tripAdvanceRequestRepository.findTripAdvanceRequestById(tx, id);

            if (!existing) throw AppError.notFound("Trip advance request not found");

            const currentStatus = existing.status?.codeValue;
            const nonCancellableStatuses = ["Disbursed", "Partially Disbursed", "Cancelled"];
            if (nonCancellableStatuses.includes(currentStatus)) {
                throw AppError.unprocessable(`Cannot cancel — request status is '${currentStatus}'. Disbursed (fully or partially) or already-cancelled requests cannot be cancelled.`);
            }

            const cancelledStatus = await tripAdvanceRequestRepository.findAdvanceRequestStatus(tx, "Cancelled");
            if (!cancelledStatus) throw AppError.notFound("Status 'Cancelled' not configured in GeneralCode");

            await tx.MA_WF_Approval.updateMany({
             where: {
                   tripAdvanceRequestId: id,
                   status: 'Pending',
                    },
             data: {
             status: 'Cancelled',
             updateAt: new Date(),
             },
             });

            // Reverting the budget assignment increments (only if this request was ever submitted)
                if (existing.tripId && !["Draft", "Rejected"].includes(currentStatus)) {                
                    const isHsd = String(existing.advanceType?.advanceType?.codeValue || "") === "Fuel"
                    && String(existing.advancePurpose?.subAdvType || "") === "HSD";

                const budgetAssignment = await tx.FLT_Trip_Budget_Assignment.findFirst({
                    where: { tripId: existing.tripId, clientId: existing.clientId, companyId: existing.companyId },
                    select: { id: true, advReqHSD: true, advReqHSDAmount: true, advReqAmount: true, advReqOtherAmount: true },
                });

                const isOther = String(existing.advanceType?.advanceType?.codeValue || "") === "Other"; 

                if (budgetAssignment) {
                    if (isHsd) {
                        const revertLtr    = existing.hsdLtr || 0;
                        const revertAmount = parseFloat((revertLtr * (existing.hsdRatePerLitre || 0)).toFixed(2));

                        await tx.FLT_Trip_Budget_Assignment.update({
                            where: { id: budgetAssignment.id },
                            data: {
                                advReqHSD:       parseFloat(((budgetAssignment.advReqHSD || 0) - revertLtr).toFixed(2)),
                                advReqHSDAmount: parseFloat(((budgetAssignment.advReqHSDAmount || 0) - revertAmount).toFixed(2)),
                            },
                        });
                    } else if (isOther) {
                        await tx.FLT_Trip_Budget_Assignment.update({
                            where: { id: budgetAssignment.id },
                            data: {
                                advReqOtherAmount: parseFloat(((budgetAssignment.advReqOtherAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            },
                        });
                    }
                    else {
                        await tx.FLT_Trip_Budget_Assignment.update({
                            where: { id: budgetAssignment.id },
                            data: {
                                advReqAmount: parseFloat(((budgetAssignment.advReqAmount || 0) - (existing.advanceAmount || 0)).toFixed(2)),
                            },
                        });
                    }
                }
            }

            const cancelled = await tripAdvanceRequestRepository.cancelTripAdvanceRequest(tx, id, {
                statusId: cancelledStatus.id,
                remarks: remark,
                updateBy: body.updateBy,
                updateAt: new Date(),
            });

            return {
                message: "Trip advance request cancelled successfully",
                data: cancelled,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "CancelTripAdvanceRequest");
    }
}

// ─── DISBURSE STATUS CODES ───────────────────────────────────────────────────
async function fetchDisburseStatusCodes(tx) {
    const [disbursed, partiallyDisbursed] = await tripAdvanceRequestRepository.findDisburseStatusCodes(tx);
    if (!disbursed) throw new Error("Disbursed status not configured in GeneralCode");
    if (!partiallyDisbursed) throw new Error("Partially Disbursed status not configured in GeneralCode");
    return { disbursed, partiallyDisbursed };
}

// ─── PROCESS DISBURSE ────────────────────────────────────────────────────────
const processDisburse = async (tx, { advanceRequestNo, disburseAmount, disburseBy, disburseSource, remarks, clientId, companyId, givenLitres = 0, createdById, createdByRole }, statusCodes = null) => {
    const advanceRequest = await tripAdvanceRequestRepository.findAdvanceRequestForDisburse(tx, {
        advanceRequestNo,
        clientId,
        companyId,
    });

    const validationError = validateAdvanceRequest(advanceRequest);
    if (validationError) {
        throw AppError.unprocessable(validationError);
    }

    const disbursableStatuses = ["Submitted", "Approved", "Partially Disbursed"];
    const currentStatusValue = advanceRequest.status?.codeValue;
    if (!disbursableStatuses.includes(currentStatusValue)) {
        throw AppError.unprocessable(`Cannot disburse — request status is '${currentStatusValue}'. Only Submitted, Approved or Partially Disbursed requests can be disbursed.`);
    }

    if (!disburseAmount || disburseAmount <= 0) throw new Error("Disburse amount must be greater than 0");
    if (!Number.isFinite(disburseAmount)) throw new Error("Disburse amount is invalid");

    const alreadyDisbursed = advanceRequest.disburseAmount || 0;
    const effectiveAmount  = advanceRequest.approvedAmount > 0 ? advanceRequest.approvedAmount : advanceRequest.advanceAmount;
    const remaining        = effectiveAmount - alreadyDisbursed;

    if (remaining <= 0) throw new Error("No remaining balance to disburse");
    if (disburseAmount > remaining) throw new Error(`Disburse amount ${disburseAmount} exceeds remaining balance ${parseFloat(remaining.toFixed(2))}`);
    if (givenLitres < 0) throw new Error("Given litres cannot be negative");

    const { disbursed: disbursedStatus, partiallyDisbursed: partiallyDisbursedStatus } = statusCodes || await fetchDisburseStatusCodes(tx);

    const advTypeCode = String(advanceRequest.advanceType?.advanceType?.codeValue);
    const advPurposeCode = String(advanceRequest.advancePurpose?.subAdvType);
    const isHsd = advTypeCode === "Fuel" && advPurposeCode === "HSD";
    const isOther = advTypeCode === "Other";
    const hsdRate = advanceRequest.hsdRatePerLitre || 0;
    const litresToIncrement = givenLitres > 0? givenLitres: (isHsd && hsdRate > 0 ? parseFloat((disburseAmount / hsdRate).toFixed(2)) : 0);

    await tripAdvanceRequestRepository.createDisburse(tx, {
        advanceRequestId: advanceRequest.id,
        advanceRequestNo: advanceRequest.advanceRequestNo,
        disburseAmount,
        disburseLitre: litresToIncrement > 0 ? litresToIncrement : null,
        disburseDate: new Date(),
        disburseBy,
        disburseSource,
        remarks,
    });

    const newTotalDisbursed = parseFloat((alreadyDisbursed + disburseAmount).toFixed(2));

    console.log({
    approvedAmount: advanceRequest.approvedAmount,
    advanceAmount: advanceRequest.advanceAmount,
    alreadyDisbursed: advanceRequest.disburseAmount,
    currentDisburse: disburseAmount,
    effectiveAmount,
    newTotalDisbursed,
    statusWillBe:
        newTotalDisbursed >= effectiveAmount
            ? "Disbursed"
            : "Partially Disbursed"
});
    const newStatus   = newTotalDisbursed >= effectiveAmount ? disbursedStatus.codeValue : partiallyDisbursedStatus.codeValue;
    const newStatusId = newTotalDisbursed >= effectiveAmount ? disbursedStatus.id        : partiallyDisbursedStatus.id;

    await tripAdvanceRequestRepository.updateDisburseTotals(tx, advanceRequest.id, {
        disburseAmount: newTotalDisbursed,
        advanceGivenCash: disburseSource === "CASH" ? { increment: disburseAmount } : undefined,
        balanceAmount: parseFloat((remaining - disburseAmount).toFixed(2)),
        statusId: newStatusId,
        updateAt: new Date(),
        updateBy: disburseBy,
        ...(litresToIncrement > 0 ? {
            givenDiesel:  { increment: litresToIncrement },
            balanceLitre: { decrement: litresToIncrement },
        } : {}),
    });

    // Update FLT_Trip_Budget_Assignment disburse totals
    // Must fetch current values first — nullable Float? fields treat NULL+increment as NULL in Postgres
    if (advanceRequest.tripId) {
        const advTypeCode = String(advanceRequest.advanceType?.advanceType?.codeValue || "");
        const advPurposeCode = String(advanceRequest.advancePurpose?.subAdvType || "");
        const isHsdDisburse = advTypeCode === "Fuel" && advPurposeCode === "HSD";
        const budget = await tx.FLT_Trip_Budget_Assignment.findFirst({
            where: { tripId: advanceRequest.tripId, clientId, companyId },
            select: { id: true, advDisbursedAmount: true, advHSDDisbursed: true, advHSDDisbursedAmount: true, advOtherDisbursedAmount: true, otherBudgetedCash: true, advReqOtherAmount: true },
        });
        if (budget) {
            const budgetUpdateData = {};
            if (isHsdDisburse) {
                const hsdRatePerLitre = advanceRequest.hsdRatePerLitre || 0;
                // givenLitres from payload takes priority; otherwise calculate from disburse amount
                const litres = givenLitres > 0
                    ? givenLitres
                    : (hsdRatePerLitre > 0 ? parseFloat((disburseAmount / hsdRatePerLitre).toFixed(2)) : 0);
                budgetUpdateData.advHSDDisbursed = parseFloat(((budget.advHSDDisbursed || 0) + litres).toFixed(2));
                budgetUpdateData.advHSDDisbursedAmount = parseFloat(
                    ((budget.advHSDDisbursedAmount || 0) + disburseAmount).toFixed(2)
                );
            }  else if (isOther) {
                    budgetUpdateData.advOtherDisbursedAmount = parseFloat(((budget.advOtherDisbursedAmount || 0) + disburseAmount).toFixed(2));
                }
            else {
                budgetUpdateData.advDisbursedAmount = parseFloat(((budget.advDisbursedAmount || 0) + disburseAmount).toFixed(2));
            }
            await tx.FLT_Trip_Budget_Assignment.update({
                where: { id: budget.id },
                data: budgetUpdateData,
            });
        }
    }

    // ─── SYNC WITH FLT_TRIP_EXPENSE_REQUEST ──────────────────────────────────────
    const existingExpense = await tx.FLT_Trip_Expense_Request.findFirst({
        where: { tripAdvanceRequestId: advanceRequest.id },
    });

    const expenseApprovedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "ExpenseStatus", codeValue: "Approved", deleted: false },
    });
    if (!expenseApprovedStatus) throw AppError.notFound("'Approved' ExpenseStatus not found");

    if (existingExpense) {
        const updatedExpenseAmount = parseFloat(Math.max(existingExpense.expenseAmount || 0, newTotalDisbursed).toFixed(2));
        const updatedApprovedAmount = parseFloat(Math.max(existingExpense.approvedAmount || 0, newTotalDisbursed).toFixed(2));

        await tx.FLT_Trip_Expense_Request.update({
            where: { id: existingExpense.id },
            data: {
                expenseAmount: updatedExpenseAmount,
                approvedAmount: updatedApprovedAmount,
                expenseStatus: "Unsettled",
                approvalStatus: "Approved",
                statusId: expenseApprovedStatus.id,
                updateAt: new Date(),
                updateBy: disburseBy,
            },
        });
    } else {
        const expensePrefixType = await tx.MST_GBL_GeneralCode.findFirst({
            where: { codeType: "DocumentType", codeValue: "Trip Expense Request", deleted: false },
        });
        if (!expensePrefixType) throw AppError.notFound("Prefix type for Trip Expense Request not found");

        const expenseRequestNo = await CommonUtility.generatePrefixNumber({
            typeId: expensePrefixType.id,
            branchId: advanceRequest.branchId,
            clientId: advanceRequest.clientId || clientId,
            companyId: advanceRequest.companyId || companyId,
            tx,
        });

        const advPurposeCode = advanceRequest.advancePurpose?.subAdvType;
        let expenseType = null;
        if (advPurposeCode) {
            expenseType = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: "ExpenseType",
                    codeValue: { equals: advPurposeCode, mode: "insensitive" },
                    deleted: false,
                },
            });
        }
        if (!expenseType) {
            throw AppError.notFound(`Expense Type '${advPurposeCode || "Unknown"}' not configured in GeneralCode`);
        }

        const driverId = advanceRequest.driverId || advanceRequest.driver?.id || null;
        const driverCode = advanceRequest.driverCode || advanceRequest.driver?.code || null;
        const driverName = advanceRequest.driverName || advanceRequest.driver?.name || null;
        const fleetTrafficId = advanceRequest.fleetTrafficId || advanceRequest.vehicle?.fleetTrafficId || null;
        const fleetTrafficName = advanceRequest.fleetTrafficName || advanceRequest.vehicle?.fleetTraffic?.fleetTrafficName || null;
        const segment = advanceRequest.vehicle?.segment?.codeValue || null;

        await tx.FLT_Trip_Expense_Request.create({
            data: {
                expenseRequestNo,
                tripAdvanceRequestId: advanceRequest.id,
                expenseTypeId: expenseType.id,
                expenseDate: new Date(),
                vehicleId: advanceRequest.vehicleId,
                vehicleNumber: advanceRequest.vehicleNumber,
                tripId: advanceRequest.tripId || null,
                tripNumber: advanceRequest.tripNumber || null,
                tripStatus: advanceRequest.tripStatus || null,
                driverId,
                driverCode,
                driverName,
                fleetTrafficId,
                fleetTrafficName,
                segment,
                expenseAmount: newTotalDisbursed,
                approvedAmount: newTotalDisbursed,
                remarks: remarks || `Disbursement for advance request ${advanceRequest.advanceRequestNo}`,
                expenseStatus: "Unsettled",
                statusId: expenseApprovedStatus.id,
                approvalStatus: "Approved",
                submit: true,
                clientId: advanceRequest.clientId || clientId,
                companyId: advanceRequest.companyId || companyId,
                branchId: advanceRequest.branchId || null,
                createdBy: disburseBy || advanceRequest.createdBy || "System",
                createdById: createdById || advanceRequest.createdById || "System",
                createdByRole: createdByRole || advanceRequest.createdByRole || "System",
            },
        });
    }

    return { newTotalDisbursed, remaining, newStatus, advanceRequest };
};

// ─── CREATE DISBURSE ──────────────────────────────────────────────────────────
async function createDisburse(body) {
    try {
        validateDisbursePayload(body);
        return await prisma.$transaction(async (tx) => {
            const req = await tripAdvanceRequestRepository.findRequestForDisburseCreate(tx, body.advanceRequestId);
            if (!req) throw AppError.notFound("Advance request not found");

            const advanceTypeCode = req.advanceType?.advanceType?.codeValue || "";
            const isFuel = advanceTypeCode === "Fuel";

            let disburseAmount = body.disburseAmount;
            let givenLitres    = 0;

            if (isFuel) {
                const ltr           = Number(body.disburseLtr || 0);
                const ratePerLitre  = Number(req.hsdRatePerLitre || 0);
                if (ratePerLitre <= 0) throw AppError.unprocessable("HSD rate per litre is not set on this advance request");
                disburseAmount = parseFloat((ltr * ratePerLitre).toFixed(2));
                givenLitres    = ltr;
            }

            const { newTotalDisbursed, remaining } = await processDisburse(tx, {
                advanceRequestNo: req.advanceRequestNo,
                disburseAmount,
                givenLitres,
                disburseBy:       body.disburseBy,
                remarks:          body.remarks,
                disburseSource:   advanceTypeCode,
                clientId:         req.clientId,
                companyId:        req.companyId,
                createdById:      body.createdById,
                createdByRole:    body.createdByRole,
            });

            return {
                message: "Disburse created successfully",
                data: { newTotalDisbursed, remainingBalance: remaining - disburseAmount,
                    ...(isFuel? {givenLitres}: {}),
                 },
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "CreateDisburse");
    }
}

// ─── HAPPAY DOWNLOAD ──────────────────────────────────────────────────────────
async function happayDownload(clientId, companyId) {
    try {
        const requests = await tripAdvanceRequestRepository.findHappayDownloadRequests(prisma, { clientId, companyId });
        if (!requests.length) throw AppError.notFound("No pending Happay requests found");

        const happayMasters = await tripAdvanceRequestRepository.findHappayMasters(prisma, { clientId, companyId });

        const rows = requests.map((req) => {
            const happay = happayMasters.find((hm) => hm.vehicleNo === req.vehicleNumber) || {};
            return buildHappayRow(happay, req);
        });

        return { message: "Happay download data ready", data: rows };
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "HappayDownload");
    }
}

// ─── HSD DOWNLOAD ─────────────────────────────────────────────────────────────
async function hsdDownload(clientId, companyId) {
    try {
        const requests = await tripAdvanceRequestRepository.findHsdDownloadRequests(prisma, { clientId, companyId });
        if (!requests.length) throw AppError.notFound("No pending HSD OTP requests found");

        const rows = requests.map(buildHsdRow);

        return { message: "HSD download data ready", data: rows };
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "HsdDownload");
    }
}

// ─── HAPPAY UPLOAD ────────────────────────────────────────────────────────────
async function happayUpload(filePath, fileType, { disburseBy, clientId, companyId, createdByRole } = {}) {
    try {
        // const { tempId } = await bulkUploadService.verifyExcel({
        //     filePath,
        //     body: { moduleName: bulkconfig.HappayUpload.moduleName, subModuleName: bulkconfig.HappayUpload.subModuleName, componentName: bulkconfig.HappayUpload.componentName || null, fileType, clientId, companyId, createdBy: disburseBy, createdById: disburseBy, createdByRole },
        // });

        // const tempRecord = await tripAdvanceRequestRepository.findTempById(prisma, tempId);
        // const dataRows = tempRecord.rawData.map((r) => ({ rowIndex: r.rowIndex, rowData: r.data }));
        const rows = await readExcelFile(filePath);
        const dataRows = rows.map((row, index) => ({
            rowIndex: index + 2,
            rowData: row
        }));
        const validationErrors = [];
        const validatedRows = [];

        for (const { rowIndex, rowData } of dataRows) {
            const { disburseamount: disburseAmount, vehicleno: vehicleNo, reason } = rowData;
            const advanceRequestNo = (reason || "").split(" - ")[1]?.trim();

            if (!disburseAmount || disburseAmount <= 0) { validationErrors.push({ rowIndex, vehicleNo, advanceRequestNo, reason: "Disburse amount is 0 or missing" }); continue; }
            if (!advanceRequestNo?.trim()) { validationErrors.push({ rowIndex, vehicleNo, advanceRequestNo, reason: "Advance request number is missing" }); continue; }
            
            const advanceRequest = await tripAdvanceRequestRepository.findAdvanceRequestForDisburse(prisma, { advanceRequestNo, clientId, companyId });
            const validationError = validateAdvanceRequest(advanceRequest);
            
            if (validationError) {
                validationErrors.push({
                    rowIndex,
                    vehicleNo,
                    advanceRequestNo,
                    reason: validationError,
                });
                continue;
            }
            const effectiveAmount =
    advanceRequest.approvedAmount > 0
        ? advanceRequest.approvedAmount
        : advanceRequest.advanceAmount;

const remaining =
    effectiveAmount - (advanceRequest.disburseAmount || 0);
            if (disburseAmount > remaining) { validationErrors.push({ rowIndex, vehicleNo, advanceRequestNo, reason: `Disburse amount ${disburseAmount} exceeds remaining balance ${parseFloat(remaining.toFixed(2))}` }); continue; }

            validatedRows.push({ rowIndex, rowData, advanceRequestNo, disburseAmount });
        }

        if (validationErrors.length > 0) {
            // const errorRawData = dataRows.map(({ rowIndex, rowData }) => { const failed = validationErrors.find((e) => e.rowIndex === rowIndex); return { rowIndex, data: rowData, errorMessage: failed ? failed.reason : "Aborted — other rows failed validation" }; });
            // await persistBulkUploadProgress(tempRecord, errorRawData);
            throw AppError.unprocessable(`Upload aborted: ${validationErrors.length} row(s) failed. No records were processed.`, { responseBody: { status: "error", failed: validationErrors } });
        }

        const results = [];
        await prisma.$transaction(async (tx) => {
            const statusCodes = await fetchDisburseStatusCodes(tx);
            for (const { advanceRequestNo, disburseAmount } of validatedRows) {
                const { newStatus } = await processDisburse(tx, { advanceRequestNo, disburseAmount, disburseBy, disburseSource: "Happay", clientId, companyId }, statusCodes);
                results.push({ advanceRequestNo, disburseAmount, status: newStatus });
            }
        });

        // const rawData = validatedRows.map(({ rowIndex, rowData }) => ({ rowIndex, data: rowData, errorMessage: null }));
        // await persistBulkUploadProgress(tempRecord, rawData);

        return { message: `Happay upload processed successfully. All ${results.length} rows disbursed.`, data: { updated: results, failed: [] } };
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "HappayUpload");
    }
}

// ─── HSD UPLOAD ───────────────────────────────────────────────────────────────
async function hsdUpload(filePath, fileType, { disburseBy, clientId, companyId, createdByRole } = {}) {
    try {
        // const { tempId } = await bulkUploadService.verifyExcel({
        //     filePath,
        //     body: { moduleName: bulkconfig.HsdUpload.moduleName, subModuleName: bulkconfig.HsdUpload.subModuleName, componentName: bulkconfig.HsdUpload.componentName || null, fileType, clientId, companyId, createdBy: disburseBy, createdById: disburseBy, createdByRole },
        // });

        // const tempRecord = await tripAdvanceRequestRepository.findTempById(prisma, tempId);
        // const dataRows = tempRecord.rawData.map((r) => ({ rowIndex: r.rowIndex, rowData: r.data }));
        const rows = await readExcelFile(filePath);
        const dataRows = rows.map((row, index) => ({
            rowIndex: index + 2,
            rowData: row
        }));
        const validationErrors = [];
        const validatedRows = [];

        for (const { rowIndex, rowData } of dataRows) {
            const { advancerequestno: advanceRequestNo, vehicleno: vehicleNo, disbursedhsdlitres: disbursedHsdLitres } = rowData;

            if (!disbursedHsdLitres || disbursedHsdLitres <= 0) { validationErrors.push({ rowIndex, vehicleNo, advanceRequestNo, reason: "Disbursed HSD Litres is 0 or missing" }); continue; }
            if (!advanceRequestNo?.trim()) { validationErrors.push({ rowIndex, vehicleNo, advanceRequestNo, reason: "Advance request number is missing" }); continue; }

        const advanceRequest =
            await tripAdvanceRequestRepository.findAdvanceRequestForHsdUpload(
                prisma,
                {
                    advanceRequestNo,
                    clientId,
                    companyId,
                }
            );
        
        const validationError = validateAdvanceRequest(advanceRequest);
        
        if (validationError) {
            validationErrors.push({
                rowIndex,
                vehicleNo,
                advanceRequestNo,
                reason: validationError,
            });
            continue;
        }

        if (!advanceRequest.hsdRatePerLitre || advanceRequest.hsdRatePerLitre <= 0) {
            validationErrors.push({
                rowIndex,
                vehicleNo,
                advanceRequestNo,
                reason: "HSD rate per litre is not set",
            });
            continue;
        }
        
        
        const remainingLitres = parseFloat(((advanceRequest.hsdLtr || 0) - (advanceRequest.givenDiesel || 0)).toFixed(2));
        if (remainingLitres <= 0) {validationErrors.push({rowIndex,vehicleNo,advanceRequestNo,reason: "No remaining HSD litres to disburse",});continue;}
        if (disbursedHsdLitres > remainingLitres) { validationErrors.push({ rowIndex, vehicleNo, advanceRequestNo, reason: `Cannot disburse ${disbursedHsdLitres}L — only ${remainingLitres}L remaining` }); continue; }

        const disburseAmount = parseFloat((disbursedHsdLitres * advanceRequest.hsdRatePerLitre).toFixed(2));
        validatedRows.push({ rowIndex, rowData, advanceRequestNo, disburseAmount, disbursedHsdLitres });
        }

        if (validationErrors.length > 0) {
            // const errorRawData = dataRows.map(({ rowIndex, rowData }) => { const failed = validationErrors.find((e) => e.rowIndex === rowIndex); return { rowIndex, data: rowData, errorMessage: failed ? failed.reason : "Aborted — other rows failed validation" }; });
            // await persistBulkUploadProgress(tempRecord, errorRawData);
            throw AppError.unprocessable(`Upload aborted: ${validationErrors.length} row(s) failed. No records were processed.`, { responseBody: { status: "error", failed: validationErrors } });
        }

        const results = [];
        await prisma.$transaction(async (tx) => {
            const statusCodes = await fetchDisburseStatusCodes(tx);
            for (const { advanceRequestNo, disburseAmount, disbursedHsdLitres } of validatedRows) {
                const { newStatus } = await processDisburse(tx, { advanceRequestNo, disburseAmount, disburseBy, disburseSource: "HSD", clientId, companyId, givenLitres: disbursedHsdLitres }, statusCodes);
                results.push({ advanceRequestNo, disbursedHsdLitres, disburseAmount, status: newStatus });
            }
        });

        // const rawData = validatedRows.map(({ rowIndex, rowData }) => ({ rowIndex, data: rowData, errorMessage: null }));
        // await persistBulkUploadProgress(tempRecord, rawData);

        return { message: `HSD upload processed successfully. All ${results.length} rows disbursed.`, data: { updated: results, failed: [] } };
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "HsdUpload");
    }
}

async function getUnsettledAdvance(body) {
    try {
        if (!body.vehicleNumber) throw AppError.badRequest("vehicleNumber is required");

        const tripSheets = await tripAdvanceRequestRepository.findOpenTripSheetsByVehicle(prisma, {
            vehicleNumber: body.vehicleNumber,
            clientId: body.clientId,
            companyId: body.companyId,
        });

        if (!tripSheets.length) {
            return {
                message: "No open tripsheets found for this vehicle",
                data: { advReqHSDAmount: 0, advReqAmount: 0 },
            };
        }

        const tripSheetNumbers = tripSheets.map((ts) => ts.tripSheetNumber);

        const budgetAssignments = await tripAdvanceRequestRepository.findBudgetAssignmentsByTripSheets(prisma, {
            tripSheetNumbers,
            clientId: body.clientId,
            companyId: body.companyId,
        });

        const totals = budgetAssignments.reduce(
            (acc, row) => {
                acc.budgetedAdvCash       += Number(row.budgetedAdvCash)       || 0;
                acc.budgetedHSD          += Number(row.budgetedHSD)           || 0;
                acc.budgetAmount         += Number(row.budgetAmount)          || 0;
                acc.advReqHSD            += Number(row.advReqHSD)             || 0;
                acc.advReqHSDAmount      += Number(row.advReqHSDAmount)       || 0;
                acc.advReqAmount         += Number(row.advReqAmount)          || 0;
                acc.advHSDDisbursed      += Number(row.advHSDDisbursed)       || 0;
                acc.advHSDDisbursedAmount+= Number(row.advHSDDisbursedAmount) || 0;
                acc.advDisbursedAmount   += Number(row.advDisbursedAmount)    || 0;
                acc.advReqOtherAmount       += Number(row.advReqOtherAmount)       || 0;
                acc.advOtherDisbursedAmount += Number(row.advOtherDisbursedAmount) || 0;
                acc.otherBudgetedCash       += Number(row.otherBudgetedCash)       || 0;
                return acc;
            },
            { budgetedAdvCash: 0, budgetedHSD: 0, budgetAmount: 0, advReqHSD: 0, advReqHSDAmount: 0, advReqAmount: 0, advHSDDisbursed: 0, advHSDDisbursedAmount: 0, advDisbursedAmount: 0, advReqOtherAmount: 0, advOtherDisbursedAmount: 0, otherBudgetedCash: 0 }
        );

        return {
            message: "Unsettled advance fetched successfully",
            data: {
                budgetedAdvCash:       parseFloat(totals.budgetedAdvCash.toFixed(2)),
                budgetedHSD:           parseFloat(totals.budgetedHSD.toFixed(2)),
                budgetAmount:          parseFloat(totals.budgetAmount.toFixed(2)),
                advReqHSD:             parseFloat(totals.advReqHSD.toFixed(2)),
                advReqHSDAmount:       parseFloat(totals.advReqHSDAmount.toFixed(2)),
                advReqAmount:          parseFloat(totals.advReqAmount.toFixed(2)),
                advHSDDisbursed:       parseFloat(totals.advHSDDisbursed.toFixed(2)),
                advHSDDisbursedAmount: parseFloat(totals.advHSDDisbursedAmount.toFixed(2)),
                advDisbursedAmount:    parseFloat(totals.advDisbursedAmount.toFixed(2)),
                advReqOtherAmount:     parseFloat(totals.advReqOtherAmount.toFixed(2)),
                advOtherDisbursedAmount: parseFloat(totals.advOtherDisbursedAmount.toFixed(2)),
                otherBudgetedCash:       parseFloat(totals.otherBudgetedCash.toFixed(2)),
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "GetUnsettledAdvance");
    }
}

async function getAdvanceTypeSummary(body = {}) {
    try {
        const { fromDate, toDate, clientId, companyId } = body;

        const where = tripAdvanceRequestRepository.buildAdvanceTypeSummaryWhere({
            clientId,
            companyId,
            fromDate,
            toDate,
        });

        const [masterAdvanceTypes, requests] = await Promise.all([
            tripAdvanceRequestRepository.findAdvanceTypesForSummary(prisma, { clientId, companyId }),
            tripAdvanceRequestRepository.findRequestsForAdvanceTypeSummary(prisma, where),
        ]);

        const typeMap = new Map();

        // Pre-populate with master advance types
        for (const type of masterAdvanceTypes) {
            const id = type.id;
            const name = type.advanceType?.name || type.advanceType?.codeValue || type.description || "Unknown";
            const code = type.advanceType?.codeValue || "";
            typeMap.set(id, {
                advanceTypeId: id,
                advanceTypeName: name,
                advanceTypeCode: code,
                totalRequests: 0,
                totalRequestedAmount: 0,
                totalApprovedAmount: 0,
                totalDisbursedAmount: 0,
                totalBalanceAmount: 0,
                totalRequestedLitre: 0,
                totalDisbursedLitre: 0,
                totalBalanceLitre: 0,
            });
        }

        // Aggregate request metrics
        for (const req of requests) {
            let entry = typeMap.get(req.advanceTypeId);
            if (!entry) {
                const name = req.advanceType?.advanceType?.name || req.advanceType?.advanceType?.codeValue || req.advanceType?.description || "Unknown";
                const code = req.advanceType?.advanceType?.codeValue || "";
                entry = {
                    advanceTypeId: req.advanceTypeId,
                    advanceTypeName: name,
                    advanceTypeCode: code,
                    totalRequests: 0,
                    totalRequestedAmount: 0,
                    totalApprovedAmount: 0,
                    totalDisbursedAmount: 0,
                    totalBalanceAmount: 0,
                    totalRequestedLitre: 0,
                    totalDisbursedLitre: 0,
                    totalBalanceLitre: 0,
                };
                typeMap.set(req.advanceTypeId, entry);
            }

            const reqAmount = Number(req.advanceAmount) || 0;
            const appAmount = Number(req.approvedAmount ?? req.advanceAmount) || 0;
            const disbAmount = Number(req.disburseAmount) || 0;
            const balAmount = Number(req.balanceAmount ?? (appAmount - disbAmount)) || 0;

            const reqLtr = Number(req.hsdLtr) || 0;
            const disbLtr = Number(req.givenDiesel) || 0;
            const balLtr = Number(req.balanceLitre ?? (reqLtr - disbLtr)) || 0;

            entry.totalRequests += 1;
            entry.totalRequestedAmount = parseFloat((entry.totalRequestedAmount + reqAmount).toFixed(2));
            entry.totalApprovedAmount = parseFloat((entry.totalApprovedAmount + appAmount).toFixed(2));
            entry.totalDisbursedAmount = parseFloat((entry.totalDisbursedAmount + disbAmount).toFixed(2));
            entry.totalBalanceAmount = parseFloat((entry.totalBalanceAmount + balAmount).toFixed(2));

            entry.totalRequestedLitre = parseFloat((entry.totalRequestedLitre + reqLtr).toFixed(2));
            entry.totalDisbursedLitre = parseFloat((entry.totalDisbursedLitre + disbLtr).toFixed(2));
            entry.totalBalanceLitre = parseFloat((entry.totalBalanceLitre + balLtr).toFixed(2));
        }

        const byAdvanceType = Array.from(typeMap.values());

        const data = byAdvanceType.reduce(
            (acc, curr) => {
                acc.totalRequests += curr.totalRequests;
                acc.totalRequestedAmount = parseFloat((acc.totalRequestedAmount + curr.totalRequestedAmount).toFixed(2));
                acc.totalApprovedAmount = parseFloat((acc.totalApprovedAmount + curr.totalApprovedAmount).toFixed(2));
                acc.totalDisbursedAmount = parseFloat((acc.totalDisbursedAmount + curr.totalDisbursedAmount).toFixed(2));
                acc.totalBalanceAmount = parseFloat((acc.totalBalanceAmount + curr.totalBalanceAmount).toFixed(2));
                acc.totalRequestedLitre = parseFloat((acc.totalRequestedLitre + curr.totalRequestedLitre).toFixed(2));
                acc.totalDisbursedLitre = parseFloat((acc.totalDisbursedLitre + curr.totalDisbursedLitre).toFixed(2));
                acc.totalBalanceLitre = parseFloat((acc.totalBalanceLitre + curr.totalBalanceLitre).toFixed(2));
                return acc;
            },
            {
                totalRequests: 0,
                totalRequestedAmount: 0,
                totalApprovedAmount: 0,
                totalDisbursedAmount: 0,
                totalBalanceAmount: 0,
                totalRequestedLitre: 0,
                totalDisbursedLitre: 0,
                totalBalanceLitre: 0,
            }
        );

        return {
            message: "Advance type summary fetched successfully",
            data: {
                data,
                byAdvanceType,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, "TripAdvanceRequest", "GetAdvanceTypeSummary");
    }
}

module.exports = {
    createTripAdvanceRequest,
    updateTripAdvanceRequest,
    cancelTripAdvanceRequest,
    createDisburse,
    happayDownload,
    hsdDownload,
    happayUpload,
    hsdUpload,
    getUnsettledAdvance,
    getAdvanceTypeSummary,
};
