const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_FLT_Vehicle_Type'});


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
 *     VehicleType:
 *       type: object
 *       required:
 *         - vehicleType
 *         - vehicleTypeDesc
 *         - capacity
 *         - statusId
 *       properties:
 *         vehicleType:
 *           type: string
 *         vehicleTypeDesc:
 *           type: string
 *         capacity:
 *           type: Float
 *           description: Capacity Ton
 *         statusId:
 *           type: string
 *       example:
 *         vehicleType: "TEST"
 *         vehicleTypeDesc: "TEST"
 *         capacity: 12
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *     VehicleTypeCreate:
 *       type: object
 *       required:
 *         - vehicleType
 *         - vehicleTypeDesc
 *         - capacity
 *         - statusId
 *         - transportModeId
 *       properties:
 *         vehicleType:
 *           type: string
 *         vehicleTypeDesc:
 *           type: string
 *         capacity:
 *           type: Float
 *           description: Capacity Ton
 *         statusId:
 *           type: string
 *         transportModeId:
 *           type: string
 *       example:
 *         vehicleType: "TEST"
 *         vehicleTypeDesc: "TEST"
 *         capacity: 12
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         transportModeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *     VehicleTypeUpdate:
 *       type: object
 *       required:
 *         - vehicleType
 *         - vehicleTypeDesc
 *         - capacity
 *         - status
 *       properties:
 *         vehicleType:
 *           type: string
 *         vehicleTypeDesc:
 *           type: string
 *         capacity:
 *           type: number
 *           format: float
 *           description: Capacity Ton
 *         status:
 *           type: object
 *           properties:
 *             connect:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *       example:
 *         vehicleType: "TEST"
 *         vehicleTypeDesc: "TEST"
 *         capacity: 12
 *         status:
 *           connect:
 *             id: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 */

/**
 * @swagger
 * tags:
 *   name: VehicleType
 *   description: VehicleType management APIs
 */

/**
 * @swagger
 * paths:
 *   /vehicleType/search-vehicleType:
 *     post:
 *       summary: Get all languages
 *       tags: [VehicleType]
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
 *           description: List of all vehicleType
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/VehicleType'
 *
 *   /vehicleType/details-vehicleType/{id}:
 *     post:
 *       summary: Get vehicleType by code
 *       tags: [VehicleType]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: vehicleType id
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: vehicleType details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleType'
 *
 *   /vehicleType/add-vehicleType:
 *     post:
 *       summary: Add a new vehicleType
 *       tags: [VehicleType]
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
 *               $ref: '#/components/schemas/VehicleTypeCreate'
 *       responses:
 *         201:
 *           description: vehicleType created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleType'
 *
 *   /vehicleType/update-vehicleType/{id}:
 *     put:
 *       summary: Update an existing vehicleType by code
 *       tags: [VehicleType]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: vehicleType id to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VehicleTypeUpdate'
 *       responses:
 *         200:
 *           description: vehicleType updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/VehicleType'
 *
 *   /vehicleType/delete-vehicleType/{id}:
 *     delete:
 *       summary: Delete a vehicleType by code
 *       tags: [VehicleType]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: vehicleType id to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: vehicleType deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VehicleType'
 */

router.all('*',authService.validate);

router.post('/search-vehicleType' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-vehicleType/:id' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-vehicleType',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(addData)(req, res, next);
});

router.put('/update-vehicleType/:id',requestHandler(updateData));

router.delete('/delete-vehicleType/:id?',requestHandler(deleteData));


module.exports = router;
