const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const helper = require("../../../../modules/operation/fleet/tripExpenseRequest/tripExpenseRequest.helper");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const tripExpenseRepository = require("./tripExpenseRequest.repository");
const statusHandlerService = require("../../../masterData/configuration/statusHandler/statusHandler.service");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");

const tripExpenseService = {};

// Map each file's originalname to `{uniqueId}_{originalname}` so uploadDocuments
// can match files to their metadata by splitting on the first underscore.
function renameFilesWithMeta(files, documentsMeta) {
    if (!Array.isArray(files) || !files.length) return files;
    return files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) return file;
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });
}

const EXPENSE_DOCUMENT_TYPE = "Trip Expense Request";

// Workflow status — driven by MST_GBL_GeneralCode (codeType stored in DB as "ExpenseStatus", kept as-is)
const EXPENSE_WORKFLOW_CODE_TYPE = "ExpenseStatus";
const EXPENSE_WORKFLOW_DRAFT     = "Draft";
const EXPENSE_WORKFLOW_SUBMITTED = "Submitted";
const EXPENSE_WORKFLOW_APPROVED  = "Approved";
const EXPENSE_WORKFLOW_CANCELLED = "Cancelled";

// Driver-facing settlement status — plain string field `expenseStatus` on the record itself
const EXPENSE_SETTLEMENT_SUSPENSE  = "Suspense";
const EXPENSE_SETTLEMENT_UNSETTLED = "Unsettled";
const EXPENSE_SETTLEMENT_SETTLED   = "Settled";

async function resolveWorkflowStatusId(tx, codeValue) {
    const status = await tripExpenseRepository.findStatus(tx, EXPENSE_WORKFLOW_CODE_TYPE, codeValue);
    if (!status) {
        throw AppError.notFound(`${codeValue} workflow status not found`);
    }
    return status.id;
}

function parseBoolean(value) {
    return value === true || value === "true";
}

function hasOwn(body, key) {
    return Object.prototype.hasOwnProperty.call(body, key);
}

tripExpenseService.createExpense = async (body, documentsMeta = [], files = []) => {
    try {
        body.submit = parseBoolean(body.submit);
        // Upload files BEFORE the transaction — if the transaction retries, the file
        // would already be deleted from local disk on the first attempt causing ENOENT.
        const documentData = documentsMeta.length && files.length
            ? await CommonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                {
                    createdBy: body.createdBy,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                    clientId: body.clientId,
                    companyId: body.companyId,
                },
                "TripExpenseRequest"
            )
            : null;

        const attachmentsCreate = documentData?.attachments?.create?.length
            ? documentData
            : {};

        const result = await prisma.$transaction(async (tx) => {
            const vehicleNumber = helper.normalizeText(body.vehicleNumber);

            const [vehicle, expenseTypeRecord] = await Promise.all([
                helper.findVehicle(tx, {
                    vehicleNumber,
                    clientId: body.clientId,
                    companyId: body.companyId,
                }),
                helper.resolveExpenseType(tx, { expenseTypeId: body.expenseTypeId }),
            ]);

            const expenseAmount = helper.toNumber(body.expenseAmount, 0);
            if (expenseAmount <= 0) {
                throw AppError.badRequest("expenseAmount is required and must be greater than 0");
            }

            const trip = await helper.resolveTrip(tx, {
                vehicle,
                clientId: body.clientId,
                companyId: body.companyId,
            }).catch(() => null);

            const vehicleContext = helper.buildVehicleContext({ vehicle, trip });

            const prefixType = await tripExpenseRepository.findPrefixType(tx);
            if (!prefixType) {
                throw AppError.notFound("Prefix type for Trip Expense Request not found");
            }

            const requestNo = await CommonUtility.generatePrefixNumber({
                typeId: prefixType.id,
                branchId: body.branchId,
                clientId: body.clientId,
                companyId: body.companyId,
                tx,
            });

            // Resolve workflow statusId, same pattern as vendor's addVendor
            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: EXPENSE_DOCUMENT_TYPE,
                    currentStatus: EXPENSE_WORKFLOW_DRAFT,
                    nextStatus: EXPENSE_WORKFLOW_SUBMITTED,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });
                body.statusId = await resolveWorkflowStatusId(tx, EXPENSE_WORKFLOW_SUBMITTED);
            } else {
                body.statusId = await resolveWorkflowStatusId(tx, EXPENSE_WORKFLOW_DRAFT);
            }

            const created = await tripExpenseRepository.createExpense(tx, {
                expenseRequestNo: requestNo,
                vehicleId: vehicle.id,
                vehicleNumber: vehicle.vehicleNumber,
                ...vehicleContext,
                expenseTypeId: expenseTypeRecord.id,
                expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
                expenseAmount,
                remarks: body.remarks || body.expenseRemarks || null,
                expenseStatus: EXPENSE_SETTLEMENT_SUSPENSE,
                statusId: body.statusId,
                approvalStatus: "Pending",
                submit: body.submit === true,
                ...attachmentsCreate,
                clientId: body.clientId,
                companyId: body.companyId,
                branchId: body.branchId,
                createdBy: body.createdBy,
                createdById: body.createdById,
                createdByRole: body.createdByRole,
            });

            let approvalFlow;
            if (body.submit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: EXPENSE_DOCUMENT_TYPE,
                    documentDate: new Date(),
                    amount: expenseAmount,
                    documentId: created.id,
                    clientId: body.clientId,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId,
                    tx,
                });
            }

            return {
                message: "Trip expense request created successfully",
                data:{...created, status:created.status?.codeValue??null},
                approvalLevels: approvalFlow,
            };
        });

        return result;
    } catch (error) {
        throw commonErrorHandler(error, "TripExpenseRequest", "CreateTripExpenseRequest");
    }
};


