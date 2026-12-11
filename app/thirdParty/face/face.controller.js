const router = require('express').Router();
const { requestHandler, sendErrorResponse } = require('../../shared/http/reqHandler');
const authService = require('../../auth/auth.service');
const faceService = require('./face.service');
const { uploadImage } = require('../../shared/files/multerUploader');
const AppError = require('../../shared/errors/AppError');
const apiAssignmentRepository = require('../ai/ai.repository');

router.all('*', authService.validate);

const isSuperAdmin = (user) => user?.role === 'Super Admin' || user?.isSuperAdmin === true;

const createFaceAccessMiddleware = ({ handlerKey, routePath }) => async (req, res, next) => {
    try {
        if (isSuperAdmin(req.user)) {
            return next();
        }

        const assignment = await apiAssignmentRepository.findActiveAssignmentByApiAccess({
            clientId: req.user?.clientId,
            handlerKey,
            routePaths: [routePath, `/face${routePath}`],
        });

        if (!assignment) {
            return sendErrorResponse(req, res, AppError.forbidden('Access denied.'));
        }

        req.faceAssignment = assignment;
        return next();
    } catch (error) {
        return sendErrorResponse(req, res, error);
    }
};

// =============================================================================
// SWAGGER DOCUMENTATION
// =============================================================================

/**
 * @swagger
 * tags:
 *   name: Face Recognition
 *   description: Face registration and verification APIs
 */

