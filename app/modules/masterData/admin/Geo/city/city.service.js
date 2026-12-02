const cityService = {};
const commonErrorHandler = require("../../../../../shared/errors/commonErrorHandler");
const prisma = require("../../../../../shared/prisma/prisma");
const AppError = require('../../../../../shared/errors/AppError');

cityService.upsertCityControl = async (data) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const {
                cityId,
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

            // Check if city exists and client has access to it
            const city = await tx.MST_ADM_GEO_City.findFirst({
                where: {
                    id: cityId,
                    OR: [
                        { clientId: 1000 },    // Super Admin data
                        { clientId: clientId } // Client's own data
                    ]
                }
            });

            if (!city) {
                throw AppError.notFound('City not found or you do not have access to it');
            }

            // Upsert the city control
            const result = await tx.MST_ADM_GEO_City_ClientWise.upsert({
                where: {
                    cityId_companyId_clientId: {
                        cityId,
                        companyId,
                        clientId
                    }
                },
                update: {
                    deliveryBranchId,
                    pickupBranchId,
                    hubId,
                    salesOfficeId,
                    updateBy: createdById,
                    updateAt: new Date()
                },
                create: {
                    cityId,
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

            // Fetch final result with relations
            const finalResult = await tx.MST_ADM_GEO_City_ClientWise.findUnique({
                where: { id: result.id },
                include: {
                    city:           true,
                    deliveryBranch: true,
                    pickupBranch:   true,
                    hub:            true,
                    salesOffice:    true,
                    company:        true
                }
            });

            return {
                message: 'City control saved successfully',
                data: finalResult
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'Quick City Control', 'upsertCityControl');
    }
};

module.exports = cityService;

