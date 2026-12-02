const prisma = require('../prisma/prisma');
const logger = require('../logging/winstonLogger')('[ContractFetchRate]');
const AppError = require('../errors/AppError');

const normalizeGeoValue = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
const normalizeGeoTypeValue = (value) => String(value || '').trim().toLowerCase();
const normalizeGeoTypeKey = (value) => String(value || '').replace(/[^a-z0-9]/gi, '').trim().toUpperCase();
const normalizeFormulaKey = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
const normalizeUom = (value) => String(value || '').replace(/[^a-z0-9]/gi, '').trim().toLowerCase();

const UOM_CONVERSIONS = {
  weight: {
    g: 0.001,
    gram: 0.001,
    grams: 0.001,
    gm: 0.001,
    kg: 1,
    kgs: 1,
    kilogram: 1,
    kilograms: 1,
    mt: 1000,
    ton: 1000,
    tons: 1000,
    tonne: 1000,
    tonnes: 1000,
    lb: 0.45359237,
    lbs: 0.45359237,
    pound: 0.45359237,
    pounds: 0.45359237,
  },
  volume: {
    cbm: 1,
    m3: 1,
    cum: 1,
    cumeter: 1,
    cumeters: 1,
    cumetre: 1,
    cumetres: 1,
    cubicmeter: 1,
    cubicmeters: 1,
    cubicmetre: 1,
    cubicmetres: 1,
    ccm: 0.000001,
    cm3: 0.000001,
    cucm: 0.000001,
    cucentimeter: 0.000001,
    cucentimeters: 0.000001,
    cucentimetre: 0.000001,
    cucentimetres: 0.000001,
    cubiccentimeter: 0.000001,
    cubiccentimeters: 0.000001,
    cubiccentimetre: 0.000001,
    cubiccentimetres: 0.000001,
    cft: 0.028316846592,
    ft3: 0.028316846592,
    cuft: 0.028316846592,
    cufoot: 0.028316846592,
    cufeet: 0.028316846592,
    cubicfeet: 0.028316846592,
    cubicfoot: 0.028316846592,
  },
  distance: {
    m: 0.001,
    meter: 0.001,
    meters: 0.001,
    metre: 0.001,
    metres: 0.001,
    km: 1,
    kms: 1,
    kilometer: 1,
    kilometers: 1,
    kilometre: 1,
    kilometres: 1,
    mi: 1.609344,
    mile: 1.609344,
    miles: 1.609344,
  },
};

function resolveHierarchyValue(hierarchy, geoType) {
  const normalizedGeoType = normalizeGeoTypeKey(geoType);

  const hierarchyKeyMap = {
    SHIPPOINT: 'SHIPPOINT',
    SHIPPT: 'SHIPPOINT',
    CITY: 'CITY',
    STATE: 'STATE',
    COUNTRY: 'COUNTRY',
    REGION: 'REGION',
    ZONE: 'ZONE',
    SUBZONE: 'SUBZONE',
    POSTALCODE: 'POSTALCODE',
    PINCODE: 'POSTALCODE',
    ZIPCODE: 'POSTALCODE',
  };

  const resolvedKey = hierarchyKeyMap[normalizedGeoType] || normalizedGeoType;
  return hierarchy[resolvedKey];
}

function getGeoLookupCandidates(geoName) {
  const rawValue = String(geoName || '').trim();
  if (!rawValue) {
    return [];
  }

  const candidates = [];
  const seen = new Set();

  const addCandidate = (value) => {
    const normalizedValue = String(value || '').replace(/\s+/g, ' ').trim();
    if (!normalizedValue) {
      return;
    }

    const normalizedKey = normalizedValue.toLowerCase();
    if (seen.has(normalizedKey)) {
      return;
    }

    seen.add(normalizedKey);
    candidates.push(normalizedValue);
  };

  addCandidate(rawValue);

  for (const part of rawValue.split(/\s+-\s+/)) {
    addCandidate(part);
  }

  return candidates;
}

async function findFirstByCandidate(candidates, modelName, fieldName, extraWhere = {}, queryOptions = {}) {
  if (!Array.isArray(candidates) || !candidates.length) {
    return null;
  }

  for (const candidate of candidates) {
    const record = await prisma[modelName].findFirst({
      where: {
        ...extraWhere,
        [fieldName]: { equals: candidate, mode: 'insensitive' },
      },
      ...queryOptions,
    });

    if (record) {
      return record;
    }
  }

  return null;
}

