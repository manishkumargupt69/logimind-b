const prisma = require('../../shared/prisma/prisma');
const pythonFaceService = require('./pythonFaceService');
const GCSUploader = require('../../shared/files/GCSUploader');
const fs = require('fs');
const logger = require('../../shared/logging/winstonLogger')('[FaceService]');
const AppError = require('../../shared/errors/AppError');

const DUPLICATE_BLOCK_THRESHOLD = 0.40; // 60% match required to block as duplicate
const VERIFY_MATCH_THRESHOLD = 0.50;    // 50% match required to verify

const faceService = {};

const _getFaceLogActor = (req) => ({
    companyId: req.headers?.company || req.user?.companyId || null,
    userName: req.user?.name || null,
    userRole: req.user?.role || null,
});

faceService.registerFace = async (body, files, req) => {
    const { entityId, entityType, name } = body;
    const code = body.code || body.Code || body.entityCode;
    const isExternal = body.isExternal === true || body.isExternal === 'true';
    const clientId = req.user.clientId;
    const requestedBy = req.user.id;
    const logActor = _getFaceLogActor(req);
    const ipAddress = req.clientIp || req.ip;
    const deviceInfo = req.headers['user-agent'];

    if (!entityId) throw AppError.badRequest('entityId is required');
    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!name) throw AppError.badRequest('name is required');
    if (!code) throw AppError.badRequest('code is required');

    const faceImages = _mapFaceFiles(files);
    let uploadedImages = null;

    try {
        const folder = `${clientId}/Face/${entityType}/REGISTER`;
        uploadedImages = await _uploadFaceImages(faceImages, folder);

        _validateNoDuplicateImages(faceImages, isExternal);
        await _validateFaceDetections(faceImages);

        if (!isExternal && entityType !== 'EMPLOYEE') {
            const entity = await _getEntity(entityId, entityType, clientId);
            if (!entity) throw AppError.notFound(`${entityType} not found`);
        }

        const existing = await prisma.MST_FACE_Embedding.findFirst({
            where: { entityId, entityType, clientId, isActive: true }
        });
        if (existing) {
            throw AppError.badRequest(`Face already registered for this ${entityType} (${code}). Use re-register API.`);
        }

        const embedding = await pythonFaceService.generateEmbedding(faceImages);
        const duplicate = await _findDuplicate(embedding, entityType, clientId, null);

        if (duplicate) {
            const dupInfo = await _getDuplicateInfo(duplicate.entityId, entityType, clientId);
            const matchPct = ((1 - duplicate.distance) * 100).toFixed(1);
            const duplicateMsg = `Duplicate face detected! Match found with ${entityType}: ${dupInfo.label}`;
            const duplicateLogMsg = `Duplicate face detected! ${matchPct}% match found with ${entityType}: ${dupInfo.label}`;
            await _log({
                clientId,
                entityId,
                entityType,
                name,
                code,
                userId: requestedBy,
                ...logActor,
                action: 'REGISTER',
                status: 'DUPLICATE',
                registeredUrl: uploadedImages.front.gcsPath,
                registeredLeftUrl: uploadedImages.left.gcsPath,
                registeredRightUrl: uploadedImages.right.gcsPath,
                confidence: parseFloat(matchPct),
                ipAddress,
                deviceInfo,
                errorMsg: duplicateLogMsg
            });
            throw AppError.badRequest(duplicateMsg);
        }

        const embeddingVector = `[${embedding.join(',')}]`;
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`
                INSERT INTO "public"."MST_FACE_Embedding"
                    ("id", "clientId", "entityId", "entityType", "embedding", "isActive", "createdAt", "updatedAt")
                VALUES
                    (gen_random_uuid()::text, ${clientId}, ${entityId}, ${entityType}::"ENTITY_TYPE",
                     ${embeddingVector}::vector, true, NOW(), NOW())
            `;

            await tx.MST_FACE_Log.create({
                data: {
                    clientId,
                    entityId,
                    entityType,
                    name,
                    code,
                    userId: requestedBy,
                    ...logActor,
                    action: 'REGISTER',
                    status: 'SUCCESS',
                    registeredUrl: uploadedImages.front.gcsPath,
                    registeredLeftUrl: uploadedImages.left.gcsPath,
                    registeredRightUrl: uploadedImages.right.gcsPath,
                    ipAddress,
                    deviceInfo
                }
            });

            if (!isExternal && entityType !== 'EMPLOYEE') {
                await _updateEntityPhotoTx(tx, entityId, entityType, clientId, uploadedImages.front.gcsPath);
            }
        });

        return {
            message: 'Face registered successfully',
            data: {
                entityId,
                entityType,
                name,
                code,
                imageUrl: uploadedImages.front.publicUrl,
                imageUrls: {
                    front: uploadedImages.front.publicUrl,
                    left: uploadedImages.left.publicUrl,
                    right: uploadedImages.right.publicUrl
                },
                registeredAt: new Date()
            }
        };
    } catch (err) {
        await _log({
            clientId,
            entityId,
            entityType,
            name,
            code,
            userId: requestedBy,
            ...logActor,
            action: 'REGISTER',
            status: 'FAILED',
            registeredUrl: uploadedImages?.front?.gcsPath || null,
            registeredLeftUrl: uploadedImages?.left?.gcsPath || null,
            registeredRightUrl: uploadedImages?.right?.gcsPath || null,
            ipAddress,
            deviceInfo,
            errorMsg: err.message
        }).catch(() => {});
        throw err;
    } finally {
        _cleanupLocalFiles(faceImages);
    }
};

