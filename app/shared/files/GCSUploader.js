const path = require('path');
const fs = require('fs');
const { Storage } = require('@google-cloud/storage');

const logger = require('../logging/winstonLogger')('[GCSUploader]');
const AppError = require('../errors/AppError');
const config = require('../config/config');

const bucketName = config.bucketName;
const storage = new Storage({
    keyFilename: path.join(process.cwd(), 'utils', 'innolabs-460709-750bbbd49cdd.json'),
});

const bucket = storage.bucket(bucketName);

function cleanObjectKey(filePath) {
    if (!filePath || typeof filePath !== 'string') return '';
    let key = filePath.trim().split('?')[0].split('#')[0];

    // 1. Remove HTTP/HTTPS GCS URL prefix
    key = key.replace(/^https?:\/\/storage\.googleapis\.com\/[^\/]+\//, '');

    // 2. Remove gs://bucketName/ prefix
    key = key.replace(/^gs:\/\/[^\/]+\//, '');

    // 3. Remove leading bucketName if present (e.g., stage-innolabs/uploads/... or stage-innolabs//uploads/...)
    if (bucketName) {
        if (key.startsWith(`${bucketName}/`)) {
            key = key.slice(bucketName.length + 1);
        } else if (key.startsWith(`${bucketName}//`)) {
            key = key.slice(bucketName.length + 2);
        }
    }

    // 4. Remove leading slashes
    key = key.replace(/^\/+/, '');

    // 5. Clean duplicate slashes
    key = key.replace(/\/+/g, '/');

    return key;
}

async function uploadToGCS(input, folder, options = {}) {
    const localFilePath = typeof input === 'string' ? input : (input?.path || input?.destination);
    if (!localFilePath || typeof localFilePath !== 'string') {
        throw AppError.badRequest('Invalid file path provided for GCS upload');
    }
    const originalName = typeof input === 'object' ? input.originalname : null;
    const deleteLocal = options.deleteLocal !== false;
    const baseName = originalName || path.basename(localFilePath);
    const uniquePrefix = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const fileName = `${uniquePrefix}_${baseName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const env = process.env.NODE_ENV || 'development';
    const cleanFolder = (folder || '').trim().replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
    const destination = cleanFolder ? `${env}/${cleanFolder}/${fileName}` : `${env}/${fileName}`;
    const file = bucket.file(destination);

    const fileBuffer = fs.readFileSync(localFilePath);
    if (deleteLocal && fs.existsSync(localFilePath)) {
        fs.unlinkSync(localFilePath);
    }

    await file.save(fileBuffer, {
        gzip: true,
        metadata: {
            cacheControl: 'public, max-age=31536000',
        },
    });

    const [signedUrl] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    logger.info(`Uploaded to gs://${bucketName}/${destination}`);

    const publicUrl = `https://storage.googleapis.com/${bucketName}/${destination}`;

    return {
        fileName,
        gcsPath: destination,
        signedUrl,
        publicUrl
    };
}

async function uploadMultipleToGCS(localFilePaths, folder) {
    if (!Array.isArray(localFilePaths)) {
        throw AppError.badRequest('localFilePaths must be an array of file paths');
    }

    return Promise.all(localFilePaths.map((item) => uploadToGCS(item, folder)));
}

async function generateSignedUrl(filePath, expiryMinutes = 7 * 24 * 60, options = {}) {
    if (!filePath) return null;

    const cleanKey = cleanObjectKey(filePath);
    if (!cleanKey) return null;

    let file = bucket.file(cleanKey);

    let [exists] = await file.exists().catch(() => [false]);
    if (!exists) {
        const env = process.env.NODE_ENV || 'development';
        if (!cleanKey.startsWith(`${env}/`)) {
            const envKey = `${env}/${cleanKey}`;
            const envFile = bucket.file(envKey);
            const [envExists] = await envFile.exists().catch(() => [false]);
            if (envExists) {
                file = envFile;
                exists = true;
            }
        }
    }

    if (!exists && !options.skipExistCheck) {
        logger.warn(`GCS file not found for signed URL: ${filePath} (cleaned: ${cleanKey})`);
        return null;
    }

    const [signedUrl] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + expiryMinutes * 60 * 1000,
        ...(options.responseDisposition ? { responseDisposition: options.responseDisposition } : {}),
    });
    return signedUrl;
}

async function deleteFromGCS(gcsFilePath) {
    if (!gcsFilePath) return { success: false, reason: 'INVALID_PATH' };
    try {
        const cleanKey = cleanObjectKey(gcsFilePath);
        let file = bucket.file(cleanKey);
        let [exists] = await file.exists().catch(() => [false]);

        if (!exists) {
            const env = process.env.NODE_ENV || 'development';
            if (!cleanKey.startsWith(`${env}/`)) {
                const envKey = `${env}/${cleanKey}`;
                const envFile = bucket.file(envKey);
                const [envExists] = await envFile.exists().catch(() => [false]);
                if (envExists) {
                    file = envFile;
                    exists = true;
                }
            }
        }

        if (!exists) {
            logger.warn(`GCS file not found for delete: ${gcsFilePath}`);
            return { success: false, reason: 'NOT_FOUND' };
        }

        await file.delete();
        logger.info(`Deleted gs://${bucketName}/${file.name}`);

        return {
            success: true,
            gcsPath: file.name
        };
    } catch (error) {
        logger.error(`GCS delete failed for ${gcsFilePath}: ${error.message}`);
        return {
            success: false,
            reason: 'PERMISSION_DENIED',
            error: error.message
        };
    }
}

function getPublicUrl(filePath) {
    if (!filePath || typeof filePath !== 'string') return null;
    const cleanKey = cleanObjectKey(filePath);
    if (!cleanKey) return null;
    return `https://storage.googleapis.com/${bucketName}/${cleanKey}`;
}

async function deleteMultipleFromGCS(gcsFilePaths) {
    if (!Array.isArray(gcsFilePaths)) {
        throw AppError.badRequest('gcsFilePaths must be an array');
    }

    return Promise.all(gcsFilePaths.map((filePath) => deleteFromGCS(filePath)));
}

module.exports = {
    uploadToGCS,
    generateSignedUrl,
    getPublicUrl,
    uploadMultipleToGCS,
    deleteFromGCS,
    deleteMultipleFromGCS
};
