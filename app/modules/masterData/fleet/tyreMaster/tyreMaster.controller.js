const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const tyreService = require("./tyreMaster.service");

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_FLT_Tyre_Master" });

/**
 * @swagger
 * components:
 *   schemas:
 *     TyreMasterCreate:
 *       type: object
 *       required: [tyreNumber, tyreItemId, statusId]
 *       properties:
 *         tyreNumber:
 *           type: string
 *           description: Unique tyre serial/number
 *         tyreItemId:
 *           type: string
 *           format: uuid
 *           description: Item master ID for the tyre
 *         tyreTypeId:
 *           type: string
 *           format: uuid
 *         make:
 *           type: string
 *         model:
 *           type: string
 *         size:
 *           type: string
 *         statusId:
 *           type: string
 *           format: uuid
 *           description: Current tyre status (GeneralCode - TyreStatus)
 *         stockStatusId:
 *           type: string
 *           format: uuid
 *           description: Stock status (GeneralCode - TyreStockStatus)
 *         totalKms:
 *           type: number
 *           default: 0
 *         currentKms:
 *           type: number
 *           default: 0
 *         currentDepth:
 *           type: number
 *         initialKm:
 *           type: number
 *         purchaseDate:
 *           type: string
 *           format: date-time
 *         purchaseBillNo:
 *           type: string
 *         purchaseCost:
 *           type: number
 *         currentCost:
 *           type: number
 *         vendorId:
 *           type: string
 *           format: uuid
 *         oemVehicleId:
 *           type: string
 *           format: uuid
 *           description: Vehicle the tyre was originally fitted on
 *         currentVehicleId:
 *           type: string
 *           format: uuid
 *           description: Vehicle currently fitted on
 *         currentLocationId:
 *           type: string
 *           format: uuid
 *           description: Branch where tyre is currently located
 *         currentStoreId:
 *           type: string
 *           format: uuid
 *           description: Store where tyre is currently stocked
 *         wheelPositionId:
 *           type: string
 *           format: uuid
 *           description: Wheel position (GeneralCode - TyreWheelPosition)
 *         stepney:
 *           type: boolean
 *           default: false
 *         life:
 *           type: integer
 *           default: 0
 *         remarks:
 *           type: string
 *       example:
 *         tyreNumber: "MRF123456"
 *         tyreItemId: "8a9d581e-0ae7-4429-a0ea-bf21169525d8"
 *         statusId: "0f4788b1-5d12-477a-a68f-9ecb59a37df5"
 *         stockStatusId: "1a2c4b49-1552-4f68-8969-f7e5cedc1cc2"
 *         make: "MRF"
 *         model: "Steel Muscle"
 *         size: "295/90R20"
 *         currentDepth: 16
 *         purchaseDate: "2026-05-25T10:00:00.000Z"
 *     TyreMasterUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/TyreMasterCreate'
 *     TyreMaster:
 *       allOf:
 *         - $ref: '#/components/schemas/TyreMasterCreate'
 *         - type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             companyId:
 *               type: string
 *               format: uuid
 *             clientId:
 *               type: integer
 *             deleted:
 *               type: boolean
 *             createdBy:
 *               type: string
 *             createdById:
 *               type: string
 *             createdByRole:
 *               type: string
 *             createdAt:
 *               type: string
 *               format: date-time
 *             updateBy:
 *               type: string
 *             updateAt:
 *               type: string
 *               format: date-time
 */

/**
 * @swagger
 * /tyreMaster/add-tyreMaster:
 *   post:
 *     summary: Add a new tyre master record
 *     tags: [Tyre Master]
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
 *             $ref: '#/components/schemas/TyreMasterCreate'
 *     responses:
 *       200:
 *         description: Tyre master added successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreMaster'
 *       400:
 *         description: Tyre number already exists
 *
 * /tyreMaster/edit-tyreMaster/{id}:
 *   put:
 *     summary: Update an existing tyre master record
 *     tags: [Tyre Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Tyre master ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TyreMasterUpdate'
 *     responses:
 *       200:
 *         description: Tyre master updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreMaster'
 *       400:
 *         description: Tyre number already exists
 *       404:
 *         description: Tyre not found
 */

