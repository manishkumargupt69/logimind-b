const { validateVehicleBusinessRows } = require("../../masterData/fleet/vehicle/vehicle.businessValidator");
const { validateDailyFuelRateBusinessRows } = require("../../masterData/fleet/dailyFuelRate/dailyFuelRate.businessValidator");
const { validateCountryBusinessRows } = require("../../masterData/admin/Geo/country/country.businessValidator");
const { validateCustomerGroupBusinessRows } = require("../../masterData/creditControl/customerGroup/customerGroup.businessValidator");
const { validateStateBusinessRows } = require("../../masterData/admin/Geo/state/state.businessValidator");
const { validateCityBusinessRows } = require("../../masterData/admin/Geo/city/city.businessValidator");
const { validateEmployeeBusinessRows } = require("../../masterData/admin/employee/employee.businessValidator");
const { validatePmScheduleBusinessRows } = require("../../operation/fleet/pmScheduleHeader/pmSchedule.businessValidator");
const { validateDepartmentBusinessRows } = require("../../masterData/global/department/department.businessValidator");
const { validateVehicleTypeBusinessRows } = require("../../masterData/fleet/vehicleType/vehicleType.businessValidator");
const { validateGeneralCodeBusinessRows } = require("../../masterData/global/quickCode/generalCode.businessValidator");
const { validateFleetTrafficBusinessRows } = require("../../masterData/fleet/fleetTraffic/fleetTraffic.businessValidator");
const { validatePostalCodeBusinessRows} = require("../../masterData/operationalData/geo/postalCode/postalCode.businessValidator");
const { validateShipPointBusinessRows} = require("../../masterData/operationalData/shipPoint/shipPoint.businessValidator");
const { validateCustomerMaterialBusinessRows}  = require("../../masterData/operationalData/material/material.businessValidator");
const { validateSuburbBusinessRows} = require("../../masterData/operationalData/geo/suburb/suburb.businessValidator");
const { validateCustomerBusinessRows } = require("../../masterData/creditControl/customer/customer.businessValidator");
const { validateGHUBusinessRows} = require("../../masterData/operationalData/GHU/GHU.businessValidator");
const { validateZoneBusinessRows}= require("../../masterData/operationalData/geo/zone/zone.businessValidator");
const { validateSubZoneBusinessRows}= require("../../masterData/operationalData/geo/subZone/subZone.businessValidator");
const { validateHSNCodeBusinessRows}= require("../../masterData/inventory/hsnCode/hsnCode.businessValidator");
const { validateBillingPartyBusinessRows} = require("../../masterData/creditControl/billingParty/billingParty.businessValidator");
const { validateOemMasterBusinessRows} = require("../../masterData/inventory/oem/oemMaster.businessValidator");
const { validateProductModelBusinessRows} = require("../../masterData/fleet/productModel/productModel.businessValidator");
const { validateItemMasterBusinessRows} = require("../../masterData/inventory/item/itemMaster.businessValidator");
const { validateDriverBusinessRows} = require("../../masterData/fleet/driver/driver.businessValidator");
const { validateCustomerArticleBusinessRows} = require("../../masterData/operationalData/article/customerArticleMaster.businessValidator");
const { validateVehicleDailyKm} = require("../../masterData/fleet/vehicleDailyKM/vehicleDailyKM.businessValidator");
const { validateBranchMasterBusinessRows} = require("../../masterData/admin/location/branchMaster.businessValidator");
const { validateVendorMasterBusinessRows} = require('../../masterData/account/vendor/vendorMaster.businessValidator');
const { validateRoutesBusinessRows} = require('../../masterData/operationalData/transportRoute/route.businessValidator');
const { validateServiceNetworkBusinessRows} = require('../../masterData/operationalData/serviceNetwork/serviceNetwork.businessValidator');
const {validateBookingBusinessRows } = require("../../operation/orderManagement/booking/booking.businessValidator");
const { validateWorkItemAgainstJobSheetBusinessRows } = require("../../operation/fleet/jobSheet/workItemAgainstJobSheet.businessValidator");
const {
    validateMultiSheetOnHandInventory,
    processMultiSheetOnHandInventory
} = require("../../operation/inventory/onHandInventory/onHandInventory.bulkUploadHandler");

function normalizeMenuName(value) {

  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/master|config/gi, '')
    .replace(/\s+/g, '')
    .trim();
}

function getComponentConfigs() {
  return [
      vehicleConfig,
      countryConfig,
      cityConfig,
      stateConfig,
      preventiveMaintenanceScheduleConfig,
      generalCodeConfig,
      departmentConfig,
      vehicleTypeConfig,
      employeeConfig,
      fleetTrafficConfig,
      driverConfig,
      branchMasterConfig,
      postalCodeConfig,
      vendorMasterConfig,
      customerArticleConfig,
      dailyFuelRateConfig,
      routeConfig,
      billingPartyConfig,
      customerGroupConfig,
      oemConfig,
      productModelConfig,
      HSNCodeConfig,
      shipPointConfig,
      materialConfig,
      suburbConfig,
      customerMasterConfig,
      ghuConfig,
      zoneConfig,
      subZoneConfig,
      itemMasterConfig,
      vehicleDailyKmConfig,
      serviceNetworkConfig,
      vehicleDailyKmConfig,
      bookingConfig,
      workItemAgainstJobSheetConfig,
      onHandInventoryConfig
  ];
}

function resolveByComponentName(componentName) {
  const normalizedComponentName = normalizeMenuName(componentName);
  if (!normalizedComponentName) return null;

  const allConfigs = getComponentConfigs();

  const subMatches = allConfigs.filter((cfg) =>
    normalizeMenuName(cfg.subComponentName) === normalizedComponentName
  );
  if (subMatches.length === 1) return subMatches[0];

  const compMatches = allConfigs.filter((cfg) =>
    normalizeMenuName(cfg.componentName) === normalizedComponentName
  );
  if (compMatches.length === 1) return compMatches[0];

  const subModuleMatches = allConfigs.filter((cfg) =>
    normalizeMenuName(cfg.subModuleName) === normalizedComponentName
  );
  if (subModuleMatches.length === 1) return subModuleMatches[0];

  const allMatches = allConfigs.filter((cfg) =>
    normalizeMenuName(cfg.subComponentName) === normalizedComponentName ||
    normalizeMenuName(cfg.componentName) === normalizedComponentName ||
    normalizeMenuName(cfg.subModuleName) === normalizedComponentName
  );

  if (allMatches.length === 1) return allMatches[0];
  if (allMatches.length === 0) return null;
  return { __ambiguous: true, matches: allMatches };
}

const vehicleTypeConfig = {
    componentName: 'Vehicle Type',
    table: 'MST_FLT_Vehicle_Type',
    columns: [
        { header: 'Vehicle Type',     key: 'vehicleType',     width: 30, type: 'string', sampleValue: '10T Container', required: true },
        { header: 'Vehicle Category', key: 'vehicleCategory', width: 30, type: 'string', sampleValue: 'MCV',           required: true },
        { header: 'Body Type',        key: 'bodyType',        width: 30, type: 'string', sampleValue: 'Container',     required: true },
        { header: 'Length',           key: 'length',          width: 30, type: 'float',  sampleValue: 10.0,            required: true },
        { header: 'Length UOM',       key: 'lengthUom',       width: 20, type: 'string', sampleValue: 'Inch',          required: true },
        { header: 'Capacity Ton',     key: 'capacity',        width: 20, type: 'float',  sampleValue: 50.0,            required: true },
        { header: 'Capacity UOM',     key: 'capacityUom',     width: 20, type: 'string', sampleValue: 'Tonn',          required: true },
        { header: 'Description',      key: 'vehicleTypeDesc', width: 20, type: 'string', sampleValue: 'Small size goods carrier' },
        { header: 'Transport Mode',   key: 'transportMode' ,  width: 20, type: 'string', sampleValue: 'Road'}
    ],
     mappings: [
        { field: 'bodyTypeId', from: 'bodyType', model: 'MST_GBL_GeneralCode', lookup: 'codeValue',target: 'id', keepCodeField: false },
        { field: 'vehicleCategoryId',from: 'vehicleCategory', model: 'MST_GBL_GeneralCode', lookup: 'codeValue',target: 'id', keepCodeField: false },
        { field: 'transportModeId',from: 'transportMode', model: 'MST_GBL_GeneralCode', lookup: 'codeValue',target: 'id', keepCodeField: false },
    ],
    validateRows: (rows, context, prisma) => validateVehicleTypeBusinessRows(rows, context, prisma)
};

const vehicleConfig = {
    componentName: 'Vehicle Master',
    table: 'MST_FLT_Vehicle',
    allowPartialColumns: true,
    hasDeletedField: false,
    columns: [
        { header: 'VehicleNumber',         key: 'vehicleNumber',         width: 20, type: 'string', sampleValue: 'HR55AB8231', required: true },
        { header: 'VehicleType',           key: 'vehicleType',           width: 25, type: 'string', sampleValue: '10T Container', required: true },
        { header: 'FleetTraffic',          key: 'fleetTraffic',          width: 25, type: 'string', sampleValue: 'Sabd', required: true },
        { header: 'Segment',               key: 'segment',               width: 20, type: 'string', sampleValue: 'HCV', lov: true ,required: true},
        { header: 'Fleet Hub',             key :'controllingLocation',   width :25, type : 'string',sampleValue : 'GZB' },
        { header: 'ChassisNumber',         key: 'chassisNumber',         width: 25, type: 'string', sampleValue: 'CH1234567890',required: true },
        { header: 'Manufacturer',          key: 'make',                  width: 20, type: 'string', sampleValue: 'Banana' ,required: true},
        { header: 'ModelNo',               key: 'model',                 width: 20, type: 'string', sampleValue: 'M751',required: true },
        { header: 'OwnershipType',         key: 'ownershipType',         width: 20, type: 'string', sampleValue: 'Own',required: true },
        { header: 'EmissionStandard',      key: 'emissionStandard',      width: 20, type: 'string', sampleValue: 'BS6', lov: true , required: true},
        { header: 'RegistrationDate',      key: 'registrationDate',      width: 20, type: 'date',   sampleValue: '02-02-2020',required: true },
        { header: 'InitialKm',             key: 'initialKm',             width: 15, type: 'float',  sampleValue: 0, required: true },
        { header: 'InitialKmDate',         key: 'initialKmDate',         width: 20, type: 'date',   sampleValue: '02-01-2020', required: true },
        { header: 'DealerType',            key: 'dealerType',            width: 25, type: 'string', sampleValue: 'Distributor', lov: true },
        { header: 'Vendor',                key:'vendor',                 width:25,  type:'string', sampleValue:'Ashu'},
        { header: 'YearOfManufacturing',   key: 'yearOfManufacturing',   width: 15, type: 'int',    sampleValue: 2020, },
        { header: 'Capacity(Ton)',         key: 'capacityRcTon',         width: 15, type: 'float',  sampleValue: 10.5,  },
        { header: 'EngineNumber',          key: 'engineNumber',          width: 25, type: 'string', sampleValue: 'EN1234567890' },
        { header: 'PurchaseDate',          key: 'purchaseDate',          width: 20, type: 'date',   sampleValue: '2020-01-01' },
        { header: 'TareWeightTon',         key: 'tareWeightTon',         width: 15, type: 'float',  sampleValue: 5.0 },
        { header: 'GoodsWeightAllowedTon', key: 'goodsWeightAllowedTon', width: 20, type: 'float',  sampleValue: 8.0 },
        { header: 'AmcUpto',               key: 'amcUpto',               width: 20, type: 'date',   sampleValue: '2025-12-31' },
        { header: 'Hypothecated',          key: 'hypothecated',          width: 12, type: 'boolean',sampleValue: 'False' },
        { header: 'HypothecatedBank',      key: 'hypothecatedBank',      width: 25, type: 'string', sampleValue: 'ABC Bank' },
        { header: 'AC Available',          key: 'isAC',                  width: 10, type: 'boolean',sampleValue: 'No' },
        { header: 'DealerName',            key: 'dealerName',            width: 25, type: 'string', sampleValue: 'Visakhapatnam' },
    ],
    mappings: [
        { field: 'vehicleTypeId',   from: 'vehicleType',   model: 'MST_FLT_Vehicle_Type',  lookup: 'vehicleType',      target: 'id',  keepCodeField: false },
        { field: 'fleetTrafficId',  from: 'fleetTraffic',  model: 'MST_FLT_Fleet_Traffic', lookup: 'fleetTrafficName', target: 'id',  keepCodeField: false },
        { field: 'vendorId',        from: 'vendor',        model: 'MST_ACT_Vendor',        lookup: 'name',             target: 'id',  keepCodeField: false },
        { field: 'segmentId',       from: 'segment',       model: 'MST_GBL_GeneralCode',   lookup: 'codeValue',        target: 'id',  keepCodeField: false, extraWhere: { codeType: 'VehicleSegment' } },
        { field: 'dealerNameId',    from: 'dealerName',    model: 'MST_ACT_Vendor',        lookup: 'name',             target: 'id',  keepCodeField: false },
        { field: 'vehicleStatusId', from: 'vehicleStatus', model: 'MST_GBL_GeneralCode',   lookup: 'codeValue',        target: 'id',  keepCodeField: false, extraWhere: { codeType: 'VehicleStatus' } },
        { field: 'makeId',          from: 'make',          model: 'MST_FLT_Oem',           lookup: 'nameCode',             target: 'id',  keepCodeField: false },
        { field: 'dealerTypeId',    from: 'dealerType',    model: 'MST_GBL_GeneralCode',   lookup: 'codeValue',        target: 'id',  keepCodeField: false, extraWhere: { codeType: 'DealerType' } },
        { field: 'emissionStandardId', from: 'emissionStandard', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: 'EmissionStandard' } },
        { field: 'modelId',         from: 'model',         model: 'MST_FLT_Product_Model', lookup: 'modelName',   target: 'id',  keepCodeField: false },
        { field: 'controllingLocationId', from: 'controllingLocation', model: 'MST_ADM_Branch', lookup: 'branchName', target: 'id', keepCodeField: false, extraWhere: { branchTypes: { some: { type: { codeValue: { in: ['Fleet Hub', 'FleetHub', 'FLEET HUB'] } } } } } },
    ],
    proceedFields: [
        'id',
        'vehicleStatusId',
        'controllingLocationId',
        'noOfTyresWithoutStepney',
        'noOfStepney',
        'totalTyres',
        'capacityRcTon',
        'tareWeightTon',
        'grossWeightAllowedTon'
    ],

    upsertKey: 'vehicleNumber',

    upsertBy: (insertData) => {
        if (!insertData.vehicleNumber) return null;
        return {
            vehicleNumber: insertData.vehicleNumber,
            ...(insertData.clientId === 1000 ? { clientId: 1000 } : { clientId: { in: [insertData.clientId, 1000] } }),
            ...(insertData.companyId ? { companyId: insertData.companyId } : {}),
        };
    },

    upsertSelect: {
        id: true,
        vehicleNumber: true,
        vehicleStatusId: true
    },

    buildUpdateData: ({ updatePayload, existing, updaterName }) => {
        const cleanPayload = {};
        for (const [key, value] of Object.entries(updatePayload)) {
            if (value !== undefined && value !== null && value !== '') {
                cleanPayload[key] = value;
            }
        }
        // Preserve current operational vehicle status on update
        if (existing?.vehicleStatusId) {
            delete cleanPayload.vehicleStatusId;
        }
        return {
            ...cleanPayload,
            updateAt: new Date(),
            updateBy: updaterName
        };
    },

    validateRows: (rows, context, prisma) => validateVehicleBusinessRows(rows, context, prisma, {
        applyCreateDefaults: true,
        isUpsert: true,
        checkDuplicate: false
    }),
};

