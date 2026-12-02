const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const pmScheduleHeaderService = require("./pmScheduleHeader.service");
const {
    validateAddPMScheduleHeaderPayload,
    validateUpdatePMScheduleHeaderPayload,
} = require("./pmScheduleHeader.validator");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_PM_Schedule_Header" });

/**
 * @swagger
 * components:
 *   schemas:
 *     PMScheduleDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         scheduleId:
 *           type: string
 *           format: uuid
 *         workGroupId:
 *           type: string
 *           format: uuid
 *         workItemId:
 *           type: string
 *           format: uuid
 *         everyRunKm:
 *           type: number
 *           format: float
 *           nullable: true
 *         periodDays:
 *           type: integer
 *           nullable: true
 *         mandatory:
 *           type: boolean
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
 *         workGroup:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         workItem:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *       example:
 *         id: "5ca41baf-28dc-4d43-a298-18bbeb498310"
 *         scheduleId: "31f2ab4d-eb63-4f6a-b6db-5ea0b7140c8d"
 *         jobGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *         jobItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *         everyRunKm: 10000
 *         periodDays: 180
 *         mandatory: true
 *
 *     PMScheduleDetailInput:
 *       type: object
 *       required:
 *         - workGroupId
 *         - workItemId
 *       properties:
 *         workGroupId:
 *           type: string
 *           format: uuid
 *         workItemId:
 *           type: string
 *           format: uuid
 *         everyRunKm:
 *           type: number
 *           format: float
 *           nullable: true
 *         periodDays:
 *           type: integer
 *           nullable: true
 *         mandatory:
 *           type: boolean
 *       example:
 *         workGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *         workItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *         everyRunKm: 10000
 *         periodDays: 180
 *         mandatory: true
 *
 *     PMScheduleHeader:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         makeId:
 *           type: string
 *           format: uuid
 *         modelId:
 *           type: string
 *           format: uuid
 *           nullable: true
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
 *         make:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         model:
 *           type: object
 *           nullable: true
 *           additionalProperties: true
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PMScheduleDetail'
 *       example:
 *         id: "31f2ab4d-eb63-4f6a-b6db-5ea0b7140c8d"
 *         makeId: "918f3df2-2343-4d89-acfe-c15a2648ff56"
 *         modelId: "a5f34d57-2878-4b5f-8437-9e7a61098340"
 *         companyId: "26f49457-2878-4b5f-8437-9e7a61098340"
 *         clientId: 1001
 *         createdByRole: "ADMIN"
 *         createdById: "7f8a803d-76f8-4d28-bd6a-19f86cf7fd28"
 *         createdBy: "Fleet Admin"
 *         createdAt: "2026-05-19T10:00:00.000Z"
 *         updateBy: "Fleet Admin"
 *         updateAt: "2026-05-19T12:00:00.000Z"
 *         deleted: false
 *         details:
 *           - workGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *             workItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *             everyRunKm: 10000
 *             periodDays: 180
 *             mandatory: true
 *
 *     PMScheduleHeaderCreate:
 *       type: object
 *       required:
 *         - makeId
 *       properties:
 *         makeId:
 *           type: string
 *           format: uuid
 *         modelId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PMScheduleDetailInput'
 *       example:
 *         makeId: "918f3df2-2343-4d89-acfe-c15a2648ff56"
 *         modelId: "a5f34d57-2878-4b5f-8437-9e7a61098340"
 *         details:
 *           - workGroupId: "4cc84a8a-c633-4669-9004-36f1f58737ee"
 *             workItemId: "6eb42d2a-0f70-44e9-aac1-bd93914dc263"
 *             everyRunKm: 10000
 *             periodDays: 180
 *             mandatory: true
 *
 *     PMScheduleHeaderUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/PMScheduleHeaderCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: PM Schedule Header
 *     description: Preventive maintenance schedule management APIs
 */

