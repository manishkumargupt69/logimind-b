const got = require('got');
const FormData = require('form-data');
const logger = require('../../shared/logging/winstonLogger')('[PythonFaceService]');
const AppError = require('../../shared/errors/AppError');

const PYTHON_BASE_URL = process.env.AI_SERVICE_URL;
const TIMEOUT_MS = 30000;

const pythonFaceService = {};

const _extractPythonErrorMessage = (body, fallback) => {
    if (!body) {
        return fallback;
    }

    const detail = body?.detail ?? body?.message ?? body?.error;

    if (Array.isArray(detail)) {
        return detail
            .map((item) => {
                if (typeof item === 'string') return item;
                if (item?.msg) return item.msg;
                return JSON.stringify(item);
            })
            .join('; ');
    }

    if (typeof detail === 'string') {
        return detail;
    }

    if (detail && typeof detail === 'object') {
        return JSON.stringify(detail);
    }

    return fallback;
};

pythonFaceService.detectFace = async (fileBuffer, filename, mimetype) => {
    const startedAt = Date.now();
    try {
        const form = new FormData();
        form.append('file', fileBuffer, {
            filename: filename || 'face.jpg',
            contentType: mimetype
        });

        logger.info(`detect request started filename=${filename || 'face.jpg'}`);

        const response = await got.post(`${PYTHON_BASE_URL}/face/detect`, {
            body: form,
            headers: form.getHeaders(),
            responseType: 'json',
            timeout: { request: TIMEOUT_MS },
            throwHttpErrors: false
        });

        logger.info(`detect request completed filename=${filename || 'face.jpg'} status=${response.statusCode} durationMs=${Date.now() - startedAt}`);

        if (response.statusCode === 400 || response.statusCode === 422) {
            return {
                faceDetected: false,
                message: _extractPythonErrorMessage(response.body, 'Face detection failed')
            };
        }

        if (response.statusCode === 200) {
            return { faceDetected: true, message: response.body?.message || 'Face detected' };
        }

        throw AppError.internal(_extractPythonErrorMessage(response.body, `Unexpected status ${response.statusCode}`));

    } catch (err) {
        logger.error(`detect request failed filename=${filename || 'face.jpg'} durationMs=${Date.now() - startedAt} error=${err.message}`);
        if (err.code === 'ECONNREFUSED') throw AppError.internal('Face service unavailable. Please try again later.');
        if (err.code === 'ETIMEDOUT' || err.code === 'ETIMEOUT') throw AppError.internal(`Face service timeout after ${TIMEOUT_MS}ms. Please retry.`);
        if (err.name === 'ReadError' || err.name === 'ParseError') throw AppError.internal('Invalid response from face service.');
        throw err instanceof AppError ? err : AppError.internal(`Face detection failed: ${err.message}`);
    }
};

pythonFaceService.generateEmbedding = async (faceImagesOrBuffer, filename, mimetype) => {
    const startedAt = Date.now();
    try {
        const form = new FormData();
        let requestSummary = '';
        if (Buffer.isBuffer(faceImagesOrBuffer)) {
            form.append('files', faceImagesOrBuffer, {
                filename: filename || 'face.jpg',
                contentType: mimetype
            });
            requestSummary = `single filename=${filename || 'face.jpg'}`;
        } else {
            const keys = [];
            for (const [key, image] of Object.entries(faceImagesOrBuffer || {})) {
                form.append(key, image.buffer, {
                    filename: image.originalname || `${image.key}.jpg`,
                    contentType: image.mimetype
                });
                keys.push(`${key}:${image.originalname || `${image.key}.jpg`}`);
            }
            requestSummary = `multi ${keys.join(', ')}`;
        }

        logger.info(`embedding request started ${requestSummary}`);

        const response = await got.post(`${PYTHON_BASE_URL}/face/register`, {
            body: form,
            headers: form.getHeaders(),
            responseType: 'json',
            timeout: { request: TIMEOUT_MS },
            throwHttpErrors: false
        });

        logger.info(`embedding request completed ${requestSummary} status=${response.statusCode} durationMs=${Date.now() - startedAt}`);
        logger.debug(`Embedding response body: ${JSON.stringify(response.body)}`);

        if (response.statusCode === 400 || response.statusCode === 422) {
            throw AppError.badRequest(_extractPythonErrorMessage(response.body, 'Embedding generation failed'));
        }

        if (response.statusCode !== 200) {
            throw AppError.internal(_extractPythonErrorMessage(response.body, 'Embedding generation failed'));
        }

        if (!response.body) {
            throw AppError.internal('No response received from face service.');
        }

        const embedding = response.body?.embedding || response.body?.data?.embedding;

        if (!embedding || !Array.isArray(embedding)) {
            throw AppError.internal(`Invalid embedding response: ${JSON.stringify(response.body)}`);
        }

        if (embedding.length !== 512) {
            throw AppError.internal(`Expected 512-dim embedding, got ${embedding.length}`);
        }

        return embedding;

    } catch (err) {
        logger.error(`embedding request failed durationMs=${Date.now() - startedAt} error=${err.message}`);
        if (err.code === 'ECONNREFUSED') throw AppError.internal('Face service unavailable. Please try again later.');
        if (err.code === 'ETIMEDOUT' || err.code === 'ETIMEOUT') throw AppError.internal(`Face service timeout after ${TIMEOUT_MS}ms. Please retry.`);
        if (err.name === 'ReadError' || err.name === 'ParseError') throw AppError.internal('Invalid response from face service.');
        throw err instanceof AppError ? err : AppError.internal(`Face embedding failed: ${err.message}`);
    }
};

