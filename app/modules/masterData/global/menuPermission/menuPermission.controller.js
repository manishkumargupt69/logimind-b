const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_Menu_Permission'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ComponentDefaultPermission:
 *       type: object
 *       required:
 *         - componentId
 *         - action
 *       properties:
 *         id:
 *           type: string
 *           description: Auto-generated UUID
 *         componentId:
 *           type: string
 *           description: Component this permission applies to
 *         action:
 *           type: string
 *           enum: [read, write, delete]
 *           description: Type of permission
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "b6a3f1e5-89df-4dd7-91a7-d9a8d47d3f8f"
 *         componentId: "abcd1234"
 *         action: "read"
 *         createdAt: "2025-08-01T12:00:00Z"
 *         updatedAt: "2025-08-01T12:00:00Z"
 *
 *     ComponentDefaultPermissionCreate:
 *       type: object
 *       required:
 *         - componentId
 *         - action
 *       properties:
 *         componentId:
 *           type: string
 *         action:
 *           type: string
 *           enum: [read, write, delete]
 *       example:
 *         componentId: "abcd1234"
 *         action: "read"
 *
 *     ComponentDefaultPermissionUpdate:
 *       type: object
 *       required:
 *         - componentId
 *         - action
 *       properties:
 *         componentId:
 *           type: string
 *         action:
 *           type: string
 *           enum: [read, write, delete]
 *       example:
 *         componentId: "abcd1234"
 *         action: "write"
 */

/**
 * @swagger
 * tags:
 *   - name: ComponentDefaultPermission
 *     description: Manage default permissions assigned to components
 */

/**
 * @swagger
 * paths:
 *   /componentDefaultPermission/search-defaultPermission:
 *     post:
 *       summary: Search all component default permissions
 *       tags: [ComponentDefaultPermission]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *       responses:
 *         200:
 *           description: A list of default permissions
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/ComponentDefaultPermission'
 *
 *   /componentDefaultPermission/details-defaultPermission/{id}:
 *     post:
 *       summary: Get a specific default permission by ID
 *       tags: [ComponentDefaultPermission]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           schema:
 *             type: string
 *           required: true
 *           description: The ID of the default permission
 *       responses:
 *         200:
 *           description: Default permission details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/ComponentDefaultPermission'
 *
 *   /componentDefaultPermission/add-defaultPermission:
 *     post:
 *       summary: Add a new default permission
 *       tags: [ComponentDefaultPermission]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ComponentDefaultPermissionCreate'
 *       responses:
 *         201:
 *           description: Default permission added
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/ComponentDefaultPermission'
 *
 *   /componentDefaultPermission/update-defaultPermission/{id}:
 *     put:
 *       summary: Update a default permission
 *       tags: [ComponentDefaultPermission]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           schema:
 *             type: string
 *           required: true
 *           description: ID of the permission to update
 *       requestBody:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ComponentDefaultPermissionUpdate'
 *       responses:
 *         200:
 *           description: Default permission updated
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/ComponentDefaultPermission'
 *
 *   /componentDefaultPermission/delete-defaultPermission/{id}:
 *     delete:
 *       summary: Soft delete a default permission
 *       tags: [ComponentDefaultPermission]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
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
 *           description: Default permission deleted
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 */


router.all('*',authService.validate);

router.post('/search-defaultPermission' , requestHandler(fetchAllData));
router.post('/details-defaultPermission/:id' , requestHandler(fetchById));
router.post('/add-defaultPermission', requestHandler(addData));
router.put('/update-defaultPermission/:id',requestHandler(updateData));
router.delete('/delete-defaultPermission/:id?',requestHandler(softDeleteData));


module.exports = router;

