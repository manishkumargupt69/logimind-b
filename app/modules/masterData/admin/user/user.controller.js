const router = require('express').Router();
const { requestHandler, ok } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const GCSUploader = require('../../../../shared/files/GCSUploader');
const {uploadImage} = require('../../../../shared/files/multerUploader');
const prisma = require('../../../../shared/prisma/prisma');
const userService = require('./user.service');
const commonUtils = require("../../../../shared/helpers/commonUtil");
const bcrypt = require('bcrypt');
const { compareSecret, hashSecret, validateMpinFormat } = require("../../../../shared/auth/authSecurity");
const logger = require('../../../../shared/logging/winstonLogger')('[UserController]');
const {
    validateAddUserPayload,
    validateSetMpinPayload,
    validateUpdateUserPayload,
    validateResetPasswordPayload,
    validateResetMpinPayload,
    validateUserActiveStatusPayload,
} = require("./user.validator");

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({table:'MST_ADM_User'})


/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *
 *     UserCompanyItem:
 *       type: object
 *       required:
 *         - companyId
 *       properties:
 *         companyId:
 *           type: string
 *           example: "C01"
 *         userBranch:
 *           type: array
 *           items:
 *             type: string
 *           example: ["B01", "B02"]
 *         defaultBranchId:
 *           type: string
 *           example: "B01"
 *         userRole:
 *           type: array
 *           items:
 *             type: string
 *           example: ["R01", "R02"]
 *         defaultRoleId:
 *           type: string
 *           example: "R01"
 *
 *     UserBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         userId:
 *           type: string
 *         userType:
 *           type: string
 *           enum: [EMPLOYEE, CUSTOMER, VENDOR, DRIVER, VENDORTEAM]
 *         vendorId:
 *           type: string
 *           nullable: true
 *         vendorTeamId:
 *           type: string
 *           nullable: true
 *         defaultRoleId:
 *           type: string
 *           example: "R01"
 *         defaultRoleName:
 *           type: string
 *           example: "Admin"
 *         defaultBranchId:
 *           type: string
 *           example: "B01"
 *         defaultBranchName:
 *           type: string
 *           example: "Delhi Branch"
 *         clientId:
 *           type: string
 *         allowedLogin:
 *           type: boolean
 *           default: false
 *           description: If true, automatically logs out oldest session when maximum active session limit is reached.
 *         userCompany:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/UserCompanyItem'
 *         userVendor:
 *           type: array
 *           items:
 *             type: string
 *           example: ["V01", "V02"]
 *         userCustomer:
 *           type: array
 *           items:
 *             type: string
 *           example: ["CU01", "CU02"]
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *       example:
 *         id: "b12f65f2-1234-4d92-a333-abc123456789"
 *         name: "User 1"
 *         email: "user@example.com"
 *         mobile: "9876543210"
 *         userId: "user.1"
 *         defaultRoleId: "R01"
 *         defaultRoleName: "Admin"
 *         clientId: "111"
 *         userCompany:
 *           - companyId: "C01"
 *             userBranch: ["B01", "B02"]
 *             defaultRoleId: "R01"
 *             defaultBranchId: "B01"
 *             userRole: ["R01", "R02"]
 *           - companyId: "C02"
 *             userBranch: ["B10"]
 *             userRole: ["R05"]
 *         userVendor: ["V01"]
 *         userCustomer: ["CU01", "CU02"]
 *         createdAt: "2023-01-01T00:00:00Z"
 *         updatedAt: "2023-01-02T00:00:00Z"
 *
 *     UserCreate:
 *       type: object
 *       required:
 *         - name
 *         - pwdHash
 *         - clientId
 *         - userCompany
 *       properties:
 *         name:
 *           type: string
 *         pwdHash:
 *           type: string
 *         clientId:
 *           type: string
 *         userCompany:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/UserCompanyItem'
 *         userVendor:
 *           type: array
 *           items:
 *             type: string
 *         userCustomer:
 *           type: array
 *           items:
 *             type: string
 *         userType:
 *           type: string
 *           enum: [EMPLOYEE, CUSTOMER, VENDOR, DRIVER, VENDORTEAM]
 *         vendorId:
 *           type: string
 *           description: Required when userType is VENDORTEAM.
 *         vendorTeamId:
 *           type: string
 *           description: Required when userType is VENDORTEAM and must belong to vendorId.
 *         allowedLogin:
 *           type: boolean
 *           default: false
 *           description: If true, automatically logs out oldest session when maximum active session limit is reached.
 *       example:
 *         name: "User 1"
 *         pwdHash: "123456"
 *         clientId: "111"
 *         userType: "VENDORTEAM"
 *         vendorId: "V01"
 *         vendorTeamId: "VT01"
 *         userCompany:
 *           - companyId: "C01"
 *             userBranch: ["B01", "B02"]
 *             defaultRoleId: "R01"
 *             defaultBranchId: "B01"
 *             userRole: ["R01", "R02"]
 *         userVendor: ["V01"]
 *         userCustomer: ["CU01"]
 *
 *     UserUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         userCompany:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/UserCompanyItem'
 *         userVendor:
 *           type: array
 *           items:
 *             type: string
 *         userCustomer:
 *           type: array
 *           items:
 *             type: string
 *         userType:
 *           type: string
 *           enum: [EMPLOYEE, CUSTOMER, VENDOR, DRIVER, VENDORTEAM]
 *         vendorId:
 *           type: string
 *         vendorTeamId:
 *           type: string
 *         allowedLogin:
 *           type: boolean
 *           description: If true, automatically logs out oldest session when maximum active session limit is reached.
 *       example:
 *         name: "Updated User"
 *         userType: "VENDORTEAM"
 *         vendorId: "V02"
 *         vendorTeamId: "VT02"
 *         userCompany:
 *           - companyId: "C01"
 *             userBranch: ["B01"]
 *             defaultRoleId: "R02"
 *             defaultBranchId: "B01"
 *             userRole: ["R02"]
 *         userVendor: ["V02"]
 *         userCustomer: ["CU03"]
 */