async function enrichHierarchyFromGeoTypes(whereClauses = []) {
  if (!Array.isArray(whereClauses) || whereClauses.length === 0) {
    return {};
  }

  const geoTypes = await prisma.MST_ADM_GEO_GeoType.findMany({
    where: {
      OR: whereClauses,
    },
    include: {
      region: true,
      zone: true,
      subZone: true,
      postalCode: true,
      city: {
        include: {
          state: {
            include: {
              country: true,
            },
          },
        },
      },
      state: {
        include: {
          country: true,
        },
      },
    },
  });

  const hierarchy = {};

  for (const geoType of geoTypes) {
    if (geoType.region?.name) hierarchy.REGION = hierarchy.REGION || geoType.region.name;
    if (geoType.zone?.name) hierarchy.ZONE = hierarchy.ZONE || geoType.zone.name;
    if (geoType.subZone?.name) hierarchy.SUBZONE = hierarchy.SUBZONE || geoType.subZone.name;
    if (geoType.postalCode?.code) hierarchy.POSTALCODE = hierarchy.POSTALCODE || geoType.postalCode.code;
    if (geoType.city?.name) hierarchy.CITY = hierarchy.CITY || geoType.city.name;
    if (geoType.state?.name) hierarchy.STATE = hierarchy.STATE || geoType.state.name;
    if (geoType.city?.state?.country?.name) hierarchy.COUNTRY = hierarchy.COUNTRY || geoType.city.state.country.name;
    if (geoType.state?.country?.name) hierarchy.COUNTRY = hierarchy.COUNTRY || geoType.state.country.name;
  }

  return hierarchy;
}

async function fetchContractRatesWithHierarchy(rateCharts, ntRateCharts, filters, clientId, options = {}) {
  const { fromGeoName, toGeoName } = filters;
  const { allowCompositeGeoLookup = false } = options;

  // Early return if no geo filtering
  if (!fromGeoName || !toGeoName) {
    return applyRateFormulas(
      filterContractRates(rateCharts, ntRateCharts, filters),
      filters,
      clientId,
      options
    );
  }

  // Parallel fetch of hierarchy and geo hierarchies
  const [chargeHierarchy, fromGeoHierarchy, toGeoHierarchy] = await Promise.all([
    prisma.MST_CFG_Charge_Hierarchy.findMany({
      where: { clientId },
      orderBy: { sequence: 'desc' },
      include: {
        geo: {
          select: { codeValue: true }
        }
      }
    }),
    buildGeoHierarchy(fromGeoName, clientId, { allowCompositeGeoLookup }),
    buildGeoHierarchy(toGeoName, clientId, { allowCompositeGeoLookup })
  ]);

  // Early return if no hierarchy
  if (!chargeHierarchy.length) {
    return filterContractRates(rateCharts, ntRateCharts, filters);
  }

  let foundContractRates = [];
  let foundContractNTRates = [];

  // Combined loop for both regular and NT rates
  for (const level of chargeHierarchy) {
    const geoTypeRaw = level.geo.codeValue;
    const fromGeoValue = resolveHierarchyValue(fromGeoHierarchy, geoTypeRaw);
    const toGeoValue = resolveHierarchyValue(toGeoHierarchy, geoTypeRaw);

    // Check regular rates only if not found yet
    if (!foundContractRates.length && fromGeoValue && toGeoValue) {
      const rateFilters = {
        ...filters,
        fromGeoName: fromGeoValue,
        toGeoName: toGeoValue,
        geoType: geoTypeRaw
      };

      foundContractRates = buildRateWhere(rateCharts, rateFilters, false);
    }

    // Check NT rates only if not found yet
    if (!foundContractNTRates.length && fromGeoValue) {
      const ntRateFilters = {
        ...filters,
        fromGeoName: fromGeoValue,
        geoType: geoTypeRaw
      };

      foundContractNTRates = buildRateWhere(ntRateCharts, ntRateFilters, true);
    }

    // Optimization 3: Early exit if both found
    if (foundContractRates.length && foundContractNTRates.length) {
      break;
    }
  }

  return applyRateFormulas({
    contractRates: foundContractRates,
    contractNTRates: foundContractNTRates
  }, filters, clientId, options);
}

