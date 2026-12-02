const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const workEngineService = {};

workEngineService.addData = async (body) => {
    return prisma.$transaction(async (tx) => {
        try{
            // 1️⃣ Check for overlapping date ranges for same documentTypeId
            const overlappingDate = await tx.MST_CFG_Work_Engine.findFirst({
                where: {
                    clientId: body.clientId,
                    companyId: body.companyId,
                    documentTypeId: body.documentTypeId,
                    AND: [
                        {
                            fromDate: {lte: new Date(body.toDate)},
                            toDate: {gte: new Date(body.fromDate)},
                        },
                    ],
                },
            });

            if (overlappingDate) {
                throw AppError.badRequest(
                    "Date range overlaps with an existing WorkEngine for this document type."
                );
            }

            // 2️⃣ Validate level value ranges (no overlap within same documentType & levelId)
            if (Array.isArray(body.levels) && body.levels.length > 0 && body.valueBase === true) {

                // First level must start from 1
                if (body.levels[0].fromValue !== 1) {
                    throw AppError.badRequest(`First level must start from value 1.`);
                }

                for (let i = 0; i < body.levels.length; i++) {
                    const current = body.levels[i];
                    const next = body.levels[i + 1];

                    // Ensure fromValue < toValue
                    if (current.fromValue > current.toValue) {
                        throw AppError.badRequest(
                            `Invalid range for level ${current.levelId}: fromValue (${current.fromValue}) cannot be greater than toValue (${current.toValue}).`
                        );
                    }

                    // Check next level continuity
                    if (next) {
                        const expectedNextFrom = current.toValue + 1;
                        if (next.fromValue !== expectedNextFrom) {
                            throw AppError.badRequest(
                                `Value gap or overlap detected between levels ${current.levelId} and ${next.levelId}. Expected next.fromValue = ${expectedNextFrom}.`
                            );
                        }
                    }
                }
            }

            // 3️⃣ Prepare nested create for levels and roles
            const levels = Array.isArray(body.levels)
                ? body.levels.map((level) => ({
                    levelId: level.levelId,
                    departmentId: level.departmentId,
                    fromValue: level.fromValue,
                    toValue: level.toValue,
                    role: {
                        create: (level.roles || []).map((roleId) => ({roleId: roleId})),
                    },
                }))
                : [];

            // 4️⃣ Create main WorkEngine record with nested levels and roles
            body.WorkEngineLevel =  {
                create: levels,
            };

            delete body.levels;
            const created = await tx.MST_CFG_Work_Engine.create({data:body});

            return {
                message: "Work engine data added successfully",
                data: created,
            };

        }catch(err){
            throw commonErrorHandler(err , 'WorkEngine' ,'addData');
        }
    });
};

workEngineService.updateData = async (body, id) => {
    return prisma.$transaction(async (tx) => {
        try{
            // 1️⃣ Validate existing record
            const existing = await tx.MST_CFG_Work_Engine.findFirst({
                where: { id },
                include: { WorkEngineLevel: true },
            });
            if (!existing) throw AppError.notFound("WorkEngine record not found.");

            if(body.clientId !== existing.clientId){
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            // 2️⃣ Check date overlap (excluding current record)
            const overlappingDate = await tx.MST_CFG_Work_Engine.findFirst({
                where: {
                    clientId: body.clientId,
                    companyId: body.companyId,
                    documentTypeId: body.documentTypeId,
                    id: { not: existing.id },
                    AND: [
                        {
                            fromDate: { lte: new Date(body.toDate) },
                            toDate: { gte: new Date(body.fromDate) },
                        },
                    ],
                },
            });

            if (overlappingDate) {
                throw AppError.badRequest(
                    "Date range overlaps with another WorkEngine for this document type."
                );
            }

            // 3️⃣ Check value overlaps per level (excluding current record)
            if (Array.isArray(body.levels) && body.levels.length > 0 && body.valueBase === true) {
                // First level must start from 1
                if (body.levels[0].fromValue !== 1) {
                    throw AppError.badRequest(`First level must start from value 1.`);
                }


                for (let i = 0; i < body.levels.length; i++) {
                    const current = body.levels[i];
                    const next = body.levels[i + 1];

                    // Ensure fromValue < toValue
                    if (current.fromValue > current.toValue) {
                        throw AppError.badRequest(
                            `Invalid range for level ${current.levelId}: fromValue (${current.fromValue}) cannot be greater than toValue (${current.toValue}).`
                        );
                    }

                    // Check next level continuity
                    if (next) {
                        const expectedNextFrom = current.toValue + 1;
                        if (next.fromValue !== expectedNextFrom) {
                            throw AppError.badRequest(
                                `Value gap or overlap detected between levels ${current.levelId} and ${next.levelId}. Expected next.fromValue = ${expectedNextFrom}.`
                            );
                        }
                    }
                }
            }

            // 4️⃣ Delete existing child data before create
            await tx.MST_CFG_Work_Engine_Level_Role.deleteMany({
                where: { workEngineLevelId: { in: existing.WorkEngineLevel.map((lvl) => lvl.id) } },
            });

            await tx.MST_CFG_Work_Engine_Level.deleteMany({
                where: { workEngineId: id },
            });

            // 5️⃣ Prepare new levels + roles
            const levels = Array.isArray(body.levels)
                ? body.levels.map((level) => ({
                    levelId: level.levelId,
                    departmentId: level.departmentId,
                    fromValue: level.fromValue,
                    toValue: level.toValue,
                    role: {
                        create: (level.roles || []).map((roleId) => ({ roleId: roleId })),
                    },
                }))
                : [];

            // 6️⃣ Update main record
            const updated = await tx.MST_CFG_Work_Engine.update({
                where: { id },
                data: {
                    documentTypeId: body.documentTypeId,
                    fromDate: body.fromDate,
                    toDate: body.toDate,
                    valueBase: body.valueBase,
                    WorkEngineLevel: {
                        create: levels, // recreate new levels after deleteMany
                    }
                }
            });

            return {
                message: "Work engine data updated successfully",
                data: updated,
            };

        }catch(err){
            throw commonErrorHandler(err , 'WorkEngine' ,'updateData');
        }

    });
};

module.exports = workEngineService;