const _trimValue = (value) => (value === undefined || value === null ? '' : String(value).trim());

faceService.verifyFace = async (body, file, req) => {
    const entityType = _trimValue(body.entityType);
    const entityCode = _trimValue(body.entityCode || body.code || body.Code);
    const oneToOne = body.oneToOne !== false && body.oneToOne !== 'false';
    const clientId = req.user.clientId;
    const requestedBy = req.user.id;
    const logActor = _getFaceLogActor(req);
    const ipAddress = req.clientIp || req.ip;
    const deviceInfo = req.headers['user-agent'];
    let logRecord = null;

    if (!entityType) throw AppError.badRequest('entityType is required');
    if (oneToOne) {
        if (!entityCode) throw AppError.badRequest('entityCode (or Code / code) is required for 1:1 verification');
    }

    const fileBuffer = fs.readFileSync(file.path);
    const { originalname, mimetype, path: filePath } = file;
    let verifyGcsPath = null;

    try {
        const verifyFolder = `${clientId}/Face/${entityType}/VERIFY`;
        const verifyGcs = await GCSUploader.uploadToGCS(filePath, verifyFolder);
        if (!verifyGcs?.gcsPath) {
            throw AppError.internal('GCS upload failed for verify image');
        }
        verifyGcsPath = verifyGcs?.gcsPath || null;

        const detection = await pythonFaceService.detectFace(fileBuffer, originalname, mimetype);
        if (!detection.faceDetected) throw AppError.badRequest(detection.message || 'No face detected in the image.');

        // ── 1:1 mode (default): verify only against the specific entity by code ──
        if (oneToOne) {
            // Find the entityId from face log using entityCode or entityId
            logRecord = await prisma.MST_FACE_Log.findFirst({
                where: {
                    entityType,
                    clientId,
                    OR: [
                        { code: { equals: entityCode, mode: 'insensitive' } },
                        { entityId: entityCode }
                    ],
                    action: { in: ['REGISTER', 'RE_REGISTER'] },
                    status: 'SUCCESS'
                },
                orderBy: { createdAt: 'desc' },
                select: { entityId: true, name: true, code: true, registeredUrl: true }
            });

            // If not found in face log, check master tables by code or entityId
            if (!logRecord) {
                if (entityType === 'EMPLOYEE') {
                    const emp = await prisma.MST_ADM_Employee.findFirst({
                        where: {
                            clientId,
                            OR: [
                                { employeeCode: { equals: entityCode, mode: 'insensitive' } },
                                { id: entityCode },
                                { nameCode: { equals: entityCode, mode: 'insensitive' } }
                            ]
                        },
                        select: { id: true, employeeCode: true, fullName: true, nameCode: true, photoUrl: true }
                    });
                    if (emp) {
                        logRecord = {
                            entityId: emp.id,
                            code: emp.employeeCode || emp.nameCode || entityCode,
                            name: emp.fullName || '',
                            registeredUrl: emp.photoUrl || null
                        };
                    }
                } else {
                    const tableMap = {
                        'DRIVER': 'MST_FLT_Driver',
                        'VENDOR': 'MST_ACT_Vendor',
                    };
                    const table = tableMap[entityType];
                    if (table) {
                        const ent = await prisma[table].findFirst({
                            where: {
                                clientId,
                                OR: [
                                    { code: { equals: entityCode, mode: 'insensitive' } },
                                    { id: entityCode },
                                    { nameCode: { equals: entityCode, mode: 'insensitive' } }
                                ]
                            },
                            select: { id: true, code: true, name: true, nameCode: true, photoUrl: true }
                        });
                        if (ent) {
                            logRecord = {
                                entityId: ent.id,
                                code: ent.code || ent.nameCode || entityCode,
                                name: ent.name || '',
                                registeredUrl: ent.photoUrl || null
                            };
                        }
                    }
                }
            }

            // If not found in face log or master tables, check if embedding exists by entityId directly
            if (!logRecord) {
                const entityEmbeddingDirect = await prisma.MST_FACE_Embedding.findFirst({
                    where: { entityId: entityCode, entityType, clientId, isActive: true },
                    select: { id: true, entityId: true }
                });
                if (entityEmbeddingDirect) {
                    const dupInfo = await _getDuplicateInfo(entityEmbeddingDirect.entityId, entityType, clientId);
                    logRecord = {
                        entityId: entityEmbeddingDirect.entityId,
                        name: dupInfo.name || entityCode,
                        code: dupInfo.code || entityCode,
                        registeredUrl: dupInfo.registeredUrl || null,
                    };
                }
            }

            if (logRecord && !logRecord.code) {
                logRecord.code = entityCode;
            }

            if (!logRecord) {
                throw AppError.badRequest(`Face not registered for ${entityType} with code '${entityCode}'. Please register first.`);
            }

            const entityEmbedding = await prisma.MST_FACE_Embedding.findFirst({
                where: { entityId: logRecord.entityId, entityType, clientId, isActive: true },
                select: { id: true }
            });
            if (!entityEmbedding) {
                throw AppError.badRequest(`Face not registered for ${entityType} with code '${entityCode}'. Please register first.`);
            }

            const embedding = await pythonFaceService.verifyEmbedding(fileBuffer, originalname, mimetype);
            const embeddingVector = `[${embedding.join(',')}]`;

            const result = await prisma.$queryRaw`
                SELECT "entityId", embedding <=> ${embeddingVector}::vector AS distance
                FROM "public"."MST_FACE_Embedding"
                WHERE "clientId" = ${clientId}
                  AND "entityType" = ${entityType}::text::"ENTITY_TYPE"
                  AND "entityId" = ${logRecord.entityId}
                  AND "isActive" = true
                ORDER BY distance ASC LIMIT 1
            `;
            if (!result?.length) throw AppError.notFound('No embedding found for this entity');

            const distance = parseFloat(result[0].distance);
            const confidence = parseFloat(((1 - distance) * 100).toFixed(2));
            const isMatch = distance < VERIFY_MATCH_THRESHOLD;

            let matchedWith = null;
            if (!isMatch) {
                // Check if this face matches someone else of the same entityType
                const otherResult = await prisma.$queryRaw`
                    SELECT "entityId", embedding <=> ${embeddingVector}::vector AS distance
                    FROM "public"."MST_FACE_Embedding"
                    WHERE "clientId" = ${clientId}
                      AND "entityType" = ${entityType}::text::"ENTITY_TYPE"
                      AND "entityId" != ${logRecord.entityId}
                      AND "isActive" = true
                    ORDER BY distance ASC LIMIT 1
                `;

                if (otherResult?.length) {
                    const otherDistance = parseFloat(otherResult[0].distance);
                    if (otherDistance < VERIFY_MATCH_THRESHOLD) {
                        const otherConfidence = parseFloat(((1 - otherDistance) * 100).toFixed(2));
                        const otherInfo = await _getDuplicateInfo(otherResult[0].entityId, entityType, clientId);
                        const otherSignedUrl = otherInfo.registeredUrl
                            ? await GCSUploader.generateSignedUrl(otherInfo.registeredUrl).catch(() => null)
                            : null;
                        matchedWith = {
                            entityId: otherResult[0].entityId,
                            entityType,
                            name: otherInfo.name || null,
                            code: otherInfo.code || null,
                            Code: otherInfo.code || null,
                            confidence: otherConfidence,
                            registeredImageUrl: otherInfo.registeredUrl || null,
                            registeredSignedUrl: otherSignedUrl || null
                        };
                    }
                }
            }

            let message;
            if (isMatch) {
                message = `Face verified successfully for ${logRecord.code} - ${logRecord.name} (${confidence}% match)`;
            } else if (matchedWith) {
                message = `Face verification failed (${confidence}% match - below threshold). Face registered on ${entityType}: ${matchedWith.code}${matchedWith.name ? ' - ' + matchedWith.name : ''} (${matchedWith.confidence}% match)`;
            } else {
                message = `Face verification failed (${confidence}% match - below threshold)`;
            }

            const logCode = logRecord?.code || entityCode || null;
            const logName = logRecord?.name || null;

            await prisma.MST_FACE_Log.create({
                data: {
                    clientId,
                    entityType,
                    entityId: logRecord.entityId,
                    name: logName,
                    code: logCode,
                    userId: requestedBy,
                    ...logActor,
                    action: 'VERIFY',
                    status: isMatch ? 'SUCCESS' : 'FAILED',
                    oneToOne,
                    verifyUrl: verifyGcsPath,
                    confidence,
                    registeredUrl: logRecord.registeredUrl || null,
                    ipAddress,
                    deviceInfo,
                    errorMsg: isMatch
                        ? null
                        : (matchedWith
                            ? `Match failed with ${logCode} (${confidence}%). Registered on ${matchedWith.code} (${matchedWith.confidence}%)`
                            : `Match failed: ${confidence}% (threshold: ${((1 - VERIFY_MATCH_THRESHOLD) * 100).toFixed(0)}%)`)
                }
            });

            const registeredSignedUrl = isMatch && logRecord.registeredUrl
                ? await GCSUploader.generateSignedUrl(logRecord.registeredUrl).catch(() => null)
                : null;

            return {
                message,
                data: {
                    isMatch,
                    confidence,
                    entityType,
                    entityId: isMatch ? logRecord.entityId : null,
                    name: isMatch ? logRecord.name : null,
                    code: isMatch ? logRecord.code : null,
                    Code: isMatch ? logRecord.code : null,
                    verifyImageUrl: verifyGcsPath,
                    verifySignedUrl: verifyGcs?.signedUrl || null,
                    registeredImageUrl: isMatch ? logRecord.registeredUrl : null,
                    registeredSignedUrl: isMatch ? registeredSignedUrl : null,
                    verifiedAt: new Date(),
                    matchedWith: matchedWith || null
                }
            };
        }

        // ── 1:N mode (when oneToOne is explicitly false): match against all registered faces of entityType ──
        const registered = await prisma.MST_FACE_Embedding.findFirst({
            where: { entityType, clientId, isActive: true },
            select: { id: true }
        });
        if (!registered) throw AppError.notFound(`No face registered for entityType ${entityType}`);

        const embedding = await pythonFaceService.verifyEmbedding(fileBuffer, originalname, mimetype);
        const embeddingVector = `[${embedding.join(',')}]`;

        const result = await prisma.$queryRaw`
            SELECT "entityId", embedding <=> ${embeddingVector}::vector AS distance
            FROM "public"."MST_FACE_Embedding"
            WHERE "clientId" = ${clientId}
              AND "entityType" = ${entityType}::text::"ENTITY_TYPE"
              AND "isActive" = true
            ORDER BY distance ASC LIMIT 1
        `;
        if (!result?.length) throw AppError.notFound('No embedding found');

        const matchedEntityId = result[0].entityId;
        const matchedInfo = await _getDuplicateInfo(matchedEntityId, entityType, clientId);
        const distance = parseFloat(result[0].distance);
        const confidence = parseFloat(((1 - distance) * 100).toFixed(2));
        const isMatch = distance < VERIFY_MATCH_THRESHOLD;

        let message;
        if (isMatch) {
            message = `Face verified successfully for ${matchedInfo.label} (${confidence}% match)`;
        } else {
            message = `Face verification failed (${confidence}% match - below threshold)`;
        }

        const matchedCode = matchedInfo.code || _trimValue(body.entityCode || body.code) || null;
        const matchedName = matchedInfo.name || body.name || null;

        await prisma.MST_FACE_Log.create({
            data: {
                clientId,
                entityType,
                userId: requestedBy,
                ...logActor,
                action: 'VERIFY',
                status: isMatch ? 'SUCCESS' : 'FAILED',
                oneToOne: false,
                verifyUrl: verifyGcsPath,
                confidence,
                ipAddress,
                deviceInfo,
                entityId: matchedEntityId,
                name: matchedName,
                code: matchedCode,
                registeredUrl: matchedInfo.registeredUrl || null,
                errorMsg: isMatch ? null : `Match failed: ${confidence}% (threshold: ${((1 - VERIFY_MATCH_THRESHOLD) * 100).toFixed(0)}%)`
            }
        });

        const matchedSignedUrl = isMatch && matchedInfo.registeredUrl
            ? await GCSUploader.generateSignedUrl(matchedInfo.registeredUrl).catch(() => null)
            : null;

        return {
            message,
            data: {
                isMatch,
                confidence,
                entityType,
                entityId: isMatch ? matchedEntityId : null,
                name: isMatch ? matchedInfo.name : null,
                code: isMatch ? matchedInfo.code : null,
                Code: isMatch ? matchedInfo.code : null,
                verifyImageUrl: verifyGcsPath,
                verifySignedUrl: verifyGcs?.signedUrl || null,
                registeredImageUrl: isMatch ? matchedInfo.registeredUrl : null,
                registeredSignedUrl: isMatch ? matchedSignedUrl : null,
                verifiedAt: new Date(),
                matchedWith: null
            }
        };

    } catch (err) {
        const fallbackCode = logRecord?.code || entityCode || body.code || body.entityCode || body.Code || null;
        const fallbackEntityId = logRecord?.entityId || body.entityId || null;
        const fallbackName = logRecord?.name || body.name || null;

        await _log({
            clientId,
            entityType,
            entityId: fallbackEntityId,
            code: fallbackCode,
            name: fallbackName,
            userId: requestedBy,
            ...logActor,
            action: 'VERIFY',
            status: 'FAILED',
            oneToOne,
            verifyUrl: verifyGcsPath,
            ipAddress,
            deviceInfo,
            errorMsg: err.message
        }).catch(() => {});
        throw err;
    } finally {
        _cleanupLocalFile(filePath);
    }
};

