const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const rfqService = require("./rfq.service");
const {
    validateRfqPayload,
    validateSendVendorPayload,
    validateVendorShowInterestPayload,
} = require("./rfq.validator");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     RFQ:
 *       type: object
 *       required:
 *         - rfqNumber
 *         - rfqDate
 *         - rfqResponse
 *         - departmentId
 *         - itemGroupId
 *         - deliveryLocationId
 *       properties:
 *         rfqNumber:
 *           type: string
 *           example: "6537"
 *         rfqDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         rfqResponse:
 *           type: string
 *           example: "John Doe"
 *         departmentId:
 *           type: string
 *           example: "7a720162-9d75-4444-97ff-c150af7c9a5d"
 *         itemGroupId:
 *           type: string
 *           example: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *         deliveryLocationId:
 *           type: string
 *           example: "cd8b5f0c-172f-4346-a761-e2501418b9ff"
 *         rfqContactName:
 *           type: string
 *           example: "John Doe"
 *         rfqContactEmail:
 *           type: string
 *           example: "john.doe@example.com"
 *         rfqContactPhone:
 *           type: string
 *           example: "+91-9876543210"
 *         rfqItem:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RFQItem'
 *         rfqSupplier:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RFQSupplier'
 *
 *     RFQItem:
 *       type: object
 *       required:
 *         - itemCode
 *         - itemId
 *         - itemDescription
 *         - uom
 *         - specifications
 *         - expectedDeliveryDate
 *         - quantity
 *         - remarks
 *       properties:
 *         itemCode:
 *           type: string
 *           example: "ITEM001"
 *         itemId:
 *           type: string
 *           example: "03cdfe57-e016-499f-83ea-d82040341077"
 *         itemDescription:
 *           type: string
 *           example: "TrackMate"
 *         uom:
 *           type: string
 *           example: "AC"
 *         specifications:
 *           type: string
 *           example: "TrackMate"
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         quantity:
 *           type: integer
 *           example: 100
 *         remarks:
 *           type: string
 *           example: "TrackMate"
 *
 *     RFQSupplier:
 *       type: object
 *       required:
 *         - vendorId
 *         - vendorCode
 *         - vendorName
 *         - vendorAddress
 *         - rfqSupplierName
 *         - rfqSupplierPhone
 *         - rfqSupplierEmail
 *         - statusId
 *       properties:
 *         vendorId:
 *           type: string
 *           example: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         vendorCode:
 *           type: string
 *           example: "VEND-001"
 *         vendorName:
 *           type: string
 *           example: "Shankar Logistics"
 *         vendorAddress:
 *           type: string
 *           example: "456, Business Park"
 *         rfqSupplierName:
 *           type: string
 *           example: "John Doe"
 *         rfqSupplierPhone:
 *           type: string
 *           example: "+91-9876543210"
 *         rfqSupplierEmail:
 *           type: string
 *           example: "john.doe@example.com"
 *         statusId:
 *           type: string
 *           example: "996aadc4-5a51-422d-952b-8cc794701585"
 *
 *     RFQCreate:
 *       type: object
 *       required:
 *         - rfqNumber
 *         - rfqDate
 *         - rfqResponse
 *         - departmentId
 *         - itemGroupId
 *         - deliveryLocationId
 *       properties:
 *         rfqNumber:
 *           type: string
 *         rfqDate:
 *           type: string
 *           format: date-time
 *         rfqResponse:
 *           type: string
 *         departmentId:
 *           type: string
 *         itemGroupId:
 *           type: string
 *         deliveryLocationId:
 *           type: string
 *         rfqContactName:
 *           type: string
 *         rfqContactEmail:
 *           type: string
 *         rfqContactPhone:
 *           type: string
 *         rfqItem:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RFQItem'
 *         rfqSupplier:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RFQSupplier'
 *       example:
 *         rfqNumber: "6537"
 *         rfqDate: "2025-09-01T15:30:00.000Z"
 *         rfqResponse: "John Doe"
 *         departmentId: "7a720162-9d75-4444-97ff-c150af7c9a5d"
 *         itemGroupId: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *         deliveryLocationId: "cd8b5f0c-172f-4346-a761-e2501418b9ff"
 *         rfqContactName: "John Doe"
 *         rfqContactEmail: "john.doe@example.com"
 *         rfqContactPhone: "+91-9876543210"
 *         rfqItem:
 *           - itemCode: "ITEM001"
 *             itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemDescription: "TrackMate"
 *             uom: "AC"
 *             specifications: "TrackMate"
 *             expectedDeliveryDate: "2025-09-01T15:30:00.000Z"
 *             quantity: 100
 *             remarks: "TrackMate"
 *         rfqSupplier:
 *           - vendorId: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *             vendorCode: "VEND-001"
 *             vendorName: "Shankar Logistics"
 *             vendorAddress: "456, Business Park"
 *             rfqSupplierName: "John Doe"
 *             rfqSupplierPhone: "+91-9876543210"
 *             rfqSupplierEmail: "john.doe@example.com"
 *             statusId: "996aadc4-5a51-422d-952b-8cc794701585"
 *
 *     VendorShowInterest:
 *       type: object
 *       required:
 *         - vendorId
 *       properties:
 *         vendorId:
 *           type: string
 *           example: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         remark:
 *           type: string
 *           example: "Interested and submitting rates"
 *         responseParty:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               itemId:
 *                 type: string
 *                 example: "03cdfe57-e016-499f-83ea-d82040341077"
 *               price:
 *                 type: number
 *                 example: 1250.5
 *               uom:
 *                 type: string
 *                 example: "PCS"
 *               remarks:
 *                 type: string
 *                 example: "Delivery within 10 days"
 *
 *     RFQUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/RFQCreate'
 */

