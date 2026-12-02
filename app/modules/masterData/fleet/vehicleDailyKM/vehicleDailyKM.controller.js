const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const service = require("./vehicleDailyKM.service");

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: 'FLT_Vehicle_Daily_Kilometer' });

/**
 * @swagger
 * components:
 *   schemas:
 *     VehicleDailyKilometerBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           description: Related vehicle ID
 *         vehicleNumber:
 *           type: string
 *           description: Vehicle number
 *         date:
 *           type: string
 *           format: date-time
 *           description: Date of kilometer entry
 *         opKilometer:
 *           type: number
 *           description: Opening kilometer
 *         runKilometer:
 *           type: number
 *           description: Run kilometer
 *         cbKilometer:
 *           type: number
 *           description: Closing kilometer
 *         clientId:
 *           type: integer
 *           description: Client ID
 *         companyId:
 *           type: string
 *           description: Company ID
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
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
 *         id: "a1b2c3d4-0000-0000-0000-000000000001"
 *         vehicleId: "a1b2c3d4-0000-0000-0000-000000000002"
 *         vehicleNumber: "DL01AB1234"
 *         date: "2025-06-01T00:00:00Z"
 *         opKilometer: 10000
 *         runKilometer: 250
 *         cbKilometer: 10250
 *         clientId: 1001
 *         companyId: "comp-uuid"
 *         createdBy: "Admin"
 *         createdById: "user-uuid"
 *         createdByRole: "Fleet Manager"
 *         createdAt: "2025-06-01T08:00:00Z"
 *         updateBy: null
 *         updateAt: null
 */

/**
 * @swagger
 * tags:
 *   name: VehicleDailyKilometer
 *   description: Vehicle Daily Kilometer management
 */

/**
 * @swagger
 * paths:
 *   /vehicleDailyKilometer/search-vehicleDailyKilometer:
 *     post:
 *       summary: Get all vehicle daily kilometer records with pagination, filter and search
 *       tags: [VehicleDailyKilometer]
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
 *                   example:
 *                     vehicleNumber: "DL01AB1234"
 *                 filters:
 *                   type: object
 *                   example:
 *                     date: ["2025-01-01", "2025-06-30"]
 *                     vehicleId: "uuid"
 *       responses:
 *         200:
 *           description: List of vehicle daily kilometer records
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
 *                       $ref: '#/components/schemas/VehicleDailyKilometerBase'
 */

/**
 * @swagger
 * /vehicleDailyKilometer/details-vehicleDailyKilometer/{id}:
 *   post:
 *     summary: Get vehicle daily kilometer record by ID
 *     tags: [VehicleDailyKilometer]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique identifier of the vehicle daily kilometer record
 *         example: "1ba5eeda-195c-4ce3-a604-ba8b7ad5d187"
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               include:
 *                 type: object
 *                 example:
 *                   vehicle: true
 *               select:
 *                 type: object
 *     responses:
 *       200:
 *         description: Vehicle daily kilometer record details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/VehicleDailyKilometerBase'
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Record not found
 *       500:
 *         description: Internal server error
 *
 * /vehicleDailyKilometer/details-vehicleDailyKilometer:
 *   post:
 *     summary: Get vehicle daily kilometer record by ID (ID in body)
 *     tags: [VehicleDailyKilometer]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - id
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *                 example: "1ba5eeda-195c-4ce3-a604-ba8b7ad5d187"
 *               include:
 *                 type: object
 *                 example:
 *                   vehicle: true
 *               select:
 *                 type: object
 *     responses:
 *       200:
 *         description: Vehicle daily kilometer record details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/VehicleDailyKilometerBase'
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Record not found
 *       500:
 *         description: Internal server error
 */

