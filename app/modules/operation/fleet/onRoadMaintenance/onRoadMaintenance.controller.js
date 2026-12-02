const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const { printOrm } = require("./orm.print");
const authService = require("../../../../auth/auth.service");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const ormService = require("./onRoadMaintenance.service");
const {
    parseOrmBody,
    validateAddOrmPayload,
    validateUpdateOrmPayload,
    validateUpdateRemarkPayload,
} = require("./onRoadMaintenance.validator");

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: "FLT_ORM_Header" });

/**
 * @swagger
 * components:
 *   schemas:
 *     OnRoadMaintenancePartInput:
 *       type: object
 *       required: [itemGroupId, itemSubGroupId, itemId, qty]
 *       properties:
 *         lineNo:
 *           type: integer
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *         itemId:
 *           type: string
 *           format: uuid
 *         qty:
 *           type: number
 *         reqQty:
 *           type: number
 *         availableQty:
 *           type: number
 *         issueQty:
 *           type: number
 *         cost:
 *           type: number
 *         sourceType:
 *           type: string
 *           example: "STORE"
 *         oldPartsReturnRequired:
 *           type: boolean
 *         locationId:
 *           type: string
 *           format: uuid
 *         storeId:
 *           type: string
 *           format: uuid
 *         inventoryStatusId:
 *           type: string
 *           format: uuid
 *         stockStatusId:
 *           type: string
 *           format: uuid
 *         inventoryTransactionId:
 *           type: string
 *           format: uuid
 *         vendorId:
 *           type: string
 *           format: uuid
 *         unitRate:
 *           type: number
 *         taxableAmount:
 *           type: number
 *         gstPercentage:
 *           type: number
 *         gstAmount:
 *           type: number
 *         totalAmount:
 *           type: number
 *         statusId:
 *           type: string
 *           format: uuid
 *         remarks:
 *           type: string
 *         serialNo:
 *           type: array
 *           items:
 *             type: string
 *           description: Serial numbers for serialized parts
 *       example:
 *         itemGroupId: "626d8ebe-8022-4577-bd57-d6d91777db90"
 *         itemSubGroupId: "4eeb79c2-b9f6-445a-8c1f-8e6e3271a43c"
 *         itemId: "8a9d581e-0ae7-4429-a0ea-bf21169525d8"
 *         qty: 2
 *         reqQty: 2
 *         availableQty: 2
 *         issueQty: 2
 *         cost: 1200
 *         storeId: "7bfbe561-12f0-4389-a292-ddad1bfec35a"
 *         oldPartsReturnRequired: true
 *         serialNo: ["SN-1001", "SN-1002"]
 *     OnRoadMaintenanceCreate:
 *       type: object
 *       required: [ormDate, vehicleId, tripSheetId, tripsheetNo, tripId, driverId, driverName, vehicleSupervisorId, ormTypeId, jobGroupId, ormNatureId, ormPlace, approxAmount]
 *       properties:
 *         ormDate:
 *           type: string
 *           format: date-time
 *         vehicleId:
 *           type: string
 *           format: uuid
 *         tripSheetId:
 *           type: string
 *           format: uuid
 *         tripsheetNo:
 *           type: string
 *         tripId:
 *           type: string
 *           format: uuid
 *         driverId:
 *           type: string
 *           format: uuid
 *         driverName:
 *           type: string
 *         maintenanceSupervisorId:
 *           type: string
 *           format: uuid
 *         maintenanceSupervisorName:
 *           type: string
 *         ormTypeId:
 *           type: string
 *           format: uuid
 *         workGroupId:
 *           type: string
 *           format: uuid
 *         ormNatureId:
 *           type: string
 *           format: uuid
 *         ormPlace:
 *           type: string
 *         approxAmount:
 *           type: number
 *         paidByDriver:
 *           type: boolean
 *           default: false
 *         registeredVendor:
 *           type: boolean
 *           default: false
 *         paidToVendorId:
 *           type: string
 *           format: uuid
 *           description: Selected vendor ID from Vendor Master if registeredVendor is true
 *         vendorName:
 *           type: string
 *           description: Ad-hoc / local vendor name if registeredVendor is false
 *         vendorAddress:
 *           type: string
 *         vendorContactNo:
 *           type: string
 *         vendorEmail:
 *           type: string
 *         paidAmount:
 *           type: number
 *           default: 0
 *         latitude:
 *           type: number
 *           format: float
 *         longitude:
 *           type: number
 *           format: float
 *         driverComments:
 *           type: string
 *         verificationRemarks:
 *           type: string
 *         createTripAdvanceForOrm:
 *           type: boolean
 *         branchId:
 *           type: string
 *           format: uuid
 *         hubLocationId:
 *           type: string
 *           format: uuid
 *         ormLocationCityId:
 *           type: string
 *           format: uuid
 *         fleetTrafficId:
 *           type: string
 *           format: uuid
 *         submit:
 *           type: boolean
 *           description: false = Save as Draft, true = Submit for approval workflow
 *         parts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/OnRoadMaintenancePartInput'
 *       example:
 *         ormDate: "2026-05-25T10:00:00.000Z"
 *         vehicleId: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         tripSheetId: "9f517fda-111b-43c2-a88f-37efca5ef173"
 *         tripsheetNo: "TS260040"
 *         tripId: "1beeafe6-a6e6-4018-b1d8-337ff220eba0"
 *         driverId: "ac3aa62f-a5f9-41d5-a427-1b1c6d084eca"
 *         driverName: "AADIL KHAN(DRIVER0861)"
 *         maintenanceSupervisorId: "8dcf37cf-7f3e-459b-b3ab-df3e87529ed5"
 *         ormTypeId: "a28931c8-0f31-4021-900a-7c857d7bb305"
 *         workGroupId: "65ee8df7-361d-4638-9782-630bff7d59a5"
 *         ormNatureId: "22fe8568-6202-4c81-b075-693d0c56a705"
 *         ormPlace: "Jaipur bypass"
 *         approxAmount: 4500
 *         paidByDriver: true
 *         registeredVendor: false
 *         vendorName: "Sharma Auto Repairs"
 *         vendorAddress: "Near NH-8 Jaipur Bypass"
 *         vendorContactNo: "9876543210"
 *         vendorEmail: "sharma.auto@example.com"
 *         paidAmount: 4500
 *         latitude: 26.9124
 *         longitude: 75.7873
 *         workItemId: "123e4567-e89b-12d3-a456-426614174000"
 *         gpsLocation: "26.9124° N, 75.7873° E"
 *         nearestCityId: "d290f1ee-6c54-4b01-90e6-d701748f0851"
 *         parts:
 *           - itemGroupId: "626d8ebe-8022-4577-bd57-d6d91777db90"
 *             itemSubGroupId: "4eeb79c2-b9f6-445a-8c1f-8e6e3271a43c"
 *             itemId: "8a9d581e-0ae7-4429-a0ea-bf21169525d8"
 *             qty: 2
 *             oldPartsReturnRequired: true
 *     OnRoadMaintenanceDocumentMeta:
 *       type: object
 *       required: [uniqueId, documentNumber, documentType]
 *       properties:
 *         uniqueId:
 *           type: string
 *           description: Match this with the uploaded file name prefix before the first underscore.
 *           example: "ormBill1"
 *         documentNumber:
 *           type: string
 *           example: "BILL-1024"
 *         documentType:
 *           type: string
 *           example: "Repair Bill"
 *         description:
 *           type: string
 *           example: "On road repair invoice"
 *     OnRoadMaintenanceMultipart:
 *       type: object
 *       required: [data]
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing ORM fields and parts.
 *           example: '{"ormDate":"2026-05-25T10:00:00.000Z","vehicleId":"21e1683c-2609-4d43-bdb8-e77d278bdbfa","tripSheetId":"9f517fda-111b-43c2-a88f-37efca5ef173","tripsheetNo":"TS260040","tripId":"1beeafe6-a6e6-4018-b1d8-337ff220eba0","driverId":"ac3aa62f-a5f9-41d5-a427-1b1c6d084eca","driverName":"AADIL KHAN(DRIVER0861)","maintenanceSupervisorId":"8dcf37cf-7f3e-459b-b3ab-df3e87529ed5","ormTypeId":"a28931c8-0f31-4021-900a-7c857d7bb305","workGroupId":"65ee8df7-361d-4638-9782-630bff7d59a5","ormNatureId":"22fe8568-6202-4c81-b075-693d0c56a705","ormPlace":"Jaipur bypass","approxAmount":4500,"paidByDriver":true,"registeredVendor":false,"vendorName":"Sharma Auto Repairs","vendorAddress":"Near NH-8 Jaipur Bypass","vendorContactNo":"9876543210","vendorEmail":"sharma.auto@example.com","paidAmount":4500,"parts":[{"itemGroupId":"626d8ebe-8022-4577-bd57-d6d91777db90","itemSubGroupId":"4eeb79c2-b9f6-445a-8c1f-8e6e3271a43c","itemId":"8a9d581e-0ae7-4429-a0ea-bf21169525d8","qty":2,"oldPartsReturnRequired":true}]}'
 *         filesMeta:
 *           type: array
 *           description: Metadata for uploaded files. Each uniqueId must match the file original name prefix.
 *           items:
 *             $ref: '#/components/schemas/OnRoadMaintenanceDocumentMeta'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 */

