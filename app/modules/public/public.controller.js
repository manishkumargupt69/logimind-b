const router = require('express').Router();
const { requestHandler, ok } = require("../../shared/http/reqHandler");
const AppError = require('../../shared/errors/AppError');
const authService = require('../../auth/auth.service');
const eWayBillSerivce = require("../operation/ewayBill/ewayBill.service");
const got = require("got");
const jwt = require('jsonwebtoken');
const prisma = require("../../shared/prisma/prisma");
const sms = require("../../shared/integrations/sms");
const whatsapp = require("../../shared/integrations/whatsApp");
const bcrypt = require('bcrypt');
const commonUtils = require("../../shared/helpers/commonUtil");
const config = require('../../shared/config/config');
const {getLabel, Label} = require("../../../labels/label");
const rateLimit = require('express-rate-limit');
const logger = require('../../shared/logging/winstonLogger')('[PublicController]');
const {
    compareSecret,
    generateOtp,
    getOtpExpiry,
    hashSecret,
    validateMpinFormat,
} = require('../../shared/auth/authSecurity');

const {
    fetchContractRatesWithHierarchy,
    logContractRate,
} = require("../../shared/reporting/contractFetchRate");

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bulkUploadService = require('../upload/bulkUpload/bulkUpload.service');
const apiDocFilePath = path.join(__dirname, '../../../docs/API-Documentation.md');

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = path.join(__dirname, '../../../uploads/temp');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, file.fieldname + '-' + uniqueSuffix + ext);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (
            file.mimetype.includes('excel') ||
            file.mimetype.includes('spreadsheet') ||
            file.mimetype === 'text/csv' ||
            file.originalname.endsWith('.csv') ||
            file.originalname.endsWith('.xlsx')
        ) {
            cb(null, true);
        } else {
            cb(AppError.badRequest('Only Excel and CSV files are allowed'));
        }
    }
});

const userGuideFileName = 'User Guide.docx';
const userGuideFilePath = path.join(__dirname, '../../../docs', userGuideFileName);
const normalizeBasePath = (value = '') => {
    if (!value) return '';
    const trimmed = String(value).trim().replace(/\/+$/, '');
    if (!trimmed) return '';
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};
const resolveBasePath = (req) => {
    const forwardedPrefix = req.headers['x-forwarded-prefix'];
    const configuredBasePath = process.env.API_BASE_PATH || process.env.SWAGGER_BASE_PATH;

    if (forwardedPrefix) {
        return normalizeBasePath(forwardedPrefix);
    }

    if (configuredBasePath) {
        return normalizeBasePath(configuredBasePath);
    }

    const env = process.env.NODE_ENV;
    if (env === 'local' || !env) {
        return '';
    }

    return '/api';
};
const buildAbsoluteUrl = (req, relativeUrl) => {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    return `${protocol}://${req.get('host')}${relativeUrl}`;
};
const withBasePath = (req, relativeUrl) => {
    const basePath = resolveBasePath(req);
    const normalizedRelativeUrl = String(relativeUrl || '').startsWith('/') ? relativeUrl : `/${relativeUrl}`;

    if (!basePath || normalizedRelativeUrl === basePath || normalizedRelativeUrl.startsWith(`${basePath}/`)) {
        return normalizedRelativeUrl;
    }

    return `${basePath}${normalizedRelativeUrl}`;
};
const buildDownloadUrl = (req) => {
    const routeUrl = `${req.baseUrl || '/public'}${req.path || '/api-docs/userGuide'}`.replace(/\/$/, '');
    return buildAbsoluteUrl(req, withBasePath(req, `${routeUrl}/download`));
};
const otpWindowMs = 30 * 60 * 1000;
const otpMaxRequests = 3;

const otpRateLimiter = rateLimit({
    windowMs: otpWindowMs, // 30 min window
    max: otpMaxRequests,   // limit each mobile to 3 requests per window
    keyGenerator: (req, res) => {
        return req.body.mobile || req.ip; // fallback to IP if mobile is missing
    },
    message: {
        status: 'error',
        message: 'Too many OTP requests. Try again after 30 minutes.'
    },
    standardHeaders: true,
    legacyHeaders: false,
});

const RESET_FLOW_TOKEN_EXPIRY = '10m';
const RESET_FLOW_PURPOSES = new Set(['FORGOT_PASSWORD', 'FORGOT_MPIN']);

const normalizeResetPurpose = (purpose) => String(purpose || '').trim().toUpperCase();

const requireResetPurpose = (purpose) => {
    const normalizedPurpose = normalizeResetPurpose(purpose);

    if (!RESET_FLOW_PURPOSES.has(normalizedPurpose)) {
        throw AppError.badRequest('Valid purpose is required');
    }

    return normalizedPurpose;
};

const buildPurposeBoundOtp = (purpose, otp) => `${requireResetPurpose(purpose)}:${otp}`;

const buildResetFlowToken = ({ userId, mobile, purpose }) => jwt.sign(
    {
        resetFlow: true,
        userId,
        mobile,
        purpose: requireResetPurpose(purpose),
    },
    config.jwtSecret,
    { expiresIn: RESET_FLOW_TOKEN_EXPIRY }
);

const getActiveUserByMobile = (mobile, select) => prisma.MST_ADM_User.findFirst({
    where: {
        mobile,
        isActive: true,
    },
    orderBy: {
        createdAt: 'asc',
    },
    ...(select ? { select } : {}),
});

const getActiveUserById = (id, select) => prisma.MST_ADM_User.findFirst({
    where: {
        id,
        isActive: true,
    },
    ...(select ? { select } : {}),
});

const verifyResetFlowToken = (token, { userId, mobile, purpose, purposes }) => {
    if (!token) {
        throw AppError.badRequest('resetToken is required');
    }

    try {
        const decoded = jwt.verify(token, config.jwtSecret);

        if (!decoded?.resetFlow) {
            throw AppError.badRequest('Invalid reset token');
        }

        if (userId && decoded.userId !== userId) {
            throw AppError.badRequest('Invalid reset token');
        }

        if (mobile && decoded.mobile !== mobile) {
            throw AppError.badRequest('Invalid reset token');
        }

        const allowedPurposes = purposes?.length
            ? purposes.map((allowedPurpose) => requireResetPurpose(allowedPurpose))
            : (purpose ? [requireResetPurpose(purpose)] : []);

        if (allowedPurposes.length && !allowedPurposes.includes(decoded.purpose)) {
            throw AppError.badRequest('Invalid reset token');
        }

        return decoded;
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            throw AppError.badRequest('Reset token expired');
        }

        throw AppError.badRequest('Invalid reset token');
    }
};

const QUESTIONARY_RESPONSE_STATUS_CODE_TYPE = 'QuestionaryResponseStatus';
const QUESTIONARY_SUBMISSION_STATUS_CANDIDATES = ['Submitted', 'Responded', 'Completed'];
const DEFAULT_PUBLIC_QUESTIONARY_INCLUDE = {
    questionaryConfig: {
        select: {
            heading: true,
            headingHi: true,
            title: true,
            titleHi: true,
            sections: true,
            sectionsHi: true,
        },
    },
};

const PUBLIC_QUESTIONARY_INCLUDE_SELECT_WHITELIST = {
    questionaryConfig: ['id', 'heading', 'headingHi', 'title', 'titleHi', 'formId', 'module', 'subModule', 'component', 'sections', 'sectionsHi'],
};

const extractQuestionaryResponsePayload = (body = {}) => body.responses ?? body.response ?? body.answers;
const isPlainObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

const sanitizeIncludeSelect = (relationName, includeValue) => {
    if (includeValue === true) return true;
    if (!isPlainObject(includeValue)) return null;

    const allowedFields = PUBLIC_QUESTIONARY_INCLUDE_SELECT_WHITELIST[relationName] || [];
    if (!isPlainObject(includeValue.select)) {
        return includeValue;
    }

    const select = Object.fromEntries(
        Object.entries(includeValue.select).filter(([field, flag]) => allowedFields.includes(field) && Boolean(flag))
    );

    if (relationName === 'questionaryConfig') {
        select.sections = true;
        select.sectionsHi = true;
        select.headingHi = true;
        select.titleHi = true;
    }

    return { ...includeValue, select: Object.keys(select).length ? select : undefined };
};

