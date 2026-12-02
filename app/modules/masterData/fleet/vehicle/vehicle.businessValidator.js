'use strict';

const AppError = require('../../../../shared/errors/AppError');

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeVehicleNumber(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function applyIfPresent(target, field, value) {
    if (!isBlank(value)) {
        target[field] = value;
    }
}

function collectIds(rows, field) {
    return Array.from(new Set(
        rows
            .map((row) => row?.data ? row.data[field] : row[field])
            .filter((value) => !isBlank(value))
    ));
}

function isFleetHubBranch(branch) {
    if (!branch?.branchTypes?.length) return false;
    return branch.branchTypes.some((bt) => {
        const val = bt?.type?.codeValue ? String(bt.type.codeValue).trim().toLowerCase() :
                    (bt?.codeValue ? String(bt.codeValue).trim().toLowerCase() : '');
        return val === 'fleet hub' || val === 'fleethub' || val === 'fleet_hub';
    });
}

async function buildVehicleBusinessCache(rows, context, db, options = {}) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];
    const rawFleetTrafficValues = Array.from(new Set(
        dataRows.flatMap((r) => {
            const d = r?.data || r;
            const vals = [];
            if (!isBlank(d.fleetTrafficId)) vals.push(String(d.fleetTrafficId).trim());
            if (!isBlank(d.fleetTrafficName)) vals.push(String(d.fleetTrafficName).trim());
            if (typeof d.fleetTraffic === 'string' && !isBlank(d.fleetTraffic)) vals.push(d.fleetTraffic.trim());
            if (typeof d.fleetTraffic === 'object' && d.fleetTraffic !== null) {
                if (d.fleetTraffic.id) vals.push(String(d.fleetTraffic.id).trim());
                if (d.fleetTraffic.fleetTrafficName) vals.push(String(d.fleetTraffic.fleetTrafficName).trim());
            }
            return vals;
        })
    ));

    const modelIds = collectIds(dataRows, 'modelId');
    const controllingLocationIds = collectIds(dataRows, 'controllingLocationId');
    const vehicleNumbers = Array.from(new Set(
        dataRows
            .map((row) => normalizeVehicleNumber(row?.data ? row.data.vehicleNumber : row.vehicleNumber))
            .filter(Boolean)
    ));
    const lowerVehicleNumbers = vehicleNumbers.map((v) => v.toLowerCase());
    const queryVehicleNumbers = Array.from(new Set([...vehicleNumbers, ...lowerVehicleNumbers]));

    const [fleetTrafficRows, modelRows, existingVehicles, dnaStatus] = await Promise.all([
        rawFleetTrafficValues.length ? db.MST_FLT_Fleet_Traffic.findMany({
            where: {
                OR: [
                    { id: { in: rawFleetTrafficValues } },
                    { fleetTrafficName: { in: rawFleetTrafficValues } }
                ],
                ...(clientId ? { clientId } : {})
            },
            select: {
                id: true,
                fleetTrafficName: true,
                branchId: true,
                fleetSupervisorId: true,
                fleetSupervisor: true
            }
        }) : [],
        modelIds.length ? db.MST_FLT_Product_Model.findMany({
            where: {
                id: { in: modelIds },
                deleted: false,
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {})
            },
            select: {
                id: true,
                makeId: true,
                emissionStandardId: true,
                tareWeightTon: true,
                capacityTon: true,
                grossWeightTon: true,
                totalTyres: true,
                noOfTyresWithoutStephne: true,
                noOfStephne: true
            }
        }) : [],
        queryVehicleNumbers.length ? db.MST_FLT_Vehicle.findMany({
            where: {
                vehicleNumber: { in: queryVehicleNumbers },
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
                ...(options.excludeVehicleId ? { id: { not: options.excludeVehicleId } } : {})
            },
            select: { id: true, vehicleNumber: true, vehicleStatusId: true }
        }) : [],
        options.resolveDnaStatus === false ? null : db.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: 'VehicleStatus',
                codeValue: 'DNA',
                deleted: false
            },
            select: { id: true }
        })
    ]);

    const fleetTrafficMap = new Map();
    fleetTrafficRows.forEach((item) => {
        if (item.id) fleetTrafficMap.set(String(item.id).trim(), item);
        if (item.fleetTrafficName) fleetTrafficMap.set(String(item.fleetTrafficName).trim().toUpperCase(), item);
    });

    const branchIds = Array.from(new Set([
        ...fleetTrafficRows.map((ft) => ft.branchId).filter(Boolean),
        ...controllingLocationIds
    ]));

    const branchRows = branchIds.length ? await db.MST_ADM_Branch.findMany({
        where: {
            id: { in: branchIds },
            ...(clientId ? { clientId } : {}),
            ...(companyId ? { companyId } : {})
        },
        select: {
            id: true,
            branchName: true,
            branchTypes: {
                select: {
                    type: {
                        select: {
                            codeValue: true
                        }
                    }
                }
            }
        }
    }) : [];

    return {
        fleetTrafficMap,
        modelById: new Map(modelRows.map((item) => [item.id, item])),
        branchById: new Map(branchRows.map((item) => [item.id, item])),
        existingVehicleByNumber: new Map(
            existingVehicles.map((item) => [normalizeVehicleNumber(item.vehicleNumber), item])
        ),
        dnaStatusId: dnaStatus?.id || null
    };
}

