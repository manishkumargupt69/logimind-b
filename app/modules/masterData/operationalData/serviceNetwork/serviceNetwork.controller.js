const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const networkService = require("./serviceNetwork.service");

const {
    fetchById,
    softDeleteData,
    createLog,
    fetchAllData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_OPS_Service_Network'})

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
 *     ServiceNetwork:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - serviceId
 *         - subServiceId
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         to:
 *           type: string
 *         serviceId:
 *           type: string
 *         subServiceId:
 *           type: string
 *         pickupAndDelivery:
 *           type: boolean
 *           default: false
 *         network:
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
 *         serviceId: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         subServiceId: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         pickupAndDelivery: true
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12","transitTime":"2"}]
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-04-17T10:30:00Z"

 *     ServiceNetworkCreate:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - serviceId
 *         - subServiceId
 *       properties:
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         to:
 *           type: string
 *         serviceId:
 *           type: string
 *         subServiceId:
 *           type: string
 *         pickupAndDelivery:
 *           type: boolean
 *           default: false
 *         network:
 *           type: object
 *           additionalProperties: true
 *       example:
 *         name: "Delhi-Mumbai Express"
 *         from: "Delhi"
 *         to: "Mumbai"
 *         serviceId: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         subServiceId: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         pickupAndDelivery: true
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"0d1fbc45-3a50-48d7-a786-e85ea939dc38","transitTime":2}]

 *     ServiceNetworkUpdate:
 *       type: object
 *       required:
 *         - name
 *         - from
 *         - to
 *         - serviceId
 *         - subServiceId
 *       properties:
 *         name:
 *           type: string
 *         from:
 *           type: string
 *         to:
 *           type: string
 *         serviceId:
 *           type: string
 *         subServiceId:
 *           type: string
 *         pickupAndDelivery:
 *           type: boolean
 *           default: false
 *         network:
 *           type: object
 *           additionalProperties: true
 *       example:
 *         name: "Mumbai-Kolkata Express"
 *         from: "Mumbai"
 *         to: "Kolkata"
 *         serviceId: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         subServiceId: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         pickupAndDelivery: true
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"0d1fbc45-3a50-48d7-a786-e85ea939dc38","transitTime":2}]
 */

/**
 * @swagger
 * tags:
 *   name: ServiceNetwork
 *   description: Service network management operations
 */

/**
 * @swagger
 * paths:
 *   /serviceNetwork/search-serviceNetwork:
 *     post:
 *       summary: Get all service networks
 *       tags: [ServiceNetwork]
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
 *           description: List of serviceNetworks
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
 *                       $ref: '#/components/schemas/ServiceNetwork'
 *         401:
 *           description: Unauthorized
 *
 *   /serviceNetwork/details-serviceNetwork/{id}:
 *     post:
 *       summary: Get serviceNetwork by ID
 *       tags: [ServiceNetwork]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ServiceNetwork ID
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
 *           description: ServiceNetwork details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceNetwork'
 *         401:
 *           description: Unauthorized
 *
 *   /serviceNetwork/add-serviceNetwork:
 *     post:
 *       summary: Add a new service network
 *       tags: [ServiceNetwork]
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
 *               $ref: '#/components/schemas/ServiceNetworkCreate'
 *       responses:
 *         201:
 *           description: Service network created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceNetwork'
 *         401:
 *           description: Unauthorized

 *   /serviceNetwork/update-serviceNetwork/{id}:
 *     put:
 *       summary: Update service network by ID
 *       tags: [ServiceNetwork]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Service Network ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ServiceNetworkUpdate'
 *       responses:
 *         200:
 *           description: Service network updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceNetwork'
 *         401:
 *           description: Unauthorized

 *   /serviceNetwork/delete-serviceNetwork/{id}:
 *     delete:
 *       summary: Soft delete service network by ID
 *       tags: [ServiceNetwork]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Service Network ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Service network deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/ServiceNetwork'
 *         401:
 *           description: Unauthorized
 */


router.all('*',authService.validate);