const normalizePublicQuestionaryInclude = (include) => {
    if (!isPlainObject(include)) {
        return DEFAULT_PUBLIC_QUESTIONARY_INCLUDE;
    }

    const normalizedInclude = { ...include };

    if (normalizedInclude.inspectionFormConfig) {
        normalizedInclude.questionaryConfig = normalizedInclude.inspectionFormConfig;
    }

    delete normalizedInclude.inspectionFormConfig;

    const sanitizedInclude = {
        questionaryConfig: sanitizeIncludeSelect('questionaryConfig', normalizedInclude.questionaryConfig),
    };

    Object.keys(sanitizedInclude).forEach((key) => {
        if (!sanitizedInclude[key]) {
            delete sanitizedInclude[key];
        }
    });

    return Object.keys(sanitizedInclude).length ? sanitizedInclude : DEFAULT_PUBLIC_QUESTIONARY_INCLUDE;
};

const buildQuestionaryResponseWhereByToken = (token) => ({
    OR: [
        { id: token },
        { responseLink: { endsWith: `/questionaryResponse/${token}` } },
    ],
});

const resolveQuestionarySubmissionStatus = async (clientId) => prisma.MST_GBL_GeneralCode.findFirst({
    where: {
        codeType: QUESTIONARY_RESPONSE_STATUS_CODE_TYPE,
        codeValue: { in: QUESTIONARY_SUBMISSION_STATUS_CANDIDATES },
        OR: [{ clientId }, { clientId: 1000 }],
        deleted: false,
        isActive: true,
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, codeValue: true },
});


/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     PublicEWayBill:
 *       type: object
 *       required:
 *       - id
 *       - ewayBillNo
 *       - ewayBillDate
 *       - validUpto
 *       - userGstinStateCode
 *       - transDistance
 *       - userGstin
 *       - docNo
 *       - docDate
 *       - fromGstin
 *       - fromTrdName
 *       - fromAddr1
 *       - fromAddr2
 *       - fromPlace
 *       - fromPincode
 *       - fromStateCode
 *       - toGstin
 *       - toTrdName
 *       - toAddr1
 *       - toAddr2
 *       - toPlace
 *       - toPincode
 *       - toStateCode
 *       - totalValue
 *       - totInvValue
 *       - cgstValue
 *       - sgstValue
 *       - igstValue
 *       - transporterId
 *       - transporterName
 *       - actualDist
 *       - noValidDays
 *       - vehicleType
 *       - actFromStateCode
 *       - actToStateCode
 *       - sync
 *       - closed
 *       - extendedTimes
 *       - rejectStatus
 *       - genMode
 *       - status
 *       - transactionType
 *       - docType
 *       - subSupplyType
 *       - supplyType
 *       - itemList
 *       - vehicleDetails
 *       - customerPans
 *       properties:
 *         id:
 *           type: Integer
 *         itemList:
 *           type: object
 *           additionalProperties: true
 *         vehicleDetails:
 *           type: object
 *           additionalProperties: true
 *         clientId:
 *           type: integer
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
 *         id: "5f3c1b90-7f01-4c78-a029-0a4f3e1b6d12"
 *         name: "Delhi-Mumbai Express"
 *         from: "Delhi"
 *         to: "Mumbai"
 *         serviceType: "Logistics"
 *         subServiceType: "Express"
 *         network: [{"from":"Delhi","to":"Jaipur","mode":"Air","routeId":"iuvcxch","transitTime":"2"}]
 *         clientId: 1000
 *         createdBy: "admin"
 *         createdAt: "2025-04-17T10:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2025-04-17T10:30:00Z"
 *     PublicApiDocumentationResponse:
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
 *               example: API documentation fetched successfully
 *             data:
 *               type: object
 *               properties:
 *                 fileName:
 *                   type: string
 *                   example: 80-eLogistics-Face-Contract-API.md
 *                 contentType:
 *                   type: string
 *                   example: text/markdown; charset=utf-8
 *                 content:
 *                   type: string
 *                   example: "# 80 eLogistics API Documentation"
 */

/**
 * @swagger
 * tags:
 *   name: Public
 *   description: Public EwayBill management operations
 */

/**
 * @swagger
 * paths:
 *   /public/get:
 *     post:
 *       summary: Get all ewayBill
 *       tags: [Public]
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
 *           description: List of ewayBills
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
 *                       $ref: '#/components/schemas/PublicEWayBill'
 *         401:
 *           description: Unauthorized

 *   /public/get/{id}:
 *     get:
 *       summary: Get ewayBill by ID
 *       tags: [Public]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: EwayBill ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: EwayBill  details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/PublicEWayBill'
 *         401:
 *           description: Unauthorized
 */

/**
 * @swagger
 * /public/contract-rate:
 *   post:
 *     summary: Get contract rate for customer or vendor by API key and filters
 *     tags: [Public]
 *     parameters:
 *       - in: header
 *         name: apikey
 *         required: true
 *         schema:
 *           type: string
 *         description: API key of customer or vendor
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - customerCode
 *               - serviceName
 *               - SubServiceNames
 *               - fromGeoName
 *               - toGeoName
 *               - date
 *             properties:
 *               customerCode:
 *                 type: string
 *                 description: Required if API key belongs to a customer
 *                 example: "CUST010"
 *               vendorCode:
 *                 type: string
 *                 description: Required if API key belongs to a vendor
 *                 example: "VEND001"
 *               serviceName:
 *                 type: string
 *                 description: Name of the service
 *                 example: "HHOG-Relocation"
 *               vehicleType:
 *                 type: string
 *                 description: Vehicle Type
 *                 example: "20FT"
 *               SubServiceNames:
 *                 type: array
 *                 description: List of sub-service names
 *                 items:
 *                   type: string
 *                 example:
 *                   - "HHOG-PK-TP-UPK (ITEM002)"
 *               fromGeoName:
 *                 type: string
 *                 description: Source location name
 *                 example: "Apex Freight Solutions Pvt. Ltd. - Gurugram - 122004"
 *               toGeoName:
 *                 type: string
 *                 description: Destination location name
 *                 example: "Apex Freight Solutions Pvt. Ltd. - Gorakhpur - 273002"
 *               date:
 *                 type: string
 *                 format: date
 *                 description: Effective contract date
 *                 example: "2026-07-22"
 *               weight:
 *                 type: number
 *                 format: double
 *                 description: Shipment weight
 *                 example: 10.08
 *               weightUom:
 *                 type: string
 *                 description: Weight unit of measure
 *                 example: "TON"
 *               volume:
 *                 type: number
 *                 format: double
 *                 description: Shipment volume
 *                 example: 297.657
 *               volumeUom:
 *                 type: string
 *                 description: Volume unit of measure
 *                 example: "CFT"
 *               distance:
 *                 type: number
 *                 format: double
 *                 description: Distance between source and destination
 *                 example: 0
 *               distanceUom:
 *                 type: string
 *                 description: Distance unit of measure
 *                 example: "KM"
 *     responses:
 *       200:
 *         description: Contract rate(s) found successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Contract rate(s) found
 *                 contextType:
 *                   type: string
 *                   description: Indicates whether the request is for customer or vendor
 *                   example: customer
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *       400:
 *         description: Invalid request payload or missing required fields
 *       401:
 *         description: Unauthorized. Invalid or missing API key
 *       404:
 *         description: Customer, vendor, contract, or contract rate not found
 *
 *
 * /public/bulk-upload-excel:
 *   post:
 *     summary: Bulk upload Excel file
 *     tags: [Public]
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
 *                 description: Excel file to upload
 *               processType:
 *                 type: string
 *                 description: Bulk upload process type
 *                 example: onhandinventory
 *     responses:
 *       200:
 *         description: Bulk upload result
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: File processed successfully
 *                 errors:
 *                   type: array
 *                   items:
 *                     type: object
 *                 savedCount:
 *                   type: integer
 *                   example: 10
 *                 fileName:
 *                   type: string
 *                   example: file.xlsx
 *                 filePath:
 *                   type: string
 *                   example: /files/temp/file.xlsx
 *       400:
 *         description: No file uploaded or validation errors
 *       500:
 *         description: Internal server error
 */

