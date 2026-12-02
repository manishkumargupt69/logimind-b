const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const consignorConsigneeService = require("./consignorConsignee.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Consignor_Consignee'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ConsignorConsignee:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier for the consignor/consignee
 *         type:
 *           type: string
 *           enum: [CONSIGNOR, CONSIGNEE]
 *           description: Type of party
 *         consignorCode:
 *           type: string
 *           nullable: true
 *           description: Required if type = CONSIGNOR
 *         consigneeCode:
 *           type: string
 *           nullable: true
 *           description: Required if type = CONSIGNEE
 *         customerId:
 *           type: string
 *           format: uuid
 *         Customer:
 *           $ref: '#/components/schemas/Customer'
 *         locationName:
 *           type: string
 *         address:
 *           type: string
 *         cityId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         city:
 *           $ref: '#/components/schemas/City'
 *         stateId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         state:
 *           $ref: '#/components/schemas/State'
 *         postalCodeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         postalCode:
 *           $ref: '#/components/schemas/PostalCode'
 *         contactPerson:
 *           type: string
 *         phone:
 *           type: string
 *         email:
 *           type: string
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         Geofencing:
 *           type: string
 *           enum: [YES, NO, NOT_REQUIRED]
 *         googleLocation:
 *           type: string
 *           description: Google Maps URL
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updateBy:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "3f9d5c8a-1b9e-4c53-bb8c-0b2a1a3e1b9f"
 *         type: "CONSIGNOR"
 *         consignorCode: "CON123"
 *         consigneeCode: null
 *         customerId: "1e3f51f0-5d9a-4f57-84ef-c5d1c43a8b42"
 *         locationName: "Warehouse A"
 *         address: "123 Industrial Area"
 *         cityId: "7b2f1f40-112b-42f2-8a7c-b12d11e03c92"
 *         stateId: "3b2e8e50-23dc-44b8-8320-a8a34e82a92b"
 *         postalCodeId: "b7e2a03f-1f92-4bcb-b90c-12f0d4f6b8c7"
 *         contactPerson: "Rajesh Kumar"
 *         phone: "+91-9876543210"
 *         email: "rajesh@example.com"
 *         latitude: 28.6139
 *         longitude: 77.2090
 *         Geofencing: "YES"
 *         googleLocation: "https://maps.google.com/?q=28.6139,77.2090"
 *         clientId: 101
 *         createdByRole: "ADMIN"
 *         createdById: "ad123"
 *         createdBy: "admin"
 *         createdAt: "2025-07-01T00:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-07-10T00:00:00Z"
 *     State:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         code:
 *           type: string
 *       example:
 *         id: "3b2e8e50-23dc-44b8-8320-a8a34e82a92b"
 *         name: "Karnataka"
 *         code: "KA"
 *
 *     PostalCode:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         code:
 *           type: string
 *         area:
 *           type: string
 *       example:
 *         id: "b7e2a03f-1f92-4bcb-b90c-12f0d4f6b8c7"
 *         code: "560001"
 *         area: "MG Road"
 *
 *     ConsignorConsigneeCreate:
 *       type: object
 *       required:
 *         - type
 *         - customerId
 *         - locationName
 *         - address
 *         - contactPerson
 *         - phone
 *         - email
 *         - latitude
 *         - longitude
 *         - Geofencing
 *       properties:
 *         type:
 *           type: string
 *           enum: [CONSIGNOR, CONSIGNEE]
 *         customerId:
 *           type: string
 *         locationName:
 *           type: string
 *         address:
 *           type: string
 *         cityId:
 *           type: string
 *         stateId:
 *           type: string
 *         postalCodeId:
 *           type: string
 *         contactPerson:
 *           type: string
 *         phone:
 *           type: string
 *         email:
 *           type: string
 *         latitude:
 *           type: number
 *         longitude:
 *           type: number
 *         Geofencing:
 *           type: string
 *           enum: [YES, NO, NOT_REQUIRED]
 *         googleLocation:
 *           type: string
 *       example:
 *         type: "CONSIGNOR"
 *         customerId: "1e3f51f0-5d9a-4f57-84ef-c5d1c43a8b42"
 *         locationName: "Warehouse A"
 *         address: "123 Industrial Area"
 *         cityId: "7b2f1f40-112b-42f2-8a7c-b12d11e03c92"
 *         stateId: "3b2e8e50-23dc-44b8-8320-a8a34e82a92b"
 *         postalCodeId: "b7e2a03f-1f92-4bcb-b90c-12f0d4f6b8c7"
 *         contactPerson: "Rajesh Kumar"
 *         phone: "+91-9876543210"
 *         email: "rajesh@example.com"
 *         latitude: 28.6139
 *         longitude: 77.2090
 *         Geofencing: "YES"
 *         googleLocation: "https://maps.google.com/?q=28.6139,77.2090"
 *
 *     ConsignorConsigneeUpdate:
 *       type: object
 *       properties:
 *         consignorCode:
 *           type: string
 *         consigneeCode:
 *           type: string
 *         locationName:
 *           type: string
 *         address:
 *           type: string
 *         cityId:
 *           type: string
 *         stateId:
 *           type: string
 *         postalCodeId:
 *           type: string
 *         contactPerson:
 *           type: string
 *         phone:
 *           type: string
 *         email:
 *           type: string
 *         latitude:
 *           type: number
 *         longitude:
 *           type: number
 *         Geofencing:
 *           type: string
 *           enum: [YES, NO, NOT_REQUIRED]
 *         googleLocation:
 *           type: string
 *       example:
 *         locationName: "Updated Warehouse"
 *         address: "456 New Area"
 *         phone: "+91-9998887776"
 *         Geofencing: "NO"
 */

/**
 * @swagger
 * tags:
 *   - name: ConsignorConsignee
 *     description: Consignor/Consignee management
 */

/**
 * @swagger
 * paths:
 *   /consignorConsignee/search-consignorConsignee:
 *     post:
 *       summary: Retrieve a list of consignors/consignees
 *       tags: [ConsignorConsignee]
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
 *                     locationName: "Bangalore"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     type: CONSIGNOR
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     Customer: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     type: true
 *       responses:
 *         200:
 *           description: A list of consignors/consignees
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
 *                       $ref: '#/components/schemas/ConsignorConsignee'

 *   /consignorConsignee/details-consignorConsignee/{id}:
 *     post:
 *       summary: Retrieve a single consignor/consignee by ID
 *       tags: [ConsignorConsignee]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: A single consignor/consignee
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ConsignorConsignee'
 *         404:
 *           $ref: '#/components/responses/NotFound'

 *   /consignorConsignee/add-consignorConsignee:
 *     post:
 *       summary: Add a new consignor/consignee
 *       tags: [ConsignorConsignee]
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ConsignorConsigneeCreate'
 *       responses:
 *         201:
 *           description: Consignor/Consignee created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ConsignorConsignee'
 *         400:
 *           $ref: '#/components/responses/ValidationError'

 *   /consignorConsignee/update-consignorConsignee/{id}:
 *     put:
 *       summary: Update an existing consignor/consignee
 *       tags: [ConsignorConsignee]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *           description: The consignor/consignee ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ConsignorConsigneeUpdate'
 *       responses:
 *         200:
 *           description: Consignor/Consignee updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ConsignorConsignee'
 *         400:
 *           $ref: '#/components/responses/ValidationError'
 *         404:
 *           $ref: '#/components/responses/NotFound'

 *   /consignorConsignee/delete-consignorConsignee/{id}:
 *     delete:
 *       summary: Soft delete a consignor/consignee
 *       tags: [ConsignorConsignee]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: false
 *           schema:
 *             type: string
 *           description: The consignor/consignee ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Consignor/Consignee deleted successfully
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


router.all('*',authService.validate);

router.post('/search-consignorConsignee' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});


router.post('/details-consignorConsignee/:id' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});


router.post('/add-consignorConsignee',  requestHandler(async (req, res) => {
    const {body} = req;
    body.companyId = req.headers['company'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return consignorConsigneeService.addConsignorConsignee(body);
}));

router.put('/update-consignorConsignee/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return consignorConsigneeService.updateConsignorConsignee(body,id)
}));

router.delete('/delete-consignorConsignee/:id?',requestHandler(softDeleteData));

module.exports = router;