/**
 * @swagger
 * tags:
 *   name: User
 *   description: User management
 */

/**
 * @swagger
 * paths:
 *   /user/search-user:
 *     post:
 *       summary: Get all Users
 *       tags: [User]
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
 *           description: List of Users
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
 *                       $ref: '#/components/schemas/UserBase'
 *         401:
 *           description: Unauthorized
 *
 *   /user/details-user/{id}:
 *     post:
 *       summary: Get User by ID
 *       tags: [User]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: User ID
 *           schema:
 *             type: string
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
 *           description: User details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/UserBase'
 *         401:
 *           description: Unauthorized
 *
 *   /user/add-user:
 *     post:
 *       summary: Add a new user
 *       tags: [User]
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
 *               $ref: '#/components/schemas/UserCreate'
 *       responses:
 *         201:
 *           description: User created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/UserBase'
 *         401:
 *           description: Unauthorized
 *
 *   /user/update-user/{id}:
 *     put:
 *       summary: Update user by ID
 *       tags: [User]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: User ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/UserUpdate'
 *       responses:
 *         200:
 *           description: User updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/UserBase'
 *         401:
 *           description: Unauthorized
 *
 *   /user/active-inactive-user/{id}:
 *     put:
 *       summary: Activate or deactivate a user
 *       tags: [User]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: User ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - isActive
 *               properties:
 *                 isActive:
 *                   type: boolean
 *                   example: false
 *                 reason:
 *                   type: string
 *                   example: "Policy violation"
 *                 remark:
 *                   type: string
 *                   example: "Deactivated after manager approval"
 *       responses:
 *         200:
 *           description: User active status updated successfully
 *         401:
 *           description: Unauthorized
 *         403:
 *           description: Forbidden
 *
 *   /user/upload/{id}:
 *     put:
 *       summary: Upload a user profile image
 *       tags: [User]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: User ID
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               required:
 *                 - file
 *               properties:
 *                 file:
 *                   type: string
 *                   format: binary
 *       responses:
 *         200:
 *           description: File uploaded successfully
 *         401:
 *           description: Unauthorized
 *         403:
 *           description: Forbidden
 *
 *   /user/signed-url:
 *     get:
 *       summary: Get signed URL for an allowed user profile file
 *       tags: [User]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: path
 *           in: query
 *           required: true
 *           description: Stored user profile file path
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Signed URL generated successfully
 *         401:
 *           description: Unauthorized
 *         403:
 *           description: Forbidden
 *
 *   /user/change-mpin:
 *     post:
 *       summary: Change the logged-in user's MPIN
 *       tags: [User]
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
 *               required:
 *                 - oldMpin
 *                 - newMpin
 *               properties:
 *                 oldMpin:
 *                   type: string
 *                   description: Encrypted current MPIN
 *                   example: "encryptedOldMpin"
 *                 oldMpinIv:
 *                   type: string
 *                   description: IV used to encrypt oldMpin
 *                   example: "oldMpinIvBase64"
 *                 newMpin:
 *                   type: string
 *                   description: Encrypted new MPIN
 *                   example: "encryptedNewMpin"
 *                 newMpinIv:
 *                   type: string
 *                   description: IV used to encrypt newMpin
 *                   example: "newMpinIvBase64"
 *                 iv:
 *                   type: string
 *                   description: Optional legacy shared IV fallback
 *       responses:
 *         200:
 *           description: MPIN changed successfully
 *         401:
 *           description: Unauthorized
 *         422:
 *           description: Validation or business-rule failure
 *
 *   /user/set-mpin:
 *     post:
 *       summary: Set MPIN for the logged-in user for the first time
 *       tags: [User]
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
 *               required:
 *                 - mobile
 *                 - mpin
 *               properties:
 *                 mobile:
 *                   type: string
 *                   example: "9876543210"
 *                 mpin:
 *                   type: string
 *                   description: Encrypted MPIN
 *                   example: "encryptedMpin"
 *                 iv:
 *                   type: string
 *                   description: IV used to encrypt mpin
 *       responses:
 *         200:
 *           description: MPIN set successfully
 *         401:
 *           description: Unauthorized
 *         422:
 *           description: Validation or business-rule failure
 *
 *   /user/change-password:
 *     post:
 *       summary: Change the logged-in user's password
 *       tags: [User]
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
 *               required:
 *                 - oldPassword
 *                 - newPassword
 *               properties:
 *                 oldPassword:
 *                   type: string
 *                   description: Encrypted current password
 *                   example: "encryptedOldPassword"
 *                 oldPasswordIv:
 *                   type: string
 *                   description: IV used to encrypt oldPassword
 *                   example: "oldPasswordIvBase64"
 *                 newPassword:
 *                   type: string
 *                   description: Encrypted new password
 *                   example: "encryptedNewPassword"
 *                 newPasswordIv:
 *                   type: string
 *                   description: IV used to encrypt newPassword
 *                   example: "newPasswordIvBase64"
 *                 iv:
 *                   type: string
 *                   description: Optional legacy shared IV fallback
 *       responses:
 *         200:
 *           description: Password changed successfully
 *         401:
 *           description: Unauthorized
 *         422:
 *           description: Validation or business-rule failure
 */


