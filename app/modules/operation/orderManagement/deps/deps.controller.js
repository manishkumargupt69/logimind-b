const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');
const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const depsService = require('./deps.service');
const { uploadDocument } = require('../../../../shared/files/multerUploader');
const GCSUploader = require('../../../../shared/files/GCSUploader');
const { resolveSignedUrl } = require('../../../../shared/files/signedUrlResolver');
const { fetchAllData, fetchById } = require('../../../../shared/helpers/masterCreator')({ table: 'OM_DEPS_Header' });

router.all('*', authService.validate);

// ============================================================================
// SWAGGER DOCUMENTATION
// ============================================================================

/**
 * @swagger
 * components:
 *   schemas:
 *     DEPS:
 *       type: object
 *       required:
 *         - id
 *         - depsCaseNumber
 *         - cnId
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique ID of the DEPS Case
 *         depsCaseNumber:
 *           type: string
 *           description: System generated DEPS Case Number
 *           example: "DEPS20260001"
 *         cnId:
 *           type: string
 *           format: uuid
 *           description: Associated Consignment Note / CN ID
 *         bookingRequestId:
 *           type: string
 *           format: uuid
 *           description: Booking Request ID
 *         depsCaseStatusId:
 *           type: string
 *           format: uuid
 *           description: Quick code status ID for DEPS Case
 *         bookingBranchId:
 *           type: string
 *           format: uuid
 *           description: Booking Branch ID
 *         deliveryBranchId:
 *           type: string
 *           format: uuid
 *           description: Delivery Branch ID
 *         customerId:
 *           type: string
 *           format: uuid
 *           description: Customer ID
 *         consignorId:
 *           type: string
 *           format: uuid
 *         consignorName:
 *           type: string
 *         consigneeId:
 *           type: string
 *           format: uuid
 *         consigneeName:
 *           type: string
 *         totalClaimAmount:
 *           type: number
 *           example: 5000.00
 *           description: Total claim amount across all incidents
 *         totalSettledAmount:
 *           type: number
 *           example: 0
 *           description: Total settled amount
 *         totalIncidents:
 *           type: integer
 *           example: 1
 *           description: Total count of incidents under this DEPS case
 *         remarks:
 *           type: string
 *         companyId:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *           example: 1024
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateAt:
 *           type: string
 *           format: date-time
 *         incidents:
 *           type: array
 *           description: Array of linked DEPS Incidents
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               depsIncidentNumber:
 *                 type: string
 *                 example: "INC20260001"
 *               depsIncidentStatusId:
 *                 type: string
 *                 format: uuid
 *               incidentLocation:
 *                 type: string
 *                 example: "Hub"
 *               incidentEvent:
 *                 type: string
 *                 example: "Hub Inventory"
 *               incidentDescription:
 *                 type: string
 *                 example: "Damage reported"
 *               incidentClaimAmount:
 *                 type: number
 *                 example: 5000.00
 *               packageNumbers:
 *                 type: array
 *                 items:
 *                   type: string
 *       example:
 *         id: "a1b2c3d4-5678-9101-1121-314151617181"
 *         depsCaseNumber: "DEPS20260001"
 *         cnId: "b2c3d4e5-6789-1011-1213-141516171819"
 *         depsCaseStatusId: "c3d4e5f6-7891-0111-2131-415161718192"
 *         totalIncidents: 1
 *         totalClaimAmount: 5000.00
 *         createdAt: "2026-08-27T10:00:00.000Z"
 *         incidents:
 *           - id: "d4e5f6a7-8910-1112-1314-151617181920"
 *             depsIncidentNumber: "INC20260001"
 *             incidentLocation: "Hub"
 *             incidentEvent: "Hub Inventory"
 *             incidentDescription: "Damage reported at Hub Inventory"
 *             incidentClaimAmount: 5000.00
 *     DEPS_Responsible_Person:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: "9a2f64d2-28bf-49f7-9252-cf8527b16d12"
 *         depsIncidentId:
 *           type: string
 *           format: uuid
 *         roleId:
 *           type: string
 *           format: uuid
 *           example: "08470559-0010-44ee-a5c7-2c9066607bf1"
 *         roleName:
 *           type: string
 *           example: "Driver"
 *         userId:
 *           type: string
 *           format: uuid
 *           example: "3ef8b546-59c4-4b52-96cb-91893c837562"
 *         userName:
 *           type: string
 *           example: "Rajesh Sharma"
 *         recoveryPercentage:
 *           type: number
 *           example: 50.00
 *         recoveryAmount:
 *           type: number
 *           example: 2500.00
 *         remarks:
 *           type: string
 *           example: "Assigned recovery due to unloading mishap"
 *     DEPS_Save_Investigation:
 *       type: object
 *       required:
 *         - depsIncidentId
 *       properties:
 *         depsIncidentId:
 *           type: string
 *           format: uuid
 *           description: DEPS Incident ID to investigate
 *           example: "c4b4a1b0-1234-5678-90ab-cdef12345678"
 *         investigatorId:
 *           type: string
 *           format: uuid
 *           description: User ID of Investigator
 *           example: "e6f7a8b9-1111-2222-3333-444455556666"
 *         investigatorName:
 *           type: string
 *           description: Investigator Name
 *           example: "John Doe"
 *         investigationFindingId:
 *           type: string
 *           description: Quick Code ID or value for Investigation Reason / Finding
 *           example: "Packaging Defect"
 *         investigationFindingRemarks:
 *           type: string
 *           example: "Improper stacking caused boxes to rupture"
 *         assessedClaimAmount:
 *           type: number
 *           description: Internal assessment or customer claim amount
 *           example: 5000.00
 *         recoverySettledAmount:
 *           type: number
 *           description: Settled recovery amount marked for this incident
 *           example: 5000.00
 *         recoverySettlementModeId:
 *           type: string
 *           description: Quick Code ID or value (Credit Note / Insurance / Bank Transfer)
 *           example: "Credit Note"
 *         depsIncidentStatusId:
 *           type: string
 *           format: uuid
 *           description: Quick Code Incident Status ID
 *         supervisorRemarks:
 *           type: string
 *           example: "Investigation approved"
 *         responsiblePersons:
 *           type: array
 *           description: Multiple row table of responsible persons
 *           items:
 *             $ref: '#/components/schemas/DEPS_Responsible_Person'
 *     DEPS_Investigation_Details:
 *       type: object
 *       properties:
 *         depsHeader:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             depsCaseNumber:
 *               type: string
 *               example: "DEPS20260001"
 *             cnId:
 *               type: string
 *               format: uuid
 *             cnNumber:
 *               type: string
 *               example: "CN1001"
 *             bookingRequestId:
 *               type: string
 *               format: uuid
 *             brNumber:
 *               type: string
 *               example: "BR1001"
 *             customerId:
 *               type: string
 *               format: uuid
 *             customerName:
 *               type: string
 *               example: "ABC Logistics Corp"
 *             totalClaimAmount:
 *               type: number
 *               example: 5000.00
 *             totalSettledAmount:
 *               type: number
 *               example: 5000.00
 *             totalIncidents:
 *               type: integer
 *               example: 1
 *         incidentsList:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *               depsIncidentNumber:
 *                 type: string
 *                 example: "INC20260001"
 *               depsType:
 *                 type: string
 *                 example: "Damage"
 *               incidentClaimAmount:
 *                 type: number
 *                 example: 5000.00
 *               assessedClaimAmount:
 *                 type: number
 *                 example: 5000.00
 *               recoverySettledAmount:
 *                 type: number
 *                 example: 5000.00
 *         selectedIncident:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *               format: uuid
 *             depsIncidentNumber:
 *               type: string
 *               example: "INC20260001"
 *             depsCaseNumber:
 *               type: string
 *               example: "DEPS20260001"
 *             cnNumber:
 *               type: string
 *               example: "CN1001"
 *             brNumber:
 *               type: string
 *               example: "BR1001"
 *             customerName:
 *               type: string
 *               example: "ABC Logistics Corp"
 *             investigatorId:
 *               type: string
 *               format: uuid
 *               example: "e6f7a8b9-1111-2222-3333-444455556666"
 *             investigatorName:
 *               type: string
 *               example: "John Doe"
 *             investigationFindingId:
 *               type: string
 *             investigationFinding:
 *               type: object
 *             investigationFindingRemarks:
 *               type: string
 *             incidentClaimAmount:
 *               type: number
 *               example: 5000.00
 *             assessedClaimAmount:
 *               type: number
 *               example: 5000.00
 *             recoverySettledAmount:
 *               type: number
 *               example: 5000.00
 *             recoverySettlementModeId:
 *               type: string
 *             recoverySettlementMode:
 *               type: object
 *             responsiblePersons:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/DEPS_Responsible_Person'
 */