pythonFaceService.verifyEmbedding = async (fileBuffer, filename, mimetype) => {
    const startedAt = Date.now();
    try {
        const form = new FormData();
        form.append('file', fileBuffer, {
            filename: filename || 'face.jpg',
            contentType: mimetype
        });

        logger.info(`verify embedding request started filename=${filename || 'face.jpg'}`);

        const response = await got.post(`${PYTHON_BASE_URL}/face/verify`, {
            body: form,
            headers: form.getHeaders(),
            responseType: 'json',
            timeout: { request: TIMEOUT_MS },
            throwHttpErrors: false
        });

        logger.info(`verify embedding request completed filename=${filename || 'face.jpg'} status=${response.statusCode} durationMs=${Date.now() - startedAt}`);
        logger.debug(`Verify embedding response body: ${JSON.stringify(response.body)}`);

        if (response.statusCode === 400 || response.statusCode === 422) {
            throw AppError.badRequest(_extractPythonErrorMessage(response.body, 'Embedding verification failed'));
        }

        if (response.statusCode !== 200) {
            throw AppError.internal(_extractPythonErrorMessage(response.body, 'Embedding verification failed'));
        }

        if (!response.body) {
            throw AppError.internal('No response received from face service.');
        }

        const embedding = response.body?.embedding || response.body?.data?.embedding;

        if (!embedding || !Array.isArray(embedding)) {
            throw AppError.internal(`Invalid embedding response: ${JSON.stringify(response.body)}`);
        }

        if (embedding.length !== 512) {
            throw AppError.internal(`Expected 512-dim embedding, got ${embedding.length}`);
        }

        return embedding;

    } catch (err) {
        logger.error(`verify embedding request failed filename=${filename || 'face.jpg'} durationMs=${Date.now() - startedAt} error=${err.message}`);
        if (err.code === 'ECONNREFUSED') throw AppError.internal('Face service unavailable. Please try again later.');
        if (err.code === 'ETIMEDOUT' || err.code === 'ETIMEOUT') throw AppError.internal(`Face service timeout after ${TIMEOUT_MS}ms. Please retry.`);
        if (err.name === 'ReadError' || err.name === 'ParseError') throw AppError.internal('Invalid response from face service.');
        throw err instanceof AppError ? err : AppError.internal(`Face verify embedding failed: ${err.message}`);
    }
};

pythonFaceService.verifyGroupEmbeddings = async (fileBuffer, filename, mimetype) => {
    const startedAt = Date.now();
    try {
        const form = new FormData();
        form.append('file', fileBuffer, {
            filename: filename || 'group_face.jpg',
            contentType: mimetype
        });

        logger.info(`verify group embeddings request started filename=${filename || 'group_face.jpg'}`);

        const response = await got.post(`${PYTHON_BASE_URL}/face/group-verify`, {
            body: form,
            headers: form.getHeaders(),
            responseType: 'json',
            timeout: { request: TIMEOUT_MS },
            throwHttpErrors: false
        });

        logger.info(`verify group embeddings request completed filename=${filename || 'group_face.jpg'} status=${response.statusCode} durationMs=${Date.now() - startedAt}`);
        logger.debug(`Verify group embeddings response body: ${JSON.stringify(response.body)}`);

        if (response.statusCode === 400 || response.statusCode === 422) {
            throw AppError.badRequest(_extractPythonErrorMessage(response.body, 'Group face verification failed'));
        }

        if (response.statusCode !== 200) {
            throw AppError.internal(_extractPythonErrorMessage(response.body, 'Group face verification failed'));
        }

        if (!response.body) {
            throw AppError.internal('No response received from face service.');
        }

        const embeddings = response.body?.embeddings || response.body?.data?.embeddings;

        if (!embeddings || !Array.isArray(embeddings)) {
            throw AppError.internal(`Invalid group embeddings response: ${JSON.stringify(response.body)}`);
        }

        return embeddings;

    } catch (err) {
        logger.error(`verify group embeddings request failed filename=${filename || 'group_face.jpg'} durationMs=${Date.now() - startedAt} error=${err.message}`);
        if (err.code === 'ECONNREFUSED') throw AppError.internal('Face service unavailable. Please try again later.');
        if (err.code === 'ETIMEDOUT' || err.code === 'ETIMEOUT') throw AppError.internal(`Face service timeout after ${TIMEOUT_MS}ms. Please retry.`);
        if (err.name === 'ReadError' || err.name === 'ParseError') throw AppError.internal('Invalid response from face service.');
        throw err instanceof AppError ? err : AppError.internal(`Group face verification failed: ${err.message}`);
    }
};

pythonFaceService.healthCheck = async () => {
    try {
        const response = await got.get(`${PYTHON_BASE_URL}/health`, {
            timeout: { request: 3000 }
        });
        return response.statusCode === 200;
    } catch {
        return false;
    }
};

module.exports = pythonFaceService;
