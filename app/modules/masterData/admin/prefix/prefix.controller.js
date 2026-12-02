const router = require('express').Router();
const { requestHandler, ok, created } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const prefixService = require('./prefix.service');

const {
    fetchAllData,
    fetchById,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ADM_DOC_Number' });


/**
 * @swagger
 * components:
 *   schemas:
 *     PrefixBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         prefix:
 *           type: string
 *         typeId:
 *           type: string
 *         branchId:
 *           type: string
 *         year:
 *           type: string
 *           nullable: true
 *         month:
 *           type: string
 *           nullable: true
 *         day:
 *           type: string
 *           nullable: true
 *         dateFormat:
 *           type: string
 *           nullable: true
 *         startNumber:
 *           type: integer
 *         endNumber:
 *           type: integer
 *         currentNumber:
 *           type: integer
 *         padding:
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *         suffix:
 *           type: string
 *           nullable: true
 *         isActive:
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
 *
 *     PrefixCreate:
 *       type: object
 *       required:
 *         - prefix
 *         - typeId
 *         - branchId
 *         - julianDate
 *         - startNumber
 *         - endNumber
 *         - padding
 *         - clientId
 *         - createdByRole
 *         - createdById
 *         - createdBy
 *       properties:
 *         prefix: { type: string , example: "INV" }
 *         typeId: { type: string , example: "92cb8735-5537-4d52-9957-190795f71e2e" }
 *         branchId: { type: string, example: "92cb8735-5537-4d52-9957-190795f71e2e" }
 *         julianDate : { type: boolean, example: false }
 *         year: { type: string, nullable: true , example: "YYYY or YY", }
 *         month: { type: string, nullable: true , example: "MM or MOM" }
 *         day: { type: string, nullable: true , example: "DD"  }
 *         dateFormat: { type: string, nullable: true , example: "YYYY/MM/DD" }
 *         startNumber: { type: integer }
 *         endNumber: { type: integer }
 *         padding: { type: integer }
 *         suffix: { type: string, nullable: true, example: "A" }
 *         isActive: { type: boolean }
 *
 *     PrefixUpdate:
 *       type: object
 *       properties:
 *         prefix: { type: string , example: "INV" }
 *         typeId: { type: string , example: "92cb8735-5537-4d52-9957-190795f71e2e" }
 *         branchId: { type: string, example: "92cb8735-5537-4d52-9957-190795f71e2e" }
 *         julianDate : { type: boolean, example: false }
 *         julianType : { type: string, nullable: true, example: "DAY, YEAR_DAY, or ASTRO" }
 *         year: { type: string, nullable: true , example: "YYYY or YY", }
 *         month: { type: string, nullable: true , example: "MM or MOM" }
 *         day: { type: string, nullable: true , example: "DD"  }
 *         dateFormat: { type: string, nullable: true , example: "YYYY/MM/DD" }
 *         startNumber: { type: integer }
 *         endNumber: { type: integer }
 *         padding: { type: integer }
 *         suffix: { type: string, nullable: true, example: "A" }
 *         isActive: { type: boolean }

 */
/**
 * @swagger
 * tags:
 *   name: PrefixMaster
 *   description: Prefix Master management
 */


/**
 * @swagger
 * /prefix/search-prefix:
 *   post:
 *     summary: Get all prefix records
 *     tags: [PrefixMaster]
 *     security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page: { type: integer, example: 1 }
 *               limit: { type: integer, example: 50 }
 *               sortBy: { type: string, example: "createdAt" }
 *               sortOrder: { type: string, enum: [asc, desc], example: "desc" }
 *               search:
 *                 type: object
 *                 additionalProperties: true
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *     responses:
 *       200:
 *         description: List of PrefixMaster records
 */

/**
 * @swagger
 * /prefix/details-prefix/{id}:
 *   post:
 *     summary: Get Prefix by ID
 *     tags: [PrefixMaster]
 *     security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *     responses:
 *       200:
 *         description: Prefix details
 */

/**
 * @swagger
 * /prefix/add-prefix:
 *   post:
 *     summary: Add a new prefix
 *     tags: [PrefixMaster]
 *     security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PrefixCreate'
 *     responses:
 *       201:
 *         description: Prefix created
 */

/**
 * @swagger
 * /prefix/update-prefix/{id}:
 *   post:
 *     summary: Update prefix
 *     tags: [PrefixMaster]
 *     security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PrefixUpdate'
 *     responses:
 *       200:
 *         description: Prefix updated
 */

/**
 * @swagger
 * /prefix/delete-prefix/{id}:
 *   delete:
 *     summary: Delete a prefix
 *     tags: [PrefixMaster]
 *     security:
 *        - TokenAuth: []
 *        - CompanyHeader: [] 
 *        - RoleHeader: []
 *        - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *     responses:
 *       200:
 *         description: Prefix deleted
 */

/**
 * @swagger
 * /prefix/renew-prefix/{id}:
 *   post:
 *     summary: Renew prefix configuration
 *     tags: [PrefixMaster]
 *     security:
 *        - TokenAuth: []
 *        - CompanyHeader: []
 *        - RoleHeader: []
 *        - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               endNumber:
 *                 type: integer
 *                 example: 2000    
 *     responses:
 *       200:
 *         description: Prefix renewed
 */

router.all('*', authService.validate);

router.post('/search-prefix', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-prefix/:id', requestHandler(fetchById));

router.post('/add-prefix', requestHandler(async (req) => {
        const prefixPayload = req.body;
        prefixPayload.companyId = req.headers['company'];
        prefixPayload.clientId = req.user?.clientId ?? prefixPayload.clientId;
        prefixPayload.createdBy = req.user?.name || prefixPayload.createdBy || 'System';
        prefixPayload.createdByRole = req.user?.role || prefixPayload.createdByRole;
        prefixPayload.createdById = req.user?.id || prefixPayload.createdById;

        const prefix = await prefixService.createPrefixMaster(prefixPayload);
        return created({ data: prefix });
}));

router.put('/update-prefix/:id', requestHandler(updateData));

router.post('/renew-prefix/:id', requestHandler(async (req) => {
    const updated = await prefixService.renewPrefixMaster(req.params.id, req.body);
    return ok({ data: updated });
}));

router.delete('/delete-prefix/:id?', requestHandler(softDeleteData));

module.exports = router;