/**
 * @swagger
 * components:
 *   schemas:
 *
 *     FaceRequest:
 *       type: object
 *       required:
 *         - entityId
 *         - entityType
 *         - name
 *         - code
 *         - front
 *         - left
 *         - right
 *       properties:
 *         entityId:
 *           type: string
 *           description: Internal UUID or external system ID
 *           example: "550e8400-e29b-41d4-a716-446655440000"
 *         entityType:
 *           type: string
 *           enum: [DRIVER, VENDOR, EMPLOYEE]
 *           example: "DRIVER"
 *         name:
 *           type: string
 *           description: Entity display name
 *           example: "Raju Kumar"
 *         code:
 *           type: string
 *           description: Entity code (DRV-001 etc)
 *           example: "DRV-2024-001"
 *         isExternal:
 *           type: boolean
 *           default: false
 *           description: |
 *             true  → Third-party call, no master data operations (no entity check, no photoUrl update)
 *             false → Internal call, entity exist check + photoUrl + faceRegistered update
 *           example: false
 *         front:
 *           type: string
 *           format: binary
 *           description: Front face image (JPEG/PNG/WEBP, max 5MB)
 *         left:
 *           type: string
 *           format: binary
 *           description: Left face image (JPEG/PNG/WEBP, max 5MB)
 *         right:
 *           type: string
 *           format: binary
 *           description: Right face image (JPEG/PNG/WEBP, max 5MB)
 *
 *     FaceVerifyRequest:
 *       type: object
 *       required:
 *         - entityType
 *         - file
 *       properties:
 *         entityType:
 *           type: string
 *           enum: [DRIVER, VENDOR, EMPLOYEE]
 *           example: "DRIVER"
 *         oneToOne:
 *           type: boolean
 *           default: true
 *           description: |
 *             true (default) → 1:1 match: verify only against the face registered for the given entityCode.
 *             false → 1:N match: verify against ALL active faces of the given entityType.
 *             When true (default), entityCode is required.
 *         entityCode:
 *           type: string
 *           description: Required for 1:1 verification (default). The entity code whose registered face to match against.
 *           example: "DRV-2024-001"
 *         file:
 *           type: string
 *           format: binary
 *           description: Face image for verification (JPEG/PNG/WEBP, max 5MB)
 *
 *     FaceGroupVerifyRequest:
 *       type: object
 *       required:
 *         - entityType
 *         - file
 *       properties:
 *         entityType:
 *           type: string
 *           enum: [DRIVER, VENDOR, EMPLOYEE]
 *           example: "DRIVER"
 *         file:
 *           type: string
 *           format: binary
 *           description: Group face image for verification (JPEG/PNG/WEBP, max 5MB)
 *
 *     FaceRegisterResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         data:
 *           type: object
 *           properties:
 *             message:
 *               type: string
 *               example: Face registered successfully
 *             data:
 *               type: object
 *               properties:
 *                 entityId:    { type: string }
 *                 entityType:  { type: string }
 *                 name:        { type: string }
 *                 code:        { type: string }
 *                 imageUrl:    { type: string, description: GCS public URL }
 *                 imageUrls:
 *                   type: object
 *                   properties:
 *                     front: { type: string }
 *                     left:  { type: string }
 *                     right: { type: string }
 *                 registeredAt: { type: string, format: date-time }
 *
 *     FaceVerifyResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         data:
 *           type: object
 *           properties:
 *             message:
 *               type: string
 *               example: "Face verified successfully (92.5% match)"
 *             data:
 *               type: object
 *               properties:
 *                 isMatch:            { type: boolean }
 *                 confidence:         { type: number, description: "0-100 percentage" }
 *                 entityId:           { type: string, nullable: true }
 *                 entityType:         { type: string }
 *                 name:               { type: string, nullable: true }
 *                 code:               { type: string, nullable: true }
 *                 verifyImageUrl:
 *                   type: string
 *                   description: Stored GCS path of today's verify image (always saved)
 *                 verifySignedUrl:
 *                   type: string
 *                   nullable: true
 *                   description: Temporary GCS Signed URL of today's verify image
 *                 registeredImageUrl:
 *                   type: string
 *                   nullable: true
 *                   description: Stored GCS path of original registered image (null if no match)
 *                 registeredSignedUrl:
 *                   type: string
 *                   nullable: true
 *                   description: Temporary GCS Signed URL of original registered image (null if no match)
 *                 verifiedAt: { type: string, format: date-time }
 *                 matchedWith:
 *                   type: object
 *                   nullable: true
 *                   description: If 1:1 verification fails against entityCode, but matches another registered entity of the same entityType
 *                   properties:
 *                     entityId:            { type: string }
 *                     entityType:          { type: string }
 *                     name:                { type: string, nullable: true }
 *                     code:                { type: string, nullable: true }
 *                     confidence:          { type: number, description: "0-100 percentage" }
 *                     registeredImageUrl:  { type: string, nullable: true, description: Stored GCS path of registered image }
 *                     registeredSignedUrl: { type: string, nullable: true, description: Temporary GCS Signed URL of registered image }
 *
 *     FaceGroupVerifyResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         data:
 *           type: object
 *           properties:
 *             message:
 *               type: string
 *               example: "Group face verification completed: 2 matched"
 *             data:
 *               type: object
 *               properties:
 *                 totalFacesDetected: { type: integer, example: 4 }
 *                 matchedCount:       { type: integer, example: 2 }
 *                 verifyImageUrl:     { type: string, description: Stored GCS path of today's group verify image }
 *                 verifySignedUrl:    { type: string, nullable: true, description: Temporary GCS Signed URL of group verify image }
 *                 matches:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       entityType:          { type: string, example: "DRIVER" }
 *                       entityId:            { type: string, example: "550e8400-e29b-41d4-a716-446655440000" }
 *                       name:                { type: string, example: "Raju Kumar" }
 *                       code:                { type: string, example: "DRV-2024-001" }
 *                       confidence:          { type: number, description: "0-100 percentage", example: 92.5 }
 *                       registeredImageUrl:  { type: string, nullable: true, description: Stored GCS path of original registered image }
 *                       registeredSignedUrl: { type: string, nullable: true, description: Temporary GCS Signed URL of original registered image }
 *                 verifiedAt: { type: string, format: date-time }
 *
 *     FaceStatusResponse:
 *       type: object
 *       properties:
 *         status:   { type: string, example: success }
 *         data:
 *           type: object
 *           properties:
 *             isRegistered:  { type: boolean }
 *             registeredAt:  { type: string, format: date-time, nullable: true }
 */

