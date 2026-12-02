const router = require("express").Router();
const authService = require("../../../../auth/auth.service");
const { requestHandler } = require("../../../../shared/http/reqHandler");
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

const fixedAssetInclude = {
    branch: true,
    store: true,
    vendor: true,
    item: true,
    po: true,
    gsrn: true,
    currentAssignedToEmployee: true,
    currentAssignedToUser: true,
    currentAssignedDepartment: true,
    currentAssignedLocation: true,
    currentAssignedStore: true,
    assignmentHistory: {
        include: {
            assignedToEmployee: true,
            assignedToUser: true,
            department: true,
            location: true,
            store: true,
        },
        orderBy: { assignmentDate: "desc" },
    },
};

const { fetchAllData, fetchById } = require("../../../../shared/helpers/masterCreator")({
    table: "ACT_FA_Register"
});

/**
 * @swagger
 * components:
 *   schemas:
 *     FixedAssetAssignmentHistory:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         assignmentDate:
 *           type: string
 *           format: date-time
 *         returnDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         assignedToEmployeeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         assignedToUserId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         assignedToName:
 *           type: string
 *           nullable: true
 *         departmentId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         locationId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         storeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         status:
 *           type: string
 *           example: "ASSIGNED"
 *         remarks:
 *           type: string
 *           nullable: true
 *         assignedToEmployee:
 *           type: object
 *           nullable: true
 *         assignedToUser:
 *           type: object
 *           nullable: true
 *         department:
 *           type: object
 *           nullable: true
 *         location:
 *           type: object
 *           nullable: true
 *         store:
 *           type: object
 *           nullable: true
 *     FixedAssetAssignRequest:
 *       type: object
 *       required:
 *         - employeeId
 *         - assignmentDate
 *       properties:
 *         employeeId:
 *           type: string
 *           format: uuid
 *           description: Employee to whom asset is being assigned
 *         assignmentDate:
 *           type: string
 *           format: date-time
 *           description: Date on which the assignment starts
 *       example:
 *         employeeId: "employee-uuid"
 *         assignmentDate: "2026-04-09T10:00:00.000Z"
 *     FixedAssetRegister:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         assetClassCode:
 *           type: string
 *         assetClassDescription:
 *           type: string
 *         assetCode:
 *           type: string
 *         assetLocation:
 *           type: string
 *         vendorName:
 *           type: string
 *         skuCode:
 *           type: string
 *         skuName:
 *           type: string
 *         grossBlock:
 *           type: number
 *           format: float
 *         netBlockClosing:
 *           type: number
 *           format: float
 *         isActive:
 *           type: boolean
 *         currentAssignedToName:
 *           type: string
 *           nullable: true
 *         currentAssignmentDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         assignmentHistory:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/FixedAssetAssignmentHistory'
 *
 * tags:
 *   - name: FixedAssetRegister
 *     description: FAR search and assignment history APIs
 *
 * /fixedAssetRegister/search-fixed-asset-register:
 *   post:
 *     summary: Search fixed asset register
 *     tags: [FixedAssetRegister]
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
 *               limit:
 *                 type: integer
 *               search:
 *                 type: object
 *                 additionalProperties:
 *                   type: string
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *     responses:
 *       200:
 *         description: Fixed asset register list
 * /fixedAssetRegister/details-fixed-asset-register/{id}:
 *   post:
 *     summary: Get fixed asset register details
 *     tags: [FixedAssetRegister]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Fixed asset register ID
 *         schema:
 *           type: string
 * /fixedAssetRegister/assign-fixed-asset/{id}:
 *   post:
 *     summary: Add assignment history for fixed asset
 *     tags: [FixedAssetRegister]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Fixed asset register ID
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/FixedAssetAssignRequest'
 *     responses:
 *       200:
 *         description: Fixed asset assignment saved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *                       example: "Fixed asset assignment saved successfully"
 *                     data:
 *                       $ref: '#/components/schemas/FixedAssetAssignmentHistory'
 *       400:
 *         description: assignmentDate is required
 *       404:
 *         description: Fixed asset register not found
 */

router.all("*", authService.validate);

router.post("/search-fixed-asset-register", (req, res, next) => {
    req.body.include = fixedAssetInclude;
    req.body.sortBy = req.body.sortBy || "createdAt";
    req.body.sortOrder = req.body.sortOrder || "desc";

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-fixed-asset-register/:id", (req, res, next) => {
    req.body.include = fixedAssetInclude;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post("/assign-fixed-asset/:id", requestHandler(async (req) => {
    const { id } = req.params;
    const companyId = req.headers["company"];
    const clientId = req.user.clientId;
    const {
        employeeId,
        assignmentDate,
    } = req.body;

    if (!employeeId) {
        throw AppError.badRequest("employeeId is required");
    }

    if (!assignmentDate) {
        throw AppError.badRequest("assignmentDate is required");
    }

    const asset = await prisma.ACT_FA_Register.findFirst({
        where: {
            id,
            companyId,
            clientId,
        },
        select: { id: true },
    });

    if (!asset) {
        throw AppError.notFound("Fixed asset register not found");
    }

    const history = await prisma.$transaction(async (tx) => {
        const employee = await tx.MST_ADM_Employee.findFirst({
            where: {
                id: employeeId,
                companyId,
                clientId,
            },
            select: {
                id: true,
                fullName: true,
                departmentId: true,
            },
        });

        if (!employee) {
            throw AppError.notFound("Employee not found");
        }

        const previousAssignment = await tx.ACT_FA_Assignment_History.findFirst({
            where: {
                fixedAssetRegisterId: id,
                companyId,
                clientId,
                returnDate: null,
            },
            orderBy: { assignmentDate: "desc" },
        });

        if (previousAssignment) {
            await tx.ACT_FA_Assignment_History.update({
                where: { id: previousAssignment.id },
                data: {
                    returnDate: new Date(assignmentDate),
                    status: "RETURNED",
                    updateBy: req.user.name || "System",
                    updateAt: new Date(),
                },
            });
        }

        const createdHistory = await tx.ACT_FA_Assignment_History.create({
            data: {
                fixedAssetRegisterId: id,
                assignmentDate: new Date(assignmentDate),
                assignedToEmployeeId: employee.id,
                assignedToName: employee.fullName || null,
                departmentId: employee.departmentId || null,
                status: "ASSIGNED",
                remarks: null,
                companyId,
                clientId,
                createdByRole: req.user.role,
                createdById: req.user.id,
                createdBy: req.user.name || "System",
            },
            include: {
                assignedToEmployee: true,
                assignedToUser: true,
                department: true,
                location: true,
                store: true,
            },
        });

        await tx.ACT_FA_Register.update({
            where: { id },
            data: {
                currentAssignedToEmployeeId: employee.id,
                currentAssignedToUserId: null,
                currentAssignedToName: employee.fullName || null,
                currentAssignedDepartmentId: employee.departmentId || null,
                currentAssignedLocationId: null,
                currentAssignedStoreId: null,
                currentAssignmentDate: new Date(assignmentDate),
                currentAssignmentRemarks: null,
                updateBy: req.user.name || "System",
                updateAt: new Date(),
            },
        });

        return createdHistory;
    });

    return {
        message: "Fixed asset assignment saved successfully",
        data: history,
    };
}));

module.exports = router;