tripExpenseService.updateExpense = async (id, body, documentsMeta = [], files = []) => {
    try {
        const hasSubmit = hasOwn(body, "submit");
        const shouldSubmit = parseBoolean(body.submit);
        const shouldApprove = parseBoolean(body.approve);
        // Upload files BEFORE the transaction — if the transaction retries, the file
        // would already be deleted from local disk on the first attempt causing ENOENT.
        const existingForUpload = await prisma.FLT_Trip_Expense_Request.findFirst({
            where: {
                id,
                ...(body.clientId != null ? { clientId: body.clientId } : {}),
                ...(body.companyId ? { companyId: body.companyId } : {}),
            },
            select: { createdBy: true, createdById: true, createdByRole: true, clientId: true, companyId: true },
        });
        if (!existingForUpload) {
            throw AppError.notFound("Trip expense request not found");
        }

        const documentData = documentsMeta.length && files.length
            ? await CommonUtility.uploadDocuments(
                documentsMeta,
                renameFilesWithMeta(files, documentsMeta),
                {
                    createdBy: body.updateBy || existingForUpload?.createdBy,
                    createdById: body.updateById || existingForUpload?.createdById,
                    createdByRole: body.updateByRole || existingForUpload?.createdByRole,
                    clientId: body.clientId || existingForUpload?.clientId,
                    companyId: body.companyId || existingForUpload?.companyId,
                },
                "TripExpenseRequest"
            )
            : null;

        const attachmentsCreate = documentData?.attachments?.create?.length
            ? documentData
            : {};

        const result = await prisma.$transaction(async (tx) => {
            const existing = await tripExpenseRepository.findExpenseById(tx, id, {
                clientId: body.clientId,
                companyId: body.companyId,
            });
            if (!existing || existing.deleted) {
                throw AppError.notFound("Trip expense request not found");
            }

            const currentWorkflowStatus = existing.status?.codeValue;
            if (!shouldApprove && currentWorkflowStatus !== EXPENSE_WORKFLOW_DRAFT) {
            throw AppError.unprocessable(`Cannot edit — request is '${existing.status?.codeValue}'. Only Draft requests can be edited.`);
            }

            if (body.clientId != null && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this record. Please contact your admin.");
            }
            if (body.companyId && body.companyId !== existing.companyId) {
                throw AppError.forbidden("You are not authorized to update this record. Please contact your admin.");
            }

            // Re-resolve vehicle/trip/driver/fleet/segment only if vehicleNumber is actually changing
            let vehicleFields = {};
            const incomingVehicleNumber = body.vehicleNumber ? helper.normalizeText(body.vehicleNumber) : null;

            if (incomingVehicleNumber && incomingVehicleNumber !== existing.vehicleNumber) {
                const vehicle = await helper.findVehicle(tx, {
                    vehicleNumber: incomingVehicleNumber,
                    clientId: body.clientId || existing.clientId,
                    companyId: body.companyId || existing.companyId,
                });

                const trip = await helper.resolveTrip(tx, {
                    vehicle,
                    clientId: body.clientId || existing.clientId,
                    companyId: body.companyId || existing.companyId,
                }).catch(() => null);

                vehicleFields = {
                    vehicleId: vehicle.id,
                    vehicleNumber: vehicle.vehicleNumber,
                    ...helper.buildVehicleContext({ vehicle, trip }),
                };
            }

            let expenseTypeId = existing.expenseTypeId;
            if (body.expenseTypeId && body.expenseTypeId !== existing.expenseTypeId) {
                const expenseTypeRecord = await helper.resolveExpenseType(tx, { expenseTypeId: body.expenseTypeId });
                expenseTypeId = expenseTypeRecord.id;
            }

            let expenseAmount = existing.expenseAmount;
            if (body.expenseAmount !== undefined) {
                expenseAmount = helper.toNumber(body.expenseAmount, existing.expenseAmount);
                if (expenseAmount <= 0) {
                    throw AppError.badRequest("expenseAmount must be greater than 0");
                }
            }

           let nextWorkflowCode = null;

            if (shouldSubmit) {
                nextWorkflowCode = EXPENSE_WORKFLOW_SUBMITTED;
                body.statusId = await resolveWorkflowStatusId(tx, nextWorkflowCode);
            }

            let approvalFields = {};
            if (shouldApprove) {
                if (existing.status?.codeValue !== EXPENSE_WORKFLOW_SUBMITTED) {
                    throw AppError.unprocessable(
                        `Cannot approve - request is '${existing.status?.codeValue}'. Only Submitted requests can be approved.`
                    );
                }
                if (body.approvedAmount === undefined || body.approvedAmount === null) {
                    throw AppError.badRequest("approvedAmount is required when approve is true");
                }

                nextWorkflowCode = EXPENSE_WORKFLOW_APPROVED;
                body.statusId = await resolveWorkflowStatusId(tx, nextWorkflowCode);
                approvalFields = {
                    approvedBy: body.updateBy || null,
                    approvedById: body.updateById || null,
                    approvedAmount: helper.toNumber(body.approvedAmount, existing.approvedAmount),
                    approvalRemarks: body.approvalRemarks !== undefined ? body.approvalRemarks : null,
                    approvalDate: new Date(),
                    approvalStatus: "Approved",
                    expenseStatus: EXPENSE_SETTLEMENT_SUSPENSE,
                };
            }

            const finalStatus = body.statusId || existing.statusId;

            if (finalStatus && finalStatus !== existing.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: EXPENSE_DOCUMENT_TYPE,
                    currentStatus: existing.status?.codeValue || existing.statusId,
                    nextStatus: nextWorkflowCode || finalStatus,
                    clientId: existing.clientId,
                    companyId: body.companyId || existing.companyId,
                    tx,
                });
            }
            
           const updateData = {
                ...vehicleFields,
                expenseTypeId,
                expenseAmount,
                statusId: finalStatus,
                ...attachmentsCreate,
                ...approvalFields,
                updateBy: body.updateBy,
                updateAt: new Date(),
            };

            if (body.expenseDate) {
                updateData.expenseDate = new Date(body.expenseDate);
            }

            if (hasOwn(body, "remarks") || hasOwn(body, "expenseRemarks")) {
                updateData.remarks = body.remarks || body.expenseRemarks || null;
            }

            if (hasOwn(body, "expenseStatus")) {
                updateData.expenseStatus = body.expenseStatus;
            }

            if (hasSubmit) {
                updateData.submit = shouldSubmit;
            }

           const updated = await tripExpenseRepository.updateExpense(tx, id, updateData);

            let approvalFlow;
            if (shouldSubmit) {
                approvalFlow = await CommonUtility.generateApprovalFlow({
                    documentTypeName: EXPENSE_DOCUMENT_TYPE,
                    documentDate: new Date(),
                    amount: expenseAmount,
                    documentId: id,
                    clientId: existing.clientId,
                    createdById: existing.createdById,
                    createdByRole: existing.createdByRole,
                    companyId: body.companyId || existing.companyId,
                    branchId: body.branchId || existing.branchId,
                    tx,
                });
            }

            return {
                message: "Trip expense request updated successfully",
                data: {...updated, status: updated.status?.codeValue ??null},
                approvalLevels: approvalFlow,
            };
        });

        return result;
    } catch (error) {
        throw commonErrorHandler(error, "TripExpenseRequest", "UpdateTripExpenseRequest");
    }
};