const dailyFuelRateConfig = {
    componentName: 'Daily Fuel Rate',
    table: 'MST_FLT_Daily_Fuel_Rate',
    columns: [
        { header: 'Start Date',         key: 'Date',         width: 20, type: 'date',   sampleValue: '2026-07-23', required: true },
        { header: 'Company Details',    key: 'fuelCompany',  width: 30, type: 'string', sampleValue: 'Indian Oil', required: true },
        { header: 'City',               key: 'city',         width: 30, type: 'string', sampleValue: 'Delhi',      required: true },
        { header: 'Fuel Type',          key: 'fuelType',     width: 30, type: 'string', sampleValue: 'HSD',        required: true },
        { header: 'Rate Per Litre',     key: 'ratePerLitre', width: 15, type: 'number', sampleValue: 90.5,         required: true }
    ],
    mappings: [
        { field: 'fuelCompanyId', from: 'fuelCompany', model: 'MST_ACT_Vendor',       lookup: 'name',      target: 'id', keepCodeField: false },
        { field: 'cityId',        from: 'city',        model: 'MST_ADM_GEO_City',    lookup: 'name',      target: 'id', keepCodeField: false },
        { field: 'fuelTypeId',    from: 'fuelType',    model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: { in: ['FuelType', 'Fuel Type'] } } }
    ],
    validateRows: (rows, context, prisma) => validateDailyFuelRateBusinessRows(rows, context, prisma)
};

const customerGroupConfig = {
    componentName: 'Customer Group',
    table: 'MST_CC_Customer_Group',
    columns: [
        { header: 'Customer Group', key: 'customerGroup', width: 25, type: 'string', sampleValue: 'Key Account', required: true },
        { header: 'Code', key: 'code', width: 25, type: 'string', sampleValue: 'C0001', required: true },
        { header: 'Description',   key: 'description',   width: 40, type: 'string', sampleValue: 'Key Account Customers' }
    ],
    upsertBy: (data) => {
        if (!data.code && !data.customerGroup) return null;
        return {
            clientId: data.clientId,
            deleted: false,
            OR: [
                ...(data.code ? [{ code: data.code }] : []),
                ...(data.customerGroup ? [{ customerGroup: data.customerGroup }] : [])
            ]
        };
    },
    upsertKey: 'code',
    upsertSelect: { id: true, code: true, customerGroup: true },
    validateRows: (rows, context, prisma) => validateCustomerGroupBusinessRows(rows, context, prisma, { checkDuplicate: false })
};

const customerMasterConfig = {
    componentName: 'Customer Master',
    table: 'MST_CC_Customer',
    allowPartialColumns: true,
    columns: [
        // Basic Information
        { header: 'Auto Code Generated', key: 'autoCodeGenerated',  width: 20, type: 'boolean', sampleValue: 'No' },
        { header: 'Code',                key: 'code',               width: 20, type: 'string',  sampleValue: 'CUST001', required: true },
        { header: 'Name',                key: 'name',               width: 35, type: 'string',  sampleValue: 'Hindustan Unilever Ltd', required: true },
        { header: 'Mobile',              key: 'mobile',             width: 20, type: 'string',  sampleValue: '9876543210' },
        { header: 'Email',               key: 'email',              width: 30, type: 'string',  sampleValue: 'logistics.admin@hul.com' },
        { header: 'Company Type',        key: 'companyType',        width: 25, type: 'string',  sampleValue: 'Corporate', lov: true },
        { header: 'Customer Group',      key: 'customerGroup',      width: 25, type: 'string',  sampleValue: 'C0025', lov: true },
        { header: 'Pay Category',        key: 'category',           width: 20, type: 'string',  sampleValue: 'Paid', lov: true },
        { header: 'PAN No',              key: 'panNo',              width: 20, type: 'string',  sampleValue: 'AAACH1234H' },
        { header: 'TAN No',              key: 'tanNo',              width: 20, type: 'string',  sampleValue: 'MUMH12345U' },
        { header: 'LOB',                 key: 'LOB',                width: 20, type: 'string',  sampleValue: 'Logistics' },
        { header: 'Sales Person',        key: 'salesPerson',        width: 25, type: 'string',  sampleValue: 'Uday Puri (U034)', lov: true },
        { header: 'Account Manager',     key: 'accountManager',     width: 25, type: 'string',  sampleValue: 'Akshit Chauhan (EMP002)', lov: true },
        { header: 'Website',             key: 'website',            width: 30, type: 'string',  sampleValue: 'https://www.hul.co.in' },
        { header: 'Client Vendor Code',  key: 'clientVendorCode',   width: 25, type: 'string',  sampleValue: 'HUL-CUST-300' },
        { header: 'Client Vendor Rating',key: 'clientVendorRating', width: 20, type: 'number',  sampleValue: 5 },
        { header: 'Customer API Key',    key: 'customerApiKey',     width: 30, type: 'string',  sampleValue: '3b12851c58b4efc3f6a0efc3' },
        { header: 'Credit Limit',        key: 'creditLimit',        width: 20, type: 'number',  sampleValue: 1500000 },

        // Address Information
        { header: 'Address 1',  key: 'address1',   width: 35, type: 'string',  sampleValue: 'Unilever House, B. D. Sawant Marg' },
        { header: 'Address 2',  key: 'address2',   width: 35, type: 'string',  sampleValue: 'Chakala, Andheri East' },
        { header: 'Country Code', key: 'country',    width: 20, type: 'string',  sampleValue: 'India (IN)' },
        { header: 'State Name',      key: 'state',      width: 20, type: 'string',  sampleValue: 'Maharashtra' },
        { header: 'City Name',       key: 'city',       width: 20, type: 'string',  sampleValue: 'Akola' },
        { header: 'Postal Code',key: 'postalCode', width: 20, type: 'string',  sampleValue: '444001' },

        // Tax and Registration
        { header: 'CIN', key: 'cin',  width: 25, type: 'string',  sampleValue: 'L15140MH1933PLC002030' },

        // Configuration Parameters
        { header: 'CN Required',                          key: 'grRequired',                      width: 20, type: 'boolean', sampleValue: 'Yes' },
        { header: 'Rate On First CN',                     key: 'rateOnFirstGr',                   width: 20, type: 'boolean', sampleValue: 'Yes' },
        { header: 'Billing Date Manual',                  key: 'billingDateManual',               width: 20, type: 'boolean', sampleValue: 'No' },
        { header: 'Blacklisted',                          key: 'blacklisted',                     width: 20, type: 'boolean', sampleValue: 'No' },
        { header: 'Supplementary Bill Without Main Bill', key: 'supplementaryBillWithoutMainBill',width: 30, type: 'boolean', sampleValue: 'No' },
        { header: 'Is Rate Chart Locked',                 key: 'isRateChartLocked',               width: 25, type: 'boolean', sampleValue: 'Yes' },
        { header: 'Show Consignor-Consignee Add in BR',   key: 'isCNSAddAllowed',                 width: 20, type: 'boolean', sampleValue: 'Yes' },
        { header: 'Order Break Allowed',                  key: 'orderBreakAllowed',               width: 20, type: 'boolean', sampleValue: 'No' },
        { header: 'Multi CN Allowed',                     key: 'multiCNAllowed',                  width: 20, type: 'boolean', sampleValue: 'Yes' },
        { header: 'CN Break Allowed',                     key: 'CNBreakAllowed',                  width: 20, type: 'boolean', sampleValue: 'Yes' },
    ],
    mappings: [
        { field: 'companyTypeId',          from: 'companyType',          model: 'MST_GBL_GeneralCode',         lookup: 'codeValue',      target: 'id', keepCodeField: false, extraWhere: { codeType: { in: ['CompanyIncorporationType'] } } },
        { field: 'customerGroupId',        from: 'customerGroup',        model: 'MST_CC_Customer_Group',       lookup: 'code',  target: 'id', keepCodeField: false },
        { field: 'categoryId',             from: 'category',             model: 'MST_GBL_GeneralCode',         lookup: 'codeValue',      target: 'id', keepCodeField: false, extraWhere: { codeType: { in: ['CustPayCategory'] } } },
        { field: 'LOBId',                  from: 'LOB',                  model: 'MST_GBL_GeneralCode',         lookup: 'codeValue',      target: 'id', keepCodeField: false, extraWhere: { codeType: { in: ['CustomerLOB'] } } },
        { field: 'salesPersonId',          from: 'salesPerson',          model: 'MST_ADM_User',                lookup: 'nameCode',         target: 'id', keepCodeField: false },
        { field: 'accountManagerId',       from: 'accountManager',       model: 'MST_ADM_User',               lookup: 'nameCode',         target: 'id', keepCodeField: false },
        { field: 'countryId',              from: 'country',              model: 'MST_ADM_GEO_Country',        lookup: 'nameCode',           target: 'id', keepCodeField: false },
        { field: 'stateId',                from: 'state',                model: 'MST_ADM_GEO_State',          lookup: 'name',           target: 'id', keepCodeField: false },
        { field: 'cityId',                 from: 'city',                 model: 'MST_ADM_GEO_City',           lookup: 'name',           target: 'id', keepCodeField: false },
        { field: 'postalCodeId',           from: 'postalCode',           model: 'MST_OPS_GEO_PostalCode_Area',lookup: 'code',           target: 'id', keepCodeField: false },
        { field: 'gstStateId',             from: 'gstState',             model: 'MST_ADM_GEO_State',          lookup: 'name',           target: 'id', keepCodeField: false },
        { field: 'customerAddressTypeId',  from: 'customerAddressType',  model: 'MST_GBL_GeneralCode',         lookup: 'codeValue',      target: 'id', keepCodeField: false, extraWhere: { codeType: { in: ['AddressType'] } } },
        { field: 'customerCountryId',      from: 'customerCountry',      model: 'MST_ADM_GEO_Country',        lookup: 'nameCode',           target: 'id', keepCodeField: false },
        { field: 'customerStateId',        from: 'customerState',        model: 'MST_ADM_GEO_State',          lookup: 'nameCode',           target: 'id', keepCodeField: false },
        { field: 'customerCityId',         from: 'customerCity',         model: 'MST_ADM_GEO_City',           lookup: 'name',           target: 'id', keepCodeField: false },
        { field: 'customerPostalCodeId',   from: 'customerPostalCode',   model: 'MST_OPS_GEO_PostalCode_Area',lookup: 'code',           target: 'id', keepCodeField: false }
    ],
    proceedFields: ['nameCode', 'id'],

    upsertKey: 'code',

    upsertBy: (insertData) => ({
        code: insertData.code,
        clientId: insertData.clientId,
        deleted: false,
    }),

    upsertSelect: { id: true, name: true, code: true, nameCode: true },

    buildUpdateData: ({ updatePayload, existing, updaterName }) => {
        const cleanPayload = {};
        for (const [key, value] of Object.entries(updatePayload)) {
            if (value !== undefined && value !== null && value !== '') {
                cleanPayload[key] = value;
            }
        }
        const customerName = cleanPayload.name || existing?.name || '';
        const customerCode = cleanPayload.code || existing?.code || '';
        return {
            ...cleanPayload,
            ...(customerName && customerCode ? { nameCode: `${customerName} (${customerCode})`.trim() } : {}),
            updateAt: new Date(),
            updateBy: updaterName
        };
    },

    validateRows: (rows, context, prisma) => validateCustomerBusinessRows(rows, context, prisma)
};

const billingPartyConfig = {
    componentName: "Billing Party",
    table: "MST_CC_BillingParty",
    allowPartialColumns: true,
    columns: [
        // Basic Information
        { header: "Billing Party Code",     key: "code",                 width: 20, type: "string", sampleValue: "BP001" },
        { header: "Name",                   key: "name",                 width: 35, type: "string", sampleValue: "Aditya Birla Chemicals - Mumbai Billing Division", required: true},
        { header: "Customer",               key: "customer",             width: 30, type: "string", sampleValue: "Aditya Birla Chemicals Ltd (CUST003)",         lov: true},
        { header: "Customer Code",          key: "customerCode",         width: 30, type: "string", sampleValue: "CUST003" },
        { header: "Customer Category",      key: "customerCategory",     width: 25, type: "string", sampleValue: "TBB",                required: true, lov: true},
        { header: "Customer Ledger",        key: "customerAccountLedger",width: 25, type: "string", sampleValue: "ADITYABIRLA-001" },
        { header: "Billing Branch",         key: "billingBranch",        width: 30, type: "string", sampleValue: "Mumbai Branch",         lov: true },
        { header: "Billing Party Withhold", key: "billingPartyWithhold", width: 20, type: "boolean", sampleValue: false },

        // Contact Information
        { header: "Contact Person", key: "contactPerson", width: 30, type: "string", sampleValue: "Sunil Deshmukh",        required: true },
        { header: "Role",           key: "role",          width: 25, type: "string", sampleValue: "Finance Manager" },
        { header: "Email",          key: "contactEmail",  width: 30, type: "string", sampleValue: "sunil.d@adityabirla.com" },
        { header: "Phone",          key: "contactPhone",  width: 20, type: "string", sampleValue: "9820011224" },

        // Address Information
        { header: "Address1",         key: "address1",   width: 50, type: "string", sampleValue: "Aditya Birla Centre, S.K. Ahire Marg " },
        { header: "Address2",         key: "address2",   width: 50, type: "string", sampleValue: "Worli" },
        { header: "Country Code",     key: "country",    width: 25, type: "string", sampleValue: "India", required: true },
        { header: "State Name",       key: "state",      width: 25, type: "string", sampleValue: "Maharashtra" },
        { header: "City Name",        key: "city",       width: 25, type: "string", sampleValue: "Akola" },
        { header: "Postal Code",      key: "postalCode", width: 20, type: "string", sampleValue: "110051" },

        // Tax and REgistration
        { header: "GST Registered", key: "gstRegistered", width: 20, type: "boolean", sampleValue: false },
        { header: "GST Rate (%)",   key: "gstRate",       width: 15, type: "float",   sampleValue: 18 },
        { header: "PAN No",         key: "panNo",         width: 20, type: "string",  sampleValue: "ABCDE1234F" },
        { header: "GST No",         key: "gstNo",         width: 25, type: "string",  sampleValue: "07ABCDE1234F1Z5" },
        { header: "TIN No",         key: "tinNo",         width: 20, type: "string",  sampleValue: "78765676545" },

        // Billing Configuration
        { header: "Bill Series",       key: "billSeries",      width: 20, type: "string", sampleValue: "BILL-ABC-MUM-" },
        { header: "Bill Format",       key: "billFormat",      width: 20, type: "string",lov: true},
        { header: "Credit Note Series",key: "creditNoteSeries",width: 20, type: "string", sampleValue: "CN-ABC-MUM-" },
        { header: "Debit Note Series", key: "debitNoteSeries", width: 20, type: "string", sampleValue: "DN-ABC-MUM-" },
        { header: "CR/DR Format",      key: "crdrFormat",      width: 20, type: "string",lov: true},
    ],
    mappings: [
        { field: "customerId",      from: "customer",       model: "MST_CC_Customer",             lookup: "nameCode",  target: "id", keepCodeField: false, required: false },
        { field: "billingBranchId", from: "billingBranch",  model: "MST_ADM_Branch",              lookup: "branchName",target: "id", keepCodeField: false },
        { field: "countryId",       from: "country",        model: "MST_ADM_GEO_Country",         lookup: "name",  target: "id", keepCodeField: false },
        { field: "stateId",         from: "state",          model: "MST_ADM_GEO_State",           lookup: "name",  target: "id", keepCodeField: false },
        { field: "cityId",          from: "city",           model: "MST_ADM_GEO_City",            lookup: "name",      target: "id", keepCodeField: false },
        { field: "postalCodeId",    from: "postalCode",     model: "MST_OPS_GEO_PostalCode_Area", lookup: "code",      target: "id", keepCodeField: false }
    ],
    proceedFields: ['nameCode', 'code', 'id'],

    upsertKey: 'code',

    upsertBy: (insertData) => {
        if (!insertData.code) return null;
        return {
            code: insertData.code,
            ...(insertData.clientId === 1000 ? { clientId: 1000 } : { clientId: { in: [insertData.clientId, 1000] } }),
            ...(insertData.companyId ? { companyId: insertData.companyId } : {}),
            deleted: false
        };
    },

    upsertSelect: {
        id: true,
        name: true,
        code: true,
        nameCode: true
    },

    buildUpdateData: ({ updatePayload, existing, updaterName }) => {
        const cleanPayload = {};
        for (const [key, value] of Object.entries(updatePayload)) {
            if (value !== undefined && value !== null && value !== '') {
                cleanPayload[key] = value;
            }
        }
        const billingPartyName = cleanPayload.name || existing?.name || '';
        const billingPartyCode = cleanPayload.code || existing?.code || '';
        return {
            ...cleanPayload,
            ...(billingPartyName && billingPartyCode ? { nameCode: `${billingPartyName} (${billingPartyCode})`.trim() } : {}),
            updateAt: new Date(),
            updateBy: updaterName
        };
    },

    validateRows: (rows, context, prisma) => validateBillingPartyBusinessRows(rows, context, prisma)
};

