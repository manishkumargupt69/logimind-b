const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");
const postalCodeService = require("./postalCode.service");
const AppError = require('../../../../../shared/errors/AppError');

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table:'MST_OPS_GEO_PostalCode'})

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)

 *   schemas:
 *     PostalCodeArea:
 *       type: object
 *       required:
 *         - name
 *         - code
 *       properties:
 *         name:
 *           type: string
 *           description: The name of the city area (e.g., "Andheri Nagari")
 *         code:
 *           type: string
 *           description: The postal code for this area
 *       example:
 *         name: "Andheri Nagari"
 *         code: "445434"

 *     PostalCodeBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: The unique identifier for the postal code entry
 *         countryId:
 *           type: string
 *           format: uuid
 *           description: The ID of the country
 *         stateId:
 *           type: string
 *           format: uuid
 *           description: The ID of the state
 *         cityId:
 *           type: string
 *           format: uuid
 *           description: The ID of the city
 *         area:
 *           type: array
 *           description: List of areas with codes under this postal code group
 *           items:
 *             $ref: '#/components/schemas/PostalCodeArea'
 *         clientId:
 *           type: integer
 *           description: The client ID
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "c145d01f-1d5f-4c6f-b6b1-991d9ae7a321"
 *         countryId: "1e9342ed-b579-4ffe-aebd-58a55602dbbe"
 *         stateId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         cityId: "bdb4f4a1-073b-425f-9874-84097bc3147f"
 *         area:
 *           - name: "Andheri Nagari"
 *             code: "445434"
 *         clientId: 1000
 *         createdBy: "Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-01-01T12:00:00Z"

 *     PostalCodeCreate:
 *       type: object
 *       required:
 *         - countryId
 *         - stateId
 *         - cityId
 *         - area
 *       properties:
 *         countryId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         cityId:
 *           type: string
 *           format: uuid
 *         area:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PostalCodeArea'
 *       example:
 *         countryId: "1e9342ed-b579-4ffe-aebd-58a55602dbbe"
 *         stateId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         cityId: "bdb4f4a1-073b-425f-9874-84097bc3147f"
 *         area:
 *           - name: "Andheri Nagari"
 *             code: "445434"

 *     PostalCodeUpdate:
 *       type: object
 *       properties:
 *         countryId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         cityId:
 *           type: string
 *           format: uuid
 *         area:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PostalCodeArea'
 *       example:
 *         area:
 *           - name: "Updated Area Name"
 *             code: "445999"
 *
 *     PostalCodeClientWise:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         postalCodeId:
 *           type: string
 *         deliveryBranchId:
 *           type: string
 *           nullable: true
 *         pickupBranchId:
 *           type: string
 *           nullable: true
 *         hubId:
 *           type: string
 *           nullable: true
 *         salesOfficeId:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "uuid-xxxx-xxxx"
 *         postalCodeId: "uuid-postal-code-xxxx"
 *         deliveryBranchId: "uuid-branch-xxxx"
 *         pickupBranchId: null
 *         hubId: "uuid-hub-xxxx"
 *         salesOfficeId: null
 *
 *     PostalCodeControlUpsert:
 *       type: object
 *       required:
 *         - postalCodeId
 *       properties:
 *         postalCodeId:
 *           type: string
 *           description: ID of the postal code area to configure
 *         deliveryBranchId:
 *           type: string
 *           nullable: true
 *         pickupBranchId:
 *           type: string
 *           nullable: true
 *         hubId:
 *           type: string
 *           nullable: true
 *         salesOfficeId:
 *           type: string
 *           nullable: true
 *       example:
 *         postalCodeId: "uuid-postal-code-xxxx"
 *         deliveryBranchId: "uuid-branch-xxxx"
 *         pickupBranchId: null
 *         hubId: "uuid-hub-xxxx"
 *         salesOfficeId: null
 */

/**
 * @swagger
 * tags:
 *   name: PostalCode
 *   description: PostalCode management
 */

