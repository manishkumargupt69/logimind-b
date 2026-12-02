const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const AppError = require("../../../../shared/errors/AppError");
const {
    mapBranchTypes,
    mapBranchTypesForUpdate,
} = require("./location.mapper");

const locationService = {};

// ─── Branch fields allowed for create/update ─────────────────────────────────
const pickBranchFields = (body) => ({
    branchName: body.branchName,
    branchCode: body.branchCode,
    nameCode: body.nameCode,
    branchAddress1: body.branchAddress1,
    branchAddress2: body.branchAddress2,
    branchOpenDate: body.branchOpenDate,
    branchManagerId: body.branchManagerId,
    cityId: body.cityId,
    stateId: body.stateId,
    postalCodeId: body.postalCodeId,
    contactPerson: body.contactPerson,
    contactPhone: body.contactPhone,
    contactEmail: body.contactEmail,
    latitude: body.latitude,
    longitude: body.longitude,
    clientId: body.clientId,
    companyId: body.companyId,
    createdBy: body.createdBy,
    createdById: body.createdById,
    createdByRole: body.createdByRole,
    branchStatusId: body.branchStatusId,
    zoneId: body.zoneId,
    countryId: body.countryId,
    branchTypes: body.branchTypes,
});

const normalizeOfferedServices = (offeredService = []) => {
    if (!Array.isArray(offeredService)) return [];

    const normalized = offeredService
        .map((item) => {
            if (typeof item === "string") return item;
            if (item && typeof item === "object") {
                return item.serviceId || item.id || null;
            }
            return null;
        })
        .filter(Boolean);

    return [...new Set(normalized)];
};

const normalizeBranchTypeIds = (branchTypes = []) => {
    if (!Array.isArray(branchTypes)) return [];

    const normalized = branchTypes
        .map((item) => {
            if (typeof item === "string") return item.trim();
            if (item && typeof item === "object") {
                return String(item.typeId || item.id || "").trim();
            }
            return "";
        })
        .filter(Boolean);

    return [...new Set(normalized)];
};

const extractBranchTypePayload = (body = {}) => {
    if (Array.isArray(body.branchTypes)) {
        return normalizeBranchTypeIds(body.branchTypes);
    }

    return [];
};

const attachBranchTypesPayload = (body, isUpdate = false) => {
    const branchTypeIds = extractBranchTypePayload(body);

    if (!branchTypeIds.length) {
        delete body.branchTypes;
        return branchTypeIds;
    }

    body.branchTypes = isUpdate
        ? mapBranchTypesForUpdate(branchTypeIds)
        : mapBranchTypes(branchTypeIds);

    return branchTypeIds;
};

const resolveBranchShipPointTypeId = async (tx) => {
    const type = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "BranchType",
            codeValue: { equals: "Branch", mode: "insensitive" },
            deleted: false,
        },
        select: { id: true }
    });

    if (!type?.id) {
        throw AppError.badRequest("ShipPoint type 'Branch' not found");
    }

    return type.id;
};


const syncOfferedServices = async (tx, branchId, offeredService) => {
    if (!Array.isArray(offeredService)) return;

    const serviceIds = normalizeOfferedServices(offeredService);

    await tx.MST_ADM_Branch_Offered_Service.deleteMany({
        where: { branchId }
    });

    if (!serviceIds.length) return;

    await tx.MST_ADM_Branch_Offered_Service.createMany({
        data: serviceIds.map((serviceId) => ({
            branchId,
            serviceId
        })),
        skipDuplicates: true
    });
};

locationService.addLocation = async (body) => {
    return prisma.$transaction(async (tx) => {
        const branchTypeIds = attachBranchTypesPayload(body, false);
        const shipPointTypeId = await resolveBranchShipPointTypeId(tx);

        if (!branchTypeIds.length) {
            throw AppError.badRequest("branchTypes is required");
        }

        body.nameCode = `${body.branchName} (${body.branchCode})`;

        // ✅ Only valid branch fields sent to Prisma
        const branch = await tx.MST_ADM_Branch.create({
            data: pickBranchFields(body)
        });

        await syncOfferedServices(tx, branch.id, body.offeredService);

        const shipCode = await commonUtil.autoGenerateCode(
            "MST_OPS_ShipPoint",
            "SHIP",
            "code",
            body.clientId,
            body.companyId,
            tx                  // ← tx passed
        );

        await tx.MST_OPS_ShipPoint.create({
            data: {
                name: body.branchName,
                typeId: shipPointTypeId,
                address1: body.branchAddress1,
                address2: body.branchAddress2,
                cityId: body.cityId,
                stateId: body.stateId,
                postalCodeId: body.postalCodeId,
                contactPerson: body.contactPerson,
                contactPhone: body.contactPhone,
                contactEmail: body.contactEmail,
                latitude: body.latitude,
                longitude: body.longitude,
                branchId: branch.id,
                clientId: body.clientId,
                companyId: body.companyId,
                createdBy: body.createdBy,
                createdById: body.createdById,
                createdByRole: body.createdByRole,
                Geofencing: body.geofencingStatus || "NO",
                code: shipCode,
                nameCode: `${body.branchName} (${shipCode})`
            }
        });

        return {
            message: "Location created successfully",
            data: branch
        };
    });
};

