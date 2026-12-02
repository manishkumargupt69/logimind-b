const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const workItemSkillMapping = require("./workItemSkillMapping.service");
const {
    validateAddMaintenanceWorkGroupPayload,
    validateUpdateMaintenanceWorkGroupPayload,
} = require("./workItemSkillMapping.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Work_Item_Skill_Mapping_Header" });

/**
 * @swagger
 * components:
 *   schemas:
 *
 *     MaintenanceWorkItemSkill:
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
 *     MaintenanceWorkItem:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         maintenanceWorkGroupId:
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
 *             $ref: '#/components/schemas/MaintenanceWorkItemSkill'
 *       example:
 *         id: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *         maintenanceWorkGroupId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *         workItemId: "c5c9739d-16f2-4f8c-a03a-48c1267e5501"
 *         workItemDescription: "Replace engine oil and filter"
 *         skills:
 *           - id: "6c488a4e-aafe-41c7-901c-1d249650d6a9"
 *             workItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *             skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     MaintenanceWorkGroup:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         workGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_INV_Item_Group
 *         maintenanceWorkItems:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MaintenanceWorkItem'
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
 *       example:
 *         id: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *         workGroupId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *         companyId: "26f49457-2878-4b5f-8437-9e7a61098340"
 *         clientId: 1001
 *         createdByRole: "ADMIN"
 *         createdById: "7f8a803d-76f8-4d28-bd6a-19f86cf7fd28"
 *         createdBy: "Fleet Admin"
 *         createdAt: "2026-05-19T10:00:00.000Z"
 *         updateBy: "Fleet Admin"
 *         updateAt: "2026-05-19T12:00:00.000Z"
 *         deleted: false
 *         maintenanceWorkItems:
 *           - id: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *             maintenanceWorkGroupId: "a1b2c3d4-1234-5678-abcd-ef1234567890"
 *             workItemId: "c5c9739d-16f2-4f8c-a03a-48c1267e5501"
 *             workItemDescription: "Replace engine oil and filter"
 *             skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *             labelId: "e1f2g3h4-5678-90ab-cdef-1234567890ab"
 *             timeTaken: 1.5
 *
 *     MaintenanceWorkItemSkillInput:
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
 *     MaintenanceWorkItemInput:
 *       type: object
 *       required:
 *         - workItemId
 *       properties:
 *         workItemId:
 *           type: string
 *           format: uuid
 *         workItemDescription:
 *           type: string
 *           nullable: true
 *         skills:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MaintenanceWorkItemSkillInput'
 *       example:
 *         workItemId: "c5c9739d-16f2-4f8c-a03a-48c1267e5501"
 *         workSubGroupId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *         workItemDescription: "Replace engine oil and filter"
 *         skillId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *         labelId: "e1f2g3h4-5678-90ab-cdef-1234567890ab"
 *         timeTaken: 1.5
 *
 *     MaintenanceWorkGroupCreate:
 *       type: object
 *       required:
 *         - workGroupId
 *       properties:
 *         workGroupId:
 *           type: string
 *           format: uuid
 *           description: Reference to MST_INV_Item_Group
 *         maintenanceWorkItems:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MaintenanceWorkItemInput'
 *       example:
 *         workGroupId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *
 *     MaintenanceWorkGroupUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/MaintenanceWorkGroupCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: workItemSkillMapping
 *     description: Maintenance work group management APIs (with nested work items and skills)
 */

/**
 * @swagger
 * paths:
 *   /workItemSkillMapping/search-workItemSkillMapping:
 *     post:
 *       summary: Get all maintenance work groups
 *       tags: [workItemSkillMapping]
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
 *                   example: {}
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     workGroupId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     workGroup: true
 *                     maintenanceWorkItems:
 *                       include:
 *                         skills:
 *                           include:
 *                             skill: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of maintenance work groups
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
 *                       $ref: '#/components/schemas/MaintenanceWorkGroup'
 *         401:
 *           description: Unauthorized
 *
 *   /workItemSkillMapping/details-workItemSkillMapping/{id}:
 *     post:
 *       summary: Get maintenance work group by ID
 *       tags: [workItemSkillMapping]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Maintenance work group ID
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
 *                     workGroup: true
 *                     maintenanceWorkItems:
 *                       include:
 *                         skills:
 *                           include:
 *                             skill: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Maintenance work group details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaintenanceWorkGroup'
 *         401:
 *           description: Unauthorized
 *
 *   /workItemSkillMapping/add-workItemSkillMapping:
 *     post:
 *       summary: Add a new maintenance work group with nested work items and skills
 *       tags: [workItemSkillMapping]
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
 *               $ref: '#/components/schemas/MaintenanceWorkGroupCreate'
 *       responses:
 *         201:
 *           description: Maintenance work group created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaintenanceWorkGroup'
 *         401:
 *           description: Unauthorized
 *
 *   /workItemSkillMapping/update-workItemSkillMapping/{id}:
 *     put:
 *       summary: Update maintenance work group by ID (replaces all nested work items and skills)
 *       tags: [workItemSkillMapping]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Maintenance work group ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MaintenanceWorkGroupUpdate'
 *       responses:
 *         200:
 *           description: Maintenance work group updated successfully (work items and skills replaced)
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaintenanceWorkGroup'
 *         401:
 *           description: Unauthorized
 *
 *   /workItemSkillMapping/delete-workItemSkillMapping/{id}:
 *     delete:
 *       summary: Soft delete work item skill mapping by ID
 *       tags: [workItemSkillMapping]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Work item skill mapping ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Work item skill mapping deleted successfully
 *         401:
 *           description: Unauthorized
 */

router.all("*", authService.validate);

router.post("/search-workItemSkillMapping", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-workItemSkillMapping/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-workItemSkillMapping", requestHandler(async (req) => {
    validateAddMaintenanceWorkGroupPayload(req.body);
    req.body.companyId = req.headers["company"];
    req.body.createdBy = req.user.name;
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.createdByRole = req.user.role;
    req.body.createdById = req.user.id;
    return workItemSkillMapping.addMaintenanceWorkGroup(req);
}));

router.put("/update-workItemSkillMapping/:id", requestHandler(async (req) => {

    validateUpdateMaintenanceWorkGroupPayload(req.body);
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.companyId = req.headers["company"];
    req.body.updateBy = req.user.name;
    req.body.requestedByRole = req.user.role;
    return workItemSkillMapping.updateMaintenanceWorkGroup(req);
}));

router.delete("/delete-workItemSkillMapping/:id?", requestHandler(softDeleteData));

module.exports = router;