/**
 * @swagger
 * /public/otpGenerate:
 *   post:
 *     summary: Generate OTP for user mobile
 *     tags: [Public]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               purpose:
 *                 type: string
 *                 enum: [FORGOT_PASSWORD, FORGOT_MPIN]
 *                 example: "FORGOT_MPIN"
 *     responses:
 *       200:
 *         description: Otp Generated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Otp Generated successfully
 *                 otpExpiry:
 *                   type: string
 *                   format: date-time
 *                 purpose:
 *                   type: string
 *                   example: "FORGOT_MPIN"
 *       400:
 *         description: Mobile number is required or user not found
 */

/**
 * @swagger
 * /public/verify-otp:
 *   post:
 *     summary: Verify OTP for user mobile
 *     tags: [Public]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               otp:
 *                 type: string
 *                 example: "123456"
 *               purpose:
 *                 type: string
 *                 enum: [FORGOT_PASSWORD, FORGOT_MPIN]
 *                 description: Required purpose for OTP verification and reset token generation
 *                 example: "FORGOT_MPIN"
 *     responses:
 *       200:
 *         description: Otp verified successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Otp verified successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     resetToken:
 *                       type: string
 *                       description: Short-lived token for forgot-password / forgot-mpin flows
 *                     expiresIn:
 *                       type: string
 *                       example: "10m"
 *       400:
 *         description: Mobile number and OTP are required, or invalid/expired OTP
 */

/**
 * @swagger
 * /public/forgot-password:
 *   post:
 *     summary: Reset password using mobile with OTP or reset token
 *     tags: [Public]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               password:
 *                 type: string
 *                 description: Encrypted new password
 *                 example: "encryptedPasswordString"
 *               iv:
 *                 type: string
 *                 description: IV used to encrypt password
 *                 example: "ivString"
 *               otp:
 *                 type: string
 *                 description: OTP sent to the user's mobile. Optional if resetToken is used.
 *                 example: "123456"
 *               resetToken:
 *                 type: string
 *                 description: Reset token received from verify-otp. Optional if OTP is sent directly.
 *               purpose:
 *                 type: string
 *                 enum: [FORGOT_PASSWORD]
 *                 description: Required when using direct OTP flow
 *                 example: "FORGOT_PASSWORD"
 *     responses:
 *       200:
 *         description: Password updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Password updated successfully
 *       400:
 *         description: Mobile number and new password with OTP or resetToken are required, or user not found
 */

/**
 * @swagger
 * /public/forgot-mpin:
 *   post:
 *     summary: Reset MPIN using mobile with OTP or reset token
 *     tags: [Public]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *               mpin:
 *                 type: string
 *                 description: Encrypted new MPIN
 *                 example: "encryptedMpinString"
 *               iv:
 *                 type: string
 *                 description: IV used to encrypt mpin
 *                 example: "ivString"
 *               otp:
 *                 type: string
 *                 description: OTP sent to the user's mobile. Optional if resetToken is used.
 *                 example: "123456"
 *               resetToken:
 *                 type: string
 *                 description: Reset token received from verify-otp. Optional if OTP is sent directly.
 *               purpose:
 *                 type: string
 *                 enum: [FORGOT_MPIN]
 *                 description: Required when using direct OTP flow
 *                 example: "FORGOT_MPIN"
 *     responses:
 *       200:
 *         description: MPIN updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: MPIN updated successfully
 *       400:
 *         description: Mobile number and MPIN with OTP or resetToken are required, or user not found
 */

/**
 * @swagger
 * /public/loginOtpGenerate:
 *   post:
 *     summary: Generate login OTP for user mobile
 *     tags: [Public]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               mobile:
 *                 type: string
 *                 example: "9876543210"
 *     responses:
 *       200:
 *         description: Otp Generated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Otp Generated successfully
 *                 loginOtpExpiry:
 *                   type: string
 *                   format: date-time
 *       400:
 *         description: Mobile number is required or user not found
 */

/**
 * @swagger
 * /public/api-docs/elogistics:
 *   get:
 *     summary: View public API documentation
 *     tags: [Public]
 *     responses:
 *       200:
 *         description: Markdown API documentation content
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PublicApiDocumentationResponse'
 *       404:
 *         description: Documentation file not found
 * /public/api-docs/userGuide:
 *   get:
 *     summary: View public user guide file link
 *     tags: [Public]
 *     responses:
 *       200:
 *         description: User guide file metadata and public URL
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: User guide fetched successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     fileName:
 *                       type: string
 *                       example: User Guide.docx
 *                     contentType:
 *                       type: string
 *                       example: application/vnd.openxmlformats-officedocument.wordprocessingml.document
 *                     url:
 *                       type: string
 *                       example: https://staging.loginetra.com/api/public/api-docs/userGuide/download
 *       404:
 *         description: User guide file not found
 */


const getContextByApiKey = async (apiKey) => {
    const customer = await prisma.MST_CC_Customer.findFirst({
        where: { customerApiKey: apiKey },
        select: { id: true, code: true, clientId: true, companyId: true }
    });
    if (customer) {
        return {
            contextType: 'customer',
            id: customer.id,
            code: customer.code,
            clientId: customer.clientId,
            companyId: customer.companyId
        };
    }

    const vendor = await prisma.MST_ACT_Vendor.findFirst({
        where: { vendorApiKey: apiKey },
        select: { id: true, code: true, clientId: true, companyId: true }
    });
    if (vendor) {
        return {
            contextType: 'vendor',
            id: vendor.id,
            code: vendor.code,
            clientId: vendor.clientId,
            companyId: vendor.companyId
        };
    }

    throw AppError.unauthorized('You are not registered');
};

const getClientAssignedApiAssignment = async ({ apiKey, clientId: directClientId, category, routePath, method = 'POST' }) => {
    let clientId = directClientId || null;

    if (!clientId) {
        if (!apiKey) {
            throw AppError.badRequest('Either authenticated clientId or API key is required');
        }

        const context = await getContextByApiKey(apiKey);
        clientId = context.clientId;
    }

    const categoryFilter = Array.isArray(category)
        ? { in: category, mode: 'insensitive' }
        : category ? { equals: category, mode: 'insensitive' } : undefined;

    const assignment = await prisma.TRN_Client_API_Assignment.findFirst({
        where: {
            clientId,
            status: 'ACTIVE',
            api: {
                isActive: true,
                method,
                ...(categoryFilter ? { category: { category: categoryFilter } } : {}),
                OR: [
                    { path: routePath },
                    { fullUrl: routePath },
                    { fullUrl: { endsWith: routePath } },
                ],
            },
        },
        include: {
            api: {
                select: {
                    id: true,
                    apiName: true,
                    ownerType: true,
                    path: true,
                    fullUrl: true,
                },
            },
            configs: {
                where: { isActive: true },
                orderBy: { createdAt: 'desc' },
                take: 1,
            },
        },
    });

    if (!assignment) {
        const catLabel = Array.isArray(category) ? category.join('/') : category;
        throw AppError.forbidden(`${catLabel || 'Location'} API is not assigned to this client`);
    }

    const activeConfig = assignment.configs?.[0] || null;

    return {
        clientId,
        assignment,
        activeConfig,
    };
};

const resolveAssignedApiConfig = (activeConfig, category) => {
    const secretConfig = activeConfig?.secretConfig || {};
    const url = normalizeExternalApiConfigValue(
        activeConfig?.baseUrlOverride || secretConfig.url || secretConfig.distanceUrl || null
    );
    const apiKey = normalizeExternalApiConfigValue(
        secretConfig.apiKey || secretConfig.key || secretConfig.googleLocationKey || null
    );

    if (!url || !apiKey) {
        throw AppError.badRequest(`${category} API config is incomplete. url and apiKey are required`);
    }

    return {
        url,
        apiKey,
    };
};