async function buildGeoHierarchy(geoName, clientId, options = {}) {
  const hierarchy = {};
  const { allowCompositeGeoLookup = false } = options;
  const geoLookupCandidates = allowCompositeGeoLookup
    ? getGeoLookupCandidates(geoName)
    : [String(geoName || '').replace(/\s+/g, ' ').trim()].filter(Boolean);

  const shipPoint = await findFirstByCandidate(geoLookupCandidates, 'MST_OPS_ShipPoint', 'name', {
    clientId
  }, {
    include: {
      city: {
        include: {
          state: {
            include: {
              country: true
            }
          }
        },
      },
      postalCode: true,
      state: {
        include: {
          country: true,
        },
      }
    }
  });
  if (shipPoint) {
    hierarchy.SHIPPOINT = shipPoint.name;
    hierarchy.CITY = shipPoint.city.name;
    hierarchy.STATE = shipPoint.state?.name || shipPoint.city.state.name;
    hierarchy.COUNTRY = shipPoint.state?.country?.name || shipPoint.city.state.country.name;
    hierarchy.POSTALCODE = shipPoint.postalCode?.code || null;

    Object.assign(
      hierarchy,
      {
        ...await enrichHierarchyFromGeoTypes([
          { postalCodeId: shipPoint.postalCodeId },
          { cityId: shipPoint.cityId },
          { stateId: shipPoint.stateId },
        ]),
        SHIPPOINT: hierarchy.SHIPPOINT,
        CITY: hierarchy.CITY,
        STATE: hierarchy.STATE,
        COUNTRY: hierarchy.COUNTRY,
        POSTALCODE: hierarchy.POSTALCODE,
      }
    );

    return hierarchy;
  }

  // Try to find as City first
  const city = await findFirstByCandidate(geoLookupCandidates, 'MST_ADM_GEO_City', 'name', {}, {
    include: {
      state: {
        include: {
          country: true
        }
      }
    }
  });

  if (city) {
    hierarchy.CITY = city.name;
    hierarchy.STATE = city.state.name;
    hierarchy.COUNTRY = city.state.country.name;
    
    // Check for Region, Zone, SubZone associations
    Object.assign(hierarchy, await enrichHierarchyFromGeoTypes([{ cityId: city.id }]));
  }

  // Try as Postal Code
  const postalCode = await findFirstByCandidate(geoLookupCandidates, 'MST_OPS_GEO_PostalCode_Area', 'code');

  if (postalCode) {
    hierarchy.POSTALCODE = postalCode.code;

    Object.assign(hierarchy, await enrichHierarchyFromGeoTypes([{ postalCodeId: postalCode.id }]));
  }

  // Try as State
  const state = await findFirstByCandidate(geoLookupCandidates, 'MST_ADM_GEO_State', 'name', {}, {
    include: {
      country: true
    }
  });

  if (state) {
    hierarchy.STATE = hierarchy.STATE || state.name;
    hierarchy.COUNTRY = hierarchy.COUNTRY || state.country.name;

    Object.assign(hierarchy, await enrichHierarchyFromGeoTypes([{ stateId: state.id }]));
  }

  // Try as Country
  const country = await findFirstByCandidate(geoLookupCandidates, 'MST_ADM_GEO_Country', 'name');

  if (country) {
    hierarchy.COUNTRY = hierarchy.COUNTRY || country.name;
  }

  // Try as Region
  const region = await findFirstByCandidate(geoLookupCandidates, 'MST_OPS_GEO_Region', 'name');

  if (region) {
    hierarchy.REGION = hierarchy.REGION || region.name;
  }

  // Try as Zone
  const zone = await findFirstByCandidate(geoLookupCandidates, 'MST_OPS_GEO_Zone', 'name', {
    clientId
  });

  if (zone) {
    hierarchy.ZONE = hierarchy.ZONE || zone.name;
  }

  // Try as SubZone
  const subZone = await findFirstByCandidate(geoLookupCandidates, 'MST_OPS_GEO_SubZone', 'name', {
    clientId
  });

  if (subZone) {
    hierarchy.SUBZONE = hierarchy.SUBZONE || subZone.name;
  }

  return hierarchy;
}

async function logContractRate({
  apiName,
  apiKey,
  contextType,
  requestBody,
  responseBody = null,
  status,
  errorMessage = null,
  clientId = null
}) {
  try {
    await prisma.SU_ApiLog.create({
      data: {
        clientId,
        apiName,
        apiKey,
        contextType,
        requestBody,
        responseBody,
        status,
        errorMessage
      }
    });
  } catch (err) {
    logger.error(`Failed to log contract rate request: ${err.message}`);
  }
}


