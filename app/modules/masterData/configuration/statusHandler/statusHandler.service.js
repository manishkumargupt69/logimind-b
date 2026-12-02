const statusHandlerService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

function isNonEmptyString(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function buildIdentifierWhere(identifier, codeType = null) {
    if (!identifier) return null;

    let targetVal = identifier;
    if (typeof identifier === 'object' && !Array.isArray(identifier)) {
        if (identifier.id && isNonEmptyString(identifier.id)) {
            return { id: String(identifier.id).trim() };
        }
        if (identifier.codeValue && isNonEmptyString(identifier.codeValue)) {
            return {
                codeValue: String(identifier.codeValue).trim(),
                ...(codeType ? { codeType } : {}),
            };
        }
        if (identifier.value && isNonEmptyString(identifier.value)) {
            targetVal = identifier.value;
        }
    }

    if (!isNonEmptyString(targetVal)) return null;

    const trimmed = String(targetVal).trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed);

    if (isUuid) {
        return { id: trimmed };
    }

    return {
        codeValue: trimmed,
        ...(codeType ? { codeType } : {}),
    };
}

async function resolveDocumentType(tx, documentType, clientId) {
    const identifierWhere = buildIdentifierWhere(documentType, "DocumentType");

    if (!identifierWhere) {
        throw AppError.badRequest("documentType is required");
    }

    const docType = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            ...identifierWhere,
            OR : [
                { clientId },
                { clientId: 1000 },
            ],
            deleted: false,
            isActive: true,
        },
        select: { id: true, codeValue: true, codeType: true },
    });

    if (!docType) {
        throw AppError.notFound(`Document type not found for ${documentType}`);
    }

    return docType;
}

function buildStatusMatch(fieldName, statusValue) {
    const identifierWhere = buildIdentifierWhere(statusValue);

    if (!identifierWhere) return null;

    if (identifierWhere.id) {
        return { [fieldName]: identifierWhere.id };
    }

    return {
        [fieldName.replace(/Id$/, "")]: {
            codeValue: identifierWhere.codeValue,
        },
    };
}

async function findStatusHandlerConfig(tx, { documentType, currentStatus, clientId, companyId }) {
    const docType = await resolveDocumentType(tx, documentType, clientId);
    const currentStatusWhere = buildStatusMatch("currentStatusId", currentStatus);

    if (!currentStatusWhere) {
        throw AppError.badRequest("currentStatus is required");
    }

    const config = await tx.MST_Status_Handler.findFirst({
        where: {
            docTypeId: docType.id,
            clientId,
            companyId,
            deleted: false,
            ...currentStatusWhere,
        },
        include: {
            docType: {
                select: { id: true, codeValue: true },
            },
            currentStatus: {
                select: { id: true, codeValue: true },
            },
            nextStatusIds: {
                include: {
                    nextStatus: {
                        select: { id: true, codeValue: true },
                    },
                },
            },
        },
    });

    return { docType, config };
}

async function resolveStatusLabel(tx, statusValue) {
    const identifierWhere = buildIdentifierWhere(statusValue);

    if (!identifierWhere) return statusValue;
    if (identifierWhere.codeValue) return identifierWhere.codeValue;

    const statusRecord = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            id: identifierWhere.id,
        },
        select: {
            codeValue: true,
        },
    });

    return statusRecord?.codeValue || statusValue;
}

async function areStatusesEquivalent(tx, currentStatus, nextStatus) {
    const currentIdentifier = buildIdentifierWhere(currentStatus);
    const nextIdentifier = buildIdentifierWhere(nextStatus);

    if (!currentIdentifier || !nextIdentifier) {
        return false;
    }

    if (currentIdentifier.id && nextIdentifier.id) {
        return currentIdentifier.id === nextIdentifier.id;
    }

    const currentStatusLabel = await resolveStatusLabel(tx, currentStatus);
    const nextStatusLabel = await resolveStatusLabel(tx, nextStatus);

    if (!isNonEmptyString(currentStatusLabel) || !isNonEmptyString(nextStatusLabel)) {
        return false;
    }

    return currentStatusLabel.trim().toLowerCase() === nextStatusLabel.trim().toLowerCase();
}