faceService.verifyGroupFace = async (body, file, req) => {
    const { entityType } = body;
    const clientId = req.user.clientId;
    const requestedBy = req.user.id;
    const logActor = _getFaceLogActor(req);
    const ipAddress = req.clientIp || req.ip;
    const deviceInfo = req.headers['user-agent'];

    const VALID_ENTITY_TYPES = ['DRIVER', 'VENDOR', 'EMPLOYEE'];
    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!VALID_ENTITY_TYPES.includes(entityType)) {
        throw AppError.badRequest(`entityType must be one of: ${VALID_ENTITY_TYPES.join(', ')}`);
    }
    if (!file) throw AppError.badRequest('Image file is required');

    const fileBuffer = fs.readFileSync(file.path);
    const { originalname, mimetype, path: filePath } = file;
    let verifyGcsPath = null;

    try {
        const verifyFolder = `${clientId}/Face/${entityType}/VERIFY_GROUP`;
        const verifyGcs = await GCSUploader.uploadToGCS(filePath, verifyFolder);
        if (!verifyGcs?.gcsPath) {
            throw AppError.internal('GCS upload failed for verify group image');
        }
        verifyGcsPath = verifyGcs?.gcsPath || null;

        const embeddings = await pythonFaceService.verifyGroupEmbeddings(fileBuffer, originalname, mimetype);

        const matchedMap = new Map();

        for (const embedding of embeddings) {
            if (!Array.isArray(embedding) || embedding.length !== 512) {
                continue;
            }
            const embeddingVector = `[${embedding.join(',')}]`;

            const result = await prisma.$queryRaw`
                SELECT "entityId", embedding <=> ${embeddingVector}::vector AS distance
                FROM "public"."MST_FACE_Embedding"
                WHERE "clientId" = ${clientId}
                  AND "entityType" = ${entityType}::text::"ENTITY_TYPE"
                  AND "isActive" = true
                ORDER BY distance ASC LIMIT 1
            `;

            if (result?.length) {
                const distance = parseFloat(result[0].distance);
                if (distance < VERIFY_MATCH_THRESHOLD) {
                    const confidence = parseFloat(((1 - distance) * 100).toFixed(2));
                    const matchedEntityId = result[0].entityId;

                    if (!matchedMap.has(matchedEntityId) || matchedMap.get(matchedEntityId).confidence < confidence) {
                        const matchedInfo = await _getDuplicateInfo(matchedEntityId, entityType, clientId);
                        const regSignedUrl = matchedInfo.registeredUrl
                            ? await GCSUploader.generateSignedUrl(matchedInfo.registeredUrl).catch(() => null)
                            : null;
                        matchedMap.set(matchedEntityId, {
                            entityType,
                            entityId: matchedEntityId,
                            name: matchedInfo.name || null,
                            code: matchedInfo.code || null,
                            confidence,
                            registeredImageUrl: matchedInfo.registeredUrl || null,
                            registeredSignedUrl: regSignedUrl || null
                        });
                    }
                }
            }
        }

        const matches = Array.from(matchedMap.values());

        const matchCodes = matches.map((m) => m.code).filter(Boolean).join(', ');
        const matchNames = matches.map((m) => m.name).filter(Boolean).join(', ');
        const primaryEntityId = matches.length === 1 ? matches[0].entityId : null;

        await prisma.MST_FACE_Log.create({
            data: {
                clientId,
                entityType,
                entityId: primaryEntityId,
                code: matchCodes || null,
                name: matchNames || null,
                userId: requestedBy,
                ...logActor,
                action: 'VERIFY',
                status: matches.length > 0 ? 'SUCCESS' : 'FAILED',
                oneToOne: false,
                verifyUrl: verifyGcsPath,
                ipAddress,
                deviceInfo,
                errorMsg: matches.length > 0 ? null : `Group verification completed: 0 matches found out of ${embeddings.length} faces`
            }
        });

        return {
            message: matches.length > 0
                ? `Group face verification completed: ${matches.length} matched`
                : 'Group face verification completed: No matches found',
            data: {
                totalFacesDetected: embeddings.length,
                matchedCount: matches.length,
                verifyImageUrl: verifyGcsPath,
                verifySignedUrl: verifyGcs?.signedUrl || null,
                matches,
                verifiedAt: new Date()
            }
        };

    } catch (err) {
        await _log({
            clientId,
            entityType,
            entityId: body.entityId || null,
            code: body.code || body.entityCode || null,
            name: body.name || null,
            userId: requestedBy,
            ...logActor,
            action: 'VERIFY',
            status: 'FAILED',
            oneToOne: false,
            verifyUrl: verifyGcsPath,
            ipAddress,
            deviceInfo,
            errorMsg: err.message
        }).catch(() => {});
        throw err;
    } finally {
        _cleanupLocalFile(filePath);
    }
};