/**
 * @swagger
 * /vehicleDailyKilometer/add-vehicleDailyKilometer:
 *   post:
 *     summary: Add a new vehicle daily kilometer record
 *     tags: [VehicleDailyKilometer]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - vehicleNumber
 *               - date
 *               - runKilometer
 *             properties:
 *               vehicleNumber:
 *                 type: string
 *                 description: Vehicle registration number
 *                 example: "DL01AB1234"
 *               date:
 *                 type: string
 *                 format: date-time
 *                 description: Date of kilometer entry
 *                 example: "2025-06-01T00:00:00Z"
 *               runKilometer:
 *                 type: number
 *                 description: Kilometer run by the vehicle during the day
 *                 example: 250
 *     responses:
 *       200:
 *         description: Vehicle daily kilometer record added successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/VehicleDailyKilometerBase'
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

/**
 * @swagger
 * /vehicleDailyKilometer/update-vehicleDailyKilometer/{id}:
 *   put:
 *     summary: Update vehicle daily kilometer record by path ID
 *     tags: [VehicleDailyKilometer]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique identifier of the vehicle daily kilometer record
 *         example: "1ba5eeda-195c-4ce3-a604-ba8b7ad5d187"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - runKilometer
 *             properties:
 *               runKilometer:
 *                 type: number
 *                 description: Updated kilometer run by the vehicle
 *                 example: 300
 *     responses:
 *       200:
 *         description: Vehicle daily kilometer record updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/VehicleDailyKilometerBase'
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Vehicle daily kilometer record not found
 *       500:
 *         description: Internal server error
 * 
 * /vehicleDailyKilometer/update-vehicleDailyKilometer:
 *   put:
 *     summary: Update vehicle daily kilometer record (ID in body)
 *     tags: [VehicleDailyKilometer]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - id
 *               - runKilometer
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *                 description: Unique identifier of the vehicle daily kilometer record
 *                 example: "1ba5eeda-195c-4ce3-a604-ba8b7ad5d187"
 *               runKilometer:
 *                 type: number
 *                 description: Updated kilometer run by the vehicle
 *                 example: 300
 *     responses:
 *       200:
 *         description: Vehicle daily kilometer record updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/VehicleDailyKilometerBase'
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Vehicle daily kilometer record not found
 *       500:
 *         description: Internal server error
 */

router.all('*', authService.validate);

router.post('/search-vehicleDailyKilometer', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ""];
    }

    // Normalize date filter: date-only string → day range; datetime string → ISO; plain string → range
    const dateFilter = req.body.filters?.date;
    if (dateFilter) {
        const rawStr = typeof dateFilter === 'string'
            ? dateFilter
            : (typeof dateFilter === 'object' && !Array.isArray(dateFilter) && dateFilter.equals != null
                ? String(dateFilter.equals) : null);
        if (rawStr) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
                // date-only → full day range (IST = UTC+5:30, use UTC 00:00 to 23:59)
                req.body.filters.date = [rawStr + 'T00:00:00.000Z', rawStr + 'T23:59:59.999Z'];
            } else {
                // datetime string → convert to proper Date range covering the same day
                const d = new Date(rawStr.replace(' ', 'T'));
                if (!isNaN(d)) {
                    const dayStr = d.toISOString().slice(0, 10);
                    req.body.filters.date = [dayStr + 'T00:00:00.000Z', dayStr + 'T23:59:59.999Z'];
                }
            }
        }
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post(['/details-vehicleDailyKilometer/:id', '/details-vehicleDailyKilometer'], (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ""];
    }
    if (!req.params.id && req.body.id) {
        req.params.id = req.body.id;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-vehicleDailyKilometer', requestHandler(async (req) => service.addVehicleDailyKilometer(req)));

router.put(['/update-vehicleDailyKilometer/:id', '/update-vehicleDailyKilometer'], requestHandler(async (req) => service.updateVehicleDailyKilometer(req)));
router.post(['/update-vehicleDailyKilometer/:id', '/update-vehicleDailyKilometer'], requestHandler(async (req) => service.updateVehicleDailyKilometer(req)));


module.exports = router;