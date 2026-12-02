const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const advanceTypeService = require("./advanceType.service");
const {
    validateAddAdvanceTypePayload,
    validateUpdateAdvanceTypePayload,
} = require("./advanceType.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Advance_Type" });

/**
 * @swagger
 * components:
 *   schemas:
 *     AdvanceType:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         advanceTypeId:
 *           type: string
 *           format: uuid
 *           description: Quick code ID for advance type.
 *         advanceType:
 *           type: object
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         companyId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         clientId:
 *           type: integer
 *         subAdvTypes:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SubAdvanceType'
 *       example:
 *         id: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *         advanceTypeId: "1fdc4ac9-f663-4f8d-96e5-3b49d771c231"
 *         description: "Advance issued for trip expenses"
 *         companyId: "26f49457-2878-4b5f-8437-9e7a61098340"
 *         clientId: 1001
 *
 *     AdvanceTypeCreate:
 *       type: object
 *       required:
 *         - advanceTypeId
 *       properties:
 *         advanceTypeId:
 *           type: string
 *           format: uuid
 *           description: Quick code ID for advance type.
 *         description:
 *           type: string
 *           nullable: true
 *       example:
 *         advanceTypeId: "1fdc4ac9-f663-4f8d-96e5-3b49d771c231"
 *         description: "Advance issued for trip expenses"
 *
 *     AdvanceTypeUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/AdvanceTypeCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Advance Type
 *     description: Advance type management APIs
 */

/**
 * @swagger
 * paths:
 *   /advanceType/search-advanceType:
 *     post:
 *       summary: Get all advance types
 *       tags: [Advance Type]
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
 *                     advanceType:
 *                       codeValue: "Trip"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     advanceTypeId: "1fdc4ac9-f663-4f8d-96e5-3b49d771c231"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     subAdvTypes: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of advance types
 *         401:
 *           description: Unauthorized
 *
 *   /advanceType/details-advanceType/{id}:
 *     post:
 *       summary: Get advance type by ID
 *       tags: [Advance Type]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Advance type ID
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
 *                     subAdvTypes: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Advance type details
 *         401:
 *           description: Unauthorized
 *
 *   /advanceType/add-advanceType:
 *     post:
 *       summary: Add a new advance type
 *       tags: [Advance Type]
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
 *               $ref: '#/components/schemas/AdvanceTypeCreate'
 *       responses:
 *         200:
 *           description: Advance type added successfully
 *         401:
 *           description: Unauthorized
 *
 *   /advanceType/update-advanceType/{id}:
 *     put:
 *       summary: Update advance type by ID
 *       tags: [Advance Type]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Advance type ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AdvanceTypeUpdate'
 *       responses:
 *         200:
 *           description: Advance type updated successfully
 *         401:
 *           description: Unauthorized
 *
 *   /advanceType/delete-advanceType/{id}:
 *     delete:
 *       summary: Soft delete advance type by ID
 *       tags: [Advance Type]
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
 *           description: Advance type deleted successfully
 *         401:
 *           description: Unauthorized
 */

router.all("*", authService.validate);

router.post("/search-advanceType", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-advanceType/:id", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-advanceType", requestHandler(async (req) => {
    validateAddAdvanceTypePayload(req.body);
    req.body.companyId = req.headers["company"];
    req.body.createdBy = req.user?.name || "System";
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return advanceTypeService.addAdvanceType(req.body);
}));

router.put("/update-advanceType/:id", requestHandler(async (req) => {
    if (req.body.id) {
        delete req.body.id;
    }

    validateUpdateAdvanceTypePayload(req.body);
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.companyId = req.headers["company"];
    req.body.updateBy = req.user?.name || "System";
    req.body.requestedByRole = req.user?.role;
    return advanceTypeService.updateAdvanceType(req.params.id, req.body);
}));

router.delete("/delete-advanceType/:id?", requestHandler(softDeleteData));

module.exports = router;
