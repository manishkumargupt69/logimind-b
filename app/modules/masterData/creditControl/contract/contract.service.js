const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const CommonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const contractRepository = require("./contract.repository");
const {
    prepareContractNestedData,
    prepareContractUpdateData,
    buildMap,
    collectUnique,
    collectUniqueFromCSV,
} = require("./contract.mapper");
const prisma = require("../../../../shared/prisma/prisma");
const statusHandlerService = require("../../configuration/statusHandler/statusHandler.service");

const contractService = {};

const getUomOptionLookupValues = (option) => {
    if (option && typeof option === "object" && !Array.isArray(option)) {
        return [
            option.value,
            option.option,
            option.label,
            option.name,
            option.aliasName,
            option.alias,
            option.valueAlias,
        ]
            .map((value) => String(value || "").trim().toLowerCase())
            .filter(Boolean);
    }

    const value = String(option || "").trim().toLowerCase();
    return value ? [value] : [];
};

const parseListValue = (value) => {
    if (Array.isArray(value)) {
        return value.map((item) => String(item || "").trim()).filter(Boolean);
    }

    if (!value) {
        return [];
    }

    return String(value).split(",").map((item) => item.trim()).filter(Boolean);
};

async function bulkLookupGeoNames(rows, nameField, geoTypeField = "geoType") {
    const byType = {};
    for (const row of rows) {
        const name = row[nameField];
        const type = (row[geoTypeField] || row.fromGeoType || row.toGeoType || row.geoType || "").toLowerCase();
        if (!name || !type) {
            continue;
        }

        if (!byType[type]) {
            byType[type] = new Set();
        }

        byType[type].add(name.trim());
    }

    const resultMap = new Map();
    const geoTypeToModel = {
        city: { model: "MST_ADM_GEO_City", nameField: "name" },
        state: { model: "MST_ADM_GEO_State", nameField: "name" },
        region: { model: "MST_OPS_GEO_Region", nameField: "name" },
        zone: { model: "MST_OPS_GEO_Zone", nameField: "name" },
        subzone: { model: "MST_OPS_GEO_SubZone", nameField: "name" },
        postalcode: { model: "MST_OPS_GEO_PostalCode_Area", nameField: "code" },
        suburb: { model: "MST_OPS_GEO_Suburb", nameField: "name" },
        country: { model: "MST_ADM_GEO_Country", nameField: "name" },
        shippoint: { model: "MST_OPS_ShipPoint", nameField: "name" },
    };

    await Promise.all(
        Object.entries(byType).map(async ([type, namesSet]) => {
            const config = geoTypeToModel[type];
            if (!config) {
                return;
            }

            const records = await contractRepository.findGeoRecords(config.model, config.nameField, [...namesSet]);
            for (const record of records) {
                const geoName = record[config.nameField];
                resultMap.set(`${type}::${String(geoName || "").trim().toLowerCase()}`, {
                    id: record.id,
                    name: geoName,
                });
            }
        }),
    );

    return resultMap;
}

async function bulkLookupDeliveryZones(names, clientId, companyId) {
    const records = await contractRepository.findDeliveryZones(names, clientId, companyId);
    const map = new Map();

    for (const record of records) {
        map.set(record.odaName.toLowerCase(), {
            id: record.id,
            name: record.odaName,
            zoneType: record.zoneType?.codeValue || null,
        });
    }

    return map;
}

function buildContractOverlapWhere(body, excludeId = null) {
    const overlapWhere = {
        standardContract: body.standardContract || false,
        clientId: body.clientId,
        companyId: body.companyId,
        type: body.type,
        contractStartDate: { lte: body.contractEndDate },
        contractEndDate: { gte: body.contractStartDate },
    };

    if (!body.standardContract && body.type === "BUY") {
        overlapWhere.vendorId = body.vendorId;
    }

    if (!body.standardContract && body.type === "SELL") {
        overlapWhere.customerId = body.customerId;
    }

    if (excludeId) {
        overlapWhere.NOT = { id: excludeId };
    }

    return overlapWhere;
}

function collectServiceSubServicePairs(rows = []) {
    const pairMap = new Map();

    for (const row of rows) {
        if (!row?.serviceId) continue;

        const serviceId = row.serviceId;
        const subServiceId = row.subServiceId || null;
        pairMap.set(`${serviceId}::${subServiceId || ""}`, { serviceId, subServiceId });
    }

    return [...pairMap.values()];
}

