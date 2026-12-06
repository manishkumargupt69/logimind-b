'use strict';

const commonUtility = require('../../../../shared/helpers/commonUtility');
const AppError = require('../../../../shared/errors/AppError');
const statusHandlerService = require('../../../masterData/configuration/statusHandler/statusHandler.service');

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toLowerCase();
}

function isUuid(val) {
    return typeof val === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val.trim());
}

function toBool(value) {
    if (typeof value === 'boolean') return value;
    if (isBlank(value)) return false;
    const str = String(value).trim().toLowerCase();
    return str === 'true' || str === 'yes' || str === '1';
}

function extractString(item, ...keys) {
    if (item === undefined || item === null) return '';
    if (typeof item === 'object') {
        for (const k of keys) {
            if (item[k]) return String(item[k]).trim();
        }
        return '';
    }
    return String(item).trim();
}

function collectKeys(rows, fields) {
    const fieldList = Array.isArray(fields) ? fields : [fields];
    const set = new Set();

    (rows || []).forEach((row) => {
        const d = row?.data || row || {};
        fieldList.forEach((f) => {
            const val = d[f];
            if (!isBlank(val)) {
                if (Array.isArray(val)) {
                    val.forEach((v) => {
                        const s = extractString(v, 'subServiceId', 'id', 'name');
                        if (s) set.add(s);
                    });
                } else {
                    const s = extractString(val, 'subServiceId', 'id', 'name');
                    if (s) set.add(s);
                }
            }
        });
    });

    return Array.from(set);
}

function indexEntityMap(entities, keyExtractors) {
    const map = new Map();
    (entities || []).forEach((entity) => {
        keyExtractors.forEach((fn) => {
            const key = fn(entity);
            if (key) {
                map.set(String(key).trim().toLowerCase(), entity);
                map.set(String(key).trim(), entity);
            }
        });
    });
    return map;
}

