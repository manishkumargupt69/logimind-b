const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
prefixService = {};

prefixService.createPrefixMaster = async function createPrefixMaster(data) {
    // Validation: required fields
    if (!data.typeId  || !data.startNumber || !data.endNumber) {
        throw AppError.badRequest('Missing required fields: typeId, startNumber, endNumber');
    }

    if (data.startNumber > data.endNumber) {
        throw AppError.badRequest('startNumber must be less than or equal to endNumber');
    }

    if (!data.prefix || data.prefix.trim() === '') {
        throw AppError.badRequest('prefix cannot be empty');
    }

    if (data.padding < 1) {
        throw AppError.badRequest('padding must be at least 1');
    }

    // Only one active config per type, branch
    const exists = await prisma.MST_ADM_DOC_Number.findFirst({
        where: {
            typeId: data.typeId,
            branchId: data.branchId,
            isActive: true
        }
    });

    if (exists) {
        throw AppError.badRequest('Active prefix config already exists for this type, branch. Please use a different combination or wait for the current config to be exhausted.');
    }

    // Always set currentNumber = startNumber
    data.currentNumber = data.startNumber;
    return prisma.MST_ADM_DOC_Number.create({ data });
}

prefixService.renewPrefixMaster = async function renewPrefixMaster(id, data) {
    const existingConfig = await prisma.MST_ADM_DOC_Number.findUnique({ where: { id } });
    if (!existingConfig) {
        throw AppError.notFound('Prefix config not found');
    }
    if (data.endNumber < existingConfig.startNumber) {
        throw AppError.badRequest('endNumber must be > startNumber');
    }
    if (data.endNumber <= existingConfig.endNumber) {
        throw AppError.badRequest('endNumber can only be extended (must be greater than previous endNumber)');
    }
    return prisma.MST_ADM_DOC_Number.update({
        where: { id },
        data: { endNumber: data.endNumber }
    });
}


module.exports = prefixService;