router.all('*',authService.validate);

const isPrivilegedUser = (user) => user?.role === 'Super Admin' || user?.isAdmin || user?.isSuperAdmin;

const canAccessTargetUser = (actor, targetUser) => {
    if (!actor || !targetUser) return false;
    if (actor.id === targetUser.id) return true;
    if (actor.role === 'Super Admin' || actor.isSuperAdmin) return true;
    if (actor.isAdmin && actor.clientId === targetUser.clientId) return true;
    return false;
};

router.post('/search-user',  requestHandler(async (req) => {
    if(req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    } else {
        // Super Admin can only see other Super Admin users, not client users
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.isSuperAdmin = true;
    }

    return await fetchAllData(req);
}));

router.post('/details-user/:id', requestHandler(async (req) => {
    if(req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    } else {
        // Super Admin can only view Super Admin users, not client users
        if (!req.body.filters) req.body.filters = {};
        req.body.filters.isSuperAdmin = true;
    }

    return await fetchById(req, req.params.id);
}));

router.post('/add-user', requestHandler(async (req, res) => {
    const {body} = req;
    validateAddUserPayload(body);
    body.createdBy = req.user.name;
    body.companyId = req.headers['company'];
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.user_id = req.user.id;
    body.clientName = req.user.clientName || "Default Client";
    return await userService.addUser(body);
}));

router.put('/update-user/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    const scopedCompanyId = req.headers['company'];

    if (req.user.role === 'Super Admin') {
        // Super Admin can only update their own user record
        if (id !== req.user.id) {
            throw AppError.forbidden('Super Admin can only update their own user data');
        }
    }

    if (Array.isArray(body.userCompany) && scopedCompanyId) {
        body.userCompany = body.userCompany.map((companyItem) => ({
            ...companyItem,
            companyId: companyItem.companyId || scopedCompanyId,
        }));
    }
    validateUpdateUserPayload(body);
    body.updateAt = new Date();
    body.updateBy = req.user.id;
    body.scopedCompanyId = scopedCompanyId || null;
    return await userService.updateUser(id, body);
}))