const countryConfig = {
    subComponentName: 'Country',
    table: 'MST_ADM_GEO_Country',
    columns: [
        { header: 'Name',            key: 'name',            width: 30, type: 'string', sampleValue: 'India', required: true },
        { header: 'Code',            key: 'code',            width: 10, type: 'string', sampleValue: 'IN',    required: true },
        { header: 'Currency',        key: 'currency',        width: 15, type: 'string', sampleValue: 'INR',   required: true },
        { header: 'Calling Code',     key: 'callingCode',     width: 10, type: 'string', sampleValue: '+91',  required: true },
        { header: 'Continent',       key: 'continent',       width: 15, type: 'string', sampleValue: 'Asia', required: true },
        { header: 'Time Zone',        key: 'timezone',        width: 20, type: 'string', sampleValue: 'IST',  required: true },
        { header: 'Max Mobile Length', key: 'maxMobileLength', width: 15, type: 'int',    sampleValue: 10,     required: true }
    ],
    proceedFields: ['nameCode'],
    validateRows: (rows, context, prisma) => validateCountryBusinessRows(rows, context, prisma)
};

const stateConfig = {
    subComponentName: 'State',
    table: 'MST_ADM_GEO_State',
    columns: [
        { header: 'Name',      key: 'name',      width: 30, type: 'string', sampleValue: 'Delhi', required: true },
        { header: 'Code',      key: 'code',      width: 10, type: 'string', sampleValue: 'DL',    required: true },
        { header: 'State Code', key: 'stateCode', width: 10, type: 'string', sampleValue: '07', required:true},
        { header: 'Country Code',   key: 'country',   width: 20, type: 'string', sampleValue: 'India', required: true },
    ],
    mappings: [
        { field: 'countryId', from: 'country', model: 'MST_ADM_GEO_Country', lookup: 'name', target: 'id', keepCodeField: false }
    ],
    proceedFields: ['nameCode'],
    validateRows: (rows, context, prisma) => validateStateBusinessRows(rows, context, prisma)
};

const cityConfig = {
    subComponentName: 'City',
    table: 'MST_ADM_GEO_City',
    columns: [
        { header: 'Name',    key: 'name',    width: 30, type: 'string', sampleValue: 'Uttam Nagar',  required: true },
        { header: 'State Name',   key: 'state',   width: 20, type: 'string', sampleValue: 'Delhi (DL)', required: true },
        { header: 'Country Code', key: 'country', width: 20, type: 'string', sampleValue: 'India (IN)', required: true },
        { header: 'Longitude', key: 'longitude', width: 20, type: 'float', sampleValue: 77.05},
        { header: 'Latitude', key: 'latitude', width: 20, type: 'float', sampleValue: 28.63},
    ],
    mappings: [
        { field: 'stateId',   from: 'state',   model: 'MST_ADM_GEO_State',   lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'countryId', from: 'country', model: 'MST_ADM_GEO_Country', lookup: 'nameCode', target: 'id', keepCodeField: false },
    ],
    proceedFields: ['cityCode'],
    validateRows: (rows, context, prisma) => validateCityBusinessRows(rows, context, prisma)
};

const postalCodeConfig = {
    componentName:    'Postal-Code',
    table: 'MST_OPS_GEO_PostalCode',
    columns: [
        { header: 'Country Code',    key: 'country',    width: 25, type: 'string', required: true ,sampleValue: 'India (IN)' },
        { header: 'State Name',      key: 'state',      width: 25, type: 'string', required: true ,sampleValue: 'West Bengal (WB)'},
        { header: 'City Name',       key: 'city',       width: 25, type: 'string', required: true ,sampleValue: 'Kolkata'},
        { header: 'Postal Code',     key: 'postalCode', width: 20, type: 'string', required: true ,sampleValue: '700020'},
        { header: 'City Area',       key: 'area',       width: 30, type: 'string', required: true ,sampleValue: 'CENTRAL PLAZA'}
    ],
    mappings: [
        { field: 'countryId', from: 'country', model: 'MST_ADM_GEO_Country', lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'stateId',   from: 'state',   model: 'MST_ADM_GEO_State',   lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'cityId',    from: 'city',    model: 'MST_ADM_GEO_City',    lookup: 'name', target: 'id', keepCodeField: false }
    ],
    nested: {
        enabled: true,
        childTable: 'MST_OPS_GEO_PostalCode_Area',
        groupBy: ['countryId', 'stateId', 'cityId'],
        parentWhere: ['countryId', 'stateId', 'cityId'],
        buildChild: (rowData) => ({
            code: rowData.postalCode,
            name: rowData.area
        })
    },
    validateRows: (rows, context, prisma) => validatePostalCodeBusinessRows(rows, context, prisma)
};

const suburbConfig = {
    componentName:    'Suburb',
    table: 'MST_OPS_GEO_Suburb',
    columns: [
        { header: 'Country Code', key: 'country', width: 20, type: 'string', required: true, sampleValue: 'India (IN)' },
        { header: 'State Name', key: 'state', width: 20, type: 'string', required: true, sampleValue: 'Arunachal Pradesh (AR)' },
        { header: 'City Name', key: 'city', width: 20, type: 'string', required:true, sampleValue: 'Bordumsa' },
        { header: 'Postal Code', key: 'postalCode', width: 20, type: 'string', required: true, sampleValue: '792056'},
        { header: 'Code', key: 'code', width: 10, type: 'string', required: true, sampleValue: 'DL' },
        { header: 'Name', key: 'name', width: 20, type: 'string', required: true, sampleValue: 'ABCD' },
        { header: 'Longitude', key: 'longitude', width: 20, type: 'float', sampleValue: 77.05},
        { header: 'Latitude', key: 'latitude', width: 20, type: 'float', sampleValue: 28.63},

    ],
    mappings: [
        { field: 'countryId', from: 'country', model: 'MST_ADM_GEO_Country', lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'stateId', from: 'state', model: 'MST_ADM_GEO_State', lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'cityId', from: 'city', model: 'MST_ADM_GEO_City', lookup: 'name', target: 'id', keepCodeField: false },

    ],
    proceedFields: ["countryId","stateId","cityId","postalCodeAreaId"],
    nested: {
        enabled: true,
        childTable: 'MST_OPS_GEO_Suburb_PostalCode',
        parentRefField: 'suburbId',
        groupBy: ['countryId','stateId','cityId','name','code'],
        parentWhere: ['countryId','stateId','cityId','name','code'],

        buildParent: (rowData, tempRecord) => {



            return {
                countryId: rowData.countryId,
                stateId: rowData.stateId,
                cityId: rowData.cityId,
                name: rowData.name,
                code: rowData.code,
                nameCode: `${rowData.name}-${rowData.code}`,
                clientId: tempRecord.bulkUpload.clientId,
                companyId: tempRecord.bulkUpload.companyId,
                createdBy: tempRecord.bulkUpload.createdBy,
                createdById: tempRecord.bulkUpload.createdById,
                createdByRole: tempRecord.bulkUpload.createdByRole
            };
        },

        buildChild: (rowData) => { return {
            postalCodeAreaId: rowData.postalCodeAreaId
        };
        }
    },
    validateRows: (rows, context, prisma) => validateSuburbBusinessRows(rows, context, prisma)

};

const zoneConfig = {
    componentName: 'Zone',
    table: 'MST_OPS_GEO_Zone',
    columns: [
        { header: 'Zone Type', key: 'type', width: 20, type: 'string', required: true, sampleValue: 'ODA',lov:true },
        { header: 'Code', key: 'code', width: 20, type: 'string', required: true, sampleValue: 'GKP'},
        { header: 'Name', key: 'name', width: 20, type: 'string', required:true,sampleValue: 'Gorakhpur zone' },
        { header: 'Geo Type', key: 'geoType', width: 20, type: 'string', required:true, sampleValue: 'City',lov:true },
        { header: 'From Geo Name', key: 'geo', width: 20, type: 'string', required: true, sampleValue: 'Agartala'},
    ],
    mappings: [
        { field: 'typeId', from: 'type', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false,extraWhere: { codeType: 'ZoneType' }},
    ],
    proceedFields:['nameCode'],
    nested: {
        enabled: true,
        childTable: 'MST_ADM_GEO_GeoType',
        groupBy: ['typeId', 'code', 'name'],
        parentWhere: ['typeId', 'code', 'name'],
        parentRefField: 'zoneId',

        buildParent: (rowData, tempRecord, companyId) => ({
            typeId: rowData.typeId,
            code: rowData.code,
            name: rowData.name,
            nameCode: `${rowData.name} (${rowData.code})`,
            geoType: rowData.geoType,
            clientId: tempRecord.bulkUpload.clientId,companyId,
            createdBy: tempRecord.bulkUpload.createdBy,
            createdById: tempRecord.bulkUpload.createdById,
            createdByRole: tempRecord.bulkUpload.createdByRole
        }),

        buildChild: (rowData) => {
            if (rowData.cityId) {return { cityId: rowData.cityId };}
            if (rowData.stateId) {return { stateId: rowData.stateId };}
            if (rowData.countryId) {return { countryId: rowData.countryId };}
            return null;
        },
        childUniqueKey: (row) =>
            row.cityId || row.stateId || row.countryId
    },
    validateRows: (rows, context, prisma) => validateZoneBusinessRows(rows, context, prisma)
};

const subZoneConfig = {
    componentName: 'Sub-Zone',
    table: 'MST_OPS_GEO_SubZone',
    columns: [
        { header: 'Type', key: 'type', width: 20, type: 'string', required: true, sampleValue: 'Sub Zone' },
        { header: 'Code', key: 'code', width: 20, type: 'string', required: true, sampleValue: 'DL'},
        { header: 'Name', key: 'name', width: 20, type: 'string', required:true,  sampleValue: 'Lajpat Nagar' },
        { header: 'Geo Type', key: 'geoType', width: 20, type: 'string', required:true, sampleValue: 'City',lov:true },
        { header: 'From Geo Name', key: 'geo', width: 20, type: 'string', required: true, sampleValue: 'Agartala',lov:true},
    ],
    proceedFields:['nameCode'],
    nested: {
        enabled: true,
        childTable: 'MST_ADM_GEO_GeoType',
        groupBy: ['typeId', 'code', 'name'],
        parentWhere: ['typeId', 'code', 'name'],
        parentRefField: 'subZoneId',

        buildParent: (rowData, tempRecord, companyId) => ({
            type  :rowData.type,
            typeId: rowData.typeId,
            code: rowData.code,
            name: rowData.name,
            nameCode: `${rowData.name} (${rowData.code})`,
            geoType: rowData.geoType,
            clientId: tempRecord.bulkUpload.clientId,companyId,
            createdBy: tempRecord.bulkUpload.createdBy,
            createdById: tempRecord.bulkUpload.createdById,
            createdByRole: tempRecord.bulkUpload.createdByRole
        }),

        buildChild: (rowData) => {
            if (rowData.cityId) {return { cityId: rowData.cityId };}
            if (rowData.stateId) {return { stateId: rowData.stateId };}
            if (rowData.countryId) {return { countryId: rowData.countryId };}
            return null;
        },
        childUniqueKey: (row) =>
            row.cityId || row.stateId || row.countryId
    },
    validateRows: (rows, context, prisma) => validateSubZoneBusinessRows(rows, context, prisma)
};

const employeeConfig = {
    componentName:  'Employee Master',
    table: 'MST_ADM_Employee',
    columns: [
        { header: 'Auto Code Generated', key: 'autoCodeGenerated', width: 20, type: 'boolean', sampleValue: 'No' },
        { header: 'Employee Code',       key: 'employeeCode',      width: 25, type: 'string',  sampleValue: 'EMP-001' },
        { header: 'First Name',          key: 'firstName',         width: 20, type: 'string',  sampleValue: 'John',                   required: true },
        { header: 'Middle Name',         key: 'middleName',        width: 20, type: 'string',  sampleValue: 'David' },
        { header: 'Last Name',           key: 'lastName',          width: 20, type: 'string',  sampleValue: 'Doe',                    required: true },
        { header: 'Phone Number',        key: 'phoneNumber',       width: 20, type: 'string',  sampleValue: '9876543210',             required: true },
        { header: 'Email',               key: 'email',             width: 30, type: 'string',  sampleValue: 'john.doe@example.com',   required: true },
        { header: 'Department',          key: 'department',        width: 20, type: 'string',  sampleValue: 'IT',                     required: true },
        { header: 'Designation',         key: 'designation',       width: 20, type: 'string',  sampleValue: 'MaintainanceSuperviser', required: true },
        { header: 'Role',                key: 'role',              width: 20, type: 'string',  sampleValue: 'Fleet Mechanic',         required: true },
        { header: 'DOJ',                 key: 'doj',               width: 20, type: 'date',    sampleValue: '2024-01-01',             required: true },
        { header: 'DOB',                 key: 'dob',               width: 20, type: 'date',    sampleValue: '1995-05-15',             required: true },
    ],
    mappings: [
        { field: 'departmentId',  from: 'department',  model: 'MST_GBL_Department',  lookup: 'name',      target: 'id', keepCodeField: false },
        { field: 'designationId', from: 'designation', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: { in: ['EMPDesignation'] } } },
        { field: 'roleId',        from: 'role',        model: 'MST_GBL_Role',        lookup: 'roleName',  target: 'id', keepCodeField: false },
    ],
    proceedFields: ['fullName', 'nameCode'],
    validateRows: (rows, context, prisma) => validateEmployeeBusinessRows(rows, context, prisma)
};

