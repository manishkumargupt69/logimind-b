const shipPointService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const AppError = require('../../../../shared/errors/AppError');

const normalizeShipPointPayload = (body = {}) => {
    const payload = { ...body };

    // Support geofencingStatus alias
    if (payload.geofencingStatus !== undefined && payload.Geofencing === undefined) {
        payload.Geofencing = payload.geofencingStatus;
    }
    delete payload.geofencingStatus;

    // Support legacy/alternate names fallback into geofencePolygon
    if (payload.geofencePolygon === undefined) {
        if (payload.geofenceCoordinates !== undefined) {
            payload.geofencePolygon = payload.geofenceCoordinates;
        } else if (payload.geofendeCoordinates !== undefined) {
            payload.geofencePolygon = payload.geofendeCoordinates;
        }
    }

    // Parse geofencePolygon if sent as stringified JSON
    if (typeof payload.geofencePolygon === "string" && payload.geofencePolygon.trim()) {
        try {
            payload.geofencePolygon = JSON.parse(payload.geofencePolygon);
        } catch (e) {
            // keep as is if parse fails
        }
    } else if (payload.geofencePolygon === "") {
        payload.geofencePolygon = null;
    }

    // Handle geofenceShape
    if (payload.geofenceShape !== undefined) {
        if (payload.geofenceShape === "") {
            payload.geofenceShape = null;
        }
    }

    // Handle geofenceType
    if (payload.geofenceType !== undefined && payload.geofenceType === "") {
        payload.geofenceType = null;
    }

    // Clean up legacy fields that are no longer in MST_OPS_ShipPoint schema
    delete payload.geofenceCoordinates;
    delete payload.geofendeCoordinates;
    delete payload.geofenceRadius;

    return payload;
};

shipPointService.addShipPoint = async (rawBody) => {
    try {
        const body = normalizeShipPointPayload(rawBody);
        return await prisma.$transaction(async (tx) => {
            let shipPointData = await tx.MST_OPS_ShipPoint.findFirst({
                where: { name: body.name, clientId: body.clientId, companyId: body.companyId },
            });

            if (shipPointData) {
                throw AppError.badRequest("ShipPoint already exists");
            }

            // Check whether type is Consignor-Consignee
            let isConsignorConsignee = false;
            if (body.typeId) {
                const typeRecord = await tx.MST_GBL_GeneralCode.findUnique({
                    where: { id: body.typeId }
                });
                if (typeRecord) {
                    const typeValue = (typeRecord.codeValue || "").trim().toLowerCase();
                    isConsignorConsignee = typeValue === "consignor-consignee" || typeValue === "consignor consignee";
                }
            } else if (typeof body.type === "string") {
                const typeValue = body.type.trim().toLowerCase();
                isConsignorConsignee = typeValue === "consignor-consignee" || typeValue === "consignor consignee";
            }

            const isAutoCodeFalse = body.autoCodeGenerated === false || body.autoCodeGenerated === "false";

            if (isAutoCodeFalse) {
                if (!isConsignorConsignee) {
                    throw AppError.badRequest("Manual code is only allowed when type is Consignor-Consignee");
                }

                const manualCode = body.code || body.shipPointCode;
                if (!manualCode || !String(manualCode).trim()) {
                    throw AppError.badRequest("code is required when autoCodeGenerated is false");
                }

                const trimmedCode = String(manualCode).trim();
                const existingCode = await tx.MST_OPS_ShipPoint.findFirst({
                    where: {
                        code: trimmedCode,
                        clientId: body.clientId,
                        companyId: body.companyId,
                        deleted: false,
                    },
                });

                if (existingCode) {
                    throw AppError.badRequest(`ShipPoint with code '${trimmedCode}' already exists`);
                }

                body.code = trimmedCode;
                body.autoCodeGenerated = false;
            } else {
                body.code = await commonUtil.autoGenerateCode(
                    "MST_OPS_ShipPoint",
                    "SHIP",
                    "code",
                    body.clientId,
                    body.companyId
                );
                body.autoCodeGenerated = true;
            }

            delete body.shipPointCode;

            body.nameCode = body.name + " (" + body.code + ")";

            // Create
            const created = await tx.MST_OPS_ShipPoint.create({ data: body });
            // Fetch with relations
            const result = await tx.MST_OPS_ShipPoint.findUnique({
                where: { id: created.id },
                include: {
                    city: {
                        include: {
                            clientWiseCity: {
                                include: {
                                    pickupBranch: true,
                                    deliveryBranch: true,
                                }
                            }
                        }
                    },
                    state: true,
                    postalCode: true,
                }
            });

            return {
                message: "ShipPoint added successfully",
                data: result,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'ShipPoint', 'addShipPoint');
    }
};

shipPointService.updateShipPoint = async (rawBody, id) => {
    try {
        const body = normalizeShipPointPayload(rawBody);
        delete body.autoCodeGenerated;
        delete body.shipPointCode;
        let cnsData = await prisma.MST_OPS_ShipPoint.findUnique({
            where: { id: id },
        });

        if (!cnsData) {
            throw AppError.notFound("ShipPoint not found");
        }

        if (body.clientId !== cnsData.clientId) {
            throw AppError.forbidden("You are not authorized to update this Record. Please contact your admin.");
        }

        body.nameCode = body.name + " (" + cnsData.code + ")";

        // Update ShipPoint
        await prisma.MST_OPS_ShipPoint.update({
            where: { id: id },
            data: body,
        });

        return await prisma.MST_OPS_ShipPoint.findUnique({
            where: { id: id },
            include: {
                city: {
                    include: {
                        clientWiseCity: {
                            include: {
                                pickupBranch: true,
                                deliveryBranch: true,
                            }
                        }
                    }
                },
                state: true,
                postalCode: true
            }
        });

    } catch (err) {
        throw commonErrorHandler(err, 'ShipPoint', 'updateShipPoint');
    }
};

module.exports = shipPointService;
