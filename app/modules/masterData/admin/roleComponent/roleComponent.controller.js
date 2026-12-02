const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const roleComponentService = require("./roleComponent.service");

const {
    fetchById,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_Role_Menu'})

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
 *     RoleComponent:
 *       type: object
 *       required:
 *         - componentId
 *         - roleId
 *       properties:
 *         id:
 *           type: integer
 *           description: The unique identifier for the company (Auto-generated on Create, required on Update)
 *         componentId:
 *           type: string
 *           description: The userId of the user
 *         roleId:
 *           type: string
 *           description: The roleId of the role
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
 *         componentId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 *         roleId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 *         createdBy: "admin"
 *         updateBy: "admin"
 *         createdAt: "2023-01-01T12:00:00Z"
 *         updateAt: "2023-01-01T12:00:00Z"
 *     RoleComponentCreate:
 *       type: object
 *       required:
 *         - componentId
 *         - roleId
 *       properties:
 *         userId:
 *           type: string
 *         roleId:
 *           type: string
 *       example:
 *         componentId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 *         roleId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 *     RoleComponentUpdate:
 *       type: object
 *       required:
 *         - componentId
 *         - roleId
 *       properties:
 *         id:
 *           type: integer
 *           description: The ID of the company (Required for Update)
 *         componentId:
 *           type: string
 *         roleId:
 *           type: string
 *       example:
 *         id: 1
 *         userId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 *         roleId: "0155447c-ebbe-4a17-895b-bce3f054f64c"
 */

/**
 * @swagger
 * tags:
 *   name: RoleComponent
 *   description: RoleComponent management
 */


/**
 * @swagger
 * paths:
 *   /roleComponent/search-roleComponent:
 *     post:
 *       summary: Get all role component
 *       tags: [RoleComponent]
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
 *           description: List of Role component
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
 *                       $ref: '#/components/schemas/RoleComponent'
 *         401:
 *           description: Unauthorized
 *
 *   /roleComponent/details-roleComponent/{id}:
 *     post:
 *       summary: Get role component by ID
 *       tags: [RoleComponent]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: role component ID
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
 *           description: Role Component details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/RoleComponent'
 *         401:
 *           description: Unauthorized
 *
 *   /RoleComponent/add-roleComponent:
 *     post:
 *       summary: Add a new RoleComponent
 *       tags: [RoleComponent]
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
 *               $ref: '#/components/schemas/RoleComponentCreate'
 *       responses:
 *         201:
 *           description: RoleComponent created successful
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/RoleComponent'
 *
 *   /roleComponent/update-roleComponent/{id}:
 *     put:
 *       summary: Update a RoleComponent by ID
 *       tags: [RoleComponent]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the UserRole to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RoleComponentUpdate'
 *       responses:
 *         200:
 *           description: RoleComponent updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/RoleComponent'
 *
 *   /roleComponent/delete-roleComponent/{id}:
 *     delete:
 *       summary: Delete a RoleComponent by ID
 *       tags: [RoleComponent]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the RoleComponent to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: RoleComponent successfully deleted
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
 *                     $ref: '#/components/schemas/RoleComponent'
 */

router.all('*',authService.validate);

router.post('/details-roleComponent/:id' , requestHandler(fetchById));

router.delete('/delete-roleComponent/:id?',requestHandler(deleteData));

router.post('/search-roleComponent/:roleId?', requestHandler(async (req) => {
    const roleId = req.params.roleId;
    const grantingRoleId = req.user.role === 'Super Admin' ? null : req.headers['role'];
    return {
        message: "Role components fetched successfully",
        data: await roleComponentService.getRoleComponents(req.prisma, roleId, grantingRoleId)
    };
}));

router.post('/save-roleComponent', requestHandler(async (req) => {
    const roleComponentPayload = req.body;

    if (!roleComponentPayload || !roleComponentPayload.roleId || !Array.isArray(roleComponentPayload.components)) {
        throw AppError.badRequest('Invalid request');
    }

    const userInfo = {
        ...req.user,
        grantingRoleId: req.user.role === 'Super Admin' ? null : req.headers['role']
    };

    return {
        message: "Role component mapping saved successfully",
        data: await roleComponentService.saveRoleComponent(req.prisma, roleComponentPayload, userInfo),
    };
}));

module.exports = router;
