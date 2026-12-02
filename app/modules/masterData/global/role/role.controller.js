const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_Role'})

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
 *     Role:
 *       type: object
 *       required:
 *         - roleName
 *       properties:
 *         id:
 *           type: integer
 *           description: The unique identifier for the company (Auto-generated on Create, required on Update)
 *         roleName:
 *           type: string
 *           description: The roleName of the role
 *         createdBy:
 *           type: string
 *           description: The user who created the company record
 *         updateBy:
 *           type: string
 *           description: The user who last updated the company record
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The date and time the company was created
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: The date and time the company was last updated
 *       example:
 *         id: 1
 *         roleName: "Admin"
 *         createdBy: "admin"
 *         updateBy: "admin"
 *         createdAt: "2023-01-01T12:00:00Z"
 *         updateAt: "2023-01-01T12:00:00Z"
 *     RoleCreate:
 *       type: object
 *       required:
 *         - roleName
 *       properties:
 *         roleName:
 *           type: string
 *       example:
 *         roleName: "Admin"
 *     RoleUpdate:
 *       type: object
 *       required:
 *         - roleName
 *       properties:
 *         id:
 *           type: integer
 *           description: The ID of the company (Required for Update)
 *         roleName:
 *           type: string
 *       example:
 *         id: 1
 *         roleName: "Tech Corp Updated"
 */

/**
 * @swagger
 * tags:
 *   name: Role
 *   description: Component management
 */

/**
 * @swagger
 * paths:
 *   /role/search-role:
 *     post:
 *       summary: Get all roles
 *       tags: [Role]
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of roles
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
 *                       $ref: '#/components/schemas/StateBase'
 *         401:
 *           description: Unauthorized
 *
 *   /role/details-role/{id}:
 *     post:
 *       summary: Get role by ID
 *       tags: [Role]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: State ID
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
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: role details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Role'
 *         401:
 *           description: Unauthorized
 *
 *   /role/add-role:
 *     post:
 *       summary: Add a new Role
 *       tags: [Role]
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
 *               $ref: '#/components/schemas/RoleCreate'
 *       responses:
 *         201:
 *           description: Role created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Role'
 *
 *   /role/update-role/{id}:
 *     put:
 *       summary: Update a Role by ID
 *       tags: [Role]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Role to update
 *           schema:
 *             type: integer
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RoleUpdate'
 *       responses:
 *         200:
 *           description: Role updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Role'
 *
 *   /role/delete-role/{id}:
 *     delete:
 *       summary: Soft delete a Role by ID
 *       tags: [Role]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ID of the Role to delete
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
 *           description: Role deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: object
 *                     $ref: '#/components/schemas/Role'
 */

router.all('*',authService.validate);

router.post('/search-role' , (req, res, next) => {
    req.body.filters = req.body.filters || {};
    delete req.body._rawWhere;
    const hasExactRoleIdFilter = Boolean(req.body?.filters?.id);

    if(req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        if (!hasExactRoleIdFilter && !(req.body && req.body.filters && req.body.filters.companyId)) {
            req.body.companyId = req.headers['company'];
        }
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-role/:id',  (req, res, next) => {
    req.body.clientId = req.user.clientId;
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-role', (req, res) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }else{
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(addData)(req, res);
});

router.put('/update-role/:id',requestHandler(updateData));

router.delete('/delete-role/:id?',requestHandler(softDeleteData));

module.exports = router;