/**
 * @swagger
 * tags:
 *   - name: On Road Maintenance
 *     description: On road maintenance ORM APIs
 *
 * /onRoadMaintenance/search-onRoadMaintenance:
 *   post:
 *     summary: Search ORM records
 *     tags: [On Road Maintenance]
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
 *             example:
 *               page: 1
 *               limit: 50
 *               search:
 *                 name: "ORM-0001"
 *               include:
 *                 vehicle: true
 *                 parts:
 *                   include:
 *                     item: true
 *     responses:
 *       200:
 *         description: ORM list
 * /onRoadMaintenance/details-onRoadMaintenance/{id}:
 *   post:
 *     summary: Get ORM details
 *     tags: [On Road Maintenance]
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
 *     responses:
 *       200:
 *         description: ORM details
 * /onRoadMaintenance/add-onRoadMaintenance:
 *   post:
 *     summary: Create ORM with parts and optional documents
 *     tags: [On Road Maintenance]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/OnRoadMaintenanceMultipart'
 *     responses:
 *       201:
 *         description: ORM created with optional attachments
 * /onRoadMaintenance/update-onRoadMaintenance/{id}:
 *   put:
 *     summary: Update ORM with optional documents. If parts is supplied, existing parts are replaced.
 *     tags: [On Road Maintenance]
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
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/OnRoadMaintenanceMultipart'
 *     responses:
 *       200:
 *         description: ORM updated with optional attachments
 * /onRoadMaintenance/verify-onRoadMaintenance/{id}:
 *   put:
 *     summary: Verify an ORM and change its status to Verified
 *     tags: [On Road Maintenance]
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
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [verifiedById, verifiedBy]
 *             properties:
 *               verifiedById:
 *                 type: string
 *                 format: uuid
 *                 description: ID of the user performing verification
 *               verifiedBy:
 *                 type: string
 *                 description: Name of the verifier
 *               verificationRemarks:
 *                 type: string
 *                 description: Optional remarks from the verifier
 *               approvedAmount:
 *                 type: number
 *                 description: Final approved amount after verification
 *               verificationDate:
 *                 type: string
 *                 format: date-time
 *                 description: Defaults to current timestamp if omitted
 *             example:
 *               verifiedById: "8dcf37cf-7f3e-459b-b3ab-df3e87529ed5"
 *               verifiedBy: "Rajesh Kumar"
 *               verificationRemarks: "Parts and bill verified on-site"
 *               approvedAmount: 4200
 *     responses:
 *       200:
 *         description: ORM verified successfully
 *       404:
 *         description: ORM not found
 *
 * /onRoadMaintenance/complete-onRoadMaintenance/{id}:
 *   put:
 *     summary: Mark ORM as Complete
 *     description: Sets the ORM status to Complete. Once completed, no further changes are allowed.
 *     tags: [On Road Maintenance]
 *     security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               remarks:
 *                 type: string
 *                 description: Optional completion remarks
 *                 example: "Repairs inspected and verified complete"
 *     responses:
 *       200:
 *         description: ORM marked as Complete successfully
 *       400:
 *         description: ORM is already completed or invalid request
 *       403:
 *         description: Not authorized
 *       404:
 *         description: ORM or Complete status quick code not found
 * /onRoadMaintenance/update-remark/{id}:
 *   put:
 *     summary: Update ORM remark with optional documents and record change history
 *     tags: [On Road Maintenance]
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
 *         description: ORM ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - remark
 *             properties:
 *               remark:
 *                 type: string
 *                 example: "Vehicle engine inspection requested by driver"
 *               filesMeta:
 *                 type: array
 *                 description: Metadata for uploaded files. Each uniqueId must match the file original name prefix.
 *                 items:
 *                   $ref: '#/components/schemas/OnRoadMaintenanceDocumentMeta'
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - remark
 *             properties:
 *               remark:
 *                 type: string
 *                 example: "Vehicle engine inspection requested by driver"
 *     responses:
 *       200:
 *         description: ORM remark updated successfully
 *       400:
 *         description: remark is required
 *       404:
 *         description: ORM record not found
 * /onRoadMaintenance/remark-history/{id}:
 *   post:
 *     summary: Get ORM remark history logs
 *     tags: [On Road Maintenance]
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
 *         description: ORM ID
 *     responses:
 *       200:
 *         description: ORM remark history fetched successfully
 *       404:
 *         description: ORM record not found
 * */