faceService.reRegisterFace = async (body, files, req) => {
    const { entityId, entityType, name } = body;
    const code = body.code || body.Code || body.entityCode;
    const isExternal = body.isExternal === true || body.isExternal === 'true';
    const clientId = req.user.clientId;
    const requestedBy = req.user.id;
    const logActor = _getFaceLogActor(req);
    const ipAddress = req.clientIp || req.ip;
    const deviceInfo = req.headers['user-agent'];

    if (!entityId) throw AppError.badRequest('entityId is required');
    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!name) throw AppError.badRequest('name is required');
    if (!code) throw AppError.badRequest('code is required');

    const faceImages = _mapFaceFiles(files);
    let uploadedImages = null;

    try {
        const folder = `${clientId}/Face/${entityType}/RE_REGISTER`;
        uploadedImages = await _uploadFaceImages(faceImages, folder);

        _validateNoDuplicateImages(faceImages, isExternal);
        await _validateFaceDetections(faceImages);

        if (!isExternal && entityType !== 'EMPLOYEE') {
            const entity = await _getEntity(entityId, entityType, clientId);
            if (!entity) throw AppError.notFound(`${entityType} not found`);
        }

        const existingRegistration = await prisma.MST_FACE_Embedding.findFirst({
            where: { entityId, entityType, clientId, isActive: true },
            select: { id: true }
        });
        if (!existingRegistration) {
            throw AppError.notFound(`Face is not registered for this ${entityType}. Please register face first.`);
        }

        const embedding = await pythonFaceService.generateEmbedding(faceImages);
        const duplicate = await _findDuplicate(embedding, entityType, clientId, entityId);
        if (duplicate) {
            const dupInfo = await _getDuplicateInfo(duplicate.entityId, entityType, clientId);
            const matchPct = ((1 - duplicate.distance) * 100).toFixed(1);
            const duplicateMsg = `Duplicate face detected! Match found with ${entityType}: ${dupInfo.label}`;
            const duplicateLogMsg = `Duplicate face detected! ${matchPct}% match found with ${entityType}: ${dupInfo.label}`;
            await _log({
                clientId,
                entityId,
                entityType,
                name,
                code,
                userId: requestedBy,
                ...logActor,
                action: 'RE_REGISTER',
                status: 'DUPLICATE',
                registeredUrl: uploadedImages.front.gcsPath,
                registeredLeftUrl: uploadedImages.left.gcsPath,
                registeredRightUrl: uploadedImages.right.gcsPath,
                confidence: parseFloat(matchPct),
                ipAddress,
                deviceInfo,
                errorMsg: duplicateLogMsg
            });
            throw AppError.badRequest(duplicateMsg);
        }

        const embeddingVector = `[${embedding.join(',')}]`;
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`
                UPDATE "public"."MST_FACE_Embedding"
                SET "isActive" = false, "updatedAt" = NOW()
                WHERE "clientId" = ${clientId}
                  AND "entityId" = ${entityId}
                  AND "entityType" = ${entityType}::"ENTITY_TYPE"
            `;

            await tx.$executeRaw`
                INSERT INTO "public"."MST_FACE_Embedding"
                    ("id", "clientId", "entityId", "entityType", "embedding", "isActive", "createdAt", "updatedAt")
                VALUES
                    (gen_random_uuid()::text, ${clientId}, ${entityId}, ${entityType}::"ENTITY_TYPE",
                     ${embeddingVector}::vector, true, NOW(), NOW())
            `;

            await tx.MST_FACE_Log.create({
                data: {
                    clientId,
                    entityId,
                    entityType,
                    name,
                    code,
                    userId: requestedBy,
                    ...logActor,
                    action: 'RE_REGISTER',
                    status: 'SUCCESS',
                    registeredUrl: uploadedImages.front.gcsPath,
                    registeredLeftUrl: uploadedImages.left.gcsPath,
                    registeredRightUrl: uploadedImages.right.gcsPath,
                    ipAddress,
                    deviceInfo
                }
            });

            if (!isExternal && entityType !== 'EMPLOYEE') {
                await _updateEntityPhotoTx(tx, entityId, entityType, clientId, uploadedImages.front.gcsPath);
            }
        });

        return {
            message: 'Face re-registered successfully',
            data: {
                entityId,
                entityType,
                name,
                code,
                imageUrl: uploadedImages.front.publicUrl,
                imageUrls: {
                    front: uploadedImages.front.publicUrl,
                    left: uploadedImages.left.publicUrl,
                    right: uploadedImages.right.publicUrl
                },
                updatedAt: new Date()
            }
        };
    } catch (err) {
        logger.error(`[RE_REGISTER] failed entityId=${entityId} message=${err.message}`);
        await _log({
            clientId,
            entityId,
            entityType,
            name,
            code,
            userId: requestedBy,
            ...logActor,
            action: 'RE_REGISTER',
            status: 'FAILED',
            registeredUrl: uploadedImages?.front?.gcsPath || null,
            registeredLeftUrl: uploadedImages?.left?.gcsPath || null,
            registeredRightUrl: uploadedImages?.right?.gcsPath || null,
            ipAddress,
            deviceInfo,
            errorMsg: err.message
        }).catch(() => {});
        throw err;
    } finally {
        _cleanupLocalFiles(faceImages);
    }
};