/**
 * @swagger
 * paths:
 *   /pmScheduleHeader/search-pmScheduleHeader:
 *     post:
 *       summary: Get all PM schedule headers
 *       tags: [PM Schedule Header]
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
 *                     makeId: "918f3df2-2343-4d89-acfe-c15a2648ff56"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     makeId: "918f3df2-2343-4d89-acfe-c15a2648ff56"
 *                     modelId: "a5f34d57-2878-4b5f-8437-9e7a61098340"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     make: true
 *                     model: true
 *                     details:
 *                       include:
 *                         workGroup: true
 *                         workItem: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of PM schedule headers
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
 *                       $ref: '#/components/schemas/PMScheduleHeader'
 *         401:
 *           description: Unauthorized
 *
 *   /pmScheduleHeader/details-pmScheduleHeader/{id}:
 *     post:
 *       summary: Get PM schedule header by ID
 *       tags: [PM Schedule Header]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: PM schedule header ID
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
 *                     make: true
 *                     model: true
 *                     details:
 *                       include:
 *                         workGroup: true
 *                         workItem: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: PM schedule header details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PMScheduleHeader'
 *         401:
 *           description: Unauthorized
 *
 *   /pmScheduleHeader/add-pmScheduleHeader:
 *     post:
 *       summary: Add a new PM schedule header
 *       tags: [PM Schedule Header]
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
 *               $ref: '#/components/schemas/PMScheduleHeaderCreate'
 *       responses:
 *         201:
 *           description: PM schedule header created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PMScheduleHeader'
 *         401:
 *           description: Unauthorized
 *
 *   /pmScheduleHeader/update-pmScheduleHeader/{id}:
 *     put:
 *       summary: Update PM schedule header by ID
 *       tags: [PM Schedule Header]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: PM schedule header ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PMScheduleHeaderUpdate'
 *       responses:
 *         200:
 *           description: PM schedule header updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PMScheduleHeader'
 *         401:
 *           description: Unauthorized
 *
 *   /pmScheduleHeader/delete-pmScheduleHeader/{id}:
 *     delete:
 *       summary: Soft delete PM schedule header by ID
 *       tags: [PM Schedule Header]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: PM schedule header ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: PM schedule header deleted successfully
 *         401:
 *           description: Unauthorized
 * 
 *   /pmScheduleHeader/copy-pmScheduleHeader/{scheduleId}:
 *     put:
 *       summary: Copy an existing PM schedule header's details into a new header for a different make/model
 *       tags: [PM Schedule Header]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: scheduleId
 *           in: path
 *           required: true
 *           description: Existing PM schedule header ID whose details will be copied
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - makeId
 *               properties:
 *                 makeId:
 *                   type: string
 *                   format: uuid
 *                 modelId:
 *                   type: string
 *                   format: uuid
 *                   nullable: true
 *       responses:
 *         201:
 *           description: PM schedule header copied successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PMScheduleHeader'
 *         401:
 *           description: Unauthorized
 */

router.all("*", authService.validate);

router.post("/search-pmScheduleHeader", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-pmScheduleHeader/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-pmScheduleHeader", requestHandler(async (req) => {
    validateAddPMScheduleHeaderPayload(req.body);
    req.body.companyId = req.headers["company"];
    req.body.createdBy = req.user.name;
    req.body.clientId = req.user.clientId;
    req.body.createdByRole = req.user.role;
    req.body.createdById = req.user.id;
    return pmScheduleHeaderService.addPMScheduleHeader(req.body);
}));

router.put("/update-pmScheduleHeader/:id", requestHandler(async (req) => {
    if (req.body.id) {
        delete req.body.id;
    }

    validateUpdatePMScheduleHeaderPayload(req.body);
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers["company"];
    req.body.updatedBy = req.user.name;
    req.body.updatedById = req.user.id;
    req.body.requestedByRole = req.user.role;
    return pmScheduleHeaderService.updatePMScheduleHeader(req.body, req.params.id);
}));

router.delete("/delete-pmScheduleHeader/:id?", requestHandler(softDeleteData));

router.put("/copy-pmScheduleHeader/:scheduleId", requestHandler(async (req) => {
    req.body.companyId = req.headers["company"];
    req.body.createdBy = req.user.name;
    req.body.clientId = req.user.clientId;
    req.body.createdByRole = req.user.role;
    req.body.createdById = req.user.id;

    return pmScheduleHeaderService.copyPMScheduleHeader(req.params.scheduleId, req.body);
}));

module.exports = router;
