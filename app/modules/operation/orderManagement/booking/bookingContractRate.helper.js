'use strict';

const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { fetchContractRatesWithHierarchy } = require('../../../../shared/reporting/contractFetchRate');

const contractRateChartInclude = {
    include: {
        chargeType: {
            select: {
                id: true,
                itemName: true,
                nameCode: true,
                hsnSacCode: { select: { gstRate: true } },
            },
        },
        service: {
            select: {
                serviceName: {
                    select: {
                        id: true,
                        itemName: true,
                        nameCode: true,
                        hsnSacCode: { select: { gstRate: true } },
                    },
                },
            },
        },
        includingChargeType: {
            select: {
                chargeTypeId: true,
                chargeType: {
                    select: {
                        id: true,
                        itemName: true,
                        nameCode: true,
                        hsnSacCode: { select: { gstRate: true } },
                    },
                },
            },
        },
    },
};

function mapContractRateForBookingCharge(rate) {
    const {
        chargeType,
        service,
        includingChargeType,
        formulaId,
        formulaText,
        formulaApplied,
        formulaVariables,
        ...rateData
    } = rate;
    const chargeTypeItem = chargeType || service?.serviceName || null;
    const chargeTypeId = rateData.chargeTypeId || chargeTypeItem?.id || null;
    const chargeTypeName = chargeTypeItem?.itemName || chargeTypeItem?.nameCode || null;
    const amount = Number(rateData.amount || 0);
    const rawTaxRate = Number(chargeTypeItem?.hsnSacCode?.gstRate || 0);
    const taxRate = Math.round(rawTaxRate);
    const taxValue = Number(((amount * rawTaxRate) / 100).toFixed(2));
    const totalAmount = Number((amount + taxValue).toFixed(2));
    const includingChargeDetails = Array.isArray(includingChargeType)
        ? includingChargeType.map((item) => ({
            chargeTypeId: item.chargeTypeId || item.chargeType?.id || null,
            chargeTypeName: item.chargeType?.itemName || item.chargeType?.nameCode || null,
        }))
        : [];
    return {
        ...rateData,
        rateChartId: rateData.rateChartId || rateData.id || null,
        chargeTypeId,
        chargeName: chargeTypeName,
        rate: rateData.freightRate,
        chargeRate: rateData.freightRate,
        chargeable: true,
        chargeValue: amount,
        taxRate,
        taxValue,
        totalAmount,
        isAutoPopulated: true,
        includingCharge: includingChargeDetails.map((item) => item.chargeTypeId).filter(Boolean),
        includingChargeDetails,
    };
}

function isSingleInstanceRateBasis(rate) {
    const basis = String(rate?.rateBasisCode || rate?.rateBasisUom || rate?.rateBasis || '')
        .replace(/[^a-z0-9]/gi, '')
        .toLowerCase();
    return basis === 'pertrip' || basis === 'perorder' || basis === 'flatrate' || basis === 'fixed';
}

function deduplicatePerOrderAndPerTripRates(rates = []) {
    if (!Array.isArray(rates) || rates.length <= 1) return rates;
    const seenRateKeys = new Set();
    const result = [];

    for (const rate of rates) {
        if (isSingleInstanceRateBasis(rate)) {
            const rateKey = String(rate.rateChartId || rate.id || rate.chargeTypeId || `${rate.serviceId}_${rate.subServiceId}_${rate.chargeTypeId || ''}`);
            if (rateKey) {
                if (seenRateKeys.has(rateKey)) {
                    continue;
                }
                seenRateKeys.add(rateKey);
            }
        }
        result.push(rate);
    }

    return result;
}

const deduplicatePerOrderRates = deduplicatePerOrderAndPerTripRates;

function mapContractRateGroupsForBookingCharge(contractRates = [], contractNTRates = []) {
    const dedupedContractRates = deduplicatePerOrderAndPerTripRates(contractRates);
    const dedupedContractNTRates = deduplicatePerOrderAndPerTripRates(contractNTRates);

    const mappedContractRates = dedupedContractRates.map(mapContractRateForBookingCharge);
    const mappedContractNTRates = dedupedContractNTRates.map(mapContractRateForBookingCharge);

    return {
        contractRates: deduplicatePerOrderAndPerTripRates(mappedContractRates),
        contractNTRates: deduplicatePerOrderAndPerTripRates(mappedContractNTRates),
    };
}