/**
 * @swagger
 * tags:
 *   name: DEPS
 *   description: DEPS (Damage, Excess, Pilferage, Shortage) Case Management
 */

/**
 * @swagger
 * /deps/search-deps:
 *   post:
 *     summary: Search DEPS Case records (with linked incidents)
 *     tags: [DEPS]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     description: Paginated search endpoint for DEPS Cases. Automatically includes linked incidents and related entities.
 *     requestBody:
 *       required: false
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
 *                 example: 10
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 additionalProperties:
 *                   type: string
 *                 example:
 *                   depsCaseNumber: "DEPS20260001"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   cnId: "b2c3d4e5-6789-1011-1213-141516171819"
 *               include:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   incidents: true
 *                   cn: true
 *               select:
 *                 type: object
 *                 additionalProperties:
 *                   type: boolean
 *     responses:
 *       200:
 *         description: Paginated list of DEPS Case records
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "Data fetched successfully."
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/DEPS'
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     totalItems:
 *                       type: integer
 *                       example: 1
 *                     totalPages:
 *                       type: integer
 *                       example: 1
 *                     currentPage:
 *                       type: integer
 *                       example: 1
 *                     limit:
 *                       type: integer
 *                       example: 10
 */

/**
 * @swagger
 * /deps/details-deps/{id}:
 *   post:
 *     summary: Get DEPS Case details by ID (including linked incidents and document signed URLs)
 *     tags: [DEPS]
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
 *         description: DEPS Case ID
 *     responses:
 *       200:
 *         description: Detailed DEPS Case record with linked incidents and signed document URLs
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "Data fetched successfully."
 *                 data:
 *                   $ref: '#/components/schemas/DEPS'
 */