function collectServiceSubServicePairsByChart(body = {}) {
    return {
        rateChartPairs: collectServiceSubServicePairs(Array.isArray(body.rateCharts) ? body.rateCharts : []),
        ntRateChartPairs: collectServiceSubServicePairs(Array.isArray(body.ntRateCharts) ? body.ntRateCharts : []),
    };
}

contractService.addContract = async (body, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const overlapWhere = buildContractOverlapWhere(body);

            const overlap = await contractRepository.findOverlap(tx, overlapWhere);
            if (overlap) {
                throw AppError.badRequest("A contract for this customer/vendor and type already exists in the given date range.");
            }

            const existingContract = await contractRepository.findByName(tx, body.contractName, body.clientId, body.companyId);
            if (existingContract) {
                throw AppError.badRequest("Contract already exists");
            }

            body.contractCode = await commonUtil.autoGenerateCode(
                "CNB_Contract_Header",
                "CONTRACT",
                "contractCode",
                body.clientId,
                body.companyId,
            );
            body.nameCode = `${body.contractName} (${body.contractCode})`;

            const status = await contractRepository.findStatusByCodeValue(tx, body.submit ? "Submitted" : "Created");
            if (!status) {
                throw AppError.notFound(body.submit ? "Submitted status not found" : "Created status not found");
            }

            if (body.submit) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "Contract",
                    currentStatus: "Created",
                    nextStatus: "Submitted",
                    clientId: body.clientId,
                    companyId: body.companyId,
                    tx,
                });
            }
            body.statusId = status.id;

            const nestedData = prepareContractNestedData(body);
            const documentData = await CommonUtility.uploadDocuments(documentsMeta, files, body, "Contract");

            if (documentData) {
                body.attachments = documentData.attachments;
            }

            delete body.documents;
            delete body.contractLabourRates;
            delete body.labourRates;

            const newContract = await contractRepository.createContract(tx, {
                ...body,
                ...nestedData,
                ...documentData,
            });

            if (body.submit) {
                await CommonUtility.generateApprovalFlow({
                    documentTypeName: "Contract",
                    documentDate: new Date(),
                    amount: 0,
                    documentId: newContract.id,
                    clientId: body.clientId,
                    createdById: body.createdById,
                    createdByRole: body.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId,
                    tx,
                });
            }

            return {
                message: "Contract added successfully",
                data: newContract,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "CustomerContract", "addContract");
    }
};

contractService.updateContract = async (body, id, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const contract = await contractRepository.findContractById(tx, id);
            if (!contract) {
                throw AppError.notFound("Contract not found");
            }

            const overlapWhere = buildContractOverlapWhere(body, id);

            const overlap = await contractRepository.findOverlap(tx, overlapWhere);
            if (overlap) {
                throw AppError.badRequest("A contract for this customer/vendor and type already exists in the given date range.");
            }

            const finalStatus = await CommonUtility.getFinalStatusId(
                tx,
                contract.statusId,
                body.submit,
                body.statusId,
                { allowedUpdateInApproval: true , codeType: "ContractStatus"},
            );

            if (finalStatus && finalStatus !== contract.statusId) {
                await statusHandlerService.validateNextStatusTransition({
                    documentType: "Contract",
                    currentStatus: contract.statusId,
                    nextStatus: finalStatus,
                    clientId: contract.clientId,
                    companyId: body.companyId || contract.companyId,
                    tx,
                });
            }

            if (body.clientId !== contract.clientId) {
                throw AppError.forbidden("You are not authorized to update this record. Contact admin.");
            }

            body.nameCode = `${body.contractName} (${contract.contractCode})`;
            const nestedData = prepareContractUpdateData(body);
            const documentData = await CommonUtility.uploadDocuments(documentsMeta, files, body, "Contract");

            if (documentData) {
                body.attachments = documentData.attachments;
            }

            delete body.documents;
            delete body.contractLabourRates;
            delete body.labourRates;

            if (body.submit) {
                await CommonUtility.generateApprovalFlow({
                    documentTypeName: "Contract",
                    documentDate: new Date(),
                    amount: 0,
                    documentId: id,
                    clientId: contract.clientId,
                    createdById: body.createdById || contract.createdById,
                    createdByRole: body.createdByRole || contract.createdByRole,
                    companyId: body.companyId,
                    branchId: body.branchId || contract.branchId,
                    tx,
                });
            }

            return contractRepository.updateContract(tx, id, {
                ...body,
                ...nestedData,
                ...(documentData || {}),
                statusId: finalStatus,
            });
        });
    } catch (err) {
        throw commonErrorHandler(err, "CustomerContract", "updateContract");
    }
};