function resolveMaterialGroupFilters(filters = {}) {
  const extractMaterialGroupName = (item) => {
    if (!item) return null;
    if (typeof item === 'object') {
      return item.name || item.materialGroup || item.materialGroupName || item.group || item.materialGroupId || null;
    }
    return String(item).trim();
  };

  if (Array.isArray(filters.materialGroups) && filters.materialGroups.length > 0) {
    return filters.materialGroups.map(extractMaterialGroupName).filter(Boolean);
  }
  if (filters.materialGroupId) return [String(filters.materialGroupId).trim()];
  if (filters.materialGroup) return [String(filters.materialGroup).trim()];
  return null;
}

function isMaterialGroupMatch(rateGroup, targetGroups) {
  if (!rateGroup || !targetGroups || !targetGroups.length) return false;
  const rateGroupNormalized = String(rateGroup).trim().toLowerCase();
  return targetGroups.some(g => String(g).trim().toLowerCase() === rateGroupNormalized);
}

function matchRatesForCriteria(rates, filters, isNTRate, { mode }) {
  const {
    serviceId,
    subServiceId,
    subServiceIds,
    fromGeoName,
    toGeoName,
    geoType,
    date
  } = filters;

  const resolvedVehicleTypeId = filters.vehicleTypeId || filters.vehicleType || null;
  const resolvedMaterialGroups = resolveMaterialGroupFilters(filters);

  return rates.filter(rate => {
    // Service filter
    if (serviceId && rate.serviceId !== serviceId) return false;

    // SubService filter - handle both single and array
    if (subServiceIds && Array.isArray(subServiceIds) && subServiceIds.length > 0) {
      if (!subServiceIds.includes(rate.subServiceId)) return false;
    } else if (subServiceId) {
      if (rate.subServiceId !== subServiceId) return false;
    }

    // STRICT MATERIAL GROUP GUARD:
    // If specific material group filter(s) were provided, any rate with a DIFFERENT material group must be rejected!
    if (resolvedMaterialGroups && resolvedMaterialGroups.length > 0) {
      if (rate.materialGroup && !isMaterialGroupMatch(rate.materialGroup, resolvedMaterialGroups)) {
        return false;
      }
    }

    // Fallback mode checks
    if (mode === 'MATERIAL_GROUP') {
      if (!resolvedMaterialGroups || !resolvedMaterialGroups.length) return false;
      if (!rate.materialGroup || !isMaterialGroupMatch(rate.materialGroup, resolvedMaterialGroups)) return false;
      if (resolvedVehicleTypeId && rate.vehicleTypeId && rate.vehicleTypeId !== resolvedVehicleTypeId) return false;
    } else if (mode === 'VEHICLE_TYPE') {
      if (!resolvedVehicleTypeId) return false;
      if (rate.vehicleTypeId !== resolvedVehicleTypeId) return false;
      if (rate.materialGroup) return false; // Filter data where material group is null/empty
    } else if (mode === 'SIMPLE_RATE') {
      if (rate.materialGroup || rate.vehicleTypeId) return false; // Filter data where both fields are null/empty
    }

    // Geo filter
    if (isNTRate) {
      // For NT rates, GeoName should match either fromGeoName OR toGeoName
      if (fromGeoName && toGeoName) {
        const geoNameLower = normalizeGeoValue(rate.GeoName);
        const fromLower = normalizeGeoValue(fromGeoName);
        const toLower = normalizeGeoValue(toGeoName);
        if (geoNameLower !== fromLower && geoNameLower !== toLower) return false;
      } else if (fromGeoName) {
        if (normalizeGeoValue(rate.GeoName) !== normalizeGeoValue(fromGeoName)) return false;
      } else if (toGeoName) {
        if (normalizeGeoValue(rate.GeoName) !== normalizeGeoValue(toGeoName)) return false;
      }
    } else {
      // For regular rates, both fromGeoName and toGeoName must match
      if (fromGeoName && normalizeGeoValue(rate.fromGeoName) !== normalizeGeoValue(fromGeoName)) return false;
      if (toGeoName && normalizeGeoValue(rate.toGeoName) !== normalizeGeoValue(toGeoName)) return false;
    }

    // GeoType filter
    if (geoType) {
      const rateFromGeoType = rate.fromGeoType || rate.geoType;
      const rateToGeoType = rate.toGeoType || rate.geoType;
      if (
        normalizeGeoTypeValue(rateFromGeoType) !== normalizeGeoTypeValue(geoType) &&
        normalizeGeoTypeValue(rateToGeoType) !== normalizeGeoTypeValue(geoType) &&
        normalizeGeoTypeValue(rate.geoType) !== normalizeGeoTypeValue(geoType)
      ) {
        return false;
      }
    }

    // Date filter
    const evalDate = date ? new Date(date) : null;
    if (evalDate && !isNaN(evalDate.getTime())) {
      if (rate.startDate) {
        const startDate = new Date(rate.startDate);
        if (!isNaN(startDate.getTime()) && evalDate < startDate) return false;
      }
      if (rate.endDate) {
        const endDate = new Date(rate.endDate);
        if (!isNaN(endDate.getTime()) && evalDate > endDate) return false;
      }
    }

    return true;
  });
}

