const zoneService = {};
const prisma = require("../../../../../shared/prisma/prisma");
const commonUtility = require("../../../../../shared/helpers/commonUtility"); // Adjust the path as necessary
const commonErrorHandler = require("../../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../../shared/errors/AppError');

zoneService.addZone = async (body) => {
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
            message: 'Zone added successfully',
            data: await prisma.MST_OPS_GEO_Zone.create({ data: body }),
        }

    } catch (err) {
        throw commonErrorHandler(err , 'Zone' ,'addZone');
    }
};

zoneService.updateZone = async (body , id) => {
    try {

        const zone = await prisma.MST_OPS_GEO_Zone.findUnique({
            where: { id: id }
        })

        if (!zone) {
            throw AppError.notFound('Zone not found');
        }

        if(body.clientId !== zone.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        body.nameCode = body.name + " (" + zone.code + ")";

        const geoField = commonUtility.fetchGeoField(body.geoType); // e.g., "countryId"

        if (Array.isArray(body.geo) && body.geo.length > 0) {
            body.geo = {
                deleteMany: {},
                create: body.geo.map((geoValue) => ({
                    [geoField]: geoValue  // dynamically assign geo field
                })),
            };
        }

        return await prisma.MST_OPS_GEO_Zone.update({
            where: { id:id },
            data: body,
        });

    } catch (err) {
        throw commonErrorHandler(err , 'Zone' ,'updateZone');
    }
}

module.exports = zoneService;

