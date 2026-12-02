const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const { uploadImage } = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const AppError = require('../../../../shared/errors/AppError');
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const contractService = require("./contract.service");
const {
    parseContractBody,
    validateContractMutationPayload,
    validateRateChartsPayload,
} = require("./contract.validator");
const { fetchById, softDeleteData, fetchAllData } = require("../../../../shared/helpers/masterCreator")({ table: "CNB_Contract_Header" });

async function addContract(req) {
    const body = parseContractBody(req.body.data);
    validateContractMutationPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.headers["company"];
    body.branchId = req.headers["branch"];
    return contractService.addContract(body, documents, files);
}

async function searchContracts(req, fetchAllData) {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return fetchAllData(req);
}

async function updateContract(req) {
    const { id } = req.params;
    const body = parseContractBody(req.body.data);
    validateContractMutationPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.createdById = req.user.id;
    body.updateAt = new Date();
    body.clientId = req.user.clientId;
    body.updateBy = req.user.id;
    body.companyId = req.headers["company"];
    body.branchId = req.headers["branch"];
    return contractService.updateContract(body, id, documents, files);
}

async function getContractDetails(req) {
    const { id } = req.params;
    const contract = await fetchById(req, id);

    if (!contract) {
        throw AppError.notFound("Booking not found");
    }

    try {
        if (contract.data.data.attachments && Array.isArray(contract.data.data.attachments)) {
            contract.data.data.attachments = await mapAttachmentsWithSignedUrl(contract.data.data.attachments);
        }

        return contract;
    } catch (error) {
        throw AppError.internal("Error processing booking attachments", { cause: error });
    }
}

async function validateRateCharts(req) {
    const { rateCharts = [] } = req.body;
    validateRateChartsPayload(rateCharts, "rateCharts");
    return contractService.validateRateChartsService(rateCharts, req.user.clientId, req.headers["company"]);
}

