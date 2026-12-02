const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const skillMasterService = require("./skillMaster.service");

const {
    validateAddSkillMasterPayload,
    validateUpdateSkillMasterPayload,
} = require("./skillMaster.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ADM_Skill_Master_Header' });

/**
 * @swagger
 * components:
 *   schemas:
 *     SkillMasterDetailSkillSetInput:
 *       type: object
 *       required:
 *         - skillSetId
 *       properties:
 *         skillSetId:
 *           type: string
 *           format: uuid
 *       example:
 *         skillSetId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     SkillMasterDetailInput:
 *       type: object
 *       required:
 *         - workSubGroupId
 *       properties:
 *         workSubGroupId:
 *           type: string
 *           format: uuid
 *         skillDescription:
 *           type: string
 *           nullable: true
 *         skillSets:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SkillMasterDetailSkillSetInput'
 *       example:
 *         workSubGroupId: "7f7cf8a0-c704-4a83-83a9-f5d2cb3cc111"
 *         skillDescription: "Brake and clutch inspection skills"
 *         skillSets:
 *           - skillSetId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *           - skillSetId: "bdf8d1d1-9a84-46b5-a53f-4f73e6d86c42"
 *
 *     SkillMasterBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique identifier of the skill master record
 *         workGroupId:
 *           type: string
 *           format: uuid
 *           description: Work group identifier (MST_INV_Item_Group)
 *         companyId:
 *           type: string
 *           format: uuid
 *           description: Company identifier
 *         clientId:
 *           type: integer
 *           description: Client identifier
 *         isActive:
 *           type: boolean
 *           description: Active or inactive status
 *         createdByRole:
 *           type: string
 *           description: Role of creator
 *         createdById:
 *           type: string
 *           description: User ID of creator
 *         createdBy:
 *           type: string
 *           nullable: true
 *           description: Name of creator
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
 *           description: Soft delete flag
 *         details:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               workSubGroupId:
 *                 type: string
 *                 format: uuid
 *                 description: Work sub group identifier (MST_INV_Item_Sub_Group)
 *               skillDescription:
 *                 type: string
 *                 nullable: true
 *               skillSets:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                       format: uuid
 *                     skillSetId:
 *                       type: string
 *                       format: uuid
 *       example:
 *         id: "4dc35448-3a67-4719-aa8b-9fbad09fc123"
 *         workGroupId: "2f761f43-4e12-4ad4-9ba6-f56f4f762222"
 *         companyId: "0f6bfad0-b1f9-4d6c-8f35-b8a8a9893333"
 *         clientId: 1001
 *         isActive: true
 *         createdByRole: "Admin"
 *         createdById: "user-123"
 *         createdBy: "System Admin"
 *         createdAt: "2025-01-01T00:00:00Z"
 *         updateBy: "user-456"
 *         updateAt: "2025-01-05T12:00:00Z"
 *         deleted: false
 *         details:
 *           - id: "0f819f55-a0e8-4c5e-9ec6-a95a5de9fa71"
 *             workSubGroupId: "7f7cf8a0-c704-4a83-83a9-f5d2cb3cc111"
 *             skillDescription: "Brake and clutch inspection skills"
 *             skillSets:
 *               - id: "1f819f55-a0e8-4c5e-9ec6-a95a5de9fa72"
 *                 skillSetId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *
 *     SkillMasterCreate:
 *       type: object
 *       required:
 *         - workGroupId
 *       properties:
 *         workGroupId:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           format: uuid
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SkillMasterDetailInput'
 *       example:
 *         workGroupId: "2f761f43-4e12-4ad4-9ba6-f56f4f762222"
 *         details:
 *           - workSubGroupId: "7f7cf8a0-c704-4a83-83a9-f5d2cb3cc111"
 *             skillDescription: "Brake and clutch inspection skills"
 *             skillSets:
 *               - skillSetId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 *           - workSubGroupId: "7f7cf8a0-c704-4a83-83a9-f5d2cb3cc112"
 *             skillDescription: "Wheel alignment and balancing"
 *             skillSets:
 *               - skillSetId: "bdf8d1d1-9a84-46b5-a53f-4f73e6d86c42"
 *
 *     SkillMasterUpdate:
 *       type: object
 *       properties:
 *         workGroupId:
 *           type: string
 *           format: uuid
 *         isActive:
 *           type: boolean
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SkillMasterDetailInput'
 *       example:
 *         workGroupId: "2f761f43-4e12-4ad4-9ba6-f56f4f762222"
 *         isActive: true
 *         details:
 *           - workSubGroupId: "7f7cf8a0-c704-4a83-83a9-f5d2cb3cc111"
 *             skillDescription: "Updated brake and clutch inspection"
 *             skillSets:
 *               - skillSetId: "bdff18cc-3a70-4c82-9d79-c906029f5764"
 */

/**
 * @swagger
 * tags:
 *   name: SkillMaster
 *   description: Skill Master management
 */

/**
 * @swagger
 * paths:
 *   /skillMaster/search-skillMaster:
 *     post:
 *       summary: Get all skill master records with pagination, filter and search
 *       tags: [SkillMaster]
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
 *                   example: {}
 *                 filters:
 *                   type: object
 *                   example:
 *                     isActive: true
 *                     workGroupId: "2f761f43-4e12-4ad4-9ba6-f56f4f762222"
 *       responses:
 *         200:
 *           description: List of skill master records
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
 *                       $ref: '#/components/schemas/SkillMasterBase'
 *
 *   /skillMaster/details-skillMaster/{id}:
 *     post:
 *       summary: Get skill master by ID
 *       tags: [SkillMaster]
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
 *             format: uuid
 *           description: SkillMaster ID
 *       responses:
 *         200:
 *           description: Skill master details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SkillMasterBase'
 *
 *   /skillMaster/add-skillMaster:
 *     post:
 *       summary: Add a new skill master record
 *       tags: [SkillMaster]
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
 *               $ref: '#/components/schemas/SkillMasterCreate'
 *       responses:
 *         201:
 *           description: SkillMaster created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SkillMasterBase'
 *
 *   /skillMaster/update-skillMaster/{id}:
 *     put:
 *       summary: Update skill master by ID
 *       tags: [SkillMaster]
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
 *             format: uuid
 *           description: SkillMaster ID
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SkillMasterUpdate'
 *       responses:
 *         200:
 *           description: SkillMaster updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/SkillMasterBase'
 *
 *   /skillMaster/delete-skillMaster/{id}:
 *     delete:
 *       summary: Soft delete skill master by ID
 *       tags: [SkillMaster]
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
 *             format: uuid
 *           description: SkillMaster ID. Optional for single delete via path; for bulk delete send ids in request body.
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: SkillMaster deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 */

router.all('*', authService.validate);

router.post('/search-skillMaster', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-skillMaster/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-skillMaster', requestHandler(async (req) => {
    validateAddSkillMasterPayload(req.body);
    req.body.companyId = req.headers['company'];
    req.body.clientId = req.user.clientId;
    req.body.createdBy = req.user?.name || 'System';
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return skillMasterService.addSkillMaster(req.body);
}));

router.put('/update-skillMaster/:id', requestHandler(async (req) => {
    validateUpdateSkillMasterPayload(req.body);
    req.body.companyId = req.headers['company'];
    req.body.clientId = req.user.clientId;
    req.body.updateBy = req.user?.name || 'System';
    return skillMasterService.updateSkillMaster(req.params.id, req.body);
}));
router.delete('/delete-skillMaster/:id?', requestHandler(softDeleteData));

module.exports = router;
