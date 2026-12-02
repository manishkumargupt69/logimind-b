function buildRequestLog({ gcsPath, publicUrl, file, extra = {} }) {
    return {
        imagePath: gcsPath,
        imageUrl: publicUrl,
        fileName: file.originalname,
        fileSize: file.size,
        mimeType: file.mimetype,
        ...extra,
    };
}

function buildAiResponse(responseBody, gcsPath, publicUrl) {
    return {
        ...responseBody,
        imagePath: gcsPath,
        imageUrl: publicUrl,
    };
}

function extractAiOutput(apiName, responseBody = {}) {
    const data = responseBody?.data || {};

    switch (apiName) {
    case 'extract-tyre-number':
        return data.tyre_number || data.tyreNumber || null;
    case 'extract-container-number':
        return data.container_number || data.containerNumber || null;
    case 'recognize-license-plate':
        return data.plate_number || data.license_plate || data.licensePlate || null;
    case 'validate-number-plate-with-human-detect':
        return data.plate_number || data.license_plate || data.licensePlate ||
            (Array.isArray(data.errors) && data.errors.length ? JSON.stringify(data.errors) : null);
    case 'route-optimize':
        if (data.optimized_route !== undefined) {
            return JSON.stringify(data.optimized_route);
        }
        if (data.route !== undefined) {
            return JSON.stringify(data.route);
        }
        return JSON.stringify(data || responseBody || {});
    case 'check-duplicate-image':
        return data.pHash || (data.matchedAgainst ? JSON.stringify(data.matchedAgainst) : null);
    case 'bulk-save-folder-embeddings':
        return JSON.stringify({
            insertedCount: data.insertedCount ?? 0,
            skippedCount: data.skippedCount ?? 0,
        });
    case 'bulk-update-folder-image-metadata':
        return JSON.stringify({
            updatedCount: data.updatedCount ?? 0,
            notFoundCount: data.notFoundCount ?? 0,
        });
    case 'bulk-save-voice-call-logs':
        return JSON.stringify({
            insertedCount: data.insertedCount ?? 0,
        });
    case 'classify-document':
        return data.predicted_class || data.predictedClass || null;
    case 'classify-document-compare':
        return JSON.stringify(data || responseBody || {});
    case 'extract-bank-details':
        return JSON.stringify(data || responseBody || {});
    case 'extract-gc-details':
        return data.Consignment_Note_No || data.GSTIN || JSON.stringify(data);
    case 'extract-contract-clauses':
        if (data.clauses !== undefined) {
            return JSON.stringify(data.clauses);
        }
        if (data.result !== undefined) {
            return typeof data.result === 'string' ? data.result : JSON.stringify(data.result);
        }
        return data.job_id || data.celery_task_id || data.status || JSON.stringify(data);
    case 'detect-person-with-logo-and-uniform':
        if (data.total_humans !== undefined || data.humans_with_logo !== undefined) {
            return JSON.stringify({
                total_humans: data.total_humans ?? null,
                humans_with_logo: data.humans_with_logo ?? null,
                humans_without_logo: data.humans_without_logo ?? null,
            });
        }
        return null;
    case 'extract-odometer':
        return data.odometer_reading || data.odometerReading || data.reading || JSON.stringify(data || responseBody || {});
    case 'extract-invoice':
        return JSON.stringify(data || responseBody || {});
    case 'nav-route-plan':
        return JSON.stringify(data || responseBody || {});
    default:
        return null;
    }
}

module.exports = {
    buildRequestLog,
    buildAiResponse,
    extractAiOutput,
};