function buildRateWhere(rates, filters, isNTRate = false) {
  const resolvedMaterialGroups = resolveMaterialGroupFilters(filters);

  const resolvedVehicleTypeId = filters.vehicleTypeId || filters.vehicleType || null;
  const hasMaterialGroup = Boolean(resolvedMaterialGroups && resolvedMaterialGroups.length > 0);
  const hasVehicleType = Boolean(resolvedVehicleTypeId);

  // Priority 1: Material Group (if specific rate for material group is defined)
  if (hasMaterialGroup) {
    const mgRates = matchRatesForCriteria(rates, filters, isNTRate, { mode: 'MATERIAL_GROUP' });
    if (mgRates.length > 0) {
      return mgRates;
    }
  }

  // Priority 2: Fallback to Vehicle Type (normal rate by vehicle type, with materialGroup null/empty)
  if (hasVehicleType) {
    const vtRates = matchRatesForCriteria(rates, filters, isNTRate, { mode: 'VEHICLE_TYPE' });
    if (vtRates.length > 0) {
      return vtRates;
    }
  }

  // Priority 3: Fallback to Simple Rate (Flat Rate, with both materialGroup and vehicleTypeId null/empty)
  return matchRatesForCriteria(rates, filters, isNTRate, { mode: 'SIMPLE_RATE' });
}

function filterContractRates(rateCharts, ntRateCharts, filters) {
  const contractRates = buildRateWhere(rateCharts, filters, false);
  const contractNTRates = buildRateWhere(ntRateCharts, filters, true);

  return {
    contractRates,
    contractNTRates
  };
}

async function applyRateFormulas(rateGroups, filters, clientId, options = {}) {
  const { contractRates = [], contractNTRates = [] } = rateGroups || {};
  const allRates = [...contractRates, ...contractNTRates];

  if (!allRates.length) {
    return rateGroups;
  }

  const formulas = await findRateFormulas({
    clientId,
    companyId: options.companyId || filters.companyId,
    documentTypeId: options.documentTypeId || filters.documentTypeId,
    documentType: options.documentType || filters.documentType || filters.documentTypeLabel,
    type: options.type || options.contractType || filters.type || filters.contractType,
    rateBasisCodes: allRates.map((rate) => rate.rateBasisCode),
  });

  const applyToRate = (rate) => {
    const formula = formulas.get(normalizeFormulaKey(rate.rateBasisCode));
    const calculation = calculateRateAmount({ rate, filters, formula });

    return {
      ...rate,
      amount: calculation.amount,
      formulaId: formula?.id || null,
      formulaText: formula?.formulaText || null,
      formulaApplied: Boolean(formula),
      formulaVariables: calculation.variables,
    };
  };

  return {
    contractRates: contractRates.map(applyToRate),
    contractNTRates: contractNTRates.map(applyToRate),
  };
}

