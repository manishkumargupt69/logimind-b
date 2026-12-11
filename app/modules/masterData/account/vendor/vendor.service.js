const vendorService = {};
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const prisma = require("../../../../shared/prisma/prisma");
const vendorRepository = require("./vendor.repository");
const statusHandlerService = require("../../configuration/statusHandler/statusHandler.service");
const { parseTdsPercentage } = require("./vendor.validator");
const { shouldAutoCreateUser, createLinkedUser, syncLinkedUser } = require("../../../../shared/helpers/autoUserHelper");
const {
    generateApiKey,
    mapVendorBranches,
    mapBankDetails,
    mapVendorTypes,
    mapAssociatedBranches,
    mapVendorBranchesForUpdate,
    mapBankDetailsForUpdate,
    mapVendorTypesForUpdate,
    mapAssociatedBranchesForUpdate,
    mapVendorDocuments,
    mapVendorDocumentsForUpdate,
} = require("./vendor.mapper");

const VENDOR_STATUS_CODE_TYPE = "VendorStatus";
const VENDOR_APPROVED_STATUS = "Approved";
const VENDOR_BLOCKED_STATUS = "Blocked";
const VENDOR_SUBMITTED_STATUS = "Submitted";
const VENDOR_CREATED_STATUS = "Created";

async function resolveVendorStatusId(tx, codeValue = VENDOR_APPROVED_STATUS) {
    let status = await vendorRepository.findStatus(tx, VENDOR_STATUS_CODE_TYPE, codeValue);
    if (!status) {
        status = await tx.MST_GBL_GeneralCode.findFirst({
            where: {
                deleted: false,
                codeType: { equals: VENDOR_STATUS_CODE_TYPE, mode: "insensitive" },
                codeValue: { equals: codeValue, mode: "insensitive" },
            },
        });
    }
    if (!status) {
        throw AppError.notFound(`Status '${codeValue}' for '${VENDOR_STATUS_CODE_TYPE}' not found in General Code`);
    }

    return status.id;
}

function extractAssociatedBranchReferences(body) {
    if (Array.isArray(body.associatedBranch)) {
        return body.associatedBranch;
    }

    if (Array.isArray(body.associatedBranches)) {
        return body.associatedBranches;
    }

    return null;
}

async function resolveAssociatedBranchIds(tx, branchRefs = [], existingAssociations = []) {
    const associationIdToBranchId = new Map(
        (existingAssociations || []).map((item) => [item.id, item.branchId]),
    );
    const resolvedBranchIds = branchRefs.map((item, index) => {
        if (typeof item === "string" && item.trim()) {
            return associationIdToBranchId.get(item) || item;
        }

        if (item && typeof item === "object") {
            if (typeof item.branchId === "string" && item.branchId.trim()) {
                return item.branchId;
            }

            if (typeof item.id === "string" && item.id.trim()) {
                return associationIdToBranchId.get(item.id) || item.id;
            }
        }

        throw AppError.badRequest(`associatedBranch[${index}] must contain a valid branch reference`);
    });

    const uniqueBranchIds = [...new Set(resolvedBranchIds)];
    if (uniqueBranchIds.length === 0) {
        return uniqueBranchIds;
    }

    const existingBranches = await vendorRepository.findBranchesByIds(tx, uniqueBranchIds);
    const existingBranchIds = new Set(existingBranches.map((branch) => branch.id));
    const invalidBranchIds = uniqueBranchIds.filter((branchId) => !existingBranchIds.has(branchId));

    if (invalidBranchIds.length > 0) {
        throw AppError.badRequest(`Invalid associatedBranch: ${invalidBranchIds.join(", ")}`);
    }

    return uniqueBranchIds;
}

async function normalizeAssociatedBranchPayload(tx, body, isUpdate = false, existingAssociations = []) {
    const branchRefs = extractAssociatedBranchReferences(body);

    if (!Array.isArray(branchRefs)) {
        return;
    }

    const branchIds = await resolveAssociatedBranchIds(tx, branchRefs, existingAssociations);

    body.associatedBranches = isUpdate
        ? mapAssociatedBranchesForUpdate(branchIds)
        : mapAssociatedBranches(branchIds);

    delete body.associatedBranch;
}

