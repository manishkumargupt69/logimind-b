'use strict';

const AppError = require('../shared/errors/AppError');

/**
 * Standard API Master & Geo Resolvers
 * Centralizes master and geo entity lookups with consistent error handling and case-insensitivity.
 */

const resolveGeneralCode = async (db, codeType, codeValue, errorMsg) => {
    if (!codeValue) return null;
    const lookup = String(codeValue).trim();
    const record = await db.MST_GBL_GeneralCode.findFirst({
        where: {
            deleted: false,
            ...(codeType ? { codeType } : {}),
            codeValue: { equals: lookup, mode: 'insensitive' },
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveState = async (db, stateLookup, errorMsg) => {
    if (!stateLookup) return null;
    const lookup = String(stateLookup).trim();
    const record = await db.MST_ADM_GEO_State.findFirst({
        where: {
            deleted: false,
            OR: [
                { name: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
                { code: { equals: lookup, mode: 'insensitive' } },
            ],
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveCity = async (db, cityLookup, stateId = null, errorMsg) => {
    if (!cityLookup) return null;
    const lookup = String(cityLookup).trim();
    let record = stateId
        ? await db.MST_ADM_GEO_City.findFirst({
            where: {
                name: { equals: lookup, mode: 'insensitive' },
                stateId,
                deleted: false,
            },
        })
        : null;

    if (!record) {
        record = await db.MST_ADM_GEO_City.findFirst({
            where: {
                name: { equals: lookup, mode: 'insensitive' },
                deleted: false,
            },
        });
    }
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolvePostalCode = async (db, postalCodeLookup, errorMsg) => {
    if (!postalCodeLookup) return null;
    const lookup = String(postalCodeLookup).trim();
    let record = await db.MST_OPS_GEO_PostalCode_Area.findFirst({
        where: {
            code: { equals: lookup, mode: 'insensitive' },
            postalCode: { deleted: false },
        },
    });
    if (!record) {
        record = await db.MST_OPS_GEO_PostalCode_Area.findFirst({
            where: { code: { equals: lookup, mode: 'insensitive' } },
        });
    }
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveCountry = async (db, countryLookup, errorMsg) => {
    if (!countryLookup) return null;
    const lookup = String(countryLookup).trim();
    const record = await db.MST_ADM_GEO_Country.findFirst({
        where: {
            deleted: false,
            OR: [
                { name: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveBranch = async (db, branchLookup, clientId, companyId, errorMsg) => {
    if (!branchLookup) return null;
    const lookup = String(branchLookup).trim();
    const clientWhere = clientId === 1000 ? { clientId } : { clientId: { in: [clientId, 1000] } };
    const record = await db.MST_ADM_Branch.findFirst({
        where: {
            deleted: false,
            OR: [
                { branchName: { equals: lookup, mode: 'insensitive' } },
                { branchCode: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveCustomer = async (db, customerLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!customerLookup) return null;
    const lookup = String(customerLookup).trim();
    const record = await db.MST_CC_Customer.findFirst({
        where: {
            deleted: false,
            OR: [
                { code: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
                { name: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveBillingParty = async (db, billingPartyLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!billingPartyLookup) return null;
    const lookup = String(billingPartyLookup).trim();
    const record = await db.MST_CC_BillingParty.findFirst({
        where: {
            deleted: false,
            OR: [
                { code: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
                { name: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
        include: {
            customer: true,
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveShipPoint = async (db, shipPointLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!shipPointLookup) return null;
    const lookup = String(shipPointLookup).trim();
    const record = await db.MST_OPS_ShipPoint.findFirst({
        where: {
            deleted: false,
            OR: [
                { code: { equals: lookup, mode: 'insensitive' } },
                { name: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveVehicleType = async (db, vehicleTypeLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!vehicleTypeLookup) return null;
    const lookup = String(vehicleTypeLookup).trim();
    const record = await db.MST_FLT_Vehicle_Type.findFirst({
        where: {
            vehicleType: { equals: lookup, mode: 'insensitive' },
            ...clientWhere,
            ...(companyId ? { OR: [{ companyId }, { companyId: null }] } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveFleetTraffic = async (db, fleetTrafficLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!fleetTrafficLookup) return null;
    const lookup = String(fleetTrafficLookup).trim();
    const record = await db.MST_FLT_Fleet_Traffic.findFirst({
        where: {
            fleetTrafficName: { equals: lookup, mode: 'insensitive' },
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveVendor = async (db, vendorLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!vendorLookup) return null;
    const lookup = String(vendorLookup).trim();
    const record = await db.MST_ACT_Vendor.findFirst({
        where: {
            deleted: false,
            OR: [
                { code: { equals: lookup, mode: 'insensitive' } },
                { name: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveOem = async (db, oemLookup, clientWhere = {}, companyId = null, errorMsg) => {
    if (!oemLookup) return null;
    const lookup = String(oemLookup).trim();
    const record = await db.MST_FLT_Oem.findFirst({
        where: {
            deleted: false,
            OR: [
                { name: { equals: lookup, mode: 'insensitive' } },
                { code: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveProductModel = async (db, modelLookup, makeId = null, clientWhere = {}, companyId = null, errorMsg) => {
    if (!modelLookup) return null;
    const lookup = String(modelLookup).trim();
    const record = await db.MST_FLT_Product_Model.findFirst({
        where: {
            modelName: { equals: lookup, mode: 'insensitive' },
            deleted: false,
            ...(makeId ? { makeId } : {}),
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveUser = async (db, userLookup, clientWhere = {}, errorMsg) => {
    if (!userLookup) return null;
    const lookup = String(userLookup).trim();
    const record = await db.MST_ADM_User.findFirst({
        where: {
            deleted: false,
            OR: [
                { nameCode: { equals: lookup, mode: 'insensitive' } },
                { name: { equals: lookup, mode: 'insensitive' } },
                { email: { equals: lookup, mode: 'insensitive' } },
                { code: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
        },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveStore = async (db, storeLookup, locationId = null, clientWhere = {}, companyId = null, errorMsg = null) => {
    if (!storeLookup) return null;
    const lookup = String(storeLookup).trim();
    const record = await db.MST_INV_Store.findFirst({
        where: {
            deleted: false,
            ...(locationId ? { locationId } : {}),
            OR: [
                { id: lookup },
                { storeName: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
        select: { id: true, storeName: true },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveItemGroup = async (db, groupLookup, clientWhere = {}, companyId = null, errorMsg = null) => {
    if (!groupLookup) return null;
    const lookup = String(groupLookup).trim();
    const record = await db.MST_INV_Item_Group.findFirst({
        where: {
            deleted: false,
            OR: [
                { id: lookup },
                { itemGroupCode: { equals: lookup, mode: 'insensitive' } },
                { itemGroupName: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
        select: { id: true, itemGroupName: true, itemGroupCode: true },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

const resolveItemSubGroup = async (db, subGroupLookup, clientWhere = {}, companyId = null, errorMsg = null) => {
    if (!subGroupLookup) return null;
    const lookup = String(subGroupLookup).trim();
    const record = await db.MST_INV_Item_Sub_Group.findFirst({
        where: {
            deleted: false,
            OR: [
                { id: lookup },
                { itemSubGroupCode: { equals: lookup, mode: 'insensitive' } },
                { itemSubGroupName: { equals: lookup, mode: 'insensitive' } },
                { nameCode: { equals: lookup, mode: 'insensitive' } },
            ],
            ...clientWhere,
            ...(companyId ? { companyId } : {}),
        },
        select: { id: true, itemSubGroupName: true, itemSubGroupCode: true, itemGroupId: true },
    });
    if (!record && errorMsg) throw AppError.notFound(errorMsg);
    return record;
};

module.exports = {
    resolveGeneralCode,
    resolveState,
    resolveCity,
    resolvePostalCode,
    resolveCountry,
    resolveBranch,
    resolveCustomer,
    resolveBillingParty,
    resolveShipPoint,
    resolveVehicleType,
    resolveFleetTraffic,
    resolveVendor,
    resolveOem,
    resolveProductModel,
    resolveUser,
    resolveStore,
    resolveItemGroup,
    resolveItemSubGroup,
};