async function validateNtRateCharts(req) {
    const { ntRateCharts = [] } = req.body;
    validateRateChartsPayload(ntRateCharts, "ntRateCharts");
    return contractService.validateNtRateChartsService(ntRateCharts, req.user.clientId, req.headers["company"]);
}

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
 *     Contract:
 *       type: object
 *       required:
 *         - contractName
 *         - contractVersion
 *         - contractStartDate
 *         - contractEndDate
 *         - contractStatus
 *       properties:
 *         id:
 *           type: string
 *         contractName:
 *           type: string
 *         contractVersion:
 *           type: string
 *         contractDescription:
 *           type: string
 *         customerProjectName:
 *           type: string
 *         rfpNumber:
 *           type: string
 *         rfpDate:
 *           type: string
 *           format: date-time
 *         category:
 *           type: string
 *         contractStartDate:
 *           type: string
 *           format: date-time
 *         contractEndDate:
 *           type: string
 *           format: date-time
 *         contractStatus:
 *           type: boolean
 *         customerId:
 *           type: string
 *         customerCode:
 *           type: string
 *         liabilities:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/LiabilityClause'
 *         rateCharts:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ContractRate'
 *         buyType:
 *           type: string
 *           enum: [INTERNAL, EXTERNAL]
 *         buyCompanyId:
 *           type: string
 *         labourRates:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ContractLabourRate'
 *         documents:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Document'
 *         versions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ContractVersion'
 *     ContractCreate:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing contract fields
 *           example: '{"contractName":"Annual Logistics Agreement","contractVersion":"v1.0"}'
 *         filesMeta:
 *           type: array
 *           description: JSON string array for each file metadata
 *           items:
 *             type: string
 *             example: '{"documentNumber":"8765","documentType":"Agreement","description":"Signed contract","uniqueId":"8765"}'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 *     ContractUpdate:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing contract fields
 *           example: '{"customerProjectName":"Aviation Contract","contractName":"Aviation","contractDescription":"qwerty","rfpNumber":"123456","rfpDate":"2026-05-12T18:30:00.000Z","categoryId":"2e062c57-2ab1-49b0-8404-fc7dd6978017","contractStartDate":"2026-04-30T18:30:00.000Z","contractEndDate":"2026-05-30T18:30:00.000Z","loadingCutOffTime":"16:46","arrivalForUnloadingCutOffTime":"17:46","minimumChargeUom":"MG","standardContract":false,"customerId":"045eea35-c6f1-4a5f-895d-f75c9b4d4c11","type":"SELL","rateCharts":[{"materialTypeId":"ded1a11d-3312-42e5-8121-6ef2d4a09906","vehicleTypeId":"15780b3b-6bab-4476-80eb-a7beb48ac195","fromGeoType":"City","toGeoType":"City","fromGeoName":"25th PAC","fromDeliveryZone":"25th PAC","toDeliveryZone":"Normal","toGeoName":"ANISABAD","transitTime":3,"transitUom":"MS","km":3,"startDate":"2026-04-30T18:30:00.000Z","endDate":"2026-05-30T18:30:00.000Z","freightRate":33,"rateBasisCode":"Weight","rateBasisUom":"KG","chargeTypeId":"4f1eec91-78d1-4188-94c3-8d062f3fcaea","serviceId":"459a6d4c-29be-4185-9758-310266d2ff22","subServiceId":"712a52f4-4fd1-4f39-a923-9678c9833925","baseValue":3,"incrementRate":33,"baseUom":"Per Volume","includingChargeType":["2d69984c-d2f1-4fd4-a93c-0ee1ddacf74a"]},{"materialTypeId":"ded1a11d-3312-42e5-8121-6ef2d4a09906","vehicleTypeId":"15780b3b-6bab-4476-80eb-a7beb48ac195","fromGeoType":"City","toGeoType":"City","fromGeoName":"25th PAC","fromDeliveryZone":"25th PAC","toDeliveryZone":"Normal","toGeoName":"A.R. Shala","transitTime":5,"transitUom":"DAY","km":56,"startDate":"2026-04-30T18:30:00.000Z","endDate":"2026-05-30T18:30:00.000Z","freightRate":56,"rateBasisCode":"Weight","rateBasisUom":"KG","chargeTypeId":"4f1eec91-78d1-4188-94c3-8d062f3fcaea","serviceId":"459a6d4c-29be-4185-9758-310266d2ff22","subServiceId":"712a52f4-4fd1-4f39-a923-9678c9833925","baseValue":55,"incrementRate":6,"baseUom":"Per Distance","includingChargeType":["1da3fb81-e426-4d75-ac79-8fc135a93ec8"]}],"ntRateCharts":[{"materialTypeId":"ded1a11d-3312-42e5-8121-6ef2d4a09906","geoType":"City","GeoName":"7th Mile Kalimpong","deliveryZone":"Normal","startDate":"2026-04-30T18:30:00.000Z","endDate":"2026-05-30T18:30:00.000Z","freightRate":55,"rateBasisCode":"Weight","rateBasisUom":"Cu Ft","chargeTypeId":"85f1ae94-2afd-49d5-bff2-ae58d7535f75","serviceId":"71d69ea2-bbea-4678-a25a-943b515f9d99","subServiceId":"16fad5bc-a22a-4241-a964-2209e7033916","baseValue":55,"incrementRate":5,"baseUom":"Per Distance","includingChargeType":["1da3fb81-e426-4d75-ac79-8fc135a93ec8"]}],"fuelSurcharge":[],"exception":[],"liabilities":[],"vendorId":null}'
 *         filesMeta:
 *           type: array
 *           description: JSON string array for each file metadata
 *           items:
 *             type: string
 *             example: '{"documentNumber":"8765","documentType":"Agreement","description":"Signed contract","uniqueId":"8765"}'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 *     LiabilityClause:
 *       type: object
 *       required:
 *         - slaCategoryId
 *         - serviceLevelId
 *         - KPIId
 *         - periodCodeId
 *         - impactCodeId
 *         - applicable
 *       properties:
 *         id:
 *           type: string
 *         slaCategoryId:
 *           type: string
 *           description: SLA Category (codeType = SLACategory)
 *         serviceLevelId:
 *           type: string
 *           description: Service Level (codeType = ServiceLevel)
 *         KPIId:
 *           type: string
 *           description: KPI (codeType = KPI)
 *         periodCodeId:
 *           type: string
 *           description: Period code — Weekly / Monthly / Quarterly / Half Yearly / Annual
 *         impactCodeId:
 *           type: string
 *           description: Impact code — Chargeable / Payable / No Impact
 *         applicable:
 *           type: boolean
 *         clauseDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/LiabilityClauseDetail'
 *         clauseDetailRows:
 *           type: array
 *           description: Alias of clauseDetails (both accepted on input)
 *           items:
 *             $ref: '#/components/schemas/LiabilityClauseDetail'
 *     LiabilityClauseDetail:
 *       type: object
 *       required:
 *         - kpiFrom
 *         - kpiTo
 *         - kpiUom
 *         - kpiPerfFrom
 *         - kpiPerfTo
 *       properties:
 *         kpiFrom:
 *           type: number
 *           description: KPI range start value
 *         kpiTo:
 *           type: number
 *           description: KPI range end value
 *         kpiUom:
 *           type: string
 *           description: Unit of measure for KPI (e.g. %, Days)
 *         kpiPerfFrom:
 *           type: number
 *           description: KPI performance range start
 *         kpiPerfTo:
 *           type: number
 *           description: KPI performance range end
 *         chargeType:
 *           type: string
 *           enum: [PERCENTAGE, FIXED]
 *           nullable: true
 *         chargeValue:
 *           type: number
 *           nullable: true
 *           description: Charge amount — percentage value or fixed amount depending on chargeType
 *         chargeBasis:
 *           type: string
 *           enum: [INVOICE_VALUE, FREIGHT_VALUE, OTHER]
 *           nullable: true
 *     ContractRate:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         customerCode:
 *           type: string
 *         customerName:
 *           type: string
 *         fromGeoType:
 *           type: string
 *         fromGeoName:
 *           type: string
 *         toGeoType:
 *           type: string
 *         toGeoName:
 *           type: string
 *         materialType:
 *           type: string
 *         vehicleType:
 *           type: string
 *         serviceType:
 *           type: string
 *         freightRate:
 *           type: number
 *         rateBasisCodeId:
 *           type: string
 *         startDate:
 *           type: string
 *           format: date-time
 *         endDate:
 *           type: string
 *           format: date-time
 *     Document:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         referenceType:
 *           type: string
 *           enum: [CONTRACT, PICKUP_REQUEST, SHIPMENT, CUSTOMER, INVOICE, BOOKING]
 *         referenceId:
 *           type: string
 *         documentType:
 *           type: string
 *         documentName:
 *           type: string
 *         attachmentUrl:
 *           type: string
 *     ContractVersion:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         versionNo:
 *           type: string
 *         versionDate:
 *           type: string
 *           format: date-time
 *         viewUrl:
 *           type: string
 *     ContractLabourRate:
 *       type: object
 *       required:
 *         - geoType
 *         - GeoName
 *         - startDate
 *         - endDate
 *       properties:
 *         id:
 *           type: string
 *         geoType:
 *           type: string
 *         GeoName:
 *           type: string
 *         deliveryZone:
 *           type: string
 *           nullable: true
 *         workSubGroupId:
 *           type: string
 *           nullable: true
 *         workGroupId:
 *           type: string
 *           nullable: true
 *           description: Alias for workSubGroupId
 *         workItemId:
 *           type: string
 *           nullable: true
 *         rate:
 *           type: number
 *           nullable: true
 *         startDate:
 *           type: string
 *           format: date-time
 *         endDate:
 *           type: string
 *           format: date-time
 *         versionId:
 *           type: string
 *           nullable: true
 */