contractService.validateRateChartsService = async (rateCharts = [], clientId, companyId) => {
    try {
        if (!rateCharts.length) {
            return { results: [] };
        }

        const serviceNames = collectUnique(rateCharts, (row) => row.service);
        const subServiceNames = collectUnique(rateCharts, (row) => row.subService);
        const materialNames = collectUnique(rateCharts, (row) => row.materialType);
        const materialGroupNames = collectUnique(rateCharts, (row) => row.materialGroup);
        const vehicleNames = collectUnique(rateCharts, (row) => row.vehicleType);
        const chargeTypeNames = collectUnique(rateCharts, (row) => row.chargeType);
        const rateBasisNames = collectUnique(rateCharts, (row) => row.rateBasis);
        const incrementBaseNames = collectUnique(rateCharts, (row) => row.incrementBase);
        const transitUomNames = collectUnique(rateCharts, (row) => row.transitUom);
        const includingChargeTypeNames = collectUniqueFromCSV(rateCharts, "includingChargeType");

        const fromGeoRows = rateCharts.filter((row) => row.fromGeoName).map((row) => ({ ...row, fromGeoType: row.fromGeoType || row.geoType }));
        const toGeoRows = rateCharts.filter((row) => row.toGeoName).map((row) => ({ ...row, toGeoType: row.toGeoType || row.geoType }));
        const allDeliveryZoneNames = collectUnique(
            [...rateCharts.filter((row) => row.fromDeliveryZone), ...rateCharts.filter((row) => row.toDeliveryZone)],
            (row) => row.fromDeliveryZone || row.toDeliveryZone,
        );

        const [
            serviceRecords,
            subServiceRecords,
            materialRecords,
            materialGroupRecords,
            vehicleRecords,
            chargeTypeRecords,
            includingChargeTypeRecords,
            uomRecords,
            fromGeoMap,
            toGeoMap,
            deliveryZoneMap,
        ] = await Promise.all([
            contractRepository.findServicesByNames(serviceNames),
            contractRepository.findSubServicesByNames(subServiceNames),
            contractRepository.findMaterialsByNames(materialNames),
            contractRepository.findMaterialsGroupsByNames(materialGroupNames),
            contractRepository.findVehicleTypesByNames(vehicleNames),
            contractRepository.findChargeTypesByNames(chargeTypeNames),
            contractRepository.findChargeTypesByNames(includingChargeTypeNames),
            contractRepository.findUomsByOptions([...new Set([...rateBasisNames, ...incrementBaseNames, ...transitUomNames])]),
            bulkLookupGeoNames(fromGeoRows, "fromGeoName", "fromGeoType"),
            bulkLookupGeoNames(toGeoRows, "toGeoName", "toGeoType"),
            bulkLookupDeliveryZones(allDeliveryZoneNames, clientId, companyId),
        ]);

        const serviceMap = buildMap(serviceRecords.map((row) => ({ id: row.id, name: row.serviceName?.itemName })), "name");
        const subServiceMap = new Map();
        for (const row of subServiceRecords) {
            const name = row.subServiceName?.itemName;
            if (name) {
                subServiceMap.set(`${row.serviceMasterId}::${name.toLowerCase()}`, row.id);
            }
        }
        const subServiceFallbackMap = buildMap(
            subServiceRecords.map((row) => ({ id: row.id, name: row.subServiceName?.itemName })),
            "name",
        );
        const materialMap = buildMap(materialRecords, "materialName");
        const materialGroupMap = buildMap(materialGroupRecords, "codeValue");
        const vehicleMap = buildMap(vehicleRecords, "vehicleType");
        const chargeTypeMap = buildMap(chargeTypeRecords, "itemName");
        const includingChargeTypeMap = buildMap(includingChargeTypeRecords, "itemName");

        const uomMap = new Map();
        for (const row of uomRecords) {
            if (!Array.isArray(row.options)) {
                continue;
            }

            for (const option of row.options) {
                for (const lookupValue of getUomOptionLookupValues(option)) {
                    uomMap.set(lookupValue, { id: row.id });
                }
            }
        }

        const results = rateCharts.map((row) => {
            const result = { ...row };

            if (row.service) {
                result.serviceId = serviceMap.get(row.service.toLowerCase())?.id || null;
            }

            if (row.subService) {
                const key = result.serviceId ? `${result.serviceId}::${row.subService.toLowerCase()}` : null;
                result.subServiceId = (key && subServiceMap.get(key))
                    || subServiceFallbackMap.get(row.subService.toLowerCase())?.id
                    || null;
            }

            if (row.materialType) {
                result.materialTypeId = materialMap.get(row.materialType.toLowerCase())?.id || null;
            }

            if (row.materialGroup) {
                result.materialGroup = materialGroupMap.get(row.materialGroup.toLowerCase())?.codeValue || null;
            }

            if (row.vehicleType) {
                result.vehicleTypeId = vehicleMap.get(row.vehicleType.toLowerCase())?.id || null;
            }

            const fromType = row.fromGeoType || row.geoType;
            if (fromType && row.fromGeoName) {
                const fromGeo = fromGeoMap.get(`${String(fromType).toLowerCase()}::${String(row.fromGeoName).trim().toLowerCase()}`);
                result.fromGeoNameId = fromGeo?.id || null;
                if (fromGeo?.name) {
                    result.fromGeoName = fromGeo.name;
                }
            }

            const toType = row.toGeoType || row.geoType;
            if (toType && row.toGeoName) {
                const toGeo = toGeoMap.get(`${String(toType).toLowerCase()}::${String(row.toGeoName).trim().toLowerCase()}`);
                result.toGeoNameId = toGeo?.id || null;
                if (toGeo?.name) {
                    result.toGeoName = toGeo.name;
                }
            }

            if (row.fromDeliveryZone === undefined) {
                const zone = deliveryZoneMap.get((row.fromGeoName || "").toLowerCase());
                if (!zone?.id) {
                    result.fromDeliveryZone = "Normal";
                }
            }

            if (row.toDeliveryZone === undefined) {
                const zone = deliveryZoneMap.get((row.toGeoName || "").toLowerCase());
                if (!zone?.id) {
                    result.toDeliveryZone = "Normal";
                }
            }

            if (row.chargeType) {
                result.chargeTypeId = chargeTypeMap.get(row.chargeType.toLowerCase())?.id || null;
            }

            if (row.includingChargeType) {
                const names = parseListValue(row.includingChargeType).map((value) => value.toLowerCase());
                result.includingChargeTypeIds = names.map((name) => includingChargeTypeMap.get(name)?.id || null);
            }

            if (row.transitUom) {
                result.transitUomId = uomMap.get(row.transitUom.toLowerCase())?.id || null;
            }

            if (row.rateBasis) {
                result.rateBasisId = uomMap.get(row.rateBasis.toLowerCase())?.id || null;
            }

            if (row.incrementBase) {
                result.incrementBaseId = uomMap.get(row.incrementBase.toLowerCase())?.id || null;
            }

            return result;
        });

        return {
            message: "Validation completed",
            data: results,
        };
    } catch (err) {
        throw commonErrorHandler(err, "ContractValidate", "validateRateCharts");
    }
};