/**
 * @swagger
 * /deps/by-cn/{cnId}:
 *   post:
 *     summary: Fetch DEPS Header and incidents by CN ID with signed document URLs
 *     tags: [DEPS]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: cnId
 *         required: false
 *         schema:
 *           type: string
 *           format: uuid
 *         description: CN ID
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cnId:
 *                 type: string
 *                 format: uuid
 *                 example: "8454cd45-aa83-4f56-8c61-30de064800c2"
 *     responses:
 *       200:
 *         description: DEPS Header record with linked incidents and signed document URLs
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "DEPS data fetched successfully."
 *                 data:
 *                   $ref: '#/components/schemas/DEPS'
 */

/**
 * @swagger
 * /deps/add-deps:
 *   post:
 *     summary: Manually create a DEPS Case with Incidents (Supports JSON & multipart/form-data)
 *     tags: [DEPS]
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
 *             required:
 *               - cnId
 *             properties:
 *               cnId:
 *                 type: string
 *                 format: uuid
 *                 example: "3fb3be89-115e-432f-b54b-d235f2074284"
 *               bookingRequestId:
 *                 type: string
 *                 format: uuid
 *                 example: "3f0b0c63-a410-493c-b530-617815090b0a"
 *               bookingBranchId:
 *                 type: string
 *                 format: uuid
 *                 example: "13706e85-3ac2-473a-a4a0-d62534cf0fe4"
 *               deliveryBranchId:
 *                 type: string
 *                 format: uuid
 *                 example: "01e163f1-2528-435d-a9f0-459a6c5c8896"
 *               customerId:
 *                 type: string
 *                 format: uuid
 *                 example: "b134476f-60f8-4684-9491-505353eccf3b"
 *               consignorId:
 *                 type: string
 *                 format: uuid
 *                 example: "199257c6-c944-4e80-96d1-edcce8404a58"
 *               consignorName:
 *                 type: string
 *                 example: "AMAZON PAPYRUS CHEMICALS PVT. LTD."
 *               consigneeId:
 *                 type: string
 *                 format: uuid
 *                 example: "3b98dee7-e32b-4821-be6a-f760c6bace56"
 *               consigneeName:
 *                 type: string
 *                 example: "AMAZON PAPYRUS CHEMICALS PVT. LTD."
 *               remarks:
 *                 type: string
 *                 example: ""
 *               incidents:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     depsTypeId:
 *                       type: string
 *                       example: "d78d15ee-52e9-4bf9-9e97-b3592db2d48a"
 *                     depsReasonId:
 *                       type: string
 *                       example: "4d55fced-d06b-4b71-9db7-a568c53d7962"
 *                     incidentDateTime:
 *                       type: string
 *                       format: date-time
 *                       example: "2026-09-01T12:45:30.948Z"
 *                     incidentReportingDateTime:
 *                       type: string
 *                       format: date-time
 *                       example: "2026-09-01T12:45:30.948Z"
 *                     incidentDescription:
 *                       type: string
 *                       example: "Package damaged during unloading"
 *                     incidentReportedBy:
 *                       type: string
 *                       enum: [Customer, Internal]
 *                       example: "Customer"
 *                     customerRefNo:
 *                       type: string
 *                       example: "123435"
 *                     incidentClaimAmount:
 *                       type: number
 *                       example: 6000
 *                     incidentPkgQty:
 *                       type: integer
 *                       example: 5
 *                     packageNumbers:
 *                       type: array
 *                       items:
 *                         type: string
 *                       example: ["AEERRT54545", "SRHTYYY8978687"]
 *                     cnInvoiceQty:
 *                       type: integer
 *                       example: 6
 *                     cnInvoiceValue:
 *                       type: number
 *                       example: 5000
 *                     sealStatus:
 *                       type: string
 *                       example: "Status"
 *                     photosVideos:
 *                       type: array
 *                       items:
 *                         type: object
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               data:
 *                 type: string
 *                 description: Stringified JSON payload containing cnId, incidents, etc.
 *               files:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       200:
 *         description: DEPS Case / Incident created successfully
 */