/**
 * @swagger
 * tags:
 *   - name: Tyre Master
 *     description: Tyre inventory master and movement history
 *
 * /tyreMaster/search-tyreMaster:
 *   post:
 *     summary: Search tyre master records
 *     tags: [Tyre Master]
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
 *                 example:
 *                   tyreNumber: "MRF"
 *               filters:
 *                 type: object
 *                 example:
 *                   statusId: "uuid"
 *                   currentVehicleId: "uuid"
 *               include:
 *                 type: object
 *                 example:
 *                   tyreItem: true
 *                   tyreType: true
 *                   status: true
 *                   stockStatus: true
 *                   currentVehicle: true
 *                   currentLocation: true
 *                   wheelPosition: true
 *                   histories: true
 *     responses:
 *       200:
 *         description: Paginated list of tyre master records
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/TyreMaster'
 *                 total:
 *                   type: integer
 *                 page:
 *                   type: integer
 *                 limit:
 *                   type: integer
 *
 * /tyreMaster/details-tyreMaster/{id}:
 *   post:
 *     summary: Get tyre details by ID
 *     tags: [Tyre Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Tyre master details
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TyreMaster'
 *       404:
 *         description: Tyre not found
 * 
 * /tyreMaster/issue-to-vehicle:
 *   post:
 *     summary: Issue tyre(s) to a vehicle or trailer
 *     description: |
 *       Issues single or multiple tyres to a vehicle or trailer.
 *       Payload accepts `type` ("Vehicle" or "Trailer"), `vehicleId` or `trailerId`, `locationId`, `storeId`, `issueDate`, `vehicleCurrentKm`, and `tyres` array.
 *     tags: [Tyre Master]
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
 *             required: [locationId, issueDate]
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [Vehicle, Trailer]
 *                 description: Target asset type (Vehicle or Trailer)
 *               vehicleId:
 *                 type: string
 *                 format: uuid
 *                 description: Vehicle ID (when type is Vehicle)
 *               trailerId:
 *                 type: string
 *                 format: uuid
 *                 description: Trailer ID (when type is Trailer)
 *               locationId:
 *                 type: string
 *                 format: uuid
 *                 description: Branch/location issuing the tyre
 *               storeId:
 *                 type: string
 *                 format: uuid
 *                 description: Store location issuing the tyre
 *               issueDate:
 *                 type: string
 *                 format: date-time
 *                 description: Date & time of issue
 *               vehicleCurrentKm:
 *                 type: number
 *                 description: Current odometer reading
 *               tyres:
 *                 type: array
 *                 description: List of tyres to issue
 *                 items:
 *                   type: object
 *                   required: [tyreId]
 *                   properties:
 *                     tyreId:
 *                       type: string
 *                       format: uuid
 *                     wheelPositionId:
 *                       type: string
 *                     stepney:
 *                       type: boolean
 *                       default: false
 *                     issueNsd:
 *                       type: number
 *                       description: Tyre NSD depth at issue time (mm)
 *           example:
 *             type: "Trailer"
 *             trailerId: "6978b51d-4bd5-4460-8ace-a6df0c320deb"
 *             locationId: "13706e85-3ac2-473a-a4a0-d62534cf0fe4"
 *             storeId: "524b7029-33c9-4c37-a680-790af247dde2"
 *             issueDate: "2026-09-17 16:40:21"
 *             vehicleCurrentKm: 3483
 *             tyres:
 *               - tyreId: "5f9c1463-b089-4f53-bbaf-194c1c5f90f4"
 *                 wheelPositionId: "6f1054b7-5bf5-48f8-bd70-59bbecae3ac0"
 *                 stepney: false
 *                 issueNsd: 13.8
 *     responses:
 *       200:
 *         description: Tyre(s) issued successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Tyre or asset not found
 * 
 * /tyreMaster/receipt-from-vehicle:
 *   post:
 *     summary: Receive tyre(s) back from a vehicle or trailer
 *     description: |
 *       Receives single or multiple tyres back from a vehicle or trailer.
 *     tags: [Tyre Master]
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
 *             required: [locationId, receiptDate]
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [Vehicle, Trailer]
 *               vehicleId:
 *                 type: string
 *                 format: uuid
 *               trailerId:
 *                 type: string
 *                 format: uuid
 *               locationId:
 *                 type: string
 *                 format: uuid
 *               storeId:
 *                 type: string
 *                 format: uuid
 *               receiptDate:
 *                 type: string
 *                 format: date-time
 *               vehicleCurrentKm:
 *                 type: number
 *               tyres:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [tyreId, currentDepth]
 *                   properties:
 *                     tyreId:
 *                       type: string
 *                       format: uuid
 *                     currentDepth:
 *                       type: number
 *           example:
 *             type: "Trailer"
 *             trailerId: "6978b51d-4bd5-4460-8ace-a6df0c320deb"
 *             locationId: "13706e85-3ac2-473a-a4a0-d62534cf0fe4"
 *             storeId: "524b7029-33c9-4c37-a680-790af247dde2"
 *             receiptDate: "2026-09-17 18:00:00"
 *             vehicleCurrentKm: 3483
 *             tyres:
 *               - tyreId: "5f9c1463-b089-4f53-bbaf-194c1c5f90f4"
 *                 currentDepth: 12.0
 *     responses:
 *       200:
 *         description: Tyre(s) received successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Tyre or active history not found
 *
 * /tyreMaster/update-stock-status/{id}:
 *   put:
 *     summary: Update tyre stock status to "Not Useable" (Section 9.2)
 *     description: |
 *       Only tyres currently in "Stock" status can have their stock status
 *       manually updated, and only to "Not Useable". All other stock statuses
 *       (Fresh, Used, Molded, Scrapped) are set automatically via their
 *       respective transactions (GRN, Issue/Receipt, Vendor return, Scrap).
 *     tags: [Tyre Master]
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
 *             required: [tyreId]
 *             properties:
 *               tyreId:
 *                 type: string
 *                 format: uuid
 *           example:
 *             tyreId: "uuid-tyre"
 *     responses:
 *       200:
 *         description: Stock status updated successfully
 *       400:
 *         description: Tyre not in Stock, or already Not Useable
 *       404:
 *         description: Tyre not found / quick code missing
 * */

