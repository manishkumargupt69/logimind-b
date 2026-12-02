const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const mechanicMasterService = require("./mechanicMaster.service");
const {
    validateAddMechanicMasterPayload,
    validateUpdateMechanicMasterPayload,
} = require("./mechanicMaster.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Mechanic_Master" });

/**
 * @swagger
 * components:
 *   schemas:
 *     MechanicSkillMatrix:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         mechanicId:
 *           type: string
 *           format: uuid
 *         workSubGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_INV_Item_Sub_Group
 *         skillLevelId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_GBL_GeneralCode (MechanicSkillLevel)
 *         fromDate:
 *           type: string
 *           format: date-time
 *         toDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         workSubGroup:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         skillLevel:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *       example:
 *         id: "24b6e4c6-6b97-4787-a45d-c76de2d99bd5"
 *         mechanicId: "28d3dcfd-b974-4834-a127-6991fcd53ce7"
 *         workSubGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *         skillLevelId: "a6d7fd1f-b5e0-47dc-b067-8f299f7d07a2"
 *         fromDate: "2026-05-19T00:00:00.000Z"
 *         toDate: "2026-12-31T00:00:00.000Z"
 *
 *     MechanicSkillMatrixInput:
 *       type: object
 *       required:
 *         - workSubGroupId
 *         - skillLevelId
 *         - fromDate
 *       properties:
 *         workSubGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_INV_Item_Sub_Group
 *         skillLevelId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_GBL_GeneralCode (MechanicSkillLevel)
 *         fromDate:
 *           type: string
 *           format: date-time
 *         toDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         workSubGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *         skillLevelId: "a6d7fd1f-b5e0-47dc-b067-8f299f7d07a2"
 *         fromDate: "2026-05-19T00:00:00.000Z"
 *         toDate: "2026-12-31T00:00:00.000Z"
 *
 *     MechanicMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         mechanicTypeId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_GBL_GeneralCode (Own / Market)
 *         mechanicType:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         vendorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Required if mechanic type is Market
 *         vendor:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         vendorTeamId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Required if mechanic type is Market
 *         vendorTeam:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         employeeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Required if mechanic type is Own
 *         employee:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         name:
 *           type: string
 *         email:
 *           type: string
 *           nullable: true
 *         phone:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *         companyId:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *           nullable: true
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
 *         skillMatrix:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MechanicSkillMatrix'
 *       example:
 *         id: "28d3dcfd-b974-4834-a127-6991fcd53ce7"
 *         mechanicTypeId: "f4g7b3c9-0h5d-4f9a-9g3e-4d8i0j1k2l3m"
 *         vendorId: "d2e5f1a9-8c3b-4c9a-9f1e-2b6f8c9d7a4e"
 *         vendorTeamId: "e3f6a2b8-9d4c-4e8b-8f2d-3c7g9h0i1j2k"
 *         employeeId: null
 *         name: "Rakesh Sharma"
 *         email: "rakesh.sharma@example.com"
 *         phone: "9876543210"
 *         isActive: true
 *         companyId: "26f49457-2878-4b5f-8437-9e7a61098340"
 *         clientId: 1001
 *         createdByRole: "ADMIN"
 *         createdById: "7f8a803d-76f8-4d28-bd6a-19f86cf7fd28"
 *         createdBy: "Fleet Admin"
 *         createdAt: "2026-05-19T10:00:00.000Z"
 *         updateBy: null
 *         updateAt: null
 *         deleted: false
 *         skillMatrix:
 *           - workSubGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *             skillLevelId: "a6d7fd1f-b5e0-47dc-b067-8f299f7d07a2"
 *             fromDate: "2026-05-19T00:00:00.000Z"
 *             toDate: "2026-12-31T00:00:00.000Z"
 *
 *     MechanicMasterCreate:
 *       type: object
 *       required:
 *         - mechanicTypeId
 *         - name
 *       properties:
 *         mechanicTypeId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_GBL_GeneralCode (Own / Market)
 *         vendorId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Required if mechanic type is Market
 *         vendorTeamId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Required if mechanic type is Market
 *         employeeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Required if mechanic type is Own
 *         name:
 *           type: string
 *         email:
 *           type: string
 *           nullable: true
 *         phone:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *           default: true
 *         skillMatrix:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MechanicSkillMatrixInput'
 *       example:
 *         mechanicTypeId: "f4g7b3c9-0h5d-4f9a-9g3e-4d8i0j1k2l3m"
 *         vendorId: "d2e5f1a9-8c3b-4c9a-9f1e-2b6f8c9d7a4e"
 *         vendorTeamId: "e3f6a2b8-9d4c-4e8b-8f2d-3c7g9h0i1j2k"
 *         employeeId: null
 *         name: "Rakesh Sharma"
 *         email: "rakesh.sharma@example.com"
 *         phone: "9876543210"
 *         isActive: true
 *         skillMatrix:
 *           - workSubGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *             skillLevelId: "a6d7fd1f-b5e0-47dc-b067-8f299f7d07a2"
 *             fromDate: "2026-05-19T00:00:00.000Z"
 *             toDate: "2026-12-31T00:00:00.000Z"
 *
 *     MechanicMasterUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/MechanicMasterCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Mechanic Master
 *     description: Mechanic master management APIs
 */