router.all("*", authService.validate);

const withOrmSearchSummary = async (result, where, req) => {
    if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
        return result;
    }

    if (req?.body?.includeStatusSummary === false || req?.body?.includeTypeSummary === false) {
        return result;
    }

    const tasks = [
        where ? ormService.buildOrmTypeSummary(where) : { total: result.data.totalRecords, byType: [] }
    ];

    const shouldIncludeTrend = req?.body?.includeTrend === true || Boolean(req?.body?.trendPeriod);
    if (shouldIncludeTrend && where) {
        tasks.push(
            ormService.buildOrmTrendSummary({
                where,
                period: req.body.trendPeriod || "WEEKLY",
                date: req.body.trendDate || req.body.date,
                view: req.body.trendView || "DAY_WISE",
                dateField: req.body.trendDateField || "createdAt",
                typeField: req.body.trendTypeField || "ormTypeId",
                typeCodeType: req.body.trendTypeCodeType || "OrmType",
            })
        );
    }

    const [ typeSummary, trend ] = await Promise.all(tasks);

    return {
        ...result,
        data: {
            ...(result?.data || {}),
            typeSummary,
            ...(trend ? { trend } : {}),
        },
    };
};

router.post("/search-onRoadMaintenance", requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    const result = await fetchAllData(req);
    return withOrmSearchSummary(result, req._masterCreatorWhere, req);
}));

