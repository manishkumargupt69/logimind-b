const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const prisma = require("../../../../shared/prisma/prisma");

const {
    fetchAllData
} = require("../../../../shared/helpers/masterCreator")({ table: 'CFG_Audit_Log_Config' });


/**
 * @swagger
 * components:
 *   schemas:
 *
 *     NestedHeaderItem:
 *       type: object
 *       properties:
 *         field:
 *           type: string
 *         headerName:
 *           type: string
 *       example:
 *         field: "itemCode"
 *         headerName: "Item Code"
 *
 *     LogFieldItem:
 *       type: object
 *       properties:
 *         field:
 *           type: string
 *         headerName:
 *           type: string
 *         isNested:
 *           type: boolean
 *         nestedHeaders:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/NestedHeaderItem'
 *       example:
 *         field: "PODetails"
 *         headerName: "PO Details"
 *         isNested: true
 *         nestedHeaders:
 *           - field: "srNumber"
 *             headerName: "Sr Number"
 *           - field: "itemName"
 *             headerName: "Item Name"
 *
 *     ChangeLogConfigBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         tableName:
 *           type: string
 *         logFields:
 *           type: array
 *           description: Only contains field, headerName, isNested, nestedHeaders
 *           items:
 *             $ref: '#/components/schemas/LogFieldItem'
 *         clientId:
 *           type: integer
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
 *         id: "d7ac92a1-9b4b-43bb-8f79-abc1e92fa123"
 *         tableName: "PurchaseOrder"
 *         logFields:
 *           - field: "poNumber"
 *             headerName: "PO Number"
 *             isNested: false
 *           - field: "PODetails"
 *             headerName: "PO Details"
 *             isNested: true
 *             nestedHeaders:
 *               - field: "itemCode"
 *                 headerName: "Item Code"
 *         clientId: 1000
 *         createdBy: "Admin"
 *         createdAt: "2025-01-01T10:20:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-01-01T11:00:00Z"
 *
 *
 *     ChangeLogConfigCreate:
 *       type: object
 *       required:
 *         - tableName
 *         - logFields
 *       properties:
 *         tableName:
 *           type: string
 *         logFields:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/LogFieldItem'
 *       example:
 *         tableName: "PurchaseOrder"
 *         logFields:
 *           - field: "poNumber"
 *             headerName: "PO Number"
 *             isNested: false
 *           - field: "PODetails"
 *             headerName: "PO Details"
 *             isNested: true
 *
 *
 *     ChangeLogConfigUpdate:
 *       type: object
 *       properties:
 *         logFields:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/LogFieldItem'
 *       example:
 *         logFields:
 *           - field: "poStatus"
 *             headerName: "PO Status"
 *             isNested: false
 */

/**
 * @swagger
 * tags:
 *   name: ChangeLogConfig
 *   description: Manage Change Log Configuration
 */

/**
 * @swagger
 * paths:
 *
 *   /changeLogConfig/search-changeLogConfig:
 *     post:
 *       summary: Search Change Log Config
 *       tags: [ChangeLogConfig]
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
 *                 page: { type: integer }
 *                 limit: { type: integer }
 *                 filters: { type: object }
 *                 search: { type: object }
 *       responses:
 *         200:
 *           description: Paginated result
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status: { type: string }
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/ChangeLogConfigBase'
 *
 *
 *   /changeLogConfig/details-changeLogConfig/{id}:
 *     post:
 *       summary: Get Change Log Config by ID
 *       tags: [ChangeLogConfig]
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status: { type: string }
 *                   data:
 *                     $ref: '#/components/schemas/ChangeLogConfigBase'
 *
 *
 *   /changeLogConfig/save-changeLogConfig:
 *     post:
 *       summary: Create or Update Change Log Config
 *       tags: [ChangeLogConfig]
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/ChangeLogConfigCreate'
 *                 - $ref: '#/components/schemas/ChangeLogConfigUpdate'
 *       responses:
 *         200:
 *           description: Saved successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status: { type: string }
 *                   data:
 *                     $ref: '#/components/schemas/ChangeLogConfigBase'
 */

router.all('*', authService.validate);


router.post('/search-changeLogConfig', requestHandler(fetchAllData));

// CREATE / UPDATE (UPSERT)
router.post('/save-changeLogConfig', requestHandler(async (req) => {
    const { tableName, logFields } = req.body;

    if (!tableName || !logFields) {
        throw AppError.badRequest("tableName and logFields are required");
    }

    const exists = await prisma.CFG_Audit_Log_Config.findFirst({
        where: { tableName }
    });

    let result;

    if (!exists) {
        result = await prisma.CFG_Audit_Log_Config.create({
            data: {
                tableName,
                logFields,
                clientId: req.user.clientId,
                createdByRole: req.user.role,
                createdById : req.user.id,
                createdBy : req.user.name,
                createdAt : new Date()
            }
        });
    } else {
        result = await prisma.CFG_Audit_Log_Config.update({
            where: { id: exists.id },
            data: {
                logFields,
                updateBy: req.user.name,
                updateAt: new Date()
            }
        });
    }

    return {
        message: "ChangeLog Config saved successfully",
        data: result
    };
}));


module.exports = router;
