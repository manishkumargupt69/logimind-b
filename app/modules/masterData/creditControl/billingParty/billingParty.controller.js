const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CC_BillingParty'})

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ensureRecordExists = async ({ model, where, message, select = { id: true } }) => {
    const record = await prisma[model].findFirst({ where, select });
    if (!record) {
        throw AppError.badRequest(message);
    }
    return record;
};

const buildGeoAccessWhere = (req, extraWhere = {}) => ({
    ...extraWhere,
    deleted: false,
    OR: [
        { clientId: 1000 },
        ...(req.user?.clientId ? [{ clientId: req.user.clientId }] : []),
    ],
});

const normalizeBillingPartyPayload = async (req) => {
    req.body.companyId = req.headers['company'];
    const companyId = req.body.companyId;

    if (!companyId) {
        throw AppError.badRequest('companyId is required');
    }

    const countryId = req.body.countryId;
    const stateId = req.body.stateId;
    const cityId = req.body.cityId;
    const postalCodeId = req.body.postalCodeId;
    const billingBranchId = req.body.billingBranchId;

    if (!countryId) throw AppError.badRequest('countryId is required');
    if (!stateId) throw AppError.badRequest('stateId is required');
    if (!cityId) throw AppError.badRequest('cityId is required');
    if (!postalCodeId) throw AppError.badRequest('postalCodeId is required');
    if (!billingBranchId) throw AppError.badRequest('billingBranchId is required');

    await ensureRecordExists({
        model: 'MST_ADM_Company',
        where: {
            id: companyId,
            ...(req.user?.clientId ? { clientId: req.user.clientId } : {}),
        },
        message: 'Valid companyId is required',
    });

    await ensureRecordExists({
        model: 'MST_ADM_GEO_Country',
        where: buildGeoAccessWhere(req, {
            id: countryId,
        }),
        message: 'Valid countryId is required',
    });

    await ensureRecordExists({
        model: 'MST_ADM_GEO_State',
        where: buildGeoAccessWhere(req, {
            id: stateId,
            countryId,
        }),
        message: 'Valid stateId is required',
    });

    await ensureRecordExists({
        model: 'MST_ADM_GEO_City',
        where: buildGeoAccessWhere(req, {
            id: cityId,
            stateId,
            countryId,
        }),
        message: 'Valid cityId is required',
    });

    await ensureRecordExists({
        model: 'MST_OPS_GEO_PostalCode_Area',
        where: { id: postalCodeId },
        message: 'Valid postalCodeId is required',
    });

    await ensureRecordExists({
        model: 'MST_ADM_Branch',
        where: {
            id: billingBranchId,
            companyId,
            ...(req.user?.clientId ? { clientId: req.user.clientId } : {}),
        },
        message: 'Valid billingBranchId is required',
    });

    const customerId = req.body.customerId;
    const customerCode = req.body.customerCode;

    if (!customerId && !customerCode) {
        throw AppError.badRequest('customerId is required');
    }

    const customer = await prisma.MST_CC_Customer.findFirst({
        where: {
            ...(customerId ? { id: customerId } : {}),
            ...(!customerId && customerCode
                ? (UUID_REGEX.test(String(customerCode))
                    ? { id: customerCode }
                    : { code: customerCode })
                : {}),
            ...(req.user?.clientId ? { clientId: req.user.clientId } : {}),
            ...(req.headers['company'] ? { companyId: req.headers['company'] } : {}),
            deleted: false,
        },
        select: {
            id: true,
            code: true,
        }
    });

    if (!customer) {
        throw AppError.badRequest('Valid customerId or customerCode is required');
    }

    req.body.customerId = customer.id;
    req.body.customerCode = customer.code;
};

