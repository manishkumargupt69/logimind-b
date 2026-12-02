const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const locationService = require("./location.service");

const {
    fetchAllData,
    fetchById,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_ADM_Branch'});


/**
 * @swagger
 * components:
 *   schemas:
 *     Location:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         branchName:
 *           type: string
 *         branchStatusId:
 *           type: string
 *           format: uuid
 *         branchTypes:
 *           type: array
 *           items:
 *             type: string
 *             format: uuid
 *         branchOpenDate:
 *           type: string
 *           format: date-time
 *         branchAddress1:
 *           type: string
 *         branchAddress2:
 *           type: string
 *         cityId:
 *           type: string
 *           format: uuid
 *         stateId:
 *           type: string
 *           format: uuid
 *         postalCodeId:
 *           type: string
 *           format: uuid
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         zoneCode:
 *           type: string
 *         zoneName:
 *           type: string
 *         contactPerson:
 *           type: string
 *         contactPhone:
 *           type: string
 *         contactEmail:
 *           type: string
 *         branchManager:
 *           type: string
 *           format: uuid
 *         billSeries:
 *           type: string
 *         billFormat:
 *           type: string
 *         creditNoteSeries:
 *           type: string
 *         debitNoteSeries:
 *           type: string
 *         crdrFormat:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *           nullable: true
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "d3a6a1b1-6c7d-4b9f-b3a1-8a4e3c2f9a0d"
 *         branchName: "Main Office"
 *         branchStatusId: "50dc9405-ad8b-4d83-9505-c2528511c15c"
 *         branchTypes: ["eaf79d0d-a874-4162-82b8-ea74c5830187"]
 *         branchOpenDate: "2025-08-20T10:30:00.000Z"
 *         branchAddress1: "Plot 21, Industrial Area"
 *         branchAddress2: "Phase 2"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         latitude: 28.4595
 *         longitude: 77.0266
 *         zoneCode: "Z1"
 *         zoneName: "Zone 1"
 *         contactPerson: "Raj Sharma"
 *         contactPhone: "+91-8888888888"
 *         contactEmail: "raj@abclogistics.in"
 *         branchManager: "76ffc4f9-6cbf-4a27-924a-0ff16bebeec7"
 *         billSeries: "BILL-2025"
 *         billFormat: "PDF"
 *         creditNoteSeries: "CRN-2025"
 *         debitNoteSeries: "DBN-2025"
 *         crdrFormat: "Standard"
 *
 *     LocationCreate:
 *       type: object
 *       properties:
 *         branchName:
 *           type: string
 *         branchStatusId:
 *           type: string
 *         branchTypes:
 *           type: array
 *           items:
 *             type: string
 *         branchOpenDate:
 *           type: string
 *           format: date-time
 *         branchAddress1:
 *           type: string
 *         branchAddress2:
 *           type: string
 *         cityId:
 *           type: string
 *         stateId:
 *           type: string
 *         postalCodeId:
 *           type: string
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         zoneCode:
 *           type: string
 *         zoneName:
 *           type: string
 *         contactPerson:
 *           type: string
 *         contactPhone:
 *           type: string
 *         contactEmail:
 *           type: string
 *         branchManager:
 *           type: string
 *         billSeries:
 *           type: string
 *         billFormat:
 *           type: string
 *         creditNoteSeries:
 *           type: string
 *         debitNoteSeries:
 *           type: string
 *         crdrFormat:
 *           type: string
 *       example:
 *         branchName: "Main Office"
 *         branchStatusId: "50dc9405-ad8b-4d83-9505-c2528511c15c"
 *         branchTypes: ["eaf79d0d-a874-4162-82b8-ea74c5830187"]
 *         branchOpenDate: "2025-08-20T10:30:00.000Z"
 *         branchAddress1: "Plot 21, Industrial Area"
 *         branchAddress2: "Phase 2"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         latitude: 28.4595
 *         longitude: 77.0266
 *         zoneCode: "Z1"
 *         zoneName: "Zone 1"
 *         contactPerson: "Raj Sharma"
 *         contactPhone: "+91-8888888888"
 *         contactEmail: "raj@abclogistics.in"
 *         branchManager: "76ffc4f9-6cbf-4a27-924a-0ff16bebeec7"
 *         billSeries: "BILL-2025"
 *         billFormat: "PDF"
 *         creditNoteSeries: "CRN-2025"
 *         debitNoteSeries: "DBN-2025"
 *         crdrFormat: "Standard"
 *
 *     LocationUpdate:
 *       type: object
 *       properties:
 *         branchName:
 *           type: string
 *         branchStatusId:
 *           type: string
 *         branchTypes:
 *           type: array
 *           items:
 *             type: string
 *         branchOpenDate:
 *           type: string
 *           format: date-time
 *         branchAddress1:
 *           type: string
 *         branchAddress2:
 *           type: string
 *         cityId:
 *           type: string
 *         stateId:
 *           type: string
 *         postalCodeId:
 *           type: string
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         zoneCode:
 *           type: string
 *         zoneName:
 *           type: string
 *         contactPerson:
 *           type: string
 *         contactPhone:
 *           type: string
 *         contactEmail:
 *           type: string
 *         branchManager:
 *           type: string
 *         billSeries:
 *           type: string
 *         billFormat:
 *           type: string
 *         creditNoteSeries:
 *           type: string
 *         debitNoteSeries:
 *           type: string
 *         crdrFormat:
 *           type: string
 *       example:
 *         branchName: "Main Office"
 *         branchStatusId: "50dc9405-ad8b-4d83-9505-c2528511c15c"
 *         branchTypes: ["eaf79d0d-a874-4162-82b8-ea74c5830187"]
 *         branchOpenDate: "2025-08-20T10:30:00.000Z"
 *         branchAddress1: "Plot 21, Industrial Area"
 *         branchAddress2: "Phase 2"
 *         cityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         stateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         postalCodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         latitude: 28.4595
 *         longitude: 77.0266
 *         zoneCode: "Z1"
 *         zoneName: "Zone 1"
 *         contactPerson: "Raj Sharma"
 *         contactPhone: "+91-8888888888"
 *         contactEmail: "raj@abclogistics.in"
 *         branchManager: "76ffc4f9-6cbf-4a27-924a-0ff16bebeec7"
 *         billSeries: "BILL-2025"
 *         billFormat: "PDF"
 *         creditNoteSeries: "CRN-2025"
 *         debitNoteSeries: "DBN-2025"
 *         crdrFormat: "Standard"
 */

/**
 * @swagger
 * tags:
 *   - name: Location
 *     description: Location management APIs
 */

/**
 * @swagger
 * paths:
 *   /location/search-location:
 *     post:
 *       summary: Get all locations
 *       tags: [Location]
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
 *           description: List of location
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
 *                       $ref: '#/components/schemas/Location'
 *         401:
 *           description: Unauthorized
 *
 *   /location/details-location/{id}:
 *     post:
 *       summary: Get location by ID
 *       tags: [Location]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Location ID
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
 *           description: Location details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Location'
 *         401:
 *           description: Unauthorized
 *
 * /location/add-location:
 *   post:
 *     summary: Add a new location
 *     tags: [Location]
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
 *             $ref: '#/components/schemas/LocationCreate'
 *     responses:
 *       201:
 *         description: Location created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/Location'
 *       401:
 *         description: Unauthorized
 * /location/update-location/{id}:
 *   put:
 *     summary: Update location by ID
 *     tags: [Location]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Location ID
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LocationUpdate'
 *     responses:
 *       200:
 *         description: Location updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/Location'
 *       401:
 *         description: Unauthorized
 * /location/delete-location/{id}:
 *   delete:
 *     summary: Delete location by ID
 *     tags: [Location]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: Location ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Location deleted successfully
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
 *                   example: Location deleted
 *       401:
 *         description: Unauthorized
 */

router.all('*',authService.validate);

router.post('/search-location',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-location/:id',  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-location', requestHandler(async (req) => {
    const { body } = req;
    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.createdBy = req.user.name;
    body.createdById = req.user.id;
    body.createdByRole = req.user.role;
    return locationService.addLocation(body);
}));

router.put('/update-location/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.updateBy = req.user.id;
    body.updateAt = new Date();
    return locationService.updateLocation(body, id);
}));

router.delete('/delete-location/:id?',requestHandler(deleteData));

module.exports = router;