/**
 * @swagger
 * /deps/edit-deps/{id}:
 *   put:
 *     summary: Update an existing DEPS Incident or DEPS Case by ID
 *     tags: [DEPS]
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
 *         description: DEPS Incident ID or DEPS Header ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               incidentDescription:
 *                 type: string
 *                 example: "Updated incident remarks"
 *               incidentClaimAmount:
 *                 type: number
 *                 example: 2000.00
 *               depsIncidentStatusId:
 *                 type: string
 *                 format: uuid
 *               depsCaseStatusId:
 *                 type: string
 *                 format: uuid
 *               assessedClaimAmount:
 *                 type: number
 *                 example: 1800.00
 *               recoverySettledAmount:
 *                 type: number
 *                 example: 1800.00
 *               supervisorRemarks:
 *                 type: string
 *               investigatorName:
 *                 type: string
 *               investigationFindingRemarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: DEPS Record updated successfully
 */

/**
 * @swagger
 * /deps/save-investigation/{id}:
 *   put:
 *     summary: Save / Update DEPS Incident Investigation
 *     tags: [DEPS]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *         BranchHeader: []
 *     description: Save investigator, investigation finding, assessed claim amount, recovery settled amount, settlement mode, and responsible persons table for an incident. The recovery is marked for each incident and the total amount reflects in DEPS Header.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: DEPS Incident ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DEPS_Save_Investigation'
 *     responses:
 *       200:
 *         description: Incident investigation saved successfully and total amount reflected in DEPS Header
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                   example: "DEPS incident investigation saved successfully."
 *                 data:
 *                   $ref: '#/components/schemas/DEPS_Investigation_Details'
 */

// ============================================================================
// HELPER FUNCTIONS & ROUTE HANDLERS
// ============================================================================

function parsePayload(data) {
    if (typeof data === 'string') {
        try {
            return JSON.parse(data);
        } catch (e) {
            return {};
        }
    }
    if (Array.isArray(data)) {
        return data.map(item => parsePayload(item));
    }
    return data || {};
}

