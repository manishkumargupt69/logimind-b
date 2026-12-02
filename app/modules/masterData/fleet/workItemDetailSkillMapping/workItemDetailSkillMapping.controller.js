const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const workItemService = require("./workItemDetailSkillMapping.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Work_Item_Skill_Mapping_Detail" });

/**
 * @swagger
 * components:
 *   schemas:
 *
 *     WorkItemMappingSkill:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         workItemId:
 *           type: string
 *           format: uuid
 *         skillId:
 *           type: string
 *           format: uuid
 *         skill:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *       example:
 *         id: "6c488a4e-aafe-41c7-901c-1d249650d6a9"
 *         workItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *         skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     WorkItemMapping:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         maintenanceWorkGroupId:
 *           type: string
 *           format: uuid
 *         workSubGroupId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: Reference to MST_INV_Item_Sub_Group
 *         workItemId:
 *           type: string
 *           format: uuid
 *         workItemDescription:
 *           type: string
 *           nullable: true
 *         skills:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/WorkItemMappingSkill'
 *       example:
 *         id: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *         maintenanceWorkGroupId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *         workSubGroupId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *         workItemId: "c5c9739d-16f2-4f8c-a03a-48c1267e5501"
 *         workItemDescription: "Replace engine oil and filter"
 *         skills:
 *           - id: "6c488a4e-aafe-41c7-901c-1d249650d6a9"
 *             workItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *             skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     WorkItemMappingSkillInput:
 *       type: object
 *       required:
 *         - skillId
 *       properties:
 *         skillId:
 *           type: string
 *           format: uuid
 *       example:
 *         skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     WorkItemMappingCreate:
 *       type: object
 *       required:
 *         - maintenanceWorkGroupId
 *         - workItemId
 *       properties:
 *         maintenanceWorkGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_FLT_Work_Item_Skill_Mapping_Header
 *         workSubGroupId:
 *           type: string
 *           format: uuid
 *         workItemId:
 *           type: string
 *           format: uuid
 *         workItemDescription:
 *           type: string
 *           nullable: true
 *         skills:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/WorkItemMappingSkillInput'
 *       example:
 *         maintenanceWorkGroupId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *         workSubGroupId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *         workItemId: "c5c9739d-16f2-4f8c-a03a-48c1267e5501"
 *         workItemDescription: "Replace engine oil and filter"
 *         skills:
 *           - skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     WorkItemMappingUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/WorkItemMappingCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Work Item Details Skill Mapping
 *     description: Work item + skill mapping management APIs (nested under a maintenance work group)
 */

/**
 * @swagger
 * paths:
 *   /workItemDetailSkillMapping/search-workItem:
 *     post:
 *       summary: Get all work item mappings
 *       tags: [Work Item Details Skill Mapping]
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
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     maintenanceWorkGroupId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     workSubGroup: true
 *                     workItem: true
 *                     skills:
 *                       include:
 *                         skill: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of work item mappings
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
 *                       $ref: '#/components/schemas/WorkItemMapping'
 *         401:
 *           description: Unauthorized
 *
 *   /workItemDetailSkillMapping/details-workItem/{id}:
 *     post:
 *       summary: Get work item mapping by ID
 *       tags: [Work Item Details Skill Mapping]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Work item mapping ID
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
 *                     workSubGroup: true
 *                     workItem: true
 *                     skills:
 *                       include:
 *                         skill: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Work item mapping details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/WorkItemMapping'
 *         401:
 *           description: Unauthorized
 *
 *   /workItemDetailSkillMapping/add-workItem:
 *     post:
 *       summary: Add a new work item mapping (with nested skills) under a maintenance work group
 *       tags: [Work Item Details Skill Mapping]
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
 *               $ref: '#/components/schemas/WorkItemMappingCreate'
 *       responses:
 *         201:
 *           description: Work item mapping created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/WorkItemMapping'
 *         400:
 *           description: Validation failed
 *         401:
 *           description: Unauthorized
 *
 *   /workItemDetailSkillMapping/update-workItem/{id}:
 *     put:
 *       summary: Update work item mapping by ID (replaces nested skills)
 *       tags: [Work Item Details Skill Mapping]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Work item mapping ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/WorkItemMappingUpdate'
 *       responses:
 *         200:
 *           description: Work item mapping updated successfully (skills replaced)
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/WorkItemMapping'
 *         400:
 *           description: Validation failed
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: Work item mapping not found
 *
 *   /workItemDetailSkillMapping/delete-workItem/{id}:
 *     delete:
 *       summary: Delete work item mapping by ID
 *       tags: [Work Item Details Skill Mapping]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Work item mapping ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Work item mapping deleted successfully
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: Work item mapping not found
 */

router.all("*", authService.validate);

router.post("/search-workItem", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-workItem/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-workItem", requestHandler(async (req) => {
  req.body.createdBy = req.user.name;
  req.body.createdById = req.user.id;
  req.body.createdByRole = req.user.role;
  req.body.clientId = req.user.clientId;
  req.body.companyId = req.headers['company'];
  return workItemService.addWorkItem(req);
}));

router.put("/update-workItem/:id", requestHandler(async (req) => {
  req.body.updateBy = req.user.id;
  req.body.updateAt = new Date();
  return workItemService.updateWorkItem(req);
}));

router.delete("/delete-workItem/:id", requestHandler(softDeleteData));

module.exports = router;