async function buildBookingRequestBusinessCache(rows, context, prisma) {
    const clientId = context.clientId != null ? Number(context.clientId) : undefined;
    const companyId = context.companyId ? String(context.companyId) : undefined;

    // 1. Collect distinct keys across all rows
    const customerKeys = collectKeys(rows, ['customerId', 'customerCode', 'customerName']);
    const shipPointKeys = collectKeys(rows, [
        'consignorId', 'consignorCode', 'consignorName',
        'consigneeId', 'consigneeCode', 'consigneeName'
    ]);
    const serviceKeys = collectKeys(rows, ['transportServiceTypeId', 'transportServiceName', 'transportServiceType']);
    const subServiceKeys = collectKeys(rows, ['transportSubService', 'subServiceNames', 'subServiceId']);
    const branchKeys = collectKeys(rows, [
        'bookingBranchId', 'bookingBranchName', 'bookingBranch', 'bookingBranchCode',
        'servingBranchName', 'servingBranchCode',
        'deliveryBranchName', 'deliveryBranchCode'
    ]);
    if (context?.branchId) branchKeys.push(context.branchId);
    if (context?.userBranchId) branchKeys.push(context.userBranchId);
    const riskCoverKeys = collectKeys(rows, ['riskCoverId', 'riskCoverName', 'riskCover']);
    const vehicleTypeKeys = collectKeys(rows, ['vehicleTypeId', 'vehicleType', 'vehicleTypeName']);
    const customerRefs = collectKeys(rows, 'customerPRRef');
    const networkNameKeys = collectKeys(rows, ['serviceNetwork', 'serviceNetworkName']);

    // 2. Build concise OR filters
    const toOrFilter = (keys, idField, ...nameFields) => {
        const uuids = keys.filter(isUuid);
        const names = keys.filter((k) => !isUuid(k));
        return [
            ...(uuids.length ? [{ [idField]: { in: uuids } }] : []),
            ...(names.length ? nameFields.map((f) => ({ [f]: { in: names } })) : [])
        ];
    };

    const customerOr = toOrFilter(customerKeys, 'id', 'code', 'name', 'nameCode');
    const shipPointOr = toOrFilter(shipPointKeys, 'id', 'code', 'name', 'nameCode');
    const branchOr = toOrFilter(branchKeys, 'id', 'branchName', 'branchCode', 'nameCode');
    const vehicleTypeOr = toOrFilter(vehicleTypeKeys, 'id', 'vehicleType');

    const serviceOr = [
        ...serviceKeys.filter(isUuid).map((id) => ({ id })),
        ...serviceKeys.filter((k) => !isUuid(k)).flatMap((name) => [
            { serviceName: { is: { itemName: name } } },
            { nameCode: name },
            { serviceCode: name }
        ])
    ];

    const subServiceOr = [
        ...subServiceKeys.filter(isUuid).map((id) => ({ id })),
        ...subServiceKeys.filter((k) => !isUuid(k)).flatMap((name) => [
            { name: { contains: name, mode: 'insensitive' } },
            { description: { contains: name, mode: 'insensitive' } },
            { subServiceName: { is: { itemName: { equals: name, mode: 'insensitive' } } } }
        ])
    ];

    // 3. Parallel Batch Fetch: Core Master Entities
    const [
        customers,
        contracts,
        shipPoints,
        services,
        subServices,
        branches,
        generalCodes,
        vehicleTypes,
        existingBookings
    ] = await Promise.all([
        customerOr.length
            ? prisma.MST_CC_Customer.findMany({
                  where: { clientId, companyId, deleted: false, OR: customerOr },
                  select: { id: true, code: true, name: true, nameCode: true }
              })
            : [],
        customerOr.length
            ? prisma.CNB_Contract_Header.findMany({
                  where: { clientId, companyId, deleted: false, customer: { OR: customerOr } },
                  orderBy: { createdAt: 'desc' },
                  select: { id: true, customerId: true }
              })
            : [],
        shipPointOr.length
            ? prisma.MST_OPS_ShipPoint.findMany({
                  where: { clientId, companyId, deleted: false, OR: shipPointOr },
                  select: {
                      id: true,
                      code: true,
                      name: true,
                      nameCode: true,
                      customerId: true,
                      branchId: true,
                      address1: true,
                      address2: true,
                      contactPhone: true,
                      contactEmail: true,
                      city: {
                          select: {
                              id: true,
                              name: true,
                              clientWiseCity: {
                                  where: { clientId, companyId },
                                  select: {
                                      pickupBranchId: true,
                                      deliveryBranchId: true,
                                      salesOffice: { select: { branchName: true } }
                                  }
                              }
                          }
                      }
                  }
              })
            : [],
        serviceOr.length
            ? prisma.MST_OPS_Service.findMany({
                  where: { clientId, companyId, deleted: false, OR: serviceOr },
                  select: { id: true, serviceCode: true, nameCode: true, serviceName: { select: { itemName: true } } }
              })
            : [],
        subServiceOr.length
            ? prisma.MST_OPS_Sub_Service.findMany({
                  where: { deleted: false, OR: subServiceOr },
                  select: { id: true, name: true, description: true, serviceMasterId: true, subServiceName: { select: { itemName: true } } }
              })
            : [],
        branchOr.length
            ? prisma.MST_ADM_Branch.findMany({
                  where: { clientId, companyId, deleted: false, OR: branchOr },
                  select: { id: true, branchName: true, branchCode: true, nameCode: true }
              })
            : [],
        prisma.MST_GBL_GeneralCode.findMany({
            where: {
                deleted: false,
                codeType: { in: ['RiskCover', 'BookingStatus', 'DocumentType'] }
            },
            select: { id: true, codeType: true, codeValue: true }
        }),
        vehicleTypeOr.length
            ? prisma.MST_FLT_Vehicle_Type.findMany({
                  where: { OR: vehicleTypeOr },
                  select: { id: true, vehicleType: true }
              })
            : [],
        customerRefs.length
            ? prisma.OM_BR_Header.findMany({
                  where: { clientId, companyId, customerPRRef: { in: customerRefs } },
                  select: { customerPRRef: true }
              })
            : []
    ]);

    // 4. Targeted Fetch: Service Networks
    const matchedServiceIds = services.map((s) => s.id);
    const matchedSubServiceIds = subServices.map((s) => s.id);
    const hasNetworkFilter = (matchedServiceIds.length && matchedSubServiceIds.length) || networkNameKeys.length;

    const serviceNetworks = hasNetworkFilter
        ? await prisma.MST_OPS_Service_Network.findMany({
              where: {
                  deleted: false,
                  OR: [
                      ...(matchedServiceIds.length && matchedSubServiceIds.length
                          ? [{ serviceId: { in: matchedServiceIds }, subServiceId: { in: matchedSubServiceIds } }]
                          : []),
                      ...(networkNameKeys.length ? [{ name: { in: networkNameKeys } }] : [])
                  ]
              },
              select: {
                  id: true,
                  name: true,
                  serviceId: true,
                  subServiceId: true,
                  fromGeoName: true,
                  toGeoName: true,
                  companyId: true,
                  network: { select: { transitTime: true } }
              }
          })
        : [];

    const customerMap = indexEntityMap(customers, [(c) => c.id, (c) => c.code, (c) => c.name, (c) => c.nameCode]);
    const shipPointMap = indexEntityMap(shipPoints, [(s) => s.id, (s) => s.code, (s) => s.name, (s) => s.nameCode]);
    const serviceMap = indexEntityMap(services, [(s) => s.id, (s) => s.serviceCode, (s) => s.nameCode, (s) => s.serviceName?.itemName]);
    const branchMap = indexEntityMap(branches, [(b) => b.id, (b) => b.branchCode, (b) => b.branchName, (b) => b.nameCode]);
    const vehicleTypeMap = indexEntityMap(vehicleTypes, [(v) => v.id, (v) => v.vehicleType]);

    const contractMap = new Map();
    contracts.forEach((c) => contractMap.set(c.customerId, c));

    const existingBookingMap = new Map();
    existingBookings.forEach((b) => existingBookingMap.set(normalizeKey(b.customerPRRef), b));

    // Sub-service maps: O(1) resolution by ID or by (serviceMasterId + name)
    const subServiceById = new Map();
    const subServicesByService = new Map();
    const subServiceLookup = new Map();

    subServices.forEach((s) => {
        subServiceById.set(s.id, s);
        if (s.serviceMasterId) {
            const list = subServicesByService.get(s.serviceMasterId) || [];
            list.push(s);
            subServicesByService.set(s.serviceMasterId, list);

            if (s.name) {
                subServiceLookup.set(`${s.serviceMasterId}_${normalizeKey(s.name)}`, s);
                const stripped = s.name.replace(/\s*\([^)]*\)$/, '').trim();
                if (stripped) {
                    subServiceLookup.set(`${s.serviceMasterId}_${normalizeKey(stripped)}`, s);
                }
            }
            if (s.description) {
                subServiceLookup.set(`${s.serviceMasterId}_${normalizeKey(s.description)}`, s);
            }
            if (s.subServiceName?.itemName) {
                subServiceLookup.set(`${s.serviceMasterId}_${normalizeKey(s.subServiceName.itemName)}`, s);
            }
            subServiceLookup.set(`${s.serviceMasterId}_${s.id}`, s);
        }
    });

    // Service Network maps: O(1) resolution by (serviceId + subServiceId)
    const networksByServiceAndSubService = new Map();
    const networkByName = new Map();

    serviceNetworks.forEach((n) => {
        if (n.name) networkByName.set(normalizeKey(n.name), n);
        if (n.serviceId && n.subServiceId) {
            const pairKey = `${n.serviceId}_${n.subServiceId}`;
            const list = networksByServiceAndSubService.get(pairKey) || [];
            list.push(n);
            networksByServiceAndSubService.set(pairKey, list);
        }
    });

    // General code maps
    const riskCoverMap = new Map();
    let draftStatus = null;
    let submittedStatus = null;
    let brPrefixType = null;
    let cnPrefixType = null;

    generalCodes.forEach((gc) => {
        if (gc.codeType === 'RiskCover') {
            riskCoverMap.set(gc.id, gc);
            riskCoverMap.set(normalizeKey(gc.codeValue), gc);
        } else if (gc.codeType === 'BookingStatus') {
            if (gc.codeValue === 'Draft') draftStatus = gc;
            if (gc.codeValue === 'Submitted') submittedStatus = gc;
        } else if (gc.codeType === 'DocumentType') {
            if (gc.codeValue === 'BR') brPrefixType = gc;
            if (gc.codeValue === 'CN') cnPrefixType = gc;
        }
    });

    return {
        customerMap,
        contractMap,
        consignorMap: shipPointMap,
        consigneeMap: shipPointMap,
        serviceMap,
        subServiceById,
        subServicesByService,
        subServiceLookup,
        branchMap,
        riskCoverMap,
        vehicleTypeMap,
        existingBookingMap,
        networksByServiceAndSubService,
        networkByName,
        draftStatus,
        submittedStatus,
        brPrefixType,
        cnPrefixType
    };
}

