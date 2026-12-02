const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const { validateSupportTicketSetupPayload } = require("./subProcess.validator");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ST_SubProcess' });

/**
 * @swagger
 * components:
 *   schemas:
 *     MS_ST_SubProcess:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         applicationId:
 *           type: string
 *           format: uuid
 *         process:
 *           type: string
 *         subProcess:
 *           type: string
 *         L1SupportPerson:
 *           type: string
 *         L2SupportPerson:
 *           type: string
 *         L3SupportPerson:
 *           type: string
 *         L1ResolutionTime:
 *           type: integer
 *         L2ResolutionTime:
 *           type: integer
 *         L3ResolutionTime:
 *           type: integer
 *         remarks:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         updateBy:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         applicationId: "app-uuid"
 *         process: "Onboarding"
 *         subProcess: "User Creation"
 *         L1SupportPerson: "Support1"
 *         L2SupportPerson: "Support2"
 *         L3SupportPerson: "Support3"
 *         L1ResolutionTime: 2
 *         L2ResolutionTime: 4
 *         L3ResolutionTime: 8
 *         remarks: "Urgent tickets only"
 *         clientId: 1
 *         createdAt: "2026-01-13T10:00:00.000Z"
 *         updateAt: null
 *         createdBy: "admin"
 *         createdById: "user-uuid"
 *         createdByRole: "Super Admin"
 *         updateBy: null
 *
 *     MS_ST_SubProcessCreate:
 *       type: object
 *       properties:
 *         applicationId:
 *           type: string
 *           format: uuid
 *         process:
 *           type: string
 *         subProcess:
 *           type: string
 *         L1SupportPerson:
 *           type: string
 *         L2SupportPerson:
 *           type: string
 *         L3SupportPerson:
 *           type: string
 *         L1ResolutionTime:
 *           type: integer
 *         L2ResolutionTime:
 *           type: integer
 *         L3ResolutionTime:
 *           type: integer
 *         remarks:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *       example:
 *         applicationId: "4010dff5-8b19-4220-948b-726568345d1c"
 *         process: "Onboarding"
 *         subProcess: "User Creation"
 *         L1SupportPerson: "Support1"
 *         L2SupportPerson: "Support2"
 *         L3SupportPerson: "Support3"
 *         L1ResolutionTime: 2
 *         L2ResolutionTime: 4
 *         L3ResolutionTime: 8
 *         remarks: "Urgent tickets only"
 *
 *     MS_ST_SubProcessUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/MS_ST_SubProcessCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Sub Process
 *     description: Sub Process management APIs
 */

/**
 * @swagger
 * paths:
 *   /subProcess/search-subProcess:
 *     post:
 *       summary: Get all sub processes
 *       tags: [Sub Process]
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
 *                     process: "Onboarding"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 1
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     process: true
 *       responses:
 *         200:
 *           description: List of sub processes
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
 *                       $ref: '#/components/schemas/MS_ST_SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /subProcess/details-subProcess/{id}:
 *     post:
 *       summary: Get sub process by ID
 *       tags: [Sub Process]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Sub Process ID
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
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     process: true
 *       responses:
 *         200:
 *           description: Sub Process details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MS_ST_SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /subProcess/add-subProcess:
 *     post:
 *       summary: Add a new sub process
 *       tags: [Sub Process]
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
 *               $ref: '#/components/schemas/MS_ST_SubProcessCreate'
 *       responses:
 *         201:
 *           description: Sub process created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MS_ST_SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /subProcess/update-subProcess/{id}:
 *     put:
 *       summary: Update sub process by ID
 *       tags: [Sub Process]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Sub Process ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MS_ST_SubProcessUpdate'
 *       responses:
 *         200:
 *           description: Sub process updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MS_ST_SubProcess'
 *         401:
 *           description: Unauthorized
 *
 *   /subProcess/delete-subProcess/{id}:
 *     delete:
 *       summary: Soft delete sub process by ID
 *       tags: [Sub Process]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Sub Process ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Sub process deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Sub process deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-subProcess', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-subProcess/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-subProcess', async (req, res) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    await validateSupportTicketSetupPayload(req.body);
    return requestHandler(addData)(req, res);
});

router.put('/update-subProcess/:id', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    await validateSupportTicketSetupPayload(req.body, { existingId: req.params.id });
    return updateData(req);
}));

router.delete('/delete-subProcess/:id?', requestHandler(softDeleteData));

module.exports = router;
