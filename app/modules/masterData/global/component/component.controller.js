const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const componentService = require("./component.service");
const AppError = require("../../../../shared/errors/AppError");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_Menu'})

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const ensureSuperAdmin = (req) => {
    if (!isSuperAdmin(req.user)) {
        throw AppError.forbidden('Access denied. Only Super Admin can perform this action.');
    }
};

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
 *     Component:
 *       type: object
 *       required:
 *         - moduleName
 *         - ComponentName
 *         - componentType
 *       properties:
 *         id:
 *           type: string
 *           description: The unique identifier for the component (Auto-generated on Create, required on Update)
 *         menuId:
 *           type: integer
 *           description: Auto-incremented menu identifier
 *         moduleName:
 *           type: string
 *           description: The moduleName of the component
 *         ComponentName:
 *           type: string
 *           description: The ComponentName of the component
 *         componentType:
 *           type: string
 *           description: The componentType  of the component
 *         description:
 *           type: string
 *           description: The description of the component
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
 *         moduleName: "Tech Corp"
 *         ComponentName: "123 Tech Lane, Silicon Valley"
 *         componentType: "+1234567890"
 *         description: "Leading tech company"
 *         createdBy: "admin"
 *         updateBy: "admin"
 *         createdAt: "2023-01-01T12:00:00Z"
 *         updateAt: "2023-01-01T12:00:00Z"
 *     ComponentCreate:
 *       type: object
 *       required:
 *         - moduleName
 *         - componentName
 *         - componentType
 *         - description
 *       properties:
 *         moduleName:
 *           type: string
 *         componentName:
 *           type: string
 *         componentType:
 *           type: string
 *         description:
 *           type: string
 *       example:
 *         moduleName: "Tech Corp"
 *         componentName: "123 Tech Lane, Silicon Valley"
 *         componentType: "+1234567890"
 *         description: "contact@techcorp.com"
 *     ComponentUpdate:
 *       type: object
 *       required:
 *         - moduleName
 *         - componentName
 *         - componentType
 *         - description
 *       properties:
 *         id:
 *           type: integer
 *           description: The ID of the company (Required for Update)
 *         moduleName:
 *           type: string
 *         componentName:
 *           type: string
 *         componentType:
 *           type: string
 *         description:
 *           type: string
 *       example:
 *         id: 1
 *         moduleName: "Tech Corp Updated"
 *         componentName: "123 New Tech Lane, Silicon Valley"
 *         componentType: "+1234567891"
 *         description: "contact@techcorp-updated.com"
 */

/**
 * @swagger
 * tags:
 *   name: Component
 *   description: Component management
 */

/**
 * @swagger
 * paths:
 *   /component/search-component:
 *     post:
 *       summary: Get all components
 *       tags: [Component]
 *       security:
 *         - TokenAuth: []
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
 *           description: List of states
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
 *                       $ref: '#/components/schemas/Component'
 *         401:
 *           description: Unauthorized
 *
 *   /component/details-component/{id}:
 *     post:
 *       summary: Get component by ID
 *       tags: [Component]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: component ID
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
 *           description: component details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Component'
 *         401:
 *           description: Unauthorized
 *
 *   /Component/add-component:
 *     post:
 *       summary: Add a new Component
 *       tags: [Component]
 *       security:
 *         - TokenAuth: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ComponentCreate'
 *       responses:
 *         201:
 *           description: Component created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Component'
 *
 *   /Component/update-component/{id}:
 *     put:
 *       summary: Update a Component by ID
 *       tags: [Component]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the Component to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ComponentUpdate'
 *       responses:
 *         200:
 *           description: Component updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Component'
 *
 *   /Component/delete-component/{id}:
 *     delete:
 *       summary: Soft delete a Component by ID
 *       tags: [Component]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: ID of the Component to delete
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
 *           description: Component deleted successfully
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
 *                     $ref: '#/components/schemas/Component'
 */

router.all('*',authService.validate);

router.post('/search-component' , (req, res, next) => {
    req.body.clientId = [req.user.clientId , 1000];
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-component/:id' , (req, res, next) => {
    req.body.clientId = [req.user.clientId , 1000];
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-component/:id?', requestHandler(async (req) => {
    ensureSuperAdmin(req);
    return softDeleteData(req);
}));

router.post('/add-component', requestHandler(async (req) => {
    ensureSuperAdmin(req);
    const componentPayload = req.body;
    return {
        message: "Component saved successfully",
        data: await componentService.addComponent(req.prisma, componentPayload, req.user),
    };
}));

router.put('/update-component/:id', requestHandler(async (req) => {
    ensureSuperAdmin(req);
    const id = req.params.id;
    const componentPayload = req.body;
    return {
        message: "Component updated successfully",
        data: await componentService.updateComponent(req.prisma, id, componentPayload, req.user),
    };
}));

module.exports = router;
