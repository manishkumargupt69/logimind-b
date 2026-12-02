const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_FLT_Oem' });

/**
 * @swagger
 * components:
 *   schemas:
 *     OemBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         nameCode:
 *           type: string
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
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
 *         oemProducts:
 *           type: array
 *           items:
 *             type: object
 *       example:
 *         id: "uuid"
 *         name: "Toyota"
 *         code: "TOY001"
 *         nameCode: "Toyota - TOY001"
 *         clientId: 1
 *         companyId: "company-uuid"
 *
 *     OemCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         nameCode:
 *           type: string
 *       example:
 *         name: "Toyota"
 *         code: "TOY001"
 *
 *     OemUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/OemCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: OEMMaster
 *     description: OEM (Make) master management APIs
 */

/**
 * @swagger
 * paths:
 *   /oem/search-oem:
 *     post:
 *       summary: Get all OEM makes
 *       tags: [OEMMaster]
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
 *                     name: "Toyota"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     oemProducts: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of OEM makes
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
 *                       $ref: '#/components/schemas/OemBase'
 *         401:
 *           description: Unauthorized
 *
 *   /oem/details-oem/{id}:
 *     post:
 *       summary: Get OEM make by ID
 *       tags: [OEMMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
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
 *                     oemProducts: true
 *       responses:
 *         200:
 *           description: OEM make details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/OemBase'
 *         401:
 *           description: Unauthorized
 *
 *   /oem/add-oem:
 *     post:
 *       summary: Add a new OEM make
 *       tags: [OEMMaster]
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
 *               $ref: '#/components/schemas/OemCreate'
 *       responses:
 *         201:
 *           description: OEM make created
 *         401:
 *           description: Unauthorized
 *
 *   /oem/update-oem/{id}:
 *     put:
 *       summary: Update OEM make by ID
 *       tags: [OEMMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/OemUpdate'
 *       responses:
 *         200:
 *           description: OEM make updated
 *         401:
 *           description: Unauthorized
 *
 *   /oem/delete-oem/{id}:
 *     delete:
 *       summary: Soft delete OEM make by ID
 *       tags: [OEMMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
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
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *       responses:
 *         200:
 *           description: OEM make deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-oem', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-oem/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-oem', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-oem/:id', requestHandler(updateData));

router.delete('/delete-oem/:id?', requestHandler(softDeleteData));

module.exports = router;

