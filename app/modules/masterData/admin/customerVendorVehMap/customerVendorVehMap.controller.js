const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ADM_Customer_Vendor_VehicleMapping' });

/**
 * @swagger
 * components:
 *   schemas:
 *     CustomerVendorVehMap:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         organizationType:
 *           type: string
 *           enum: [CUSTOMER, VENDOR]
 *         customerId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vendorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vehicleTypeId:
 *           type: string
 *           format: uuid
 *         capacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         uom:
 *           type: string
 *           nullable: true
 *         userType:
 *           type: string
 *         userTypeCapacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         organizationType: "CUSTOMER"
 *         customerId: "c1234567-89ab-4cde-8f01-23456789abcd"
 *         vendorId: null
 *         vehicleTypeId: "v1234567-89ab-4cde-8f01-23456789abcd"
 *         capacity: 10.5
 *         uom: "kg"
 *         userType: "DRIVER"
 *         userTypeCapacity: 5.0
 *         clientId: 1
 *         createdBy: "admin"
 *         createdAt: "2026-02-12T10:00:00Z"
 *         createdById: "user-uuid"
 *         createdByRole: "Super Admin"
 *         updateBy: "admin"
 *         updateAt: "2026-02-12T12:00:00Z"
 *
 *     CustomerVendorVehMapCreate:
 *       type: object
 *       properties:
 *         organizationType:
 *           type: string
 *           enum: [CUSTOMER, VENDOR]
 *         customerId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vendorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vehicleTypeId:
 *           type: string
 *           format: uuid
 *         capacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         uom:
 *           type: string
 *           nullable: true
 *         userType:
 *           type: string
 *         userTypeCapacity:
 *           type: number
 *           format: float
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *       example:
 *         organizationType: "CUSTOMER"
 *         customerId: "c1234567-89ab-4cde-8f01-23456789abcd"
 *         vendorId: null
 *         vehicleTypeId: "v1234567-89ab-4cde-8f01-23456789abcd"
 *         capacity: 10.5
 *         uom: "kg"
 *         userType: "DRIVER"
 *         userTypeCapacity: 5.0
 *
 *     CustomerVendorVehMapUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/CustomerVendorVehMapCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: CustomerVendorVehMap
 *     description: Customer-Vendor-Vehicle Mapping management APIs
 */

/**
 * @swagger
 * paths:
 *   /customerVendorVehMap/search-customerVendorVehMap:
 *     post:
 *       summary: Get all Customer-Vendor-Vehicle mappings
 *       tags: [CustomerVendorVehMap]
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
 *                     organizationType: "CUSTOMER"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     organizationType: true
 *       responses:
 *         200:
 *           description: List of Customer-Vendor-Vehicle mappings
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
 *                       $ref: '#/components/schemas/CustomerVendorVehMap'
 *         401:
 *           description: Unauthorized
 *
 *   /customerVendorVehMap/details-customerVendorVehMap/{id}:
 *     post:
 *       summary: Get Customer-Vendor-Vehicle mapping by ID
 *       tags: [CustomerVendorVehMap]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Mapping ID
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
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     organizationType: true
 *       responses:
 *         200:
 *           description: Mapping details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CustomerVendorVehMap'
 *         401:
 *           description: Unauthorized
 *
 *   /customerVendorVehMap/add-customerVendorVehMap:
 *     post:
 *       summary: Add a new Customer-Vendor-Vehicle mapping
 *       tags: [CustomerVendorVehMap]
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
 *               $ref: '#/components/schemas/CustomerVendorVehMapCreate'
 *       responses:
 *         201:
 *           description: Mapping created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CustomerVendorVehMap'
 *         401:
 *           description: Unauthorized
 *
 *   /customerVendorVehMap/update-customerVendorVehMap/{id}:
 *     put:
 *       summary: Update mapping by ID
 *       tags: [CustomerVendorVehMap]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Mapping ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CustomerVendorVehMapUpdate'
 *       responses:
 *         200:
 *           description: Mapping updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/CustomerVendorVehMap'
 *         401:
 *           description: Unauthorized
 *
 *   /customerVendorVehMap/delete-customerVendorVehMap/{id}:
 *     delete:
 *       summary: Soft delete mapping by ID
 *       tags: [CustomerVendorVehMap]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Mapping ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Mapping deleted successfully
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
 *                     example: Mapping deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-customerVendorVehMap', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-customerVendorVehMap/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-customerVendorVehMap', (req, res) => {
    const body = req.body;
    if(body.organizationType === "CUSTOMER"){
        body.vendorId = null;
    } else if(body.organizationType === "VENDOR"){
        body.customerId = null;
    }
    return requestHandler(addData)(req, res);
});

router.put('/update-customerVendorVehMap/:id', (req, res) => {
    const body = req.body;
    if(body.organizationType === "CUSTOMER"){
        body.vendorId = null;
    } else if(body.organizationType === "VENDOR"){
        body.customerId = null;
    }
    return requestHandler(updateData)(req, res);
});

router.delete('/delete-customerVendorVehMap/:id?', requestHandler(softDeleteData));

module.exports = router;
