const express = require('express');
const router = express.Router();
const { uploadImage } = require('../../../shared/files/multerUploader'); // import
const GCSUploader = require('../../../shared/files/GCSUploader');
const { buildDocumentFolder } = require('../../../shared/files/fileAttachmentService');
const prisma = require('../../../shared/prisma/prisma');
const { requestHandler } = require("../../../shared/http/reqHandler");
const AppError = require('../../../shared/errors/AppError');
const authService = require("../../../auth/auth.service");
const logger = require('../../../shared/logging/winstonLogger')('[DocumentController]');
const {fetchAllData,fetchById} = require("../../../shared/helpers/masterCreator")({ table: 'MST_GBL_Document' })
const { mapAttachmentsWithSignedUrl } = require('../../../shared/files/signedUrlResolver');


/**
 * @swagger
 * components:
 *   schemas:
 *     Document:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           example: "uuid-document-id"
 *         moduleName:
 *           type: string
 *           example: "Customer"
 *         referenceType:
 *           type: string
 *           example: "CustomerContract"
 *         referenceId:
 *           type: string
 *           example: "uuid-contract-id"
 *         documentType:
 *           type: string
 *           example: "CONTRACT_AGREEMENT"
 *         documentName:
 *           type: string
 *           example: "signed_contract.pdf"
 *         documentNumber:
 *           type: string
 *           example: "DOC-12345"
 *         description:
 *           type: string
 *           example: "Signed contract agreement document"
 *         attachmentUrl:
 *           type: string
 *           example: "development/123/CustomerContract/CONTRACT_AGREEMENT/signed_contract.pdf"
 *         issueDate:
 *           type: string
 *           format: date-time
 *           example: "2024-01-01T00:00:00.000Z"
 *         expiryDate:
 *           type: string
 *           format: date-time
 *           example: "2029-01-01T00:00:00.000Z"
 *         clientId:
 *           type: integer
 *           example: 1000
 *         createdByRole:
 *           type: string
 *           example: "ADMIN"
 *         createdById:
 *           type: string
 *           example: "uuid-user-id"
 *         createdBy:
 *           type: string
 *           example: "John Doe"
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           example: "John Doe"
 *         updateAt:
 *           type: string
 *           format: date-time
 *
 *     DocumentUploadResponse:
 *       type: object
 *       properties:
 *         message:
 *           type: string
 *           example: Documents uploaded successfully
 *         count:
 *           type: integer
 *           example: 2
 *         data:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               fileName:
 *                 type: string
 *               gcsPath:
 *                 type: string
 *
 *     DocumentDeleteRequest:
 *       type: object
 *       properties:
 *         documentIds:
 *           type: array
 *           items:
 *             type: string
 *           example:
 *             - "uuid-1"
 *             - "uuid-2"
 */

/**
 * @swagger
 * tags:
 *   name: Document
 *   description: Document upload and management
 */

/**
 * @swagger
 * paths:
 *   /document/search-document:
 *     post:
 *       summary: Search documents with pagination, filters, and sorting
 *       tags: [Document]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: false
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
 *                     documentType: "PAN"
 *                     moduleName: "Vendor"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     documentType: "PAN"
 *                     createdAt: ["2026-01-01", "2026-12-31"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     documentType: true
 *                     attachmentUrl: true
 *       responses:
 *         200:
 *           description: List of documents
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
 *                       $ref: '#/components/schemas/Document'
 *                   count:
 *                     type: integer
 *                     example: 1
 *         401:
 *           description: Unauthorized
 *
 *   /document/details-document/{id}:
 *     post:
 *       summary: Get document details by ID
 *       tags: [Document]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Document ID
 *           schema:
 *             type: string
 *             example: "uuid-document-id"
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
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     documentType: true
 *                     attachmentUrl: true
 *       responses:
 *         200:
 *           description: Document details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Document'
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: Document not found
 *
 *   /document/upload:
 *     post:
 *       summary: Upload documents
 *       tags: [Document]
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
 *               required:
 *                 - referenceType
 *                 - referenceId
 *                 - documentType
 *                 - files
 *               properties:
 *                 referenceType:
 *                   type: string
 *                   example: CustomerContract
 *                 referenceId:
 *                   type: string
 *                   example: "uuid-contract-id"
 *                 documentType:
 *                   type: string
 *                   example: CONTRACT_AGREEMENT
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *       responses:
 *         200:
 *           description: Documents uploaded successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/DocumentUploadResponse'
 *         400:
 *           description: Validation error
 *         401:
 *           description: Unauthorized
 *
 *   /document/delete/{id}:
 *     put:
 *       summary: Delete a single document by ID
 *       tags: [Document]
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
 *           description: Document ID
 *       responses:
 *         200:
 *           description: Document deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Document deleted successfully
 *                   documentId:
 *                     type: string
 *                     example: "uuid-document-id"
 *
 *   /document/delete:
 *     put:
 *       summary: Delete multiple documents
 *       tags: [Document]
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
 *               $ref: '#/components/schemas/DocumentDeleteRequest'
 *       responses:
 *         200:
 *           description: Documents deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Documents deleted successfully
 *                   deletedCount:
 *                     type: integer
 *                     example: 2
 *                   deletedIds:
 *                     type: array
 *                     items:
 *                       type: string
 */


