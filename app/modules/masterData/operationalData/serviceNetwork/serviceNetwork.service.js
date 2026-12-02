const serviceNetworkService = {};
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

serviceNetworkService.addNetwork = async (prisma,body) => {
    try {
        let networkData = await prisma.MST_OPS_Service_Network.findFirst({
            where: { name: body.name ,
            clientId: body.clientId,
            companyId: body.companyId
            },
        });

        if (networkData) {
            throw AppError.badRequest("Service Network already exists");
        }

        if (Array.isArray(body.network) && body.network.length > 0) {
            body.network = {
                create: body.network.map((networkPoint) => ({
                    from: networkPoint.from,
                    to: networkPoint.to,
                    mode: networkPoint.mode,
                    googleKm : networkPoint.googleKm || 0,
                    routeId: networkPoint.routeId,
                    transitTime: networkPoint.transitTime
                })),
            };
        }else{
            delete body.network;
        }

        return {
            message: 'Service Network added successfully',
            data: await prisma.MST_OPS_Service_Network.create({ data: body })
        }
    } catch (err) {
        throw commonErrorHandler(err , 'Service Network' ,'addNetwork');
    }
}

serviceNetworkService.updateNetwork = async (prisma , body, id) => {
    try {
        let networkData = await prisma.MST_OPS_Service_Network.findUnique({
            where: {id:id},
        });

        if (!networkData) {
            throw AppError.notFound("Service Network not found");
        }

        if (Array.isArray(body.network) &&  (body.network.length === 0 || body.network.length > 0)) {
            body.network = {
                deleteMany: {},
                create: body.network.map((networkPoint) => ({
                    from: networkPoint.from,
                    to: networkPoint.to,
                    mode: networkPoint.mode,
                    googleKm : networkPoint.googleKm || 0,
                    routeId: networkPoint.routeId,
                    transitTime: networkPoint.transitTime
                })),
            };
        }

        return await prisma.MST_OPS_Service_Network.update({
            where: { id:id },
            data: body,
        });

    } catch (err) {
        throw commonErrorHandler(err , 'Service Network' ,'updateNetwork');
    }
}

module.exports = serviceNetworkService;

