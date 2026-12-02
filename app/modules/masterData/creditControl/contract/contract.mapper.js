function mapToCreate(arr, mapFn) {
    return Array.isArray(arr) && arr.length > 0
        ? { create: arr.map(mapFn) }
        : undefined;
}

function normalizeArray(value) {
    return Array.isArray(value)
        ? value.map((item) => String(item || "").trim()).filter(Boolean)
        : String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function mapLiabilityClauseDetail(item) {
    return {
        kpiFrom:     item.kpiFrom,
        kpiTo:       item.kpiTo,
        kpiUom:      item.kpiUom,
        kpiPerfFrom: item.kpiPerfFrom,
        kpiPerfTo:   item.kpiPerfTo,
        chargeType:  item.chargeType  || null,
        chargeValue: item.chargeValue ?? item.chargeRate ?? null,
        chargeBasis: item.chargeBasis || null,
    };
}

function mapLiability(item) {
    const clauseDetailRows = Array.isArray(item.clauseDetailRows)
        ? item.clauseDetailRows
        : Array.isArray(item.clauseDetails)
            ? item.clauseDetails
            : Array.isArray(item.targetRanges)
                ? item.targetRanges
                : [];

    const legacyClauseDetailsText = typeof item.clauseDetails === "string"
        ? item.clauseDetails
        : item.clauseDetailsText;

    return {
        slaCategoryId:  item.slaCategoryId,
        serviceLevelId: item.serviceLevelId,
        KPIId:          item.KPIId,
        periodCodeId:   item.periodCodeId || item.periodId,
        impactCodeId:   item.impactCodeId || item.impactId,
        applicable:     item.applicable,
        clauseDetails:  mapToCreate(clauseDetailRows, mapLiabilityClauseDetail),
    };
}

function mapRateChart(item) {
    return {
        fromGeoType: item.fromGeoType || item.geoType || null,
        toGeoType: item.toGeoType || item.geoType || null,
        fromGeoName: item.fromGeoName,
        toGeoName: item.toGeoName,
        fromDeliveryZone: item.fromDeliveryZone || null,
        toDeliveryZone: item.toDeliveryZone || null,
        km: item.km,
        transitTime: item.transitTime,
        transitUom: item.transitUom,
        materialTypeId: item.materialTypeId || null,
        materialGroup: item.materialGroup || null,
        chargeTypeId: item.chargeTypeId || null,
        vehicleTypeId: item.vehicleTypeId || null,
        serviceId: item.serviceId,
        subServiceId: item.subServiceId,
        freightRate: item.freightRate,
        rateBasisCode: item.rateBasisCode,
        rateBasisUom : item.rateBasisUom,
        startDate: item.startDate,
        endDate: item.endDate,
        incrementRate: item.incrementRate || 0,
        baseUom: item.baseUom || null,
        baseValue: item.baseValue || 0,
        includingChargeType: normalizeArray(item.includingChargeType).length
            ? {
                create: normalizeArray(item.includingChargeType).map((chargeTypeId) => ({
                    chargeTypeId,
                })),
            }
            : undefined,
    };
}

function mapNtRateChart(item) {
    return {
        geoType: item.geoType,
        GeoName: item.GeoName,
        deliveryZone: item.deliveryZone || null,
        materialTypeId: item.materialTypeId || null,
        materialGroup: item.materialGroup || null,
        chargeTypeId: item.chargeTypeId || null,
        serviceId: item.serviceId,
        subServiceId: item.subServiceId,
        freightRate: item.freightRate,
        rateBasisCode: item.rateBasisCode,
        rateBasisUom : item.rateBasisUom,
        startDate: item.startDate,
        endDate: item.endDate,
        incrementRate: item.incrementRate || 0,
        baseValue: item.baseValue || 0,
        baseUom: item.baseUom || null,
        includingChargeType: normalizeArray(item.includingChargeType).length
            ? {
                create: normalizeArray(item.includingChargeType).map((chargeTypeId) => ({
                    chargeTypeId,
                })),
            }
            : undefined,
    };
}

function mapFuelSurcharge(item) {
    return {
        baseValue: item.baseValue,
        baseDate: item.baseDate,
        fuelPercentageOfFreight: item.fuelPercentageOfFreight,
        fuelChangePercentage: item.fuelChangePercentage,
        fuelCity: item.fuelCity
            ? {
                create: item.fuelCity.map((cityId) => ({
                    cityId,
                })),
            }
            : undefined,
    };
}

function mapException(item) {
    const zoneIds = normalizeArray(item.areaName ?? item.areaNameIds ?? item.zoneIds);

    return {
        zoneTypeId: item.zoneTypeId,
        geoType: item.geoType,
        areaName: zoneIds.length
            ? {
                create: zoneIds.map((zoneId) => ({
                    zoneId,
                })),
            }
            : undefined,
        additionDays: item.additionDays,
        chargeType: item.chargeType,
        chargeRate: item.chargeRate,
        chargeBasis: item.chargeBasis,
        versionId: item.versionId || null,
    };
}

function mapLabourRate(item) {
    return {
        geoType: item.geoType,
        GeoName: item.GeoName || item.geoName,
        deliveryZone: item.deliveryZone || null,
        workSubGroupId: item.workSubGroupId || item.workGroupId || null,
        workItemId: item.workItemId || null,
        rate: item.rate != null ? parseFloat(item.rate) : null,
        startDate: item.startDate ? new Date(item.startDate) : item.startDate,
        endDate: item.endDate ? new Date(item.endDate) : item.endDate,
        versionId: item.versionId || null,
    };
}

function prepareContractNestedData(body) {
    return {
        liabilities: mapToCreate(body.liabilities, mapLiability),
        rateCharts: mapToCreate(body.rateCharts, mapRateChart),
        ntRateCharts: mapToCreate(body.ntRateCharts, mapNtRateChart),
        fuelSurcharge: mapToCreate(body.fuelSurcharge, mapFuelSurcharge),
        exception: mapToCreate(body.exception, mapException),
        labourRates: mapToCreate(body.labourRates || body.contractLabourRates, mapLabourRate),
    };
}

function prepareContractUpdateData(body) {
    const nested = {};
    const nestedTables = {
        liabilities: mapLiability,
        rateCharts: mapRateChart,
        ntRateCharts: mapNtRateChart,
        fuelSurcharge: mapFuelSurcharge,
        exception: mapException,
        labourRates: mapLabourRate,
    };

    for (const [key, mapFn] of Object.entries(nestedTables)) {
        const incoming = body[key] || (key === 'labourRates' ? body.contractLabourRates : undefined);
        if (Array.isArray(incoming)) {
            nested[key] = {
                deleteMany: {},
                create: incoming.map(mapFn),
            };
        }
    }

    return nested;
}

function buildMap(records, keyField) {
    const map = new Map();
    for (const record of records) {
        if (record[keyField]) {
            map.set(record[keyField].toLowerCase(), record);
        }
    }
    return map;
}

function collectUnique(rows, getter) {
    const set = new Set();
    for (const row of rows) {
        const value = getter(row);
        if (value && typeof value === "string") {
            set.add(value.trim());
        }
    }
    return [...set];
}

function collectUniqueFromCSV(rows, field) {
    const set = new Set();
    for (const row of rows) {
        if (!row[field]) {
            continue;
        }

        const values = Array.isArray(row[field])
            ? row[field]
            : String(row[field]).split(",");

        values.forEach((value) => {
            const trimmed = value.trim();
            if (trimmed) {
                set.add(trimmed);
            }
        });
    }
    return [...set];
}

module.exports = {
    prepareContractNestedData,
    prepareContractUpdateData,
    buildMap,
    collectUnique,
    collectUniqueFromCSV,
};