locationService.updateLocation = async (body, id) => {
    return prisma.$transaction(async (tx) => {
        const existingLocation = await tx.MST_ADM_Branch.findUnique({
            where: { id },
            select: {
                branchName: true,
                branchCode: true,
                branchTypes: {
                    select: {
                        typeId: true,
                    }
                }
            }
        });

        if (!existingLocation) {
            throw AppError.notFound("Location not found");
        }

        const existingBranchTypeIds = existingLocation.branchTypes.map((item) => item.typeId);

        const incomingBranchTypeIds = extractBranchTypePayload(body);

        if (!existingBranchTypeIds.length && !incomingBranchTypeIds.length) {
            throw AppError.badRequest("branchTypes is required");
        }
        attachBranchTypesPayload(body, true);

        const shipPointTypeId = await resolveBranchShipPointTypeId(tx);

        body.nameCode = `${body.branchName || existingLocation?.branchName} (${body.branchCode || existingLocation?.branchCode})`;

        // ✅ Sanitized body — no extra keys that could crash Prisma
        const updatedLocation = await tx.MST_ADM_Branch.update({
            where: {id},
            data: pickBranchFields(body)
        });

        await syncOfferedServices(tx, id, body.offeredService);

        await locationService.syncShipPoint({
            tx,
            locationData: {
                ...updatedLocation,
                shipPointTypeId,
                updateBy: body.updateBy,
                updateByName: body.updateByName,
                updateByRole: body.updateByRole,
            }
        });

        return {
            message: "Location updated successfully",
            data: updatedLocation
        };
    });
};

locationService.syncShipPoint = async ({tx, locationData}) => {
    const existingShipPoint = await tx.MST_OPS_ShipPoint.findFirst({
        where: {branchId: locationData.id}
    });

    if (existingShipPoint) {
        // ── ShipPoint exists → UPDATE ─────────────────────────────────
        await tx.MST_OPS_ShipPoint.update({
            where: {id: existingShipPoint.id},
            data: {
                name: locationData.branchName,
                typeId: locationData.shipPointTypeId,
                address1: locationData.branchAddress1,
                address2: locationData.branchAddress2,
                cityId: locationData.cityId,
                stateId: locationData.stateId,
                postalCodeId: locationData.postalCodeId,
                contactPerson: locationData.contactPerson,
                contactPhone: locationData.contactPhone,
                contactEmail: locationData.contactEmail,
                latitude: locationData.latitude,
                longitude: locationData.longitude,
                nameCode: `${locationData.branchName} (${existingShipPoint.code})`,
                updateAt: new Date(),
                updateBy: locationData.updateBy
            }
        });
    } else {
        // ── ShipPoint missing → CREATE ────────────────────────────────
        // ✅ tx passed — stays atomic within parent transaction
        const code = await commonUtil.autoGenerateCode(
            "MST_OPS_ShipPoint",
            "SHIP",
            "code",
            locationData.clientId || 1000,
            locationData.companyId,
            tx                  // ← tx passed
        );

        await tx.MST_OPS_ShipPoint.create({
            data: {
                name: locationData.branchName,
                typeId: locationData.shipPointTypeId,
                address1: locationData.branchAddress1,
                address2: locationData.branchAddress2,
                cityId: locationData.cityId,
                stateId: locationData.stateId,
                postalCodeId: locationData.postalCodeId,
                contactPerson: locationData.contactPerson,
                contactPhone: locationData.contactPhone,
                contactEmail: locationData.contactEmail,
                branchId: locationData.id,
                latitude: locationData.latitude,
                longitude: locationData.longitude,
                clientId: locationData.clientId || 1000,
                companyId: locationData.companyId,
                createdBy: locationData.updateByName || locationData.createdBy,
                createdById: locationData.updateBy || locationData.createdById,
                createdByRole: locationData.updateByRole || locationData.createdByRole,
                Geofencing: locationData.geofencingStatus || "NO",
                code,
                nameCode: `${locationData.branchName} (${code})`
            }
        });
    }

    return true;
};

module.exports = locationService;
