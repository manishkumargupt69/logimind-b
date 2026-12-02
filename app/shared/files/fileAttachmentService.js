const fs = require('fs');

const GCSUploader = require('../files/GCSUploader');

const normalizePathSegment = (value, fallback = 'Document') => {
    const normalized = String(value || fallback)
        .trim()
        .replace(/[\\/]+/g, '-')
        .replace(/\s+/g, '-');

    return normalized || fallback;
};

const buildDocumentFolder = ({ clientId, directory, documentType }) => {
    return [
        normalizePathSegment(clientId),
        normalizePathSegment(directory, 'General'),
        normalizePathSegment(documentType, 'Document'),
    ].join('/');
};

const normalizeFilesMeta = async (input) => {
    if (!input) return [];

    let items;

    if (Array.isArray(input)) {
        items = input
            .map((item) => {
                if (typeof item === 'string') {
                    try {
                        const parsed = JSON.parse(item);
                        // Each array element may itself be a JSON array or a single object
                        return Array.isArray(parsed) ? parsed : [parsed];
                    } catch {
                        return null;
                    }
                }
                return [item];
            })
            .filter(Boolean)
            .flat();
    } else if (typeof input === 'string') {
        try {
            const parsed = JSON.parse(input);
            items = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
            return [];
        }
    } else if (typeof input === 'object') {
        items = [input];
    } else {
        return [];
    }

    // Deduplicate by uniqueId so duplicate form fields don't cause double-uploads
    const seen = new Set();
    return items.filter(Boolean).filter((meta) => {
        if (!meta?.uniqueId) return true;
        if (seen.has(meta.uniqueId)) return false;
        seen.add(meta.uniqueId);
        return true;
    });
};

const parseDate = (val) => {
    if (!val) return null;
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
};

const uploadDocuments = async (documentsMeta, files, body, dir) => {
    if (!Array.isArray(documentsMeta) || documentsMeta.length === 0) return undefined;

    const uploadedDocs = [];
    const fileMap = new Map();
    const uploadedPaths = new Set(); // guard against duplicate documentsMeta entries

    for (const file of files) {
        const key = file.originalname.split('_')[0];
        fileMap.set(key, file);
    }

    for (const meta of documentsMeta) {
        const file = fileMap.get(meta.uniqueId);
        if (!file) continue;
        if (uploadedPaths.has(file.path)) continue; // skip duplicate meta entries
        uploadedPaths.add(file.path);

        const folder = buildDocumentFolder({
            clientId: body.clientId,
            directory: dir,
            documentType: meta.documentType,
        });

        const { gcsPath } = await GCSUploader.uploadToGCS(file.path, folder);

        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);

        const issueDateRaw = meta.issueDate || meta.validFrom;
        const expiryDateRaw = meta.expiryDate || meta.validUpto;

        uploadedDocs.push({
            moduleName: dir,
            documentNumber: meta.documentNumber || meta.docNumber || null,
            documentType: meta.documentType || meta.docType,
            description: meta.description || null,
            attachmentUrl: gcsPath,
            issueDate: parseDate(issueDateRaw),
            expiryDate: parseDate(expiryDateRaw),
            clientId: body.clientId,
            createdBy: body.createdBy,
            createdByRole: body.createdByRole,
            createdById: body.createdById,
        });
    }

    return uploadedDocs.length > 0 ? { attachments: { create: uploadedDocs } } : undefined;
};

// Like uploadDocuments but returns a plain array of doc row objects.
// Each row has a temporary `_uniqueId` property (stripped before DB insert) so the
// caller can link rows to specific child records after they have been created.
const prepareDocumentRows = async (documentsMeta, files, body, dir) => {
    if (!Array.isArray(documentsMeta) || documentsMeta.length === 0) return [];

    const uploadedDocs = [];
    const fileMap = new Map();
    const uploadedPaths = new Set(); // guard against duplicate documentsMeta entries

    for (const file of files) {
        const key = file.originalname.split('_')[0];
        fileMap.set(key, file);
    }

    for (const meta of documentsMeta) {
        const file = fileMap.get(meta.uniqueId);
        if (!file) continue;
        if (uploadedPaths.has(file.path)) continue; // skip duplicate meta entries
        uploadedPaths.add(file.path);

        const folder = buildDocumentFolder({
            clientId: body.clientId,
            directory: dir,
            documentType: meta.documentType,
        });

        const { gcsPath } = await GCSUploader.uploadToGCS(file.path, folder);

        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);

        const issueDateRaw = meta.issueDate || meta.validFrom;
        const expiryDateRaw = meta.expiryDate || meta.validUpto;

        uploadedDocs.push({
            _uniqueId: meta.uniqueId,
            moduleName: dir,
            documentNumber: meta.documentNumber || meta.docNumber || null,
            documentType: meta.documentType || meta.docType,
            description: meta.description || null,
            attachmentUrl: gcsPath,
            issueDate: parseDate(issueDateRaw),
            expiryDate: parseDate(expiryDateRaw),
            clientId: body.clientId,
            createdBy: body.createdBy,
            createdByRole: body.createdByRole,
            createdById: body.createdById,
        });
    }

    return uploadedDocs;
};

module.exports = {
    buildDocumentFolder,
    normalizeFilesMeta,
    uploadDocuments,
    prepareDocumentRows,
};