const _validateNoDuplicateImages = (faceImages, isExternal) => {
    const hashToKeys = new Map();

    for (const [key, image] of Object.entries(faceImages)) {
        const hash = require('crypto').createHash('sha256').update(image.buffer).digest('hex');
        const duplicateKeys = hashToKeys.get(hash) || [];
        duplicateKeys.push(key);
        hashToKeys.set(hash, duplicateKeys);
    }

    for (const duplicateFields of hashToKeys.values()) {
        if (duplicateFields.length < 2) continue;

        const [firstField] = duplicateFields;
        const duplicateField = duplicateFields[duplicateFields.length - 1];
        const duplicateImage = faceImages[duplicateField];

        throw AppError.badRequest('Duplicate images are not allowed.');
    }
};

const _mapFaceFiles = (files = {}) => {
    const requiredKeys = ['front', 'left', 'right'];
    const mapped = {};

    for (const key of requiredKeys) {
        if (!files[key]?.path) {
            throw AppError.badRequest(`${key} image is required`);
        }

        mapped[key] = {
            key,
            originalname: files[key].originalname,
            mimetype: files[key].mimetype,
            path: files[key].path,
            buffer: fs.readFileSync(files[key].path)
        };
    }

    return mapped;
};

const _uploadFaceImages = async (faceImages, folder) => {
    const uploadedImages = {};

    for (const [key, image] of Object.entries(faceImages)) {
        const gcsResult = await GCSUploader.uploadToGCS(image.path, `${folder}/${key.toUpperCase()}`);
        if (!gcsResult?.gcsPath) {
            throw AppError.internal(`GCS upload failed for ${key} image`);
        }

        uploadedImages[key] = {
            gcsPath: gcsResult.gcsPath,
            publicUrl: gcsResult.publicUrl
        };
    }

    return uploadedImages;
};

