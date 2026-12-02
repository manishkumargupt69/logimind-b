const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const vendorTeamService = require("./vendorTeam.service");
const AppError = require("../../../../shared/errors/AppError");

const {fetchAllData,fetchById,deleteData} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ACT_Vendor_Team' })


/**
 * @swagger
 * components:
 *   schemas:
 *     VendorTeam:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         teamMember:
 *           type: string
 *           description: Auto-generated team member code
 *         nameCode:
 *           type: string
 *           nullable: true
 *           description: Synced display value generated from name and team member code
 *         vendorId:
 *           type: string
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         designation:
 *           type: string
 *         isActive:
 *           type: boolean
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdById:
 *           type: string
 *         createdByRole:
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
 *         id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         teamMember: "TM001"
 *         nameCode: "John Doe (TM001)"
 *         vendorId: "52f9170e-f86f-4762-a717-19138b682f9d"
 *         firstName: "John"
 *         lastName: "Doe"
 *         email: "john.doe@example.com"
 *         mobile: "9876543210"
 *         designation: "Manager"
 *         isActive: true
 *
 *     VendorTeamCreate:
 *       type: object
 *       required:
 *         - vendorId
 *         - firstName
 *         - mobile
 *       properties:
 *         vendorId:
 *           type: string
 *         nameCode:
 *           type: string
 *           nullable: true
 *           description: Optional input. The service syncs this from firstName, lastName, and teamMember.
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         designation:
 *           type: string
 *       example:
 *         vendorId: "52f9170e-f86f-4762-a717-19138b682f9d"
 *         nameCode: "John Doe (TM001)"
 *         firstName: "John"
 *         lastName: "Doe"
 *         email: "john.doe@example.com"
 *         mobile: "9876543210"
 *         designation: "Manager"
 *
 *     VendorTeamUpdate:
 *       type: object
 *       properties:
 *         firstName:
 *           type: string
 *         nameCode:
 *           type: string
 *           nullable: true
 *           description: Optional input. The service syncs this from firstName, lastName, and teamMember.
 *         lastName:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         designation:
 *           type: string
 *       example:
 *         firstName: "John"
 *         nameCode: "John Smith (TM001)"
 *         lastName: "Smith"
 *         email: "john.smith@example.com"
 *         mobile: "9876543210"
 *         designation: "Senior Manager"
 */

/**
 * @swagger
 * tags:
 *   name: VendorTeam
 *   description: Vendor team member management
 */

/**
 * @swagger
 * paths:
 *   /vendorTeam/search-vendorTeam:
 *     post:
 *       summary: Get all vendor team members
 *       tags: [VendorTeam]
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
 *                   additionalProperties: true
 *                   example:
 *                     firstName: "John"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     vendorId: "52f9170e-f86f-4762-a717-19138b682f9d"
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     documents: true
 *                     vendor: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     firstName: true
 *                     vendorId: true
 *       responses:
 *         200:
 *           description: List of vendor team members
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/VendorTeam'
 *                       pagination:
 *                         type: object
 *                         properties:
 *                           total:
 *                             type: integer
 *                           page:
 *                             type: integer
 *                           limit:
 *                             type: integer
 *                           totalPages:
 *                             type: integer
 *         401:
 *           description: Unauthorized
 *
 *   /vendorTeam/details-vendorTeam/{id}:
 *     post:
 *       summary: Get vendor team member by ID
 *       tags: [VendorTeam]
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
 *       responses:
 *         200:
 *           description: Vendor team member details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VendorTeam'
 *         404:
 *           description: Vendor team member not found
 *         401:
 *           description: Unauthorized
 *
 *   /vendorTeam/add-vendorTeam:
 *     post:
 *       summary: Add a new vendor team member
 *       tags: [VendorTeam]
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
 *                 - data
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified VendorTeamCreate object
 *                   example: '{"vendorId":"52f9170e-f86f-4762-a717-19138b682f9d","firstName":"John","lastName":"Doe","mobile":"9876543210"}'
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of file metadata
 *                   example: '[{"documentNumber":"1","documentType":"ID","description":"Aadhar","uniqueId":"uid_001"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Document files to upload
 *       responses:
 *         201:
 *           description: Vendor team member created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Vendor team member created successfully
 *                   data:
 *                     $ref: '#/components/schemas/VendorTeam'
 *         401:
 *           description: Unauthorized
 *
 *   /vendorTeam/update-vendorTeam/{id}:
 *     put:
 *       summary: Update a vendor team member by ID
 *       tags: [VendorTeam]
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
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               required:
 *                 - data
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified VendorTeamUpdate object
 *                   example: '{"firstName":"John","lastName":"Smith","designation":"Senior Manager"}'
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of file metadata
 *                   example: '[{"documentNumber":"1","documentType":"ID","description":"PAN","uniqueId":"uid_002"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: New document files to upload
 *       responses:
 *         200:
 *           description: Vendor team member updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Vendor team member updated successfully
 *                   data:
 *                     $ref: '#/components/schemas/VendorTeam'
 *         404:
 *           description: Vendor team member not found
 *         401:
 *           description: Unauthorized
 *
 *   /vendorTeam/delete-vendorTeam/{id}:
 *     delete:
 *       summary: Delete vendor team member by ID (soft delete)
 *       tags: [VendorTeam]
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
 *       responses:
 *         200:
 *           description: Vendor team member deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Record deleted successfully
 *         404:
 *           description: Vendor team member not found
 *         401:
 *           description: Unauthorized
 */