statusHandlerService.addStatusHandler = async (body) => {
    try {
        const { docTypeId, currentStatusId, nextStatusIds } = body;

        return prisma.$transaction(async (tx) => {
            // Check if configuration already exists
            const existing = await tx.MST_Status_Handler.findFirst({
                where: {
                    docTypeId,
                    currentStatusId,
                    clientId: body.clientId
                }
            });

            if (existing) {
                throw AppError.badRequest("Status handler configuration already exists for this document type and current status");
            }

            // Validate that currentStatusId is not in nextStatusIds
            if (nextStatusIds && nextStatusIds.includes(currentStatusId)) {
                throw AppError.badRequest("Current status cannot be included in next statuses");
            }

            // Verify all status IDs exist
            const statusIds = [currentStatusId, ...(nextStatusIds || [])];
            const statuses = await tx.MST_GBL_GeneralCode.findMany({
                where: {
                    id: { in: statusIds}
                }
            });

            if (statuses.length !== statusIds.length) {
                throw AppError.badRequest("One or more status IDs are invalid");
            }

            // Verify document type exists
            const docType = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    id: docTypeId,
                    codeType: 'DocumentType'
                }
            });

            if (!docType) {
                throw AppError.badRequest("Invalid document type ID");
            }

            // Create status handler with links
            const statusHandler = await tx.MST_Status_Handler.create({
                data: {
                    docTypeId,
                    currentStatusId,
                    editAllowed: body.editAllowed === true,
                    clientId: body.clientId,
                    createdByRole: body.createdByRole,
                    createdById: body.createdById,
                    createdBy: body.createdBy,
                    companyId: body.companyId,
                    nextStatusIds: nextStatusIds && nextStatusIds.length > 0 ? {
                        create: nextStatusIds.map(nextStatusId => ({
                            nextStatusId
                        }))
                    } : undefined
                }
            });

            return {
                message: "Status handler created successfully",
                data: statusHandler
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'StatusHandler', 'addStatusHandler');
    }
};

