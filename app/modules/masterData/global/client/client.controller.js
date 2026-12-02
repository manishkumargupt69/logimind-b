const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require('../../../../auth/auth.service');
const AppError = require('../../../../shared/errors/AppError');
const clientService = require('./client.service');
const prisma = require('../../../../shared/prisma/prisma');
const GCSUploader = require('../../../../shared/files/GCSUploader');
const { uploadImage } = require('../../../../shared/files/multerUploader');

const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({table:'MST_GBL_Client'})

/**
 * @swagger
 * components:
 *   schemas:
 *     Client:
 *       type: object
 *       required:
 *         - name
 *         - mobile
 *         - email
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *         mobile:
 *           type: string
 *         email:
 *           type: string
 *         logo:
 *           type: string
 *           nullable: true
 *         active:
 *           type: boolean
 *           default: true
 *         cityId:
 *           type: integer
 *           nullable: true
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         name: ABC Pvt Ltd
 *         mobile: "9876543210"
 *         email: abc@example.com
 *         logo: logo.png
 *         active: true
 *         cityId: 5
 *         createdBy: Admin
 *         createdAt: "2025-04-17T10:30:00"
 *         updateBy: Admin
 *         updateAt: "2025-04-17T12:45:00"
 *
 *     ClientCreate:
 *       type: object
 *       required:
 *         - name
 *         - mobile
 *         - email
 *         - components
 *       properties:
 *         name:
 *           type: string
 *         mobile:
 *           type: string
 *         email:
 *           type: string
 *         components:
 *           type: array
 *           items:
 *             type: object
 *             required: [componentId, actions]
 *             properties:
 *               componentId:
 *                 type: string
 *               actions:
 *                 type: array
 *                 items:
 *                   type: string
 *       example:
 *         name: ABC Pvt Ltd
 *         mobile: "9876543210"
 *         email: abc@example.com
 *         components:
 *           - componentId: "component-id"
 *             actions: ["VIEW", "ADD"]
 *
 *     ClientUpdate:
 *       type: object
 *       required:
 *         - name
 *         - mobile
 *         - email
 *       properties:
 *         name:
 *           type: string
 *         mobile:
 *           type: string
 *         email:
 *           type: string
 *         components:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               componentId:
 *                 type: string
 *               actions:
 *                 type: array
 *                 items:
 *                   type: string
 *       example:
 *         name: XYZ Pvt Ltd
 *         mobile: "9876543211"
 *         email: xyz@example.com
 *         components:
 *           - componentId: "component-id"
 *             actions: ["VIEW"]
 *
 *     ClientActiveInactiveRequest:
 *       type: object
 *       required:
 *         - isActive
 *       properties:
 *         isActive:
 *           type: boolean
 *           description: true to activate the client, false to deactivate it.
 *         reason:
 *           type: string
 *           nullable: true
 *           description: Optional reason for the status change.
 *         remark:
 *           type: string
 *           nullable: true
 *           description: Optional remark for audit history.
 *       example:
 *         isActive: false
 *         reason: "Commercial hold"
 *         remark: "Temporarily disabled by Super Admin"
 *
 *     ClientActiveInactiveHistorySearch:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *         limit:
 *           type: integer
 *           example: 50
 */

/**
 * @swagger
 * tags:
 *   - name: Client
 *     description: Client management operations
 */

/**
 * @swagger
 * paths:
 *   /client/search-client:
 *     post:
 *       summary: Get all clients
 *       tags: [Client]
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of clients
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
 *                       $ref: '#/components/schemas/Client'
 *         401:
 *           description: Unauthorized
 *
 *   /client/details-client/{id}:
 *     post:
 *       summary: Get client by ID
 *       tags: [Client]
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
 *           description: Client ID
 *       responses:
 *         200:
 *           description: Client details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Client'
 *         401:
 *           description: Unauthorized
 *
 *   /client/update-client/{id}:
 *     put:
 *       summary: Update client by ID
 *       tags: [Client]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Client ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ClientUpdate'
 *       responses:
 *         200:
 *           description: Client updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Client'
 *         401:
 *           description: Unauthorized
 *
 *   /client/add-Client:
 *     post:
 *       summary: Add a new client
 *       tags: [Client]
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
 *               $ref: '#/components/schemas/ClientCreate'
 *       responses:
 *         201:
 *           description: Client created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/Client'
 *         401:
 *           description: Unauthorized
 *
 *   /client/active-inactive-client/{id}:
 *     put:
 *       summary: Activate or deactivate a client
 *       tags: [Client]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Client UUID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ClientActiveInactiveRequest'
 *       responses:
 *         200:
 *           description: Client active status updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Client deactivated successfully
 *                   data:
 *                     $ref: '#/components/schemas/Client'
 *         400:
 *           description: Invalid request body
 *         401:
 *           description: Unauthorized
 *         403:
 *           description: Forbidden
 *         404:
 *           description: Client not found
 *
 *   /client/active-inactive-history/{id}:
 *     post:
 *       summary: Get client active/inactive history
 *       tags: [Client]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Client UUID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ClientActiveInactiveHistorySearch'
 *       responses:
 *         200:
 *           description: Client active/inactive history loaded successfully
 *         401:
 *           description: Unauthorized
 *         403:
 *           description: Forbidden
 *         404:
 *           description: Client not found
 */