const _validateFaceDetections = async (faceImages) => {
    for (const image of Object.values(faceImages)) {
        const detection = await pythonFaceService.detectFace(image.buffer, image.originalname, image.mimetype);
        if (!detection.faceDetected) {
            throw AppError.badRequest(detection.message || `No face detected in the ${image.key} image.`);
        }
    }
};

const _formatDuplicateLabel = (code, rawName, fallbackId) => {
    let cleanName = String(rawName || '').trim();
    const cleanCode = String(code || '').trim();
    if (cleanCode && cleanName) {
        cleanName = cleanName.replace(new RegExp(`\\s*[~\\-]\\s*${cleanCode}\\b`, 'gi'), '').trim();
        return `${cleanCode} - ${cleanName}`;
    }
    return cleanName || cleanCode || fallbackId;
};

const _getDuplicateInfo = async (entityId, entityType, clientId) => {
    try {
        const log = await prisma.MST_FACE_Log.findFirst({
            where: { entityId, entityType, clientId, action: { in: ['REGISTER', 'RE_REGISTER'] }, status: 'SUCCESS' },
            orderBy: { createdAt: 'desc' },
            select: { name: true, code: true, registeredUrl: true }
        });
        if (log?.code || log?.name) {
            const label = _formatDuplicateLabel(log.code, log.name, entityId);
            return {
                label,
                name: log.name,
                code: log.code,
                registeredUrl: log.registeredUrl || null
            };
        }

        if (entityType === 'EMPLOYEE') {
            const emp = await prisma.MST_ADM_Employee.findFirst({
                where: { id: entityId, clientId },
                select: { employeeCode: true, fullName: true, nameCode: true }
            });
            if (emp) {
                const code = emp.employeeCode || emp.nameCode || '';
                const name = emp.fullName || '';
                const label = _formatDuplicateLabel(code, name, entityId);
                return {
                    label,
                    name,
                    code,
                    registeredUrl: null
                };
            }
        } else {
            const tableMap = {
                'DRIVER': 'MST_FLT_Driver',
                'VENDOR': 'MST_ACT_Vendor',
            };
            const table = tableMap[entityType];
            if (table) {
                const entity = await prisma[table].findFirst({
                    where: { id: entityId, clientId },
                    select: { nameCode: true, name: true, code: true }
                });
                if (entity) {
                    const code = entity.code || entity.nameCode || '';
                    const name = entity.name || '';
                    const label = _formatDuplicateLabel(code, name, entityId);
                    return {
                        label,
                        name,
                        code,
                        registeredUrl: null
                    };
                }
            }
        }
    } catch (e) {
        // Best effort enrichment only.
    }
    return { label: entityId, name: null, code: entityId, registeredUrl: null };
};

