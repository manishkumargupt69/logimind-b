const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const prisma = require("../../../../shared/prisma/prisma");
const quickCodeService = require("./quickCode.service");
const AppError = require('../../../../shared/errors/AppError');

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_GeneralCode'})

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
 *     QuickBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           description: The unique identifier for the Quick entry
 *         moduleName:
 *           type: string
 *           description: The module name associated with the entry
 *         codeType:
 *           type: string
 *           description: The page associated with the entry
 *         codeValue:
 *           type: string
 *           description: The category associated with the entry
 *         description:
 *           type: string
 *           description: The dropdown associated with the entry
 *         clientId:
 *           type: integer
 *           description: The client ID
 *         createdBy:
 *           type: string
 *           description: Who created the entry
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the entry was created
 *         updateBy:
 *           type: string
 *           description: Who last updated the entry
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the entry was last updated
 *       example:
 *         id: "3fa85f64-5717-4562-b3fc-2c963f66afa6"
 *         moduleName: "GeneralCode"
 *         codeType: "dashboard"
 *         codeValue: "Settings"
 *         description: "Themes"
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2023-01-01T12:00:00Z"

 *     QuickCreate:
 *       type: object
 *       required:
 *         - moduleName
 *         - codeType
 *         - codeValue
 *         - description
 *       properties:
 *         moduleName:
 *           type: string
 *           description: The module name associated with the entry
 *         codeType:
 *           type: string
 *           description: The page associated with the entry
 *         codeValue:
 *           type: string
 *           description: The category associated with the entry
 *         description:
 *           type: string
 *           description: The dropdown associated with the entry
 *       example:
 *         moduleName: "GeneralCode"
 *         codeType: "dashboard"
 *         codeValue: "Settings"
 *         description: "Themes"
 *     QuickUpdate:
 *       type: object
 *       required:
 *         - moduleName
 *         - codeType
 *         - codeValue
 *         - description
 *       properties:
 *         moduleName:
 *           type: string
 *           description: The module name associated with the entry
 *         codeType:
 *           type: string
 *           description: The codeType associated with the entry
 *         codeValue:
 *           type: string
 *           description: The codeValue associated with the entry
 *         description:
 *           type: string
 *           description: The description associated with the entry
 *       example:
 *         moduleName: "General Code"
 *         codeType: "dashboard"
 *         codeValue: "Settings"
 *         description: "Themes"
 */

/**
 * @swagger
 * tags:
 *   name: GeneralCode
 *   description: GeneralCode management
 */

/**
 * @swagger
 * paths:
 *   /quick/search-generalCode:
 *     post:
 *       summary: Get all Quick entries
 *       tags: [GeneralCode]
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
 *           description: List of quick codes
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
 *                       $ref: '#/components/schemas/QuickBase'
 *         401:
 *           description: Unauthorized
 *
 *   /quick/details-generalCode/{id}:
 *     post:
 *       summary: Get quick by ID
 *       tags: [GeneralCode]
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
 *           description: Quick details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/QuickBase'
 *         401:
 *           description: Unauthorized

 *   /quick/add-generalCode:
 *     post:
 *       summary: Add a new GeneralCode entry
 *       tags: [GeneralCode]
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
 *               $ref: '#/components/schemas/QuickCreate'
 *       responses:
 *         201:
 *           description: GeneralCode entry created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/QuickBase'
 *         401:
 *           description: Unauthorized

 *   /quick/update-generalCode/{id}:
 *     put:
 *       summary: Update GeneralCode entry by ID
 *       tags: [GeneralCode]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: UUID of the GeneralCode entry
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/QuickUpdate'
 *       responses:
 *         200:
 *           description: GeneralCode entry updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/QuickBase'
 *         401:
 *           description: Unauthorized

 *   /quick/delete-generalCode/{id}:
 *     delete:
 *       summary: Soft delete GeneralCode entry by ID
 *       tags: [GeneralCode]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: UUID of the GeneralCode entry
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: GeneralCode entry deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/QuickBase'
 *         401:
 *           description: Unauthorized
 *
 * /quick/upsert-alias:
 *   post:
 *     summary: Add or update client-wise alias for GeneralCode
 *     description: Creates a new alias if it doesn't exist, updates if it does
 *     tags: [GeneralCode]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - generalCodeId
 *               - aliasName
 *             properties:
 *               generalCodeId:
 *                 type: string
 *                 description: The ID of the general code
 *               aliasName:
 *                 type: string
 *                 description: The client-specific alias name
 *               roleIds:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Array of role IDs (optional)
 *             example:
 *               generalCodeId: "3fa85f64-5717-4562-b3fc-2c963f66afa6"
 *               aliasName: "My Custom Name"
 *               roleIds: ["role-id-1", "role-id-2"]
 *     responses:
 *       200:
 *         description: Alias upserted successfully
 */