/**
 * @swagger
 * components:
 *   schemas:
 *     BillingParty:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         customerCode:
 *           type: string
 *         customerCategory:
 *           type: string
 *         customerId:
 *           type: string
 *           format: uuid
 *         cin:
 *           type: string
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         cityId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         postalCodeId:
 *           type: string
 *           format: uuid
 *         countryId:
 *           type: string
 *           format: uuid
 *         billingBranchId:
 *           type: string
 *           format: uuid
 *         contactPerson:
 *           type: string
 *         role:
 *           type: string
 *         contactEmail:
 *           type: string
 *         contactPhone:
 *           type: string
 *         gstRegistered:
 *           type: boolean
 *         gstRate:
 *           type: number
 *           format: float
 *         gstNumber:
 *           type: string
 *         stateCode:
 *           type: string
 *         tinNumber:
 *           type: string
 *         panNumber:
 *           type: string
 *         customerAccountLedger:
 *           type: string
 *         billingPartyWithhold:
 *           type: boolean
 *         billSeries:
 *           type: string
 *         billFormat:
 *           type: string
 *         creditNoteSeries:
 *           type: string
 *         debitNoteSeries:
 *           type: string
 *         crdrFormat:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *           nullable: true
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         name: "Ashish Logistics Pvt Ltd"
 *         customerCode: "CUST001"
 *         customerCategory: "Corporate"
 *         customerId: "dd9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         cin: "U12345MH2020PTC123456"
 *         address1: "123, Industrial Area"
 *         address2: "Near Logistic Hub"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         countryId: "b7b7b7f0-09a0-4f0c-a005-8e0315a072c9"
 *         billingBranchId: "5cbf4b3b-d1e6-43fb-8bf7-dd4882f99cdc"
 *         contactPerson: "Rahul Sharma"
 *         role: "Manager"
 *         contactEmail: "rahul.sharma@example.com"
 *         contactPhone: "+91-9876543210"
 *         gstRegistered: true
 *         gstRate: 18.0
 *         gstNumber: "27AAEPM1234C1Z5"
 *         stateCode: "27"
 *         tinNumber: "27234567890"
 *         panNumber: "AAEPM1234C"
 *         customerAccountLedger: "Ledger-ASHISH-001"
 *         billingPartyWithhold: false
 *         billSeries: "BILL-2025"
 *         billFormat: "PDF"
 *         creditNoteSeries: "CRN-2025"
 *         debitNoteSeries: "DBN-2025"
 *         crdrFormat: "Standard"
 *
 *     BillingPartyCreate:
 *       type: object
 *       required:
 *         - name
 *         - customerCategory
 *         - customerId
 *         - billingBranchId
 *         - countryId
 *         - stateId
 *         - cityId
 *         - postalCodeId
 *         - contactPerson
 *         - role
 *         - contactEmail
 *         - contactPhone
 *       properties:
 *         name:
 *           type: string
 *         customerCode:
 *           type: string
 *         customerCategory:
 *           type: string
 *         customerId:
 *           type: string
 *         cin:
 *           type: string
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         cityId:
 *           type: string
 *         stateId:
 *           type: string
 *         postalCodeId:
 *           type: string
 *         countryId:
 *           type: string
 *         billingBranchId:
 *           type: string
 *         contactPerson:
 *           type: string
 *         role:
 *           type: string
 *         contactEmail:
 *           type: string
 *         contactPhone:
 *           type: string
 *         gstRegistered:
 *           type: boolean
 *         gstRate:
 *           type: number
 *           format: float
 *         gstNumber:
 *           type: string
 *         stateCode:
 *           type: string
 *         tinNumber:
 *           type: string
 *         panNumber:
 *           type: string
 *         customerAccountLedger:
 *           type: string
 *         billingPartyWithhold:
 *           type: boolean
 *         billSeries:
 *           type: string
 *         billFormat:
 *           type: string
 *         creditNoteSeries:
 *           type: string
 *         debitNoteSeries:
 *           type: string
 *         crdrFormat:
 *           type: string
 *       description: companyId is taken from the `company` request header. You may send either `customerId` or `customerCode`; backend will normalize both.
 *       example:
 *         name: "Ashish Logistics Pvt Ltd"
 *         customerCode: "CUST001"
 *         customerCategory: "Corporate"
 *         customerId: "dd9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         cin: "U12345MH2020PTC123456"
 *         address1: "123, Industrial Area"
 *         address2: "Near Logistic Hub"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         countryId: "b7b7b7f0-09a0-4f0c-a005-8e0315a072c9"
 *         billingBranchId: "5cbf4b3b-d1e6-43fb-8bf7-dd4882f99cdc"
 *         contactPerson: "Rahul Sharma"
 *         role: "Manager"
 *         contactEmail: "rahul.sharma@example.com"
 *         contactPhone: "+91-9876543210"
 *         gstRegistered: true
 *         gstRate: 18.0
 *         gstNumber: "27AAEPM1234C1Z5"
 *         stateCode: "27"
 *         tinNumber: "27234567890"
 *         panNumber: "AAEPM1234C"
 *         customerAccountLedger: "Ledger-ASHISH-001"
 *         billingPartyWithhold: false
 *         billSeries: "BILL-2025"
 *         billFormat: "PDF"
 *         creditNoteSeries: "CRN-2025"
 *         debitNoteSeries: "DBN-2025"
 *         crdrFormat: "Standard"
 *
 *     BillingPartyUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/BillingPartyCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Billing Party
 *     description: Billing Party management APIs
 */

/**
 * @swagger
 * paths:
 *   /billingParty/search-billingParty:
 *     post:
 *       summary: Get all billing parties
 *       tags: [Billing Party]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     name: "Ashish Logistics Pvt Ltd"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     gstRegistered: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     customer: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of billing parties
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/BillingParty'
 *         401:
 *           description: Unauthorized
 *
 *   /billingParty/details-billingParty/{id}:
 *     post:
 *       summary: Get billing party by ID
 *       tags: [Billing Party]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Billing Party ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     customer: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: Billing Party details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/BillingParty'
 *         401:
 *           description: Unauthorized
 *
 *   /billingParty/add-billingParty:
 *     post:
 *       summary: Add a new billing party
 *       tags: [Billing Party]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BillingPartyCreate'
 *       responses:
 *         201:
 *           description: Billing party created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/BillingParty'
 *         401:
 *           description: Unauthorized
 *
 *   /billingParty/update-billingParty/{id}:
 *     put:
 *       summary: Update billing party by ID
 *       tags: [Billing Party]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Billing Party ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BillingPartyUpdate'
 *       responses:
 *         200:
 *           description: Billing party updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/BillingParty'
 *         401:
 *           description: Unauthorized
 *
 *   /billingParty/delete-billingParty/{id}:
 *     delete:
 *       summary: Soft delete billing party by ID
 *       tags: [Billing Party]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Billing Party ID. Optional for single delete via path; for bulk delete send ids in request body.
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: Billing party deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Billing party deleted
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-billingParty' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});


router.post('/details-billingParty/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});


router.post('/add-billingParty', requestHandler(async (req, res, next) => {
   req.body.createdBy = req.user.name;
   req.body.createdById = req.user.id;
   req.body.createdByRole = req.user.role;
   req.body.clientId = req.user.clientId;
   req.body.companyId = req.headers['company'];
   return addData(req, res, next);
}));

router.put('/update-billingParty/:id',requestHandler(async (req, res, next) => {
    req.body.updateBy = req.user.name;
    req.body.updateAt = new Date();
    return updateData(req, res, next);
}));

router.delete('/delete-billingParty/:id?',requestHandler(softDeleteData));

module.exports = router;