/**
 * @swagger
 * /client/upload-logo/{id}:
 *   put:
 *     summary: Upload client logo
 *     tags: [Client]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Logo uploaded successfully
 */

/**
 * @swagger
 * /client/logo-signed-url:
 *   get:
 *     summary: Get signed URL for client logo
 *     tags: [Client]
 *     parameters:
 *       - in: query
 *         name: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Signed URL generated
 */

router.all('*',authService.validate);

router.post('/search-client', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }

    const result = await fetchAllData(req);
    const clients = result?.data?.data || [];

    if (!clients.length) {
        return result;
    }

    const clientIds = [...new Set(clients.map((item) => item.clientId).filter((item) => item !== undefined && item !== null))];
    const clientAdminRoles = await prisma.MST_GBL_Role.findMany({
        where: {
            clientId: { in: clientIds },
            roleName: 'Client Admin',
        },
        select: {
            id: true,
            clientId: true,
            createdAt: true,
        },
        orderBy: {
            createdAt: 'asc',
        },
    });

    const roleIdByClientId = new Map();
    for (const item of clientAdminRoles) {
        if (!roleIdByClientId.has(item.clientId)) {
            roleIdByClientId.set(item.clientId, item.id);
        }
    }

    result.data.data = clients.map((item) => ({
        ...item,
        clientAdminRoleId: roleIdByClientId.get(item.clientId) || null,
    }));

    return result;
}));

router.post('/details-client/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.put('/update-client/:id', requestHandler(async (req) => {
    req.body.updatedById = req.user.id;
    return await clientService.updateClient(req.params.id, req.body, req.user);
}));

router.put('/active-inactive-client/:id', requestHandler(async (req) => {
    const { isActive, reason, remark } = req.body || {};

    if (typeof isActive !== 'boolean') {
        throw AppError.badRequest('isActive must be a boolean');
    }

    if (reason !== undefined && reason !== null && typeof reason !== 'string') {
        throw AppError.badRequest('reason must be a string');
    }

    if (remark !== undefined && remark !== null && typeof remark !== 'string') {
        throw AppError.badRequest('remark must be a string');
    }

    const updatedClient = await clientService.setClientActiveStatus(req.params.id, isActive, req.user, {
        reason,
        remark,
    });

    return {
        message: `Client ${isActive ? 'activated' : 'deactivated'} successfully`,
        data: updatedClient,
    };
}));

router.post('/active-inactive-history/:id', requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        throw AppError.forbidden("You don't have permission to view client active status history.");
    }

    return clientService.getClientActiveInactiveHistory(req.params.id, req.body || {});
}));

router.post('/add-Client', requestHandler(
    async (req) => {

        let {body} = req;
        body.createdById = req.user.id;

        if(req.user.role !== "Super Admin"){
            throw AppError.forbidden("You don't have permission to perform this action.");
        }
        if (!body.name || !body.email || !body.mobile) {
            throw AppError.badRequest("Name, email and mobile are required");
        }
        if (!body.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
            throw AppError.badRequest("Invalid email format");
        }
        return await clientService.addClient(body);
    }
));

router.put('/upload-logo/:id', uploadImage.single('file'), requestHandler(async (req) => {
    const client = await prisma.MST_GBL_Client.findUnique({
        where: { id: req.params.id },
        select: { id: true, logo: true },
    });

    if (!client) throw AppError.notFound('Client not found');

    const file = req.file;
    if (!file) throw AppError.badRequest('No file uploaded');

    const folder = `clients/${req.params.id}/logo`;
    const { gcsPath, signedUrl, publicUrl } = await GCSUploader.uploadToGCS(file.path, folder);

    if (!gcsPath || !publicUrl) throw AppError.internal('Failed to upload logo to GCS');

    await prisma.MST_GBL_Client.update({
        where: { id: req.params.id },
        data: { logo: gcsPath, updateBy: req.user.id, updateAt: new Date() },
    });

    return {
        message: 'Logo uploaded successfully',
        data: { gcsPath, signedUrl, publicUrl },
    };
}));

router.get('/logo-signed-url', requestHandler(async (req) => {
    const filePath = req.query.path;
    if (!filePath || filePath === 'null' || filePath === 'undefined') {
        throw AppError.badRequest('Missing file path');
    }

    const url = await GCSUploader.generateSignedUrl(filePath);
    return { data: { signedUrl: url } };
}));

module.exports = router;