function groupMaterialOrShipmentItems(itemsList, filters = {}) {
    if (!Array.isArray(itemsList) || itemsList.length === 0) {
        return null;
    }

    const defaultWeight = Number(filters.weight ?? filters.totalWeight ?? 0);
    const defaultVolume = Number(filters.volume ?? filters.totalVolume ?? 0);
    const defaultQty = Number(filters.quantity ?? filters.qty ?? 1);

    const map = new Map();
    const ungrouped = [];

    for (const item of itemsList) {
        const isObj = typeof item === 'object' && item !== null;
        const matGroup = isObj
            ? (item.name || item.materialGroup || item.materialGroupName || item.group || item.materialGroupId || null)
            : item;

        const rawWeight = isObj ? (item.weight ?? item.totalWeight) : null;
        const rawVolume = isObj ? (item.volume ?? item.totalVolume) : null;
        const rawQty = isObj ? (item.quantity ?? item.qty) : null;

        const weight = rawWeight !== null && rawWeight !== undefined ? Number(rawWeight) : 0;
        const volume = rawVolume !== null && rawVolume !== undefined ? Number(rawVolume) : 0;
        const qty = rawQty !== null && rawQty !== undefined ? Number(rawQty) : 1;

        const weightUom = (isObj && (item.weightUom || item.totalWeightUom)) || filters.weightUom || null;
        const volumeUom = (isObj && (item.volumeUom || item.totalVolumeUom)) || filters.volumeUom || null;
        const materialId = (isObj && (item.materialId || item.materialGroupId)) || filters.materialGroupId || null;
        const ghuid = isObj ? (item.ghuid || item.id || null) : null;
        const ghuCode = isObj ? (item.ghuCode || null) : null;
        const ghuName = isObj ? (item.ghuName || null) : null;

        if (!matGroup) {
            ungrouped.push({
                materialGroup: null,
                weight: weight || defaultWeight,
                volume: volume || defaultVolume,
                quantity: qty || defaultQty,
                hasPerItemWeight: rawWeight !== null && rawWeight !== undefined,
                weightUom,
                volumeUom,
                materialId,
                ghuid,
                ghuCode,
                ghuName,
            });
            continue;
        }

        const key = String(matGroup).trim().toLowerCase();
        if (map.has(key)) {
            const existing = map.get(key);
            existing.weight += weight;
            existing.volume += volume;
            existing.quantity += qty;
            if (rawWeight !== null && rawWeight !== undefined) {
                existing.hasPerItemWeight = true;
            }
        } else {
            map.set(key, {
                materialGroup: String(matGroup).trim(),
                weight,
                volume,
                quantity: qty,
                hasPerItemWeight: rawWeight !== null && rawWeight !== undefined,
                weightUom,
                volumeUom,
                materialId,
                ghuid,
                ghuCode,
                ghuName,
            });
        }
    }

    const groupedList = [...map.values(), ...ungrouped];
    return groupedList.map((g) => ({
        ...g,
        weight: g.hasPerItemWeight ? g.weight : (g.weight || defaultWeight),
        volume: g.volume || defaultVolume,
        quantity: g.quantity || defaultQty,
    }));
}