tripExpenseService.searchExpense = async (body = {}) => {
    try {
        const {
            vehicleNumber, tripNumber, driverCode, driverName, fleetTrafficId,
            segment, expenseDateFrom, expenseDateTo, expenseStatus, approvalStatus,
            clientId, companyId, branchId, page = 1, pageSize = 20,
        } = body;

        const where = {
            ...(clientId != null ? { clientId } : {}),
            ...(companyId ? { companyId } : {}),
            ...(branchId ? { branchId } : {}),
            ...(vehicleNumber ? { vehicleNumber: { contains: helper.normalizeText(vehicleNumber), mode: "insensitive" } } : {}),
            ...(tripNumber ? { tripNumber: { contains: helper.normalizeText(tripNumber), mode: "insensitive" } } : {}),
            ...(fleetTrafficId ? { fleetTrafficId } : {}),
            ...(segment ? { segment: { contains: helper.normalizeText(segment), mode: "insensitive" } } : {}),
            ...(expenseStatus ? { expenseStatus } : {}),
            ...(approvalStatus ? { approvalStatus } : {}),
        };

        if (driverCode || driverName) {
            where.OR = [
                ...(driverCode ? [{ driverCode: { contains: helper.normalizeText(driverCode), mode: "insensitive" } }] : []),
                ...(driverName ? [{ driverName: { contains: helper.normalizeText(driverName), mode: "insensitive" } }] : []),
            ];
        }

        if (expenseDateFrom || expenseDateTo) {
            where.expenseDate = {
                ...(expenseDateFrom ? { gte: new Date(expenseDateFrom) } : {}),
                ...(expenseDateTo ? { lte: new Date(expenseDateTo) } : {}),
            };
        }

        const take = helper.toNumber(pageSize, 20) || 20;
        const skip = (helper.toNumber(page, 1) - 1) * take;

        const [records, total] = await Promise.all([
            prisma.FLT_Trip_Expense_Request.findMany({
                where, skip, take,
                orderBy: { expenseDate: "desc" },
                include: {
                    attachments: true,
                    expenseType: { select: { id: true, codeValue: true } },
                    status: { select: { id: true, codeValue: true } },
                    trip: { select: { id: true, tripNumber: true } },
                    vehicle: { select: { id: true, vehicleNumber: true } },
                },
            }),
            prisma.FLT_Trip_Expense_Request.count({ where }),
        ]);

        const data = await Promise.all(records.map(async (record) => {
            if (!record.attachments?.length) return record;
            return {
                ...record,
                attachments: await mapAttachmentsWithSignedUrl(record.attachments),
            };
        }));

        return {
            message: "Trip expense requests fetched successfully",
            data,
            pagination: {
                page: helper.toNumber(page, 1),
                pageSize: take,
                total,
                totalPages: Math.ceil(total / take) || 1,
            },
        };
    } catch (error) {
        throw commonErrorHandler(error, "TripExpenseRequest", "SearchTripExpenseRequest");
    }
};