router.post('/search-serviceNetwork', (req, res, next) => {return requestHandler(async (req, res, next) => {
    const prisma = req.prisma;
    if (req.user.role !== "Super Admin") {
            req.body.clientId = [req.user.clientId, 1000];
            req.body.companyId = req.headers['company'];
        }

        // Check consignor & consignee
        if (req.body.filters?.consignorId && req.body.filters?.consigneeId) {
            const consignor = await prisma.MST_OPS_ShipPoint.findUnique({
                where: { id: req.body.filters.consignorId },
                include: { city: { include: { clientWiseCity: {
                    select: { salesOffice: true }
                }} } }
            });
            const consignee = await prisma.MST_OPS_ShipPoint.findUnique({
                where: { id: req.body.filters.consigneeId },
                include: { city: { include: { clientWiseCity: {
                    select: { salesOffice: true }
                }} } }
            });

            if (consignor && consignee) {
                let fetchServiceNetwork = await prisma.MST_OPS_Service_Network.findFirst({
                    where: {
                        serviceId: req.body.filters.serviceId,
                        subServiceId: req.body.filters.subServiceId,
                        fromGeoName: consignor.city.name,
                        toGeoName: consignee.city.name
                    }
                });

                if (!fetchServiceNetwork) {
                    const consignorSalesOfficeName = consignor.city?.clientWiseCity?.[0]?.salesOffice?.branchName;
                    const consigneeSalesOfficeName = consignee.city?.clientWiseCity?.[0]?.salesOffice?.branchName;

                    fetchServiceNetwork = await prisma.MST_OPS_Service_Network.findFirst({
                        where: {
                            serviceId: req.body.filters.serviceId,
                            subServiceId: req.body.filters.subServiceId,
                            fromGeoName: consignorSalesOfficeName,
                            toGeoName: consigneeSalesOfficeName
                        }
                    });
                }

                if (fetchServiceNetwork) {
                    req.body.filters = { id: fetchServiceNetwork.id };
                }else{
                    req.body.filters = { id: "d3e25065-07d9-46db-8058-a60fe8073215" };
                    // just for blank return
                }
            }
        }
        return fetchAllData(req);
    })(req, res, next);
});

async function resolveServiceNetwork({prisma,consignorId,consigneeId,serviceId,subServiceId}) {
    const consignor = await prisma.MST_OPS_ShipPoint.findUnique({
        where: {id: consignorId},
        include: {city: {include: {clientWiseCity: {
                        select: {salesOffice: true}}}}}});
    const consignee = await prisma.MST_OPS_ShipPoint.findUnique({
        where: {id: consigneeId},
        include: {city: {include: {clientWiseCity: {
                        select: {salesOffice: true}}}}}});

    if (!consignor) {throw new Error(`Consignor '${consignorId}' not found.`);}

    if (!consignee) {throw new Error(`Consignee '${consigneeId}' not found.`);}

    let serviceNetwork = await prisma.MST_OPS_Service_Network.findFirst({
            where: {serviceId,subServiceId,fromGeoName: consignor.city?.name,toGeoName: consignee.city?.name}
        });

    if (!serviceNetwork) {
        const consignorSalesOfficeName =
            consignor.city?.clientWiseCity?.[0]?.salesOffice?.branchName;

        const consigneeSalesOfficeName =
            consignee.city?.clientWiseCity?.[0]?.salesOffice?.branchName;

        serviceNetwork =
            await prisma.MST_OPS_Service_Network.findFirst({
                where: {serviceId,subServiceId,fromGeoName: consignorSalesOfficeName,toGeoName: consigneeSalesOfficeName}});
    }
    return serviceNetwork;
}

router.post('/add-serviceNetwork', requestHandler(async (req) => {
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.createdById = req.user.id;
    return networkService.addNetwork(req.prisma, body)

}));

router.put('/update-serviceNetwork/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.clientId = req.user.clientId;
    await createLog(req);
    return networkService.updateNetwork( req.prisma ,body,id)
}));

router.post('/details-serviceNetwork/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-serviceNetwork/:id?',requestHandler(softDeleteData));

module.exports = router;
module.exports.resolveServiceNetwork = resolveServiceNetwork;