async function findRateFormulas({
  clientId,
  companyId,
  documentTypeId,
  documentType,
  type,
  rateBasisCodes = [],
}) {
  const normalizedRateBasisCodes = [...new Set(
    rateBasisCodes.map(normalizeFormulaKey).filter(Boolean)
  )];
  const rateBasisWhere = [...new Set(rateBasisCodes.map((value) => String(value || '').trim()).filter(Boolean))]
    .map((rateBasis) => ({
      rateBasis: {
        equals: rateBasis,
        mode: 'insensitive',
      },
    }));

  if (!clientId || !normalizedRateBasisCodes.length) {
    return new Map();
  }

  const documentTypeCode = String(documentType || 'BR').trim();
  const documentTypeRecords = await prisma.MST_GBL_GeneralCode.findMany({
    where: documentTypeId
      ? { id: documentTypeId, deleted: false }
      : {
          codeValue: {
            equals: documentTypeCode,
            mode: 'insensitive',
          },
          deleted: false,
          isActive: true,
          OR: [
            { clientId },
            { clientId: 1000 },
            { clientId: null },
          ],
        },
    select: { id: true, clientId: true },
  });
  const sortedDocumentTypeIds = [
    ...documentTypeRecords.filter((record) => record.clientId === clientId).map((record) => record.id),
    ...documentTypeRecords.filter((record) => record.clientId === 1000).map((record) => record.id),
    ...documentTypeRecords.filter((record) => record.clientId === null).map((record) => record.id),
  ];
  const documentTypeIds = [...new Set(sortedDocumentTypeIds)];

  if (!documentTypeIds.length) {
    return new Map();
  }

  const formulas = await prisma.MST_CFG_Rate_Formula.findMany({
    where: {
      clientId,
      ...(type ? { type } : {}),
      documentTypeId: { in: documentTypeIds },
      deleted: false,
      AND: [
        {
          companyId: companyId || null,
        },
        {
          OR: rateBasisWhere,
        },
      ],
    },
    orderBy: { createdAt: 'desc' },
  });

  const formulaMap = new Map();

  for (const formula of formulas) {
    const key = normalizeFormulaKey(formula.rateBasis);
    if (!normalizedRateBasisCodes.includes(key)) {
      continue;
    }

    const existing = formulaMap.get(key);
    const isCompanySpecific = companyId && formula.companyId === companyId;
    const existingIsCompanySpecific = companyId && existing?.companyId === companyId;

    if (
      !existing
      || (isCompanySpecific && !existingIsCompanySpecific)
    ) {
      formulaMap.set(key, formula);
    }
  }

  return formulaMap;
}

function calculateRateAmount({ rate, filters, formula }) {
  const variables = buildFormulaVariables(rate, filters);

  if (!formula) {
    return calculateDefaultRateAmount(rate, variables);
  }

  return {
    amount: Number(evaluateFormulaTokens(formula.tokens, variables).toFixed(2)),
    variables,
  };
}

function calculateDefaultRateAmount(rate, variables = {}) {
  const basisKey = normalizeRateBasisOption(rate.rateBasisCode);
  const rateValue = numberOrZero(variables.rate || rate.freightRate);
  const baseValue = numberOrZero(variables.baseValue || rate.baseValue);
  const incrementRate = numberOrZero(variables.incrementRate || rate.incrementRate);

  let totalQty = 1;

  switch (basisKey) {
    case 'perweight':
      totalQty = getVariableQuantity(variables, ['weight', 'totalWeight']);
      break;
    case 'perdistance':
      totalQty = getVariableQuantity(variables, ['distance', 'km']);
      break;
    case 'pervolume':
      totalQty = getVariableQuantity(variables, ['volume', 'totalVolume']);
      break;
    case 'perweightperdistance':
      totalQty = getVariableQuantity(variables, ['weight', 'totalWeight'])
        * getVariableQuantity(variables, ['distance', 'km']);
      break;
    case 'perweightpervolume':
      totalQty = getVariableQuantity(variables, ['weight', 'totalWeight'])
        * getVariableQuantity(variables, ['volume', 'totalVolume']);
      break;
    case 'perdistancepervolume':
      totalQty = getVariableQuantity(variables, ['distance', 'km'])
        * getVariableQuantity(variables, ['volume', 'totalVolume']);
      break;
    case 'percn':
      totalQty = getVariableQuantity(variables, ['cnCount', 'consignmentCount', 'cn'], 1);
      break;
    case 'pervolumetric':
      totalQty = getVariableQuantity(variables, ['volumetricWeight', 'totalVolumetricWeight', 'chargeableWeight', 'volume', 'totalVolume']);
      break;
    case 'perunit':
      totalQty = getVariableQuantity(variables, ['quantity', 'qty', 'unit', 'units']);
      break;
    case 'pertrip':
    case 'flatrate':
    case 'fixed':
      totalQty = 1;
      break;
    default:
      totalQty = resolveRateBasisQuantity(rate, variables);
      break;
  }

  const isFlatBasis = (basisKey === 'pertrip' || basisKey === 'flatrate' || basisKey === 'fixed');

  let baseAmount = isFlatBasis ? rateValue : (rateValue * totalQty);
  let excessQty = 0;
  let incrementAmount = 0;

  if (baseValue > 0 && incrementRate > 0 && totalQty > baseValue) {
    excessQty = totalQty - baseValue;
    incrementAmount = excessQty * incrementRate;
  }

  const amount = baseAmount + incrementAmount;

  return {
    amount: Number(amount.toFixed(2)),
    variables: {
      ...variables,
      calculatedQuantity: totalQty,
      baseQuantity: baseValue > 0 ? Math.min(totalQty, baseValue) : totalQty,
      excessQuantity: excessQty,
      incrementRate,
      incrementAmount: Number(incrementAmount.toFixed(2)),
    },
  };
}

