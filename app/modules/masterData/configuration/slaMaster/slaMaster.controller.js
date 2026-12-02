const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

/**
 * @swagger
 * components:
 *   schemas:
 *     SlaMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: "a1b2c3d4-1111-2222-3333-444455556666"
 *         slaCategoryId:
 *           type: string
 *           format: uuid
 *         serviceLevelId:
 *           type: string
 *           format: uuid
 *         KPIId:
 *           type: string
 *           format: uuid
 *         target:
 *           type: number
 *           format: float
 *           nullable: true
 *           example: 95.5
 *         clientId:
 *           type: integer
 *           example: 1000
 *         companyId:
 *           type: string
 *           format: uuid
 *         createdBy:
 *           type: string
 *           nullable: true
 *         createdById:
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
 *         deleted:
 *           type: boolean
 *           example: false
 *       example:
 *         id: "a1b2c3d4-1111-2222-3333-444455556666"
 *         slaCategoryId: "b2c3d4e5-2222-3333-4444-555566667777"
 *         serviceLevelId: "c3d4e5f6-3333-4444-5555-666677778888"
 *         KPIId: "d4e5f6a7-4444-5555-6666-777788889999"
 *         target: 95.5
 *         clientId: 1000
 *         companyId: "e5f6a7b8-5555-6666-7777-888899990000"
 *         createdBy: "Admin"
 *         createdById: "f6a7b8c9-6666-7777-8888-999900001111"
 *         createdByRole: "Admin"
 *         createdAt: "2026-01-01T00:00:00Z"
 *         updateBy: null
 *         updateAt: null
 *         deleted: false
 *
 *     SlaMasterCreate:
 *       type: object
 *       required:
 *         - slaCategoryId
 *         - serviceLevelId
 *         - KPIId
 *       properties:
 *         slaCategoryId:
 *           type: string
 *           format: uuid
 *           description: GeneralCode id for SLA Category (codeType = SLACategory)
 *         serviceLevelId:
 *           type: string
 *           format: uuid
 *           description: GeneralCode id for Service Level (codeType = ServiceLevel)
 *         KPIId:
 *           type: string
 *           format: uuid
 *           description: GeneralCode id for KPI (codeType = KPI)
 *         target:
 *           type: number
 *           format: float
 *           nullable: true
 *           description: Optional numeric target value (e.g. 95.5 for 95.5%)
 *       example:
 *         slaCategoryId: "b2c3d4e5-2222-3333-4444-555566667777"
 *         serviceLevelId: "c3d4e5f6-3333-4444-5555-666677778888"
 *         KPIId: "d4e5f6a7-4444-5555-6666-777788889999"
 *         target: 95.5
 *
 *     SlaMasterUpdate:
 *       type: object
 *       properties:
 *         slaCategoryId:
 *           type: string
 *           format: uuid
 *         serviceLevelId:
 *           type: string
 *           format: uuid
 *         KPIId:
 *           type: string
 *           format: uuid
 *         target:
 *           type: number
 *           format: float
 *           nullable: true
 *       example:
 *         slaCategoryId: "b2c3d4e5-2222-3333-4444-555566667777"
 *         serviceLevelId: "c3d4e5f6-3333-4444-5555-666677778888"
 *         KPIId: "d4e5f6a7-4444-5555-6666-777788889999"
 *         target: 98.0
 */

/**
 * @swagger
 * tags:
 *   - name: SlaMaster
 *     description: SLA Master management APIs
 */

/**
 * @swagger
 * paths:
 *   /slaMaster/search-slaMaster:
 *     post:
 *       summary: Get all SLA Masters
 *       tags: [SlaMaster]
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
 *       responses:
 *         200:
 *           description: List of SLA Masters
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
 *                       $ref: '#/components/schemas/SlaMaster'
 *
 *   /slaMaster/details-slaMaster/{id}:
 *     post:
 *       summary: Get SLA Master by ID
 *       tags: [SlaMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: SLA Master ID
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: SLA Master details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SlaMaster'
 *
 *   /slaMaster/add-slaMaster:
 *     post:
 *       summary: Add a new SLA Master
 *       tags: [SlaMaster]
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
 *               $ref: '#/components/schemas/SlaMasterCreate'
 *       responses:
 *         201:
 *           description: SLA Master created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SlaMaster'
 *
 *   /slaMaster/update-slaMaster/{id}:
 *     put:
 *       summary: Update SLA Master by ID
 *       tags: [SlaMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: SLA Master ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SlaMasterUpdate'
 *       responses:
 *         200:
 *           description: SLA Master updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SlaMaster'
 *
 *   /slaMaster/delete-slaMaster/{id}:
 *     delete:
 *       summary: Soft delete SLA Master by ID
 *       tags: [SlaMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: SLA Master ID. Optional for single delete via path; for bulk delete send ids in request body.
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: uuid
 *                   description: Array of IDs for bulk delete
 *       responses:
 *         200:
 *           description: SLA Master deleted successfully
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
 *                     example: Deleted successfully
 */

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_CFG_SLA_Master' });

const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');

router.all('*', authService.validate);

router.post('/search-slaMaster', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-slaMaster/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-slaMaster', requestHandler(async (req) => {
    const { body } = req;
    body.clientId     = req.user.clientId;
    body.companyId    = req.headers['company'];
    body.createdBy    = req.user.name;
    body.createdById  = req.user.id;
    body.createdByRole = req.user.role;

    const created = await prisma.MST_CFG_SLA_Master.create({ data: body });

    return { message: 'SLA Master added successfully', data: created };
}));

router.put('/update-slaMaster/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;

    body.updateBy = req.user.id;
    body.updateAt = new Date();

    const existing = await prisma.MST_CFG_SLA_Master.findFirst({
        where: { id, clientId: req.user.clientId, deleted: false },
    });
    if (!existing) throw AppError.notFound('SLA Master not found');

    const updated = await prisma.MST_CFG_SLA_Master.update({
        where: { id },
        data: body,
    });

    return { message: 'SLA Master updated successfully', data: updated };
}));

router.delete('/delete-slaMaster/:id?', requestHandler(softDeleteData));

module.exports = router;
