const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Instruction'});

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     Instruction:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *           description: Instruction name
 *         description:
 *           type: string
 *           description: Detailed instruction description
 *         instructionTypeId:
 *           type: string
 *           description: QuickCode ID for instruction type
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: string
 *         updatedAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *       example:
 *         id: "9a6b2f3c-1234-5678-90ab-ef9876543210"
 *         name: "Handle with Care"
 *         description: "This item should not be stacked more than 2 layers."
 *         instructionTypeId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         clientId: 101
 *         createdByRole: "Admin"
 *         createdAt: "2025-09-09T10:30:00Z"
 *         createdBy: "user-123"
 *         updatedAt: "2025-09-09T12:00:00Z"
 *         updatedBy: "user-456"
 *
 *     InstructionCreate:
 *       type: object
 *       required:
 *         - name
 *         - instructionTypeId
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         instructionTypeId:
 *           type: string
 *       example:
 *         name: "Keep Upright"
 *         description: "Do not tilt or turn upside down."
 *         instructionTypeId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *
 *     InstructionUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         instructionTypeId:
 *           type: string
 *         updatedBy:
 *           type: string
 *       example:
 *         name: "Fragile - Handle Gently"
 *         description: "Avoid vibration and pressure during transport."
 *         instructionTypeId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         updatedBy: "user-789"
 */

/**
 * @swagger
 * tags:
 *   name: Instruction
 *   description: Instruction management APIs
 */

/**
 * @swagger
 * paths:
 *   /instruction/search-instruction:
 *     post:
 *       summary: Search and filter instructions
 *       tags: [Instruction]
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
 *                   example:
 *                     name: "Fragile"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 101
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *       responses:
 *         200:
 *           description: List of instructions
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/Instruction'
 *
 *   /instruction/details-instruction/{id}:
 *     post:
 *       summary: Get instruction details by ID
 *       tags: [Instruction]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Instruction ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Instruction details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Instruction'
 *
 *   /instruction/add-instruction:
 *     post:
 *       summary: Add a new instruction
 *       tags: [Instruction]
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
 *               $ref: '#/components/schemas/InstructionCreate'
 *       responses:
 *         201:
 *           description: Instruction created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Instruction'
 *
 *   /instruction/update-instruction/{id}:
 *     put:
 *       summary: Update an existing instruction
 *       tags: [Instruction]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Instruction ID to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/InstructionUpdate'
 *       responses:
 *         200:
 *           description: Instruction updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Instruction'
 *
 *   /instruction/delete-instruction/{id}:
 *     delete:
 *       summary: Soft delete an instruction
 *       tags: [Instruction]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Instruction ID to delete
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
 *           description: Instruction deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Instruction'
 */


router.all('*',authService.validate);

router.post('/search-instruction' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-instruction/:id' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-instruction', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-instruction/:id',requestHandler(updateData));

router.delete('/delete-instruction/:id?',requestHandler(softDeleteData));


module.exports = router;