function validateCustomerPRRef(payload, cache, errors) {
    if (payload.customerPRRef && cache.existingBookingMap.has(normalizeKey(payload.customerPRRef))) {
        errors.push(`Customer Ref "${payload.customerPRRef}" already exists.`);
    }
}

function resolveCustomerAndContract(payload, cache, errors) {
    const candidate = payload.customerId || payload.customerCode || payload.customerName;
    const customer = cache.customerMap.get(normalizeKey(candidate)) || cache.customerMap.get(candidate);

    if (!customer) {
        errors.push(`Customer "${candidate || ''}" not found.`);
        return null;
    }

    payload.customerId = customer.id;
    payload.customerCode = customer.code;
    payload.customerName = customer.name;

    if (!payload.customerContractId) {
        const contract = cache.contractMap.get(customer.id);
        if (contract) payload.customerContractId = contract.id;
    }
    return customer;
}

function resolveConsignorAndServingBranch(payload, cache, customer, errors, options = {}) {
    const candidate = payload.consignorId || payload.consignorCode || payload.consignorName;
    const consignor = cache.consignorMap.get(normalizeKey(candidate)) || cache.consignorMap.get(candidate);

    if (!consignor) {
        errors.push(`Consignor "${candidate || ''}" not found.`);
        return null;
    }

    payload.consignorId = consignor.id;
    payload.consignorCode = consignor.code;
    payload.consignorName = consignor.name;
    payload.consignorAddress = payload.consignorAddress || [consignor.address1, consignor.address2].filter(Boolean).join(', ') || null;
    payload.consignorMobile = payload.consignorMobile || consignor.contactPhone || null;
    payload.consignorEmail = payload.consignorEmail || consignor.contactEmail || null;

    const isStandardApi = (options?.source === 'Standard API') || (payload?.source === 'Standard API');
    if (!isStandardApi && customer && consignor.customerId && consignor.customerId !== customer.id) {
        errors.push(`Consignor "${consignor.name}" is not mapped to Customer "${customer.name}".`);
    }

    // Auto-resolve Serving Branch (Pickup Branch) strictly from Consignor
    if (!payload.servingBranchId) {
        const branchCandidate = payload.servingBranchName || payload.servingBranchCode;
        if (branchCandidate) {
            const b = cache.branchMap.get(normalizeKey(branchCandidate)) || cache.branchMap.get(branchCandidate);
            if (b) payload.servingBranchId = b.id;
        }
        if (!payload.servingBranchId && consignor.branchId) {
            payload.servingBranchId = consignor.branchId;
        }
        if (!payload.servingBranchId) {
            const cityConfig = consignor.city?.clientWiseCity?.[0];
            if (cityConfig?.pickupBranchId) {
                payload.servingBranchId = cityConfig.pickupBranchId;
            } else if (payload.bookingBranchId) {
                payload.servingBranchId = payload.bookingBranchId;
            } else if (isStandardApi && cache.branchMap && cache.branchMap.size > 0) {
                payload.servingBranchId = cache.branchMap.values().next().value?.id;
            } else {
                errors.push(`Consignor "${consignor.name}" has no Pickup Branch configured for its City.`);
            }
        }
    }
    return consignor;
}

