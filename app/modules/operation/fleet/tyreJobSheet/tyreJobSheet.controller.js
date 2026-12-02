const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const tyreJobSheetService = require("./tyreJobSheet.service");

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({
    table: 'FLT_Tyre_JobSheet_Header'
});


/**
 * @swagger
 * components:
 *   schemas:
 *
 *     TyreJobSheetBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         tyrejobSheetNumber:
 *           type: string
 *         locationId:
 *           type: string
 *           format: uuid
 *         locationName:
 *           type: string
 *           nullable: true
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         vehicleNumber:
 *           type: string
 *           nullable: true
 *         driverId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         driverName:
 *           type: string
 *           nullable: true
 *         driverMobile:
 *           type: string
 *           nullable: true
 *         vehicleInDate:
 *           type: string
 *           format: date-time
 *         vehicleOutDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         prevKmReading:
 *           type: number
 *         kmReading:
 *           type: number
 *         addKmRun:
 *           type: number
 *           nullable: true
 *         kmRun:
 *           type: number
 *           nullable: true
 *         expectedCompletionDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         actualCompletionDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         statusId:
 *           type: string
 *           format: uuid
 *         lastJobSheetNo:
 *           type: string
 *           nullable: true
 *         tyreSupervisorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         totalTyres:
 *           type: integer
 *           nullable: true
 *         modelName:
 *           type: string
 *           nullable: true
 *         submit:
 *           type: boolean
 *         storeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdByRole:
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
 *         tyreJobSheetDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TyreDetailBase'
 *
 *
 *     TyreDetailBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         tyreJobSheetHeaderId:
 *           type: string
 *           format: uuid
 *         tyreId:
 *           type: string
 *           format: uuid
 *         tyreNumber:
 *           type: string
 *         make:
 *           type: string
 *         model:
 *           type: string
 *         size:
 *           type: string
 *         tyreType:
 *           type: string
 *         stepney:
 *           type: boolean
 *         old:
 *           type: boolean
 *         life:
 *           type: integer
 *         lastWheelPositionId:
 *           type: string
 *           format: uuid
 *         lastWPDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         lastPSI:
 *           type: number
 *           nullable: true
 *         lastNSD:
 *           type: number
 *         currentWheelPositionId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         currentWPDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         currentPSI:
 *           type: number
 *           nullable: true
 *         currentNSD:
 *           type: number
 *           nullable: true
 *         prevKmRun:
 *           type: number
 *           nullable: true
 *         totalKmRun:
 *           type: number
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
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
 */

/**
 * @swagger
 * tags:
 *   name: TyreJobSheet
 *   description: Tyre Job Sheet management
 */


/**
 * @swagger
 * paths:
 *   /tyreJobSheet/search-tyreJobSheet:
 *     post:
 *       summary: Get all tyre job sheets with pagination, filter and search
 *       tags: [TyreJobSheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *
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
 *                     tyrejobSheetNumber: "TJS-0001"
 *                     vehicleNumber: "HR55AB1234"
 *                 filters:
 *                   type: object
 *                   example:
 *                     statusId: "status-uuid"
 *                     locationId: "location-uuid"
 *                     vehicleId: "vehicle-uuid"
 *                     submit: true
 *
 *       responses:
 *         200:
 *           description: List of tyre job sheets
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
 *                       $ref: '#/components/schemas/TyreJobSheetBase'
 */


/**
 * @swagger
 * paths:
 *   /tyreJobSheet/details-tyreJobSheet/{id}:
 *     post:
 *       summary: Get tyre job sheet details by ID
 *       tags: [TyreJobSheet]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *           description: Tyre Job Sheet ID
 *
 *       responses:
 *         200:
 *           description: Tyre Job Sheet details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/TyreJobSheetBase'
 */

/**
 * @swagger
 * /tyreJobSheet/update-tyre-reading:
 *   post:
 *     summary: Bulk update current tyre readings (wheel position, PSI, NSD) for multiple tyre job sheet detail rows, sync to Tyre Master, and submit the JobSheet
 *     tags: [TyreJobSheet]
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
 *             required: [tyreDetails]
 *             properties:
 *               tyreJobSheetHeaderId:
 *                 type: string
 *                 format: uuid
 *                 description: Optional — all detail rows must belong to this header if provided
 *               tyreDetails:
 *                 type: array
 *                 minItems: 1
 *                 items:
 *                   type: object
 *                   required: [tyreJobSheetDetailId, currentWheelPositionId, currentPSI, currentNSD]
 *                   properties:
 *                     tyreJobSheetDetailId:
 *                       type: string
 *                       format: uuid
 *                     currentWheelPositionId:
 *                       type: string
 *                       format: uuid
 *                     currentWPDate:
 *                       type: string
 *                       format: date-time
 *                     currentPSI:
 *                       type: number
 *                     currentNSD:
 *                       type: number
 *           example:
 *             tyreDetails:
 *               - tyreJobSheetDetailId: "uuid-1"
 *                 currentWheelPositionId: "wp-uuid-1"
 *                 currentWPDate: "2026-08-18T00:00:00.000Z"
 *                 currentPSI: 32
 *                 currentNSD: 6.5
 *               - tyreJobSheetDetailId: "uuid-2"
 *                 currentWheelPositionId: "wp-uuid-2"
 *                 currentWPDate: "2026-08-18T00:00:00.000Z"
 *                 currentPSI: 30
 *                 currentNSD: 5.8
 *     responses:
 *       200:
 *         description: Tyre readings updated and JobSheet submitted successfully
 *
 */


router.all('*', authService.validate);

router.post('/search-tyreJobSheet', (req, res, next) => {

    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ""];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-tyreJobSheet/:id', (req, res, next) => {

    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ""];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post('/update-tyre-reading', requestHandler(async (req) => {
    req.body.updateBy = req.user?.name;
    req.body.updateById = req.user?.id;
    return tyreJobSheetService.updateTyreReading(req.body);
}));
module.exports = router;