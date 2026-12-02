const router = require('express').Router();
const {requestHandler} = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const eWayBillSerivce = require("./ewayBill.service");

const {
    fetchById,
} = require("../../../shared/helpers/masterCreator")({table:'OPS_Eway_Bill'});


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
 *     EWayBill:
 *       type: object
 *       required:
 *       - id
 *       - ewayBillNo
 *       - ewayBillDate
 *       - validUpto
 *       - userGstinStateCode
 *       - transDistance
 *       - userGstin
 *       - docNo
 *       - docDate
 *       - fromGstin
 *       - fromTrdName
 *       - fromAddr1
 *       - fromAddr2
 *       - fromPlace
 *       - fromPincode
 *       - fromStateCode
 *       - toGstin
 *       - toTrdName
 *       - toAddr1
 *       - toAddr2
 *       - toPlace
 *       - toPincode
 *       - toStateCode
 *       - totalValue
 *       - totInvValue
 *       - cgstValue
 *       - sgstValue
 *       - igstValue
 *       - transporterId
 *       - transporterName
 *       - actualDist
 *       - noValidDays
 *       - vehicleType
 *       - actFromStateCode
 *       - actToStateCode
 *       - sync
 *       - closed
 *       - extendedTimes
 *       - rejectStatus
 *       - genMode
 *       - status
 *       - transactionType
 *       - docType
 *       - subSupplyType
 *       - supplyType
 *       - itemList
 *       - vehicleDetails
 *       - customerPans
 *       properties:
 *         id:
 *           type: Integer
 *         itemList:
 *           type: object
 *           additionalProperties: true
 *         vehicleDetails:
 *           type: object
 *           additionalProperties: true
 *         clientId:
 *           type: integer
 *         createdBy:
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
 *         id: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         name: "Delhi-Mumbai Express"
 *         from: "Delhi"
 *         to: "Mumbai"
 *         serviceType: "Logistics"
 *         subServiceType: "Express"
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"iuvcxch","transitTime":"2"}]
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-04-17T10:30:00Z"

 *     EwayBillCreate:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - serviceType
 *         - subServiceType
 *       properties:
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         to:
 *           type: string
 *         serviceType:
 *           type: string
 *         subServiceType:
 *           type: string
 *         network:
 *           type: object
 *           additionalProperties: true
 *       example:
 *         name: "Delhi-Mumbai Express"
 *         from: "Delhi"
 *         to: "Mumbai"
 *         serviceType: "Logistics"
 *         subServiceType: "Express"
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"iuvcxch","transitTime":"2"}]

 *     EwayBillUpdate:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - serviceType
 *         - subServiceType
 *       properties:
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         to:
 *           type: string
 *         serviceType:
 *           type: string
 *         subServiceType:
 *           type: string
 *         network:
 *           type: object
 *           additionalProperties: true
 *       example:
 *         name: "Mumbai-Kolkata Express"
 *         from: "Mumbai"
 *         to: "Kolkata"
 *         serviceType: "Logistics"
 *         subServiceType: "Standard"
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"iuvcxch","transitTime":"2"}]
 */

/**
 * @swagger
 * tags:
 *   name: EwayBill
 *   description: EwayBill management operations
 */

/**
 * @swagger
 * paths:
 *   /ewayBill/search-ewayBill:
 *     post:
 *       summary: Get all EwayBill networks
 *       tags: [EwayBill]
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
 *           description: List of ewayBills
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
 *                       $ref: '#/components/schemas/EwayBill'
 *         401:
 *           description: Unauthorized

 *   /ewayBill/details-ewayBill/{id}:
 *     post:
 *       summary: Get ewayBill  by ID
 *       tags: [EwayBill]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: EwayBill ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: EwayBill details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/EwayBill'
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-ewayBill', requestHandler(async (req) => {
    const {body} = req;
    body.clientId = req.user.clientId;
    return eWayBillSerivce.getAllEWayBill(req.prisma , body)
}))


router.post('/details-ewayBill/:id' , requestHandler(fetchById));


module.exports = router;