/**
 * @swagger
 * /face/register:
 *   post:
 *     summary: Register face
 *     description: |
 *       **Flow:**
 *       1. Face detect (no face / multiple faces → 400)
 *       2. `isExternal=false` → entity exist check in master table
 *       3. Already registered check → 400 if exists (use re-register)
 *       4. GCS upload
 *       5. Python embedding generate
 *       6. Duplicate check via pgvector HNSW (50%+ match → block)
 *       7. Embedding save
 *       8. `isExternal=false` → photoUrl + faceRegistered update in master table
 *
 *       **isExternal flag:**
 *       - `false` (default) → Internal: full master data operations
 *       - `true` → Third-party: skip all master data operations
 *     tags: [Face Recognition]
 *     security:
 *       - TokenAuth: []
 *         RoleHeader: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/FaceRequest'
 *     responses:
 *       200:
 *         description: Face registered
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FaceRegisterResponse'
 *       400:
 *         description: No face / already registered / duplicate face
 *       404:
 *         description: Entity not found (internal only)
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /face/verify:
 *   post:
 *     summary: Verify face
 *     description: |
 *       **Two modes:**
 *
 *       **1:N mode (default, oneToOne=false):**
 *       1. Face detect
 *       2. Check active registrations for the given `entityType`
 *       3. Verify image → GCS upload (always saved)
 *       4. Python embedding
 *       5. pgvector cosine match against ALL active faces of that type
 *       6. Return best match or no-match
 *
 *       **1:1 mode (oneToOne=true):**
 *       1. `entityType` + `entityCode` are **required**
 *       2. Look up face registration by `entityCode` — if not found → 400 `Face not registered, please register first`
 *       3. Verify image → GCS upload
 *       4. Python embedding
 *       5. pgvector cosine match **only** against that specific entity
 *       6. Return match/no-match
 *
 *       **Response:**
 *       - `verifyImageUrl` → today's image (always present)
 *       - `registeredImageUrl` → original registered image (`null` if no match)
 *
 *       **Note:** isExternal has no effect on verify
 *     tags: [Face Recognition]
 *     security:
 *       - TokenAuth: []
 *         RoleHeader: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/FaceVerifyRequest'
 *     responses:
 *       200:
 *         description: Verification result (isMatch true/false)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FaceVerifyResponse'
 *       400:
 *         description: No face detected
 *       404:
 *         description: No face registered for this entity type
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /face/verify-group-face:
 *   post:
 *     summary: Verify group faces against registered embeddings
 *     description: |
 *       **Flow:**
 *       1. Upload group face photo
 *       2. Python AI service detects all faces in the photo and returns embedding vectors
 *       3. Node backend matches each vector against active `MST_FACE_Embedding` records of specified `entityType`
 *       4. Returns list of matched entities (`entityType`, `entityId`, `name`, `code`, `confidence`, `registeredImageUrl`).
 *       5. Unmatched faces are omitted from the matches list.
 *     tags: [Face Recognition]
 *     security:
 *       - TokenAuth: []
 *         RoleHeader: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/FaceGroupVerifyRequest'
 *     responses:
 *       200:
 *         description: Verification result with array of matched entities
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FaceGroupVerifyResponse'
 *       400:
 *         description: Invalid input or missing image
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /face/re-register:
 *   post:
 *     summary: Update/replace registered face
 *     description: |
 *       **Flow:**
 *       1. Face detect
 *       2. `isExternal=false` → entity exist check
 *       3. GCS upload (new image)
 *       4. Python embedding
 *       5. Duplicate check excluding self (50%+ match with others → block)
 *       6. Old embedding deactivate → new embedding insert
 *       7. `isExternal=false` → photoUrl + faceRegistered update
 *     tags: [Face Recognition]
 *     security:
 *       - TokenAuth: []
 *         RoleHeader: []
 *         CompanyHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/FaceRequest'
 *     responses:
 *       200:
 *         description: Face re-registered
 *       400:
 *         description: No face / duplicate with other entity
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /face/status/{entityType}/{entityId}:
 *   get:
 *     summary: Check if face is registered for entity
 *     tags: [Face Recognition]
 *     security:
 *       - TokenAuth: []
 *         RoleHeader: []
 *         CompanyHeader: []
 *     parameters:
 *       - name: entityType
 *         in: path
 *         required: true
 *         schema: { type: string, enum: [DRIVER, VENDOR, EMPLOYEE] }
 *         example: DRIVER
 *       - name: entityId
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Registration status
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FaceStatusResponse'
 *       401:
 *         description: Unauthorized
 */

// =============================================================================
// ROUTES / APIS
// =============================================================================

router.post(
    '/register',
    createFaceAccessMiddleware({ handlerKey: 'face.register', routePath: '/register' }),
    uploadImage.fields([
        { name: 'front', maxCount: 1 },
        { name: 'left', maxCount: 1 },
        { name: 'right', maxCount: 1 }
    ]),
    requestHandler(async (req) => {
        const files = _extractFaceImages(req.files);
        _validateMultiImageRequest(req.body, files);
        return faceService.registerFace(req.body, files, req);
    })
);

router.post(
    '/verify',
    createFaceAccessMiddleware({ handlerKey: 'face.verify', routePath: '/verify' }),
    uploadImage.single('file'),
    requestHandler(async (req) => {
        _validateVerifyRequest(req.body, req.file);
        return faceService.verifyFace(req.body, req.file, req);
    })
);

router.post(
    '/verify-group-face',
    createFaceAccessMiddleware({ handlerKey: 'face.verifyGroupFace', routePath: '/verify-group-face' }),
    uploadImage.single('file'),
    requestHandler(async (req) => {
        _validateVerifyGroupRequest(req.body, req.file);
        return faceService.verifyGroupFace(req.body, req.file, req);
    })
);