function resolveConsigneeAndDeliveryBranch(payload, cache, customer, errors, options = {}) {
    const candidate = payload.consigneeId || payload.consigneeCode || payload.consigneeName;
    const consignee = cache.consigneeMap.get(normalizeKey(candidate)) || cache.consigneeMap.get(candidate);

    if (!consignee) {
        errors.push(`Consignee "${candidate || ''}" not found.`);
        return null;
    }

    payload.consigneeId = consignee.id;
    payload.consigneeCode = consignee.code;
    payload.consigneeName = consignee.name;
    payload.consigneeAddress = payload.consigneeAddress || [consignee.address1, consignee.address2].filter(Boolean).join(', ') || null;
    payload.consigneeMobile = payload.consigneeMobile || consignee.contactPhone || null;
    payload.consigneeEmail = payload.consigneeEmail || consignee.contactEmail || null;

    const isStandardApi = (options?.source === 'Standard API') || (payload?.source === 'Standard API');
    if (!isStandardApi && customer && consignee.customerId && consignee.customerId !== customer.id) {
        errors.push(`Consignee "${consignee.name}" is not mapped to Customer "${customer.name}".`);
    }

    // Auto-resolve Delivery Branch strictly from Consignee
    if (!payload.deliveryBranchId) {
        const branchCandidate = payload.deliveryBranchName || payload.deliveryBranchCode;
        if (branchCandidate) {
            const b = cache.branchMap.get(normalizeKey(branchCandidate)) || cache.branchMap.get(branchCandidate);
            if (b) payload.deliveryBranchId = b.id;
        }
        if (!payload.deliveryBranchId && consignee.branchId) {
            payload.deliveryBranchId = consignee.branchId;
        }
        if (!payload.deliveryBranchId) {
            const cityConfig = consignee.city?.clientWiseCity?.[0];
            if (cityConfig?.deliveryBranchId) {
                payload.deliveryBranchId = cityConfig.deliveryBranchId;
            } else if (payload.bookingBranchId) {
                payload.deliveryBranchId = payload.bookingBranchId;
            } else if (isStandardApi && cache.branchMap && cache.branchMap.size > 0) {
                payload.deliveryBranchId = cache.branchMap.values().next().value?.id;
            } else {
                errors.push(`Consignee "${consignee.name}" has no Delivery Branch configured for its City.`);
            }
        }
    }
    return consignee;
}

