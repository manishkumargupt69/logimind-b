const subZoneService = {};
const prisma = require("../../../../../shared/prisma/prisma");
const commonUtility = require("../../../../../shared/helpers/commonUtility"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../../shared/errors/AppError');

subZoneService.addSubZone = async (body) => {
    try {

        const geoField = commonUtility.fetchGeoField(body.geoType); // e.g., "countryId"

        if (Array.isArray(body.geo) && body.geo.length > 0) {
            body.geo = {
                create: body.geo.map((geoValue) => ({
                    [geoField]: geoValue,  // dynamically assign geo field
                })),
            };
        }

        return {
            message: 'SubZone added successfully',
            data: await prisma.MST_OPS_GEO_SubZone.create({ data: body }),
        }

    } catch (err) {
        throw commonErrorHandler(err , 'SubZone' ,'addSubZone');
    }
};

subZoneService.updateSubZone = async (body , id) => {
    try {

        const subZone = await prisma.MST_OPS_GEO_SubZone.findUnique({
            where: { id: id }
        })

        if (!subZone) {
            throw AppError.notFound('SubZone not found');
        }

        if(body.clientId !== subZone.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        body.nameCode = body.name + " (" + subZone.code + ")";

        const geoField = commonUtility.fetchGeoField(body.geoType); // e.g., "countryId"

        if (Array.isArray(body.geo) && body.geo.length > 0) {
            body.geo = {
                deleteMany: {},
                create: body.geo.map((geoValue) => ({
                    [geoField]: geoValue,  // dynamically assign geo field

                })),
            };
        }

        return await prisma.MST_OPS_GEO_SubZone.update({
            where: { id:id },
            data: body,
        });

    } catch (err) {
        throw commonErrorHandler(err , 'SubZone' ,'updateSubZone');
    }
}

module.exports = subZoneService;