const departmentConfig = {
    componentName: 'Department Master',
    table: 'MST_GBL_Department',
    columns: [
        { header: 'HOD',             key: 'nameCode',        width: 30, type: 'string', sampleValue: 'Fleet Operations (DEPT004)' },
        { header: 'Name',            key: 'name',            width: 20, type: 'string', sampleValue: 'Fleet Operations' , required: true},
        { header: 'Description',     key: 'description',     width: 40, type: 'string', sampleValue: 'Fleet Operations' }
    ],
    proceedFields: ['nameCode'],
    validateRows: (rows, context, prisma) => validateDepartmentBusinessRows(rows, context, prisma)
};

const preventiveMaintenanceScheduleConfig = {
    componentName: 'Preventive Schedule',
    table: 'MST_FLT_PM_Schedule_Header',
    columns: [
        { header: 'Vehicle Make', key: 'make',       width: 20, type: 'string',  sampleValue: 'Tata Motors',       required: true },
        { header: 'Vehicle Model',key: 'model',      width: 20, type: 'string',  sampleValue: 'Prima 5530',        required: true },
        { header: 'Work Group',   key: 'workGroup',  width: 20, type: 'string',  sampleValue: 'Engine Maintenance',required: true },
        { header: 'Work Item',    key: 'workItem',   width: 20, type: 'string',  sampleValue: 'Engine Oil Change', required: true },
        { header: 'Every Run KM', key: 'everyRunKm', width: 20, type: 'float',   sampleValue: 10000 },
        { header: 'Period Days',  key: 'periodDays', width: 20, type: 'int',     sampleValue: 90 },
        { header: 'Mandatory',    key: 'mandatory',  width: 20, type: 'boolean', sampleValue: 'Yes' }
    ],
    mappings: [
        { field: 'makeId',      from: 'make',      model: 'MST_FLT_Oem',                 lookup: 'name',                 target: 'id', keepCodeField: false },
        { field: 'modelId',     from: 'model',     model: 'MST_FLT_Product_Model',       lookup: 'modelName',            target: 'id', keepCodeField: false },
        { field: 'workGroupId', from: 'workGroup', model: 'MST_INV_Item_Sub_Group', lookup: 'itemSubGroupName', target: 'id', keepCodeField: false },
        { field: 'workItemId',  from: 'workItem',  model: 'MST_INV_Item',                lookup: 'itemName',             target: 'id', keepCodeField: false }
    ],  
    nested: {
        enabled:true,
        groupBy: ['makeId', 'modelId'], 
        parentWhere: ['makeId', 'modelId'],
        childTable: 'MST_FLT_PM_Schedule_Detail',
        parentRefField: 'scheduleId',
        childUniqueKey: (item) => `${item.workGroupId}_${item.workItemId}`,
        buildParent: (rowData, tempRecord, companyId) => ({
            makeId: rowData.makeId,
            modelId: rowData.modelId,
            clientId: tempRecord.bulkUpload?.clientId,
            companyId,
            createdBy: tempRecord.bulkUpload?.createdBy,
            createdById: tempRecord.bulkUpload?.createdById,
            createdByRole: tempRecord.bulkUpload?.createdByRole,
        }),
        buildChild: (rowData, parentRecord) => ({
            scheduleId: parentRecord.id,
            workGroupId: rowData.workGroupId,
            workItemId: rowData.workItemId,
            everyRunKm: rowData.everyRunKm ?? null,
            periodDays: rowData.periodDays ?? null,
            mandatory: rowData.mandatory ?? false,
        })
    },
    validateRows: (rows, context, prisma) => validatePmScheduleBusinessRows(rows, context, prisma)
};

const generalCodeConfig = {
    componentName: 'Quick Code',
    table: 'MST_GBL_GeneralCode',
    columns: [
        { header: 'Code Type',   key: 'codeType',    width: 30, type: 'string', sampleValue: 'DealerType', required: true },
        { header: 'Code Value',  key: 'codeValue',   width: 30, type: 'string', sampleValue: 'XYZ Insurance', required: true },
        { header: 'Module Name', key: 'moduleName',  width: 20, type: 'string', sampleValue: 'Fleet',required:true },
        { header: 'Description', key: 'description', width: 40, type: 'string', sampleValue: 'Dealer Type Insurance',required:true }
    ],
    validateRows: (rows, context, prisma) => validateGeneralCodeBusinessRows(rows, context, prisma)
};

const fleetTrafficConfig = {
    componentName: 'Fleet Traffic',
    table: 'MST_FLT_Fleet_Traffic',
    columns: [
        { header: 'Branch',             key: 'branch',           width: 30, type: 'string', sampleValue: 'Jaipur (JPR1)',          required: true },
        { header: 'Name',               key: 'fleetTrafficName', width: 25, type: 'string', sampleValue: 'Mukesh Govind', required: true },
        { header: 'Fleet Supervisor',   key: 'fleetSupervisor',  width: 25, type: 'string', sampleValue: 'Max James Bond (EMP518)',       required: true },
        { header: 'Email',              key: 'email',            width: 25, type: 'string', sampleValue: 'jamesmaxbond@gmail.com',required: true },
        { header: 'Fleet Type',         key: 'fleetType',        width: 25, type: 'string', sampleValue: 'Local',               required: true }
    ],
    mappings: [
        { field: 'branchId',          from: 'branch',          model: 'MST_ADM_Branch',   lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'fleetSupervisorId', from: 'fleetSupervisor', model: 'MST_ADM_Employee', lookup: 'nameCode',  target: 'id', keepCodeField: false },
        { field: 'fleetTypeId',       from: 'fleetType', model: 'MST_GBL_GeneralCode', lookup: 'codeValue',  target: 'id', keepCodeField: false }
    ],
    validateRows: (rows, context, prisma) => validateFleetTrafficBusinessRows(rows, context, prisma)
};

const shipPointConfig = {
    componentName: 'Ship Point',
    table: 'MST_OPS_ShipPoint',
    columns: [
        // Basic Information
        { header: 'Type',               key: 'type',              width: 20, type: 'string',  required: true,  sampleValue: 'Branch', lov: true },
        { header: 'ShipPoint Code',     key: 'code',              width: 20, type: 'string',                   sampleValue: 'SP-1001' },
        { header: 'Auto Code Generated',key: 'autoCodeGenerated', width: 20, type: 'boolean',                  sampleValue: 'No' },
        { header: 'Name',               key: 'additionalName',    width: 30, type: 'string',                   sampleValue: 'SampleName' },
        { header: 'Consignee Type',     key: 'consigneeType',     width: 20, type: 'string',                   sampleValue: 'OWN' },
        { header: 'Customer',           key: 'customer',          width: 35, type: 'string',                   sampleValue: 'Aditya Birla Chemicals Ltd (CUST003)' },
        { header: 'Dealer Name',        key: 'dealerName',        width: 30, type: 'string',                   sampleValue: 'ABC Dealers' },

        // Address Information
        { header: 'Address 1',          key: 'address1',       width: 50, type: 'string', required: true,  sampleValue: '123 Main Street' },
        { header: 'Address 2',          key: 'address2',       width: 50, type: 'string',                  sampleValue: 'Connaught Place' },
        { header: 'Location Name',      key: 'locationName',   width: 30, type: 'string', required: true,  sampleValue: 'North Delhi' },
        { header: 'State Name',         key: 'state',          width: 20, type: 'string', required: true,  sampleValue: 'Delhi' },
        { header: 'City Name',          key: 'city',           width: 20, type: 'string',   sampleValue: 'Delhi GPO' },
        { header: 'Postal Code',        key: 'postalCode',     width: 15, type: 'string',   sampleValue: '110006' },
        { header: 'Geofencing Status',  key: 'Geofencing',     width: 15, type: 'string',                  sampleValue: 'YES' },

        // Geographic Information
        { header: 'Latitude',           key: 'latitude',       width: 15, type: 'float',                   sampleValue: 28.6139 },
        { header: 'Longitude',          key: 'longitude',      width: 15, type: 'float',                   sampleValue: 77.2090 },
        { header: 'Google Maps Link',   key: 'googleLocation', width: 40, type: 'string',                  sampleValue: 'https://maps.google.com/?q=28.6139,77.2090' },

        // Contact Information
        { header: 'Contact Person Name',key: 'contactPerson',  width: 25, type: 'string', required: true,  sampleValue: 'Ramesh Kumar' },
        { header: 'Contact Phone',      key: 'contactPhone',   width: 20, type: 'string', required: true,  sampleValue: '9876543210' },
        { header: 'Contact Email',      key: 'contactEmail',   width: 30, type: 'string', required: true,  sampleValue: 'sp@example.com' },
    ],
    mappings: [
        { field: 'customerId',   from: 'customer',   model: 'MST_CC_Customer',             lookup: 'code',   target: 'id', keepCodeField: false },
        { field: 'typeId',       from: 'type',       model: 'MST_GBL_GeneralCode',         lookup: 'codeValue',  target: 'id', keepCodeField: false, extraWhere: { codeType: 'ShipPointType' } },
        { field: 'cityId',       from: 'city',       model: 'MST_ADM_GEO_City',            lookup: 'name',       target: 'id', keepCodeField: false },
        { field: 'stateId',      from: 'state',      model: 'MST_ADM_GEO_State',           lookup: 'nameCode',       target: 'id', keepCodeField: false },
        { field: 'postalCodeId', from: 'postalCode', model: 'MST_OPS_GEO_PostalCode_Area', lookup: 'code',       target: 'id', keepCodeField: false }
    ],
    proceedFields: ['nameCode', 'code', 'name', 'customerName', 'autoCodeGenerated', 'id'],

    upsertKey: 'code',

    upsertBy: (insertData) => {
        if (!insertData.code) return null;
        return {
            code: insertData.code,
            ...(insertData.clientId === 1000 ? { clientId: 1000 } : { clientId: { in: [insertData.clientId, 1000] } }),
            ...(insertData.companyId ? { companyId: insertData.companyId } : {}),
            deleted: false
        };
    },

    upsertSelect: {
        id: true,
        name: true,
        code: true,
        nameCode: true
    },

    buildUpdateData: ({ updatePayload, existing, updaterName }) => {
        const cleanPayload = {};
        for (const [key, value] of Object.entries(updatePayload)) {
            if (value !== undefined && value !== null && value !== '') {
                cleanPayload[key] = value;
            }
        }
        delete cleanPayload.id;
        delete cleanPayload.clientId;
        delete cleanPayload.companyId;
        const name = cleanPayload.name || existing?.name || '';
        const code = cleanPayload.code || existing?.code || '';
        return {
            ...cleanPayload,
            ...(name && code ? { nameCode: `${name} (${code})`.trim() } : {}),
            updateAt: new Date(),
            updateBy: updaterName
        };
    },
    sampleRows: [
        {
            type: 'Branch',
            code: '',
            autoCodeGenerated: '',
            additionalName: 'Main Branch Delhi',
            consigneeType: '',
            customer: '',
            dealerName: '',
            address1: '123 Main Street',
            address2: 'Connaught Place',
            locationName: 'North Delhi',
            state: 'Delhi (DL)',
            city: 'Delhi GPO',
            postalCode: '110006',
            Geofencing: 'YES',
            latitude: 28.6139,
            longitude: 77.2090,
            googleLocation: 'https://maps.google.com/?q=28.6139,77.2090',
            contactPerson: 'Ramesh Kumar',
            contactPhone: '9876543210',
            contactEmail: 'ramesh.branch@example.com'
        },
        {
            type: 'Consignor-Consignee',
            code: 'SP-1002',
            autoCodeGenerated: 'No',
            additionalName: '',
            consigneeType: 'OWN',
            customer: 'Aditya Birla Chemicals Ltd (CUST003)',
            dealerName: '',
            address1: 'Plot 45, Phase 2, Industrial Area',
            address2: 'Near Metro Station',
            locationName: 'Industrial Hub',
            state: 'Delhi (DL)',
            city: 'Delhi GPO',
            postalCode: '110006',
            Geofencing: 'YES',
            latitude: 28.6139,
            longitude: 77.2090,
            googleLocation: 'https://maps.google.com/?q=28.6139,77.2090',
            contactPerson: 'Suresh Verma',
            contactPhone: '9876543211',
            contactEmail: 'suresh.own@example.com'
        },
        {
            type: 'Consignor-Consignee',
            code: '',
            autoCodeGenerated: '',
            additionalName: '',
            consigneeType: 'DEALER',
            customer: 'Aditya Birla Chemicals Ltd (CUST003)',
            dealerName: 'Apex Motors Dealership',
            address1: 'Shop 12, Transport Nagar',
            address2: 'Ring Road',
            locationName: 'Transport Hub',
            state: 'Delhi (DL)',
            city: 'Delhi GPO',
            postalCode: '110006',
            Geofencing: 'YES',
            latitude: 28.6139,
            longitude: 77.2090,
            googleLocation: 'https://maps.google.com/?q=28.6139,77.2090',
            contactPerson: 'Amit Sharma',
            contactPhone: '9876543212',
            contactEmail: 'amit.dealer@example.com'
        }
    ],
    instructions: [
        {
            scenario: 'Case 1: Standard Types (Branch / Hub / Vendor)',
            guideline: '1. Type = Branch (or other standard type)\n2. Name = Enter the branch/additional name (e.g. Main Branch Delhi)\n3. Leave "ShipPoint Code", "Auto Code Generated", "Consignee Type", "Customer", and "Dealer Name" BLANK to auto-generate code.'
        },
        {
            scenario: 'Case 2: Consignor-Consignee (OWN)',
            guideline: '1. Type = Consignor-Consignee\n2. Consignee Type = OWN\n3. Customer = Enter valid customer\n4. ShipPoint Code = Enter custom code (optional; leave blank to auto-generate)\n5. Leave "Name" and "Dealer Name" BLANK.'
        },
        {
            scenario: 'Case 3: Consignor-Consignee (DEALER)',
            guideline: '1. Type = Consignor-Consignee\n2. Consignee Type = DEALER\n3. Customer = Enter valid customer\n4. Dealer Name = Enter Dealer Name (e.g. Apex Motors Dealership)\n5. ShipPoint Code = Enter custom code (optional; leave blank to auto-generate)\n6. Leave "Name" BLANK.'
        }
    ],
    validateRows: (rows, context, prisma) => validateShipPointBusinessRows(rows, context, prisma),
};

