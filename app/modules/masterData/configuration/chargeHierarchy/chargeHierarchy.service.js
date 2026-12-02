const chargeHierarchyService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

chargeHierarchyService.saveOrUpdateHierarchy = async (body, user) => {
    try {
        return prisma.$transaction(async (tx) => {
            const { hierarchy } = body;
            const clientId = user.clientId;

            // Validation
            if (!Array.isArray(hierarchy)) {
                throw AppError.badRequest('Hierarchy data must be an array');
            }

            if (hierarchy.length === 0) {
                throw AppError.badRequest('Hierarchy data cannot be empty');
            }

            // Check for duplicate sequences in request
            const sequences = hierarchy.map(item => item.sequence);
            const uniqueSequences = new Set(sequences);
            if (sequences.length !== uniqueSequences.size) {
                throw AppError.badRequest('Duplicate sequence numbers found in the request. Each sequence must be unique.');
            }

            // Check for duplicate geoTypeIds in request
            const geoTypeIds = hierarchy.map(item => item.geoTypeId);
            const uniqueGeoTypeIds = new Set(geoTypeIds);
            if (geoTypeIds.length !== uniqueGeoTypeIds.size) {
                throw AppError.badRequest('Duplicate geography types found in the request. Each geography type can only appear once.');
            }

            // Validate each item
            hierarchy.forEach((item, index) => {
                if (!item.sequence || typeof item.sequence !== 'number') {
                    throw AppError.badRequest(`Invalid sequence at index ${index}. Sequence must be a number.`);
                }
                if (!item.geoTypeId || typeof item.geoTypeId !== 'string') {
                    throw AppError.badRequest(`Invalid geoTypeId at index ${index}. GeoTypeId must be a string.`);
                }
                if (item.sequence < 1) {
                    throw AppError.badRequest(`Invalid sequence at index ${index}. Sequence must be greater than 0.`);
                }
            });

            // Get existing hierarchy for this client
            const existingRecords = await tx.MST_CFG_Charge_Hierarchy.findMany({
                where: { clientId },
                select: { id: true, geoTypeId: true, sequence: true }
            });

            // Identify records to delete, update, and create
            const existingMap = new Map(
                existingRecords.map(r => [r.geoTypeId, r])
            );

            const toUpdate = [];
            const toCreate = [];
            const toDelete = [];

            // Check what needs to be updated or created
            for (const item of hierarchy) {
                if (existingMap.has(item.geoTypeId)) {
                    // Update if sequence changed
                    const existing = existingMap.get(item.geoTypeId);
                    if (existing.sequence !== item.sequence) {
                        toUpdate.push({
                            id: existing.id,
                            sequence: item.sequence,
                            geoTypeId: item.geoTypeId
                        });
                    }
                    existingMap.delete(item.geoTypeId);
                } else {
                    // New record
                    toCreate.push(item);
                }
            }

            // Remaining items in existingMap should be deleted
            toDelete.push(...Array.from(existingMap.values()).map(r => r.id));

            // Delete removed records
            if (toDelete.length > 0) {
                await tx.MST_CFG_Charge_Hierarchy.deleteMany({
                    where: {
                        id: { in: toDelete },
                        clientId
                    }
                });
            }

            // Update existing records
            for (const item of toUpdate) {
                await tx.MST_CFG_Charge_Hierarchy.update({
                    where: { id: item.id },
                    data: {
                        sequence: item.sequence,
                        updateBy: user.name || user.id,
                        updateAt: new Date()
                    }
                });
            }

            // Create new records
            if (toCreate.length > 0) {
                await tx.MST_CFG_Charge_Hierarchy.createMany({
                    data: toCreate.map(item => ({
                        sequence: item.sequence,
                        geoTypeId: item.geoTypeId,
                        clientId,
                        createdByRole: user.role,
                        createdById: user.id,
                        createdBy: user.name || user.id,
                        createdAt: new Date()
                    }))
                });
            }

            // Fetch and return updated hierarchy
            const updatedHierarchy = await tx.MST_CFG_Charge_Hierarchy.findMany({
                where: { clientId },
                orderBy: { sequence: 'asc' },
                include: {
                    geo: {
                        select: {
                            id: true,
                            codeValue: true
                        }
                    }
                }
            });

            return {
                message: `Charge hierarchy configured successfully. Created: ${toCreate.length}, Updated: ${toUpdate.length}, Deleted: ${toDelete.length}`,
                data: {
                    data: updatedHierarchy,
                    stats: {
                        created: toCreate.length,
                        updated: toUpdate.length,
                        deleted: toDelete.length,
                        total: updatedHierarchy.length
                    }
                }
            };
        });
    } catch (err) {
        // Handle unique constraint violations
        if (err.code === 'P2002') {
            const target = err.meta?.target || [];
            if (target.includes('sequence')) {
                throw AppError.badRequest('Duplicate sequence number found. Each sequence must be unique within the client.');
            }
            if (target.includes('geoTypeId')) {
                throw AppError.badRequest('Duplicate geography type found. Each geography type can only appear once in the hierarchy.');
            }
        }
        throw commonErrorHandler(err, 'ChargeHierarchy', 'saveOrUpdateHierarchy');
    }
};

chargeHierarchyService.getHierarchy = async (user) => {
    try {
        const clientId = user.clientId;

        const hierarchy = await prisma.MST_CFG_Charge_Hierarchy.findMany({
            where: { clientId },
            orderBy: { sequence: 'asc' },
            include: {
                geo: {
                    select: {
                        id: true,
                        codeValue: true
                    }
                }
            }
        });

        return {
            message: "Charge hierarchy fetched successfully",
            data: {
                data: hierarchy,
                clientId,
                count: hierarchy.length
            }
        };
    } catch (err) {
        throw commonErrorHandler(err, 'ChargeHierarchy', 'getHierarchy');
    }
};

module.exports = chargeHierarchyService;

