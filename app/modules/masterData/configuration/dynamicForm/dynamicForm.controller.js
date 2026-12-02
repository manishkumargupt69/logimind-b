const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CFG_DynamicForm'});

/**
 * @swagger
 * components:
 *   schemas:
 *     DynamicForm:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         formName:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         form:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               group:
 *                 type: string
 *               fields:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     name:
 *                       type: string
 *                     label:
 *                       type: string
 *                     colClass:
 *                       type: string
 *                     config:
 *                       type: object
 *                       properties:
 *                         type:
 *                           type: string
 *                         editable:
 *                           type: boolean
 *                         validations:
 *                           type: object
 *                           properties:
 *                             required:
 *                               type: boolean
 *                             pattern:
 *                               type: string
 *                         errorMessages:
 *                           type: object
 *                           properties:
 *                             required:
 *                               type: string
 *                             pattern:
 *                               type: string
 *                     transformType:
 *                       type: string
 *                     placeholder:
 *                       type: string
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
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
 *       example:
 *         id: "c1a5c2b0-1a2b-4f8c-9a12-123456789abc"
 *         formName: "REGION"
 *         description: "Region Master"
 *         form:
 *           - group: "Basic Information"
 *             fields:
 *               - name: "name"
 *                 label: "Name"
 *                 colClass: "col-span-3"
 *                 config:
 *                   type: "text"
 *                   editable: true
 *                   validations:
 *                     required: true
 *                     pattern: "^[A-Za-z\\s]{1,50}$"
 *                   errorMessages:
 *                     required: "Region name is required"
 *                     pattern: "Region name cannot contain numbers"
 *                 transformType: "capitalize"
 *                 placeholder: "Name"
 *         clientId: 101
 *         createdByRole: "admin"
 *         createdById: "user-123"
 *         createdBy: "adminUser"
 *         createdAt: "2024-01-01T10:00:00Z"
 *         updateBy: "managerUser"
 *         updateAt: "2024-01-02T15:00:00Z"
 *
 *     DynamicFormCreate:
 *       type: object
 *       required:
 *         - formName
 *         - form
 *       properties:
 *         formName:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         form:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/DynamicForm/properties/form/items'
 *       example:
 *         formName: "REGION"
 *         description: "Region Master"
 *         form:
 *           - group: "Basic Information"
 *             fields:
 *               - name: "name"
 *                 label: "Name"
 *                 colClass: "col-span-3"
 *                 config:
 *                   type: "text"
 *                   editable: true
 *                   validations:
 *                     required: true
 *                     pattern: "^[A-Za-z\\s]{1,50}$"
 *                   errorMessages:
 *                     required: "Region name is required"
 *                     pattern: "Region name cannot contain numbers"
 *                 transformType: "capitalize"
 *                 placeholder: "Name"
 *
 *     DynamicFormUpdate:
 *       type: object
 *       properties:
 *         formName:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         form:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/DynamicForm/properties/form/items'
 *       example:
 *         formName: "REGION - Updated"
 *         description: "Updated Region Master form"
 *         form:
 *           - group: "Basic Information"
 *             fields:
 *               - name: "name"
 *                 label: "Region Name"
 *                 colClass: "col-span-3"
 *                 config:
 *                   type: "text"
 *                   editable: true
 *                   validations:
 *                     required: true
 *                     pattern: "^[A-Za-z\\s]{1,50}$"
 *                   errorMessages:
 *                     required: "Region name is required"
 *                     pattern: "Region name cannot contain numbers"
 *                 transformType: "capitalize"
 *                 placeholder: "Enter region name"
 */

/**
 * @swagger
 * tags:
 *   - name: DynamicForm
 *     description: Dynamic Form management APIs
 */

/**
 * @swagger
 * /dynamicForm/search-dynamicForm:
 *   post:
 *     summary: Get all dynamic forms
 *     tags: [DynamicForm]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 example: { formName: "Onboarding" }
 *               filters:
 *                 type: object
 *                 example: { clientId: 101 }
 *     responses:
 *       200:
 *         description: List of dynamic forms
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/DynamicForm'
 *
 * /dynamicForm/details-dynamicForm/{id}:
 *   post:
 *     summary: Get dynamic form by ID
 *     tags: [DynamicForm]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: DynamicForm ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: DynamicForm details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/DynamicForm'
 *
 * /dynamicForm/add-dynamicForm:
 *   post:
 *     summary: Add a new dynamic form
 *     tags: [DynamicForm]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DynamicFormCreate'
 *     responses:
 *       201:
 *         description: DynamicForm created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/DynamicForm'
 *
 * /dynamicForm/update-dynamicForm/{id}:
 *   put:
 *     summary: Update dynamic form by ID
 *     tags: [DynamicForm]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: DynamicForm ID
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DynamicFormUpdate'
 *     responses:
 *       200:
 *         description: DynamicForm updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/DynamicForm'
 *
 * /dynamicForm/delete-dynamicForm/{id}:
 *   delete:
 *     summary: Delete dynamic form by ID
 *     tags: [DynamicForm]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: DynamicForm ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: DynamicForm deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: DynamicForm deleted
 */

router.all('*',authService.validate);

router.post('/search-dynamicForm' , requestHandler(fetchAllData));
router.post('/details-dynamicForm/:id' , requestHandler(fetchById));
router.post('/add-dynamicForm', requestHandler(addData));
router.put('/update-dynamicForm/:id',requestHandler(updateData));
router.delete('/delete-dynamicForm/:id?',requestHandler(softDeleteData));

module.exports = router;

