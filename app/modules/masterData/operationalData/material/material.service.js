const materialService = {};
const prisma = require('../../../../shared/prisma/prisma');
const commonUtil = require("../../../../shared/helpers/commonUtil"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

materialService.addMaterial = async (body) => {
    try{
        return prisma.$transaction(async (tx) => {
            // Check duplicate
            const materialData = await tx.MST_OPS_Material.findFirst({
                where: {
                    materialName: body.materialName,
                    clientId: body.clientId,
                    companyId: body.companyId
                },
            });

            if (materialData) {
                throw AppError.badRequest("Material already exists");
            }

            // Auto-generate article code
            body.materialCode = await commonUtil.autoGenerateCode("MST_OPS_Material", "MAT", "materialCode", body.clientId , body.companyId);
            body.nameCode = body.materialName + " (" + body.materialCode + ")";
            // Handle skills
            if (Array.isArray(body.Instruction) && body.Instruction.length > 0) {
                body.Instruction = {
                    create: body.Instruction.map((instructionId) => ({
                        instructionId
                    }))
                };
            }

            const created = await tx.MST_OPS_Material.create({data: body});

            return {
                message: 'Material Master added successfully',
                data: created
            };
        });
    }catch (err) {
        throw commonErrorHandler(err , 'Material' ,'addMaterial');
    }

};

materialService.updateMaterial = async (body, id) => {
    try{
        return prisma.$transaction(async (tx) => {

            // Prevent duplicate names (exclude same article)
            const materialData = await tx.MST_OPS_Material.findFirst({
                where:  {id},
            });

            if (!materialData) {
                throw AppError.notFound("Material not found");
            }

            if(body.clientId !== materialData.clientId){
                throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
            }

            body.nameCode = body.materialName + " (" + materialData.materialCode + ")";

            // Replace skills if provided
            if (Array.isArray(body.Instruction) &&  (body.Instruction.length === 0 || body.Instruction.length > 0)) {
                body.Instruction = {
                    deleteMany: {}, // delete all old skills for this article
                    create: body.Instruction.map((instructionId) => ({
                        instructionId
                    }))
                };
            }

            return {
                message: 'Material Master updated successfully',
                data: await tx.MST_OPS_Material.update({
                    where: {id},
                    data: body,
                })
            };
        });
    }catch (err) {
        throw commonErrorHandler(err , 'Material' ,'updateMaterial');
    }
};


module.exports = materialService;

