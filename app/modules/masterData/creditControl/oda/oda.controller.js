const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ADM_ODA' });

/**
 * @swagger
 * components:
 *   schemas:
 *     ODA:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         geoTypeId:
 *           type: string
 *         zoneTypeId:
 *           type: string
 *         pricingType:
 *           type: string
 *           enum: [PERCENTAGE, FIXED, BASE_RATE]
 *         chargeValue:
 *           type: number
 *           format: float
 *           nullable: true
 *         additionalDays:
 *           type: integer
 *           nullable: true
 *         isServiceable:
 *           type: boolean
 *         requiresApproval:
 *           type: boolean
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
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         companyId:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         geoTypeId: "city-uuid"
 *         zoneTypeId: "zone-uuid"
 *         pricingType: "PERCENTAGE"
 *         chargeValue: 15.0
 *         additionalDays: 2
 *         isServiceable: true
 *         requiresApproval: false
 *         clientId: 1
 *         createdByRole: "ADMIN"
 *         createdById: "user-uuid"
 *         createdBy: "admin@example.com"
 *         createdAt: "2024-02-16T10:00:00Z"
 *         updateBy: null
 *         updateAt: null
 *         companyId: "company-uuid"
 *
 *     ODACreate:
 *       type: object
 *       properties:
 *         geoTypeId:
 *           type: string
 *         zoneTypeId:
 *           type: string
 *         pricingType:
 *           type: string
 *           enum: [PERCENTAGE, FIXED, BASE_RATE]
 *         chargeValue:
 *           type: number
 *           format: float
 *           nullable: true
 *         additionalDays:
 *           type: integer
 *           nullable: true
 *         isServiceable:
 *           type: boolean
 *         requiresApproval:
 *           type: boolean
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         companyId:
 *           type: string
 *           nullable: true
 *       example:
 *         geoTypeId: "01a707d9-60fc-4c5b-9d6e-4fbb5c826425"
 *         zoneTypeId: "01a707d9-60fc-4c5b-9d6e-4fbb5c826425"
 *         pricingType: "PERCENTAGE"
 *         chargeValue: 15.0
 *         odaName: "City ODA"
 *         additionalDays: 2
 *         isServiceable: true
 *         requiresApproval: false
 *
 *     ODAUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/ODACreate'
 */

/**
 * @swagger
 * tags:
 *   - name: ODA
 *     description: ODA management APIs
 */

/**
 * @swagger
 * paths:
 *   /oda/search-oda:
 *     post:
 *       summary: Get all ODA records
 *       tags: [ODA]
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
 *                     geoTypeId: "city-uuid"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isServiceable: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of ODA records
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
 *                       $ref: '#/components/schemas/ODA'
 *         401:
 *           description: Unauthorized
 *
 *   /oda/details-oda/{id}:
 *     post:
 *       summary: Get ODA by ID
 *       tags: [ODA]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ODA ID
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
 *       responses:
 *         200:
 *           description: ODA details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ODA'
 *         401:
 *           description: Unauthorized
 *
 *   /oda/add-oda:
 *     post:
 *       summary: Add a new ODA record
 *       tags: [ODA]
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
 *               $ref: '#/components/schemas/ODACreate'
 *       responses:
 *         201:
 *           description: ODA created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ODA'
 *         401:
 *           description: Unauthorized
 *
 *   /oda/update-oda/{id}:
 *     put:
 *       summary: Update ODA by ID
 *       tags: [ODA]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ODA ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ODAUpdate'
 *       responses:
 *         200:
 *           description: ODA updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ODA'
 *         401:
 *           description: Unauthorized
 *
 *   /oda/delete-oda/{id}:
 *     delete:
 *       summary: Soft delete ODA by ID
 *       tags: [ODA]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ODA ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: ODA deleted successfully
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
 *                     example: ODA deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-oda', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-oda/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-oda', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-oda/:id', requestHandler(updateData));

router.delete('/delete-oda/:id?', requestHandler(softDeleteData));

module.exports = router;
