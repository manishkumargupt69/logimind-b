const router = require('express').Router();
const {requestHandler} = require("../../../../../shared/http/reqHandler");
const authService = require("../../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../../shared/helpers/masterCreator")({table: 'MST_ADM_GEO_State'})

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
 *     StateBase:
 *       type: object
 *       required:
 *         - name
 *         - code
 *         - countryId
 *         - stateCode
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         countryId:
 *           type: String
 *         stateCode:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *         updatedAt:
 *           type: string
 *           format: date-time
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: integer
 *       example:
 *         id: 1
 *         name: "Haryana"
 *         code: "HR"
 *         countryId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         stateCode: "O6"
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updatedBy: "admin"
 *         updatedAt: "2025-04-17T12:00:00Z"
 *         createdByRole: "admin"
 *         createdById: 1
 *     StateCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *         - countryId
 *         - stateCode
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         countryId:
 *           type: String
 *         stateCode:
 *           type: string
 *       example:
 *         name: "Haryana"
 *         code: "HR"
 *         countryId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         stateCode: "O6"
 *     StateUpdate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *         - countryId
 *         - stateCode
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         countryId:
 *           type: integer
 *         stateCode:
 *           type: string
 *       example:
 *         name: "Haryana"
 *         code: "HR"
 *         countryId: "2be5053c-e62d-4247-a0c6-3e79e853a966"
 *         stateCode: "O6"
 */

/**
 * @swagger
 * tags:
 *   name: State
 *   description: State management
 */

/**
 * @swagger
 * paths:
 *   /state/search-state:
 *     post:
 *       summary: Get all states
 *       tags: [State]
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
 *                       $ref: '#/components/schemas/StateBase'
 *         401:
 *           description: Unauthorized
 *
 *   /state/details-state/{id}:
 *     post:
 *       summary: Get state by ID
 *       tags: [State]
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
 *           description: State details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StateBase'
 *         401:
 *           description: Unauthorized
 *
 *   /state/add-state:
 *     post:
 *       summary: Add a new state
 *       tags: [State]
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
 *               $ref: '#/components/schemas/StateCreate'
 *       responses:
 *         201:
 *           description: State created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StateBase'
 *         401:
 *           description: Unauthorized
 *
 *   /state/update-state/{id}:
 *     put:
 *       summary: Update state by ID
 *       tags: [State]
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
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StateUpdate'
 *       responses:
 *         200:
 *           description: State updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StateBase'
 *         401:
 *           description: Unauthorized
 *
 *   /state/delete-state/{id}:
 *     delete:
 *       summary: Soft delete state by ID
 *       tags: [State]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: State ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: State deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *         401:
 *           description: Unauthorized
 */


router.all('*', authService.validate);

router.post('/search-state', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-state/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-state',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    req.body.nameCode = req.body.name + " (" + req.body.code + ")";
    return requestHandler(addData)(req, res, next);
});

router.put('/update-state/:id', requestHandler(updateData));
router.delete('/delete-state/:id?', requestHandler(softDeleteData));

module.exports = router;