const normalizeExternalApiConfigValue = (value) => {
    if (value === undefined || value === null) {
        return null;
    }

    const normalizedValue = String(value).trim();
    return normalizedValue || null;
};

const resolvePlatformLocationConfig = (routePath) => {
    const routeConfigMap = {
        '/public/getLocation': {
            url: normalizeExternalApiConfigValue(config.googleLocationUrl),
            apiKey: normalizeExternalApiConfigValue(config.googleLocationKey),
        },
        '/public/getKilometer': {
            url: normalizeExternalApiConfigValue(config.googleDistanceUrl),
            apiKey: normalizeExternalApiConfigValue(config.googleLocationKey),
        },
    };

    const routeConfig = routeConfigMap[routePath] || null;
    if (!routeConfig?.url || !routeConfig?.apiKey) {
        throw AppError.badRequest('Platform Location API env config is incomplete');
    }

    return routeConfig;
};

const resolveLocationRuntimeContext = async ({ clientId, apiKey, routePath }) => {
    const { assignment, activeConfig } = await getClientAssignedApiAssignment({
        clientId,
        apiKey,
        category: ['Location', 'Distance'],
        routePath,
        method: 'POST',
    });

    const apiOwnerType = assignment.api?.ownerType || 'GLOBAL';
    const isClientOwned = apiOwnerType === 'CLIENT';
    if (isClientOwned && !activeConfig) {
        throw AppError.badRequest('Active client config not found for assigned Location API');
    }
    const resolvedConfig = isClientOwned
        ? resolveAssignedApiConfig(activeConfig, 'Location')
        : resolvePlatformLocationConfig(routePath);

    const configSource = isClientOwned ? 'CLIENT_CONFIG' : 'PLATFORM_ENV';
    const billingSource = isClientOwned ? 'CLIENT' : 'PLATFORM';

    return {
        clientId,
        assignment,
        activeConfig,
        apiOwnerType,
        configSource,
        billingSource,
        ...resolvedConfig,
    };
};

const createApiExecutionLog = async ({ clientId, assignment, routePath, requestMeta }) => prisma.TRN_API_Execution_Log.create({
    data: {
        clientId,
        apiId: assignment.api.id,
        assignmentId: assignment.id,
        scheduleId: null,
        handlerKey: assignment.api?.path || routePath,
        status: 'RUNNING',
        startedAt: new Date(),
        requestMeta,
    },
});

const finalizeApiExecutionLog = async (logId, { status, startedAt, responseMeta, errorMessage }) => {
    const endedAt = new Date();
    return prisma.TRN_API_Execution_Log.update({
        where: { id: logId },
        data: {
            status,
            endedAt,
            durationMs: endedAt.getTime() - startedAt.getTime(),
            responseMeta,
            errorMessage: errorMessage || null,
        },
    });
};

const validateContextCode = (contextType, { code }, body) => {
    const inputCode = contextType === 'customer' ? body.customerCode : body.vendorCode;

    if (!inputCode) {
        throw AppError.badRequest(`${contextType}Code is required`);
    }

    if (code !== inputCode) {
        throw AppError.badRequest(`Invalid ${contextType}Code`);
    }
};

const resolveServiceAndSubService = async ({ serviceName, subServiceName , clientId }, isSubServiceRequired = true) => {
    if (!serviceName) throw AppError.badRequest('serviceName is required');

    if (isSubServiceRequired && !subServiceName) {
        throw AppError.badRequest('subService is required');
    }

    const service = await prisma.MST_OPS_Service.findFirst({
        where: {
            clientId: clientId,
            serviceName: { itemName: { equals: serviceName, mode: 'insensitive' } },
        },
    });
    if (!service) throw AppError.badRequest('Invalid serviceName');

    let subServiceId = null;

    if (subServiceName) {
        const subService = await prisma.MST_OPS_Sub_Service.findFirst({
            where: {
                isActive: true,
                clientId: clientId,
                subServiceName: { itemName: { equals: subServiceName, mode: 'insensitive' } },
                serviceMasterId: service.id,
            },
        });
        if (!subService) throw AppError.badRequest('Invalid subServiceName');
        subServiceId = subService.id;
    }

    return { serviceId: service.id, subServiceId };
};

function groupMaterialOrShipmentItems(itemsList, filters = {}) {
    if (!Array.isArray(itemsList) || itemsList.length === 0) {
        return null;
    }

    const defaultWeight = Number(filters.weight ?? filters.totalWeight ?? 0);
    const defaultVolume = Number(filters.volume ?? filters.totalVolume ?? 0);
    const defaultQty = Number(filters.quantity ?? filters.qty ?? 1);

    const map = new Map();
    const ungrouped = [];

    for (const item of itemsList) {
        const isObj = typeof item === 'object' && item !== null;
        const matGroup = isObj
            ? (item.name || item.materialGroup || item.materialGroupName || item.group || item.materialGroupId || null)
            : item;

        const rawWeight = isObj ? (item.weight ?? item.totalWeight) : null;
        const rawVolume = isObj ? (item.volume ?? item.totalVolume) : null;
        const rawQty = isObj ? (item.quantity ?? item.qty) : null;

        const weight = rawWeight !== null && rawWeight !== undefined ? Number(rawWeight) : 0;
        const volume = rawVolume !== null && rawVolume !== undefined ? Number(rawVolume) : 0;
        const qty = rawQty !== null && rawQty !== undefined ? Number(rawQty) : 1;

        const weightUom = (isObj && (item.weightUom || item.totalWeightUom)) || filters.weightUom || null;
        const volumeUom = (isObj && (item.volumeUom || item.totalVolumeUom)) || filters.volumeUom || null;
        const materialId = (isObj && (item.materialId || item.materialGroupId)) || filters.materialGroupId || null;
        const ghuid = isObj ? (item.ghuid || item.id || null) : null;
        const ghuCode = isObj ? (item.ghuCode || null) : null;
        const ghuName = isObj ? (item.ghuName || null) : null;

        if (!matGroup) {
            ungrouped.push({
                materialGroup: null,
                weight: weight || defaultWeight,
                volume: volume || defaultVolume,
                quantity: qty || defaultQty,
                hasPerItemWeight: rawWeight !== null && rawWeight !== undefined,
                weightUom,
                volumeUom,
                materialId,
                ghuid,
                ghuCode,
                ghuName,
            });
            continue;
        }

        const key = String(matGroup).trim().toLowerCase();
        if (map.has(key)) {
            const existing = map.get(key);
            existing.weight += weight;
            existing.volume += volume;
            existing.quantity += qty;
            if (rawWeight !== null && rawWeight !== undefined) {
                existing.hasPerItemWeight = true;
            }
        } else {
            map.set(key, {
                materialGroup: String(matGroup).trim(),
                weight,
                volume,
                quantity: qty,
                hasPerItemWeight: rawWeight !== null && rawWeight !== undefined,
                weightUom,
                volumeUom,
                materialId,
                ghuid,
                ghuCode,
                ghuName,
            });
        }
    }

    const groupedList = [...map.values(), ...ungrouped];
    return groupedList.map((g) => ({
        ...g,
        weight: g.hasPerItemWeight ? g.weight : (g.weight || defaultWeight),
        volume: g.volume || defaultVolume,
        quantity: g.quantity || defaultQty,
    }));
}

