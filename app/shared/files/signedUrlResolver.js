const GCSUploader = require('../files/GCSUploader');

const resolveSignedUrl = async (filePath) => {
    if (!filePath) {
        return null;
    }

    return GCSUploader.generateSignedUrl(filePath);
};

const resolveNormalUrl = (filePath) => {
    if (!filePath) {
        return null;
    }

    return GCSUploader.getPublicUrl ? GCSUploader.getPublicUrl(filePath) : null;
};

const mapAttachmentsWithSignedUrl = async (attachments = [], key = 'attachmentUrl') => {
    if (!Array.isArray(attachments) || attachments.length === 0) {
        return attachments;
    }

    return Promise.all(
        attachments.map(async (item) => {
            if (!item?.[key]) {
                return item;
            }

            const url = resolveNormalUrl(item[key]);
            const signedUrl = await resolveSignedUrl(item[key]);

            return {
                ...item,
                url,
                signedUrl,
            };
        }),
    );
};

const assignSignedUrl = async (target, sourceKey, destinationKey) => {
    if (!target?.[sourceKey]) {
        return target;
    }

    target[destinationKey] = await resolveSignedUrl(target[sourceKey]);
    return target;
};

module.exports = {
    resolveSignedUrl,
    mapAttachmentsWithSignedUrl,
    assignSignedUrl,
};