router.post(
    '/re-register',
    createFaceAccessMiddleware({ handlerKey: 'face.re.register', routePath: '/re-register' }),
    uploadImage.fields([
        { name: 'front', maxCount: 1 },
        { name: 'left', maxCount: 1 },
        { name: 'right', maxCount: 1 }
    ]),
    requestHandler(async (req) => {
        const files = _extractFaceImages(req.files);
        _validateMultiImageRequest(req.body, files);
        return faceService.reRegisterFace(req.body, files, req);
    })
);

router.get('/status/:entityType/:entityId', requestHandler(async (req) => {
    const { entityType, entityId } = req.params;
    const clientId = req.user.clientId;
    const prisma   = require('../../shared/prisma/prisma');

    const record = await prisma.MST_FACE_Embedding.findFirst({
        where: { entityId, entityType, clientId, isActive: true },
        select: { id: true, createdAt: true }
    });

    return {
        message: record ? 'Face is registered for this entity' : 'No face registered for this entity',
    };
}));

// =============================================================================
// VALIDATION & HELPERS
// =============================================================================

const VALID_ENTITY_TYPES = ['DRIVER', 'VENDOR', 'EMPLOYEE'];

const _validateRequest = (body, file) => {
    const { entityId, entityType, name, code } = body;

    if (!entityId)   throw AppError.badRequest('entityId is required');
    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!name)       throw AppError.badRequest('name is required');
    if (!code)       throw AppError.badRequest('code is required');
    if (!file)       throw AppError.badRequest('Image file is required');

    if (!VALID_ENTITY_TYPES.includes(entityType)) {
        throw AppError.badRequest(`entityType must be one of: ${VALID_ENTITY_TYPES.join(', ')}`);
    }

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.mimetype)) {
        throw AppError.badRequest('Only JPEG, PNG, WEBP images are allowed');
    }
};

const _trimString = (value) => (typeof value === 'string' ? value.trim() : value);

const _validateVerifyRequest = (body, file) => {
    body.entityType = _trimString(body.entityType);
    if (body.entityCode !== undefined) body.entityCode = _trimString(body.entityCode);
    if (body.code !== undefined) body.code = _trimString(body.code);
    if (body.Code !== undefined) body.Code = _trimString(body.Code);

    const { entityType } = body;
    const entityCode = body.entityCode || body.code || body.Code;
    const oneToOne = body.oneToOne !== false && body.oneToOne !== 'false';

    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!file) throw AppError.badRequest('Image file is required');

    if (oneToOne) {
        if (!entityCode) throw AppError.badRequest('entityCode (or code) is required for 1:1 verification');
    }

    if (!VALID_ENTITY_TYPES.includes(entityType)) {
        throw AppError.badRequest(`entityType must be one of: ${VALID_ENTITY_TYPES.join(', ')}`);
    }

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.mimetype)) {
        throw AppError.badRequest('Only JPEG, PNG, WEBP images are allowed');
    }
};

const _validateVerifyGroupRequest = (body, file) => {
    const { entityType } = body;

    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!file) throw AppError.badRequest('Image file is required');

    if (!VALID_ENTITY_TYPES.includes(entityType)) {
        throw AppError.badRequest(`entityType must be one of: ${VALID_ENTITY_TYPES.join(', ')}`);
    }

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.mimetype)) {
        throw AppError.badRequest('Only JPEG, PNG, WEBP images are allowed');
    }
};

const _extractFaceImages = (files = {}) => ({
    front: files.front?.[0] || null,
    left: files.left?.[0] || null,
    right: files.right?.[0] || null
});

const _validateMultiImageRequest = (body, files) => {
    const { entityId, entityType, name, code } = body;
    const { front, left, right } = files;

    if (!entityId)   throw AppError.badRequest('entityId is required');
    if (!entityType) throw AppError.badRequest('entityType is required');
    if (!name)       throw AppError.badRequest('name is required');
    if (!code)       throw AppError.badRequest('code is required');
    if (!front)      throw AppError.badRequest('front image is required');
    if (!left)       throw AppError.badRequest('left image is required');
    if (!right)      throw AppError.badRequest('right image is required');

    if (!VALID_ENTITY_TYPES.includes(entityType)) {
        throw AppError.badRequest(`entityType must be one of: ${VALID_ENTITY_TYPES.join(', ')}`);
    }

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    for (const [key, file] of Object.entries({ front, left, right })) {
        if (!allowedMimes.includes(file.mimetype)) {
            throw AppError.badRequest(`Only JPEG, PNG, WEBP images are allowed for ${key}`);
        }
    }
};

module.exports = router;
