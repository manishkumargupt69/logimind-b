const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
	fetchAllData,
	fetchById,
	addData,
	updateData,
	softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_FLT_Daily_Fuel_Rate' });

/**
 * @swagger
 * components:
 *   schemas:
 *     DailyFuelRate:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         Date:
 *           type: string
 *           format: date-time
 *         fuelCompanyId:
 *           type: string
 *         cityId:
 *           type: string
 *         fuelTypeId:
 *           type: string
 *         ratePerLitre:
 *           type: number
 *           format: float
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         updateBy:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         companyId:
 *           type: string
 *       example:
 *         id: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         Date: "2025-12-10T00:00:00Z"
 *         fuelCompanyId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         cityId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         fuelTypeId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         ratePerLitre: 92.5
 *         clientId: 1
 *         createdByRole: "ADMIN"
 *         createdById: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         createdBy: "admin"
 *         updateBy: null
 *         createdAt: "2025-12-10T10:00:00Z"
 *         updateAt: null
 *         companyId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *     DailyFuelRateCreate:
 *       type: object
 *       properties:
 *         Date:
 *           type: string
 *           format: date-time
 *         fuelCompanyId:
 *           type: string
 *         cityId:
 *           type: string
 *         fuelTypeId:
 *           type: string
 *         ratePerLitre:
 *           type: number
 *           format: float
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
 *       example:
 *         Date: "2025-12-10T00:00:00Z"
 *         fuelCompanyId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         cityId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         fuelTypeId: "a1b2c3d4-5678-90ab-cdef-1234567890ab"
 *         ratePerLitre: 92.5
 *     DailyFuelRateUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/DailyFuelRateCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Daily Fuel Rate
 *     description: Daily Fuel Rate management APIs
 */

/**
 * @swagger
 * paths:
 *   /dailyFuelRate/search-dailyFuelRate:
 *     post:
 *       summary: Get all daily fuel rates
 *       tags: [Daily Fuel Rate]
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
 *                     fuelCompanyId: "vendor-uuid"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     Date: ["2025-12-01", "2025-12-10"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of daily fuel rates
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
 *                       $ref: '#/components/schemas/DailyFuelRate'
 *         401:
 *           description: Unauthorized
 *
 *   /dailyFuelRate/details-dailyFuelRate/{id}:
 *     post:
 *       summary: Get daily fuel rate by ID
 *       tags: [Daily Fuel Rate]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Daily Fuel Rate ID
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
 *           description: Daily Fuel Rate details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DailyFuelRate'
 *         401:
 *           description: Unauthorized
 *
 *   /dailyFuelRate/add-dailyFuelRate:
 *     post:
 *       summary: Add a new daily fuel rate
 *       tags: [Daily Fuel Rate]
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
 *               $ref: '#/components/schemas/DailyFuelRateCreate'
 *       responses:
 *         201:
 *           description: Daily fuel rate created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DailyFuelRate'
 *         401:
 *           description: Unauthorized
 *
 *   /dailyFuelRate/update-dailyFuelRate/{id}:
 *     put:
 *       summary: Update daily fuel rate by ID
 *       tags: [Daily Fuel Rate]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Daily Fuel Rate ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DailyFuelRateUpdate'
 *       responses:
 *         200:
 *           description: Daily fuel rate updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DailyFuelRate'
 *         401:
 *           description: Unauthorized
 *
 *   /dailyFuelRate/delete-dailyFuelRate/{id}:
 *     delete:
 *       summary: Delete daily fuel rate by ID
 *       tags: [Daily Fuel Rate]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Daily Fuel Rate ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Daily fuel rate deleted successfully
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
 *                     example: Daily fuel rate deleted
 *         401:
 *           description: Unauthorized
 */



router.all('*', authService.validate);

router.post('/search-dailyFuelRate', (req, res, next) => {
	if (req.user.role !== "Super Admin") {
		req.body.clientId = req.user.clientId;
		req.body.companyId = req.headers['company'];
	}
	return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-dailyFuelRate/:id', (req, res, next) => {
	if (req.user.role !== "Super Admin") {
		req.body.clientId = req.user.clientId;
		req.body.companyId = req.headers['company'];
	}
	return requestHandler(fetchById)(req, res, next);
});

router.post('/add-dailyFuelRate', (req, res) => {
	req.body.companyId = req.headers['company'];
	return requestHandler(addData)(req, res);
});

router.put('/update-dailyFuelRate/:id', requestHandler(updateData));

router.delete('/delete-dailyFuelRate/:id?', requestHandler(softDeleteData));

module.exports = router;