/**
 * @swagger
 * paths:
 *   /postalCode/search-postalCode:
 *     post:
 *       summary: Get all postalCodes
 *       tags: [PostalCode]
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
 *           description: List of postalCodes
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
 *                       $ref: '#/components/schemas/PostalCodeBase'
 *         401:
 *           description: Unauthorized
 *
 *   /postalCode/details-postalCode/{id}:
 *     post:
 *       summary: Get postal code by ID
 *       tags: [PostalCode]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: postal code ID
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
 *           description: postal code details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/postalCodeBase'
 *         401:
 *           description: Unauthorized
 *
 *   /postalCode/add-postalCode:
 *     post:
 *       summary: Add a new postal code
 *       tags: [PostalCode]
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
 *               $ref: '#/components/schemas/PostalCodeCreate'
 *       responses:
 *         201:
 *           description: Postal code created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PostalCodeBase'
 *         401:
 *           description: Unauthorized

 *   /postalCode/update-postalCode/{id}:
 *     put:
 *       summary: Update postal code by ID
 *       tags: [PostalCode]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Postal code ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PostalCodeUpdate'
 *       responses:
 *         200:
 *           description: Postal code updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PostalCodeBase'
 *         401:
 *           description: Unauthorized

 *   /postalCode/delete-postalCode/{id}:
 *     delete:
 *       summary: Soft delete postal code by ID
 *       tags: [PostalCode]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Postal code ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Postal code deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PostalCodeBase'
 *         401:
 *           description: Unauthorized
 *
 *   /postalCode/upsert-postalCode-control:
 *     post:
 *       summary: Upsert postal code control (branch mapping for a postal code area)
 *       description: Creates or updates the client-wise postal code area configuration including delivery branch, pickup branch, hub, and sales office.
 *       tags: [PostalCode]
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
 *               $ref: '#/components/schemas/PostalCodeControlUpsert'
 *       responses:
 *         200:
 *           description: Postal code control saved successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: object
 *                     properties:
 *                       message:
 *                         type: string
 *                         example: PostalCode control saved successfully
 *                       data:
 *                         $ref: '#/components/schemas/PostalCodeClientWise'
 *         400:
 *           description: Bad Request - postalCodeId is required
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-postalCode' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }

    // `code` lives on MST_OPS_GEO_PostalCode_Area, not on the parent — move it to a nested filter
    const codeSearch = req.body.search?.code;
    if (codeSearch !== undefined) {
        delete req.body.search.code;
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.area = {
            some: {
                code: { contains: codeSearch, mode: 'insensitive' },
            },
        };
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-postalCode/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-postalCode', requestHandler(async (req, res) => {
    const {body} = req;
    if(req.user.role !== "Super Admin"){
        body.companyId = req.headers['company'];
    }
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return postalCodeService.addPostalCode(body)
}));

router.put('/update-postalCode/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return postalCodeService.updatePostalCode(body,id)
}));


router.delete('/delete-postalCode/:id?',requestHandler(softDeleteData));

router.post('/upsert-postalCode-control', requestHandler(async (req) => {
    const {
        postalCodeId,
        deliveryBranchId,
        pickupBranchId,
        hubId,
        salesOfficeId,
    } = req.body;

    if (!postalCodeId) {
        throw AppError.badRequest('postalCodeId is required');
    }

    const postalCodeControlPayload = {
        postalCodeId,
        deliveryBranchId: deliveryBranchId || null,
        pickupBranchId:   pickupBranchId   || null,
        hubId:            hubId            || null,
        salesOfficeId:    salesOfficeId    || null,
        clientId:         req.user.clientId,
        companyId:        req.headers['company'],
        createdBy:        req.user.name,
        createdById:      req.user.id,
        createdByRole:    req.user.role
    };

    return postalCodeService.upsertPostalCodeControl(postalCodeControlPayload);
}));

module.exports = router;

