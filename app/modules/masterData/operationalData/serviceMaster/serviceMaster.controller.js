const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const prisma = require("../../../../shared/prisma/prisma");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Service'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ServiceBase:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: The unique identifier for the service Master
 *         serviceNameId:
 *           type: string
 *           description: The id of the Quick code
 *         serviceCode:
 *           type: string
 *           description: The code of the Quick code
 *         description:
 *           type: string
 *         cnType:
 *           type: string
 *           enum: [HHG, Commercial]
 *         clientId:
 *           type: integer
 *           description: The client ID
 *         createdBy:
 *           type: string
 *           description: Who created the Service
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the service was created
 *         updateBy:
 *           type: string
 *           description: Who updated the district
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: The timestamp when the Service was last updated
 *       example:
 *         id: 1
 *         serviceNameId: "ebc61681-d2a4-4e5c-9b03-29e5af7c5edf"
 *         serviceCode: "EXP"
 *         cnType: "HHG"
 *         description: "Door-to-door delivery with real-time tracking"
 *         clientId: 1000
 *         createdBy: Super Admin
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updateBy: Admin
 *         updateAt: "2023-01-01T12:00:00Z"
 *
 *     ServiceCreate:
 *       type: object
 *       required:
 *         - serviceNameId
 *         - serviceCode
 *         - description
 *       properties:
 *         serviceNameId:
 *           type: string
 *           description: The id of service name
 *         serviceCode:
 *          type: string
 *          description: The code of the service
 *         description:
 *           type: string
 *           description: Description of the service
 *         cnType:
 *           type: string
 *           enum: [HHG, Commercial]
 *           description: CN type for this service
 *       example:
 *           serviceNameId: "ebc61681-d2a4-4e5c-9b03-29e5af7c5edf"
 *           serviceCode: "EXP"
 *           cnType: "HHG"
 *           description: "Door-to-door delivery with real-time tracking"
 *     ServiceUpdate:
 *       type: object
 *       required:
 *         - serviceNameId
 *         - serviceCode
 *         - description
 *       properties:
 *         serviceNameId:
 *           type: string
 *           description: The id of service name
 *         serviceCode:
 *           type: string
 *           description: The code of the service
 *         description:
 *           type: string
 *           description: Description of the service
 *         cnType:
 *           type: string
 *           enum: [HHG, Commercial]
 *           description: CN type for this service
 *       example:
 *           serviceNameId: "ebc61681-d2a4-4e5c-9b03-29e5af7c5edf"
 *           serviceCode: "EXP"
 *           cnType: "Commercial"
 *           description: "Door-to-door delivery with real-time tracking"
 */

/**
 * @swagger
 * tags:
 *   name: ServiceMaster
 *   description: ServiceMaster management
 */

/**
 * @swagger
 * paths:
 *   /service/search-service:
 *     post:
 *       summary: Get all services
 *       tags: [ServiceMaster]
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
 *           description: List of services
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
 *                       $ref: '#/components/schemas/ServiceBase'
 *         401:
 *           description: Unauthorized
 *
 *   /service/details-service/{id}:
 *     post:
 *       summary: Get service by ID
 *       tags: [ServiceMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: service ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: service details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceBase'
 *         401:
 *           description: Unauthorized
 *
 *   /service/add-service:
 *     post:
 *       summary: Add a new service
 *       tags: [ServiceMaster]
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
 *               $ref: '#/components/schemas/ServiceCreate'
 *       responses:
 *         201:
 *           description: services created successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceBase'
 *         401:
 *           description: Unauthorized
 *
 *   /service/update-service/{id}:
 *     put:
 *       summary: Update services by ID
 *       tags: [ServiceMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: service ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ServiceUpdate'
 *       responses:
 *         200:
 *           description: service updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceBase'
 *         401:
 *           description: Unauthorized
 *
 *   /service/delete-service/{id}:
 *     delete:
 *       summary: Soft delete services by ID
 *       tags: [ServiceMaster]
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
 *           description: service deleted successful
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceBase'
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-service' ,(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-service/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-service', async (req, res, next) => {
    req.body.companyId = req.headers['company'];
    const serviceName = await prisma.MST_INV_Item.findFirst({where:{id:req.body.serviceNameId}});
    req.body.serviceCode = await commonUtil.autoGenerateCode('MST_OPS_Service', 'SRV', 'serviceCode',req.user?.clientId ?? 1000 ,req.body.companyId);
    req.body.nameCode = serviceName.itemName + " (" + req.body.serviceCode + ")";
    return requestHandler(addData)(req, res, next);
});

router.put('/update-service/:id',async (req, res, next) => {
    req.body.companyId = req.headers['company'];
    const serviceName = await prisma.MST_INV_Item.findFirst({where:{id:req.body.serviceNameId}});
    req.body.serviceCode = await commonUtil.autoGenerateCode('MST_OPS_Service', 'SRV', 'serviceCode',req.user?.clientId ?? 1000 ,req.body.companyId);
    req.body.nameCode = serviceName.itemName + " (" + req.body.serviceCode + ")";
    return requestHandler(updateData)(req, res, next);
});

router.delete('/delete-service/:id?',requestHandler(softDeleteData));

module.exports = router;