router.all("*", authService.validate);

router.post("/add-tyreMaster", requestHandler(async (req) => {
    req.body.clientId      = req.user.clientId;
    req.body.companyId     = req.headers["company"];
    req.body.createdById   = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy     = req.user.name;
    return tyreService.addTyreMaster(req.body);
}));

router.put("/edit-tyreMaster/:id", requestHandler(async (req) => {
    req.body.clientId  = req.user.clientId;
    req.body.companyId = req.headers["company"];
    req.body.updateBy  = req.user.name;
    req.body.updateAt  = new Date();
    return tyreService.updateTyreMaster(req.params.id, req.body);
}));

router.post("/search-tyreMaster", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-tyreMaster/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/issue-to-vehicle",requestHandler(async (req, res, next) => {
    const body = req.body;
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers["company"];
    req.body.createdById = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy = req.user.name;
    return tyreService.issueToVehicle(body)
}));

router.post("/receipt-from-vehicle", requestHandler(async (req, res, next) => {
    const body = req.body;
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers["company"];
    req.body.createdById = req.user.id;
    req.body.createdByRole = req.user.role;
    req.body.createdBy = req.user.name;
    return tyreService.receiptFromVehicle(body);
}));

router.put("/update-stock-status/:id", requestHandler(async (req) => {
    const body = {
        ...req.body,
        clientId:  req.user.clientId,
        companyId: req.headers["company"],
        updateBy:  req.user.name,
    };
    return tyreService.updateInventoryStatus(req.params.id, body);
}));

module.exports = router;