const updateUserActiveStatus = async (req) => {
    const { id } = req.params;
    const { body, user } = req;

    validateUserActiveStatusPayload(body);

    if (!isPrivilegedUser(user)) {
        throw AppError.forbidden('You are not authorized to change user active status');
    }

    const targetUser = await prisma.MST_ADM_User.findUnique({
        where: { id },
        select: { id: true, clientId: true, isActive: true },
    });

    if (!targetUser) {
        throw AppError.notFound('User not found');
    }

    if (user.role !== 'Super Admin' && user.clientId !== targetUser.clientId) {
        throw AppError.forbidden('You are not authorized to change this user active status');
    }

    if (user.id === targetUser.id && body.isActive === false) {
        throw AppError.unprocessable('You cannot deactivate your own account');
    }

    const updatedUser = await userService.setUserActiveStatus(id, body.isActive, user, {
        reason: body.reason,
        remark: body.remark,
    });

    return {
        message: `User ${body.isActive ? 'activated' : 'deactivated'} successfully`,
        data: updatedUser,
    };
};

const updateUserActiveStatusHandler = requestHandler(updateUserActiveStatus);

router.put('/active-inactive-user/:id', updateUserActiveStatusHandler);

router.post('/active-inactive-history/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const targetUser = await prisma.MST_ADM_User.findUnique({
        where: { id },
        select: { id: true, clientId: true },
    });

    if (!targetUser) {
        throw AppError.notFound('User not found');
    }

    if (!canAccessTargetUser(req.user, targetUser)) {
        throw AppError.forbidden('You are not authorized to view this user history');
    }

    return userService.getUserActiveInactiveHistory(id, req.body || {});
}));

router.put('/upload/:id', uploadImage.single('file'), requestHandler(async (req) => {

    const userData = await prisma.MST_ADM_User.findUnique({
        where: { id: req.params.id },
        select: { id: true, clientId: true, profilePic: true }
    }) ;

    if(!userData) {
        throw AppError.notFound('User not found');
    }

    if (!canAccessTargetUser(req.user, userData)) {
        throw AppError.forbidden('You are not authorized to upload this profile image');
    }

    const file = req.file;
    const userId = userData.clientId;

    if (!file) throw AppError.badRequest('No file uploaded');

    const folder = `Test/${userId}/Users`;
    const localPath = file.path;

    const { gcsPath, signedUrl,publicUrl } = await GCSUploader.uploadToGCS(localPath, folder);

    // Optionally, you can delete the local file after upload
    // fs.unlinkSync(localPath);
    if(!gcsPath || !signedUrl || !publicUrl) {
        throw AppError.internal('Failed to upload file to GCS');
    }else{
        await prisma.MST_ADM_User.update({where: { id: req.params.id }, data: {
                profilePic: gcsPath,
                profileUpdateAt: new Date(),
                profileUpdateBy: req.user.id
        }})
    }

    return {
        message: 'File uploaded successfully',
        data:{
            gcsPath,
            signedUrl,
            publicUrl
        }

    };
}));

router.get('/signed-url', requestHandler(async (req) => {
    const filePath = req.query.path;
    if (!filePath || filePath === 'null' || filePath === 'undefined') {
        throw AppError.badRequest('Missing file path');
    }

    const ownerUser = await prisma.MST_ADM_User.findFirst({
        where: { profilePic: String(filePath) },
        select: { id: true, clientId: true, profilePic: true },
    });

    if (!ownerUser) {
        throw AppError.notFound('File owner not found');
    }

    if (!canAccessTargetUser(req.user, ownerUser)) {
        throw AppError.forbidden('You are not authorized to access this file');
    }

    try {
        const url = await GCSUploader.generateSignedUrl(filePath);
        return ok({ signedUrl: url });
    } catch (err) {
        logger.error(`Error generating signed URL: ${err.message}`);
        throw AppError.internal('Failed to generate signed URL');
    }
}));

router.post('/set-mpin', requestHandler(async (req) => {
    const { mobile, mpin, iv } = req.body;
    validateSetMpinPayload(req.body);

    const user = await prisma.MST_ADM_User.findUnique({
        where: { id: req.user.id },
        select: { id: true, mobile: true, mpin: true }
    });

    if (!user) {
        throw AppError.notFound('User not found');
    }

    if (user.mobile !== mobile) {
        throw AppError.unprocessable('Mobile number does not match logged in user');
    }

    if (user.mpin) {
        throw AppError.unprocessable('MPIN is already set for this user');
    }

    let decryptedMpin;
    try {
        decryptedMpin = await commonUtils.decryptPassword(mpin, iv);
    } catch (err) {
        throw AppError.badRequest('Invalid MPIN format');
    }

    if (!validateMpinFormat(decryptedMpin)) {
        throw AppError.badRequest('MPIN must be 4-6 digits');
    }

    await prisma.MST_ADM_User.update({
        where: { id: user.id },
        data: {
            mpin: await hashSecret(decryptedMpin)
        }
    });

    return {
        message: 'MPIN set successfully'
    };
}));