const materialConfig = {
    componentName:    'Customer Material',
    table: 'MST_OPS_Material',
    columns: [
        { header: 'Name',           key: 'materialName',      width: 20, type: 'string', required: true, sampleValue: 'Steel' },
        { header: 'Instruction',    key: 'instructionName',   width: 10, type: 'string', sampleValue: 'Torque to spec', lov: true },
        { header: 'HSN/SAC Code',   key: 'hsnCode',           width: 50, type: 'string', sampleValue: '7208',required:true, lov: true },
        { header: 'Material Group', key: 'materialGroup',     width: 20, type: 'string', required: true, sampleValue: 'Raw Material', lov: true },
        { header: 'Remarks',        key: 'remarks',           width: 10, type: 'string', sampleValue: 'Handle with care' },
    ],
    mappings: [
        { field: 'materialGroupId', from: 'materialGroup', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: 'MaterialGroup' } },
        { field: 'hsnCodeId', from: 'hsnCode', model: 'MST_INV_HsnCode', lookup: 'hsnSacCode', target: 'id', keepCodeField: false },
    ],
    proceedFields: ['materialCode'],
    nested: {
    enabled: true,
    childTable: 'MST_OPS_Material_Instruction',
    groupBy: ['materialGroupId','materialCode','materialName'],
    parentWhere: ['materialGroupId','materialCode','materialName'],
    parentRefField: 'materialId',
    buildParent: (rowData, tempRecord, companyId) => ({
        materialGroupId: rowData.materialGroupId,
        materialCode: rowData.materialCode,
        materialName: rowData.materialName,
        nameCode: `${rowData.materialName}-${rowData.materialCode}`,
        hsnCodeId: rowData.hsnCodeId ?? null,
        remarks: rowData.remarks ?? null,
        clientId: tempRecord.bulkUpload.clientId,
        companyId,
        createdBy: tempRecord.bulkUpload.createdBy,
        createdById: tempRecord.bulkUpload.createdById,
        createdByRole: tempRecord.bulkUpload.createdByRole
    }),

    buildChild: (rowData) => {
      if (!rowData.instructionId) return null;
       return { instructionId: rowData.instructionId};
    },

    childUniqueKey: (row) => row.instructionId
},
    validateRows: (rows, context, prisma) => validateCustomerMaterialBusinessRows(rows, context, prisma)

};

const ghuConfig = {
    componentName: 'GHU Master',
    table: 'MST_OPS_GHU',
    columns: [
        { header: 'GHU', key: 'ghuCode', width: 20, type: 'string', required: true, sampleValue: 'Packing Roll (ITEM056)',lov:true },
        { header: 'Size', key: 'size', width: 20, type: 'string', required: true, sampleValue: 'Medium',lov:true },
        { header: 'Reusable', key: 'reUsable', width: 20, type: 'boolean', sampleValue: true },
        { header: 'Material', key: 'materialType', width: 20, type: 'string', required:true, sampleValue: 'Plastic',lov:true },
        { header: 'Description', key: 'description', width: 20, type: 'string', required: true, sampleValue: 'Packing Roll'},
        { header: 'Check Weight Constraints', key: 'checkWeightConstraints', width: 10, type: 'boolean', sampleValue: false},
        { header: 'Check Volume Constraints', key: 'checkVolumeConstraints', width: 10, type: 'boolean', sampleValue: false },
        { header: 'Tare Weight', key: 'tareWeight', width: 20, type: 'float', sampleValue: 2.0},
        { header: 'Max Weight', key: 'maxWeight', width: 20, type: 'float', sampleValue: 3.0 },
        { header: 'label.weightUOM', key: 'uom', width: 20, type: 'string', sampleValue: 'KG' },
        { header: 'Internal Volume', key: 'internalVolume', width: 20, type: 'float', sampleValue: 5.5 },
        { header: 'External Volume', key: 'externalVolume', width: 20, type: 'float', sampleValue: 23.0 },
        { header: 'External Length', key: 'externalLength', width: 20, type: 'float', sampleValue: 110.5 },
        { header: 'External Width', key: 'externalWidth', width: 20, type: 'float', sampleValue: 85.0 },
        { header: 'External Height', key: 'externalHeight', width: 20, type: 'float', sampleValue: 65.0},
        { header: 'External UOM', key: 'externalUom', width: 20, type: 'string', sampleValue: 'CFT' },
        { header: 'Internal Length', key: 'internalLength', width: 20, type: 'float', sampleValue: 100.5  },
        { header: 'Internal Width', key: 'internalWidth', width: 20, type: 'float', sampleValue: 80.0 },
        { header: 'Internal Height', key: 'internalHeight', width: 20, type: 'float', sampleValue: 60.0 },
        { header: 'Internal UOM', key: 'internalUom', width: 20, type: 'string', sampleValue: 'CFT' },
      ],
    mappings: [
        { field: 'ghuCodeId', from: 'ghuCode', model: 'MST_INV_Item', lookup: 'nameCode', target: 'id', keepCodeField: false },
        { field: 'materialTypeId', from: 'materialType', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false },
      ],
    proceedFields:['nameCode','code'],
    validateRows: (rows, context, prisma) => validateGHUBusinessRows(rows, context, prisma)

};

const HSNCodeConfig = {
    componentName:'HSNCode',
    table: 'MST_INV_HsnCode',
    columns:[
        { header: 'HSN/SAC Code',  key:'hsnSacCode',  width: 20, type:'string', required: true, sampleValue: '8471' },
        { header: 'GST Rate',  key:'gstRate',  width: 20, type:'int', sampleValue: 18},
        { header: 'Description', key: 'description', width: 40, type: 'string',  sampleValue: 'Automatic data processing machines' },
    ],
    validateRows: (rows, context, prisma) => validateHSNCodeBusinessRows(rows, context, prisma)
};
 
const oemConfig = {
   componentName: "Oem Master",
   table: 'MST_FLT_Oem',
   columns: [
    { header: 'OEM Name', key: 'name', width: 20, type: 'string', samplevalue: "Gucci", required: true }
  ],
   proceedFields: ['nameCode', 'code'],
   validateRows: (rows, context, prisma) => validateOemMasterBusinessRows(rows, context, prisma)
};    

const productModelConfig = {
  componentName: "Product Model",
  table: "MST_FLT_Product_Model",

  columns: [
    { header: "OEM",                        key: "make",                   width: 30, type: "string", sampleValue: "BRIGDSTONE (OEM005)", required: true, lov: true },
    { header: "Product Name",               key: "product",                width: 30, type: "string", sampleValue: "Jack",                required: true, lov: true },
    { header: "Model Name",                 key: "modelName",              width: 30, type: "string", sampleValue: "Prima 5530",          required: true },
    { header: "Tare Weight Ton (TON)",      key: "tareWeightTon",          width: 20, type: "float",  sampleValue: 12.5 },
    { header: "Capacity Ton",               key: "capacityTon",            width: 20, type: "float",  sampleValue: 35 },
    { header: "Emission Standard",          key: "emissionStandard",       width: 25, type: "string", sampleValue: "BS6",                 lov: true },
    { header: "No Of Tyres Without Stephne",key: "noOfTyresWithoutStephne",width: 25, type: "int",    sampleValue: 10 },
    { header: "Stephne No",                 key: "noOfStephne",            width: 20, type: "int",    sampleValue: 1 },
    { header: "Total Tyres",                key: "totalTyres",             width: 20, type: "int",    sampleValue: 11 },
    { header: "Nsd",                        key: "nsd",                    width: 20, type: "float",  sampleValue: 18.5 },
    { header: "Size",                       key: "size",                   width: 20, type: "string", sampleValue: "295/90R20" },
    { header: "Add Blue",                   key: "addBlue",                width: 15, type: "boolean",sampleValue: false }
  ],

  mappings: [
    { field: "makeId",             from: "make",             model: "MST_FLT_Oem",         lookup: "nameCode",  target: "id", keepCodeField: false },
    { field: "productId",          from: "product",          model: "MST_GBL_GeneralCode", lookup: "codeValue", target: "id", keepCodeField: false },
    { field: "emissionStandardId", from: "emissionStandard", model: "MST_GBL_GeneralCode", lookup: "codeValue", target: "id", keepCodeField: false, extraWhere: { codeType: "EmissionStandard" } }
  ],

  // No 'nameCode' or 'code' — this model has neither column.
  // 'totalTyres' is computed in the validator, not an Excel column or mapping,
  // so it must be whitelisted here to survive into the insert payload.
  proceedFields: ['totalTyres'],

  validateRows: (rows, context, prisma) => validateProductModelBusinessRows(rows, context, prisma)
};

const itemMasterConfig = {
  componentName: "Item Master",
  table: "MST_INV_Item",

  columns: [
  // Basic Information
  { header: "Item Nature",           key: "goodsService", width: 20, type: "string",  sampleValue: "Goods",            required: true},
  { header: "Item Group",            key: "itemGroup",    width: 25, type: "string",  sampleValue: "Services (IG003)",                         },
  { header: "Item Sub Group",        key: "itemSubGroup", width: 25, type: "string",  sampleValue: "Transportation (ISG004)",                     },
  { header: "Purpose",               key: "purpose",      width: 20, type: "string",  sampleValue: "Maintenance" },
  { header: "Item Type",             key: "itemTypeName", width: 20, type: "string",  sampleValue: "Consumable",       required: true},
  { header: "Item Code",             key: "itemCode",     width: 20, type: "string",  sampleValue: "ITM-001",          required: true },
  { header: "Item Name",             key: "itemName",     width: 30, type: "string",  sampleValue: "Engine Oil Filter",required: true },
  { header: "Description",           key: "description",  width: 40, type: "string",  sampleValue: "Oil Filter" },
  { header: "UOM",                   key: "uom",          width: 15, type: "string",  sampleValue: "Ltr",              required: true, lov: true },
  { header: "OEM",                   key: "make",         width: 15, type: "string",  sampleValue: "HP (OEM078)" ,lov: true },
  { header: "Part/Model",            key: "partModel",    width: 20, type: "string",  sampleValue: "PMX-220" },
  { header: "Ledger Account",        key: "account",      width: 30, type: "string",  sampleValue: "Preet"},
  { header: "Weight UOM",            key: "weightuom",    width: 30, type: "string",  sampleValue: "KG",lov: true },
  { header: "Weight",                key: "weightKg",     width: 30, type: "float",   sampleValue: "12.5"},
  { header: "Volume UOM",            key: "volumeUom",    width: 30, type: "string",  sampleValue: "CBM",lov:true},
  { header: "Volume Without Packing",key: "volume",       width: 30, type: "float",   sampleValue: "12"},
  { header: "GHU",                   key: "ghu",          width: 10, type: "boolean", sampleValue: "Yes" },
  { header: "Serial No",             key: "serialNumber", width: 12, type: "boolean", sampleValue: "No" },
  { header: "Returnable",            key: "returnable",   width: 12, type: "boolean", sampleValue: "No" },

  // Maintenance Details
  { header: "Work Group",               key: "workGroup",           width: 25, type: "string",  sampleValue: "Fleet Maintenance" },
  { header: "Work Sub Group",           key: "workSubGroup",        width: 25, type: "string",  sampleValue: "Transmission" },
  { header: "Used In Item Code",        key: "usedInItemCode",      width: 35, type: "string",  sampleValue: "ITEM001"},
  { header: "Default Fitment Position", key: "defaultFitmentPos",   width: 20, type: "string",  sampleValue: "Front Left" },
  { header: "After Use Expected Life",  key: "afterUse",            width: 20, type: "string",  sampleValue: "Good"},
  { header: "Expected Life",            key: "expectedLife",        width: 15, type: "int",     sampleValue: 100000 },
  { header: "Metal Type",               key: "metalType",           width: 20, type: "string",  sampleValue: "Steel"},
  { header: "Bar Code Print",           key: "barCodePrint",        width: 20, type: "string",  sampleValue: "SINGLE" },
  { header: "In Ward Unit",             key: "inWardUnit",          width: 15, type: "string",  sampleValue: "GM" },
  { header: "Out Ward Unit",            key: "outWardUnit",         width: 15, type: "string",  sampleValue: "GM" },
  { header: "MRP",                      key: "MRP",                 width: 15, type: "float",   sampleValue: 500 },
  { header: "Opening Rate",             key: "openingRate",         width: 15, type: "float",   sampleValue: 450 },
  { header: "Discount",                 key: "discount",            width: 15, type: "float",   sampleValue: 10 },
  { header: "Dead Stock Days",          key: "deadStockDays",       width: 15, type: "int",     sampleValue: 30 },
  { header: "Used",                     key: "used",                width: 10, type: "boolean", sampleValue: "No" },

  // Classification & Control
  { header: "HSN/SAC Code",      key: "hsnSacCode",       width: 20, type: "string", sampleValue: "01011010"},
  { header: "Inv Tracking",      key: "invTracking",      width: 12, type: "boolean",sampleValue: "Yes" },
  { header: "Tracking Method",   key: "invTrackingMethod",width: 25, type: "string", sampleValue: "FIFO"},

  // Inventory Details
  { header: "Min Stock Level",  key: "minStockLevel",  width: 15, type: "int",   sampleValue: 10 },
  { header: "Max Stock Level",  key: "maxStockLevel",  width: 15, type: "int",   sampleValue: 100 },
  { header: "Reorder Level",    key: "reorderLevel",   width: 15, type: "int",   sampleValue: 20 },
  { header: "Reorder Quantity", key: "reorderQty",     width: 15, type: "int",   sampleValue: 50 },
  { header: "Lead Time",        key: "leadTime",       width: 15, type: "int",   sampleValue: 7 },
  { header: "Default Location", key: "defaultLocation",width: 20, type: "string",sampleValue: "India" },
  { header: "Safety Stock",     key: "safetyStock",    width: 15, type: "int",   sampleValue: 5 },

  // Pricing & Costing
  { header: "Purchase Price",   key: "purchasePrice",      width: 15, type: "float",  sampleValue: 1500 },
  { header: "Preferred Vendor", key: "preferredVendor",    width: 35, type: "string", sampleValue: "Ashu (VEND-026)"},
  { header: "Vendor Part Code", key: "vendorPartCode",     width: 25, type: "string", sampleValue: "VP-1001" },
  { header: "Vendor Lead Time", key: "vendorLeadTime",     width: 15, type: "int",    sampleValue: 14 },
  { header: "Minimum Order Qty",key: "moq",                width: 15, type: "int",    sampleValue: 25 },
  { header: "Warranty Period",  key: "warrantyPeriod",     width: 15, type: "int",    sampleValue: 12 },

  // Asset Information
  { header: "Is Fixed Asset",     key: "isFixedAsset",          width: 15, type: "boolean",sampleValue: "Yes" },
  { header: "Asset Code Prefix",  key: "assetCodePrefix",       width: 20, type: "string", sampleValue: "AST" },
  { header: "Asset Type",         key: "assetType",             width: 25, type: "string", sampleValue: "Tools"},
  { header: "Asset ID",           key: "assetId",               width: 20, type: "string", sampleValue: "AST-001" },
  { header: "Depreciation Method",key: "depreciationMethod",    width: 30, type: "string", sampleValue: "Straight Line Method SLM"},
  { header: "Is Active",          key: "isActive",              width: 10, type: "boolean",sampleValue: "Yes" }
],
  mappings: [
  { field: "goodsServiceId",      from: "goodsService",      model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "GoodsService" } },
  { field: "itemTypeId",          from: "itemTypeName",      model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "ItemType" } },
  { field: "purposeId",           from: "purpose",           model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "ItemPurpose" } },
  { field: "itemGroupId",         from: "itemGroup",         model: "MST_INV_Item_Group",         lookup: "nameCode",            target: "id", keepCodeField: false },
  { field: "itemSubGroupId",      from: "itemSubGroup",      model: "MST_INV_Item_Sub_Group",     lookup: "nameCode",            target: "id", keepCodeField: false },
  { field: "accountId",           from: "account",           model: "MST_ACT_AccountMaster",      lookup: "accountLedgerName",   target: "id", keepCodeField: false },
  { field: "workGroupId",         from: "workGroup",         model: "MST_FLT_Item_Work_Group",    lookup: "itemWorkGroupName",   target: "id", keepCodeField: false },
  { field: "workSubGroupId",      from: "workSubGroup",      model: "MST_FLT_Item_Work_Sub_Group",lookup: "itemWorkSubGroupName",target: "id", keepCodeField: false },
  { field: "usedInItemCodeId",    from: "usedInItemCode",    model: "MST_INV_Item",               lookup: "nameCode",            target: "id", keepCodeField: false },
  { field: "afterUseId",          from: "afterUse",          model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "ItemAfterUse" } },
  { field: "hsnSacCodeId",        from: "hsnSacCode",        model: "MST_INV_HsnCode",            lookup: "hsnSacCode",          target: "id", keepCodeField: false },
  { field: "metalTypeId",         from: "metalType",         model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "MetalType" } },
  { field: "invTrackingMethodId", from: "invTrackingMethod", model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "ItemInvTrackingMethod"}},
  { field: "preferredVendorId",   from: "preferredVendor",   model: "MST_ACT_Vendor",             lookup: "nameCode",            target: "id", keepCodeField: false },
  { field: "assetTypeId",         from: "assetType",         model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false},
  { field: "depreciationMethodId",from: "depreciationMethod",model: "MST_GBL_GeneralCode",        lookup: "codeValue",           target: "id", keepCodeField: false, extraWhere: { codeType: "ItemFADepreciationMethod" } },
  { field: "makeId",              from: "make",              model: "MST_FLT_Oem",                lookup: "nameCode",            target: "id", keepCodeField: false }
],
  proceedFields: ['nameCode', 'itemId', 'id'],

  upsertKey: 'itemCode',

  upsertBy: (insertData) => ({
    itemCode: { equals: insertData.itemCode, mode: 'insensitive' },
    clientId: insertData.clientId,
    ...(insertData.companyId ? { companyId: insertData.companyId } : {}),
    deleted: false,
  }),

  upsertSelect: { id: true, itemId: true, itemName: true, itemCode: true },

  buildUpdateData: ({ updatePayload, existing, updaterName }) => {
    const { itemId: _dropItemId, ...cleanPayload } = updatePayload;
    const itemName = cleanPayload.itemName || existing?.itemName || '';
    return {
      ...cleanPayload,
      updateAt: new Date(),
      updateBy: updaterName,
      ...(existing?.itemId && itemName ? { nameCode: `${itemName} (${existing.itemId})`.trim() } : {})
    };
  },

  //Validation Goes here
  validateRows: (rows, context, prisma) => validateItemMasterBusinessRows(rows, context, prisma)
};

