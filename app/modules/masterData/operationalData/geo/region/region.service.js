const regionService = {};
const commonUtility = require("../../../../../shared/helpers/commonUtility"); // Adjust the path as necessary
const prisma = require("../../../../../shared/prisma/prisma"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../../shared/errors/AppError');

regionService.addRegion = async (body) => {
    try {
        const geoField = commonUtility.fetchGeoField(body.geoType); // e.g., "countryId"
        if (Array.isArray(body.geo) && body.geo.length > 0 && geoField) {
            body.geo = {
                create: body.geo.map((geoValue) => ({
                    [geoField]: geoValue,  // dynamically assign geo field
                })),
            };
        }

        return {
            message: 'Region added successfully',
            data: await prisma.MST_OPS_GEO_Region.create({ data: body }),
        }

    } catch (err) {
        throw commonErrorHandler(err , 'Region' ,'addRegion');
    }
};

regionService.updateRegion = async (body , id) => {
    try {

        const region = await prisma.MST_OPS_GEO_Region.findUnique({
            where: { id: id }
        })

        if (!region) {
            throw AppError.notFound('Region not found');
        }

        if(body.clientId !== region.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        body.nameCode = body.name + " (" + region.code + ")";

        const geoField = commonUtility.fetchGeoField(body.geoType); // e.g., "countryId"

        if (Array.isArray(body.geo) && body.geo.length > 0) {
            body.geo = {
                deleteMany: {},
                create: body.geo.map(geoValue => ({
                    [geoField]: geoValue,  // dynamically assign geo field
                })),
            };
        }

        return await prisma.MST_OPS_GEO_Region.update({
            where: { id:id },
            data: body,
        });

    } catch (err) {
        throw commonErrorHandler(err , 'Region' ,'updateRegion');
    }
}

module.exports = regionService;