function resolveBookingBranch(payload, cache, errors, context = {}, options = {}) {
    const candidate = payload.bookingBranchId || payload.bookingBranch || payload.bookingBranchName || payload.bookingBranchCode;
    const userBranch = context?.branchId || context?.userBranchId;
    const assignedBranch = candidate || userBranch;

    if (assignedBranch) {
        const b = cache.branchMap.get(normalizeKey(assignedBranch)) || cache.branchMap.get(assignedBranch);
        if (b) {
            payload.bookingBranchId = b.id;
        } else if (isUuid(assignedBranch)) {
            payload.bookingBranchId = assignedBranch;
        } else {
            errors.push(`Booking Branch "${assignedBranch}" not found.`);
        }
    } else {
        errors.push('Booking Branch is required (assign user branch or provide in header/payload).');
    }
}

function resolveTransportServiceAndSubServices(payload, cache, errors) {
    const serviceCandidate = payload.transportServiceTypeId || payload.transportServiceName || payload.transportServiceType;
    const service = cache.serviceMap.get(normalizeKey(serviceCandidate)) || cache.serviceMap.get(serviceCandidate);

    if (!service) {
        errors.push(`Transport service "${serviceCandidate || ''}" not found.`);
        return;
    }
    payload.transportServiceTypeId = service.id;

    // Collect requested sub-services
    let rawSubServices = [];
    if (Array.isArray(payload.transportSubService) && payload.transportSubService.length) {
        rawSubServices = payload.transportSubService;
    } else if (Array.isArray(payload.subServiceNames) && payload.subServiceNames.length) {
        rawSubServices = payload.subServiceNames;
    } else if (payload.subServiceId) {
        rawSubServices = [payload.subServiceId];
    } else if (payload.transportSubService) {
        rawSubServices = [payload.transportSubService];
    }

    if (!rawSubServices.length) {
        errors.push('Transport Sub Service is required.');
        return;
    }

    const resolvedIds = [];
    const missing = [];

    rawSubServices.forEach((item) => {
        const str = extractString(item, 'subServiceId', 'id', 'name');
        const norm = normalizeKey(str);

        // O(1) sub-service lookup by serviceId + normalized name/code/id
        let match = cache.subServiceLookup.get(`${service.id}_${norm}`) ||
                    (isUuid(str) ? cache.subServiceById.get(str) : null);

        if (!match) {
            const stripped = norm.replace(/\s*\([^)]*\)$/, '').trim();
            match = cache.subServiceLookup.get(`${service.id}_${stripped}`);
        }

        if (match && match.serviceMasterId === service.id) {
            resolvedIds.push(match.id);
        } else {
            missing.push(str);
        }
    });

    if (missing.length) {
        errors.push(`Transport Sub Service(s) "${missing.join(', ')}" not found or do not belong to selected Service.`);
    }

    if (resolvedIds.length) {
        payload.subServiceId = resolvedIds[0];
        payload.transportSubService = resolvedIds;
    }
}

function resolveServiceNetworkAndEdd(payload, cache, consignor, consignee, errors) {
    if (payload.serviceNetworkId || !payload.transportServiceTypeId || !payload.subServiceId) return;

    const consignorCity = normalizeKey(consignor?.city?.name);
    const consigneeCity = normalizeKey(consignee?.city?.name);
    const consignorSalesOffice = normalizeKey(consignor?.city?.clientWiseCity?.[0]?.salesOffice?.branchName);
    const consigneeSalesOffice = normalizeKey(consignee?.city?.clientWiseCity?.[0]?.salesOffice?.branchName);
    const networkCandidate = normalizeKey(payload.serviceNetworkName || payload.serviceNetwork);

    const pairKey = `${payload.transportServiceTypeId}_${payload.subServiceId}`;
    const candidateNetworks = cache.networksByServiceAndSubService.get(pairKey) || [];

    // Multi-tier resolution:
    // Tier 1: City to City match
    let matchedNet = null;
    if (consignorCity && consigneeCity) {
        matchedNet = candidateNetworks.find((n) => normalizeKey(n.fromGeoName) === consignorCity && normalizeKey(n.toGeoName) === consigneeCity);
    }
    // Tier 2: Sales Office to Sales Office match
    if (!matchedNet && consignorSalesOffice && consigneeSalesOffice) {
        matchedNet = candidateNetworks.find((n) => normalizeKey(n.fromGeoName) === consignorSalesOffice && normalizeKey(n.toGeoName) === consigneeSalesOffice);
    }
    // Tier 3: Explicit network name match
    if (!matchedNet && networkCandidate) {
        matchedNet = cache.networkByName.get(networkCandidate);
    }
    // Tier 4: Fallback to first network configured for this service & sub-service
    if (!matchedNet && candidateNetworks.length) {
        matchedNet = candidateNetworks[0];
    }

    if (!matchedNet) {
        errors.push('Service Network not configured for selected Service and Sub Service between Consignor and Consignee.');
        return;
    }

    payload.serviceNetworkId = matchedNet.id;

    // EDD Calculation: Pickup DateTime + Legs Transit Hours + 24 hours buffer
    if (payload.pickupDateTime && matchedNet.network?.length) {
        const totalTransitHours = matchedNet.network.reduce((sum, leg) => sum + (leg.transitTime || 0), 0);
        const pickup = new Date(payload.pickupDateTime);
        const calculatedEdd = new Date(pickup.getTime() + (totalTransitHours + 24) * 60 * 60 * 1000);
        if (!payload.edd) payload.edd = calculatedEdd;
    }
}