const driverConfig = {
    componentName: 'Driver Master',
    table: 'MST_FLT_Driver',
    columns: [
        { header: 'Name',               key: 'name',             width: 30, type: 'string', sampleValue: 'Mahi bansal',required:true},
        { header: 'Father Name',        key: 'fatherName',       width: 30, type: 'string', sampleValue: 'Ramesh' },
        { header: 'Mother Name',        key: 'motherName',       width: 30, type: 'string', sampleValue: 'Preeti' },
        { header: 'Date of Birth',      key: 'dateOfBirth',      width: 20, type: 'DateTime', sampleValue:'08-Jun-2003' },
        { header: 'Date of Joining',    key: 'dateOfJoining',    width: 30, type: 'DateTime', sampleValue: '10-Jun-2026' },
        { header: 'Marital Status',     key: 'maritalStatusId',  width: 20, type: 'string', sampleValue: 'Single',lov:true },
        { header: 'Religion',           key: 'religion',         width: 20, type: 'string', sampleValue: 'Hindu' },
        { header: 'Passport Number',    key: 'passportNumber',   width: 25, type: 'string', sampleValue: '786HUGY' },
        { header: 'Mobile',             key: 'mobile',           width: 20, type: 'string', sampleValue: '9958734402',required:true },
        { header: 'Email',              key: 'email',            width: 20, type: 'string', sampleValue: 'mahibansal717@gmail.com' },
        { header: 'Alternate Contact 1',key: 'alternateContact1',width: 20, type: 'string', sampleValue: '9198765432' },
        { header: 'Alternate Contact 2',key: 'alternateContact2',width: 15, type: 'string', sampleValue: '8976543456' },
        { header: 'Opening Balance',    key: 'openingBalance',   width: 15, type: 'float', sampleValue: 100 },
        { header: 'Perm_Address_1',     key: 'permAddressLine1', width: 15, type: 'string', sampleValue: 'A-42, Ashok Nagar' },
        { header: 'Perm_Address_2',     key: 'permAddressLine2', width: 15, type: 'string', sampleValue: 'South Delhi' },
        { header: 'Perm State Name',    key: 'permState',        width: 15, type: 'string', sampleValue: 'Delhi (DL)' },
        { header: 'Perm City Name',     key: 'permCity',         width: 15, type: 'string', sampleValue: 'Indraprastha' },
        { header: 'Perm Postal Code',   key: 'permPincode',      width: 15, type: 'string', sampleValue: '110002' },
        { header: 'Temp_Address_1',     key: 'tempAddressLine1', width: 15, type: 'string', sampleValue: 'A-42, Ashok Nagar' },
        { header: 'Temp_Address_2',     key: 'tempAddressLine2', width: 15, type: 'string', sampleValue: 'South Delhi' },
        { header: 'Temp State Name',    key: 'tempState',        width: 15, type: 'string', sampleValue: 'Delhi (DL)' },
        { header: 'Temp City Name',     key: 'tempCity',         width: 15, type: 'string', sampleValue: 'Indraprastha' },
        { header: 'Country Code',       key: 'tempCountry',      width: 15, type: 'string', sampleValue: 'India (IN)' },
        { header: 'Temp Postal Code',   key: 'tempPincode',      width: 15, type: 'string', sampleValue: '110002' },
        { header: 'License Number',     key: 'licenseNumber',    width: 20, type: "string", sampleValue: "DL0123456789",required: true},
        { header: 'License Verified',   key: 'licenseVerified',  width: 15, type: 'boolean', sampleValue: false },
        { header: 'License Type',       key: 'licenseType',      width: 15, type: 'string', sampleValue: 'HTV' },
        { header: 'License Issue Date', key: 'licenseIssueDate', width: 15, type: 'string', sampleValue: '10-JUN-2026' },
        { header: 'License Valid Till', key: 'licenseValidTill', width: 15, type: 'string', sampleValue: '11-SEP-2027' },
        { header: 'License Authority',  key: 'licenseAuthority', width: 15, type: 'string', sampleValue: 'DMRC' },
        { header: 'Address',            key: 'licenseAddress',   width: 15, type: 'string', sampleValue: 'JMD' },

    ],
    mappings:[
        { field: "statusId",             from: "status",             model: "MST_GBL_GeneralCode",         lookup: "codeValue",  target: "id", keepCodeField: false },
        { field: "licenseTypeId",        from: "licenseType",        model: "MST_GBL_GeneralCode",         lookup: "codeValue",  target: "id", keepCodeField: false },
        { field: "permCityId",           from: "permCity",           model: "MST_ADM_GEO_City",            lookup: "name",       target: "id", keepCodeField: false },
        { field: "permStateId",          from: "permState",          model: "MST_ADM_GEO_State",           lookup: "nameCode",   target: "id", keepCodeField: false },
        { field: "tempCityId",           from: "tempCity",           model: "MST_ADM_GEO_City",            lookup: "name",       target: "id", keepCodeField: false },
        { field: "tempCountryId",        from: "tempCountry",        model: "MST_ADM_GEO_Country",         lookup: "nameCode",   target: "id", keepCodeField: false },
        { field: "tempStateId",          from: "tempState",          model: "MST_ADM_GEO_State",           lookup: "nameCode",   target: "id", keepCodeField: false },
        {field: "permPincodeId",         from: "permPincode",        model: "MST_OPS_GEO_PostalCode_Area", lookup: "code",       target: "id", keepCodeField: false },
        {field: "tempPincodeId",         from: "tempPincode",        model: "MST_OPS_GEO_PostalCode_Area", lookup: "code",       target: "id", keepCodeField: false },
    ],
    proceedFields: ["code","nameCode"],
    validateRows: (rows, context, prisma) =>validateDriverBusinessRows(rows, context, prisma)
};

const customerArticleConfig = {
  componentName: 'Customer Article Master',
  table: 'MST_OPS_Article',
  columns: [
    // Basic Information
    { header: 'Article Category',key: 'articleCategory',    width: 20, type: 'string', sampleValue: 'Furniture', lov: true, required: true },
    { header: 'Article Name',    key: 'articleName',        width: 25, type: 'string', sampleValue: 'Table', required: true },
    { header: 'Location',        key: 'articleLocation',    width: 20, type: 'string', sampleValue: 'Living Room', lov: true, required: true },
    { header: 'Weight(Kg)',      key: 'weightKg',           width: 15, type: 'float',  sampleValue: 50.30, required: true },
    { header: 'Pieces',          key: 'pieces',             width: 12, type: 'int',    sampleValue: 1, required: true },
    { header: 'Remarks',         key: 'remarks',            width: 25, type: 'string', sampleValue: 'Testing Remark' },
    { header: 'Description',     key: 'articleDescription', width: 30, type: 'string', sampleValue: 'Testing Description' },
    { header: 'Used In',         key: 'usedIn',             width: 30, type: 'string', sampleValue: 'HHOG', lov: true, required: true },

    // Dimensions
    { header: 'Length',         key: 'dimensionLength', width: 12, type: 'float',  sampleValue: 28 },
    { header: 'Width',          key: 'dimensionWidth',  width: 12, type: 'float',  sampleValue: 33 },
    { header: 'Height',         key: 'dimensionHeight', width: 12, type: 'float',  sampleValue: 43 },
    { header: 'Dimension Unit', key: 'dimensionUom',    width: 15, type: 'string', sampleValue: 'SQKM', lov: true },

    // Volume & Units
    { header: 'Volume Without Packing',key: 'volumeWithoutPacking', width: 20, type: 'float',  sampleValue: 89 },
    { header: 'Volume With Packing',   key: 'volumeWithPacking',    width: 20, type: 'float',  sampleValue: 90 },
    { header: 'Volume Unit',           key: 'volumeUom',            width: 15, type: 'string', sampleValue: 'CCM', lov: true },

    // Other Information
    { header: 'Deinstallation Required',     key: 'deinstallationRequired', width: 20, type: 'boolean', sampleValue: true },
    { header: 'Deinstallation Effort (hrs)', key: 'deinstallationEffortHrs',width: 20, type: 'float',   sampleValue: 3.5 },
    { header: 'Deinstallation Cost',         key: 'deinstallationCost',     width: 20, type: 'float',   sampleValue: 900 },
    { header: 'Installation Required',       key: 'installationRequired',   width: 18, type: 'boolean', sampleValue: true },
    { header: 'Installation Cost Per Unit',  key: 'installationCostPerUnit',width: 18, type: 'float',   sampleValue: 4.5 },
    { header: 'Installation Effort (hrs)',   key: 'installationEffortHrs',  width: 18, type: 'float',   sampleValue: 1000 },
    { header: 'Is Active',                   key: 'isActive',               width: 12, type: 'boolean', sampleValue: true },
    { header: 'Fragile',                     key: 'fragile',                width: 12, type: 'boolean', sampleValue: true },
    { header: 'Crating Required',            key: 'cratingRequired',        width: 15, type: 'boolean', sampleValue: true },

    //nested table stillll need to process
  ],

  mappings: [
    { field: 'articleCategoryId', from: 'articleCategory', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: 'ArticleCategory' } },
    { field: 'articleLocationId', from: 'articleLocation', model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: 'ArticleLocation' } },
    { field: 'usedInId',          from: 'usedIn',          model: 'MST_GBL_GeneralCode', lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: 'ArticleUsedIn' } },
    //Nested field mapping still need to process
  ],

  proceedFields: ['articleCode', 'nameCode', 'volumeCalculated'],

  validateRows: (rows, context, prisma) => validateCustomerArticleBusinessRows(rows, context, prisma)
};

const vehicleDailyKmConfig = {
    subModuleName:'Vehicle Daily KM',
    table:'FLT_Vehicle_Daily_Kilometer',
    columns: [
        { header: 'Vehicle Number', key: 'vehicleNumber', width: 20,type: 'string',  sampleValue: 'DL1LAC4292',  required: true },
        { header: 'Date',           key: 'date',          width: 25,type: 'DateTime',sampleValue: '08-Jun-2003', required: true },
        { header: 'Run KM',         key: 'runKilometer',  width: 20,type: 'float',   sampleValue: '90',          required: true },
    ],
    proceedFields: ['vehicleId', 'opKilometer', 'cbKilometer'],
    validateRows: (rows, context, prisma) => validateVehicleDailyKm(rows, context, prisma)
}

