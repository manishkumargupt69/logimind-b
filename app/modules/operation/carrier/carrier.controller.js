const router = require('express').Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../shared/helpers/masterCreator")({table:'MST_OPS_Carrier'})

/**
 * @swagger
 * components:
 *   schemas:
 *     Carrier:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         name:
 *           type: string
 *         carrierTypeId:
 *           type: string
 *         contactPerson:
 *           type: string
 *           nullable: true
 *         email:
 *           type: string
 *           nullable: true
 *         phone:
 *           type: string
 *           nullable: true
 *         address:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         name: "Blue Dart"
 *         code: "BD001"
 *         carrierTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         contactPerson: "John Doe"
 *         email: "john@bluedart.com"
 *         phone: "+91-9999999999"
 *         address: "Mumbai, India"
 *
 *     CarrierCreate:
 *       type: object
 *       required:
 *         - name
 *         - code
 *         - carrierTypeId
 *       properties:
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         carrierTypeId:
 *           type: string
 *         contactPerson:
 *           type: string
 *           nullable: true
 *         email:
 *           type: string
 *           nullable: true
 *         phone:
 *           type: string
 *           nullable: true
 *         address:
 *           type: string
 *           nullable: true
 *       example:
 *         name: "Blue Dart"
 *         carrierTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         vehicleTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         contactPerson: "John Doe"
 *         email: "john@bluedart.com"
 *         phone: "+91-9999999999"
 *         address: "Mumbai, India"
 *
 *     CarrierUpdate:
 *       type: object
 *       required:
 *         - id
 *         - name
 *         - code
 *         - carrierTypeId
 *       properties:
 *         id:
 *           type: string
 *         name:
 *           type: string
 *         code:
 *           type: string
 *         carrierTypeId:
 *           type: string
 *         contactPerson:
 *           type: string
 *           nullable: true
 *         email:
 *           type: string
 *           nullable: true
 *         phone:
 *           type: string
 *           nullable: true
 *         address:
 *           type: string
 *           nullable: true
 *       example:
 *         id: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         name: "Blue Dart"
 *         code: "BD001"
 *         carrierTypeId: "051d960b-45c1-44f5-8326-fc5715064ecb"
 *         contactPerson: "John Doe"
 *         email: "john@bluedart.com"
 *         phone: "+91-9999999999"
 *         address: "Mumbai, India"
 */

/**
 * @swagger
 * tags:
 *   name: Carrier
 *   description: Carrier management
 */

/**
 * @swagger
 * paths:
 *   /carrier/search-carrier:
 *     post:
 *       summary: Get all carriers
 *       tags: [Carrier]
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
 *                     name: "Blue Dart"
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
 *                     carrierType: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of carriers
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
 *                       $ref: '#/components/schemas/Carrier'
 *         401:
 *           description: Unauthorized
 *
 *   /carrier/details-carrier/{id}:
 *     post:
 *       summary: Get carrier by ID
 *       tags: [Carrier]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: carrier ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: carrier details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Carrier'
 *         401:
 *           description: Unauthorized
 *
 *   /carrier/add-carrier:
 *     post:
 *       summary: Add a new carrier
 *       tags: [Carrier]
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
 *               $ref: '#/components/schemas/CarrierCreate'
 *       responses:
 *         201:
 *           description: carrier created successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Carrier'
 *         401:
 *           description: Unauthorized
 *
 *   /carrier/update-carrier/{id}:
 *     put:
 *       summary: Update carrier by ID
 *       tags: [Carrier]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: carrier ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CarrierUpdate'
 *       responses:
 *         200:
 *           description: carrier updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Carrier'
 *         401:
 *           description: Unauthorized
 *
 *   /carrier/delete-carrier/{id}:
 *     delete:
 *       summary: Delete carrier by ID
 *       tags: [Carrier]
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
 *       responses:
 *         200:
 *           description: carrier deleted successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Carrier'
 *         401:
 *           description: Unauthorized
 */

router.all('*', authService.validate);

router.post('/search-carrier', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-carrier/:id', requestHandler(fetchById));

router.post('/add-carrier', (req, res) => {
    req.body.companyId = req.headers['company'];
    req.body.nameCode = req.body.name + " (" + req.body.code + ")";
    return requestHandler(addData)(req, res);
});
router.put('/update-carrier/:id', (req, res) => {
    req.body.nameCode = req.body.name + " (" + req.body.code + ")";
    return requestHandler(updateData)(req, res);
});

router.delete('/delete-carrier/:id?', requestHandler(softDeleteData));

module.exports = router;