router.post("/trend-summary", requestHandler(async (req) => {
    const where = { ...(req.body?.where || req.body || {}) };
    delete where.where;

    if (req.user.role !== "Super Admin") {
        where.clientId = req.user.clientId;
        if (req.headers["company"]) {
            where.companyId = req.headers["company"];
        }
    }

    if (req.headers["branch"] && !where.branchId && !where.hubLocationId) {
        where.branchId = req.headers["branch"];
    }

    const data = await ormService.buildOrmTrendSummary({
        where,
        period: req.body?.period || req.body?.trendPeriod || "WEEKLY",
        date: req.body?.date || req.body?.trendDate,
        view: req.body?.view || req.body?.trendView || "DAY_WISE",
        dateField: req.body?.dateField || req.body?.trendDateField || "createdAt",
        typeField: req.body?.typeField || req.body?.trendTypeField || "ormTypeId",
        typeCodeType: req.body?.typeCodeType || req.body?.trendTypeCodeType || "OrmType",
    });

    return {
        message: "ORM trend summary retrieved successfully",
        data,
    };
}));

router.post("/details-onRoadMaintenance/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    if (req.body.print === true) return requestHandler(printOrm)(req, res, next);
    return requestHandler(async (request) => {
        const orm = await fetchById(request, request.params.id);

        if (orm?.data?.data?.attachments && Array.isArray(orm.data.data.attachments)) {
            orm.data.data.attachments = await mapAttachmentsWithSignedUrl(orm.data.data.attachments);
        }

        return orm;
    })(req, res, next);
});

router.post("/add-onRoadMaintenance", uploadDocument.any(), requestHandler(async (req) => {
    const body = parseOrmBody(req.body.data || req.body);
    validateAddOrmPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.companyId = req.headers["company"];
    body.branchId = req.headers["branch"];
    body.createdBy = req.user.name;
    body.clientId = req.user.clientId;
    body.createdByRole = req.user.role;
    body.createdById = req.user.id;
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return ormService.addOrm(body, documents, files);
}));

router.put("/update-onRoadMaintenance/:id", uploadDocument.any(), requestHandler(async (req) => {
    const body = parseOrmBody(req.body.data || req.body);
    if (body.id) delete body.id;
    validateUpdateOrmPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.companyId = req.headers["company"];
    body.clientId = req.user.clientId;
    body.branchId = req.headers["branch"];
    body.updateBy = req.user.name;
    return ormService.updateOrm(req.params.id, body, documents, files);
}));

router.put("/verify-onRoadMaintenance/:id", requestHandler(async (req) => {
    const body = req.body;
    body.companyId = req.headers["company"];
    body.clientId  = req.user.clientId;
    body.updateBy  = req.user.name;
    body.verifiedById =  req.user.id;
    body.verifiedBy   =  req.user.name;
    return ormService.verifyOrm(req.params.id, body);
}));

router.put("/complete-onRoadMaintenance/:id", requestHandler(async (req) => {
    const body = req.body || {};
    body.companyId = req.headers["company"];
    body.clientId  = req.user.clientId;
    body.updateBy  = req.user.name;
    return ormService.completeOrm(req.params.id, body);
}));

router.put("/update-remark/:id", uploadDocument.any(), requestHandler(async (req) => {
    let body;
    if (req.body.data) {
        body = parseOrmBody(req.body.data);
    } else {
        body = req.body || {};
    }
    validateUpdateRemarkPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    const userContext = {
        companyId: req.headers["company"],
        branchId: req.headers["branch"],
        clientId: req.user.clientId,
        createdById: req.user.id,
        createdBy: req.user.name,
        createdByRole: req.user.role,
    };
    return ormService.updateOrmRemark(req.params.id, body.remark, userContext, documents, files);
}));

router.post("/remark-history/:id", requestHandler(async (req) => {
    return ormService.getOrmRemarkHistory(req.params.id);
}));

module.exports = router;
