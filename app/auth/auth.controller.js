const router = require('express').Router();
const { requestHandler } = require('../shared/http/reqHandler');
const authService = require('./auth.service');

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
 *     Login:
 *       type: object
 *       required:
 *         - userId
 *         - password
 *       properties:
 *         userId:
 *           type: string
 *           example: superadmin@gmail.com
 *         password:
 *           type: string
 *           description: Encrypted password. Preferred format is "<ivBase64>:<cipherBase64>". Legacy separate `iv` is still supported.
 *           example: "K4RQbNMIV6GTWGZjbHvD+A==:m1K2H5m6X5w0lK3iYhQ6rw=="
 *         iv:
 *           type: string
 *           description: Optional legacy IV. Not required when password already contains IV inline.
 *         logoutSessionId:
 *           type: string
 *           description: Optional active session ID to terminate when active sessions limit is reached, allowing immediate login.
 *     UserData:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         email:
 *           type: string
 *         userId:
 *           type: string
 *         mobile:
 *           type: string
 *         hasMpin:
 *           type: boolean
 *           description: Indicates whether the user has already set an MPIN.
 *         lastLogin:
 *           type: string
 *           format: date-time
 *         isVendor:
 *           type: boolean
 *           example: false
 *         vendorId:
 *           type: string
 *           example: "uuid-vendor-id"
 *         isCustomer:
 *           type: boolean
 *           example: true
 *         customerId:
 *           type: string
 *           example: "uuid-customer-id"
 *     LoginResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         data:
 *           type: object
 *           properties:
 *             userData:
 *               $ref: '#/components/schemas/UserData'
 *             token:
 *               type: string
 *             isVendor:
 *               type: boolean
 *             vendorId:
 *               type: string
 *             isCustomer:
 *               type: boolean
 *             customerId:
 *               type: string
 *     LogoutResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *           example: Logged Out
 *     ActiveSession:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         sessionToken:
 *           type: string
 *         device:
 *           type: string
 *         platform:
 *           type: string
 *         loginSource:
 *           type: string
 *         timestamp:
 *           type: string
 *           format: date-time
 *         expiresAt:
 *           type: string
 *           format: date-time
 *         ipAddress:
 *           type: string
 *         lastActivityAt:
 *           type: string
 *           format: date-time
 *         isCurrentSession:
 *           type: boolean
 *     ActiveSessionsResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         data:
 *           type: object
 *           properties:
 *             total:
 *               type: integer
 *             sessions:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/ActiveSession'
 *     LoginSessionLimitResponse:
 *       type: object
 *       properties:
 *         status:
 *           type: string
 *           example: success
 *         message:
 *           type: string
 *           example: Maximum active session limit reached. Please logout from an active session to continue.
 *         data:
 *           type: object
 *           properties:
 *             maxSessionsReached:
 *               type: boolean
 *               example: true
 *             sessionLimitExceeded:
 *               type: boolean
 *               example: true
 *             maxActiveSessions:
 *               type: integer
 *               example: 5
 *             totalActiveSessions:
 *               type: integer
 *               example: 5
 *             sessionActionToken:
 *               type: string
 *               example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *             activeSessions:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/ActiveSession'
 *     LogoutSessionByTokenRequest:
 *       type: object
 *       required:
 *         - sessionId
 *         - sessionActionToken
 *       properties:
 *         sessionId:
 *           type: string
 *           example: "4a25c13b-9e42-42da-9192-3bc3a1c89012"
 *         sessionActionToken:
 *           type: string
 *           example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 */

/**
 * @swagger
 * tags:
 *  name: Auth
 *  description: Authentication related APIs
 */

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Login to the system
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Login'
 *     responses:
 *       200:
 *         description: Login successful or active session limit reached
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: '#/components/schemas/LoginResponse'
 *                 - $ref: '#/components/schemas/LoginSessionLimitResponse'
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     summary: Logout from the system
 *     tags: [Auth]
 *     security:
 *     - TokenAuth: []
 *     - CompanyHeader: []
 *     - RoleHeader: []
 *     - BranchHeader: []
 *     responses:
 *       200:
 *         description: Logout successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LogoutResponse'
 *       401:
 *         description: Unauthorized - token missing or invalid
 */

/**
 * @swagger
 * /auth/active-sessions:
 *   get:
 *     summary: Get active sessions of logged-in user
 *     tags: [Auth]
 *     security:
 *     - TokenAuth: []
 *     responses:
 *       200:
 *         description: Active sessions fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ActiveSessionsResponse'
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /auth/logout-session/{sessionId}:
 *   post:
 *     summary: Logout a specific active session
 *     tags: [Auth]
 *     security:
 *     - TokenAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Session logged out successfully
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Active session not found
 */

/**
 * @swagger
 * /auth/logout-all-sessions:
 *   post:
 *     summary: Logout all active sessions of logged-in user
 *     tags: [Auth]
 *     security:
 *     - TokenAuth: []
 *     responses:
 *       200:
 *         description: Logged out from all sessions
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /auth/switch-role:
 *   post:
 *     summary: Switch user role
 *     tags: [Auth]
 *     security:
 *     - TokenAuth: []
 *     - CompanyHeader: []
 *     - RoleHeader: []
 *     - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               roleId:
 *                 type: string
 *                 example: "role-id-123"
 *     responses:
 *       200:
 *         description: Role switched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 */

router.post('/login', requestHandler(async (req) => {
    const { body, cookies, headers, clientIp } = req;
    return authService.login(body, cookies, headers, clientIp);
}));

router.post('/switch-role', authService.validate, requestHandler(async (req) => {
    const { body, user, headers } = req;
    return authService.switchRole(body, user, headers);
}));

router.post('/logout', requestHandler(async (req) => {
    const { cookies, headers } = req;
    return authService.logout(cookies, headers);
}));

router.get('/active-sessions', authService.validate, requestHandler(async (req) => {
    return authService.getActiveSessions(req.user.id, req.token);
}));

router.post('/logout-session/:sessionId', authService.validate, requestHandler(async (req) => {
    return authService.logoutSessionById(req.user.id, req.params.sessionId);
}));

/**
 * @swagger
 * /auth/logout-session-by-token:
 *   post:
 *     summary: Logout an active session using temporary sessionActionToken returned from login limit response
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LogoutSessionByTokenRequest'
 *     responses:
 *       200:
 *         description: Session logged out successfully
 *       400:
 *         description: Bad request (missing required fields)
 *       401:
 *         description: Unauthorized or expired sessionActionToken
 *       404:
 *         description: Active session not found
 */
router.post('/logout-session-by-token', requestHandler(async (req) => {
    return authService.logoutSessionByActionToken(req.body);
}));

router.post('/logout-all-sessions', authService.validate, requestHandler(async (req) => {
    const message = await authService.logoutAllSessions(req.user.id);
    return { message };
}));

// Temporarily disabled to prevent unauthenticated super-admin creation.
// router.post('/createSuperAdmin', requestHandler(async (req) => {
//     return authService.createSuperAdmin(req.body);
// }));

router.get('/ui-labels', authService.validate, requestHandler(async (req) => {
    return authService.getUiLabels(req.lang);
}));

router.post('/change-language', authService.validate, requestHandler(async (req) => {
    return authService.changeLanguage({
        userId: req.user.id,
        roleId: req.headers['role'] || req.user.defaultRoleId,
        langCode: req.body.langCode,
        headers: req.headers,
    });
}));

module.exports = router;