async function mapDepsIncidentsSignedUrl(incidents = []) {
    if (!Array.isArray(incidents) || incidents.length === 0) return incidents;

    return Promise.all(incidents.map(async (inc) => {
        const mappedInc = { ...inc };

        if (Array.isArray(inc.photosVideos) && inc.photosVideos.length > 0) {
            mappedInc.photosVideos = await Promise.all(
                inc.photosVideos.map(async (item) => {
                    if (typeof item === 'string') {
                        return { url: item, signedUrl: await resolveSignedUrl(item) };
                    }
                    if (item && typeof item === 'object') {
                        const targetUrl = item.url || item.path;
                        return {
                            ...item,
                            url: targetUrl || item.url || null,
                            signedUrl: targetUrl ? await resolveSignedUrl(targetUrl) : null,
                        };
                    }
                    return item;
                })
            );
        }

        if (Array.isArray(inc.customerEvidence) && inc.customerEvidence.length > 0) {
            mappedInc.customerEvidence = await Promise.all(
                inc.customerEvidence.map(async (item) => {
                    if (typeof item === 'string') {
                        return { url: item, signedUrl: await resolveSignedUrl(item) };
                    }
                    if (item && typeof item === 'object') {
                        const targetUrl = item.url || item.path;
                        return {
                            ...item,
                            url: targetUrl || item.url || null,
                            signedUrl: targetUrl ? await resolveSignedUrl(targetUrl) : null,
                        };
                    }
                    return item;
                })
            );
        }

        if (inc.podAttachmentUrl) {
            mappedInc.podAttachmentSignedUrl = await resolveSignedUrl(inc.podAttachmentUrl);
        }

        if (inc.customerSignatureUrl) {
            mappedInc.customerSignatureSignedUrl = await resolveSignedUrl(inc.customerSignatureUrl);
        }

        return mappedInc;
    }));
}