const branchMasterConfig = {
  componentName: 'Branch Master',
  table: 'MST_ADM_Branch',
  columns: [
    // Basic Information
    { header: 'Code',           key: 'branchCode',     width: 20, type: 'string', required: true , sampleValue:'BC001'}, 
    { header: 'Name',           key: 'branchName',     width: 30, type: 'string', required: true, sampleValue:'APML Branch' },
    { header: 'Status',         key: 'branchStatus',   width: 20, type: 'string', required: true, lov: true , sampleValue:'Open'},
    { header: 'Type',           key: 'branchType',     width: 20, type: 'string', required: true, lov: true , sampleValue:'Branch'}, 
    { header: 'Open Date',      key: 'branchOpenDate', width: 20, type: 'date',   required: true , sampleValue:'01-Aug-2026'},
    { header: 'Manager',        key: 'branchManager',  width: 30, type: 'string', required: true, lov: true , sampleValue:'Ajeet (U067)'},
    { header: 'Offered Service',key: 'offeredService', width: 30, type: 'string', lov: true , sampleValue:'Greasing (ITEM837)'},

    // Address Information
    { header: 'Address 1', key: 'branchAddress1', width: 30, type: 'string', required: true , sampleValue:'North west Delhi'},
    { header: 'Address 2', key: 'branchAddress2', width: 30, type: 'string' , sampleValue:'cannaut place'},
    { header: 'State Name', key: 'state',         width: 20, type: 'string', required: true, lov: true, sampleValue:'Delhi (DL)' },
    { header: 'City Name',  key: 'city',          width: 20, type: 'string', required: true, lov: true , sampleValue:'Delhi GPO'},
    { header: 'Postal Code', key: 'postalCode',   width: 20, type: 'string', required: true, lov: true , sampleValue:'110006'},  

    // Geographic Information
    { header: 'Zone', key: 'zone', width: 20, type: 'string', lov: true , sampleValue:'Delhi zone (DL)'},

    // Contact Information
    { header: 'Contact Name',  key: 'contactPerson', width: 25, type: 'string', required: true , sampleValue:'Shubham Bharti'},
    { header: 'Contact Phone', key: 'contactPhone',  width: 20, type: 'string', required: true , sampleValue:'8376586900'},
    { header: 'Contact Email', key: 'contactEmail',  width: 30, type: 'string', required: true , sampleValue:'shubham@apml.com'},
  ],

mappings: [
    { field: 'branchStatusId', from: 'branchStatus', model: 'MST_GBL_GeneralCode',        lookup: 'codeValue', target: 'id', keepCodeField: false, extraWhere: { codeType: 'BranchStatus' } },
    { field: 'stateId',        from: 'state',        model: 'MST_ADM_GEO_State',          lookup: 'nameCode', target: 'id', keepCodeField: false },
    { field: 'cityId',         from: 'city',         model: 'MST_ADM_GEO_City',           lookup: 'name', target: 'id', keepCodeField: false },
    { field: 'postalCodeId',   from: 'postalCode',   model: 'MST_OPS_GEO_PostalCode_Area',lookup: 'code', target: 'id', keepCodeField: false },
    { field: 'zoneId',         from: 'zone',         model: 'MST_OPS_GEO_Zone',           lookup: 'nameCode', target: 'id', keepCodeField: false },
    { field: 'branchManagerId',from: 'branchManager',model: 'MST_ADM_User',               lookup: 'nameCode', target: 'id', keepCodeField: false },
    { field: 'branchTypeId',   from: 'branchType',   model: 'MST_GBL_GeneralCode',        lookup: 'codeValue',target: 'id',keepCodeField: false,extraWhere: {codeType: 'BranchType'}},
    // { field: 'offeredServiceId', from: 'offeredService',   model: 'MST_INV_Item',                 lookup: 'nameCode', target: 'id', keepCodeField: false },
],

    proceedFields: ['nameCode', 'latitude', 'longitude'],

  nested: {
    enabled: true,
    childTable: 'MST_ADM_Branch_Type',
    groupBy: ['branchName', 'companyId'],
    parentWhere: ['branchName', 'companyId'],
    parentRefField: 'branchId',
    buildParent: (rowData, tempRecord, companyId) => ({
    branchCode: rowData.branchCode,
    branchName: rowData.branchName,
    nameCode: rowData.nameCode,
    branchStatusId: rowData.branchStatusId,
    branchOpenDate: rowData.branchOpenDate ?? null,
    branchManagerId: rowData.branchManagerId ?? null,

    branchAddress1: rowData.branchAddress1,
    branchAddress2: rowData.branchAddress2 ?? null,

    latitude: rowData.latitude ?? null,
    longitude: rowData.longitude ?? null,

    stateId: rowData.stateId ?? null,
    cityId: rowData.cityId ?? null,
    postalCodeId: rowData.postalCodeId ?? null,
    zoneId: rowData.zoneId ?? null,

    contactPerson: rowData.contactPerson ?? null,
    contactPhone: rowData.contactPhone ?? null,
    contactEmail: rowData.contactEmail ?? null,

    clientId: tempRecord.bulkUpload.clientId,
    companyId,
    createdBy: tempRecord.bulkUpload.createdBy,
    createdById: tempRecord.bulkUpload.createdById,
    createdByRole: tempRecord.bulkUpload.createdByRole
}),

        buildChild: (rowData) => {
        if (!rowData.branchTypeId) return null;

        return {
            typeId: rowData.branchTypeId
        };
    },

    childUniqueKey: (row) => row.typeId
  },

  validateRows: (rows, context, prisma) => validateBranchMasterBusinessRows(rows, context, prisma)
};

const vendorMasterConfig = {
  componentName: 'Vendor Master',
  table: 'MST_ACT_Vendor',
  columns: [
    // Basic Information
    { header: 'Auto Code Generated', key: 'autoCodeGenerated', width: 10, type: 'boolean', sampleValue: true },
    { header: 'Code',                key: 'code',              width: 20, type: 'string',  sampleValue: 'VEND-034' },
    { header: 'Name',                key: 'name',              width: 35, type: 'string', required: true, sampleValue: 'ABC Logistics' },
    { header: 'Vendor Types',        key: 'vendorTypes',       width: 35, type: 'string', required: true, sampleValue: 'Transporter', lov: true },
    { header: 'Contact Person',      key: 'contactPerson',     width: 20, type: 'string', required: true, sampleValue: 'Ramesh Kumar' },
    { header: 'Mobile',              key: 'mobile',            width: 20, type: 'string', required: true, sampleValue: '9876543210' },
    { header: 'Email',               key: 'email',             width: 20, type: 'string', required: true, sampleValue: 'vendor@example.com' },
    { header: 'Ledger',              key: 'accountLedgerName', width: 20, type: 'string', sampleValue: 'Purchase Ledger', lov: true },
    { header: 'Payment Term',        key: 'paymentTerm',       width: 20, type: 'string', required: true, sampleValue: 'Net 30', lov: true },
    { header: 'Associated Branch',   key: 'associatedBranches',width: 20, type: 'string', required: true, sampleValue: 'Delhi Branch', lov: true },
    { header: 'Team Password',       key: 'teamPassword',      width: 20, type: 'string', sampleValue: 'Test@123' },

    // Address Information
    { header: 'Address 1',    key: 'address1',  width: 50, type: 'string', required: true, sampleValue: '123 Main Street' },
    { header: 'Address 2',    key: 'address2',  width: 50, type: 'string', sampleValue: 'Connaught Place' },
    { header: 'Country Code', key: 'country',   width: 20, type: 'string', required: true, sampleValue: 'India (IN)', lov: true },
    { header: 'State Name',   key: 'state',     width: 20, type: 'string', required: true, sampleValue: 'Delhi', lov: true },
    { header: 'City Name',    key: 'city',      width: 20, type: 'string', required: true, sampleValue: 'Delhi', lov: true },
    { header: 'Postal Code',  key: 'postalCode',width: 20, type: 'string', required: true, sampleValue: '110001', lov: true },

    // Details
    { header: 'PAN Verified',      key: 'panVerified',      width: 20, type: 'boolean', sampleValue: true },
    { header: 'PAN Holder Name',   key: 'panHolderName',    width: 20, type: 'string', sampleValue: 'Ramesh Kumar' },
    { header: 'PAN No',            key: 'panNo',            width: 20, type: 'string', required: true, sampleValue: 'ATGFH7648F' },
    { header: 'TAN No',            key: 'tanNo',            width: 20, type: 'string', required: true, sampleValue: 'DELH12345F' },
    { header: 'Aadhar-PAN Linked', key: 'aadharPanLinked',  width: 20, type: 'boolean', sampleValue: true },
    { header: 'Vendor Rating',     key: 'vendorRating',     width: 20, type: 'string', sampleValue: '2', lov: true },
    { header: 'TDS Applicable',    key: 'tdsApplicable',    width: 20, type: 'boolean', sampleValue: false },
    { header: 'TDS Percentage',    key: 'tdsPercentage',    width: 20, type: 'float',   sampleValue: 2 },

    // //Bank Details
    // { header: 'Bank Name',      key: 'bankName',     width: 20, type: 'string', required: true, sampleValue: 'SBI' },
    // { header: 'IFSC Code',      key: 'ifscCode',     width: 20, type: 'string', required: true, sampleValue: 'SBIN0001234' },
    // { header: 'Account No',     key: 'accountNumber',width: 20, type: 'string', required: true, sampleValue: '78765090080078' },
    // { header: 'Branch Name',    key: 'branchName',   width: 20, type: 'string', required: true, sampleValue: 'Gujrawna wala town' },

    // //Vendor Branches
    // { header: 'Branch',          key: 'branchName',    width: 20, type: 'string', required: true, sampleValue: 'gugaon' },
    // { header: 'Contact Person',  key: 'contactPerson', width: 20, type: 'string', required: true, sampleValue: 'APML' },
    // { header: 'Email',           key: 'email',         width: 20, type: 'string', required: true, sampleValue: 'apml@apml.com' },
    // { header: 'Mobile',          key: 'mobile',        width: 20, type: 'string', required: true, sampleValue: '9878765676' },
    // { header: 'State Name',      key: 'state',         width: 20, type: 'string', required: true, sampleValue: 'Delhi' },
    // { header: 'GST No',          key: 'gstNo',         width: 20, type: 'string', required: true, sampleValue: 'adkferuw' },
    // { header: 'GST Verified',    key: 'gstVerified',   width: 20, type: 'boolean', required: true, sampleValue: 'true' },

  ],
  mappings: [
    { field: 'cityId',        from: 'city',                model: 'MST_ADM_GEO_City',            lookup: 'name',     target: 'id', keepCodeField: false },
    { field: 'stateId',       from: 'state',               model: 'MST_ADM_GEO_State',           lookup: 'nameCode',     target: 'id', keepCodeField: false },
    { field: 'countryId',     from: 'country',             model: 'MST_ADM_GEO_Country',         lookup: 'nameCode', target: 'id', keepCodeField: false },
    { field: 'postalCodeId',  from: 'postalCode',          model: 'MST_OPS_GEO_PostalCode_Area', lookup: 'code',     target: 'id', keepCodeField: false },
    { field: 'accountId',     from: 'accountLedgerName',   model: 'MST_ACT_AccountMaster',       lookup: 'accountLedgerName', target: 'id', keepCodeField: false },
    { field: 'paymentTermId', from: 'paymentTerm',         model: 'MST_CC_PaymentTerm',          lookup: 'name',     target: 'id', keepCodeField: false },
    { field: 'vendorRatingId',from: 'vendorRating',        model: 'MST_GBL_GeneralCode',         lookup: 'codeValue',target: 'id', keepCodeField: false, extraWhere: { codeType: 'VendorRating' } },
  ],
  proceedFields: ['code', 'nameCode', 'statusId'],
  validateRows: (rows, context, prisma) => validateVendorMasterBusinessRows(rows, context, prisma)
};

const routeConfig = {
  componentName: 'Service Network Leg',
  table: 'MST_OPS_Route',

  columns: [
    // { header: 'Route Name',          key: 'name',         width: 35, type: 'string', sampleValue:'Bangalore Rural to Changlang - Road' },
    { header: 'Geo Type',             key: 'geoType',       width: 20, type: 'string', required: true, lov: true, sampleValue : "City"},
    { header: 'From',                 key: 'fromGeoName',   width: 30, type: 'string', required: true, lov: true, sampleValue : "Banglore Rural" },
    { header: 'To',                   key: 'toGeoName',     width: 30, type: 'string', required: true, lov: true, sampleValue : "Changlang" },
    { header: 'Transport Mode',       key: 'transportMode', width: 20, type: 'string', required: true, lov: true, sampleValue : "Road" },
    { header: 'From Coordinate',      key: 'fromGoogleLoc', width: 15, type: 'string' , sampleValue : {"latitude": 28.2056606,"longitude": 76.791}},
    { header: 'To Coordinates',       key: 'toGoogleLoc',   width: 15, type: 'string' , sampleValue : {"latitude": 26.9124336,"longitude": 75.7872709}},
    { header: 'Google Distance (km)', key: 'googleKm',      width: 20, type: 'float' , required: true, sampleValue :3452.558 },
    { header: 'Route Distance (km)',  key: 'routeKm',       width: 20, type: 'float' , required: true, sampleValue :3.500 },
    { header: 'Google Days',          key: 't_days',        width: 15, type: 'int'   , required: true, sampleValue :2 },
    { header: 'Google Hours',         key: 't_hrs',         width: 15, type: 'int'   , required: true, sampleValue :16 },
    { header: 'User Days',            key: 'user_days',     width: 15, type: 'int'   , required: true, sampleValue :3},
    { header: 'User Hours',           key: 'user_hrs',      width: 15, type: 'int'   , required: true, sampleValue :20},

  ],

  mappings: [
    {field: 'transportModeId',from: 'transportMode',model: 'MST_GBL_GeneralCode',lookup: 'codeValue',target: 'id',keepCodeField: false},
    {field: 'geoTypeId',from: 'geoType',model: 'MST_GBL_GeneralCode',lookup: 'codeValue',target: 'id',keepCodeField: false}
  ],
  proceedFields: ['name'],
  validateRows: (rows, context, prisma) => validateRoutesBusinessRows(rows, context, prisma)
};

const serviceNetworkConfig = {
  componentName: 'Service Network',
  table: 'MST_OPS_Service_Network',

  columns: [
    { header: 'Geo Type',            key: 'geoType',           width: 20, type: 'string', required: true, lov: true, sampleValue: 'City' },
    { header: 'From Location',       key: 'fromGeoName',       width: 30, type: 'string', required: true, lov: true, sampleValue: 'Shimla' },
    { header: 'To Location',         key: 'toGeoName',         width: 30, type: 'string', required: true, lov: true, sampleValue: 'Rohtak' },
    { header: 'Main Service',        key: 'serviceType',       width: 20, type: 'string', required: true, lov: true, sampleValue: 'HHOG-Relocation (SRV005)' },
    { header: 'Sub Service',         key: 'subServiceType',    width: 15, type: 'string', required: true, lov: true, sampleValue: 'HHOG-PK-TP-UPK' },
    { header: 'Pickup and Delivery', key: 'pickupAndDelivery', width: 15, type: 'boolean', sampleValue: true },
    // { header: 'Route',               key: 'network',           width: 20, type: 'string', required: true, sampleValue: 'Shimla to Gurgaon – Road' }
  ],

  mappings: [
    { field: 'serviceId',    from: 'serviceType',    model: 'MST_OPS_Service',     lookup: 'nameCode', target: 'id', keepCodeField: false },
    { field: 'subServiceId', from: 'subServiceType', model: 'MST_OPS_Sub_Service', lookup: 'name', target: 'id', keepCodeField: false }
  ],

  proceedFields: ['name'],


  validateRows: (rows, context, prisma) => validateServiceNetworkBusinessRows(rows, context, prisma)
};