/**
 * @swagger
 * paths:
 *   /mechanicMaster/search-mechanicMaster:
 *     post:
 *       summary: Get all mechanic masters
 *       tags: [Mechanic Master]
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
 *                   example:
 *                     name: "Rakesh"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     mechanicTypeId: "f4g7b3c9-0h5d-4f9a-9g3e-4d8i0j1k2l3m"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     mechanicType: true
 *                     employee: true
 *                     vendor: true
 *                     vendorTeam: true
 *                     skillMatrix:
 *                       include:
 *                         workGroup: true
 *                         skillLevel: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of mechanic masters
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
 *                       $ref: '#/components/schemas/MechanicMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /mechanicMaster/details-mechanicMaster/{id}:
 *     post:
 *       summary: Get mechanic master by ID
 *       tags: [Mechanic Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Mechanic master ID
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
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     mechanicType: true
 *                     employee: true
 *                     vendor: true
 *                     vendorTeam: true
 *                     skillMatrix:
 *                       include:
 *                         workGroup: true
 *                         skillLevel: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Mechanic master details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MechanicMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /mechanicMaster/add-mechanicMaster:
 *     post:
 *       summary: Add a new mechanic master with optional skill matrix
 *       tags: [Mechanic Master]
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
 *               $ref: '#/components/schemas/MechanicMasterCreate'
 *       responses:
 *         201:
 *           description: Mechanic master created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MechanicMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /mechanicMaster/update-mechanicMaster/{id}:
 *     put:
 *       summary: Update mechanic master by ID (replaces all skill matrix entries)
 *       tags: [Mechanic Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Mechanic master ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MechanicMasterUpdate'
 *       responses:
 *         200:
 *           description: Mechanic master updated successfully (skill matrix replaced)
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MechanicMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /mechanicMaster/delete-mechanicMaster/{id}:
 *     delete:
 *       summary: Soft delete mechanic master by ID
 *       tags: [Mechanic Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Mechanic master ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *                 id:
 *                   type: string
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: Mechanic master deleted successfully
 *         401:
 *           description: Unauthorized
 */

router.all("*", authService.validate);

router.post("/search-mechanicMaster", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-mechanicMaster/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-mechanicMaster", requestHandler(async (req) => {
    validateAddMechanicMasterPayload(req.body);
    req.body.companyId = req.headers["company"];
    req.body.createdBy = req.user?.name || "System";
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return mechanicMasterService.addMechanicMaster(req.body);
}));

router.put("/update-mechanicMaster/:id", requestHandler(async (req) => {
    if (req.body.id) {
        delete req.body.id;
    }

    validateUpdateMechanicMasterPayload(req.body);
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.companyId = req.headers["company"];
    req.body.updateBy = req.user?.name || "System";
    req.body.requestedByRole = req.user?.role;
    return mechanicMasterService.updateMechanicMaster(req.body, req.params.id);
}));

router.delete("/delete-mechanicMaster/:id?", requestHandler(softDeleteData));

module.exports = router;