const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_FLT_Fleet_Traffic'})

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
 *     FleetTraffic:
 *       type: object
 *       required:
 *         - hubName
 *         - hubCode
 *         - fleetTrafficName
 *         - fleetSupervisor
 *         - email
 *       properties:
 *         id:
 *           type: string
 *         branchId:
 *           type: string
 *         fleetTrafficName:
 *           type: string
 *         fleetSupervisor:
 *           type: string
 *         email:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         branchId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         fleetTrafficName: "North Express Fleet"
 *         fleetSupervisor: "Rajesh Kumar"
 *         email: "rajesh.kumar@logistics.in"
 *
 *     FleetTrafficCreate:
 *       type: object
 *       required:
 *         - branchId
 *         - fleetTrafficName
 *         - fleetSupervisor
 *         - email
 *       properties:
 *         id:
 *           type: string
 *         branchId:
 *           type: string
 *         fleetTrafficName:
 *           type: string
 *         fleetSupervisor:
 *           type: string
 *         email:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         branchId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         fleetTrafficName: "North Express Fleet"
 *         fleetSupervisor: "Rajesh Kumar"
 *         email: "rajesh.kumar@logistics.in"
 *
 *     FleetTrafficUpdate:
 *       type: object
 *       required:
 *         - branchId
 *         - fleetTrafficName
 *         - fleetSupervisor
 *         - email
 *       properties:
 *         id:
 *           type: string
 *         branchId:
 *           type: string
 *         fleetTrafficName:
 *           type: string
 *         fleetSupervisor:
 *           type: string
 *         email:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         branchId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         fleetTrafficName: "North Express Fleet"
 *         fleetSupervisor: "Rajesh Kumar"
 *         email: "rajesh.kumar@logistics.in"
 */

/**
 * @swagger
 * tags:
 *   - name: Fleet Traffic
 *     description: FleetTraffic management operations
 */

/**
 * @swagger
 * paths:
 *   /fleetTraffic/search-fleetTraffic:
 *     post:
 *       summary: Get all fleet Traffic
 *       tags: [Fleet Traffic]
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
 *           description: List of fleet Traffic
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
 *                       $ref: '#/components/schemas/FleetTraffic'
 *         401:
 *           description: Unauthorized
 *
 *   /fleetTraffic/details-fleetTraffic/{id}:
 *     post:
 *       summary: Get fleet Traffic by ID
 *       tags: [Fleet Traffic]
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
 *           description: Fleet Traffic ID
 *       responses:
 *         200:
 *           description: Fleet Tarffic details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FleetTraffic'
 *         401:
 *           description: Unauthorized
 *   /fleetTraffic/add-fleetTraffic:
 *     post:
 *       summary: Add a new fleet Traffic
 *       tags: [Fleet Traffic]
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
 *               $ref: '#/components/schemas/FleetTrafficCreate'
 *       responses:
 *         201:
 *           description: Fleet Traffic created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FleetTraffic'
 *         401:
 *           description: Unauthorized
 *   /fleetTraffic/update-fleetTraffic/{id}:
 *     put:
 *       summary: Update fleet Traffic by ID
 *       tags: [Fleet Traffic]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Fleet Traffic ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FleetTrafficUpdate'
 *       responses:
 *         200:
 *           description: Fleet Traffic updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FleetTraffic'
 *         401:
 *           description: Unauthorized
 *
 *   /fleetTraffic/delete-fleetTraffic/{id}:
 *     delete:
 *       summary: Delete fleet Traffic by ID
 *       tags: [Fleet Traffic]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Fleet Traffic ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Fleet Traffic successfully deleted
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/FleetTraffic'
 *         401:
 *           description: Unauthorized
 *
 *
 */


router.all('*',authService.validate);

router.post('/search-fleetTraffic' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-fleetTraffic/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-fleetTraffic', (req, res, next) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res, next);
});

router.put('/update-fleetTraffic/:id',requestHandler(updateData));

router.delete('/delete-fleetTraffic/:id',requestHandler(deleteData));

module.exports = router;