router.all('*',authService.validate , authService.authorizeRole);

router.post('/search-generalCode' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
        if(req.headers && req.headers['role']){
            req.body.roleId = req.headers['role'];
        }
    } else {
        req.body.clientId = 1000;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-generalCode/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
        if(req.headers && req.headers['role']){
            req.body.roleId = req.headers['role'];
        }
    } else {
        req.body.clientId = 1000;
    }
    return requestHandler(fetchById)(req, res, next);
});

// Helper function to check for duplicates in Super Admin data
async function checkDuplicateInSuperAdmin(req, isUpdate = false) {
    const currentId = isUpdate ? req.params.id : undefined;
    const { codeType, codeValue } = req.body;

    if (isUpdate && !codeType && !codeValue) {
        return;
    }

    if (req.user.role !== "Super Admin") {
        req.body.companyId = req.headers['company'];

        const duplicate = await prisma.MST_GBL_GeneralCode.findFirst({
            where: {
                ...(codeType && { codeType }),
                ...(codeValue && { codeValue }),
                clientId: 1000,
                deleted: false,
                ...(currentId && { id: { not: currentId } })
            }
        });

        if (duplicate) {
            throw AppError.badRequest(
                "This entry already exists in Super Admin data and cannot be duplicated by client."
            );
        }
    } else {
        const duplicate = await prisma.MST_GBL_GeneralCode.findFirst({
            where: {
                deleted: false,
                ...(codeType && { codeType }),
                ...(codeValue && { codeValue }),
                ...(currentId && { id: { not: currentId } })
            }
        });

        if (duplicate) {
            throw AppError.badRequest("Duplicate entry is not allowed.");
        }
    }
}

router.post('/add-generalCode', requestHandler(async (req, res, next) => {
    await checkDuplicateInSuperAdmin(req);
    const { body } = req;
    body.clientId = req.user.clientId;
    body.createdBy = req.user.name;
    body.createdById = req.user.id;
    body.createdByRole = req.user.role;
    return quickCodeService.addQuickCode(body);
}));

router.put('/update-generalCode/:id', requestHandler(async (req, res, next) => {
    await checkDuplicateInSuperAdmin(req, true);
    const { id } = req.params;
    const { body } = req;
    body.updateBy = req.user.name;
    body.updateAt = new Date();
    return quickCodeService.updateQuickCode(body, id, req.user);
}));

router.delete('/delete-generalCode/:id?', requestHandler(softDeleteData));

router.post('/upsert-alias', requestHandler(async (req, res, next) => {
    const { generalCodeId, aliasName, roleIds } = req.body;

    if (!generalCodeId || !aliasName) {
        throw AppError.badRequest('generalCodeId and aliasName are required');
    }

    const aliasPayload = {
        generalCodeId,
        aliasName,
        roleIds: roleIds || [],
        clientId: req.user.clientId,
        companyId: req.headers['company'],
        createdBy: req.user.name,
        createdById: req.user.id,
        createdByRole: req.user.role
    };

    return quickCodeService.upsertAlias(aliasPayload);
}));

module.exports = router;


