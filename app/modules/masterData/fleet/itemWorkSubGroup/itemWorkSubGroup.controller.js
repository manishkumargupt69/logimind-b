const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");
const itemWorkSubGroupService = require("./itemWorkSubGroup.service");
const {
    validateAddItemWorkSubGroupPayload,
    validateUpdateItemWorkSubGroupPayload,
} = require("./itemWorkSubGroup.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Item_Work_Sub_Group" });

/**
 * @swagger
 * components:
 *   schemas:
 *     ItemWorkSubGroup:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         itemWorkGroupMasterId:
 *           type: string
 *           format: uuid
 *         itemWorkSubGroupId:
 *           type: string
 *           format: uuid
 *           description: Quick code ID for item work sub group.
 *         description:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *         itemWorkGroupMaster:
 *           type: object
 *           nullable: true
 *         itemWorkSubGroup:
 *           type: object
 *           nullable: true
 *       example:
 *         id: "c4250fae-3df0-4b85-82ed-10fb98aa9480"
 *         itemWorkGroupMasterId: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *         itemWorkSubGroupId: "e51ae53d-f61f-4cbd-b5e5-df3406767973"
 *         description: "Fuel injection work"
 *         isActive: true
 *     ItemWorkSubGroupCreate:
 *       type: object
 *       required:
 *         - itemWorkGroupMasterId
 *         - itemWorkSubGroupId
 *       properties:
 *         itemWorkGroupMasterId:
 *           type: string
 *           format: uuid
 *         itemWorkSubGroupId:
 *           type: string
 *           format: uuid
 *         description:
 *           type: string
 *           nullable: true
 *         isActive:
 *           type: boolean
 *           default: true
 *       example:
 *         itemWorkGroupMasterId: "7d3c2d0c-9b4b-4f99-9da2-e42209a6c85d"
 *         itemWorkSubGroupId: "e51ae53d-f61f-4cbd-b5e5-df3406767973"
 *         description: "Fuel injection work"
 *         isActive: true
 *     ItemWorkSubGroupUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/ItemWorkSubGroupCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Item Work Sub Group
 *     description: Item work sub group management APIs
 */

/**
 * @swagger
 * paths:
 *   /itemWorkSubGroup/search-itemWorkSubGroup:
 *     post:
 *       summary: Get all item work sub groups
 *       tags: [Item Work Sub Group]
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
 *                     itemWorkGroupMaster: true
 *                     itemWorkSubGroup: true
 *       responses:
 *         200:
 *           description: List of item work sub groups
 *   /itemWorkSubGroup/details-itemWorkSubGroup/{id}:
 *     post:
 *       summary: Get item work sub group by ID
 *       tags: [Item Work Sub Group]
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
 *           description: Item work sub group details
 *   /itemWorkSubGroup/add-itemWorkSubGroup:
 *     post:
 *       summary: Add a new item work sub group
 *       tags: [Item Work Sub Group]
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
 *               $ref: '#/components/schemas/ItemWorkSubGroupCreate'
 *       responses:
 *         200:
 *           description: Item work sub group added successfully
 *   /itemWorkSubGroup/update-itemWorkSubGroup/{id}:
 *     put:
 *       summary: Update item work sub group by ID
 *       tags: [Item Work Sub Group]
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
 *               $ref: '#/components/schemas/ItemWorkSubGroupUpdate'
 *       responses:
 *         200:
 *           description: Item work sub group updated successfully
 *   /itemWorkSubGroup/delete-itemWorkSubGroup/{id}:
 *     delete:
 *       summary: Soft delete item work sub group by ID
 *       tags: [Item Work Sub Group]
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
 *           description: Item work sub group deleted successfully
 */

router.all("*", authService.validate);

router.post("/search-itemWorkSubGroup", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-itemWorkSubGroup/:id", (req, res, next) => {
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.deleted = false;
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-itemWorkSubGroup", requestHandler(async (req) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can create Item Work Sub Groups");
    }
    validateAddItemWorkSubGroupPayload(req.body);
    req.body.companyId = null;
    req.body.createdBy = req.user?.name || "System";
    req.body.clientId = 1000;
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return itemWorkSubGroupService.addItemWorkSubGroup(req.body);
}));

router.put("/update-itemWorkSubGroup/:id", requestHandler(async (req) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can update Item Work Sub Groups");
    }
    if (req.body.id) {
        delete req.body.id;
    }

    validateUpdateItemWorkSubGroupPayload(req.body);
    req.body.clientId = 1000;
    req.body.companyId = null;
    req.body.updateBy = req.user?.name || "System";
    req.body.requestedByRole = req.user?.role;
    return itemWorkSubGroupService.updateItemWorkSubGroup(req.params.id, req.body);
}));

router.delete("/delete-itemWorkSubGroup/:id?", (req, res, next) => {
    if (req.user?.role !== "Super Admin") {
        throw AppError.forbidden("Only Super Admin can delete Item Work Sub Groups");
    }
    return requestHandler(softDeleteData)(req, res, next);
});

module.exports = router;
