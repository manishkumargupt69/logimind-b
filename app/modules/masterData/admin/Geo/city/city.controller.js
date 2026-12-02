const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");
const AppError = require('../../../../../shared/errors/AppError');
const cityService = require("./city.service");
const prisma = require("../../../../../shared/prisma/prisma");
const { generateCityCode } = require("./city.businessValidator");


const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table:'MST_ADM_GEO_City'})

const assertUniqueCityName = async ({
    name,
    excludeId,
}) => {
    const normalizedName = String(name || "").trim();
    if (!normalizedName) throw AppError.badRequest("name is required");

    const duplicate = await prisma.MST_ADM_GEO_City.findFirst({
        where: {
            name: { equals: normalizedName, mode: "insensitive" },
            deleted: false,
            ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
    });

    if (duplicate) {
        throw AppError.badRequest("City name already exists");
    }
};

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
 *     City:
 *       type: object
 *       required:
 *         - name
 *         - districtId
 *         - stateId
 *         - createdAt
 *         - updatedAt
 *         - createdBy
 *         - updatedBy
 *         - createdByRole
 *         - createdById
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *         districtId:
 *           type: integer
 *         stateId:
 *           type: integer
 *         createdAt:
 *           type: string
 *           format: date-time
 *         createdBy:
 *          type: string
 *         updatedAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *       example:
 *         id: 6
 *         name: Gurugram
 *         districtId: 6
 *         stateId: 35
 *         createdAt: "2023-10-01T12:00:00Z"
 *         createdBy: "admin"
 *         updatedAt: "2023-10-01T12:00:00Z"
 *         updatedBy: "admin"
 *         createdByRole: "admin"
 *         createdById: "admin"
 *     CityCreate:
 *       type: object
 *       required:
 *         - name
 *         - districtId
 *         - stateId
 *       properties:
 *         name:
 *           type: string
 *         districtId:
 *           type: integer
 *         stateId:
 *           type: integer
 *       example:
 *         name: "Gurugram"
 *         districtId: 6
 *         stateId: 35
 *     CityUpdate:
 *       type: object
 *       required:
 *         - name
 *         - districtId
 *         - stateId
 *       properties:
 *         name:
 *           type: string
 *         districtId:
 *           type: integer
 *         stateId:
 *           type: integer
 *       example:
 *         name: "Gurugram"
 *         districtId: 6
 *         stateId: 35
 *     CityClientWise:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         cityId:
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
 *         cityId: "uuid-city-xxxx"
 *         deliveryBranchId: "uuid-branch-xxxx"
 *         pickupBranchId: null
 *         hubId: "uuid-hub-xxxx"
 *         salesOfficeId: null
 *
 *     CityControlUpsert:
 *       type: object
 *       required:
 *         - cityId
 *       properties:
 *         cityId:
 *           type: string
 *           description: ID of the city to configure
 *         deliveryBranchId:
 *           type: string
 *           nullable: true
 *           description: Branch responsible for delivery
 *         pickupBranchId:
 *           type: string
 *           nullable: true
 *           description: Branch responsible for pickup
 *         hubId:
 *           type: string
 *           nullable: true
 *           description: Hub branch for this city
 *         salesOfficeId:
 *           type: string
 *           nullable: true
 *           description: Sales office branch for this city
 *       example:
 *         cityId: "uuid-city-xxxx"
 *         deliveryBranchId: "uuid-branch-xxxx"
 *         pickupBranchId: null
 *         hubId: "uuid-hub-xxxx"
 *         salesOfficeId: null
 */

/**
 * @swagger
 * tags:
 *   name: City
 *   description: City management
 */

/**
 * @swagger
 * paths:
 *   /city/search-city:
 *     post:
 *       summary: Get all cities
 *       tags: [City]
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
 *           description: List of cities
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
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/City'
 *         401:
 *           description: Unauthorized
 *
 *   /city/details-city/{id}:
 *     post:
 *       summary: Get city by ID
 *       tags: [City]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: City ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: City details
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
 *                       data:
 *                         $ref: '#/components/schemas/City'
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: City not found
 *
 *   /city/add-city:
 *     post:
 *       summary: Add a new city
 *       tags: [City]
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
 *               $ref: '#/components/schemas/CityCreate'
 *       responses:
 *         201:
 *           description: City created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/City'
 *         401:
 *           description: Unauthorized
 *
 *   /city/update-city/{id}:
 *     put:
 *       summary: Update city by ID
 *       tags: [City]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: City ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CityUpdate'
 *       responses:
 *         200:
 *           description: City updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/City'
 *         401:
 *           description: Unauthorized
 *
 *   /city/delete-city/{id}:
 *     delete:
 *       summary: Soft delete city by ID
 *       tags: [City]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: City ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: City deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/City'
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: City not found
 *
 *   /city/upsert-city-control:
 *     post:
 *       summary: Upsert city control (branch mapping for a city)
 *       description: Creates or updates the client-wise city configuration including delivery branch, pickup branch, hub, sales office, and service office. If a record already exists for the given cityId + companyId + clientId combination, it will be updated; otherwise a new record will be created.
 *       tags: [City]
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
 *               $ref: '#/components/schemas/CityControlUpsert'
 *       responses:
 *         200:
 *           description: City control saved successfully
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
 *                         example: City control saved successfully
 *                       data:
 *                         $ref: '#/components/schemas/CityClientWise'
 *         400:
 *           description: Bad Request - cityId is required
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: error
 *                   message:
 *                     type: string
 *                     example: cityId is required
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: City not found or access denied
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: error
 *                   message:
 *                     type: string
 *                     example: City not found or you do not have access to it
 */


router.all('*',authService.validate);

router.post('/search-city' ,  (req, res, next) => {
    req.body.isActive = req.body.isActive ?? true;
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-city/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-city', requestHandler(async (req) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    req.body.name = String(req.body.name || "").trim();
    await assertUniqueCityName({
        name: req.body.name,
    });

    if (req.body.stateId && req.body.name) {
        const state = await prisma.MST_ADM_GEO_State.findUnique({
            where: { id: req.body.stateId },
            select: { code: true }
        });
        if (state?.code) {
            req.body.cityCode = generateCityCode(req.body.name, state.code);
        }
    }

    return addData(req);
}));

