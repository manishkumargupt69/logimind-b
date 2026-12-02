const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const materialService = require("./material.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Material'})

/**
 * @swagger
 * components:
 *   schemas:
 *     MaterialMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         materialName:
 *           type: string
 *         hsnCode:
 *           type: string
 *         remarks:
 *           type: string
 *           nullable: true
 *         Instruction:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example:
 *             - "c1a3f0a2-4567-4a3b-bb6d-112233445566"
 *             - "d2b5f0b3-1234-4b4c-aa7d-998877665544"
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "c7b1f3b2-9a5a-4d89-9f2e-1c3fbb91f4a7"
 *         materialName: "Steel Rod"
 *         hsnCode: "72141000"
 *         remarks: "High quality steel rods for construction"
 *         Instruction:
 *           - "c1a3f0a2-4567-4a3b-bb6d-112233445566"
 *           - "d2b5f0b3-1234-4b4c-aa7d-998877665544"
 *         createdAt: "2025-08-20T11:30:00Z"
 *         updatedAt: "2025-08-20T11:30:00Z"
 *
 *     MaterialMasterCreate:
 *       type: object
 *       required:
 *         - materialName
 *         - hsnCode
 *       properties:
 *         materialName:
 *           type: string
 *         hsnCode:
 *           type: string
 *         remarks:
 *           type: string
 *         instructions:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *           example:
 *             - "c1a3f0a2-4567-4a3b-bb6d-112233445566"
 *             - "d2b5f0b3-1234-4b4c-aa7d-998877665544"
 *       example:
 *         materialName: "Aluminium Sheet"
 *         hsnCode: "76061110"
 *         remarks: "Lightweight aluminium sheet"
 *         Instruction:
 *           - "c1a3f0a2-4567-4a3b-bb6d-112233445566"
 *           - "d2b5f0b3-1234-4b4c-aa7d-998877665544"
 *
 *     MaterialMasterUpdate:
 *       type: object
 *       required:
 *         - materialName
 *         - hsnCode
 *       properties:
 *         materialName:
 *           type: string
 *         hsnCode:
 *           type: string
 *         remarks:
 *           type: string
 *         Instruction:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *       example:
 *         materialName: "Copper Wire"
 *         hsnCode: "74081910"
 *         remarks: "High conductivity copper wire"
 *         Instruction:
 *           - "e3c6a0c4-5678-4b5d-cc8e-223344556677"
 *           - "f4d7b0d5-6789-4c6e-dd9f-334455667788"
 */

/**
 * @swagger
 * tags:
 *   - name: MaterialMaster
 *     description: Material Master management APIs
 */

/**
 * @swagger
 * paths:
 *   /material/search-material:
 *     post:
 *       summary: Get all materials
 *       tags: [MaterialMaster]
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
 *                     materialName: "Steel"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     materialName: true
 *       responses:
 *         200:
 *           description: List of materials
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
 *                       $ref: '#/components/schemas/MaterialMaster'
 *
 *   /material/details-material/{id}:
 *     post:
 *       summary: Get material by ID
 *       tags: [MaterialMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Material ID
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Material details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaterialMaster'
 *
 *   /material/add-material:
 *     post:
 *       summary: Add a new material
 *       tags: [MaterialMaster]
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
 *               $ref: '#/components/schemas/MaterialMasterCreate'
 *       responses:
 *         201:
 *           description: Material created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaterialMaster'
 *
 *   /material/update-material/{id}:
 *     put:
 *       summary: Update material by ID
 *       tags: [MaterialMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Material ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MaterialMasterUpdate'
 *       responses:
 *         200:
 *           description: Material updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaterialMaster'
 *
 *   /material/delete-material/{id}:
 *     delete:
 *       summary: Soft delete material by ID
 *       tags: [MaterialMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Material ID. Optional for single delete via path; for bulk delete send ids in request body.
 *           schema:
 *             type: string
 *             format: uuid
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
 *           description: Material deleted successfully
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
 *                     example: Material deleted
 */


router.all('*',authService.validate);

router.post('/search-material' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-material/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-material', requestHandler(async (req) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    req.body.companyId = req.headers['company'];
    return materialService.addMaterial(body)
}));

router.delete('/delete-material/:id?',requestHandler(softDeleteData));

router.put('/update-material/:id', requestHandler(async (req, res) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    return materialService.updateMaterial(body,id)
}));

module.exports = router;