function deduplicatePerOrderRates(rates = []) {
    if (!Array.isArray(rates) || rates.length <= 1) return rates;
    const seenPerOrderRateChartIds = new Set();
    const result = [];

    for (const rate of rates) {
        const rateBasis = String(rate.rateBasisCode || rate.rateBasisUom || rate.rateBasis || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
        if (rateBasis === 'perorder' || rateBasis === 'pertrip' || rateBasis === 'flatrate' || rateBasis === 'fixed') {
            const rateChartId = rate.rateChartId || rate.id || rate.chargeTypeId || `${rate.serviceId}_${rate.subServiceId}_${rate.chargeTypeId || ''}`;
            if (rateChartId) {
                const idKey = String(rateChartId);
                if (seenPerOrderRateChartIds.has(idKey)) {
                    continue;
                }
                seenPerOrderRateChartIds.add(idKey);
            }
        }
        result.push(rate);
    }

    return result;
}

const resolvePublicContractRates = async (contract, filters, clientId, companyId) => {
    const rawItemsList = (() => {
        if (Array.isArray(filters.materialGroups) && filters.materialGroups.length > 0) {
            return filters.materialGroups;
        }
        if (Array.isArray(filters.shipmentDetails) && filters.shipmentDetails.length > 0) {
            return filters.shipmentDetails;
        }
        return null;
    })();

    const groupedItems = groupMaterialOrShipmentItems(rawItemsList, filters);

    if (!groupedItems) {
        const rates = await fetchContractRatesWithHierarchy(
            contract.rateCharts,
            contract.ntRateCharts,
            filters,
            clientId,
            {
                companyId,
                documentType: filters.documentType || filters.documentTypeLabel || 'BR',
                documentTypeId: filters.documentTypeId,
                type: contract.type,
            }
        );
        return {
            contractRates: deduplicatePerOrderRates(rates?.contractRates || []),
            contractNTRates: deduplicatePerOrderRates(rates?.contractNTRates || []),
        };
    }

    let allContractRates = [];
    let allContractNTRates = [];

    for (const item of groupedItems) {
        const matGroup = item.materialGroup;
        const itemWeight = item.weight;
        const itemVolume = item.volume;
        const itemQty = item.quantity;

        const tempFilters = {
            ...filters,
            weight: itemWeight,
            totalWeight: itemWeight,
            weightUom: item.weightUom || filters.weightUom,
            volume: itemVolume,
            totalVolume: itemVolume,
            volumeUom: item.volumeUom || filters.volumeUom,
            quantity: itemQty,
            qty: itemQty,
            materialGroup: matGroup,
            materialGroups: matGroup ? [matGroup] : null,
            materialGroupId: item.materialId || filters.materialGroupId,
            ghuid: item.ghuid || null,
            ghuCode: item.ghuCode || null,
            ghuName: item.ghuName || null,
        };

        const { contractRates, contractNTRates } = await fetchContractRatesWithHierarchy(
            contract.rateCharts,
            contract.ntRateCharts,
            tempFilters,
            clientId,
            {
                companyId,
                documentType: filters.documentType || filters.documentTypeLabel || 'BR',
                documentTypeId: filters.documentTypeId,
                type: contract.type,
            }
        );

        const attachMeta = (rate) => ({
            ...rate,
            ghuid: item.ghuid || null,
            ghuCode: item.ghuCode || null,
            ghuName: item.ghuName || null,
            materialGroup: matGroup || rate.materialGroup || null,
            lineWeight: itemWeight,
            lineVolume: itemVolume,
            lineQuantity: itemQty,
        });

        allContractRates.push(...contractRates.map(attachMeta));
        allContractNTRates.push(...contractNTRates.map(attachMeta));
    }

    return {
        contractRates: deduplicatePerOrderRates(allContractRates),
        contractNTRates: deduplicatePerOrderRates(allContractNTRates),
    };
};

const findMatchingPublicContractRate = async (contracts, filters, clientId, companyId) => {
    for (const contract of contracts) {
        if (contract.status?.codeValue !== 'Approved') continue;

        const rateGroups = await resolvePublicContractRates(contract, filters, clientId, companyId);
        if (rateGroups.contractRates.length || rateGroups.contractNTRates.length) {
            return { contract, ...rateGroups };
        }
    }

    return null;
};

const resolveVehicleType = async ({ vehicleType, clientId }) => {
   
    if (!vehicleType) return null;

    const vehicle = await prisma.MST_FLT_Vehicle_Type.findFirst({
        where: {
            clientId,
            vehicleType: {
                equals: vehicleType,
                mode: 'insensitive'
            }
        }
    });

    if (!vehicle) {
        throw AppError.badRequest("Invalid vehicleType");
    }
  
    return vehicle.id;
};

router.post('/contract-rate', requestHandler(async (req) => {

    const apiKey = req.headers.apikey;
    const filters = { ...req.body };

    let contextType = null;
    let responsePayload = null;

    try {
        if (!apiKey) throw AppError.badRequest('API key is required in header');

        // Identify context (customer or vendor)
        const { contextType: type, id, code, clientId, companyId } = await getContextByApiKey(apiKey);
        contextType = type;

        // Validate customerCode / vendorCode
        validateContextCode(contextType, { code }, filters);

        const { serviceId, subServiceId  } = await resolveServiceAndSubService({ ...filters, clientId }, false);
        filters.serviceId = serviceId;
        if (subServiceId) filters.subServiceId = subServiceId;

        delete filters.serviceName;
        delete filters.subServiceName;

        const vehicleTypeId = await resolveVehicleType({
            vehicleType: filters.vehicleType,
            clientId
        });
        
        if (vehicleTypeId) {
            filters.vehicleTypeId = vehicleTypeId;
        }
        
        delete filters.vehicleType;

        const contractType = contextType === 'customer' ? 'SELL' : 'BUY';

        const contracts = await prisma.CNB_Contract_Header.findMany({
            where: {
                isActive: true,
                standardContract: false,
                type: contractType,
                companyId,
                ...(contextType === 'customer' && { customerId: id }),
                ...(contextType === 'vendor' && { vendorId: id }),
                contractStartDate: { lte: new Date(filters.date) },
                contractEndDate: { gte: new Date(filters.date) }
            },
            orderBy: { createdAt: 'desc' },
            include: {
                status: { select: { codeValue: true } },
                rateCharts: {
                    include: {
                        materialType: { select: { nameCode: true } },
                        vehicleType: { select: { vehicleType: true } },
                        service: { select: { nameCode: true } },
                        subService: { select: { name: true } },
                        chargeType: { select: { nameCode: true } },
                        includingChargeType: {
                            select: { chargeType: { select: { nameCode: true } } }
                        },
                        contract: {
                            select: { contractName: true, contractCode: true }
                        }
                    }
                },
                ntRateCharts: {
                    include: {
                        materialType: { select: { nameCode: true } },
                        service: { select: { nameCode: true } },
                        subService: { select: { name: true } },
                        chargeType: { select: { nameCode: true } },
                        includingChargeType: {
                            select: { chargeType: { select: { nameCode: true } } }
                        },
                        contract: {
                            select: { contractName: true, contractCode: true }
                        }
                    }
                }
            }
        });

        const matchedContractRate = await findMatchingPublicContractRate(contracts, filters, clientId, companyId);
        const contract = matchedContractRate?.contract || contracts[0];

        if (contract) {
            if (contract.status.codeValue !== 'Approved') {

                responsePayload = {
                    message: 'Contract is under review',
                    contextType,
                    data: {
                        contractRates: [],
                        contractNTRates: []
                    }
                };
                await logContractRate({
                    apiName: 'CONTRACT_RATE',
                    apiKey,
                    contextType,
                    requestBody: req.body,
                    responseBody: responsePayload,
                    status: 'SUCCESS'
                });
                return responsePayload;
            }
            const { contractRates, contractNTRates } =
                matchedContractRate && matchedContractRate.contract?.id === contract.id
                    ? matchedContractRate
                    : await resolvePublicContractRates(contract, filters, clientId, companyId);

            if (!contractRates.length && !contractNTRates.length) {
                throw AppError.notFound('No contract rate found for given filters');
            }
            responsePayload = {
                message: 'Contract rate(s) found',
                contextType,
                data: { contractRates, contractNTRates }
            };
            await logContractRate({
                apiName: 'CONTRACT_RATE',
                apiKey,
                contextType,
                requestBody: req.body,
                responseBody: responsePayload,
                status: 'SUCCESS'
            });
            return responsePayload;
        } else {
            const fallbackContract = await prisma.CNB_Contract_Header.findFirst({
                where: {
                    isActive: true,
                    standardContract: true,
                    type: contractType,
                    companyId,
                    contractStartDate: { lte: new Date(filters.date) },
                    contractEndDate: { gte: new Date(filters.date) }
                },
                include: {
                    status: { select: { codeValue: true } },
                    rateCharts: {
                        include: {
                            materialType: { select: { nameCode: true } },
                            vehicleType: { select: { vehicleType: true } },
                            service: { select: { nameCode: true } },
                            subService: { select: { name: true } },
                            chargeType: { select: { nameCode: true } },
                            includingChargeType: {
                                select: { chargeType: { select: { nameCode: true } } }
                            },
                            contract: {
                                select: { contractName: true, contractCode: true }
                            }
                        }
                    },
                    ntRateCharts: {
                        include: {
                            materialType: { select: { nameCode: true } },
                            service: { select: { nameCode: true } },
                            subService: { select: { name: true } },
                            chargeType: { select: { nameCode: true } },
                            includingChargeType: {
                                select: { chargeType: { select: { nameCode: true } } }
                            },
                            contract: {
                                select: { contractName: true, contractCode: true }
                            }
                        }
                    }
                }
            });
            if (fallbackContract) {
                if (fallbackContract.status.codeValue !== 'Approved') {
                    logger.warn(`Fallback contract status is ${fallbackContract.status.codeValue}`);
                    responsePayload = {
                        message: 'Standard Contract is under review',
                        contextType,
                        data: {
                            contractRates: [],
                            contractNTRates: []
                        }
                    };
                    await logContractRate({
                        apiName: 'CONTRACT_RATE',
                        apiKey,
                        contextType,
                        requestBody: req.body,
                        responseBody: responsePayload,
                        status: 'SUCCESS'
                    });
                    return responsePayload;
                }
                const { contractRates, contractNTRates } =
                    await resolvePublicContractRates(
                        fallbackContract,
                        filters,
                        clientId,
                        companyId
                    );
                if (contractRates.length || contractNTRates.length) {
                    responsePayload = {
                        message: 'Contract rate(s) found',
                        contextType,
                        data: { contractRates, contractNTRates }
                    };
                    await logContractRate({
                        apiName: 'CONTRACT_RATE',
                        apiKey,
                        contextType,
                        requestBody: req.body,
                        responseBody: responsePayload,
                        status: 'SUCCESS'
                    });
                    return responsePayload;
                }
                logger.warn('No contract rates found for fallback contract');
            } else {
                logger.warn('No fallback contract found');
            }
            throw AppError.notFound('No contract found');
        }
    } catch (error) {
        await logContractRate({
            apiName: 'CONTRACT_RATE',
            apiKey,
            contextType,
            requestBody: req.body,
            responseBody: null,
            status: 'ERROR',
            errorMessage: error.message
        });
        throw error;
    }
}));

router.post('/ewayBill/add', requestHandler(async (req) => {

    if (!req.headers['authkey']) {
        throw AppError.badRequest("API Key is missing");
    }

    if (!req.body) {
        throw AppError.badRequest("Request body is missing");
    }

    if (!config.publicEwayAuthKey) {
        throw AppError.internal("Public eWayBill auth key is not configured");
    }

    const clientKey = req.headers['authkey'];
    if (clientKey !== config.publicEwayAuthKey) {
        throw AppError.unauthorized("Invalid API Key");
    }

    if (!config.publicEwayCreatedBy || !config.publicEwayCreatedById || !config.publicEwayClientId) {
        throw AppError.internal("Public eWayBill creator configuration is incomplete");
    }

    const {body} = req;
    body.data.createdBy = config.publicEwayCreatedBy;
    body.data.createdByRole = config.publicEwayCreatedByRole;
    body.data.clientId = config.publicEwayClientId;
    body.data.createdById = config.publicEwayCreatedById;
    return eWayBillSerivce.addEWayBill(req.prisma, body)
}));

router.post('/getLocation', authService.validate, requestHandler(async (req) => {
    if (!req.body.address) {
        throw AppError.badRequest("Address body is missing");
    }

    const {address} = req.body;
    let executionLog = null;
    let runtimeContext = null;

    try {
        runtimeContext = await resolveLocationRuntimeContext({
            clientId: req.user?.clientId,
            apiKey: req.headers.apikey,
            routePath: '/public/getLocation',
        });

        executionLog = await createApiExecutionLog({
            clientId: runtimeContext.clientId,
            assignment: runtimeContext.assignment,
            routePath: '/public/getLocation',
            requestMeta: {
                routePath: '/public/getLocation',
                inputType: 'ADDRESS',
                address,
                apiOwnerType: runtimeContext.apiOwnerType,
                configSource: runtimeContext.configSource,
                billingSource: runtimeContext.billingSource,
                activeConfigId: runtimeContext.activeConfig?.id || null,
            },
        });

        const response = await got.get(runtimeContext.url, {
            searchParams: {
                address,
                key: runtimeContext.apiKey
            },
            responseType: 'json'
        });

        const body = response.body;

        if (body.status !== "OK" || !body.results || body.results.length === 0) {
            const providerError = normalizeExternalApiConfigValue(body.error_message);
            throw AppError.badRequest(
                `Failed to fetch location data: ${body.status}${providerError ? ` - ${providerError}` : ''}`
            );
        }

        const result = body.results[0];

        const formattedAddress = result.formatted_address;
        const location = result.geometry.location;

        // Extract city, state, country, postal_code
        const components = result.address_components;

        const getComponent = (type) => {
            const matchingComponent = components.find((component) => component.types.includes(type));
            return matchingComponent ? matchingComponent.long_name : null;
        };

        const city = getComponent("locality");
        const district = getComponent("administrative_area_level_2");
        const state = getComponent("administrative_area_level_1");
        const country = getComponent("country");
        const postalCode = getComponent("postal_code");

        const payload = {
            message: 'Location',
            data: {
                formattedAddress,
                location,
                city,
                district,
                state,
                country,
                postalCode
            }

        };

        await finalizeApiExecutionLog(executionLog.id, {
            status: 'SUCCESS',
            startedAt: executionLog.startedAt,
            responseMeta: {
                routePath: '/public/getLocation',
                providerStatus: body.status,
                configSource: runtimeContext.configSource,
                billingSource: runtimeContext.billingSource,
            },
        });

        return payload;

    } catch (e) {
        if (executionLog) {
            await finalizeApiExecutionLog(executionLog.id, {
                status: 'FAILED',
                startedAt: executionLog.startedAt,
                responseMeta: {
                    routePath: '/public/getLocation',
                    configSource: runtimeContext?.configSource || null,
                    billingSource: runtimeContext?.billingSource || null,
                },
                errorMessage: e.message,
            });
        }
        logger.error(`Error fetching location: ${e.message}`);
        throw e instanceof AppError ? e : AppError.internal(`Error fetching location: ${e.message}`);
    }
}));

router.post('/getKilometer', authService.validate, requestHandler(async (req) => {
    if (!req.body.origins || !req.body.destinations || !req.body.mode) {
        throw AppError.badRequest("Address body is missing");
    }

    const {origins, destinations, mode} = req.body;
    let executionLog = null;
    let runtimeContext = null;

    try {
        runtimeContext = await resolveLocationRuntimeContext({
            clientId: req.user?.clientId,
            apiKey: req.headers.apikey,
            routePath: '/public/getKilometer',
        });

        executionLog = await createApiExecutionLog({
            clientId: runtimeContext.clientId,
            assignment: runtimeContext.assignment,
            routePath: '/public/getKilometer',
            requestMeta: {
                routePath: '/public/getKilometer',
                inputType: 'DISTANCE_MATRIX',
                origins,
                destinations,
                mode,
                apiOwnerType: runtimeContext.apiOwnerType,
                configSource: runtimeContext.configSource,
                billingSource: runtimeContext.billingSource,
                activeConfigId: runtimeContext.activeConfig?.id || null,
            },
        });

        const normalizedMode = String(mode || 'driving').toLowerCase();

        const response = await got.get(runtimeContext.url, {
            searchParams: {
                origins,
                destinations,
                mode: normalizedMode,
                key: runtimeContext.apiKey
            },
            responseType: 'json'
        });

        const body = response.body;

        if (body.status !== "OK") {
            const providerError = normalizeExternalApiConfigValue(body.error_message);
            throw AppError.badRequest(
                `Distance Matrix API error: ${body.status}${providerError ? ` - ${providerError}` : ''}`
            );
        }

        const element = body.rows?.[0]?.elements?.[0];

        if (!element || element.status !== "OK") {
            const parseLatLng = (str) => {
                if (!str || typeof str !== 'string') return null;
                const parts = str.split(',').map(s => parseFloat(s.trim()));
                if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
                    return { lat: parts[0], lng: parts[1] };
                }
                return null;
            };

            const p1 = parseLatLng(origins);
            const p2 = parseLatLng(destinations);

            if (p1 && p2) {
                const R = 6371;
                const dLat = (p2.lat - p1.lat) * (Math.PI / 180);
                const dLng = (p2.lng - p1.lng) * (Math.PI / 180);
                const a =
                    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                    Math.cos(p1.lat * (Math.PI / 180)) * Math.cos(p2.lat * (Math.PI / 180)) *
                    Math.sin(dLng / 2) * Math.sin(dLng / 2);
                const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                const kilometers = Math.round(R * c * 100) / 100;
                const meters = Math.round(kilometers * 1000);

                const payload = {
                    message: 'Location (Calculated Fallback)',
                    data: {
                        origin: origins,
                        destination: destinations,
                        distance: {
                            text: `${kilometers} km`,
                            value: meters,
                            kilometers: kilometers
                        },
                        duration: {
                            text: `${Math.round(kilometers / 50 * 60)} mins`,
                            value: Math.round(kilometers / 50 * 3600)
                        }
                    }
                };

                await finalizeApiExecutionLog(executionLog.id, {
                    status: 'SUCCESS',
                    startedAt: executionLog.startedAt,
                    responseMeta: {
                        routePath: '/public/getKilometer',
                        providerStatus: element?.status || 'ZERO_RESULTS_FALLBACK',
                        configSource: runtimeContext.configSource,
                        billingSource: runtimeContext.billingSource,
                    },
                });

                return payload;
            }

            throw AppError.badRequest(`No route found between origin and destination: ${element?.status || 'ZERO_RESULTS'}. Please verify origin and destination values.`);
        }

        const distanceInKm = element.distance.value / 1000;
        const payload = {
            message: 'Location',
            data: {
                origin: body.origin_addresses[0],
                destination: body.destination_addresses[0],
                distance: {
                    text: element.distance.text,
                    value: element.distance.value,
                    kilometers: distanceInKm
                },
                duration: {
                    text: element.duration.text,
                    value: element.duration.value
                }
            }

        };

        await finalizeApiExecutionLog(executionLog.id, {
            status: 'SUCCESS',
            startedAt: executionLog.startedAt,
            responseMeta: {
                routePath: '/public/getKilometer',
                providerStatus: body.status,
                configSource: runtimeContext.configSource,
                billingSource: runtimeContext.billingSource,
            },
        });

        return payload;
    } catch (e) {
        if (executionLog) {
            await finalizeApiExecutionLog(executionLog.id, {
                status: 'FAILED',
                startedAt: executionLog.startedAt,
                responseMeta: {
                    routePath: '/public/getKilometer',
                    configSource: runtimeContext?.configSource || null,
                    billingSource: runtimeContext?.billingSource || null,
                },
                errorMessage: e.message,
            });
        }
        logger.error(`Error fetching kilometer: ${e.message}`);
        throw e instanceof AppError ? e : AppError.internal(`Error fetching kilometer: ${e.message}`);
    }
}));