router.put('/update-city/:id', requestHandler(async (req) => {
    const existing = await prisma.MST_ADM_GEO_City.findUnique({
        where: { id: req.params.id },
        select: {
            id: true,
            name: true,
            stateId: true,
            cityCode: true,
            countryId: true,
            clientId: true,
            companyId: true,
        },
    });
    if (!existing) throw AppError.notFound("City not found");

    if (req.body.name !== undefined) {
        req.body.name = String(req.body.name || "").trim();
    }

    await assertUniqueCityName({
        name: req.body.name ?? existing.name,
        excludeId: req.params.id,
    });

    const targetName = req.body.name ?? existing.name;
    const targetStateId = req.body.stateId ?? existing.stateId;

    if (!req.body.cityCode || req.body.name !== undefined || req.body.stateId !== undefined) {
        const state = await prisma.MST_ADM_GEO_State.findUnique({
            where: { id: targetStateId },
            select: { code: true }
        });
        if (state?.code) {
            req.body.cityCode = generateCityCode(targetName, state.code);
        }
    }

    return updateData(req);
}));

router.delete('/delete-city/:id?',requestHandler(softDeleteData));

router.post('/upsert-city-control', requestHandler(async (req) => {
    const {
        cityId,
        deliveryBranchId,
        pickupBranchId,
        hubId,
        salesOfficeId
    } = req.body;

    if (!cityId) {
        throw AppError.badRequest('cityId is required');
    }

    const cityControlPayload = {
        cityId,
        deliveryBranchId: deliveryBranchId || null,
        pickupBranchId:   pickupBranchId   || null,
        hubId:            hubId             || null,
        salesOfficeId:    salesOfficeId     || null,
        clientId:         req.user.clientId,
        companyId:        req.headers['company'],
        createdBy:        req.user.name,
        createdById:      req.user.id,
        createdByRole:    req.user.role
    };

    return cityService.upsertCityControl(cityControlPayload);
}));

module.exports = router;


