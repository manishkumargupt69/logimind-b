const postalCodeService = {};
const prisma = require("../../../../../shared/prisma/prisma"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../../shared/errors/AppError');

postalCodeService.addPostalCode = async (body) => {
    try {

        if (Array.isArray(body.area) && body.area.length > 0) {
            body.area = {
                create: body.area.map((areaItem) => ({
                    name: areaItem.name,
                    code: areaItem.code
                })),
            };
        }
        return {
            message: 'PostalCode added successfully',
            data: await prisma.MST_OPS_GEO_PostalCode.create({ data: body }),
        }

    } catch (err) {
        throw commonErrorHandler(err , 'PostalCode' ,'addPostalCode')
    }
};

postalCodeService.updatePostalCode = async (body , id) => {
    try {

        const postalCode = await prisma.MST_OPS_GEO_PostalCode.findUnique({
            where: { id: id }
        });

        if (!postalCode) {
            throw AppError.notFound('PostalCode not found');
        }

        if(body.clientId !== postalCode.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        delete body.id;

        if (Array.isArray(body.area) && body.area.length > 0) {
            body.area = {
                deleteMany: {},
                create: body.area.map((areaItem) => ({
                    name: areaItem.name,
                    code: areaItem.code
                })),
            };
        } else if (body.area !== undefined) {
            delete body.area;
        }

        return await prisma.MST_OPS_GEO_PostalCode.update({
            where: { id: id },
            data: body,
        });

    } catch (err) {
        throw commonErrorHandler(err , 'PostalCode' ,'updatePostalCode')
    }
}

postalCodeService.upsertPostalCodeControl = async (data) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                postalCodeId,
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

            const postalCode = await tx.MST_OPS_GEO_PostalCode_Area.findFirst({
                where: {
                    id: postalCodeId,
                }
            });

            if (!postalCode) {
                throw AppError.notFound('PostalCode not found or you do not have access to it');
            }

            const existingControl = await tx.MST_ADM_GEO_City_ClientWise.findFirst({
                where: {
                    postalCodeId,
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
                        postalCodeId,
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
                    postalCode:      true,
                    deliveryBranch:  true,
                    pickupBranch:    true,
                    hub:             true,
                    salesOffice:     true,
                    company:         true
                }
            });

            return {
                message: 'PostalCode control saved successfully',
                data: finalResult
            };
        });
    } catch (err) {
        throw commonErrorHandler(err , 'PostalCode Control' ,'upsertPostalCodeControl');
    }
}

module.exports = postalCodeService;

