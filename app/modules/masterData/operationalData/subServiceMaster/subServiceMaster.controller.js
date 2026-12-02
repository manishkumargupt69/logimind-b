const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Sub_Service'})

/**
 * @swagger
 * components:
 *   schemas:
 *     SubServiceBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *         serviceMasterId:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         updateBy:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "550e8400-e29b-41d4-a716-446655440000"
 *         name: "Express Delivery"
 *         description: "24-hour delivery service"
 *         isActive: true
 *         serviceMasterId: "123e4567-e89b-12d3-a456-426614174000"
 *         clientId: 1000
 *         createdAt: "2024-01-01T00:00:00Z"
 *         updateAt: null
 *         createdBy: "John Doe"
 *         createdById: "user123"
 *         createdByRole: "admin"
 *         updateBy: null
 *
 *     SubServiceCreate:
 *       type: object
 *       required:
 *         - name
 *         - serviceMasterId
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         serviceMasterId:
 *           type: string
 *       example:
 *         name: "Express Delivery"
 *         description: "24-hour delivery service"
 *         serviceMasterId: "123e4567-e89b-12d3-a456-426614174000"
 *
 *     SubServiceUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         serviceMasterId:
 *           type: string
 *       example:
 *         name: "Express Delivery Updated"
 *         description: "Updated 24-hour delivery service"
 *         serviceMasterId: "123e4567-e89b-12d3-a456-426614174000"
 *
 * paths:
 *   /subService/search-subService:
 *     post:
 *       summary: Get all sub-services
 *       tags: [SubService]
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
 *                     name: "Express"
 *                 filters:
 *                   type: object
 *                   example:
 *                     isActive: true
 *                 include:
 *                   type: object
 *                   example:
 *                     serviceMaster: true
 *       responses:
 *         200:
 *           description: List of sub-services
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
 *                       $ref: '#/components/schemas/SubServiceBase'
 *
 *   /subService/details-subService/{id}:
 *     post:
 *       summary: Get sub-service by ID
 *       tags: [SubService]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Sub-service details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubServiceBase'
 *
 *   /subService/add-subService:
 *     post:
 *       summary: Create a new sub-service
 *       tags: [SubService]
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
 *               $ref: '#/components/schemas/SubServiceCreate'
 *       responses:
 *         201:
 *           description: Sub-service created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubServiceBase'
 *
 *   /subService/update-subService/{id}:
 *     put:
 *       summary: Update a sub-service
 *       tags: [SubService]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubServiceUpdate'
 *       responses:
 *         200:
 *           description: Sub-service updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubServiceBase'
 *
 *   /subService/delete-subService/{id}:
 *     delete:
 *       summary: Soft delete a sub-service
 *       tags: [SubService]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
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
 *           description: Sub-service deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SubServiceBase'
 */

router.all('*',authService.validate);

router.post('/search-subService' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-subService/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-subService', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});

router.put('/update-subService/:id', requestHandler(async (req) => {
    const id = req.params.id;
    const existing = await prisma.MST_OPS_Sub_Service.findUnique({
        where: { id },
    });

    if (!existing) {
        throw AppError.notFound('Sub-service not found');
    }

    if (req.user.role === 'Super Admin' || existing.clientId === req.user.clientId) {
        if (req.user.role === 'Super Admin') {
            req.body.allowed = true;
        }
        return updateData(req);
    }

    if (existing.clientId !== 1000) {
        throw AppError.forbidden('You are not authorized to update this record.');
    }

    const { id: bodyId, translations, companyIds, allowed, ...mainData } = req.body || {};
    const companyId = req.headers.company || mainData.companyId || existing.companyId || null;
    const clientId = req.user.clientId;
    const tenantExisting = await prisma.MST_OPS_Sub_Service.findFirst({
        where: {
            name: mainData.name ?? existing.name,
            companyId,
            clientId,
            deleted: false,
        },
    });
    const data = {
        subServiceNameId: mainData.subServiceNameId ?? existing.subServiceNameId,
        name: mainData.name ?? existing.name,
        description: mainData.description ?? existing.description,
        serviceMasterId: mainData.serviceMasterId ?? existing.serviceMasterId,
        companyId,
        clientId,
        updateBy: req.user?.name || 'System',
        updateAt: new Date(),
    };

    const result = tenantExisting
        ? await prisma.MST_OPS_Sub_Service.update({
            where: { id: tenantExisting.id },
            data,
        })
        : await prisma.MST_OPS_Sub_Service.create({
            data: {
                ...data,
                createdBy: req.user?.name || 'System',
                createdById: req.user?.id,
                createdByRole: req.user?.role,
            },
        });

    return {
        message: tenantExisting
            ? 'Data Update Successfully'
            : 'Global sub-service copied and updated successfully',
        data: result,
    };
}));

router.delete('/delete-subService/:id?', requestHandler(async (req) => {
    const paramId = req.params?.id;
    const body = req.body || {};
    let ids = [];

    if (Array.isArray(body.ids)) {
        ids = body.ids.filter(Boolean);
    } else if (body.id) {
        ids = [body.id];
    } else if (paramId) {
        ids = [paramId];
    }

    if (ids.length === 0) throw AppError.badRequest('No valid ID(s) provided');

    const existing = await prisma.MST_OPS_Sub_Service.findMany({
        where: { id: { in: ids }, deleted: false },
        select: { id: true, clientId: true },
    });

    if (existing.length === 0) throw AppError.notFound('Sub-service not found');

    if (req.user.role !== 'Super Admin') {
        const unauthorized = existing.find(r => r.clientId !== req.user.clientId);
        if (unauthorized) throw AppError.forbidden('You are not authorized to delete this record');
    }

    const validIds = existing.map(r => r.id);
    const deletedBy = req.user?.name || 'System';
    const deletedAt = new Date();

    await prisma.$transaction(async (tx) => {
        await tx.MST_OPS_Sub_Service.updateMany({
            where: { id: { in: validIds } },
            data: { deleted: true, deletedBy, deletedAt, serviceMasterId: null },
        });

        await tx.MST_OPS_Service_Network.updateMany({
            where: { subServiceId: { in: validIds }, deleted: false },
            data: { deleted: true, deletedBy, deletedAt },
        });
    });

    return { message: 'Sub-service(s) deleted and de-linked from service network successfully' };
}));

module.exports = router;
