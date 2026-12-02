'use strict';

const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');

/**
 * Add a new Tyre Model Configuration with nested product models
 */
async function addTyreModelConfigure(reqBody, user, companyHeader) {
    const { productModelDetails, noOfTyresWithoutStephne, positionDetails } = reqBody;

    if (noOfTyresWithoutStephne === undefined || noOfTyresWithoutStephne === null || typeof noOfTyresWithoutStephne !== 'number') {
        throw new AppError('noOfTyresWithoutStephne is required and must be a number.', 400);
    }

    const positionIds = Array.isArray(positionDetails)
        ? positionDetails
        : (positionDetails ? [positionDetails] : []);

    if (positionIds.length === 0) {
        throw new AppError('positionDetails is required and must contain at least one General Code ID.', 400);
    }

    const productModelIds = Array.isArray(productModelDetails)
        ? productModelDetails
        : (productModelDetails ? [productModelDetails] : []);

    if (productModelIds.length === 0) {
        throw new AppError('productModelDetails is required and must contain at least one Product Model ID.', 400);
    }

    const companyId = companyHeader || reqBody.companyId;
    const clientId = user?.clientId || reqBody.clientId || 1000;
    const createdByRole = user?.role || reqBody.createdByRole || 'Super Admin';
    const createdById = user?.id || reqBody.createdById || 'system';
    const createdBy = user?.name || user?.email || user?.username || reqBody.createdBy || 'system';

    if (!companyId) {
        throw new AppError('Company ID is required in header or body.', 400);
    }

    // Check if configuration already exists for any of the selected product models
    const existingDuplicate = await prisma.MST_FLT_Tyre_Model_Configure_Detail.findFirst({
        where: {
            productModelId: { in: productModelIds },
            tyreModelConfigure: {
                deleted: false,
                clientId,
                ...(companyId ? { companyId } : {}),
            },
        },
        include: {
            productModel: {
                select: {
                    modelName: true,
                },
            },
        },
    });

    if (existingDuplicate) {
        const modelName = existingDuplicate.productModel?.modelName || 'selected product model';
        throw new AppError(`Tyre model configuration already exists for product model "${modelName}".`, 400);
    }

    const result = await prisma.$transaction(async (tx) => {
        const header = await tx.MST_FLT_Tyre_Model_Configure.create({
            data: {
                noOfTyresWithoutStephne,
                companyId,
                clientId,
                createdByRole,
                createdById,
                createdBy,
                productModelDetails: {
                    create: productModelIds.map((id) => ({
                        productModelId: id,
                    })),
                },
                positionDetails: {
                    create: positionIds.map((id) => ({
                        wheelPositionId: id,
                    })),
                },
            },
            include: {
                productModelDetails: {
                    include: {
                        productModel: true,
                    },
                },
                positionDetails: {
                    include: {
                        wheelPosition: true,
                    },
                },
            },
        });
        return header;
    });

    return {
        message: 'Tyre Model Configuration added successfully.',
        data: result,
    };
}

/**
 * Update Tyre Model Configuration by ID
 */
async function updateTyreModelConfigure(id, reqBody, user, companyHeader) {
    const existing = await prisma.MST_FLT_Tyre_Model_Configure.findFirst({
        where: { id, deleted: false },
    });

    if (!existing) {
        throw new AppError('Tyre Model Configuration record not found.', 404);
    }

    const { productModelDetails, noOfTyresWithoutStephne, positionDetails } = reqBody;

    const companyId = companyHeader || existing.companyId;
    const clientId = user?.clientId || existing.clientId;

    const updateData = {};
    if (noOfTyresWithoutStephne !== undefined) {
        updateData.noOfTyresWithoutStephne = noOfTyresWithoutStephne;
    }

    updateData.updateBy = user?.name || user?.email || user?.username || 'system';
    updateData.updateAt = new Date();

    const productModelIds = productModelDetails !== undefined
        ? (Array.isArray(productModelDetails) ? productModelDetails : [productModelDetails])
        : null;

    const positionIds = positionDetails !== undefined
        ? (Array.isArray(positionDetails) ? positionDetails : [positionDetails])
        : null;

    if (productModelIds !== null && productModelIds.length > 0) {
        const existingDuplicate = await prisma.MST_FLT_Tyre_Model_Configure_Detail.findFirst({
            where: {
                productModelId: { in: productModelIds },
                tyreModelConfigureId: { not: id },
                tyreModelConfigure: {
                    deleted: false,
                    clientId,
                    ...(companyId ? { companyId } : {}),
                },
            },
            include: {
                productModel: {
                    select: {
                        modelName: true,
                    },
                },
            },
        });

        if (existingDuplicate) {
            const modelName = existingDuplicate.productModel?.modelName || 'selected product model';
            throw new AppError(`Tyre model configuration already exists for product model "${modelName}".`, 400);
        }
    }

    const result = await prisma.$transaction(async (tx) => {
        if (productModelIds !== null) {
            await tx.MST_FLT_Tyre_Model_Configure_Detail.deleteMany({
                where: { tyreModelConfigureId: id },
            });

            if (productModelIds.length > 0) {
                await tx.MST_FLT_Tyre_Model_Configure_Detail.createMany({
                    data: productModelIds.map((pmId) => ({
                        tyreModelConfigureId: id,
                        productModelId: pmId,
                    })),
                });
            }
        }

        if (positionIds !== null) {
            await tx.MST_FLT_Tyre_Model_Configure_Position_Detail.deleteMany({
                where: { tyreModelConfigureId: id },
            });

            if (positionIds.length > 0) {
                await tx.MST_FLT_Tyre_Model_Configure_Position_Detail.createMany({
                    data: positionIds.map((wpId) => ({
                        tyreModelConfigureId: id,
                        wheelPositionId: wpId,
                    })),
                });
            }
        }

        const updatedHeader = await tx.MST_FLT_Tyre_Model_Configure.update({
            where: { id },
            data: updateData,
            include: {
                productModelDetails: {
                    include: {
                        productModel: true,
                    },
                },
                positionDetails: {
                    include: {
                        wheelPosition: true,
                    },
                },
            },
        });

        return updatedHeader;
    });

    return {
        message: 'Tyre Model Configuration updated successfully.',
        data: result,
    };
}

/**
 * Soft Delete Tyre Model Configuration by ID
 */
async function deleteTyreModelConfigure(id, user) {
    const existing = await prisma.MST_FLT_Tyre_Model_Configure.findFirst({
        where: { id, deleted: false },
    });

    if (!existing) {
        throw new AppError('Tyre Model Configuration record not found.', 404);
    }

    const deletedBy = user?.name || user?.email || user?.username || 'system';

    const result = await prisma.MST_FLT_Tyre_Model_Configure.update({
        where: { id },
        data: {
            deleted: true,
            deletedAt: new Date(),
            deletedBy,
        },
    });

    return {
        message: 'Tyre Model Configuration deleted successfully.',
        data: { id: result.id },
    };
}

module.exports = {
    addTyreModelConfigure,
    updateTyreModelConfigure,
    deleteTyreModelConfigure,
};