function normalizeRateBasisOption(value) {
  return String(value || '').replace(/[^a-z0-9]/gi, '').trim().toLowerCase();
}

function getVariableQuantity(variables = {}, keys = [], fallback = 1) {
  for (const key of keys) {
    const quantity = numberOrZero(variables[key]);
    if (quantity) {
      return quantity;
    }
  }

  return fallback;
}

function resolveRateBasisQuantity(rate, variables = {}) {
  const category = resolveUomCategory(rate.rateBasisUom) || resolveRateBasisCategory(rate.rateBasisCode);

  if (category === 'weight') {
    return numberOrZero(variables.weight || variables.totalWeight) || 1;
  }

  if (category === 'volume') {
    return numberOrZero(variables.volume || variables.totalVolume) || 1;
  }

  if (category === 'distance') {
    return numberOrZero(variables.distance || variables.km) || 1;
  }

  return numberOrZero(variables.quantity || variables.qty) || 1;
}

function buildFormulaVariables(rate, filters) {
  const normalizedQuantity = normalizeRateBasisInputs(rate, filters);
  const variables = {
    rate: numberOrZero(rate.freightRate),
    freightRate: numberOrZero(rate.freightRate),
    quantity: numberOrZero(filters.quantity ?? filters.qty ?? rate.quantity),
    qty: numberOrZero(filters.quantity ?? filters.qty ?? rate.quantity),
    weight: numberOrZero(normalizedQuantity.weight ?? filters.weight ?? filters.totalWeight ?? rate.weight),
    totalWeight: numberOrZero(normalizedQuantity.totalWeight ?? filters.totalWeight ?? filters.weight ?? rate.weight),
    volume: numberOrZero(normalizedQuantity.volume ?? filters.volume ?? filters.totalVolume ?? rate.volume),
    totalVolume: numberOrZero(normalizedQuantity.totalVolume ?? filters.totalVolume ?? filters.volume ?? rate.volume),
    volumetricWeight: numberOrZero(filters.volumetricWeight ?? filters.totalVolumetricWeight ?? rate.volumetricWeight),
    totalVolumetricWeight: numberOrZero(filters.totalVolumetricWeight ?? filters.volumetricWeight ?? rate.totalVolumetricWeight),
    chargeableWeight: numberOrZero(filters.chargeableWeight ?? rate.chargeableWeight),
    distance: numberOrZero(normalizedQuantity.distance ?? filters.distance ?? filters.km ?? rate.km),
    km: numberOrZero(normalizedQuantity.km ?? filters.km ?? filters.distance ?? rate.km),
    baseValue: numberOrZero(rate.baseValue ?? filters.baseValue),
    incrementRate: numberOrZero(rate.incrementRate ?? filters.incrementRate),
    rateBasisUom: rate.rateBasisUom || null,
    inputRateBasisUom: normalizedQuantity.inputUom || null,
  };

  copyNumericFields(variables, rate);
  copyNumericFields(variables, filters);
  Object.assign(variables, normalizedQuantity);

  return variables;
}

function normalizeRateBasisInputs(rate, filters = {}) {
  const rateBasisUom = rate.rateBasisUom || filters.rateBasisUom;
  const category = resolveUomCategory(rateBasisUom) || resolveRateBasisCategory(rate.rateBasisCode);

  if (!category) {
    return {};
  }

  const input = getInputQuantityForCategory(category, filters, rate);
  if (input.value === undefined || input.value === null || input.value === '') {
    return {};
  }

  if (!rateBasisUom) {
    return buildCategoryQuantity(category, numberOrZero(input.value), input.uom, input.uom);
  }

  if (!input.uom) {
    throw AppError.badRequest(`${category}Uom is required for ${rateBasisUom} rate calculation`);
  }

  const convertedValue = convertUomValue(input.value, input.uom, rateBasisUom, category);
  return buildCategoryQuantity(category, convertedValue, input.uom, rateBasisUom);
}

