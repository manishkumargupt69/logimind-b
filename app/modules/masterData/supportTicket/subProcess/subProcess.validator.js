const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');

const normalizeNullableId = (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const normalized = String(value).trim();
    return normalized ? normalized : null;
};

const validateSupportTicketSetupPayload = async (body = {}, options = {}) => {
    const { existingId } = options;
    const processId = normalizeNullableId(body.processId);
    const departmentId = normalizeNullableId(body.departmentId);
    const clientId = body.clientId;

    if (!processId) {
        throw AppError.badRequest('processId is required');
    }

    if (!departmentId) {
        throw AppError.badRequest('departmentId is required');
    }

    if (clientId === undefined || clientId === null || clientId === '') {
        throw AppError.badRequest('clientId is required');
    }

    const duplicate = await prisma.MST_ST_SubProcess.findFirst({
        where: {
            deleted: false,
            processId,
            subProcessId: normalizeNullableId(body.subProcessId) || null,
            departmentId,
            clientId: Number(clientId),
            ...(existingId ? { id: { not: existingId } } : {}),
        },
        select: { id: true },
    });

    if (duplicate) {
        throw AppError.badRequest('Support ticket setup already exists for this process, sub process, department, and client');
    }
};

module.exports = {
    validateSupportTicketSetupPayload,
};