function resolveRiskCover(payload, cache, errors) {
    const candidate = payload.riskCoverId || payload.riskCoverName || payload.riskCover;
    if (candidate) {
        const rc = cache.riskCoverMap.get(normalizeKey(candidate)) || cache.riskCoverMap.get(candidate);
        if (rc) {
            payload.riskCoverId = rc.id;
        } else {
            errors.push(`Risk Cover "${candidate}" not found.`);
        }
    } else {
        errors.push('Risk Cover is required.');
    }
}

function resolveVehicleType(payload, cache) {
    const candidate = payload.vehicleTypeId || payload.vehicleType || payload.vehicleTypeName;
    if (candidate) {
        const vt = cache.vehicleTypeMap.get(normalizeKey(candidate)) || cache.vehicleTypeMap.get(candidate);
        payload.vehicleTypeId = vt?.id || null;
    }
}

function validateFlagsAndDates(payload, errors) {
    if (payload.needPickup === true || String(payload.needPickup).trim().toLowerCase() === 'true') {
        payload.dropByConsignor = false;
    }
    payload.dropByConsignor = toBool(payload.dropByConsignor);
    payload.pickupByConsignee = toBool(payload.pickupByConsignee);

    const hasBrDate = Boolean(payload.brDateTime && !isNaN(new Date(payload.brDateTime).getTime()));
    const hasPickupDate = Boolean(payload.pickupDateTime && !isNaN(new Date(payload.pickupDateTime).getTime()));

    let brDate;
    let pickupDate;

    if (hasPickupDate && !hasBrDate) {
        pickupDate = new Date(payload.pickupDateTime);
        brDate = new Date(pickupDate);
    } else if (hasBrDate && !hasPickupDate) {
        brDate = new Date(payload.brDateTime);
        pickupDate = new Date(brDate);
    } else if (hasBrDate && hasPickupDate) {
        brDate = new Date(payload.brDateTime);
        pickupDate = new Date(payload.pickupDateTime);
    } else {
        brDate = new Date();
        pickupDate = new Date(brDate);
    }

    payload.brDateTime = brDate;
    payload.pickupDateTime = pickupDate;

    if (payload.rdd) {
        const rdd = new Date(payload.rdd);
        if (!isNaN(rdd.getTime())) {
            payload.rdd = rdd;
        }
    }

    if (payload.edd) {
        const edd = new Date(payload.edd);
        if (!isNaN(edd.getTime())) {
            payload.edd = edd;
        }
    }

    // Normalize to calendar day for date comparison (avoids false-positive time comparisons)
    const brDay = new Date(payload.brDateTime);
    const pickupDay = new Date(payload.pickupDateTime);
    brDay.setHours(0, 0, 0, 0);
    pickupDay.setHours(0, 0, 0, 0);

    if (pickupDay < brDay) {
        errors.push('Pickup Date cannot be before Booking Request Date.');
    }

    if (payload.rdd && payload.edd) {
        const rdd = payload.rdd instanceof Date ? payload.rdd : new Date(payload.rdd);
        const edd = payload.edd instanceof Date ? payload.edd : new Date(payload.edd);
        if (!isNaN(rdd.getTime()) && !isNaN(edd.getTime()) && rdd < edd) {
            errors.push('RDD cannot be before Expected Delivery Date (EDD).');
        }
    }
}

function sanitizeMeasures(payload, errors) {
    payload.isHazordous = toBool(payload.isHazordous);

    const intFields = ['totalPackages'];
    const floatFields = ['totalWeight', 'totalVolume', 'totalDistance', 'freightCharge', 'TotalAmount', 'riskCoverAmount'];

    intFields.forEach((f) => {
        if (payload[f] != null && payload[f] !== '') {
            const parsed = parseInt(payload[f], 10);
            payload[f] = Number.isFinite(parsed) ? parsed : null;
        }
    });

    floatFields.forEach((f) => {
        if (payload[f] != null && payload[f] !== '') {
            const parsed = parseFloat(payload[f]);
            payload[f] = Number.isFinite(parsed) ? parsed : null;
        }
    });

    if (payload.loadWeight != null && payload.loadWeight !== '') {
        const parsedWeight = parseFloat(payload.loadWeight);
        if (!Number.isFinite(parsedWeight)) {
            errors.push('Load Weight must be a valid number.');
            payload.loadWeight = null;
        } else if (parsedWeight < 0) {
            errors.push('Load Weight cannot be negative.');
            payload.loadWeight = parsedWeight;
        } else {
            payload.loadWeight = parsedWeight;
        }
    } else {
        payload.loadWeight = null;
    }
}