/**
 * @swagger
 * /public/questionnaire/{id}:
 *   post:
 *     summary: Get public questionary response details by response token
 *     tags: [Public]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Questionary response id/token from public form link
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 25
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               include:
 *                 type: object
 *               select:
 *                 type: object
 *           example:
 *             page: 1
 *             limit: 25
 *             sortBy: createdAt
 *             sortOrder: desc
 *             include:
 *               inspectionFormConfig:
 *                 select:
 *                   heading: true
 *                   title: true
 *               questionaryConfig: true
 *     responses:
 *       200:
 *         description: Questionary response fetched successfully
 *
 *   put:
 *     summary: Submit public questionary response by response token
 *     tags: [Public]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Questionary response id/token from public form link
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               responses:
 *                 oneOf:
 *                   - type: object
 *                   - type: array
 *               remarks:
 *                 type: string
 *     responses:
 *       200:
 *         description: Questionary response submitted successfully
 */
const getQuestionaryResponsePublic = requestHandler(async (req) => {
    const token = String(req.params.id || '').trim();
    if (!token) {
        throw AppError.badRequest('questionary response token is required');
    }

    const hasInspectionFormConfigAlias = isPlainObject(req.body?.include)
        && Object.prototype.hasOwnProperty.call(req.body.include, 'inspectionFormConfig');

    const include = normalizePublicQuestionaryInclude(req.body?.include);
    const select = isPlainObject(req.body?.select) ? req.body.select : null;

    const record = await prisma.MST_CFG_QuestionaryResponse.findFirst({
        where: buildQuestionaryResponseWhereByToken(token),
        ...(include ? { include } : {}),
        ...(!include && select ? { select } : {}),
    });

    if (!record) {
        throw AppError.notFound('Questionary response link not found');
    }

    const lang = (req.headers['lang'] || req.headers['accept-language'] || 'en').toLowerCase();
    const isHindi = lang === 'hi';
    let resolvedConfig = record.questionaryConfig || null;
    if (resolvedConfig && isHindi) {
        resolvedConfig = {
            ...resolvedConfig,
            heading: resolvedConfig.headingHi || resolvedConfig.heading,
            title: resolvedConfig.titleHi || resolvedConfig.title,
            sections: resolvedConfig.sectionsHi || resolvedConfig.sections,
        };
    }

    const responseData = {
        id: record.id,
        ...(record.name ? { name: record.name } : {}),
        ...(record.email ? { email: record.email } : {}),
        ...(record.mobile ? { mobile: record.mobile } : {}),
        ...(record.lastResponseDate ? { lastResponseDate: record.lastResponseDate } : {}),
        ...(record.inspectionDate ? { inspectionDate: record.inspectionDate } : {}),
        responses: record.responses,
        questionaryConfig: resolvedConfig,
        ...(hasInspectionFormConfigAlias && resolvedConfig
            ? { inspectionFormConfig: resolvedConfig }
            : {}),
    };

    return {
        message: 'Questionary response fetched successfully',
        data: responseData,
    };
});