async function shouldAutoCreateVendorUser(clientId, companyId) {
    return shouldAutoCreateUser({
        clientId,
        companyId,
        moduleName: "Master Data",
        subModuleName: "Accounts",
        componentName: "Vendor Master",
    });
}

async function resolveAutoUserCompanyRole(tx, body) {
    const roleId = body.roleId;
    if (!roleId) {
        return {
            userCompany: [],
            defaultCompanyId: body.companyId || body.contextUser?.companyId || null,
            defaultBranchId: body.contextUser?.defaultBranchId || body.contextUser?.branchId || body.branchId || null,
            defaultRoleId: null,
        };
    }

    const targetRole = await tx.MST_GBL_Role.findFirst({
        where: { id: String(roleId), deleted: false },
        select: { id: true, roleName: true },
    });

    if (!targetRole) {
        throw AppError.badRequest(`Role '${roleId}' not found`);
    }

    const contextUser = body.contextUser || {};
    const companyId = body.companyId || contextUser.companyId;

    let userCompany = [];
    if (Array.isArray(contextUser.userCompany) && contextUser.userCompany.length > 0) {
        userCompany = contextUser.userCompany.map((comp) => ({
            companyId: comp.companyId,
            userRole: [targetRole.id],
            defaultRoleId: targetRole.id,
            userBranch: comp.userBranch || [],
            defaultBranchId: comp.defaultBranchId || null,
        }));
    } else {
        const defaultBranchId = contextUser.defaultBranchId || contextUser.branchId || body.branchId || null;
        userCompany = [
            {
                companyId: companyId,
                userRole: [targetRole.id],
                defaultRoleId: targetRole.id,
                userBranch: defaultBranchId ? [defaultBranchId] : [],
                defaultBranchId: defaultBranchId,
            },
        ];
    }

    return {
        userCompany,
        defaultCompanyId: contextUser.defaultCompanyId || companyId,
        defaultBranchId: contextUser.defaultBranchId || contextUser.branchId || body.branchId || null,
        defaultRoleId: targetRole.id,
    };
}

async function applyUploadedDocuments(body, documentsMeta = [], files = [], context = {}) {
    if (
        !Array.isArray(documentsMeta) || !documentsMeta.length ||
        !Array.isArray(files) || !files.length
    ) {
        return;
    }

    const renamedFiles = files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) throw AppError.badRequest(`Missing uniqueId for file at index ${index}`);
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });

    const documentData = await commonUtility.uploadDocuments(documentsMeta, renamedFiles, {
        ...body,
        ...context,
    }, "Vendor");

    if (documentData?.attachments) {
        body.documents = documentData.attachments;
    }
}

function normalizeVendorTdsFields(body) {
    if (Object.prototype.hasOwnProperty.call(body, "tdsPercentage")) {
        body.tdsPercentage = parseTdsPercentage(body.tdsPercentage);
    }
}