const getDepsByCnId = async (req) => {
    let payload = req.body?.data ? parsePayload(req.body.data) : (req.body?.payload ? parsePayload(req.body.payload) : req.body) || {};
    const rawTarget = req.params?.cnId || payload?.cnId || payload?.docNumber || payload?.cnNumber || payload?.gcNumber || req.body?.cnId || req.body?.docNumber || req.body?.cnNumber || req.body?.gcNumber;
    if (!rawTarget) {
        throw AppError.badRequest('cnId or cnNumber is required');
    }

    const targetStr = String(rawTarget).trim();
    const clientId = req.user?.clientId;
    const companyId = req.headers?.['company'] || req.user?.companyId;

    const cn = await prisma.OM_CN_Header.findFirst({
        where: {
            ...(clientId ? { clientId: Number(clientId) } : {}),
            OR: [
                { id: targetStr },
                { gcNumber: targetStr },
                { gcNumber: { equals: targetStr, mode: 'insensitive' } },
            ]
        },
        select: { id: true, gcNumber: true }
    });

    const targetCnId = cn?.id || targetStr;

    if (typeof payload.incidents === 'string') {
        payload.incidents = parsePayload(payload.incidents);
    }

    let filesMeta = req.body.filesMeta ? parsePayload(req.body.filesMeta) : [];
    if (!Array.isArray(filesMeta) && typeof filesMeta === 'object' && filesMeta !== null) {
        filesMeta = [filesMeta];
    }

    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        const uClientId = req.user?.clientId || 1000;
        const uploadedFileUrls = await GCSUploader.uploadMultipleToGCS(req.files, `${uClientId}/DEPS/Manual/`);

        req.files.forEach((file, idx) => {
            const gcsUrl = uploadedFileUrls[idx];
            const meta = filesMeta[idx] || filesMeta.find(m => m.name === file.originalname || m.uniqueId === file.originalname?.split('_')[0]) || {};
            const incIdx = meta.incidentIndex !== undefined ? Number(meta.incidentIndex) : 0;

            const photoObj = {
                attachmentUrl: gcsUrl,
                url: gcsUrl,
                name: file.originalname,
                documentType: meta.documentType || 'DEPS',
                documentNumber: meta.documentNumber || null,
                description: meta.description || null,
                type: file.mimetype,
                size: file.size,
            };

            if (Array.isArray(payload.incidents) && payload.incidents[incIdx]) {
                const existing = Array.isArray(payload.incidents[incIdx].photosVideos) ? payload.incidents[incIdx].photosVideos : [];
                payload.incidents[incIdx].photosVideos = [...existing, photoObj];
            } else if (Array.isArray(payload.incidents) && payload.incidents.length > 0) {
                const existing = Array.isArray(payload.incidents[0].photosVideos) ? payload.incidents[0].photosVideos : [];
                payload.incidents[0].photosVideos = [...existing, photoObj];
            } else {
                const existing = Array.isArray(payload.photosVideos) ? payload.photosVideos : [];
                payload.photosVideos = [...existing, photoObj];
            }
        });
    }

    // If body contains incident/DEPS creation or update data, create or append DEPS incident!
    const hasCreationData = Boolean(
        (Array.isArray(payload.incidents) && payload.incidents.length > 0) ||
        payload.depsType ||
        payload.damageType ||
        payload.damageSeverity ||
        payload.damageRemark ||
        payload.packageNumbers ||
        payload.packageNumber ||
        payload.incidentDescription ||
        payload.incidentClaimAmount
    );

    if (hasCreationData) {
        await depsService.createOrAddDepsIncident(prisma, {
            ...payload,
            cnId: targetCnId,
        }, req.user);
    } else {
        // Synchronize depsCount on CN Header and GHU Label Serials from existing incidents
        await depsService.updateDepsCountsOnCnAndLabelSerials(prisma, targetCnId);
    }

    const depsHeaderInclude = {
        incidents: {
            include: {
                responsiblePersons: true,
                investigationFinding: true,
                recoverySettlementMode: true,
                depsIncidentStatus: true,
                depsReason: true,
            }
        },
        cn: {
            include: {
                shipmentDetails: {
                    include: {
                        labelSerials: true,
                    }
                }
            }
        },
        bookingRequest: true,
        depsCaseStatus: true,
        bookingBranch: true,
        deliveryBranch: true,
        customer: true,
        consignor: true,
        consignee: true,
    };

    let depsHeader = await prisma.OM_DEPS_Header.findFirst({
        where: {
            cnId: targetCnId,
            ...(clientId ? { clientId: Number(clientId) } : {}),
            ...(companyId ? { companyId } : {}),
        },
        include: depsHeaderInclude,
    });

    if (!depsHeader) {
        depsHeader = await prisma.OM_DEPS_Header.findFirst({
            where: { cnId: targetCnId },
            include: depsHeaderInclude,
        });
    }

    if (!depsHeader) {
        return {
            status: 'success',
            message: 'No DEPS case found for this CN.',
            data: null,
        };
    }

    const targetGhuSerial = req.body?.ghuSerialNo || req.body?.ghuNumber || req.body?.serialNo || req.body?.packageNumber;

    if (depsHeader.incidents && Array.isArray(depsHeader.incidents)) {
        let mapped = await mapDepsIncidentsSignedUrl(depsHeader.incidents);

        if (targetGhuSerial) {
            const searchSerial = String(targetGhuSerial).trim().toLowerCase();
            mapped = mapped.filter(inc => {
                const pkgs = Array.isArray(inc.packageNumbers)
                    ? inc.packageNumbers
                    : (typeof inc.packageNumbers === 'string' ? [inc.packageNumbers] : []);
                const hasPkg = pkgs.some(p => String(p).trim().toLowerCase() === searchSerial);
                const hasDesc = String(inc.incidentDescription || '').toLowerCase().includes(searchSerial);
                return hasPkg || hasDesc;
            });
        }

        depsHeader.incidents = mapped.map(inc => {
            const firstPkg = Array.isArray(inc.packageNumbers) && inc.packageNumbers[0] ? inc.packageNumbers[0] : (typeof inc.packageNumbers === 'string' ? inc.packageNumbers : null);
            return {
                ...inc,
                packageNumber: firstPkg,
                depsCaseNumber: depsHeader.depsCaseNumber,
            };
        });
    }

    // Ensure each shipmentDetail has depsCount and labelSerials have packageNumber
    if (Array.isArray(depsHeader.cn?.shipmentDetails)) {
        depsHeader.cn.shipmentDetails = depsHeader.cn.shipmentDetails.map(sd => {
            const lsDetails = (sd.labelSerials || []).map(ls => ({
                ...ls,
                packageNumber: ls.serialNo,
            }));
            const ghuDepsCount = lsDetails.reduce((sum, ls) => sum + (ls.depsCount || 0), 0);
            return {
                ...sd,
                depsCount: ghuDepsCount,
                labelSerials: lsDetails,
                labelSerialDetails: lsDetails,
            };
        });
    }

    // Attach labelSerials at top-level for frontend convenience
    const allLabelSerials = (depsHeader.cn?.shipmentDetails || []).flatMap(g => (g.labelSerials || []).map(ls => ({
        ...ls,
        packageNumber: ls.serialNo,
    })));
    depsHeader.labelSerials = allLabelSerials;
    depsHeader.depsCount = Number(depsHeader.totalIncidents || depsHeader.cn?.depsCount || 0);

    return {
        status: 'success',
        message: 'DEPS data fetched successfully.',
        data: depsHeader,
    };
};