statusHandlerService.updateStatusHandler = async (body, id) => {
    try {

        const {docTypeId , currentStatusId ,nextStatusIds } = body;

        return prisma.$transaction(async (tx) => {
            // Check if status handler exists
            const existing = await tx.MST_Status_Handler.findUnique({
                where: { id }
            });

            if (!existing) {
                throw AppError.notFound("Status handler not found");
            }

            // Check authorization
            if (body.clientId && body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            // Validate that currentStatusId is not in nextStatusIds
            if (nextStatusIds && nextStatusIds.includes(existing.currentStatusId)) {
                throw AppError.badRequest("Current status cannot be included in next statuses");
            }

            // Verify all next status IDs exist
            if (nextStatusIds && nextStatusIds.length > 0) {
                const statuses = await tx.MST_GBL_GeneralCode.findMany({
                    where: {
                        id: { in: nextStatusIds }
                    }
                });

                if (statuses.length !== nextStatusIds.length) {
                    throw AppError.badRequest("One or more next status IDs are invalid");
                }
            }

            // Update status handler
            const updated = await tx.MST_Status_Handler.update({
                where: { id },
                data: {
                    updateBy: body.updateBy,
                    updateAt: body.updateAt,
                    currentStatusId,
                    docTypeId,
                    editAllowed: body.editAllowed === true,
                    nextStatusIds: nextStatusIds && nextStatusIds.length > 0 ? {
                        deleteMany: {},
                        create: nextStatusIds.map(nextStatusId => ({
                            nextStatusId
                        }))
                    } : undefined
                }
            });

            return {
                message: "Status handler updated successfully",
                data: updated
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'StatusHandler', 'updateStatusHandler');
    }
};

statusHandlerService.getAllowedNextStatuses = async ({
    documentType,
    currentStatus,
    clientId,
    companyId,
    tx,
}) => {
    try {
        const prismaClient = tx || prisma;
        const { docType, config } = await findStatusHandlerConfig(prismaClient, {
            documentType,
            currentStatus,
            clientId,
            companyId,
        });

        if (!config) {
            return {
                allowed: false,
                documentType: docType,
                currentStatus: null,
                nextStatuses: [],
                message: "No status handler configured for this document type and current status",
            };
        }

        return {
            allowed: true,
            documentType: config.docType,
            currentStatus: config.currentStatus,
            nextStatuses: config.nextStatusIds.map((item) => item.nextStatus),
        };
    } catch (err) {
        throw commonErrorHandler(err, 'StatusHandler', 'getAllowedNextStatuses');
    }
};

statusHandlerService.validateNextStatusTransition = async ({
    documentType,
    currentStatus,
    nextStatus,
    clientId,
    companyId,
    tx,
}) => {
    try {
        const prismaClient = tx || prisma;
        const isSameStatus = await areStatusesEquivalent(prismaClient, currentStatus, nextStatus);

        if (isSameStatus) {
            const currentStatusLabel = await resolveStatusLabel(prismaClient, currentStatus);

            return {
                allowed: true,
                skipped: true,
                reason: "STATUS_UNCHANGED",
                currentStatus: {
                    id: buildIdentifierWhere(currentStatus)?.id || null,
                    codeValue: currentStatusLabel,
                },
                nextStatus: {
                    id: buildIdentifierWhere(nextStatus)?.id || null,
                    codeValue: currentStatusLabel,
                },
                allowedNextStatuses: [],
                message: `Status remained ${currentStatusLabel}. Validation skipped.`,
            };
        }

        const { docType, config } = await findStatusHandlerConfig(prismaClient, {
            documentType,
            currentStatus,
            clientId,
            companyId,
        });

        if (!config) {
            const currentStatusLabel = await resolveStatusLabel(prismaClient, currentStatus);
            throw AppError.unprocessable(
                `Status handler is not defined for document type ${docType.codeValue} and current status ${currentStatusLabel}. Please define the status handler first, then proceed.`
            );
        }

        const nextIdentifierWhere = buildIdentifierWhere(nextStatus);
        if (!nextIdentifierWhere) {
            throw AppError.badRequest("nextStatus is required");
        }

        let matchedNextStatus = config.nextStatusIds.find((item) => {
            if (nextIdentifierWhere.id) {
                return item.nextStatusId === nextIdentifierWhere.id;
            }

            return item.nextStatus?.codeValue === nextIdentifierWhere.codeValue;
        });

        if (!matchedNextStatus && nextIdentifierWhere.id) {
            const nextStatusLabel = await resolveStatusLabel(prismaClient, nextStatus);
            if (nextStatusLabel) {
                matchedNextStatus = config.nextStatusIds.find(
                    (item) => item.nextStatus?.codeValue?.trim().toLowerCase() === String(nextStatusLabel).trim().toLowerCase()
                );
            }
        }

        if (!matchedNextStatus) {
            const nextStatusLabel = await resolveStatusLabel(prismaClient, nextStatus);
            throw AppError.unprocessable(
                `Status transition not allowed from ${config.currentStatus.codeValue} to ${nextStatusLabel}`
            );
        }

        return {
            allowed: true,
            documentType: config.docType,
            currentStatus: config.currentStatus,
            nextStatus: matchedNextStatus.nextStatus,
            allowedNextStatuses: config.nextStatusIds.map((item) => item.nextStatus),
        };
    } catch (err) {
        throw commonErrorHandler(err, 'StatusHandler', 'validateNextStatusTransition');
    }
};

module.exports = statusHandlerService;

