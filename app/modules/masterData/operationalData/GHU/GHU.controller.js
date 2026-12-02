const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const ghuService = require("./GHU.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_GHU'})

/**
 * @swagger
 * components:
 *   schemas:
 *     GHU:
 *       type: object
 *       required:
 *         - ghuCodeId
 *         - description
 *         - sizeId
 *         - reUsable
 *         - tareWeight
 *         - maxWeight
 *         - uomId
 *         - internalVolume
 *         - externalVolume
 *         - internalLength
 *         - internalWidth
 *         - internalHeight
 *         - internalUomId
 *         - externalLength
 *         - externalWidth
 *         - externalHeight
 *         - externalUomId
 *         - materialId
 *       properties:
 *         ghuCodeId:
 *           type: string
 *           format: uuid
 *           example: "6df47f98-e8fd-451d-b442-1f1e6e299be2"
 *         description:
 *           type: string
 *           example: "20ft Dry Van GHU"
 *         isActive:
 *           type: boolean
 *           example: true
 *         sizeId:
 *           type: string
 *           format: uuid
 *           example: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         reUsable:
 *           type: boolean
 *           example: true
 *         tareWeight:
 *           type: number
 *           example: 2200
 *         maxWeight:
 *           type: number
 *           example: 28000
 *         uomId:
 *           type: string
 *           format: uuid
 *           example: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         internalVolume:
 *           type: number
 *           example: 33.2
 *         externalVolume:
 *           type: number
 *           example: 36.1
 *         internalLength:
 *           type: number
 *           example: 5.9
 *         internalWidth:
 *           type: number
 *           example: 2.35
 *         internalHeight:
 *           type: number
 *           example: 2.39
 *         internalUomId:
 *           type: string
 *           format: uuid
 *           example: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         externalLength:
 *           type: number
 *           example: 6.06
 *         externalWidth:
 *           type: number
 *           example: 2.44
 *         externalHeight:
 *           type: number
 *           example: 2.59
 *         externalUomId:
 *           type: string
 *           format: uuid
 *           example: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         materialId:
 *           type: string
 *           format: uuid
 *           example: "fc07dbc9-e51e-462b-9ac7-949595ae387d"
 *         checkWeightConstraints:
 *           type: boolean
 *           example: true
 *         checkVolumeConstraints:
 *           type: boolean
 *           example: true
 *
 *         equipment:
 *           type: array
 *           description: List of handling equipment for the GHU
 *           items:
 *             type: object
 *             required:
 *               - equipmentId
 *               - quantity
 *             properties:
 *               equipmentId:
 *                 type: string
 *                 format: uuid
 *               quantity:
 *                 type: integer
 *               instruction:
 *                 type: string
 *                 example: "Do not stack together"
 *           example:
 *             - equipmentId: "db812b57-20d1-4157-8bae-31d89972f97b"
 *               quantity: 2
 *               instruction: "Do not stack together"
 *
 *         incompatibility:
 *           type: array
 *           description: List of incompatible GHUs
 *           items:
 *             type: object
 *             required:
 *               - toId
 *               - description
 *             properties:
 *               toId:
 *                 type: string
 *                 format: uuid
 *               description:
 *                 type: string
 *                 example: "Do not stack together"
 *           example:
 *             - toId: "cbd96f96-d410-41fb-bd75-2b8982cb9c99"
 *               description: "Do not stack together"
 *
 *       example:
 *         ghuCodeId: "6df47f98-e8fd-451d-b442-1f1e6e299be2"
 *         description: "20ft Dry Van GHU"
 *         isActive: true
 *         sizeId: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         reUsable: true
 *         tareWeight: 2200
 *         maxWeight: 28000
 *         uomId: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         internalVolume: 33.2
 *         externalVolume: 36.1
 *         internalLength: 5.9
 *         internalWidth: 2.35
 *         internalHeight: 2.39
 *         internalUomId: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         externalLength: 6.06
 *         externalWidth: 2.44
 *         externalHeight: 2.59
 *         externalUomId: "ff2dd216-464b-47dc-a550-6230dee887b5"
 *         materialId: "fc07dbc9-e51e-462b-9ac7-949595ae387d"
 *         checkWeightConstraints: true
 *         checkVolumeConstraints: true
 *         equipment:
 *           - equipmentId: "db812b57-20d1-4157-8bae-31d89972f97b"
 *             quantity: 2
 *             instruction: "Do not stack together"
 *         incompatibility:
 *           - toId: "cbd96f96-d410-41fb-bd75-2b8982cb9c99"
 *             description: "Do not stack together"
 *
 *     GHUCreate:
 *       allOf:
 *         - $ref: '#/components/schemas/GHU'
 *       description: Schema for creating a GHU
 *
 *     GHUUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/GHU'
 *       description: Schema for updating a GHU
 */

/**
 * @swagger
 * tags:
 *   - name: GHU
 *     description: GHU management APIs
 */

/**
 * @swagger
 * paths:
 *   /GHU/search-GHU:
 *     post:
 *       summary: Get all GHUs
 *       tags: [GHU]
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
 *                   additionalProperties: true
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of GHUs
 *
 *   /GHU/details-GHU/{id}:
 *     post:
 *       summary: Get GHU details
 *       tags: [GHU]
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
 *       responses:
 *         200:
 *           description: GHU details
 *
 *   /GHU/add-GHU:
 *     post:
 *       summary: Add new GHU
 *       tags: [GHU]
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
 *               $ref: '#/components/schemas/GHUCreate'
 *       responses:
 *         201:
 *           description: GHU created successfully
 *
 *   /GHU/update-GHU/{id}:
 *     put:
 *       summary: Update GHU
 *       tags: [GHU]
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
 *               $ref: '#/components/schemas/GHUUpdate'
 *       responses:
 *         200:
 *           description: Updated successfully
 *
 *   /GHU/delete-GHU/{id}:
 *     delete:
 *       summary: Soft delete GHU
 *       tags: [GHU]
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
 *           description: Deleted successfully
 */

router.all('*',authService.validate);

router.post('/search-GHU' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-GHU/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-GHU',  requestHandler(async (req) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    req.body.companyId = req.headers['company'];
    return ghuService.addGHU(body)
}));

router.put('/update-GHU/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    return ghuService.updateGHU(body,id)
}));


router.delete('/delete-GHU/:id?',requestHandler(softDeleteData));

module.exports = router;