tripExpenseService.cancelTripExpenseRequest = async(id, body={})=>{
    try {
            const remark = String(body.remark || "").trim();
            if (!remark) throw AppError.badRequest("remark is required");
    
            return await prisma.$transaction(async (tx) => {
                const existing = await tripExpenseRepository.findExpenseById(tx, id, {
                    clientId: body.clientId,
                    companyId: body.companyId,
                });
    
                if (!existing || existing.deleted) throw AppError.notFound("Trip Expense request not found");
    
                const currentWorkflowStatus = existing.status?.codeValue;
                if (currentWorkflowStatus === EXPENSE_WORKFLOW_CANCELLED) {
                    throw AppError.unprocessable(
                        "Trip Expense request is already cancelled"
                    );
                }

                const cancellableStatuses = [EXPENSE_WORKFLOW_DRAFT, EXPENSE_WORKFLOW_SUBMITTED];
                if (!cancellableStatuses.includes(currentWorkflowStatus)) {
                    throw AppError.unprocessable(`Cannot cancel - request status is '${currentWorkflowStatus}'. Only Draft or Submitted requests can be cancelled.`);
                }

                const cancelledStatus = await tripExpenseRepository.findStatus(tx, EXPENSE_WORKFLOW_CODE_TYPE, EXPENSE_WORKFLOW_CANCELLED);
                if (!cancelledStatus) throw AppError.notFound("Status 'Cancelled' not configured in GeneralCode");
    
                const cancelled = await tripExpenseRepository.cancelExpense(tx, id, {
                    statusId: cancelledStatus.id,
                    approvalStatus: EXPENSE_WORKFLOW_CANCELLED,
                    remarks: remark,
                    updateBy: body.updateBy,
                    updateAt: new Date(),
                });
    
                return {
                    message: "Trip Expense request cancelled successfully",
                    data: cancelled,
                };
            });
        } catch (error) {
            throw commonErrorHandler(error, "TripExpenseRequest", "CancelTripExpenseRequest");
        }
}

module.exports = tripExpenseService;
