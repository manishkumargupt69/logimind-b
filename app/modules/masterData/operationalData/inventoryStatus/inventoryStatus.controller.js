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
    table: "MST_GBL_Inventory_Status",
});

const assertUniqueInventoryStatus = async ({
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

    const duplicate = await prisma.MST_GBL_Inventory_Status.findFirst({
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
            "Inventory Status with the same code and status already exists"
        );
    }
};

/**
 * @swagger
 * components:
 *   schemas:
 *     InventoryStatus:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         code:
 *           type: string
 *         status:
 *           type: string
 *         description:
 *           type: string
 *         saleable:
 *           type: boolean
 *         usable:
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
 *       example:
 *         id: "8f7c1d7e-b9b4-4b35-9e65-0e3d77dcb123"
 *         code: "SALE"
 *         status: "Saleable"
 *         description: "Available for sale"
 *         saleable: true
 *         usable: true
 *         clientId: 1001
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "Super Admin"
 *         createdAt: "2026-01-01T10:00:00Z"
 *
 *     InventoryStatusCreate:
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
 *         saleable:
 *           type: boolean
 *         usable:
 *           type: boolean
 *       example:
 *         code: "SALE"
 *         status: "Saleable"
 *         description: "Available for sale"
 *         saleable: true
 *         usable: true
 *
 *     InventoryStatusUpdate:
 *       type: object
 *       properties:
 *         code:
 *           type: string
 *         status:
 *           type: string
 *         description:
 *           type: string
 *         saleable:
 *           type: boolean
 *         usable:
 *           type: boolean
 *       example:
 *         code: "HOLD"
 *         status: "On Hold"
 *         description: "Inventory on hold"
 *         saleable: false
 *         usable: true
 */

/**
 * @swagger
 * tags:
 *   - name: InventoryStatus
 *     description: Inventory Status Master management
 */

/**
 * @swagger
 * /inventoryStatus/search-inventoryStatus:
 *   post:
 *     summary: Get all Inventory Status records
 *     tags: [InventoryStatus]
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
 *         description: Inventory Status list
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
 *                     $ref: '#/components/schemas/InventoryStatus'
 *
 * /inventoryStatus/details-inventoryStatus/{id}:
 *   post:
 *     summary: Get Inventory Status by ID
 *     tags: [InventoryStatus]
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
 *         description: Inventory Status details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                 data:
 *                   $ref: '#/components/schemas/InventoryStatus'
 *
 * /inventoryStatus/add-inventoryStatus:
 *   post:
 *     summary: Create Inventory Status
 *     tags: [InventoryStatus]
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
 *             $ref: '#/components/schemas/InventoryStatusCreate'
 *     responses:
 *       201:
 *         description: Inventory Status created successfully
 *
 * /inventoryStatus/update-inventoryStatus/{id}:
 *   put:
 *     summary: Update Inventory Status
 *     tags: [InventoryStatus]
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
 *             $ref: '#/components/schemas/InventoryStatusUpdate'
 *     responses:
 *       200:
 *         description: Inventory Status updated successfully
 *
 * /inventoryStatus/delete-inventoryStatus/{id}:
 *   delete:
 *     summary: Delete Inventory Status
 *     tags: [InventoryStatus]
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
 *         description: Inventory Status deleted successfully
 */

router.all("*", authService.validate);

router.post("/search-inventoryStatus", (req, res, next) => {
    req.body.clientId = [req.user.clientId, 1000];
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-inventoryStatus/:id", (req, res, next) => {
    req.body.clientId = [req.user.clientId, 1000];
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-inventoryStatus",requestHandler(async (req) => {
        if (req.user.role !== "Super Admin") {
            throw AppError.forbidden(
                "You are not authorized to perform this action"
            );
        }

        req.body.code = String(req.body.code || "").trim();
        req.body.status = String(req.body.status || "").trim();

        await assertUniqueInventoryStatus({
            code: req.body.code,
            status: req.body.status,
        });

        req.body.nameCode = `${req.body.status} (${req.body.code})`;

        return addData(req);
    })
);

router.put("/update-inventoryStatus/:id", requestHandler(async (req) => {
        const existing = await prisma.MST_GBL_Inventory_Status.findUnique({
            where: {
                id: req.params.id,
            },
            select: {
                code: true,
                status: true,
            },
        });

        if (!existing) {
            throw AppError.notFound("Inventory Status not found");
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

        await assertUniqueInventoryStatus({
            code,
            status,
            excludeId: req.params.id,
        });

        req.body.nameCode = `${status} (${code})`;
        return updateData(req);
    })
);

router.delete( "/delete-inventoryStatus/:id?", requestHandler(softDeleteData)
);

module.exports = router;