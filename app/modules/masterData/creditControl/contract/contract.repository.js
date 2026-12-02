const prisma = require("../../../../shared/prisma/prisma");

function findOverlap(tx, where) {
    return tx.CNB_Contract_Header.findFirst({ where });
}

function findByName(tx, contractName, clientId, companyId) {
    return tx.CNB_Contract_Header.findFirst({
        where: {
            contractName,
            clientId,
            companyId,
        },
    });
}

function findStatusByCodeValue(tx, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "ContractStatus",
            codeValue,
        },
    });
}

function createContract(tx, data) {
    return tx.CNB_Contract_Header.create({ data });
}

function findContractById(tx, id) {
    return tx.CNB_Contract_Header.findUnique({ where: { id } });
}

function updateContract(tx, id, data) {
    return tx.CNB_Contract_Header.update({
        where: { id },
        data,
    });
}

function findServicesByNames(names) {
    if (!names.length) {
        return [];
    }

    return prisma.MST_OPS_Service.findMany({
        where: { serviceName: { itemName: { in: names, mode: "insensitive" } } },
        select: { id: true, serviceName: { select: { itemName: true } } },
    });
}

function findSubServicesByNames(names) {
    if (!names.length) {
        return [];
    }

    return prisma.MST_OPS_Sub_Service.findMany({
        where: { subServiceName: { itemName: { in: names, mode: "insensitive" } } },
        select: { id: true, serviceMasterId: true, subServiceName: { select: { itemName: true } } },
    });
}

function findMaterialsByNames(names) {
    if (!names.length) {
        return [];
    }

    return prisma.MST_OPS_Material.findMany({
        where: { materialName: { in: names, mode: "insensitive" } },
        select: { id: true, materialName: true },
    });
}

function findMaterialsGroupsByNames(names) {
    if (!names.length) {
        return [];
    }
    return prisma.MST_GBL_GeneralCode.findMany({
        where: { codeValue: { in: names, mode: "insensitive" } },
        select: { id: true, codeValue: true },
    });
}

function findVehicleTypesByNames(names) {
    if (!names.length) {
        return [];
    }

    return prisma.MST_FLT_Vehicle_Type.findMany({
        where: { vehicleType: { in: names, mode: "insensitive" } },
        select: { id: true, vehicleType: true },
    });
}

function findChargeTypesByNames(names) {
    if (!names.length) {
        return [];
    }

    return prisma.MST_INV_Item.findMany({
        where: {
            itemName: { in: names, mode: "insensitive" },
            goodsService: { codeValue: "Services" },
        },
        select: { id: true, itemName: true },
    });
}

function findUomsByOptions(options) {
    if (!options.length) {
        return [];
    }

    const normalizedOptions = new Set(options.map((option) => String(option || "").trim().toLowerCase()).filter(Boolean));

    return prisma.MST_GBL_UOM.findMany({
        where: { deleted: false },
        select: { id: true, options: true },
    }).then((rows) => rows.filter((row) => {
        const rowOptions = Array.isArray(row.options) ? row.options : row.options?.labels || [];
        return rowOptions.some((option) => {
            const value = typeof option === "object" && option !== null
                ? option.value || option.option || option.label || option.name
                : option;
            const aliasName = typeof option === "object" && option !== null
                ? option.aliasName || option.alias || option.valueAlias
                : null;

            return normalizedOptions.has(String(value || "").trim().toLowerCase())
                || normalizedOptions.has(String(aliasName || "").trim().toLowerCase());
        });
    }));
}

function findGeoRecords(modelName, nameField, names) {
    return prisma[modelName].findMany({
        where: { [nameField]: { in: names, mode: "insensitive" } },
        select: { id: true, [nameField]: true },
    });
}

function findDeliveryZones(names, clientId, companyId) {
    if (!names.length) {
        return [];
    }

    return prisma.MST_ADM_ODA.findMany({
        where: {
            odaName: { in: names, mode: "insensitive" },
            clientId,
            companyId,
        },
        select: {
            id: true,
            odaName: true,
            zoneType: { select: { id: true, codeValue: true } },
        },
    });
}

module.exports = {
    findOverlap,
    findByName,
    findStatusByCodeValue,
    createContract,
    findContractById,
    updateContract,
    findServicesByNames,
    findSubServicesByNames,
    findMaterialsByNames,
    findVehicleTypesByNames,
    findChargeTypesByNames,
    findUomsByOptions,
    findGeoRecords,
    findDeliveryZones,
    findMaterialsGroupsByNames,
};

