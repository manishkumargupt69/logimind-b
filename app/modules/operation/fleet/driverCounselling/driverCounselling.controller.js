const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const driverCounsellingService = require("./driverCounselling.service");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const { normalizeFilesMeta } = require("../../../../shared/files/fileAttachmentService");
const { parseContractBody } = require("../../../masterData/creditControl/contract/contract.validator");
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");

const {
	fetchAllData,
	fetchById,
	softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({table:'FLT_Driver_Counselling'})

/**
 * @swagger
 * components:
 *   schemas:
 *     DriverCounselling:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         reportingDate:
 *           type: string
 *           format: date-time
 *         driverCode:
 *           type: string
 *         driverName:
 *           type: string
 *         nameCode:
 *           type: string
 *         vehicleNumberId:
 *           type: string
 *         refDocTypeId:
 *           type: string
 *         refDocNumber:
 *           type: string
 *         fleetName:
 *           type: string
 *         segmentName:
 *           type: string
 *         vehicleType:
 *           type: string
 *         driverLedgerBalance:
 *           type: number
 *         gpsStatus:
 *           type: string
 *         incidentCategory:
 *           type: string
 *         incidentRemarks:
 *           type: string
 *         incidentReportedBy:
 *           type: string
 *         incidentDate:
 *           type: string
 *           format: date-time
 *         fleetSupervisorName:
 *           type: string
 *         fleetSupervisorRemarks:
 *           type: string
 *         enteredById:
 *           type: string
 *         enteredBy:
 *           type: string
 *         remarks:
 *           type: string
 *         attachments:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/DriverCounsellingDocument'
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         updateBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "4d9ca43a-5cb9-48d1-9a33-333461dd2ac2"
 *         reportingDate: "2026-01-01T10:00:00Z"
 *         driverCode: "DRV001"
 *         driverName: "John Doe"
 *         nameCode: "JD001"
 *         vehicleId: "veh123"
 *         docTypeId: "docType1"
 *         docNumber: "TRIP123"
 *         fleetName: "Fleet A"
 *         segmentName: "Segment 1"
 *         vehicleType: "Truck"
 *         driverLedgerBalance: 1000.5
 *         gpsStatus: "Active"
 *         incidentCategory: "Minor"
 *         incidentRemarks: "Speeding"
 *         incidentReportedBy: "admin"
 *         incidentDate: "2026-01-01T10:00:00Z"
 *         fleetSupervisorName: "Jane Smith"
 *         fleetSupervisorRemarks: "Counselled"
 *         enteredById: "user123"
 *         enteredBy: "admin"
 *         remarks: "Driver counselled and warned"
 *         clientId: 1
 *         createdByRole: "ADMIN"
 *         createdById: "user123"
 *         createdBy: "admin"
 *         updateBy: "user124"
 *         createdAt: "2026-01-01T10:00:00Z"
 *         updateAt: "2026-01-01T12:00:00Z"
 *
 *     DriverCounsellingCreate:
 *       type: object
 *       properties:
 *         reportingDate:
 *           type: string
 *           format: date-time
 *         driverCode:
 *           type: string
 *         driverName:
 *           type: string
 *         vehicleId:
 *           type: string
 *         docTypeId:
 *           type: string
 *         docNumber:
 *           type: string
 *         fleetName:
 *           type: string
 *         segmentName:
 *           type: string
 *         vehicleType:
 *           type: string
 *         driverLedgerBalance:
 *           type: number
 *         gpsStatus:
 *           type: string
 *         incidentCategory:
 *           type: string
 *         incidentRemarks:
 *           type: string
 *         incidentReportedBy:
 *           type: string
 *         incidentDate:
 *           type: string
 *           format: date-time
 *         fleetSupervisorName:
 *           type: string
 *         fleetSupervisorRemarks:
 *           type: string
 *         enteredById:
 *           type: string
 *         enteredBy:
 *           type: string
 *         remarks:
 *           type: string
 *         filesMeta:
 *           type: string
 *           description: JSON stringified document metadata used with multipart uploads.
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         updateBy:
 *           type: string
 *       example:
 *         reportingDate: "2026-01-01T10:00:00Z"
 *         driverCode: "DRV001"
 *         driverName: "John Doe"
 *         vehicleId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         docTypeId: "06053f4a-b5e7-4e03-a233-3a9999fe475c"
 *         docNumber: "TRIP123"
 *         fleetName: "Fleet A"
 *         segmentName: "Segment 1"
 *         vehicleType: "Truck"
 *         driverLedgerBalance: 1000.5
 *         gpsStatus: "Active"
 *         incidentCategory: "Minor"
 *         incidentRemarks: "Speeding"
 *         incidentReportedBy: "admin"
 *         incidentDate: "2026-01-01T10:00:00Z"
 *         fleetSupervisorName: "Jane Smith"
 *         fleetSupervisorRemarks: "Counselled"
 *         enteredById: "user123"
 *         enteredBy: "admin"
 *         remarks: "Driver counselled and warned"
 *
 *     DriverCounsellingUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/DriverCounsellingCreate'
 *     DriverCounsellingDocument:
 *       type: object
 *       properties:
 *         documentType:
 *           type: string
 *         documentNumber:
 *           type: string
 *         description:
 *           type: string
 *         attachmentUrl:
 *           type: string
 */

/**
 * @swagger
 * tags:
 *   - name: Driver Counselling
 *     description: Driver Counselling management APIs
 */

/**
 * @swagger
 * paths:
 *   /driverCounselling/search-driverCounselling:
 *     post:
 *       summary: Get all driver counselling records
 *       tags: [Driver Counselling]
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
 *                     driverName: "John Doe"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     vehicleNumberId: "veh123"
 *                     reportingDate: ["2025-01-01", "2026-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     vehicleNumber: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     driverName: true
 *       responses:
 *         200:
 *           description: List of driver counselling records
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
 *                       $ref: '#/components/schemas/DriverCounselling'
 *         401:
 *           description: Unauthorized
 *
 *   /driverCounselling/details-driverCounselling/{id}:
 *     post:
 *       summary: Get driver counselling by ID
 *       tags: [Driver Counselling]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Driver Counselling ID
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
 *                     vehicleNumber: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     driverName: true
 *       responses:
 *         200:
 *           description: Driver counselling details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverCounselling'
 *         401:
 *           description: Unauthorized
 *
 *   /driverCounselling/add-driverCounselling:
 *     post:
 *       summary: Add a new driver counselling record
 *       tags: [Driver Counselling]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified DriverCounsellingCreate object
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include uniqueId.
 *                   example: '[{"uniqueId":"DOC001","documentType":"Incident","documentNumber":"INC-001","description":"Incident proof"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *       responses:
 *         201:
 *           description: Driver counselling created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverCounselling'
 *         401:
 *           description: Unauthorized
 *
 *   /driverCounselling/update-driverCounselling/{id}:
 *     put:
 *       summary: Update driver counselling by ID
 *       tags: [Driver Counselling]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Driver Counselling ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified DriverCounsellingUpdate object
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include uniqueId.
 *                   example: '[{"uniqueId":"DOC001","documentType":"Incident","documentNumber":"INC-001","description":"Incident proof"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *       responses:
 *         200:
 *           description: Driver counselling updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverCounselling'
 *         401:
 *           description: Unauthorized
 *
 *   /driverCounselling/delete-driverCounselling/{id}:
 *     delete:
 *       summary: Delete driver counselling by ID
 *       tags: [Driver Counselling]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Driver Counselling ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Driver counselling deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Driver counselling deleted
 *         401:
 *           description: Unauthorized
 */

router.all('*',authService.validate);

router.post('/search-driverCounselling' ,(req, res, next) => {
	if(req.user.role !== "Super Admin"){
		req.body.clientId = req.user.clientId;
		req.body.companyId = req.headers['company'];
	}
	return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-driverCounselling/:id', requestHandler(async (req) => {
	if(req.user.role !== "Super Admin"){
		req.body.clientId = req.user.clientId;
		req.body.companyId = req.headers['company'];
	}
	const result = await fetchById(req);
	if (result?.data?.data?.documents && Array.isArray(result.data.data.documents)) {
		result.data.data.documents = await mapAttachmentsWithSignedUrl(result.data.data.documents);
	}
	return result;
}));

router.post('/add-driverCounselling', uploadDocument.array("files"), requestHandler(async (req) => {
	const body = parseContractBody(req.body.data || req.body);
	const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
	body.companyId = req.headers['company'];
	body.clientId = req.user?.clientId ?? body.clientId;
	body.createdBy = req.user?.name || body.createdBy || "System";
	body.createdByRole = req.user?.role || body.createdByRole;
	body.createdById = req.user?.id || body.createdById;
	return driverCounsellingService.create(body, documentsMeta, req.files || []);
}));

router.put('/update-driverCounselling/:id', uploadDocument.array("files"), requestHandler(async (req) => {
	const body = parseContractBody(req.body.data || req.body);
	const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
	body.companyId = req.headers['company'] || body.companyId;
	body.updateBy = req.user?.name || body.updateBy || "System";
	return driverCounsellingService.update(req.params.id, body, documentsMeta, req.files || []);
}));

router.delete('/delete-driverCounselling/:id?',requestHandler(softDeleteData));

module.exports = router;