async function addDeps(req) {
    let payload = req.body.data ? parsePayload(req.body.data) : (req.body.payload ? parsePayload(req.body.payload) : req.body);

    if (typeof payload.incidents === 'string') {
        payload.incidents = parsePayload(payload.incidents);
    }

    let filesMeta = req.body.filesMeta ? parsePayload(req.body.filesMeta) : [];
    if (!Array.isArray(filesMeta) && typeof filesMeta === 'object' && filesMeta !== null) {
        filesMeta = [filesMeta];
    }

    const sanitizePhotos = (arr) => {
        if (!Array.isArray(arr)) return [];
        return arr.filter(item => {
            const url = typeof item === 'string' ? item : (item?.attachmentUrl || item?.url || item?.path || '');
            return !String(url).startsWith('blob:');
        });
    };

    if (Array.isArray(payload.incidents)) {
        for (const inc of payload.incidents) {
            inc.photosVideos = sanitizePhotos(inc.photosVideos);
        }
    } else if (payload.photosVideos) {
        payload.photosVideos = sanitizePhotos(payload.photosVideos);
    }

    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        const clientId = req.user?.clientId || 1000;
        const uploadedFileUrls = await GCSUploader.uploadMultipleToGCS(req.files, `${clientId}/DEPS/Manual/`);

        req.files.forEach((file, idx) => {
            const gcsUrl = uploadedFileUrls[idx];
            const meta = filesMeta[idx] || filesMeta.find(m => m.name === file.originalname || m.uniqueId === file.originalname?.split('_')[0]) || {};
            const incIdx = meta.incidentIndex !== undefined ? Number(meta.incidentIndex) : 0;

            const photoObj = {
                attachmentUrl: gcsUrl,
                url: gcsUrl,
                name: file.originalname,
                documentType: meta.documentType || 'DEPS',
                documentNumber: meta.documentNumber || null,
                description: meta.description || null,
                type: file.mimetype,
                size: file.size,
            };

            if (Array.isArray(payload.incidents) && payload.incidents[incIdx]) {
                const existing = Array.isArray(payload.incidents[incIdx].photosVideos) ? payload.incidents[incIdx].photosVideos : [];
                payload.incidents[incIdx].photosVideos = [...existing, photoObj];
            } else if (Array.isArray(payload.incidents) && payload.incidents.length > 0) {
                const existing = Array.isArray(payload.incidents[0].photosVideos) ? payload.incidents[0].photosVideos : [];
                payload.incidents[0].photosVideos = [...existing, photoObj];
            } else {
                const existing = Array.isArray(payload.photosVideos) ? payload.photosVideos : [];
                payload.photosVideos = [...existing, photoObj];
            }
        });
    }

    const result = await depsService.createOrAddDepsIncident(prisma, payload, req.user);
    return {
        status: 'success',
        message: 'DEPS record created successfully.',
        data: result,
    };
}