const changeMpinHandler = requestHandler(async (req) => {
    const { oldMpin, oldMpinIv, newMpin, newMpinIv, iv } = req.body;
    validateResetMpinPayload(req.body);
    const userId = req.user.id; // From authentication middleware

    const user = await prisma.MST_ADM_User.findUnique({
        where: { id: userId },
        select: { id: true, mpin: true }
    });

    if (!user) {
        throw AppError.notFound('User not found');
    }

    if (!user.mpin) {
        throw AppError.unprocessable('MPIN is not set for this user');
    }

    let decryptedOldMpin;
    try {
        decryptedOldMpin = await commonUtils.decryptPassword(oldMpin, oldMpinIv || iv);
    } catch (err) {
        throw AppError.badRequest('Invalid old MPIN format');
    }

    const isOldMpinMatch = await compareSecret(decryptedOldMpin, user.mpin);
    if (!isOldMpinMatch) {
        throw AppError.unprocessable('Old MPIN is incorrect');
    }

    let decryptedNewMpin;
    try {
        decryptedNewMpin = await commonUtils.decryptPassword(newMpin, newMpinIv || iv);
    } catch (err) {
        throw AppError.badRequest('Invalid new MPIN format');
    }

    if (!validateMpinFormat(decryptedNewMpin)) {
        throw AppError.badRequest('New MPIN must be 4-6 digits');
    }

    if (decryptedOldMpin === decryptedNewMpin) {
        throw AppError.unprocessable('New MPIN must be different from old MPIN');
    }

    await prisma.MST_ADM_User.update({
        where: { id: user.id },
        data: {
            mpin: await hashSecret(decryptedNewMpin)
        }
    });

    await authService.logoutAllSessions(user.id);

    return {
        message: 'MPIN changed successfully'
    };
});

router.post('/change-mpin', changeMpinHandler);

router.post('/change-password', requestHandler(async (req) => {
    const { oldPassword, oldPasswordIv, newPassword, newPasswordIv, iv } = req.body;
    validateResetPasswordPayload(req.body);

    const user = await prisma.MST_ADM_User.findUnique({
        where: { id: req.user.id },
        select: { id: true, pwdHash: true }
    });

    if (!user) {
        throw AppError.notFound('User not found');
    }

    let decryptedOldPassword;
    try {
        decryptedOldPassword = await commonUtils.decryptPassword(oldPassword, oldPasswordIv || iv);
    } catch (err) {
        throw AppError.badRequest('Invalid old password format');
    }

    const isOldPasswordMatch = await bcrypt.compare(decryptedOldPassword, user.pwdHash);
    if (!isOldPasswordMatch) {
        throw AppError.unprocessable('Old password is incorrect');
    }

    let decryptedNewPassword;
    try {
        decryptedNewPassword = await commonUtils.decryptPassword(newPassword, newPasswordIv || iv);
    } catch (err) {
        throw AppError.badRequest('Invalid new password format');
    }

    if (decryptedOldPassword === decryptedNewPassword) {
        throw AppError.unprocessable('New password must be different from old password');
    }

    await prisma.MST_ADM_User.update({
        where: { id: user.id },
        data: {
            pwdHash: await bcrypt.hash(decryptedNewPassword, 10)
        }
    });

    await authService.logoutAllSessions(user.id);

    return {
        message: 'Password changed successfully'
    };
}));

router.post('/admin-user-change-password', requestHandler(async (req) => {
    const {newPassword, iv } = req.body;

    const user = await prisma.MST_ADM_User.findUnique({
        where: { id: req.body.id },
        select: { id: true, pwdHash: true }
    });

    if (!user) {
        throw AppError.notFound('User not found');
    }

    let decryptedNewPassword;
    try {
        decryptedNewPassword = await commonUtils.decryptPassword(newPassword,  iv);
    } catch (err) {
        throw AppError.badRequest('Invalid new password format');
    }

    await prisma.MST_ADM_User.update({
        where: { id: user.id },
        data: {
            pwdHash: await bcrypt.hash(decryptedNewPassword, 10)
        }
    });

    await authService.logoutAllSessions(user.id);

    return {
        message: 'Password changed successfully'
    };
}));

module.exports = router;
