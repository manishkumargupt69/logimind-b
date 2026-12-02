const transportRouteService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const normalizeRoutePayload = (body = {}) => {
    const payload = { ...body };
    delete payload.via;

    const resolvedTransportModeId = payload.transportModeId || payload.transportMode || null;
    if (!resolvedTransportModeId) {
        throw AppError.badRequest('transportMode is required.');
    }

    payload.transportModeId = resolvedTransportModeId;
    delete payload.transportMode;

    const resolvedGeoTypeId = payload.geoTypeId || payload.geoType || null;
    if (!resolvedGeoTypeId) {
        throw AppError.badRequest('geoTypeId is required.');
    }

    payload.geoTypeId = resolvedGeoTypeId;
    delete payload.geoType;

    return payload;
};

transportRouteService.addTransport = async (body) => {
    try {
        let transportData = await prisma.MST_OPS_Route.findFirst({
            where: {
                name: body.name,
                clientId: body.clientId,
                companyId: body.companyId
            },
        });

        if (transportData) {
            throw AppError.badRequest("Transport already exists");
        }

        const payload = normalizeRoutePayload(body);
        const viaRows = Array.isArray(body.via) ? body.via : [];

        const createdRoute = await prisma.$transaction(async (tx) => {
            const route = await tx.MST_OPS_Route.create({ data: payload });

            if (viaRows.length) {
                await tx.MST_OPS_Route_Via.createMany({
                    data: viaRows.map((viaPoint) => ({
                        from: viaPoint.from,
                        to: viaPoint.to,
                        kilometers: viaPoint.kilometers,
                        transportRouteId: route.id,
                    })),
                });
            }

            return route;
        });

        return {
            message: 'Transport added successfully',
            data: {
                data: createdRoute
            },
        }
    } catch (err) {
        throw commonErrorHandler(err , 'Transport' ,'addTransport')
    }
};

transportRouteService.updateTransport = async (body , id) => {
    try {
        let transportData = await prisma.MST_OPS_Route.findUnique({
            where: {id:id},
        });

        if (!transportData) {
            throw AppError.notFound("Transport not found");
        }

        if(body.clientId !== transportData.clientId){
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        const payload = normalizeRoutePayload(body);
        const viaRows = Array.isArray(body.via) ? body.via : null;

        return await prisma.$transaction(async (tx) => {
            const updatedRoute = await tx.MST_OPS_Route.update({
                where: { id:id },
                data: payload,
            });

            if (viaRows) {
                await tx.MST_OPS_Route_Via.deleteMany({
                    where: { transportRouteId: id },
                });

                if (viaRows.length) {
                    await tx.MST_OPS_Route_Via.createMany({
                        data: viaRows.map((viaPoint) => ({
                            from: viaPoint.from,
                            to: viaPoint.to,
                            kilometers: viaPoint.kilometers,
                            transportRouteId: id,
                        })),
                    });
                }
            }

            return updatedRoute;
        });

    } catch (err) {
        throw commonErrorHandler(err , 'Transport' ,'updateTransport')
    }
}

module.exports = transportRouteService;

