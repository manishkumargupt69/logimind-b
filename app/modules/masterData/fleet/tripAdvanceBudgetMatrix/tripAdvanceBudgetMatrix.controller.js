const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const tripAdvanceBudgetMatrixService = require("./tripAdvanceBudgetMatrix.service");

const {
  fetchAllData,
  fetchById,
  deleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_FLT_Budget_Matrix' });

/**
 * @swagger
 * components:
 *   schemas:
 *     TripAdvanceBudgetMatrix:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         effectiveDateFrom:
 *           type: string
 *           format: date-time
 *         effectiveDateTo:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *         vehicleTypeId:
 *           type: string
 *           nullable: true
 *         serviceTypeId:
 *           type: string
 *         fromZoneId:
 *           type: string
 *         toZoneId:
 *           type: string
 *         grWtFrom:
 *           type: number
 *         grWtTo:
 *           type: number
 *         fuelAvgKmPerLtr:
 *           type: number
 *         cashPerKm:
 *           type: number
 *         additionalFuelAvgKmPerLtr:
 *           type: number
 *           default: 0
 *           nullable: true
 *         additionalCashPerKm:
 *           type: number
 *           default: 0
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         effectiveDateFrom: "2025-12-10T00:00:00Z"
 *         effectiveDateTo: "2025-12-20T00:00:00Z"
 *         vehicleNumber: "UP32AB1234"
 *         vehicleTypeId: null
 *         serviceTypeId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         fromZoneId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         toZoneId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         grWtFrom: 1000
 *         grWtTo: 2000
 *         fuelAvgKmPerLtr: 5.5
 *         cashPerKm: 10.0
 *         additionalFuelAvgKmPerLtr: 0
 *         additionalCashPerKm: 0
 *         remarks: "Test row"
 *         createdAt: "2025-12-10T10:00:00Z"
 *         updatedAt: "2025-12-10T10:00:00Z"
 *     TripAdvanceBudgetMatrixCreate:
 *       type: object
 *       properties:
 *         effectiveDateFrom:
 *           type: string
 *           format: date-time
 *         effectiveDateTo:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *         vehicleTypeId:
 *           type: string
 *           nullable: true
 *         serviceTypeId:
 *           type: string
 *         fromZoneId:
 *           type: string
 *         toZoneId:
 *           type: string
 *         grWtFrom:
 *           type: number
 *         grWtTo:
 *           type: number
 *         fuelAvgKmPerLtr:
 *           type: number
 *         cashPerKm:
 *           type: number
 *         additionalFuelAvgKmPerLtr:
 *           type: number
 *           default: 0
 *           nullable: true
 *         additionalCashPerKm:
 *           type: number
 *           default: 0
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *       example:
 *         effectiveDateFrom: "2025-12-10T00:00:00Z"
 *         effectiveDateTo: "2025-12-20T00:00:00Z"
 *         vehicleNumber: "UP32AB1234"
 *         vehicleTypeId: null
 *         serviceTypeId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         fromZoneId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         toZoneId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         grWtFrom: 1000
 *         grWtTo: 2000
 *         fuelAvgKmPerLtr: 5.5
 *         cashPerKm: 10.0
 *         additionalFuelAvgKmPerLtr: 0
 *         additionalCashPerKm: 0
 *         remarks: "Test row"
 *     TripAdvanceBudgetMatrixUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/TripAdvanceBudgetMatrixCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Trip Advance Budget Matrix
 *     description: Trip Advance Budget Matrix management APIs
 */

/**
 * @swagger
 * paths:
 *   /tripAdvanceBudgetMatrix/search-tripAdvanceBudgetMatrix:
 *     post:
 *       summary: Get all trip advance budget matrix records
 *       tags: [Trip Advance Budget Matrix]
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
 *                     vehicleNumber: "UP32AB1234"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     effectiveDateFrom: ["2025-12-01", "2025-12-10"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of trip advance budget matrix records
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
 *                       $ref: '#/components/schemas/TripAdvanceBudgetMatrix'
 *         401:
 *           description: Unauthorized
 *
 *   /tripAdvanceBudgetMatrix/details-tripAdvanceBudgetMatrix/{id}:
 *     post:
 *       summary: Get trip advance budget matrix by ID
 *       tags: [Trip Advance Budget Matrix]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Trip Advance Budget Matrix ID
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
 *           description: Trip Advance Budget Matrix details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceBudgetMatrix'
 *         401:
 *           description: Unauthorized
 *
 *   /tripAdvanceBudgetMatrix/add-tripAdvanceBudgetMatrix:
 *     post:
 *       summary: Add a new trip advance budget matrix record
 *       tags: [Trip Advance Budget Matrix]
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
 *               $ref: '#/components/schemas/TripAdvanceBudgetMatrixCreate'
 *       responses:
 *         201:
 *           description: Trip advance budget matrix created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceBudgetMatrix'
 *         401:
 *           description: Unauthorized
 *
 *   /tripAdvanceBudgetMatrix/update-tripAdvanceBudgetMatrix/{id}:
 *     put:
 *       summary: Update trip advance budget matrix by ID
 *       tags: [Trip Advance Budget Matrix]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Trip Advance Budget Matrix ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripAdvanceBudgetMatrixUpdate'
 *       responses:
 *         200:
 *           description: Trip advance budget matrix updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TripAdvanceBudgetMatrix'
 *         401:
 *           description: Unauthorized
 *
 *   /tripAdvanceBudgetMatrix/delete-tripAdvanceBudgetMatrix/{id}:
 *     delete:
 *       summary: Delete trip advance budget matrix by ID
 *       tags: [Trip Advance Budget Matrix]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Trip Advance Budget Matrix ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Trip advance budget matrix deleted successfully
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
 *                     example: Trip advance budget matrix deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-tripAdvanceBudgetMatrix', (req, res) => {
  if (req.user.role !== "Super Admin") {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
  }
  return requestHandler(fetchAllData)(req, res);
});

router.post('/details-tripAdvanceBudgetMatrix/:id', (req, res, next) => {
  if (req.user.role !== "Super Admin") {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
  }
  return requestHandler(fetchById)(req, res, next);
});

router.post('/add-tripAdvanceBudgetMatrix', requestHandler(async (req, res) => { 
     const {body} = req;
     body.createdBy = req.user.name;
     body.companyId = req.headers['company'];
     body.createdByRole = req.user.role;
     body.clientId = req.user.clientId;
     body.createdById = req.user.id;
     return tripAdvanceBudgetMatrixService.create(body)
}));

router.put('/update-tripAdvanceBudgetMatrix/:id', requestHandler(async (req, res) => { 
     const {body} = req;
     const {id} = req.params;
     body.updateBy = req.user.name;
     body.updatedAt = new Date();
     body.companyId = req.headers['company'];
     body.clientId = req.user.clientId;
     return tripAdvanceBudgetMatrixService.update(id, body);
}));

router.delete('/delete-tripAdvanceBudgetMatrix/:id?', requestHandler(deleteData));

module.exports = router;
