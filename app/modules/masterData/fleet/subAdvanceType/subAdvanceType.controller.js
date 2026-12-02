const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const subAdvanceTypeService = require("./subAdvanceType.service");
const {
    validateAddSubAdvanceTypePayload,
    validateUpdateSubAdvanceTypePayload,
} = require("./subAdvanceType.validator");

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Sub_Advance_Type" });

/**
 * @swagger
 * components:
 *   schemas:
 *     SubAdvanceType:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         advanceTypeId:
 *           type: string
 *           format: uuid
 *         subAdvType:
 *           type: string
 *         withoutTripAllow:
 *           type: boolean
 *         previousTripAdvance:
 *           type: boolean
 *           description: Advance will be adjusted against previous trip.
 *         nextTripAdv:
 *           type: boolean
 *           description: Advance will be adjusted against next/new trip.
 *         budgeted:
 *           type: boolean
 *         perDayApproveLimit:
 *           type: integer
 *           minimum: 0
 *         advanceType:
 *           type: object
 *           nullable: true
 *       example:
 *         id: "c4250fae-3df0-4b85-82ed-10fb98aa9480"
 *         advanceTypeId: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *         subAdvType: "Cash"
 *         withoutTripAllow: false
 *         previousTripAdvance: false
 *         nextTripAdv: true
 *         budgeted: true
 *         perDayApproveLimit: 1500
 *
 *     SubAdvanceTypeCreate:
 *       type: object
 *       required:
 *         - advanceTypeId
 *         - subAdvType
 *       properties:
 *         advanceTypeId:
 *           type: string
 *           format: uuid
 *         subAdvType:
 *           type: string
 *         withoutTripAllow:
 *           type: boolean
 *           default: false
 *         previousTripAdvance:
 *           type: boolean
 *           default: false
 *         nextTripAdv:
 *           type: boolean
 *           default: false
 *         budgeted:
 *           type: boolean
 *           default: false
 *         perDayApproveLimit:
 *           type: integer
 *           minimum: 0
 *           default: 0
 *       example:
 *         advanceTypeId: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *         subAdvType: "Cash"
 *         withoutTripAllow: false
 *         previousTripAdvance: false
 *         nextTripAdv: true
 *         budgeted: true
 *         perDayApproveLimit: 1500
 *
 *     SubAdvanceTypeUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/SubAdvanceTypeCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Sub Advance Type
 *     description: Sub advance type management APIs
 */

/**
 * @swagger
 * paths:
 *   /subAdvanceType/search-subAdvanceType:
 *     post:
 *       summary: Get all sub advance types
 *       tags: [Sub Advance Type]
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
 *                     subAdvType: "Cash"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     advanceTypeId: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *                     nextTripAdv: true
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     advanceType: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of sub advance types
 *         401:
 *           description: Unauthorized
 *
 *   /subAdvanceType/details-subAdvanceType/{id}:
 *     post:
 *       summary: Get sub advance type by ID
 *       tags: [Sub Advance Type]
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
 *                     advanceType: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Sub advance type details
 *         401:
 *           description: Unauthorized
 *
 *   /subAdvanceType/add-subAdvanceType:
 *     post:
 *       summary: Add a new sub advance type
 *       tags: [Sub Advance Type]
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
 *               $ref: '#/components/schemas/SubAdvanceTypeCreate'
 *       responses:
 *         200:
 *           description: Sub advance type added successfully
 *         401:
 *           description: Unauthorized
 *
 *   /subAdvanceType/update-subAdvanceType/{id}:
 *     put:
 *       summary: Update sub advance type by ID
 *       tags: [Sub Advance Type]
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
 *               $ref: '#/components/schemas/SubAdvanceTypeUpdate'
 *       responses:
 *         200:
 *           description: Sub advance type updated successfully
 *         401:
 *           description: Unauthorized
 *
 *   /subAdvanceType/delete-subAdvanceType/{id}:
 *     delete:
 *       summary: Soft delete sub advance type by ID
 *       tags: [Sub Advance Type]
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
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *       responses:
 *         200:
 *           description: Sub advance type deleted successfully
 *         401:
 *           description: Unauthorized
 */

router.all("*", authService.validate);

router.post("/search-subAdvanceType", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-subAdvanceType/:id", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-subAdvanceType", requestHandler(async (req) => {
    validateAddSubAdvanceTypePayload(req.body);
    req.body.companyId = req.headers["company"];
    req.body.createdBy = req.user?.name || "System";
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return subAdvanceTypeService.addSubAdvanceType(req.body);
}));

router.put("/update-subAdvanceType/:id", requestHandler(async (req) => {
    if (req.body.id) {
        delete req.body.id;
    }

    validateUpdateSubAdvanceTypePayload(req.body);
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.companyId = req.headers["company"];
    req.body.updateBy = req.user?.name || "System";
    req.body.requestedByRole = req.user?.role;
    return subAdvanceTypeService.updateSubAdvanceType(req.params.id, req.body);
}));

router.delete("/delete-subAdvanceType/:id?", requestHandler(async (req) => {
    const ids = req.params.id
        ? [req.params.id]
        : Array.isArray(req.body?.ids) ? req.body.ids : [];
    return subAdvanceTypeService.deleteSubAdvanceType(ids, req.user);
}));

module.exports = router;