const bookingConfig = {
    componentName: 'Booking Request',
    table: 'OM_BR_Header',
    columns: [
        { header: 'Customer Ref#', key: 'customerPRRef', width: 30, type: 'string', sampleValue: 'REF-2025-001' },
        { header: 'Booking Request Date', key: 'brDateTime', width: 30, type: 'DateTime', sampleValue: '30-Jul-2026', required: true },
        { header: 'Customer Name', key: 'customerName', width: 30, type: 'string', sampleValue: 'Apex Freight Solutions Pvt. Ltd. (CUST010)', required: true },
        { header: 'Billing Party', key: 'billingParty', width: 30, type: 'string', sampleValue: 'Satyam (BP003)' },
        { header: 'Consignor', key: 'consignorName', width: 20, type: 'string', sampleValue: 'Apex Freight Solutions Pvt. Ltd. - Gurgaon - 122001 (SHIP071)', required: true },
        { header: 'Consignee', key: 'consigneeName', width: 25, type: 'string', sampleValue: 'Apex Freight Solutions Pvt. Ltd. - Gorakhpur - 273001 (SHIP072)', required: true },
        { header: 'Load Weight UOM', key: 'loadWeightUom', width: 20, type: 'string', sampleValue: 'KG' },
        { header: 'Load Weight', key: 'loadWeight', width: 20, type: 'float', sampleValue: 600.0 },
        { header: 'Service', key: 'transportServiceType', width: 15, type: 'string', sampleValue: 'HHOG-Relocation (SRV005)', required: true },
        { header: "Transport Sub Service", key: "transportSubService", width: 15, type: "string", sampleValue: 'HHOG-PK-TP-UPK (ITEM002)', required: true, lov: true },
        { header: 'Vehicle Type', key: 'vehicleType', width: 20, type: 'string', sampleValue: '32 FT SXL', },
        { header: 'Risk Cover', key: 'riskCover', width: 15, type: 'string', sampleValue: 'Carrier', required: true },
        { header: 'Risk cover amount', key: 'riskCoverAmount', width: 15, type: 'float', sampleValue: 6776.0 },
        { header: 'Remarks', key: 'remarks', width: 15, type: 'string', sampleValue: 'ok' },
        { header: 'PickUp Date', key: 'pickupDateTime', width: 15, type: 'DateTime', sampleValue: '30-Jul-2026', required: true },
        { header: 'RDD (Requested Delivery Date)', key: 'rdd', width: 15, type: 'DateTime', sampleValue: '01-Aug-2026', required: true },
        { header: 'Drop By Consignor', key: 'dropByConsignor', width: 15, type: 'Boolean', sampleValue: false },
        { header: 'Consignee Pickup', key: 'pickupByConsignee', width: 15, type: 'Boolean', sampleValue: false },

    ],
    proceedFields: ['customerId', 'customerCode', 'consignorId', 'consignorCode', 'consigneeId', 'consigneeCode',
        'customerContractId', 'brStatusId', 'serviceNetworkId', 'bookingNo', 'billingPartyId', 'consignorAddress',
        'consigneeAddress', 'servingBranchId', 'deliveryBranchId', 'bookingBranchId', 'edd', 'gcNumber', 'isGCGenerated', 'source',
        'vehicleTypeId', 'consignorMobile', 'consignorEmail', 'consigneeMobile', 'consigneeEmail'],
    mappings: [
        { field: "transportServiceTypeId", from: "transportServiceType", model: "MST_OPS_Service", lookup: "nameCode", target: "id", keepCodeField: false },
        { field: "subServiceId", from: "transportSubService", model: "MST_OPS_Sub_Service", lookup: "name", target: "id", keepCodeField: false },
        { field: "riskCoverId", from: "riskCover", model: "MST_GBL_GeneralCode", lookup: "codeValue", target: "id", keepCodeField: false },
        { field: "vehicleTypeId", from: "vehicleType", model: "MST_FLT_Vehicle_Type", lookup: "vehicleType", target: "id", keepCodeField: false },
    ],
    nested: {
        enabled: true,
        hasDeleted: false,
        childTable: "OM_BR_Transport_SubService",
        groupBy: ["bookingNo"],
        parentWhere: ["bookingNo"],
        parentRefField: "bookingRequestId",

        buildParent: (rowData, tempRecord, companyId) => ({
            servingBranchId: rowData.servingBranchId ?? null,
            edd: rowData.edd ? new Date(rowData.edd) : null,
            gcNumber: rowData.gcNumber ?? null,
            isGCGenerated: rowData.isGCGenerated ?? false,
            bookingNo: rowData.bookingNo,
            customerPRRef: rowData.customerPRRef || null,
            brDateTime: rowData.brDateTime ? new Date(rowData.brDateTime) : new Date(),
            customerId: rowData.customerId,
            customerName: rowData.customerName,
            customerCode: rowData.customerCode,
            billingPartyId: rowData.billingPartyId ?? null,
            transportServiceTypeId: rowData.transportServiceTypeId,
            vehicleTypeId: rowData.vehicleTypeId ?? null,
            consignorId: rowData.consignorId,
            consignorName: rowData.consignorName,
            consignorCode: rowData.consignorCode || null,
            consignorAddress: rowData.consignorAddress ?? null,
            consignorMobile: rowData.consignorMobile || null,
            consignorEmail: rowData.consignorEmail || null,
            consigneeId: rowData.consigneeId,
            consigneeName: rowData.consigneeName,
            consigneeCode: rowData.consigneeCode || null,
            consigneeAddress: rowData.consigneeAddress ?? null,
            consigneeMobile: rowData.consigneeMobile || null,
            consigneeEmail: rowData.consigneeEmail || null,
            loadWeight: rowData.loadWeight != null ? Number(rowData.loadWeight) : null,
            loadWeightUom: rowData.loadWeightUom ?? null,
            riskCoverId: rowData.riskCoverId,
            riskCoverAmount: rowData.riskCoverAmount != null ? Number(rowData.riskCoverAmount) : null,
            remarks: rowData.remarks ?? null,
            pickupDateTime: rowData.pickupDateTime ? new Date(rowData.pickupDateTime) : new Date(),
            rdd: rowData.rdd ? new Date(rowData.rdd) : new Date(),
            bookingBranchId: rowData.bookingBranchId ?? null,
            deliveryBranchId: rowData.deliveryBranchId ?? null,
            dropByConsignor: rowData.dropByConsignor ?? false,
            pickupByConsignee: rowData.pickupByConsignee ?? false,
            isHazordous: rowData.isHazordous === true || String(rowData.isHazordous).toLowerCase() === 'true',
            totalPackages: rowData.totalPackages != null ? Number(rowData.totalPackages) : null,
            totalWeight: rowData.totalWeight != null ? Number(rowData.totalWeight) : null,
            totalVolume: rowData.totalVolume != null ? Number(rowData.totalVolume) : null,
            totalDistance: rowData.totalDistance != null ? Number(rowData.totalDistance) : null,
            freightCharge: rowData.freightCharge != null ? Number(rowData.freightCharge) : null,
            TotalAmount: rowData.TotalAmount != null ? Number(rowData.TotalAmount) : null,
            serviceNetworkId: rowData.serviceNetworkId,
            brStatusId: rowData.brStatusId,
            customerContractId: rowData.customerContractId ?? null,
            source: rowData.source || 'BULKUPLOAD',
            clientId: tempRecord.bulkUpload?.clientId,
            companyId,
            createdBy: tempRecord.bulkUpload?.createdBy,
            createdById: tempRecord.bulkUpload?.createdById,
            createdByRole: tempRecord.bulkUpload?.createdByRole || 'Admin',
        }),

        buildChild: (rowData) => {
            if (!rowData.subServiceId) return null;
            return { subServiceId: rowData.subServiceId };
        },
        childUniqueKey: (row) => row.subServiceId
    },
    validateRows: (rows, context, prisma) => validateBookingBusinessRows(rows, context, prisma)
};

const workItemAgainstJobSheetConfig = {
    componentName: 'Work Item History',
    table: 'FLT_WorkItem_Against_Jobsheet',
    columns: [
        { header: 'Branch Code',      key: 'branchCode',     width: 20, type: 'string', sampleValue: 'CWK', required: false },
        { header: 'Jobsheet No',      key: 'jobSheetNumber', width: 25, type: 'string', sampleValue: 'JOBCWK252600906', required: false },
        { header: 'Work Item Name',  key: 'workItemName',   width: 25, type: 'string', sampleValue: 'Engine Oil Filter', required: true },
        { header: 'Vehicle Number',  key: 'vehicleNumber',  width: 20, type: 'string', sampleValue: 'HR55AB8231' },
        { header: 'Workshop Type',   key: 'workShopType',   width: 20, type: 'string', sampleValue: 'Inhouse', required: true },
        { header: 'Workshop Vendor', key: 'workShopVendor', width: 25, type: 'string', sampleValue: 'Vendor ABC' },
        { header: 'Km Reading',      key: 'kmReading',      width: 15, type: 'float',  sampleValue: 12000.5 },
        { header: 'Current Date',    key: 'currentDate',    width: 20, type: 'DateTime', sampleValue: '2026-09-01' },
        { header: 'Next Service Km', key: 'nextServiceKm',  width: 20, type: 'float',  sampleValue: 15000 },
        { header: 'Remarks',         key: 'remarks',        width: 30, type: 'string', sampleValue: 'Regular service completed' },
    ],
    mappings: [
        { field: 'workItemId', from: 'workItemName',   model: 'MST_INV_Item',        lookup: 'itemName',       target: 'id', keepCodeField: false },
        { field: 'vehicleId',  from: 'vehicleNumber',  model: 'MST_FLT_Vehicle',     lookup: 'vehicleNumber',  target: 'id', keepCodeField: true },
        { field: 'jobSheetId', from: 'jobSheetNumber', model: 'FLT_JobSheet_Header', lookup: 'jobSheetNumber', target: 'id', keepCodeField: true, optionalLookup: true },
        { field: 'locationId', from: 'branchCode',     model: 'MST_ADM_Branch',      lookup: 'branchCode',     target: 'id', keepCodeField: false, optionalLookup: true },
    ],
    ignoredFields: ['createdBy', 'createdById', 'createdByRole', 'clientId', 'companyId'],
    validateRows: (rows, context, prisma) => validateWorkItemAgainstJobSheetBusinessRows(rows, context, prisma),
};

const facilityTypeConfig = {
    // tempComponentName = 'facilityType',
    table : 'MST_ADM_GEO_City_ClientWise',
     columns: [
        {header: 'City Code',      key: 'cityCode',      width: 25,type: 'string', required:true, lov: true},
        {header: 'Sales Office',   key: 'salesOffice',   width: 25,type: 'string', required:true, lov: true},
        {header: 'Pickup Branch',  key: 'pickupBranch',  width: 25,type: 'string', required:true, lov: true},
        {header: 'Delivery Branch',key: 'deliveryBranch',width: 25,type: 'string', required:true, lov: true},
        {header: 'HUB',            key: 'hub',           width: 20,type: 'string', required:true, lov: true}
    ],
    mappings: [
        {field: 'cityId',          from: 'cityCode',      model: 'MST_ADM_GEO_City',lookup: 'cityCode',  target: 'id',keepCodeField: true},
        {field: 'salesOfficeId',   from: 'salesOffice',   model: 'MST_ADM_Branch',  lookup: 'branchName',target: 'id',keepCodeField: false},
        {field: 'pickupBranchId',  from: 'pickupBranch',  model: 'MST_ADM_Branch',  lookup: 'branchName',target: 'id',keepCodeField: false},
        {field: 'deliveryBranchId',from: 'deliveryBranch',model: 'MST_ADM_Branch',  lookup: 'branchName',target: 'id',keepCodeField: false},
        {field: 'hubId',           from: 'hub',           model: 'MST_ADM_Branch',  lookup: 'branchName',target: 'id',keepCodeField: false}
    ]
};

const onHandStockColumns = [
    { header: 'Lot Ref', key: 'lotRef', width: 15, type: 'string', required: true, sampleValue: 'L-1' },
    { header: 'Item Name', key: 'itemName', width: 25, type: 'string', required: true, sampleValue: 'Brake Pad (ITEM882)' },
    { header: 'Branch Name', key: 'branchName', width: 25, type: 'string', required: true, sampleValue: 'Delhi Central' },
    { header: 'Store Name', key: 'storeName', width: 20, type: 'string', required: false, sampleValue: 'Main Store' },
    { header: 'Inventory Status', key: 'inventoryStatus', width: 20, type: 'string', required: true, sampleValue: 'Available', lov: true },
    { header: 'Stock Status', key: 'stockStatus', width: 20, type: 'string', required: true, sampleValue: 'New', lov: true },
    { header: 'Lot No', key: 'lotNo', width: 25, type: 'string', required: true, sampleValue: 'LOT-2026-A1' },
    { header: 'Quantity', key: 'quantity', width: 15, type: 'float', required: true, sampleValue: 2 },
    { header: 'Unit Rate', key: 'unitRate', width: 15, type: 'float', required: true, sampleValue: 4500 },
    { header: 'UOM', key: 'uom', width: 15, type: 'string', required: false, sampleValue: 'NOS' },
];

const onHandStockMappings = [
    { field: 'itemId', from: 'itemName', model: 'MST_INV_Item', lookup: 'itemName', target: 'id', keepCodeField: true },
    { field: 'locationId', from: 'branchName', model: 'MST_ADM_Branch', lookup: 'branchName', target: 'id', keepCodeField: false },
    { field: 'storeId', from: 'storeName', model: 'MST_INV_Store', lookup: 'storeName', target: 'id', keepCodeField: false, hasDeleted: false },
    { field: 'inventoryStatusId', from: 'inventoryStatus', model: 'MST_GBL_Inventory_Status', lookup: 'status', target: 'id', keepCodeField: false },
    { field: 'stockStatusId', from: 'stockStatus', model: 'MST_GBL_Stock_Status', lookup: 'status', target: 'id', keepCodeField: false },
];

const onHandSerialColumns = [
    { header: 'Lot Ref', key: 'lotRef', width: 15, type: 'string', required: true, sampleValue: 'L-1' },
    { header: 'Serial No', key: 'serialNo', width: 25, type: 'string', required: true, sampleValue: 'TYRE-SN-001' },
];

const onHandInventoryConfig = {
    componentName: 'OnHand Inventory Details',
    table: 'INV_OnHand_Header',
    isMultiSheet: true,
    validateMultiSheet: (tempRecord, cfg, context, prisma, helpers) =>
        validateMultiSheetOnHandInventory(tempRecord, cfg, context, prisma, helpers),
    processMultiSheet: (tempRecord, companyId, helpers) =>
        processMultiSheetOnHandInventory(tempRecord, companyId, helpers),
    buildVerifyMessage: (rawData) => {
        const stocks = (rawData?.stocks || []).length;
        const serials = (rawData?.serials || []).length;
        return `${stocks} stock rows and ${serials} serials verified successfully. Proceed to validate.`;
    },
    sheets: {
        stockSheet: {
            dataKey: 'stocks',
            sheetName: 'OnHand_Stock',
            columns: onHandStockColumns,
            mappings: onHandStockMappings,
            sampleRows: [
                { lotRef: 'L-1', itemName: 'Brake Pad (ITEM882)', branchName: 'Delhi Central', storeName: 'Main Store', inventoryStatus: 'New', stockStatus: 'Available', lotNo: 'LOT-2026-A1', quantity: 2, unitRate: 4500, uom: 'NOS' },
                { lotRef: 'L-2', itemName: 'Brake Pad (ITEM882)', branchName: 'Delhi Central', storeName: 'Main Store', inventoryStatus: 'New', stockStatus: 'Available', lotNo: 'LOT-2026-A2', quantity: 3, unitRate: 4600, uom: 'NOS' },
                { lotRef: 'L-3', itemName: 'Engine Oil (ITEM103)', branchName: 'Delhi Central', storeName: 'Main Store', inventoryStatus: 'New', stockStatus: 'Available', lotNo: 'LOT-OIL-01', quantity: 50, unitRate: 250, uom: 'LTR' }
            ]
        },
        serialSheet: {
            dataKey: 'serials',
            sheetName: 'OnHand_Serial',
            columns: onHandSerialColumns,
            sampleRows: [
                { lotRef: 'L-1', serialNo: 'TYRE-SN-001' },
                { lotRef: 'L-1', serialNo: 'TYRE-SN-002' },
                { lotRef: 'L-2', serialNo: 'TYRE-SN-003' },
                { lotRef: 'L-2', serialNo: 'TYRE-SN-004' },
                { lotRef: 'L-2', serialNo: 'TYRE-SN-005' }
            ]
        }
    },
    instructions: [
        { scenario: 'Sheet 1: OnHand_Stock', guideline: 'Contains item, branch, store, status, and lot batch details in one sheet. Each row defines a lot batch with a unique Lot Ref (e.g. L-1). Multiple lots with the same item, branch, store, and statuses are automatically grouped under one header with total stock quantity equal to the sum of lot quantities.' },
        { scenario: 'Sheet 2: OnHand_Serial', guideline: 'For serial-tracked items, list serial numbers linked to Lot Ref. Number of serials must equal Lot quantity. Leave blank for non-serial items.' }
    ]
};

module.exports = {
    resolveByComponentName
};