vendorService.addVendor = async (body, documentsMeta = [], files = []) => {
    try {
        normalizeVendorTdsFields(body);
        await applyUploadedDocuments(body, documentsMeta, files);

        if (body.autoCodeGenerated === false) {
            if (!body.code || !String(body.code).trim()) {
                throw AppError.badRequest("vendorCode is required when autoCodeGenerated is false");
            }
            body.code = String(body.code).trim();
        } else {
            body.code = await commonUtil.autoGenerateCode("MST_ACT_Vendor", "VEND-", "code", body.clientId, body.companyId);
            body.autoCodeGenerated = true;
        }

        body.nameCode = `${body.name} (${body.code})`;

        return prisma.$transaction(async (tx) => {
            const vendorData = await vendorRepository.findVendorByName(tx, body.name, body.clientId, body.companyId);
            if (vendorData) {
                throw AppError.badRequest("Vendor already exists");
            }

            body.vendorApiKey = generateApiKey(12);

            if (body.directApprove || body.isBulkUpload) {
                body.statusId = await resolveVendorStatusId(tx, VENDOR_APPROVED_STATUS);
            } else if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "Vendor",
                    currentStatus: VENDOR_CREATED_STATUS,
                    nextStatus: VENDOR_SUBMITTED_STATUS,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });
                body.statusId = await resolveVendorStatusId(tx, VENDOR_SUBMITTED_STATUS);
            } else {
                body.statusId = await resolveVendorStatusId(tx, VENDOR_CREATED_STATUS);
            }

            if (Array.isArray(body.vendorBranches)) {
                body.vendorBranches = mapVendorBranches(body.vendorBranches);
            }

            if (Array.isArray(body.bankDetails)) {
                body.bankDetails = mapBankDetails(body.bankDetails);
            }

            if (Array.isArray(body.vendorTypes)) {
                body.vendorTypes = mapVendorTypes(body.vendorTypes);
            }

            if (Array.isArray(body.documents)) {
                const mapped = mapVendorDocuments(body.documents, body);
                if (mapped) body.documents = mapped;
                else delete body.documents;
            }

            await normalizeAssociatedBranchPayload(tx, body, false);

            const { contextUser, directApprove, isBulkUpload, ...cleanBody } = body;

            const autoCreateUser = await shouldAutoCreateVendorUser(body.clientId, body.companyId);
            const created = await vendorRepository.createVendor(tx, cleanBody);

            if (autoCreateUser) {
                const autoUserConfig = await resolveAutoUserCompanyRole(tx, body);
                await createLinkedUser({
                    tx,
                    entityType: "VENDOR",
                    linkField: "vendorId",
                    entityId: created.id,
                    name: created.name,
                    email: created.email,
                    mobile: created.mobile,
                    cityId: created.cityId || null,
                    stateId: created.stateId || null,
                    postalCodeId: created.postalCodeId || null,
                    clientId: created.clientId,
                    companyId: created.companyId,
                    createdBy: created.createdBy,
                    createdById: created.createdById,
                    userCompany: autoUserConfig.userCompany,
                    defaultCompanyId: autoUserConfig.defaultCompanyId,
                    defaultBranchId: autoUserConfig.defaultBranchId,
                    defaultRoleId: autoUserConfig.defaultRoleId,
                });
            }

            const approvedStatusId = await resolveVendorStatusId(tx, VENDOR_APPROVED_STATUS);
            if (body.submit && body.statusId !== approvedStatusId) {
                await commonUtility.generateApprovalFlow({
                    documentTypeName: "Vendor",
                    documentDate: new Date(),
                    amount: 0,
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
                message: "Vendor created successfully",
                data: created,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vendor", "addVendor");
    }
};

vendorService.updateVendor = async (body, id, documentsMeta = [], files = []) => {
    try {
        return prisma.$transaction(async (tx) => {
            normalizeVendorTdsFields(body);
            const vendorData = await vendorRepository.findVendorById(tx, id);
            if (!vendorData) {
                throw AppError.notFound("Vendor not found");
            }

            await applyUploadedDocuments(body, documentsMeta, files, {
                clientId: vendorData.clientId,
                createdBy: vendorData.createdBy,
                createdByRole: vendorData.createdByRole,
                createdById: vendorData.createdById,
            });

            if (body.submit === true) {
                body.statusId = await resolveVendorStatusId(tx, VENDOR_SUBMITTED_STATUS);
            }

            const finalStatus = await commonUtility.getFinalStatusId(
                tx,
                vendorData.statusId,
                body.submit,
                body.statusId,
                {
                    allowedUpdateInApproval: true,
                    codeType: VENDOR_STATUS_CODE_TYPE,
                },
            );

            if (finalStatus && finalStatus !== vendorData.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "Vendor",
                    currentStatus: vendorData.statusId,
                    nextStatus: finalStatus,
                    clientId: vendorData.clientId,
                    companyId: body.companyId || vendorData.companyId,
                    tx,
                });
            }

            if (body.clientId !== vendorData.clientId) {
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            body.nameCode = `${body.name} (${vendorData.code})`;

            if (Array.isArray(body.vendorBranches)) {
                body.vendorBranches = mapVendorBranchesForUpdate(body.vendorBranches);
            }

            if (Array.isArray(body.bankDetails)) {
                body.bankDetails = mapBankDetailsForUpdate(body.bankDetails);
            }

            if (Array.isArray(body.vendorTypes)) {
                body.vendorTypes = mapVendorTypesForUpdate(body.vendorTypes);
            }

            if (Array.isArray(body.documents) && body.documents.length > 0) {
                body.documents = mapVendorDocumentsForUpdate(body.documents, {
                    ...vendorData,
                    ...body,
                    createdByRole: vendorData.createdByRole,
                    createdById: vendorData.createdById,
                    createdBy: vendorData.createdBy,
                });
            }

            await normalizeAssociatedBranchPayload(tx, body, true, vendorData.associatedBranches);

            const {
                contextUser,
                directApprove,
                isBulkUpload,
                clientId,
                companyId,
                code,
                autoCodeGenerated,
                createdBy,
                createdById,
                createdByRole,
                updatedById,
                vendorApiKey,
                createdAt,
                ...cleanBody
            } = body;

            cleanBody.updateAt = new Date();
            cleanBody.updateBy = body.updateBy || body.createdBy || "Standard API";

            const updated = await vendorRepository.updateVendor(tx, id, {
                ...cleanBody,
                statusId: finalStatus,
            });

            const autoUserConfig = await resolveAutoUserCompanyRole(tx, body);

            await syncLinkedUser({
                tx,
                linkField: "vendorId",
                entityId: updated.id,
                name: updated.name,
                email: updated.email,
                mobile: updated.mobile,
                clientId: updated.clientId,
                companyId: updated.companyId,
                cityId: updated.cityId,
                stateId: updated.stateId,
                postalCodeId: updated.postalCodeId,
                userCompany: autoUserConfig.userCompany,
                defaultRoleId: autoUserConfig.defaultRoleId,
            });

            if (body.submit) {
                await commonUtility.generateApprovalFlow({
                    documentTypeName: "Vendor",
                    documentDate: new Date(),
                    amount: 0,
                    documentId: id,
                    clientId: vendorData.clientId,
                    createdById: vendorData.createdById,
                    createdByRole: vendorData.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId,
                    tx,
                });
            }

            return {
                message: "Vendor updated successfully",
                data: updated,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vendor", "updateVendor");
    }
};

vendorService.setVendorActiveStatus = async (id, isActive, actor, { reason = null, remark = null, companyId = null } = {}) => {
    try {
        return await vendorRepository.withTransaction(async (tx) => {
            const isSuperAdmin = actor?.role === "Super Admin" || actor?.isSuperAdmin === true;

            const existingVendor = await vendorRepository.findVendorForActiveStatus(tx, id, actor?.clientId, isSuperAdmin);
            if (!existingVendor) {
                throw AppError.notFound("Vendor not found");
            }

            const isCurrentlyActive = !existingVendor.deleted;
            if (isCurrentlyActive === isActive) {
                return {
                    message: `Vendor is already ${isActive ? "active" : "inactive"}`,
                    data: existingVendor,
                };
            }

            const targetStatusCode = isActive ? VENDOR_APPROVED_STATUS : VENDOR_BLOCKED_STATUS;
            const targetStatusId = await resolveVendorStatusId(tx, targetStatusCode);

            const vendorUpdateData = isActive
                ? {
                    deleted: false,
                    deletedBy: null,
                    deletedAt: null,
                    blockReason: null,
                    blockRemark: null,
                    unblockBy: actor?.name || actor?.id,
                    unblockAt: new Date(),
                    unblockReason: reason || null,
                    unblockRemark: remark || null,
                    statusId: targetStatusId,
                    updateBy: actor?.name || actor?.id,
                    updateAt: new Date(),
                }
                : {
                    deleted: true,
                    deletedBy: actor?.name || actor?.id,
                    deletedAt: new Date(),
                    blockReason: reason || null,
                    blockRemark: remark || null,
                    unblockBy: null,
                    unblockAt: null,
                    unblockReason: null,
                    unblockRemark: null,
                    statusId: targetStatusId,
                    updateBy: actor?.name || actor?.id,
                    updateAt: new Date(),
                };

            const updatedVendor = await vendorRepository.updateVendorActiveStatus(tx, id, vendorUpdateData);

            // Record Vendor Active/Inactive History
            await vendorRepository.createActiveInactiveHistory(tx, {
                vendorId: existingVendor.id,
                oldIsActive: isCurrentlyActive,
                newIsActive: isActive,
                action: isActive ? "ACTIVATE" : "DEACTIVATE",
                reason: reason || null,
                remark: remark || null,
                changedById: actor?.id || null,
                changedBy: actor?.name || null,
                changedByRole: actor?.role || null,
                clientId: existingVendor.clientId || actor?.clientId || null,
                companyId: existingVendor.companyId || companyId || null,
            });

            // ── Sync Vendor Teams (MST_ACT_Vendor_Team) ──
            await tx.MST_ACT_Vendor_Team.updateMany({
                where: {
                    vendorId: id,
                    isActive: !isActive,
                },
                data: {
                    isActive,
                    updateBy: actor?.name || actor?.id || "System",
                    updateAt: new Date(),
                },
            });

            // ── Sync linked User(s) status and record audit history ──
            const linkedUsersToUpdate = await tx.MST_ADM_User.findMany({
                where: {
                    OR: [
                        { vendorId: id },
                        { userVendor: { some: { vendorId: id } } },
                        { vendorTeam: { vendorId: id } },
                    ],
                    isActive: !isActive,
                },
                select: {
                    id: true,
                    isActive: true,
                    clientId: true,
                },
            });

            if (linkedUsersToUpdate.length > 0) {
                const userIds = linkedUsersToUpdate.map((u) => u.id);

                await tx.MST_ADM_User.updateMany({
                    where: { id: { in: userIds } },
                    data: {
                        isActive,
                        updateBy: actor?.name || actor?.id || "System",
                        updateAt: new Date(),
                    },
                });

                const userHistoryRecords = linkedUsersToUpdate.map((u) => ({
                    userId: u.id,
                    oldIsActive: u.isActive,
                    newIsActive: isActive,
                    action: isActive ? "ACTIVATE" : "DEACTIVATE",
                    reason: reason || (isActive ? "Vendor activated" : "Vendor deactivated"),
                    remark: remark || (isActive ? "Auto-synced from vendor activation" : "Auto-synced from vendor deactivation"),
                    changedById: actor?.id || null,
                    changedBy: actor?.name || null,
                    changedByRole: actor?.role || null,
                    clientId: u.clientId || existingVendor.clientId || actor?.clientId || null,
                }));

                await tx.MST_ADM_User_ActiveInactive_History.createMany({
                    data: userHistoryRecords,
                });

                if (!isActive) {
                    await tx.MST_ADM_User_LoginHistory.updateMany({
                        where: {
                            userId: { in: userIds },
                            isActive: true,
                        },
                        data: {
                            isActive: false,
                            logoutAt: new Date(),
                        },
                    });
                }
            }

            return updatedVendor;
        });
    } catch (err) {
        throw commonErrorHandler(err, "Vendor", "setVendorActiveStatus");
    }
};

vendorService.getVendorActiveInactiveHistory = async (id, { page = 1, limit = 50 } = {}, actor = {}) => {
    try {
        const isSuperAdmin = actor?.role === "Super Admin" || actor?.isSuperAdmin === true;

        const existingVendor = await vendorRepository.findVendorForActiveStatus(
            prisma,
            id,
            actor?.clientId,
            isSuperAdmin
        );
        if (!existingVendor) {
            throw AppError.notFound("Vendor not found");
        }

        const safePage = Number(page) > 0 ? Number(page) : 1;
        const safeLimit = Number(limit) > 0 ? Number(limit) : 50;

        const [data, totalRecords] = await Promise.all([
            vendorRepository.findActiveInactiveHistory(prisma, id, (safePage - 1) * safeLimit, safeLimit),
            vendorRepository.countActiveInactiveHistory(prisma, id),
        ]);

        return {
            message: "Vendor active/inactive history loaded successfully",
            data: {
                data,
                totalRecords,
                totalPages: Math.ceil(totalRecords / safeLimit),
                currentPage: safePage,
            },
        };
    } catch (err) {
        throw commonErrorHandler(err, "Vendor", "getVendorActiveInactiveHistory");
    }
};

module.exports = vendorService;