function assignStatusAndSource(payload, cache, errors, options = {}) {
    const isSubmit = Boolean(payload.submit);
    payload.submit = isSubmit;

    if (isSubmit) {
        if (!cache.submittedStatus) {
            errors.push("Booking Status 'Submitted' not found in master.");
        } else {
            payload.brStatusId = cache.submittedStatus.id;
        }
    } else {
        if (!cache.draftStatus) {
            errors.push("Booking Status 'Draft' not found in master.");
        } else {
            payload.brStatusId = cache.draftStatus.id;
        }
    }

    payload.gcNumber = payload.gcNumber || null;
    payload.isGCGenerated = payload.isGCGenerated || false;
    payload.source = payload.source || options.source || 'WEB';
}

function cleanupTransientFields(payload) {
    delete payload.branchId;
    delete payload.transportServiceName;
    delete payload.subServiceNames;
    delete payload.riskCoverName;
    delete payload.bookingBranchName;
    delete payload.bookingBranchCode;
    delete payload.servingBranchName;
    delete payload.servingBranchCode;
    delete payload.deliveryBranchName;
    delete payload.deliveryBranchCode;
    delete payload.serviceNetwork;
    delete payload.serviceNetworkName;
    delete payload.billingParty;
    delete payload.transportServiceType;
    delete payload.vehicleType;
    delete payload.vehicleTypeName;
    delete payload.riskCover;
    delete payload.bookingBranch;
    delete payload.contractId;
    delete payload.needPickup;
}

function validateBookingBusinessPayload(data, cache, prismaOrOptions, context, maybeOptions = {}) {
    const options = (prismaOrOptions && typeof prismaOrOptions.$transaction !== 'function' && !prismaOrOptions.findUnique)
        ? prismaOrOptions
        : (maybeOptions || {});

    const payload = { ...data };
    const errors = [];

    validateCustomerPRRef(payload, cache, errors);
    const customer = resolveCustomerAndContract(payload, cache, errors);
    const consignor = resolveConsignorAndServingBranch(payload, cache, customer, errors, options);
    const consignee = resolveConsigneeAndDeliveryBranch(payload, cache, customer, errors, options);

    if (payload.consignorId && payload.consigneeId && payload.consignorId === payload.consigneeId) {
        errors.push('Consignor and Consignee cannot be the same.');
    }

    const ctx = options.context || options;
    resolveBookingBranch(payload, cache, errors, ctx, options);
    resolveTransportServiceAndSubServices(payload, cache, errors);
    resolveServiceNetworkAndEdd(payload, cache, consignor, consignee, errors);
    resolveRiskCover(payload, cache, errors);
    resolveVehicleType(payload, cache);
    validateFlagsAndDates(payload, errors);
    sanitizeMeasures(payload, errors);
    assignStatusAndSource(payload, cache, errors, options);
    cleanupTransientFields(payload);

    return { errors, payload };
}

async function prepareBookingBusinessPayload(data, context, prisma, options = {}) {
    const cache = options.cache || (await buildBookingRequestBusinessCache([{ data }], context, prisma));
    const result = validateBookingBusinessPayload(data, cache, { ...options, context });

    // Validate status transition if submitted
    if (result.payload.submit && statusHandlerService?.validateNextStatusTransition && options.validateTransition !== false) {
        try {
            await statusHandlerService.validateNextStatusTransition({
                documentType: 'BR',
                currentStatus: 'Draft',
                nextStatus: 'Submitted',
                clientId: context.clientId,
                companyId: context.companyId,
                tx: prisma
            });
        } catch (stErr) {
            result.errors.push(stErr.message);
        }
    }

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    // Auto-generate Booking Number
    if (!result.errors.length && options.generateBookingNo !== false && !result.payload.bookingNo) {
        if (!cache.brPrefixType) {
            const err = "Prefix type 'BR' (Booking Request) not found in DocumentType master.";
            if (options.throwOnError !== false) throw AppError.notFound(err);
            result.errors.push(err);
        } else if (!result.payload.servingBranchId && !result.payload.bookingBranchId) {
            const err = 'Booking Branch is required to generate Booking Number.';
            if (options.throwOnError !== false) throw AppError.badRequest(err);
            result.errors.push(err);
        } else {
            result.payload.bookingNo = await commonUtility.generatePrefixNumber({
                typeId: cache.brPrefixType.id,
                branchId: result.payload.servingBranchId || result.payload.bookingBranchId,
                clientId: context.clientId,
                companyId: context.companyId,
                tx: prisma
            });
        }
    }

    // Auto-generate GC Number if dropByConsignor is true
    if (!result.errors.length && result.payload.dropByConsignor && !result.payload.gcNumber) {
        result.payload.gcNumber = await commonUtility.generateCnNumber({
            customerId: result.payload.customerId,
            branchId: result.payload.servingBranchId || result.payload.bookingBranchId,
            servingBranchId: result.payload.servingBranchId,
            clientId: context.clientId,
            companyId: context.companyId,
            user: context.user?.name || result.payload.createdBy,
            userName: context.user?.name || result.payload.createdBy,
            tx: prisma
        });
    }

    return result;
}