const _findDuplicate = async (embedding, entityType, clientId, excludeEntityId) => {
    const embeddingVector = `[${embedding.join(',')}]`;
    let results;

    if (excludeEntityId) {
        results = await prisma.$queryRaw`
            SELECT "entityId", embedding <=> ${embeddingVector}::vector AS distance
            FROM "public"."MST_FACE_Embedding"
            WHERE "clientId" = ${clientId}
              AND "entityType" = ${entityType}::text::"ENTITY_TYPE"
              AND "isActive" = true
              AND "entityId" != ${excludeEntityId}
            ORDER BY distance ASC LIMIT 1
        `;
    } else {
        results = await prisma.$queryRaw`
            SELECT "entityId", embedding <=> ${embeddingVector}::vector AS distance
            FROM "public"."MST_FACE_Embedding"
            WHERE "clientId" = ${clientId}
              AND "entityType" = ${entityType}::text::"ENTITY_TYPE"
              AND "isActive" = true
            ORDER BY distance ASC LIMIT 1
        `;
    }

    if (!results?.length) return null;
    const distance = parseFloat(results[0].distance);
    return distance < DUPLICATE_BLOCK_THRESHOLD ? { entityId: results[0].entityId, distance } : null;
};

const _getEntity = async (entityId, entityType, clientId) => {
    const tableMap = {
        'DRIVER': 'MST_FLT_Driver',
        'VENDOR': 'MST_ACT_Vendor',
        'EMPLOYEE': 'MST_ADM_Employee'
    };
    const table = tableMap[entityType];
    if (!table) throw AppError.badRequest(`Invalid entityType: ${entityType}`);
    return prisma[table].findFirst({ where: { id: entityId, clientId } });
};

const _updateEntityPhotoTx = async (tx, entityId, entityType, clientId, gcsPath) => {
    try {
        const tableMap = {
            'DRIVER': 'MST_FLT_Driver',
            'VENDOR': 'MST_ACT_Vendor',
            'EMPLOYEE': 'MST_ADM_Employee'
        };
        const table = tableMap[entityType];
        if (!table) return;
        await tx[table].updateMany({
            where: { id: entityId, clientId },
            data: { photoUrl: gcsPath, faceRegistered: true }
        });
    } catch (e) {
        logger.error(`photo update error: ${e.message}`);
        throw e;
    }
};

const _cleanupLocalFiles = (files = {}) => {
    for (const file of Object.values(files)) {
        try {
            if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
        } catch (e) {
            logger.error(`File cleanup error: ${e.message}`);
        }
    }
};

const _cleanupLocalFile = (filePath) => {
    _cleanupLocalFiles({ single: { path: filePath } });
};

const _log = async (data) => {
    try {
        await prisma.MST_FACE_Log.create({ data });
    } catch (e) {
        logger.error(`Face log error: ${e.message}`);
    }
};

module.exports = faceService;