const submitQuestionaryResponsePublic = requestHandler(async (req) => {
    const token = String(req.params.id || '').trim();
    if (!token) {
        throw AppError.badRequest('questionary response token is required');
    }

    const payload = extractQuestionaryResponsePayload(req.body || {});
    if (payload === undefined || payload === null) {
        throw AppError.badRequest('responses is required');
    }

    const existingResponse = await prisma.MST_CFG_QuestionaryResponse.findFirst({
        where: buildQuestionaryResponseWhereByToken(token),
        include: {
            questionaryConfig: {
                select: {
                    id: true,
                    clientId: true,
                },
            },
        },
    });

    if (!existingResponse) {
        throw AppError.notFound('Questionary response link not found');
    }

    const submissionStatus = await resolveQuestionarySubmissionStatus(existingResponse.questionaryConfig?.clientId || 1000);

    const updated = await prisma.MST_CFG_QuestionaryResponse.update({
        where: { id: existingResponse.id },
        data: {
            responses: payload,
            inspectionDate: new Date(),
            ...(req.body?.remarks !== undefined ? { remarks: req.body.remarks } : {}),
            ...(req.body?.name !== undefined ? { name: req.body.name } : {}),
            ...(req.body?.email !== undefined ? { email: req.body.email } : {}),
            ...(req.body?.contactNo !== undefined ? { mobile: req.body.contactNo } : {}),
            ...(req.body?.mobile !== undefined ? { mobile: req.body.mobile } : {}),
            ...(req.body?.lastResponseDate ? { lastResponseDate: new Date(req.body.lastResponseDate) } : {}),
            ...(submissionStatus?.id ? { statusId: submissionStatus.id } : {}),
        },
        select: {
            id: true,
            questionaryConfigId: true,
            responseLink: true,
            statusId: true,
            inspectionDate: true,
        },
    });

    return {
        message: 'Questionary response submitted successfully',
        data: updated,
    };
});

