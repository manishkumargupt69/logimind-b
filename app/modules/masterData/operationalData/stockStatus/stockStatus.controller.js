const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");
const prisma = require("../../../../shared/prisma/prisma");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({
    table: "MST_GBL_Stock_Status",
});

const assertUniqueStockStatus = async ({
    code,
    status,
    excludeId,
}) => {
    const normalizedCode = String(code || "").trim();
    const normalizedStatus = String(status || "").trim();

    if (!normalizedCode) {
        throw AppError.badRequest("code is required");
    }

    if (!normalizedStatus) {
        throw AppError.badRequest("status is required");
    }

    const duplicate = await prisma.MST_GBL_Stock_Status.findFirst({
        where: {
            code: {
                equals: normalizedCode,
                mode: "insensitive",
            },
            status: {
                equals: normalizedStatus,
                mode: "insensitive",
            },
            deleted: false,
            ...(excludeId
                ? {
                      id: {
                          not: excludeId,
                      },
                  }
                : {}),
        },
        select: {
            id: true,
        },
    });

    if (duplicate) {
        throw AppError.badRequest(
            "Stock Status with the same code and status already exists"
        );
    }
};

/**
 * @swagger
 * components:
 *   schemas:
 *     StockStatus:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         code:
 *           type: string
 *           description: Unique stock status code
 *         status:
 *           type: string
 *           description: Stock status name
 *         description:
 *           type: string
 *         availableForAllocation:
 *           type: boolean
 *         availableForDispatch:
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
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "8f7c1d7e-b9b4-4b35-9e65-0e3d77dcb123"
 *         code: "AVL"
 *         status: "Available"
 *         description: "Available Stock"
 *         availableForAllocation: true
 *         availableForDispatch: true
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "Super Admin"
 *         createdAt: "2026-01-01T10:00:00Z"
 *
 *     StockStatusCreate:
 *       type: object
 *       required:
 *         - code
 *         - status
 *       properties:
 *         code:
 *           type: string
 *         status:
 *           type: string
 *         description:
 *           type: string
 *         availableForAllocation:
 *           type: boolean
 *         availableForDispatch:
 *           type: boolean
 *       example:
 *         code: "AVL"
 *         status: "Available"
 *         description: "Available Stock"
 *         availableForAllocation: true
 *         availableForDispatch: true
 *
 *     StockStatusUpdate:
 *       type: object
 *       properties:
 *         code:
 *           type: string
 *         status:
 *           type: string
 *         description:
 *           type: string
 *         availableForAllocation:
 *           type: boolean
 *         availableForDispatch:
 *           type: boolean
 *       example:
 *         code: "ALLOC"
 *         status: "Allocated"
 *         description: "Allocated Stock"
 *         availableForAllocation: false
 *         availableForDispatch: true
 */

/**
 * @swagger
 * tags:
 *   - name: StockStatus
 *     description: Stock Status Master management
 */

/**
 * @swagger
 * /stockStatus/search-stockStatus:
 *   post:
 *     summary: Get all Stock Status records
 *     tags: [StockStatus]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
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
 *                 example: 20
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 example:
 *                   status: Available
 *               filters:
 *                 type: object
 *                 example:
 *                   availableForDispatch: true
 *     responses:
 *       200:
 *         description: Stock Status list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/StockStatus'
 *
 * /stockStatus/details-stockStatus/{id}:
 *   post:
 *     summary: Get Stock Status by ID
 *     tags: [StockStatus]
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
 *     responses:
 *       200:
 *         description: Stock Status details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                 data:
 *                   $ref: '#/components/schemas/StockStatus'
 *
 * /stockStatus/add-stockStatus:
 *   post:
 *     summary: Create Stock Status
 *     tags: [StockStatus]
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
 *             $ref: '#/components/schemas/StockStatusCreate'
 *     responses:
 *       201:
 *         description: Stock Status created successfully
 *
 * /stockStatus/update-stockStatus/{id}:
 *   put:
 *     summary: Update Stock Status
 *     tags: [StockStatus]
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
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/StockStatusUpdate'
 *     responses:
 *       200:
 *         description: Stock Status updated successfully
 *
 * /stockStatus/delete-stockStatus/{id}:
 *   delete:
 *     summary: Delete Stock Status
 *     tags: [StockStatus]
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
 *     responses:
 *       200:
 *         description: Stock Status deleted successfully
 */

router.all("*", authService.validate);

router.post("/search-stockStatus", (req, res, next) => {
    req.body.clientId = [req.user.clientId, 1000];
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-stockStatus/:id", (req, res, next) => {
    req.body.clientId = [req.user.clientId, 1000];
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-stockStatus",requestHandler(async (req) => {
        if (req.user.role !== "Super Admin") {
            throw AppError.forbidden(
                "You are not authorized to perform this action"
            );
        }

        req.body.code = String(req.body.code || "").trim();
        req.body.status = String(req.body.status || "").trim();

        await assertUniqueStockStatus({
            code: req.body.code,
            status: req.body.status,
        });

        req.body.nameCode = `${req.body.status} (${req.body.code})`;

        return addData(req);
    })
);

router.put("/update-stockStatus/:id", requestHandler(async (req) => {
        const existing = await prisma.MST_GBL_Stock_Status.findUnique({
            where: {
                id: req.params.id,
            },
            select: {
                code: true,
                status: true,
            },
        });

        if (!existing) {
            throw AppError.notFound("Stock Status not found");
        }

        const code =
            req.body.code !== undefined
                ? String(req.body.code).trim()
                : existing.code;

        const status =
            req.body.status !== undefined
                ? String(req.body.status).trim()
                : existing.status;

        req.body.code = code;
        req.body.status = status;

        await assertUniqueStockStatus({
            code,
            status,
            excludeId: req.params.id,
        });

        req.body.nameCode = `${status} (${code})`;

        return updateData(req);
    })
);

router.delete("/delete-stockStatus/:id?",requestHandler(softDeleteData)
);

module.exports = router;