router.all('*',authService.validate);

router.post('/search-document', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-document/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
    }
    return requestHandler(fetchById)(req, res, next);
});

/**
 * @swagger
 * /document/podDocument:
 *   post:
 *     summary: Get POD documents by CN number with POD status
 *     description: Returns a single CN object containing POD status (OK / NOT OK) and its array of POD documents with signed URLs when cnNumber is supplied, or all POD documents grouped by CN number if omitted.
 *     tags: [Document]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cnNumber:
 *                 type: string
 *                 example: "CN19090003T"
 *                 description: Consignment Note (CN) number
 *     responses:
 *       200:
 *         description: POD documents retrieved successfully
 *       404:
 *         description: CN not found
 */
router.post('/podDocument', requestHandler(async (req) => {
    const clientId = req.user?.role !== "Super Admin" ? req.user?.clientId : undefined;
    const body = req.body || {};
    const query = req.query || {};

    const rawCnNumber = body.cnNumber || query.cnNumber || body.gcNumber || query.gcNumber;
    const rawPodStatus = body.podStatus || query.podStatus;
    const searchQuery = body.search || query.search || body.q || query.q;
    const page = body.page || query.page;
    const limit = body.limit || query.limit;
    const single = body.single === true || query.single === 'true';

    const where = {
        documentType: { equals: "POD", mode: "insensitive" },
        ...(clientId ? { clientId: Number(clientId) } : {}),
    };

    if (rawCnNumber && String(rawCnNumber).trim() !== "") {
        const trimmed = String(rawCnNumber).trim();
        where.OR = [
            { GoodsConsignment: { gcNumber: { contains: trimmed, mode: "insensitive" } } },
            { documentNumber: { contains: trimmed, mode: "insensitive" } },
        ];
    }

    const documents = await prisma.MST_GBL_Document.findMany({
        where,
        include: {
            GoodsConsignment: {
                select: {
                    id: true,
                    gcNumber: true,
                    gcDate: true,
                    customerName: true,
                    consignorName: true,
                    consigneeName: true,
                    podStatusId: true,
                    podStatus: {
                        select: {
                            id: true,
                            codeValue: true,
                            description: true,
                        },
                    },
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });

    const documentsWithSignedUrls = await mapAttachmentsWithSignedUrl(documents);
    const mapByCn = new Map();

    for (const doc of documentsWithSignedUrls) {
        const cn = doc.GoodsConsignment;
        const cnNumberKey = cn?.gcNumber || doc.documentNumber || "UNKNOWN";

        if (!mapByCn.has(cnNumberKey)) {
            const podStatusValue = cn?.podStatus?.codeValue || (cn?.podStatusId ? "OK" : "NOT OK");
            mapByCn.set(cnNumberKey, {
                cnNumber: cn?.gcNumber || cnNumberKey,
                cnId: cn?.id || null,
                gcNumber: cn?.gcNumber || cnNumberKey,
                gcId: cn?.id || null,
                gcDate: cn?.gcDate || null,
                customerName: cn?.customerName || null,
                consignorName: cn?.consignorName || null,
                consigneeName: cn?.consigneeName || null,
                podStatus: podStatusValue,
                podStatusId: cn?.podStatusId || null,
                podStatusDetails: cn?.podStatus || null,
                documents: [],
            });
        }

        const { GoodsConsignment: _, ...cleanDoc } = doc;
        mapByCn.get(cnNumberKey).documents.push(cleanDoc);
    }

    for (const item of mapByCn.values()) {
        item.podCount = item.documents.length;
    }

    let resultList = Array.from(mapByCn.values());

    if (rawPodStatus) {
        const target = String(rawPodStatus).trim().toUpperCase();
        resultList = resultList.filter((item) => {
            const s = String(item.podStatus || "").trim().toUpperCase();
            if (target === "OK") return s === "OK";
            if (target === "NOT OK" || target === "NOTOK") return s === "NOT OK" || s === "";
            return s.includes(target);
        });
    }

    if (searchQuery) {
        const qLower = String(searchQuery).trim().toLowerCase();
        resultList = resultList.filter(
            (item) =>
                (item.cnNumber && item.cnNumber.toLowerCase().includes(qLower)) ||
                (item.customerName && item.customerName.toLowerCase().includes(qLower)) ||
                (item.consignorName && item.consignorName.toLowerCase().includes(qLower)) ||
                (item.consigneeName && item.consigneeName.toLowerCase().includes(qLower))
        );
    }

    const totalRecords = resultList.length;
    const pageNum = Number(page);
    const limitNum = Number(limit);

    if (Number.isFinite(pageNum) && pageNum > 0 && Number.isFinite(limitNum) && limitNum > 0) {
        const skip = (pageNum - 1) * limitNum;
        resultList = resultList.slice(skip, skip + limitNum);
    }

    if (single && resultList.length > 0) {
        return {
            message: "POD document retrieved successfully",
            data: {
                data: resultList[0],
                podCount: 1,
                totalRecords: 1,
            },
        };
    }

    return {
        message: "POD documents retrieved successfully",
        data: {
            data: resultList,
            podCount: totalRecords,
            totalRecords,
            totalPages: Number.isFinite(limitNum) && limitNum > 0 ? Math.ceil(totalRecords / limitNum) : 1,
            currentPage: Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1,
        },
    };
}));


// ✅ Use uploadImage (same as working code), not upload
router.post('/upload', uploadImage.array('files'), requestHandler(async (req) => {
        const { referenceType, referenceId, documentType } = req.body;
        const clientId = req.user.clientId;
        const createdById = req.user.id;
        const createdByRole = req.user.role;

        if (!referenceType || !referenceId || !documentType) {
            throw AppError.badRequest('referenceType, referenceId, and documentType are required');
        }

        if (!req.files || req.files.length === 0) {
            throw AppError.badRequest('No files uploaded');
        }

        const folder = buildDocumentFolder({
            clientId,
            directory: referenceType,
            documentType,
        });

        // Upload all files to GCS
        const uploadedFiles = await GCSUploader.uploadMultipleToGCS(
            req.files.map((f) => f.path),
            folder
        );

        // Save metadata in DB
        const docsToCreate = uploadedFiles.map((file) => ({
            referenceType,
            referenceId,
            documentType,
            documentName: file.fileName,
            attachmentUrl: file.gcsPath,
            clientId,
            createdByRole,
            createdById,
            createdBy: req.user.name || null,
        }));

        const createdDocs = await prisma.MST_GBL_Document.createMany({
            data: docsToCreate,
        });

        return {
            message: 'Documents uploaded successfully',
            count: createdDocs.count,
            data: uploadedFiles,
        };
    })
);

// 🗑️ Delete document
router.put('/delete/:id?', requestHandler(async (req) => {
    const { id } = req.params;
    const { documentIds } = req.body;
    const clientId = req.user.clientId;

    // ---------- MULTI DELETE ----------
    if (!id) {
        if (!Array.isArray(documentIds) || documentIds.length === 0) {
            throw AppError.badRequest('documentIds must be a non-empty array');
        }

        const documents = await prisma.MST_GBL_Document.findMany({
            where: {
                id: { in: documentIds },
                clientId
            }
        });

        if (!documents.length) {
            throw AppError.notFound('No documents found');
        }

        // 1️⃣ Delete files from GCS (best effort, log warning if GCS permission denied)
        if (documents.length > 0) {
            try {
                await Promise.all(
                    documents
                        .filter(doc => doc.attachmentUrl)
                        .map(doc => GCSUploader.deleteFromGCS(doc.attachmentUrl).catch(e => {
                            logger.warn(`GCS delete failed for ${doc.attachmentUrl}: ${e.message}`);
                        }))
                );
            } catch (err) {
                logger.warn(`GCS delete error: ${err.message}`);
            }
        }

        // 2️⃣ Delete DB records from MST_GBL_Document
        const deletedIds = documents.map(d => d.id);

        await prisma.MST_GBL_Document.deleteMany({
            where: {
                id: { in: deletedIds },
                clientId
            }
        });

        return {
            message: 'Documents deleted successfully',
            deletedCount: deletedIds.length,
            deletedIds
        };
    }

    // ---------- SINGLE DELETE ----------
    const document = await prisma.MST_GBL_Document.findFirst({
        where: { id, clientId }
    });

    if (!document) {
        throw AppError.notFound('Document not found');
    }

    // 1️⃣ Delete file from GCS (best effort, log warning if GCS permission denied)
    if (document.attachmentUrl) {
        try {
            const deletionResult = await GCSUploader.deleteFromGCS(document.attachmentUrl);
            if (!deletionResult.success) {
                logger.warn(`GCS delete warning for ${document.attachmentUrl}: ${deletionResult.error || deletionResult.reason}`);
            }
        } catch (err) {
            logger.warn(`GCS delete failed for ${document.attachmentUrl}: ${err.message}`);
        }
    }

    // 2️⃣ Delete DB record from MST_GBL_Document
    await prisma.MST_GBL_Document.delete({
        where: { id }
    });

    return {
        message: 'Document deleted successfully',
        documentId: id
    };
}));


module.exports = router;