function getInputQuantityForCategory(category, filters = {}, rate = {}) {
  if (category === 'weight') {
    return {
      value: filters.weight ?? filters.totalWeight ?? rate.weight,
      uom: filters.weightUom ?? filters.totalWeightUom ?? filters.rateBasisUom,
    };
  }

  if (category === 'volume') {
    return {
      value: filters.volume ?? filters.totalVolume ?? rate.volume,
      uom: filters.volumeUom ?? filters.totalVolumeUom ?? filters.rateBasisUom,
    };
  }

  return {
    value: filters.distance ?? filters.km ?? rate.km,
    uom: filters.distanceUom ?? filters.kmUom ?? filters.rateBasisUom ?? rate.transitUom,
  };
}

function buildCategoryQuantity(category, value, inputUom, rateBasisUom) {
  const common = {
    inputUom: inputUom || null,
    convertedRateBasisUom: rateBasisUom || null,
  };

  if (category === 'weight') {
    return {
      ...common,
      weight: value,
      totalWeight: value,
    };
  }

  if (category === 'volume') {
    return {
      ...common,
      volume: value,
      totalVolume: value,
    };
  }

  return {
    ...common,
    distance: value,
    km: value,
  };
}

function convertUomValue(value, fromUom, toUom, category) {
  const fromKey = normalizeUom(fromUom);
  const toKey = normalizeUom(toUom);

  if (!fromKey || !toKey || fromKey === toKey) {
    return numberOrZero(value);
  }

  const conversions = UOM_CONVERSIONS[category] || {};
  const fromFactor = conversions[fromKey];
  const toFactor = conversions[toKey];

  if (!fromFactor || !toFactor) {
    throw AppError.badRequest(`Cannot convert ${fromUom} to ${toUom} for ${category} rate calculation`);
  }

  return numberOrZero(value) * fromFactor / toFactor;
}

function resolveUomCategory(uom) {
  const key = normalizeUom(uom);
  if (!key) return null;

  for (const [category, conversions] of Object.entries(UOM_CONVERSIONS)) {
    if (conversions[key]) {
      return category;
    }
  }

  return null;
}

function resolveRateBasisCategory(rateBasisCode) {
  const key = normalizeFormulaKey(rateBasisCode);
  if (!key) return null;
  if (/(weight|wt|kg|ton|mt|kgs)/i.test(key)) return 'weight';
  if (/(volume|vol|cbm|cft|cube)/i.test(key)) return 'volume';
  if (/(distance|dist|km|kms|mile|route)/i.test(key)) return 'distance';
  return null;
}

function numberOrZero(value) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
}

function copyNumericFields(target, source = {}) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return;
  }

  for (const [key, value] of Object.entries(source)) {
    const numericValue = Number(value);
    if (Number.isFinite(numericValue)) {
      target[key] = numericValue;
    }
  }
}

function evaluateFormulaTokens(tokens = [], variables = {}) {
  if (!Array.isArray(tokens) || !tokens.length) {
    return variables.rate || 0;
  }

  const output = [];
  const operators = [];
  const precedence = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const validOperators = new Set(['+', '-', '*', '/', '(', ')']);

  for (const token of tokens) {
    const value = String(token?.value ?? '').trim();

    if (token?.type === 'field') {
      output.push(numberOrZero(variables[value]));
      continue;
    }

    if (token?.type === 'number') {
      output.push(numberOrZero(value));
      continue;
    }

    if (!validOperators.has(value)) {
      continue;
    }

    if (value === '(') {
      operators.push(value);
      continue;
    }

    if (value === ')') {
      while (operators.length && operators[operators.length - 1] !== '(') {
        output.push(operators.pop());
      }
      operators.pop();
      continue;
    }

    while (
      operators.length
      && operators[operators.length - 1] !== '('
      && precedence[operators[operators.length - 1]] >= precedence[value]
    ) {
      output.push(operators.pop());
    }

    operators.push(value);
  }

  while (operators.length) {
    output.push(operators.pop());
  }

  const stack = [];
  for (const item of output) {
    if (typeof item === 'number') {
      stack.push(item);
      continue;
    }

    const right = stack.pop() ?? 0;
    const left = stack.pop() ?? 0;

    switch (item) {
      case '+':
        stack.push(left + right);
        break;
      case '-':
        stack.push(left - right);
        break;
      case '*':
        stack.push(left * right);
        break;
      case '/':
        stack.push(right === 0 ? 0 : left / right);
        break;
      default:
        stack.push(0);
    }
  }

  return numberOrZero(stack.pop());
}

module.exports = {
  fetchContractRatesWithHierarchy,  
  logContractRate,
  filterContractRates
};
