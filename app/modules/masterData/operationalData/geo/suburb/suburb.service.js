const suburbService = {};
const prisma = require("../../../../../shared/prisma/prisma"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../../shared/errors/AppError');

suburbService.addSuburb = async (body) => {
    try {

        if (Array.isArray(body.postalCode) && body.postalCode.length > 0) {
            body.postalCode = {
                create: body.postalCode.map((postalCodeAreaId) => ({
                    postalCodeAreaId
                }))
            };
        }
        return {
            message: 'Suburb added successfully',
            data: await prisma.MST_OPS_GEO_Suburb.create({ data: body }),
        }

    } catch (err) {
        throw commonErrorHandler(err , 'Suburb' ,'addSuburb');
    }
};

suburbService.updateSuburb = async (body , id) => {
    try {

        const suburb = await prisma.MST_OPS_GEO_Suburb.findUnique({
            where: { id: id }
        })

        if (!suburb) {
            throw AppError.notFound('Suburb not found');
        }

        if(body.clientId !== suburb.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        body.nameCode = body.name + " (" + suburb.code + ")";

        if (Array.isArray(body.postalCode) && body.postalCode.length > 0) {
            body.postalCode = {
                deleteMany: {},
                create: body.postalCode.map((postalCodeAreaId) => ({
                    postalCodeAreaId
                }))
            };
        }

        return await prisma.MST_OPS_GEO_Suburb.update({
            where: { id:id },
            data: body,
        });

    } catch (err) {
        throw commonErrorHandler(err , 'Suburb' ,'updateSuburb')
    }
}

suburbService.upsertSuburbControl = async (data) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                suburbId,
                deliveryBranchId,
                pickupBranchId,
                hubId,
                salesOfficeId,
                clientId,
                companyId,
                createdBy,
                createdById,
                createdByRole
            } = data;

            const suburb = await tx.MST_OPS_GEO_Suburb.findFirst({
                where: {
                    id: suburbId,
                    OR: [
                        { clientId: 1000 },
                        { clientId: clientId }
                    ]
                }
            });

            if (!suburb) {
                throw AppError.notFound('Suburb not found or you do not have access to it');
            }

            const existingControl = await tx.MST_ADM_GEO_City_ClientWise.findFirst({
                where: {
                    suburbId,
                    companyId,
                    clientId
                },
                select: { id: true }
            });

            let result;
            if (existingControl) {
                result = await tx.MST_ADM_GEO_City_ClientWise.update({
                    where: { id: existingControl.id },
                    data: {
                        deliveryBranchId,
                        pickupBranchId,
                        hubId,
                        salesOfficeId,
                        updateBy: createdById,
                        updateAt: new Date()
                    }
                });
            } else {
                result = await tx.MST_ADM_GEO_City_ClientWise.create({
                    data: {
                        suburbId,
                        deliveryBranchId,
                        pickupBranchId,
                        hubId,
                        salesOfficeId,
                        clientId,
                        companyId,
                        createdBy,
                        createdById,
                        createdByRole
                    }
                });
            }

            const finalResult = await tx.MST_ADM_GEO_City_ClientWise.findUnique({
                where: { id: result.id },
                include: {
                    suburb:          true,
                    deliveryBranch:  true,
                    pickupBranch:    true,
                    hub:             true,
                    salesOffice:     true,
                    company:         true
                }
            });

            return {
                message: 'Suburb control saved successfully',
                data: finalResult
            };
        });
    } catch (err) {
        throw commonErrorHandler(err , 'Suburb Control' ,'upsertSuburbControl');
    }
}

module.exports = suburbService;