async function resolveContractRatesForBookingContract(contract, filters, clientId, companyId) {
    let allContractRates = [];
    let allContractNTRates = [];

    const rawItemsList = (() => {
        if (Array.isArray(filters.materialGroups) && filters.materialGroups.length > 0) {
            return filters.materialGroups;
        }
        if (Array.isArray(filters.shipmentDetails) && filters.shipmentDetails.length > 0) {
            return filters.shipmentDetails;
        }
        return null;
    })();

    const groupedItems = groupMaterialOrShipmentItems(rawItemsList, filters);

    for (const { serviceId, subServiceId } of filters.serviceSubServiceIds || []) {
        if (groupedItems) {
            for (const item of groupedItems) {
                const matGroup = item.materialGroup;
                const itemWeight = item.weight;
                const itemVolume = item.volume;
                const itemQty = item.quantity;

                const tempFilters = {
                    ...filters,
                    serviceId,
                    subServiceId,
                    weight: itemWeight,
                    totalWeight: itemWeight,
                    weightUom: item.weightUom || filters.weightUom,
                    volume: itemVolume,
                    totalVolume: itemVolume,
                    volumeUom: item.volumeUom || filters.volumeUom,
                    quantity: itemQty,
                    qty: itemQty,
                    materialGroup: matGroup,
                    materialGroups: matGroup ? [matGroup] : null,
                    materialGroupId: item.materialId || filters.materialGroupId,
                    ghuid: item.ghuid || null,
                    ghuCode: item.ghuCode || null,
                    ghuName: item.ghuName || null,
                };

                const { contractRates, contractNTRates } = await fetchContractRatesWithHierarchy(
                    contract.rateCharts,
                    contract.ntRateCharts,
                    tempFilters,
                    clientId,
                    { allowCompositeGeoLookup: true, companyId, documentType: 'BR', type: contract.type }
                );

                const attachMeta = (rate) => ({
                    ...rate,
                    ghuid: item.ghuid || null,
                    ghuCode: item.ghuCode || null,
                    ghuName: item.ghuName || null,
                    materialGroup: matGroup || rate.materialGroup || null,
                    lineWeight: itemWeight,
                    lineVolume: itemVolume,
                    lineQuantity: itemQty,
                });

                allContractRates.push(...contractRates.map(attachMeta));
                allContractNTRates.push(...contractNTRates.map(attachMeta));
            }
        } else {
            const tempFilters = { ...filters, serviceId, subServiceId };
            const { contractRates, contractNTRates } = await fetchContractRatesWithHierarchy(
                contract.rateCharts,
                contract.ntRateCharts,
                tempFilters,
                clientId,
                { allowCompositeGeoLookup: true, companyId, documentType: 'BR', type: contract.type }
            );
            allContractRates.push(...contractRates);
            allContractNTRates.push(...contractNTRates);
        }
    }
    return {
        contractRates: deduplicatePerOrderAndPerTripRates(allContractRates),
        contractNTRates: deduplicatePerOrderAndPerTripRates(allContractNTRates),
    };
}

async function findMatchingBookingContractRate(contracts, filters, clientId, companyId) {
    for (const contract of contracts || []) {
        if (contract.status?.codeValue !== 'Approved') continue;
        const rateGroups = await resolveContractRatesForBookingContract(contract, filters, clientId, companyId);
        if (rateGroups.contractRates.length || rateGroups.contractNTRates.length) {
            return { contract, ...rateGroups };
        }
    }
    return null;
}

async function fetchBookingContractRates(filters, clientId, companyId, txOrPrisma = prisma) {
    const db = txOrPrisma || prisma;
    const contractType = 'SELL';

    const contracts = await db.CNB_Contract_Header.findMany({
        where: {
            isActive: true,
            standardContract: false,
            type: contractType,
            companyId,
            customerId: filters.customerId,
            contractStartDate: { lte: new Date(filters.date) },
            contractEndDate: { gte: new Date(filters.date) },
        },
        orderBy: { createdAt: 'desc' },
        include: {
            status: { select: { codeValue: true } },
            rateCharts: contractRateChartInclude,
            ntRateCharts: contractRateChartInclude,
        },
    });

    const matchedContractRate = await findMatchingBookingContractRate(contracts, filters, clientId, companyId);
    if (matchedContractRate) return matchedContractRate;

    const underReviewContract = contracts.find((c) => c.status?.codeValue !== 'Approved');
    if (underReviewContract) throw AppError.badRequest('Customer contract is under review');

    const fallbackContract = await db.CNB_Contract_Header.findFirst({
        where: {
            isActive: true,
            standardContract: true,
            type: contractType,
            companyId,
            contractStartDate: { lte: new Date(filters.date) },
            contractEndDate: { gte: new Date(filters.date) },
            clientId,
        },
        include: {
            status: { select: { codeValue: true } },
            rateCharts: contractRateChartInclude,
            ntRateCharts: contractRateChartInclude,
        },
    });

    if (fallbackContract) {
        if (fallbackContract.status?.codeValue !== 'Approved') throw AppError.badRequest('Standard Contract is under review');
        const fallbackRates = await resolveContractRatesForBookingContract(fallbackContract, filters, clientId, companyId);
        if (fallbackRates.contractRates.length || fallbackRates.contractNTRates.length) {
            return { contract: fallbackContract, ...fallbackRates };
        }
    }

    return null;
}

module.exports = {
    contractRateChartInclude,
    mapContractRateForBookingCharge,
    mapContractRateGroupsForBookingCharge,
    deduplicatePerOrderRates,
    deduplicatePerOrderAndPerTripRates,
    isSingleInstanceRateBasis,
    resolveContractRatesForBookingContract,
    findMatchingBookingContractRate,
    fetchBookingContractRates,
};