contractService.validateNtRateChartsService = async (ntRateCharts = [], clientId, companyId) => {
    try {
        if (!ntRateCharts.length) {
            return { results: [] };
        }

        const serviceNames = collectUnique(ntRateCharts, (row) => row.service);
        const subServiceNames = collectUnique(ntRateCharts, (row) => row.subService);
        const materialNames = collectUnique(ntRateCharts, (row) => row.materialType);
        const materialGroupNames = collectUnique(ntRateCharts, (row) => row.materialGroup);
        const chargeTypeNames = collectUnique(ntRateCharts, (row) => row.chargeType);
        const rateBasisNames = collectUnique(ntRateCharts, (row) => row.rateBasis);
        const incrementBaseNames = collectUnique(ntRateCharts, (row) => row.incrementBase);
        const includingChargeTypeNames = collectUniqueFromCSV(ntRateCharts, "includingChargeType");
        const deliveryZoneNames = collectUnique(ntRateCharts, (row) => row.deliveryZone);
        const geoRows = ntRateCharts.filter((row) => row.GeoName);

        const [
            serviceRecords,
            subServiceRecords,
            materialRecords,
            materialGroupRecords,
            chargeTypeRecords,
            includingChargeTypeRecords,
            uomRecords,
            geoMap,
            deliveryZoneMap,
        ] = await Promise.all([
            contractRepository.findServicesByNames(serviceNames),
            contractRepository.findSubServicesByNames(subServiceNames),
            contractRepository.findMaterialsByNames(materialNames),
            contractRepository.findMaterialsGroupsByNames(materialGroupNames),
            contractRepository.findChargeTypesByNames(chargeTypeNames),
            contractRepository.findChargeTypesByNames(includingChargeTypeNames),
            contractRepository.findUomsByOptions([...new Set([...rateBasisNames, ...incrementBaseNames])]),
            bulkLookupGeoNames(geoRows, "GeoName"),
            bulkLookupDeliveryZones(deliveryZoneNames, clientId, companyId),
        ]);

        const serviceMap = buildMap(serviceRecords.map((row) => ({ id: row.id, name: row.serviceName?.itemName })), "name");
        const subServiceMap = new Map();
        for (const row of subServiceRecords) {
            const name = row.subServiceName?.itemName;
            if (name) {
                subServiceMap.set(`${row.serviceMasterId}::${name.toLowerCase()}`, row.id);
            }
        }
        const subServiceFallbackMap = buildMap(
            subServiceRecords.map((row) => ({ id: row.id, name: row.subServiceName?.itemName })),
            "name",
        );
        const materialMap = buildMap(materialRecords, "materialName");
        const materialGroupMap = buildMap(materialGroupRecords, "codeValue");
        const chargeTypeMap = buildMap(chargeTypeRecords, "itemName");
        const includingChargeTypeMap = buildMap(includingChargeTypeRecords, "itemName");

        const uomMap = new Map();
        for (const row of uomRecords) {
            if (!Array.isArray(row.options)) {
                continue;
            }

            for (const option of row.options) {
                for (const lookupValue of getUomOptionLookupValues(option)) {
                    uomMap.set(lookupValue, { id: row.id });
                }
            }
        }

        const results = ntRateCharts.map((row) => {
            const result = { ...row };

            if (row.service) {
                result.serviceId = serviceMap.get(row.service.toLowerCase())?.id || null;
            }

            if (row.subService) {
                const key = result.serviceId ? `${result.serviceId}::${row.subService.toLowerCase()}` : null;
                result.subServiceId = (key && subServiceMap.get(key))
                    || subServiceFallbackMap.get(row.subService.toLowerCase())?.id
                    || null;
            }

            if (row.materialType) {
                result.materialTypeId = materialMap.get(row.materialType.toLowerCase())?.id || null;
            }

            if (row.materialGroup) {
                result.materialGroup = materialGroupMap.get(row.materialGroup.toLowerCase())?.codeValue || null;
            }

            if (row.geoType && row.GeoName) {
                const geo = geoMap.get(`${String(row.geoType).toLowerCase()}::${String(row.GeoName).trim().toLowerCase()}`);
                result.GeoNameId = geo?.id || null;
                if (geo?.name) {
                    result.GeoName = geo.name;
                }
            }

            if (row.deliveryZone === undefined) {
                const zone = deliveryZoneMap.get((row.GeoName || "").toLowerCase());
                if (!zone?.id) {
                    result.deliveryZone = "Normal";
                }
            }

            if (row.chargeType) {
                result.chargeTypeId = chargeTypeMap.get(row.chargeType.toLowerCase())?.id || null;
            }

            if (row.includingChargeType) {
                const names = parseListValue(row.includingChargeType).map((value) => value.toLowerCase());
                result.includingChargeTypeIds = names.map((name) => includingChargeTypeMap.get(name)?.id || null);
            }

            if (row.rateBasis) {
                result.rateBasisId = uomMap.get(row.rateBasis.toLowerCase())?.id || null;
            }

            if (row.incrementBase) {
                result.incrementBaseId = uomMap.get(row.incrementBase.toLowerCase())?.id || null;
            }

            return result;
        });

        return {
            message: "Validation completed",
            data: results,
        };
    } catch (err) {
        throw commonErrorHandler(err, "ContractValidate", "validateNtRateCharts");
    }
};

module.exports = contractService;

