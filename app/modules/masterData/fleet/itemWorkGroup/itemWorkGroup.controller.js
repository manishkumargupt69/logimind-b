const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");
const itemWorkGroupService = require("./itemWorkGroup.service");
const {
    validateAddItemWorkGroupPayload,
    validateUpdateItemWorkGroupPayload,
} = require("./itemWorkGroup.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Item_Work_Group" });

/**
 * @swagger
 * components:
 *   schemas:
 *     ItemWorkGroup:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         itemWorkGroupId:
 *           type: string
 *           format: uuid
 *           description: Quick code ID for item work group.
 *         description:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *         itemWorkGroup:
 *           type: object
 *           nullable: true
 *       example:
 *         id: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *         itemWorkGroupId: "1fdc4ac9-f663-4f8d-96e5-3b49d771c231"
 *         description: "Engine related work"
 *         isActive: true
 *     ItemWorkGroupCreate:
 *       type: object
 *       required:
 *         - itemWorkGroupId
 *       properties:
 *         itemWorkGroupId:
 *           type: string
 *           format: uuid
 *         description:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *           default: true
 *       example:
 *         itemWorkGroupId: "1fdc4ac9-f663-4f8d-96e5-3b49d771c231"
 *         description: "Engine related work"
 *         isActive: true
 *     ItemWorkGroupUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/ItemWorkGroupCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Item Work Group
 *     description: Item work group management APIs
 */

/**
 * @swagger
 * paths:
 *   /itemWorkGroup/search-itemWorkGroup:
 *     post:
 *       summary: Get all item work groups
 *       tags: [Item Work Group]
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
 *                 limit:
 *                   type: integer
 *                 search:
 *                   type: object
 *                   additionalProperties: true
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     itemWorkGroup: true
 *                     subGroups: true
 *       responses:
 *         200:
 *           description: List of item work groups
 *   /itemWorkGroup/details-itemWorkGroup/{id}:
 *     post:
 *       summary: Get item work group by ID
 *       tags: [Item Work Group]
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
 *           description: Item work group details
 *   /itemWorkGroup/add-itemWorkGroup:
 *     post:
 *       summary: Add a new item work group
 *       tags: [Item Work Group]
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
 *               $ref: '#/components/schemas/ItemWorkGroupCreate'
 *       responses:
 *         200:
 *           description: Item work group added successfully
 *   /itemWorkGroup/update-itemWorkGroup/{id}:
 *     put:
 *       summary: Update item work group by ID
 *       tags: [Item Work Group]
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
 *               $ref: '#/components/schemas/ItemWorkGroupUpdate'
 *       responses:
 *         200:
 *           description: Item work group updated successfully
 *   /itemWorkGroup/delete-itemWorkGroup/{id}:
 *     delete:
 *       summary: Soft delete item work group by ID
 *       tags: [Item Work Group]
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
 *       responses:
 *         200:
 *           description: Item work group deleted successfully
 */

router.all("*", authService.validate);

router.post("/search-itemWorkGroup", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-itemWorkGroup/:id", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-itemWorkGroup", requestHandler(async (req) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can create Item Work Groups");
    }
    validateAddItemWorkGroupPayload(req.body);
    req.body.companyId = null;
    req.body.createdBy = req.user?.name || "System";
    req.body.clientId = 1000;
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return itemWorkGroupService.addItemWorkGroup(req.body);
}));

router.put("/update-itemWorkGroup/:id", requestHandler(async (req) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can update Item Work Groups");
    }
    if (req.body.id) {
        delete req.body.id;
    }

    validateUpdateItemWorkGroupPayload(req.body);
    req.body.clientId = 1000;
    req.body.companyId = null;
    req.body.updateBy = req.user?.name || "System";
    req.body.requestedByRole = req.user?.role;
    return itemWorkGroupService.updateItemWorkGroup(req.params.id, req.body);
}));

router.delete("/delete-itemWorkGroup/:id?", (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can delete Item Work Groups");
    }
    return requestHandler(softDeleteData)(req, res, next);
});

module.exports = router;