const prisma = require("../../../../shared/prisma/prisma");

async function getEffectiveVendorId(user) {
    if (!user) return null;
    if (user.vendorId) return user.vendorId;

    if (Array.isArray(user.userVendor) && user.userVendor.length > 0) {
        const vId = user.userVendor[0]?.vendorId;
        if (vId) return vId;
    }

    if (user.vendorTeamId) {
        const team = await prisma.MST_ACT_Vendor_Team.findUnique({
            where: { id: user.vendorTeamId },
            select: { vendorId: true }
        });
        if (team?.vendorId) return team.vendorId;
    }

    if (user.id) {
        const dbUser = await prisma.MST_ADM_User.findUnique({
            where: { id: user.id },
            select: {
                vendorId: true,
                vendorTeam: { select: { vendorId: true } },
                userVendor: { select: { vendorId: true } }
            }
        });
        if (dbUser) {
            return dbUser.vendorId || dbUser.userVendor?.[0]?.vendorId || dbUser.vendorTeam?.vendorId || null;
        }
    }

    return null;
}

router.all('*', authService.validate);

router.post('/search-vendorTeam', async (req, res, next) => {
    try {
        req.body.clientId = req.user.clientId;
        const isAdmin = req.user?.isAdmin === true;
        if (!isAdmin) {
            const vendorId = await getEffectiveVendorId(req.user);
            if (vendorId) {
                if (!req.body.filters) req.body.filters = {};
                req.body.filters.vendorId = vendorId;
            }
        }
        return requestHandler(fetchAllData)(req, res, next);
    } catch (err) {
        next(err);
    }
});

const handleVendorTeamDetails = async (req) => {
    req.body.clientId = req.user.clientId;
    const isAdmin = req.user?.isAdmin === true;
    if (!isAdmin) {
        const vendorId = await getEffectiveVendorId(req.user);
        if (vendorId) {
            if (!req.body.filters) req.body.filters = {};
            req.body.filters.vendorId = vendorId;
        }
    }
    const result = await fetchById(req, req.params.id);
    const record = result?.data?.data;
    if (!isAdmin && record) {
        const vendorId = await getEffectiveVendorId(req.user);
        if (vendorId && record.vendorId && record.vendorId !== vendorId) {
            throw AppError.notFound("Vendor team member not found");
        }
    }
    return result;
};

router.post('/details-vendorTeam/:id', requestHandler(handleVendorTeamDetails));

router.post("/add-vendorTeam", uploadDocument.array("files"), requestHandler(async (req) => {
    const body = JSON.parse(req.body.data);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.headers['company'];
    if (req.user.vendorId && !body.vendorId) {
        body.vendorId = req.user.vendorId;
    }
    body.contextUser = req.user;

    return vendorTeamService.addVendorTeam(body, documents, files);
}));

router.put("/update-vendorTeam/:id", uploadDocument.array("files"), requestHandler(async (req) => {
    const { id } = req.params;
    const body = JSON.parse(req.body.data);
    const documents = await commonUtility.normalizeFilesMeta(req.body.filesMeta);
    const files = req.files || [];
    body.updateBy = req.user.name;
    body.updateAt = new Date();
    body.clientId = req.user.clientId;
    body.companyId = req.headers['company'];
    body.contextUser = req.user;

    return vendorTeamService.updateVendorTeam(body, id, documents, files);
}));

router.delete('/delete-vendorTeam/:id?',requestHandler(deleteData));

module.exports = router;
