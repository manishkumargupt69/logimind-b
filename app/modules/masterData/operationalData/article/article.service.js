const articleService = {};
const prisma = require('../../../../shared/prisma/prisma');
const commonUtil = require("../../../../shared/helpers/commonUtil"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

articleService.addArticle = async (body) => {
    try{
        return prisma.$transaction(async (tx) => {

            // Check duplicate
            const articleData = await tx.MST_OPS_Article.findFirst({
                where: {
                    articleName: body.articleName,
                    clientId: body.clientId,
                    companyId: body.companyId
                },
            });

            if (articleData) {
                throw AppError.badRequest("Article already exists");
            }

            // Auto-generate article code
            body.articleCode = await commonUtil.autoGenerateCode("MST_OPS_Article", "ART", "articleCode", body.clientId , body.companyId);

            body.nameCode = body.articleName + " (" + body.articleCode + ")";
            // Handle packing materials
            if (Array.isArray(body.packingMaterials) &&  (body.packingMaterials.length === 0 || body.packingMaterials.length > 0)) {
                body.packingMaterials = {
                    create: body.packingMaterials.map((packingMaterial) => ({
                        itemId: packingMaterial.itemId,
                        requiredUom: packingMaterial.requiredUom,
                        requiredQty: packingMaterial.requiredQty,
                        remark: packingMaterial.remark,
                        consigneeCountryId: packingMaterial.consigneeCountryId || null,
                        itemSubGroupId: packingMaterial.itemSubGroupId || null
                    })),
                };
            }

            // Handle skills
            if (Array.isArray(body.skills) &&  (body.skills.length === 0 || body.skills.length > 0)) {
                body.skills = {
                    create: body.skills.map((skillId) => ({
                        skillId
                    }))
                };
            }

            const created = await tx.MST_OPS_Article.create({data: body});

            return {
                message: 'Article added successfully',
                data: created,
            };
        });
    }catch (err) {
        throw commonErrorHandler(err , 'Article' ,'addArticle');
    }

};

articleService.updateArticle = async (body, id) => {
    try{
        return prisma.$transaction(async (tx) => {
                // Prevent duplicate names (exclude same article)

                const articleData = await tx.MST_OPS_Article.findFirst({
                    where: { id }
                });

                if (!articleData) {
                    throw AppError.notFound("Article not found");
                }

                if(body.clientId !== articleData.clientId){
                    throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
                }

                body.nameCode = body.articleName + " (" + articleData.articleCode + ")";

                // Handle packing materials
                if (Array.isArray(body.packingMaterials) &&  (body.packingMaterials.length === 0 || body.packingMaterials.length > 0)) {
                    body.packingMaterials = {
                        deleteMany: {},
                        create: body.packingMaterials.map((packingMaterial) => ({
                            itemId: packingMaterial.itemId,
                            requiredUom: packingMaterial.requiredUom || null,
                            requiredQty: packingMaterial.requiredQty,
                            remarks: packingMaterial.remarks || packingMaterial.remark || null,
                            consigneeCountryId: packingMaterial.consigneeCountryId || null,
                            itemSubGroupId: packingMaterial.itemSubGroupId || null
                        })),
                    };
                }

                // Handle skills
                if (Array.isArray(body.skills) &&  (body.skills.length === 0 || body.skills.length > 0)) {
                    body.skills = {
                        deleteMany: {},
                        create: body.skills.map((skillId) => ({
                            skillId
                        }))
                    };
                }

                const  update = await tx.MST_OPS_Article.update({where: {id:id},
                    data: body})

                return {
                    message: 'Article updated successfully',
                    data: update
                }
        });
    }catch (err) {
        throw commonErrorHandler(err , 'Article' ,'updateArticle');
    }

};

module.exports = articleService;