/**
 * @swagger
 * tags:
 *   name: RFQ
 *   description: RFQ management APIs
 */

/**
 * @swagger
 * paths:
 *   /rfq/search-rfq:
 *     post:
 *       summary: Get all RFQs
 *       tags: [RFQ]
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2025-09-01T15:30:00.000Z", "2025-09-01T15:30:00.000Z"]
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
 *           description: List of all RFQs
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/RFQ'
 *
 *   /rfq/details-rfq/{id}:
 *     post:
 *       summary: Get RFQ by ID
 *       tags: [RFQ]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: RFQ details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/RFQ'
 *
 *   /rfq/add-rfq:
 *     post:
 *       summary: Add a new RFQ
 *       tags: [RFQ]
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
 *               $ref: '#/components/schemas/RFQCreate'
 *       responses:
 *         201:
 *           description: RFQ created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/RFQ'
 *
 *   /rfq/update-rfq/{id}:
 *     put:
 *       summary: Update an existing RFQ
 *       tags: [RFQ]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ ID to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RFQUpdate'
 *       responses:
 *         200:
 *           description: RFQ updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/RFQ'
 *
 *   /rfq/delete-rfq/{id}:
 *     delete:
 *       summary: Delete an RFQ
 *       tags: [RFQ]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ ID to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: RFQ deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/RFQ'
 *
 *   /rfq/sendVendor/{id}:
 *     put:
 *       summary: Send RFQ to selected vendors
 *       tags: [RFQ]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ ID to send
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 vendorIds:
 *                   type: array
 *                   items:
 *                     type: string
 *                   example: ["vendor-id-1", "vendor-id-2"]
 *       responses:
 *         200:
 *           description: RFQ sent successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/RFQ'
 *
 *   /rfq/VendorShowInterest/{id}:
 *     put:
 *       summary: Vendor shows interest and submits item-wise response
 *       tags: [RFQ]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: RFQ ID for which vendor shows interest
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorShowInterest'
 *       responses:
 *         200:
 *           description: Vendor interest and response recorded successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: "Vendor interest and response recorded successfully"
 *                   data:
 *                     type: object
 *                     properties:
 *                       rfqId:
 *                         type: string
 *                         example: "rfq-uuid-123"
 *                       vendorId:
 *                         type: string
 *                         example: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *                       supplier:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: string
 *                             example: "supplier-uuid-001"
 *                           interested:
 *                             type: boolean
 *                             example: true
 *                           remark:
 *                             type: string
 *                             example: "Interested and submitting rates"
 *                           statusId:
 *                             type: string
 *                             example: "responded-status-uuid"
 */

const {fetchById , deleteData , fetchAllData} = require("../../../../shared/helpers/masterCreator")({table: 'PRC_RFQ_Header'})
const { printRfq } = require('./rfq.print');

router.all("*" , authService.validate);

router.post("/add-rfq" , requestHandler(async (req) => {
    const {body} = req;
    validateRfqPayload(body);
    req.body.companyId = req.headers['company'];
    req.body.branchId = req.headers['branch'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return rfqService.addRfq(body)
}));

router.post('/search-rfq',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.put('/update-rfq/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    validateRfqPayload(body);
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    req.body.branchId = req.headers['branch'];
    return rfqService.updateRfq(body,id)
}));

router.post('/details-rfq/:id',  (req, res, next) => {
    if (req.body.print === true) return requestHandler(printRfq)(req, res, next);
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-rfq/:id?', requestHandler(deleteData));

router.put('/sendVendor/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    validateSendVendorPayload(body);
    return rfqService.sendVendorRfq(body, id);
}));

router.put('/VendorShowInterest/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    validateVendorShowInterestPayload(body);
    body.createdBy = req.user.name;
    body.createdById = req.user.id;
    return rfqService.updateVendorResponse(body, id);
}));


module.exports = router;