async function validateBookingBusinessRows(rows, context, prisma, options = {}) {
    if (!rows?.length) return [];

    // 1. Build parallel batch cache once for all rows
    const cache = await buildBookingRequestBusinessCache(rows, context, prisma);

    // 2. Identify in-file duplicate customerPRRefs
    const seenCustomerRefs = new Set();
    const duplicatedCustomerRefs = new Set();

    rows.forEach((row) => {
        const ref = normalizeKey(row.data?.customerPRRef || row.customerPRRef);
        if (!ref) return;
        if (seenCustomerRefs.has(ref)) duplicatedCustomerRefs.add(ref);
        seenCustomerRefs.add(ref);
    });

    // 3. Pre-validate status transition once for the entire batch if any row submits
    const hasSubmitRows = rows.some((r) => Boolean((r.data || r).submit));
    let transitionError = null;
    if (hasSubmitRows && statusHandlerService?.validateNextStatusTransition) {
        try {
            await statusHandlerService.validateNextStatusTransition({
                documentType: 'BR',
                currentStatus: 'Draft',
                nextStatus: 'Submitted',
                clientId: context.clientId,
                companyId: context.companyId,
                tx: prisma
            });
        } catch (err) {
            transitionError = err.message;
        }
    }

    const results = [];

    // 4. Validate each row 100% in-memory with sub-millisecond execution
    for (const row of rows) {
        const rowData = row.data || row;
        const { payload, errors } = validateBookingBusinessPayload(
            rowData,
            cache,
            { ...options, context, isBulkUpload: true, throwOnError: false, source: options.source || 'BULKUPLOAD' }
        );

        if (transitionError && payload.submit) {
            errors.push(transitionError);
        }

        const ref = normalizeKey(rowData.customerPRRef);
        if (ref && duplicatedCustomerRefs.has(ref)) {
            errors.push(`Customer Ref "${rowData.customerPRRef}" is duplicated within this upload file.`);
        }

        // Sequential Booking Number generation for error-free rows
        if (errors.length === 0 && !payload.bookingNo) {
            if (!cache.brPrefixType) {
                errors.push("Prefix type 'BR' (Booking Request) not found in DocumentType master.");
            } else if (!payload.servingBranchId && !payload.bookingBranchId) {
                errors.push('Booking Branch is required to generate Booking Number.');
            } else {
                try {
                    payload.bookingNo = await commonUtility.generatePrefixNumber({
                        typeId: cache.brPrefixType.id,
                        branchId: payload.servingBranchId || payload.bookingBranchId,
                        clientId: context.clientId,
                        companyId: context.companyId,
                        tx: prisma
                    });
                } catch (err) {
                    errors.push(`Booking Number generation error: ${err.message}`);
                }
            }
        }

        // Sequential GC Number generation if dropByConsignor is true
        if (errors.length === 0 && payload.dropByConsignor && !payload.gcNumber) {
            try {
                payload.gcNumber = await commonUtility.generateCnNumber({
                    customerId: payload.customerId,
                    branchId: payload.servingBranchId || payload.bookingBranchId,
                    servingBranchId: payload.servingBranchId,
                    clientId: context.clientId,
                    companyId: context.companyId,
                    user: context.user?.name || payload.createdBy,
                    userName: context.user?.name || payload.createdBy,
                    tx: prisma
                });
            } catch (err) {
                errors.push(`CN Number generation error: ${err.message}`);
            }
        }

        // Format dates as ISO string for clean DB insertion
        const dateFields = ['brDateTime', 'pickupDateTime', 'rdd', 'edd'];
        dateFields.forEach((f) => {
            if (!payload[f]) return;
            const d = new Date(payload[f]);
            if (!isNaN(d.getTime())) payload[f] = d.toISOString();
        });

        results.push({
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : payload
        });
    }

    return results;
}

module.exports = {
    buildBookingRequestBusinessCache,
    validateBookingBusinessPayload,
    validateBookingRequestPayload: validateBookingBusinessPayload,
    prepareBookingBusinessPayload,
    validateBookingBusinessRows
};