router.put('/questionnaire/:id', submitQuestionaryResponsePublic);

router.post('/submitQuestionaryResponse/:id', submitQuestionaryResponsePublic);

router.post('/questionnaire/:id', getQuestionaryResponsePublic);

router.post('/otpGenerate', otpRateLimiter, requestHandler(async (req) => {
    const {mobile, purpose} = req.body;

    if (!mobile) {
        throw AppError.badRequest('Mobile number is required');
    }

    const normalizedPurpose = requireResetPurpose(purpose);

    let user = await getActiveUserByMobile(mobile);

    if (!user) {
        throw AppError.notFound('User not found');
    }

    // Step 2: Generate OTP
    const otp = generateOtp();
    const otpExpiry = getOtpExpiry();
    const hashedOtp = await hashSecret(buildPurposeBoundOtp(normalizedPurpose, otp));

    await sms.sendSms(mobile, otp);
    await whatsapp.sendWhatsAppMtalkOtp(mobile, otp);
    await prisma.MST_ADM_User.update({
        where: {id: user.id},
        data: {
            otp: hashedOtp,
            otpExpiry,
        }
    });

    return {
        message: 'Otp Generated successfully',
        otpExpiry,
        purpose: normalizedPurpose
    }

}))

router.post('/verify-otp', requestHandler(async (req, res) => {
    const {mobile, otp, purpose} = req.body;

    if (!mobile || !otp) {
        throw AppError.badRequest('Mobile number and OTP are required');
    }

    // Step 1: Fetch user by mobile
    const user = await getActiveUserByMobile(mobile, {
        id: true,
        otp: true,
        otpExpiry: true,
    });

    if (!user) {
        throw AppError.notFound('User not found');
    }

    // Step 2: Check OTP validity
    if (!user.otp || !user.otpExpiry) {
        throw AppError.badRequest('OTP not generated');
    }

    const now = new Date();
    if (user.otpExpiry < now) {
        await prisma.MST_ADM_User.update({
            where: {id: user.id},
            data: {
                otp: null,
                otpExpiry: null
            }
        });
        throw AppError.badRequest('OTP expired');
    }

    const effectivePurpose = requireResetPurpose(purpose);
    const isOtpMatch = await compareSecret(buildPurposeBoundOtp(effectivePurpose, otp), user.otp);
    if (!isOtpMatch) {
        throw AppError.badRequest('Invalid OTP');
    }

    await prisma.MST_ADM_User.update({
        where: {id: user.id},
        data: {
            otp: null,
            otpExpiry: null
        }
    });

    const resetToken = buildResetFlowToken({
        userId: user.id,
        mobile,
        purpose: effectivePurpose,
    });

    return {
        message: 'Otp verified successfully',
        data: {
            resetToken,
            expiresIn: RESET_FLOW_TOKEN_EXPIRY,
        }
    }

}));

router.post('/forgot-password', requestHandler(async (req, res) => {
    const {mobile, password, iv, resetToken} = req.body;

    if (!mobile || !password || !resetToken) {
        throw AppError.badRequest('Mobile number and new password with OTP or resetToken are required');
    }

    // Step 1: Check if user exists
        const decoded = verifyResetFlowToken(resetToken, {
            mobile,
            purpose: 'FORGOT_PASSWORD',
        });
        const user = await getActiveUserById(decoded.userId);
        if (!user) {
            throw AppError.notFound('User not found');
        }

        let decryptedPassword;
        try {
            decryptedPassword = await commonUtils.decryptPassword(password, iv);
        } catch (err) {
            throw AppError.badRequest(getLabel('', Label.INVALID_PASSWORD));
        }

        const hashedPassword = await bcrypt.hash(decryptedPassword, 10);

        await prisma.MST_ADM_User.update({
            where: {id: user.id},
            data: {
                pwdHash: hashedPassword,
                otp: null,
                otpExpiry: null
            }
        });

        await authService.logoutAllSessions(user.id);

        return {
            message: 'Password updated successfully'
        };
}));

router.post('/loginOtpGenerate', otpRateLimiter, requestHandler(async (req) => {
    const {mobile} = req.body;

    if (!mobile) {
        throw AppError.badRequest('Mobile number is required');
    }

    let user = await getActiveUserByMobile(mobile);

    if (!user) {
        throw AppError.notFound('User not found');
    }

    // Step 2: Generate OTP
    const otp = generateOtp();
    const loginOtpExpiry = getOtpExpiry();
    const hashedOtp = await hashSecret(otp);

    await sms.sendSms(mobile, otp);
    await whatsapp.sendWhatsAppMtalkOtp(mobile, otp);
    await prisma.MST_ADM_User.update({
        where: {id: user.id},
        data: {
            loginOtp: hashedOtp,
            loginOtpExpiry,
        }
    });

    return {
        message: 'Otp Generated successfully',
        loginOtpExpiry
    }

}))

router.post('/forgot-mpin', requestHandler(async (req) => {
    const { mobile, mpin, iv, resetToken } = req.body;

    if (!mobile || !mpin ||  !resetToken) {
        throw AppError.badRequest('Mobile number and MPIN with OTP or resetToken are required');
    }

    // Step 1: Find user
        const decoded = verifyResetFlowToken(resetToken, {
            mobile,
            purpose: 'FORGOT_MPIN',
        });
        const user = await getActiveUserById(decoded.userId);
        if (!user) {
            throw AppError.notFound('User not found');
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

        const hashedMpin = await hashSecret(decryptedMpin);

        await prisma.MST_ADM_User.update({
            where: { id: user.id },
            data: {
                mpin: hashedMpin,
                otp: null,
                otpExpiry: null
            }
        });

        await authService.logoutAllSessions(user.id);

        return {
            message: 'MPIN updated successfully'
        };
}));

router.post('/bulk-upload-excel', upload.single('file'), requestHandler(async (req) => {
    if (!req.file) {
        throw AppError.badRequest('No file uploaded');
    }

    const filePath = req.file.path;
    const fileExt = path.extname(req.file.originalname).toLowerCase();

    const body = {
        processType: req.body.processType || 'onhandinventory',
        clientId: req.body.clientId || 1000,
        createdBy: req.body.createdBy || 'public',
        createdById: req.body.createdById || 'public',
        createdByRole: req.body.createdByRole || 'public',
        companyId: req.headers['company'] || req.body.companyId,
        fileType: fileExt
    };

    const result = await bulkUploadService.verifyExcel({ filePath, body });

    return ok({
        status:       result.status,
        bulkUploadId: result.bulkUploadId,
        tempId:       result.tempId,
        fileName:     result.fileName,
        filePath:     result.filePath,
        totalRows:    result.totalRows,
        errorCount:   result.errorCount,
        successCount: result.successCount,
        rows:         result.rows
    }, result.message);
}));

router.get('/api-docs/elogistics', requestHandler(async () => {
    if (!fs.existsSync(apiDocFilePath)) {
        throw AppError.notFound('API documentation file not found');
    }

    const content = await fs.promises.readFile(apiDocFilePath, 'utf8');
    return {
        message: 'API documentation fetched successfully',
        data: {
            fileName: 'API-Documentation.md',
            contentType: 'text/markdown; charset=utf-8',
            content
        }
    };
}));

router.get('/api-docs/userGuide', requestHandler(async (req) => {
    if (!fs.existsSync(userGuideFilePath)) {
        throw AppError.notFound('User guide file not found');
    }

    const downloadUrl = buildDownloadUrl(req);

    return {
        message: 'User guide fetched successfully',
        data: {
            fileName: userGuideFileName,
            contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            url: downloadUrl,
        },
    };
}));

router.get('/api-docs/userGuide/download', (req, res, next) => {
    if (!fs.existsSync(userGuideFilePath)) {
        return next(AppError.notFound('User guide file not found'));
    }

    res.download(userGuideFilePath, userGuideFileName, (err) => {
        if (err && !res.headersSent) {
            return next(err);
        }
    });
});

module.exports = router;
