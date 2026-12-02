const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

/**
 * @swagger
 * components:
 *   schemas:
 *     FormConfigBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         formName:
 *           type: string
 *         field:
 *           type: string
 *         label:
 *           type: string
 *         fieldType:
 *           type: string
 *         isVisible:
 *           type: boolean
 *         condition:
 *           type: string
 *           nullable: true
 *         sequence:
 *           type: integer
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
 *         id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         formName: "UserForm"
 *         field: "email"
 *         label: "Email Address"
 *         fieldType: "text"
 *         isVisible: true
 *         condition: null
 *         sequence: 1
 *         clientId: 101
 *         createdByRole: "admin"
 *         createdById: "u123"
 *         createdBy: "Admin User"
 *         createdAt: "2024-06-01T12:00:00Z"
 *         updateBy: null
 *         updateAt: null
 *     FormConfigCreate:
 *       type: object
 *       required:
 *         - formName
 *         - key
 *         - label
 *         - visible
 *       properties:
 *         formName:
 *           type: string
 *         key:
 *           type: string
 *         label:
 *           type: string
 *         visible:
 *           type: boolean
 *         condition:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               operator:
 *                 type: string
 *                 example: IN
 *               key:
 *                 type: string
 *                 example: transportServiceTypeId
 *               value:
 *                 type: array
 *                 items:
 *                   type: string
 *               join:
 *                 type: string
 *                 example: AND
 *           description: Array of condition objects
 *       example:
 *         formName: "BookingForm"
 *         key: "transportSubServiceId"
 *         label: "Transporation Service"
 *         visible: true
 *         condition:
 *           - operator: "IN"
 *             key: "transportServiceTypeId"
 *             value: ["LTL", "FTL"]
 *             join: "AND"
 *           - operator: "EQUAL"
 *             key: "brStatusId"
 *             value: ["DELIVERED"]
 *             join: "AND"
 *           - operator: "EQUAL"
 *             key: "brStatusId"
 *             value: ["DELIVERED"]
 *     FormConfigUpdate:
 *       type: object
 *       properties:
 *         formName:
 *           type: string
 *         field:
 *           type: string
 *         label:
 *           type: string
 *         fieldType:
 *           type: string
 *         isVisible:
 *           type: boolean
 *         condition:
 *           type: object
 *           additionalProperties: true
 *           description: JSON object for field conditions
 *         sequence:
 *           type: integer
 *       example:
 *         formName: "UserForm"
 *         field: "email"
 *         label: "Email Address"
 *         fieldType: "text"
 *         isVisible: false
 *         condition: { "Count": 1000 }
 *         sequence: 2
 */

/**
 * @swagger
 * tags:
 *   name: FormConfig
 *   description: Form configuration management
 */

/**
 * @swagger
 * paths:
 *   /formConfig/search-formConfig:
 *     post:
 *       summary: Get all FormConfig records
 *       tags: [FormConfig]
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
 *                     formName: "UserForm"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     clientId: 101
 *       responses:
 *         200:
 *           description: List of FormConfig records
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
 *                       $ref: '#/components/schemas/FormConfigBase'
 *   /formConfig/details-formConfig/{id}:
 *     post:
 *       summary: Get FormConfig by ID
 *       tags: [FormConfig]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: FormConfig ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: FormConfig details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FormConfigBase'
 *   /formConfig/add-formConfig:
 *     post:
 *       summary: Add a new FormConfig
 *       tags: [FormConfig]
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
 *               $ref: '#/components/schemas/FormConfigCreate'
 *       responses:
 *         201:
 *           description: FormConfig created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FormConfigBase'
 *   /formConfig/update-formConfig/{id}:
 *     put:
 *       summary: Update FormConfig by ID
 *       tags: [FormConfig]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: FormConfig ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FormConfigUpdate'
 *       responses:
 *         200:
 *           description: FormConfig updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FormConfigBase'
 *   /formConfig/delete-formConfig/{id}:
 *     delete:
 *       summary: Soft delete FormConfig by ID
 *       tags: [FormConfig]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: FormConfig ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: FormConfig deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 */

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_CFG_FormConfig' });

router.all('*', authService.validate);

router.post('/search-formConfig',   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-formConfig/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000]
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-formConfig', requestHandler(addData));

router.put('/update-formConfig/:id', requestHandler(updateData));

router.delete('/delete-formConfig/:id?', requestHandler(softDeleteData));

module.exports = router;
