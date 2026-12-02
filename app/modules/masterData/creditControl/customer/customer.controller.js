const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const customerService = require("./customer.service");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const { normalizeFilesMeta } = require("../../../../shared/files/fileAttachmentService");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const AppError = require('../../../../shared/errors/AppError');
const {
    validateAddCustomerPayload,
    validateUpdateCustomerPayload,
} = require("./customer.validator");

const {
    fetchById,
    softDeleteData,
    fetchAllData,
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CC_Customer'})


/**
 * @swagger
 * components:
 *   schemas:
 *     Customer:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         customerGroupId:
 *           type: string
 *           format: uuid
 *         cin:
 *           type: string
 *           nullable: true
 *         companyTypeId:
 *           type: string
 *           format: uuid
 *         status:
 *           type: string
 *           default: active
 *         categoryId:
 *           type: string
 *           format: uuid
 *         LOBId:
 *           type: string
 *           format: uuid
 *         grRequired:
 *           type: boolean
 *           default: false
 *         rateOnFirstGr:
 *           type: boolean
 *           default: false
 *         billingDateManual:
 *           type: boolean
 *           default: false
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *           nullable: true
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
 *         salesPersonId:
 *           type: string
 *           format: uuid
 *         accountManagerId:
 *           type: string
 *           format: uuid
 *         website:
 *           type: string
 *         blacklisted:
 *           type: boolean
 *           default: false
 *         gstRegistered:
 *           type: boolean
 *           default: false
 *         gstNo:
 *           type: string
 *           nullable: true
 *         gstStateCode:
 *           type: string
 *           nullable: true
 *         tinNumber:
 *           type: string
 *           nullable: true
 *         panNumber:
 *           type: string
 *           nullable: true
 *         creditLimit:
 *           type: number
 *           format: float
 *           nullable: true
 *         contacts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/CustomerContact'
 *
 *     CustomerContact:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         customerId:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         role:
 *           type: string
 *         email:
 *           type: string
 *         phone:
 *           type: string
 *
 *     CustomerCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *         - customerGroupId
 *         - companyTypeId
 *         - categoryId
 *         - LOBId
 *         - address1
 *         - cityId
 *         - stateId
 *         - postalCodeId
 *         - countryId
 *         - salesPersonId
 *         - accountManagerId
 *         - website
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         customerGroupId:
 *           type: string
 *         cin:
 *           type: string
 *         companyTypeId:
 *           type: string
 *         status:
 *           type: string
 *           default: active
 *         categoryId:
 *           type: string
 *         LOBId:
 *           type: string
 *         grRequired:
 *           type: boolean
 *         rateOnFirstGr:
 *           type: boolean
 *         billingDateManual:
 *           type: boolean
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
 *         salesPersonId:
 *           type: string
 *         accountManagerId:
 *           type: string
 *         website:
 *           type: string
 *         blacklisted:
 *           type: boolean
 *         gstRegistered:
 *           type: boolean
 *         gstNo:
 *           type: string
 *         gstStateCode:
 *           type: string
 *         tinNumber:
 *           type: string
 *         panNumber:
 *           type: string
 *         creditLimit:
 *           type: number
 *           format: float
 *         contacts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/CustomerContact'
 *       example:
 *         name: "ABC Logistics Pvt Ltd"
 *         code: "CUST-001"
 *         customerGroupId: "702be865-eef1-402f-8675-cdd09e2094d5"
 *         cin: "U12345MH2010PTC123456"
 *         companyTypeId: "48d4814b-bd81-44c2-947f-8655de318840"
 *         status: "active"
 *         categoryId: "db842544-1c2b-4e9d-a693-e10f2c13dc6d"
 *         LOBId: "3aa82527-4755-4e9e-a5d3-88ccd575267e"
 *         grRequired: true
 *         rateOnFirstGr: false
 *         billingDateManual: false
 *         address1: "123 Business Park"
 *         address2: "Andheri East"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         countryId: "b7b7b7f0-09a0-4f0c-a005-8e0315a072c9"
 *         salesPersonId: "76ffc4f9-6cbf-4a27-924a-0ff16bebeec7"
 *         accountManagerId: "76ffc4f9-6cbf-4a27-924a-0ff16bebeec7"
 *         website: "https://www.abclogistics.com"
 *         blacklisted: false
 *         gstRegistered: true
 *         gstNo: "27AAECA1234F1Z5"
 *         gstStateCode: "27"
 *         tinNumber: "27654321098"
 *         panNumber: "AAECA1234F"
 *         creditLimit: 500000.0
 *         contacts:
 *           - name: "Rahul Sharma"
 *             role: "Purchase Manager"
 *             email: "rahul.sharma@abc.com"
 *             phone: "+91-9876543210"
 *           - name: "Priya Mehta"
 *             role: "Accounts Executive"
 *             email: "priya.mehta@abc.com"
 *             phone: "+91-9876501234"
 *           - name: "Arjun Verma"
 *             role: "Logistics Head"
 *             email: "arjun.verma@abc.com"
 *             phone: "+91-9812312345"
 *
 *     CustomerUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         status:
 *           type: string
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         website:
 *           type: string
 *         blacklisted:
 *           type: boolean
 *         gstRegistered:
 *           type: boolean
 *         creditLimit:
 *           type: number
 *           format: float
 *         contacts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/CustomerContact'
 *       example:
 *         name: "ABC Logistics Pvt Ltd - Updated"
 *         code: "CUST-001"
 *         status: "inactive"
 *         address1: "456 New Corporate Park"
 *         address2: "Powai"
 *         website: "https://www.abclogistics-updated.com"
 *         blacklisted: true
 *         gstRegistered: false
 *         creditLimit: 750000.0
 *         contacts:
 *           - name: "Rahul Sharma"
 *             role: "Senior Purchase Manager"
 *             email: "rahul.sharma@abc.com"
 *             phone: "+91-9876543210"
 *
 *   responses:
 *     ValidationError:
 *       description: Validation error
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 example: error
 *               message:
 *                 type: string
 *                 example: "Validation failed: name is required"
 *
 *     NotFound:
 *       description: Resource not found
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 example: error
 *               message:
 *                 type: string
 *                 example: "Customer not found"
 */

/**
 * @swagger
 * tags:
 *   - name: Customer
 *     description: Customer management
 */

/**
 * @swagger
 * paths:
 *   /customer/search-customer:
 *     post:
 *       summary: Retrieve a list of customers
 *       tags: [Customer]
 *       security:
 *          - TokenAuth: []
 *          - CompanyHeader: []
 *          - RoleHeader: []
 *          - BranchHeader: []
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: A list of customers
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
 *                       $ref: '#/components/schemas/Customer'

 *   /customer/details-customer/{id}:
 *     post:
 *       summary: Retrieve a single customer by ID
 *       tags: [Customer]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: A single customer
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Customer'
 *         404:
 *           $ref: '#/components/responses/NotFound'

 *   /customer/add-customer:
 *     post:
 *       summary: Add a new customer
 *       tags: [Customer]
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified CustomerCreate object
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include a uniqueId matching the order of uploaded files.
 *                   example: '[{"uniqueId":"DOC001","documentType":"GST","documentNumber":"29ABCDE1234F1Z7","description":"GST Certificate"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Actual file uploads. Order must match filesMeta array.
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CustomerCreate'
 *       responses:
 *         201:
 *           description: Customer created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Customer'
 *         400:
 *           $ref: '#/components/responses/ValidationError'

 *   /customer/update-customer/{id}:
 *     put:
 *       summary: Update an existing customer
 *       tags: [Customer]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *           description: The customer ID
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified CustomerUpdate object
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include a uniqueId matching the order of uploaded files.
 *                   example: '[{"uniqueId":"DOC001","documentType":"GST","documentNumber":"29ABCDE1234F1Z7","description":"GST Certificate"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Actual file uploads. Order must match filesMeta array.
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CustomerUpdate'
 *       responses:
 *         200:
 *           description: Customer updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Customer'
 *         400:
 *           $ref: '#/components/responses/ValidationError'
 *         404:
 *           $ref: '#/components/responses/NotFound'

 *   /customer/delete-customer/{id}:
 *     delete:
 *       summary: Soft delete a customer
 *       tags: [Customer]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: false
 *           schema:
 *             type: string
 *           description: The customer ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Customer deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *         404:
 *           $ref: '#/components/responses/NotFound'
 */


function parseCustomerBody(req) {
    if (req.body?.data) {
        if (typeof req.body.data === "string") {
            try {
                return JSON.parse(req.body.data);
            } catch (err) {
                throw AppError.badRequest("data must be valid JSON");
            }
        }
        if (typeof req.body.data === "object" && !Array.isArray(req.body.data)) {
            return req.body.data;
        }
    }
    return req.body || {};
}

router.all('*',authService.validate);

router.post('/details-customer/:id' ,    (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    requestHandler(async (req) => {
        const { id } = req.params;
        const customer = await fetchById(req, id);
        if (!customer) {
            throw AppError.notFound('Customer not found');
        }
        if (customer.data && customer.data.data) {
            if (Array.isArray(customer.data.data.documents)) {
                customer.data.data.documents = await mapAttachmentsWithSignedUrl(customer.data.data.documents);
            }
        }
        return customer;
    })(req, res, next);
});

router.delete('/delete-customer/:id?',requestHandler(softDeleteData));

router.post('/search-customer', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/add-customer', uploadDocument.array("files"), requestHandler(async (req, res) => {
    const body = parseCustomerBody(req);
    validateAddCustomerPayload(body);
    const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
    body.companyId = req.headers['company'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return customerService.addCustomer(body, documentsMeta, req.files || []);
}));

router.put('/update-customer/:id', uploadDocument.array("files"), requestHandler(async (req, res) => {
    const {id} = req.params;
    const body = parseCustomerBody(req);
    validateUpdateCustomerPayload(body);
    const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.updateAt = new Date();
    body.updateBy = req.user.name || req.user.id;
    return customerService.updateCustomer(body, id, documentsMeta, req.files || []);
}));

module.exports = router;