async function updateDeps(req) {
    let payload = req.body.data ? parsePayload(req.body.data) : (req.body.payload ? parsePayload(req.body.payload) : req.body);
    const targetId = req.params?.id || req.body?.id || payload?.id || payload?.depsCaseId || payload?.depsHeaderId || payload?.cnId;

    if (typeof payload.incidents === 'string') {
        payload.incidents = parsePayload(payload.incidents);
    }

    let filesMeta = req.body.filesMeta ? parsePayload(req.body.filesMeta) : [];
    if (!Array.isArray(filesMeta) && typeof filesMeta === 'object' && filesMeta !== null) {
        filesMeta = [filesMeta];
    }

    const sanitizePhotos = (arr) => {
        if (!Array.isArray(arr)) return [];
        return arr.filter(item => {
            const url = typeof item === 'string' ? item : (item?.attachmentUrl || item?.url || item?.path || '');
            return !String(url).startsWith('blob:');
        });
    };

    if (Array.isArray(payload.incidents)) {
        for (const inc of payload.incidents) {
            inc.photosVideos = sanitizePhotos(inc.photosVideos);
        }
    } else if (payload.photosVideos) {
        payload.photosVideos = sanitizePhotos(payload.photosVideos);
    }

    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        const clientId = req.user?.clientId || 1000;
        const uploadedFileUrls = await GCSUploader.uploadMultipleToGCS(req.files, `${clientId}/DEPS/Manual/`);

        req.files.forEach((file, idx) => {
            const gcsUrl = uploadedFileUrls[idx];
            const meta = filesMeta[idx] || filesMeta.find(m => m.name === file.originalname || m.uniqueId === file.originalname?.split('_')[0]) || {};
            const incIdx = meta.incidentIndex !== undefined ? Number(meta.incidentIndex) : 0;

            const photoObj = {
                attachmentUrl: gcsUrl,
                url: gcsUrl,
                name: file.originalname,
                documentType: meta.documentType || 'DEPS',
                documentNumber: meta.documentNumber || null,
                description: meta.description || null,
                type: file.mimetype,
                size: file.size,
            };

            if (Array.isArray(payload.incidents) && payload.incidents[incIdx]) {
                const existing = Array.isArray(payload.incidents[incIdx].photosVideos) ? payload.incidents[incIdx].photosVideos : [];
                payload.incidents[incIdx].photosVideos = [...existing, photoObj];
            } else if (Array.isArray(payload.incidents) && payload.incidents.length > 0) {
                const existing = Array.isArray(payload.incidents[0].photosVideos) ? payload.incidents[0].photosVideos : [];
                payload.incidents[0].photosVideos = [...existing, photoObj];
            } else {
                const existing = Array.isArray(payload.photosVideos) ? payload.photosVideos : [];
                payload.photosVideos = [...existing, photoObj];
            }
        });
    }

    const result = await depsService.updateDepsIncident(prisma, targetId, payload, req.user);
    return {
        status: 'success',
        message: 'DEPS record updated successfully.',
        data: result,
    };
}

const saveInvestigationHandler = async (req) => {
    let payload = req.body?.data ? parsePayload(req.body.data) : (req.body?.payload ? parsePayload(req.body.payload) : req.body);
    const incidentId = req.params?.id || payload?.depsIncidentId || payload?.id;
    if (!incidentId) {
        throw AppError.badRequest('Incident ID is required in URL parameter');
    }
    const result = await depsService.saveInvestigation(prisma, incidentId, payload, req.user);
    if (result?.selectedIncident) {
        const [mapped] = await mapDepsIncidentsSignedUrl([result.selectedIncident]);
        result.selectedIncident = mapped || result.selectedIncident;
    }
    return {
        status: 'success',
        message: 'DEPS incident investigation saved successfully.',
        data: result,
    };
};

// ============================================================================
// ROUTE DEFINITIONS
// ============================================================================

router.post('/search-deps', requestHandler(async (req, res, next) => {
    const result = await fetchAllData(req, res, next);
    if (result?.data && Array.isArray(result.data)) {
        for (const item of result.data) {
            if (item.incidents && Array.isArray(item.incidents)) {
                item.incidents = await mapDepsIncidentsSignedUrl(item.incidents);
            }
        }
    }
    return result;
}));

router.post('/details-deps/:id', requestHandler(async (req, res, next) => {
    const result = await fetchById(req, res, next);
    if (result?.data?.incidents && Array.isArray(result.data.incidents)) {
        result.data.incidents = await mapDepsIncidentsSignedUrl(result.data.incidents);
    }
    return result;
}));

router.post('/by-cn/:cnId?', uploadDocument.any(), requestHandler(getDepsByCnId));
router.post('/by-cn', uploadDocument.any(), requestHandler(getDepsByCnId));

router.post('/add-deps', uploadDocument.any(), requestHandler(addDeps));

router.put('/edit-deps/:id', uploadDocument.any(), requestHandler(updateDeps));
router.post('/edit-deps/:id?', uploadDocument.any(), requestHandler(updateDeps));
router.put('/update-deps/:id', uploadDocument.any(), requestHandler(updateDeps));
router.post('/update-deps/:id?', uploadDocument.any(), requestHandler(updateDeps));

// DEPS Incident Investigation
router.put('/save-investigation/:id', requestHandler(saveInvestigationHandler));

module.exports = router;