function applyModelDefaults(payload, model) {
    if (!model) return;

    applyIfPresent(payload, 'makeId', payload.makeId || model.makeId);
    applyIfPresent(payload, 'emissionStandardId', payload.emissionStandardId || model.emissionStandardId);
    applyIfPresent(payload, 'capacityRcTon', payload.capacityRcTon ?? model.capacityTon);
    applyIfPresent(payload, 'tareWeightTon', payload.tareWeightTon ?? model.tareWeightTon);
    applyIfPresent(payload, 'grossWeightAllowedTon', payload.grossWeightAllowedTon ?? model.grossWeightTon);
    applyIfPresent(payload, 'totalTyres', payload.totalTyres ?? model.totalTyres);
    applyIfPresent(payload, 'noOfTyresWithoutStepney', payload.noOfTyresWithoutStepney ?? model.noOfTyresWithoutStephne);
    applyIfPresent(payload, 'noOfStepney', payload.noOfStepney ?? model.noOfStephne);
}

function validateVehicleBusinessPayload(data, context, cache, options = {}) {
    const errors = [];
    const payload = { ...data };
    const vehicleNumber = normalizeVehicleNumber(payload.vehicleNumber);

    if (!vehicleNumber) {
        errors.push('vehicleNumber is required');
    } else {
        payload.vehicleNumber = vehicleNumber;
        const existingVehicle = cache.existingVehicleByNumber?.get(vehicleNumber);
        if (existingVehicle) {
            if (options.isUpsert || options.checkDuplicate === false) {
                payload.id = existingVehicle.id;
            } else {
                errors.push(`vehicleNumber "${data.vehicleNumber}" already exists in the system`);
            }
        }
    }

    let fleetTrafficKey = payload.fleetTrafficId;
    if (isBlank(fleetTrafficKey)) {
        if (typeof payload.fleetTraffic === 'string' && !isBlank(payload.fleetTraffic)) {
            fleetTrafficKey = payload.fleetTraffic.trim();
        } else if (typeof payload.fleetTraffic === 'object' && payload.fleetTraffic !== null) {
            fleetTrafficKey = payload.fleetTraffic.id || payload.fleetTraffic.fleetTrafficName;
        } else if (!isBlank(payload.fleetTrafficName)) {
            fleetTrafficKey = payload.fleetTrafficName.trim();
        }
    }

    if (isBlank(fleetTrafficKey)) {
        errors.push('fleetTraffic is required');
    } else {
        const normKey = String(fleetTrafficKey).trim();
        const fleetTraffic = cache.fleetTrafficMap?.get(normKey) || cache.fleetTrafficMap?.get(normKey.toUpperCase());

        if (!fleetTraffic) {
            errors.push('fleetTraffic is not valid');
        } else {
            payload.fleetTrafficId = fleetTraffic.id;
            const hasSupervisor = !isBlank(fleetTraffic.fleetSupervisorId) || Boolean(fleetTraffic.fleetSupervisor);
            if (!hasSupervisor) {
                errors.push('Fleet supervisor not found in selected Fleet Traffic');
            }
            if (fleetTraffic.branchId) {
                payload.controllingLocationId = payload.controllingLocationId || fleetTraffic.branchId;
            }
        }
    }

    if (payload.controllingLocationId) {
        const branch = cache.branchById?.get(payload.controllingLocationId);
        if (!branch) {
            errors.push('Fleet Hub (controlling location) is not valid for this company');
        } else if (!isFleetHubBranch(branch)) {
            errors.push(`Branch "${branch.branchName}" is not of Branch Type "Fleet Hub"`);
        }
    }

    const isHypothecated = payload.hypothecated === true ||
        (typeof payload.hypothecated === 'string' && (
            payload.hypothecated.trim().toLowerCase() === 'true' ||
            payload.hypothecated.trim().toLowerCase() === 'yes' ||
            payload.hypothecated.trim() === '1'
        ));

    payload.hypothecated = isHypothecated;

    if (isHypothecated && isBlank(payload.hypothecatedBank)) {
        errors.push('hypothecatedBank is required when hypothecated is true');
    }

    const model = payload.modelId ? cache.modelById?.get(payload.modelId) : null;
    if (payload.modelId && !model) {
        errors.push('model is not valid for this company');
    }
    applyModelDefaults(payload, model);

    if (options.applyCreateDefaults !== false && !payload.id) {
        if (!cache.dnaStatusId) {
            errors.push("Vehicle status 'DNA' not found");
        } else {
            payload.vehicleStatusId = cache.dnaStatusId;
        }
    }

    if (!isBlank(payload.initialKm)) {
        const km = Number(payload.initialKm);
        if (!Number.isNaN(km) && km < 0) {
            errors.push('initialKm must be greater than or equal to 0');
        }
    }

    [
        ['initialKmDate', 'initialKmDate cannot be a future date'],
        ['registrationDate', 'registrationDate cannot be a future date'],
        ['purchaseDate', 'purchaseDate cannot be a future date']
    ].forEach(([field, message]) => {
        if (!isBlank(payload[field])) {
            const date = new Date(payload[field]);
            if (!Number.isNaN(date.getTime()) && date > new Date()) {
                errors.push(message);
            }
        }
    });

    if (!isBlank(payload.yearOfManufacturing)) {
        const year = Number(payload.yearOfManufacturing);
        const currentYear = new Date().getFullYear();
        if (!Number.isNaN(year) && (year < 1900 || year > currentYear + 1)) {
            errors.push(`yearOfManufacturing must be between 1900 and ${currentYear + 1}`);
        }
    }

    return { errors, payload };
}

