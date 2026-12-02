const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");
const suburbService = require("./suburb.service");
const AppError = require('../../../../../shared/errors/AppError');

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table:'MST_OPS_GEO_Suburb'})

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
 *     SuburbBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: The unique identifier for the Suburb
 *         name:
 *           type: string
 *           description: The name of the Suburb
 *         code:
 *           type: string
 *           description: The unique suburb code
 *         countryId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         cityId:
 *           type: string
 *           format: uuid
 *         postalCode:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: integer
 *         createdBy:
 *           type: string
 *         updatedBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "a1b2c3d4-e5f6-7890-abcd-1234567890ef"
 *         name: "Downtown East"
 *         code: "SUB001"
 *         countryId: "1e9342ed-b579-4ffe-aebd-58a55602dbbe"
 *         stateId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         cityId: "bdb4f4a1-073b-425f-9874-84097bc3147f"
 *         postalCode: ["3bc13d67-8efc-4d4a-b85c-ee149dacd0d5"]
 *         clientId: 1000
 *         createdBy: "admin"
 *         updatedBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updatedAt: "2025-04-17T12:00:00Z"
 *
 *     SuburbCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *         - countryId
 *         - stateId
 *         - cityId
 *         - postalCode
 *       properties:
 *         name:
 *           type: string
 *           description: The name of the Suburb
 *         code:
 *           type: string
 *           description: The unique suburb code
 *         countryId:
 *           type: string
 *           format: uuid
 *           description: ID of the selected Country
 *         stateId:
 *           type: string
 *           format: uuid
 *           description: ID of the selected State
 *         cityId:
 *           type: string
 *           format: uuid
 *           description: ID of the selected City
 *         postalCode:
 *           type: array
 *           description: List of associated postal code IDs
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         name: "Downtown East"
 *         code: "SUB001"
 *         countryId: "1e9342ed-b579-4ffe-aebd-58a55602dbbe"
 *         stateId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         cityId: "bdb4f4a1-073b-425f-9874-84097bc3147f"
 *         postalCode:
 *           - "3bc13d67-8efc-4d4a-b85c-ee149dacd0d5"
 *
 *     SuburbUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         countryId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         cityId:
 *           type: string
 *           format: uuid
 *         postalCode:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         name: "Updated Downtown East"
 *         code: "SUB001-UPDATED"
 *         countryId: "1e9342ed-b579-4ffe-aebd-58a55602dbbe"
 *         stateId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         cityId: "bdb4f4a1-073b-425f-9874-84097bc3147f"
 *         postalCode:
 *           - "3bc13d67-8efc-4d4a-b85c-ee149dacd0d5"
 *
 *     SuburbClientWise:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         suburbId:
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
 *         suburbId: "uuid-suburb-xxxx"
 *         deliveryBranchId: "uuid-branch-xxxx"
 *         pickupBranchId: null
 *         hubId: "uuid-hub-xxxx"
 *         salesOfficeId: null
 *
 *     SuburbControlUpsert:
 *       type: object
 *       required:
 *         - suburbId
 *       properties:
 *         suburbId:
 *           type: string
 *           description: ID of the suburb to configure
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
 *         suburbId: "uuid-suburb-xxxx"
 *         deliveryBranchId: "uuid-branch-xxxx"
 *         pickupBranchId: null
 *         hubId: "uuid-hub-xxxx"
 *         salesOfficeId: null
 */

/**
 * @swagger
 * tags:
 *   name: Suburb
 *   description: Suburb management
 */

/**
 * @swagger
 * paths:
 *   /suburb/search-suburb:
 *     post:
 *       summary: Get all Suburbs
 *       tags: [Suburb]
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
 *           description: List of Suburbs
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
 *                       $ref: '#/components/schemas/SuburbBase'
 *         401:
 *           description: Unauthorized
 *
 *   /suburb/details-suburb/{id}:
 *     post:
 *       summary: Get Suburb by ID
 *       tags: [Suburb]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Suburb
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Suburb details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SuburbBase'
 *         401:
 *           description: Unauthorized
 *
 *   /suburb/add-suburb:
 *     post:
 *       summary: Create a new Suburb
 *       tags: [Suburb]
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
 *               $ref: '#/components/schemas/SuburbCreate'
 *       responses:
 *         201:
 *           description: Suburb created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SuburbBase'
 *         401:
 *           description: Unauthorized
 *
 *   /suburb/update-suburb/{id}:
 *     put:
 *       summary: Update Suburb by ID
 *       tags: [Suburb]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Suburb
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuburbUpdate'
 *       responses:
 *         200:
 *           description: Suburb updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SuburbBase'
 *         401:
 *           description: Unauthorized
 *
 *   /suburb/delete-suburb/{id}:
 *     delete:
 *       summary: Soft delete Suburb by ID
 *       tags: [Suburb]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ID of the Suburb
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
 *           description: Suburb deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SuburbBase'
 *         401:
 *           description: Unauthorized
 *
 *   /suburb/upsert-suburb-control:
 *     post:
 *       summary: Upsert suburb control (branch mapping for a suburb)
 *       description: Creates or updates the client-wise suburb configuration including delivery branch, pickup branch, hub, and sales office.
 *       tags: [Suburb]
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
 *               $ref: '#/components/schemas/SuburbControlUpsert'
 *       responses:
 *         200:
 *           description: Suburb control saved successfully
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
 *                         example: Suburb control saved successfully
 *                       data:
 *                         $ref: '#/components/schemas/SuburbClientWise'
 *         400:
 *           description: Bad Request - suburbId is required
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-suburb' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-suburb/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-suburb',requestHandler(async (req, res) => {
    const {body} = req;
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.nameCode = body.name + " (" + body.code + ")";
    return suburbService.addSuburb(body)
}));

router.put('/update-suburb/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return suburbService.updateSuburb(body,id)
}));

router.delete('/delete-suburb/:id?',requestHandler(softDeleteData));

router.post('/upsert-suburb-control', requestHandler(async (req) => {
    const {
        suburbId,
        deliveryBranchId,
        pickupBranchId,
        hubId,
        salesOfficeId
    } = req.body;

    if (!suburbId) {
        throw AppError.badRequest('suburbId is required');
    }

    const suburbControlPayload = {
        suburbId,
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

    return suburbService.upsertSuburbControl(suburbControlPayload);
}));

module.exports = router;