/**
 * @swagger
 * tags:
 *   name: Contract
 *   description: Contract management
 */

/**
 * @swagger
 * /contract/search-contract:
 *   post:
 *     summary: Search all contracts
 *     tags: [Contract]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 * /contract/details-contract/{id}:
 *   post:
 *     summary: Get contract by ID
 *     tags: [Contract]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 * /contract/add-contract:
 *   post:
 *     summary: Add a new contract
 *     tags: [Contract]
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
 *             $ref: '#/components/schemas/ContractCreate'
 *     responses:
 *       200:
 *         description: Contract created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Contract'
 *       400:
 *         description: Invalid input or validation error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 * 
 * 
 * /contract/update-contract/{id}:
 *   put:
 *     summary: Update contract by ID
 *     tags: [Contract]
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
 *         description: Contract ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/ContractUpdate'
 *     responses:
 *       200:
 *         description: Contract updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Contract'
 *       400:
 *         description: Invalid input or validation error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       404:
 *         description: Contract not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 * /contract/delete-contract/{id}:
 *   delete:
 *     summary: Delete contract by ID
 *     tags: [Contract]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 * /contract/validate-rate-charts:
 *   post:
 *     summary: Validate rate chart rows
 *     tags: [Contract]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 * /contract/validate-nt-rate-charts:
 *   post:
 *     summary: Validate NT rate chart rows
 *     tags: [Contract]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 */

router.all("*", authService.validate);

router.post("/add-contract", uploadImage.array("files"), requestHandler(addContract));
router.post("/search-contract", requestHandler((req) => searchContracts(req, fetchAllData)));
router.put("/update-contract/:id", uploadImage.array("files"), requestHandler(updateContract));
router.post("/details-contract/:id", requestHandler(getContractDetails));
router.delete("/delete-contract/:id?", requestHandler(softDeleteData));
router.post("/validate-rate-charts", requestHandler(validateRateCharts));
router.post("/validate-nt-rate-charts", requestHandler(validateNtRateCharts));

module.exports = router;