async function prepareVehicleBusinessPayload(data, context, db, options = {}) {
    const cache = options.cache || await buildVehicleBusinessCache([{ data }], context, db, options);
    const result = validateVehicleBusinessPayload(data, context, cache, options);

    if (result.errors.length && options.throwOnError !== false) {
        throw AppError.badRequest(result.errors.join('; '));
    }

    return result;
}

async function validateVehicleBusinessRows(rows, context, db, options = {}) {
    if (!rows?.length) return [];

    const effectiveOptions = {
        isUpsert: true,
        checkDuplicate: false,
        ...options
    };

    const cache = await buildVehicleBusinessCache(rows, context, db, effectiveOptions);
    const seenVehicleNumbers = new Set();
    const duplicatedVehicleNumbers = new Set();

    rows.forEach((row) => {
        const vehicleNumber = normalizeVehicleNumber(row.data?.vehicleNumber);
        if (!vehicleNumber) return;
        if (seenVehicleNumbers.has(vehicleNumber)) duplicatedVehicleNumbers.add(vehicleNumber);
        seenVehicleNumbers.add(vehicleNumber);
    });

    return rows.map((row) => {
        const result = validateVehicleBusinessPayload(row.data || {}, context, cache, {
            ...effectiveOptions,
            throwOnError: false
        });
        const vehicleNumber = normalizeVehicleNumber(row.data?.vehicleNumber);

        if (vehicleNumber && duplicatedVehicleNumbers.has(vehicleNumber)) {
            result.errors.push(`vehicleNumber "${row.data.vehicleNumber}" is duplicated within this upload file`);
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload
        };
    }).filter((item) => item.errors.length || item.proceedData);
}

module.exports = {
    prepareVehicleBusinessPayload,
    validateVehicleBusinessRows
};
