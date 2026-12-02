const consignorConsigneeService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const AppError = require('../../../../shared/errors/AppError');

consignorConsigneeService.addConsignorConsignee = async (body) => {
    try{
        return await prisma.$transaction(async (tx) => {
            let cnsData = await tx.MST_OPS_Consignor_Consignee.findFirst({
                where: { name: body.name, clientId: body.clientId, companyId: body.companyId },
            });

            if (cnsData) {
                throw AppError.badRequest("ConsignorConsignee already exists");
            }

            body.code = await commonUtil.autoGenerateCode(
                "MST_OPS_Consignor_Consignee",
                "CNS",
                "code",
                body.clientId,
                body.companyId
            );

            body.nameCode = body.name + " (" + body.code + ")";


            // Create
            const created = await tx.MST_OPS_Consignor_Consignee.create({ data: body });
            // Fetch with relations
            const result = await tx.MST_OPS_Consignor_Consignee.findUnique({
                where: { id: created.id },
                include: {
                    city: true,
                    state: true,
                    postalCode: true,
                }
            });

            return {
                message: "Customer added successfully",
                data: result,
            };
        });
    }catch(err){
        throw commonErrorHandler(err , 'ConsignorConsignee' ,'addConsignorConsignee');
    }

};

consignorConsigneeService.updateConsignorConsignee = async (body , id) => {
    try {
        let cnsData = await prisma.MST_OPS_Consignor_Consignee.findUnique({
            where: {id:id},
        });

        if (!cnsData) {
            throw AppError.notFound("ConsignorConsignee not found");
        }

        if(body.clientId !== cnsData.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        body.nameCode = body.name + " (" + cnsData.code + ")";

        // Update ConsignorConsignee
        await prisma.MST_OPS_Consignor_Consignee.update({
            where: { id:id },
            data: body,
        });

        return await prisma.MST_OPS_Consignor_Consignee.findUnique({
            where: { id:id },
            include: {
                city: true,
                state: true,
                postalCode: true
            }
        });

    } catch (err) {
        throw commonErrorHandler(err , 'ConsignorConsignee' ,'updateConsignorConsignee');
    }
}


module.exports = consignorConsigneeService;

