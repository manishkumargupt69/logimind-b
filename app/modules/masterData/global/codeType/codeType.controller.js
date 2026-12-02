const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const prisma = require("../../../../shared/prisma/prisma");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_Codetype'})

const assertUniqueCodeTypeKey = async ({ key, clientId, excludeId }) => {
    const normalizedKey = String(key || "").trim();
    if (!normalizedKey) throw AppError.badRequest("key is required");

    const duplicate = await prisma.MST_GBL_Codetype.findFirst({
        where: {
            key: { equals: normalizedKey, mode: "insensitive" },
            clientId,
            deleted: false,
            ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
    });

    if (duplicate) {
        throw AppError.badRequest("Code type already exists");
    }
};

/**
 * @swagger
 * components:
 *   schemas:
 *     CodeType:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         key:
 *           type: string
 *       example:
 *         id: "6d1e56b4-5b45-4c8e-921f-3fa23d94a9c7"
 *         key: "RISK_COVER"
 *
 *     CodeTypeCreate:
 *       type: object
 *       required:
 *         - key
 *       properties:
 *         key:
 *           type: string
 *       example:
 *         key: "RISK_COVER"
 *
 *     CodeTypeUpdate:
 *       type: object
 *       required:
 *         - key
 *       properties:
 *         key:
 *           type: string
 *       example:
 *         key: "UPDATED_RISK_COVER"
 */

/**
 * @swagger
 * tags:
 *   - name: CodeType
 *     description: APIs for managing code types
 */

/**
 * @swagger
 * /codeType/search-codeType:
 *   post:
 *     summary: Get all code types with filters, pagination, and sorting
 *     tags: [CodeType]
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
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 additionalProperties:
 *                   type: string
 *                 example:
 *                   key: "RiskCover"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   isActive: true
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *               include:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   country: true
 *               select:
 *                 type: object
 *                 additionalProperties:
 *                   type: boolean
 *                 example:
 *                   id: true
 *                   key: true
 *               distinctField:
 *                 type: string
 *                 example: "key"
 *     responses:
 *       200:
 *         description: List of code types
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/CodeType'
 *       401:
 *         description: Unauthorized
 *
 * /codeType/details-codeType/{id}:
 *   post:
 *     summary: Get code type by ID
 *     tags: [CodeType]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: CodeType ID (UUID)
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: CodeType details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/CodeType'
 *       401:
 *         description: Unauthorized
 *
 * /codeType/add-codeType:
 *   post:
 *     summary: Create a new code type
 *     tags: [CodeType]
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
 *             $ref: '#/components/schemas/CodeTypeCreate'
 *     responses:
 *       201:
 *         description: CodeType created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/CodeType'
 *       401:
 *         description: Unauthorized
 *
 * /codeType/update-codeType/{id}:
 *   put:
 *     summary: Update a code type by ID
 *     tags: [CodeType]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: CodeType ID (UUID)
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CodeTypeUpdate'
 *     responses:
 *       200:
 *         description: CodeType updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/CodeType'
 *       401:
 *         description: Unauthorized
 *
 * /codeType/delete-codeType/{id}:
 *   delete:
 *     summary: Delete a code type by ID
 *     tags: [CodeType]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: CodeType ID (UUID)
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: CodeType deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: CodeType deleted
 *       401:
 *         description: Unauthorized
 */

router.all('*',authService.validate);

router.post('/search-codeType' , (req, res, next) => {
    req.body.clientId = [req.user.clientId , 1000];
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-codeType/:id' , (req, res, next) => {
    req.body.clientId = [req.user.clientId , 1000];
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-codeType',  requestHandler(async (req) => {
    if(req.user.role !== "Super Admin"){
        throw AppError.forbidden("You are not authorized to perform this action");
    }
    req.body.key = String(req.body.key || "").trim();
    await assertUniqueCodeTypeKey({
        key: req.body.key,
        clientId: req.user?.clientId ?? 1000,
    });
    return addData(req);
}));

router.put('/update-codeType/:id', requestHandler(async (req) => {
    if (req.body.key !== undefined) {
        req.body.key = String(req.body.key || "").trim();
        const existing = await prisma.MST_GBL_Codetype.findUnique({
            where: { id: req.params.id },
            select: { clientId: true },
        });
        if (!existing) throw AppError.notFound("Code type not found");
        await assertUniqueCodeTypeKey({
            key: req.body.key,
            clientId: existing.clientId,
            excludeId: req.params.id,
        });
    }
    return updateData(req);
}));

router.delete('/delete-codeType/:id?',requestHandler(softDeleteData));

module.exports = router;


