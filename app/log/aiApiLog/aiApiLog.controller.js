const router = require('express').Router();
const { requestHandler } = require('../../shared/http/reqHandler');
const authService = require("../../auth/auth.service");
const {
    fetchAllData,
    fetchById
} = require("../../shared/helpers/masterCreator")({table:'SU_AI_ApiLog'});
const AppError = require('../../shared/errors/AppError');
const { resolveSignedUrl } = require('../../shared/files/signedUrlResolver');

/**
 * @swagger
 * components:
 *   schemas:
 *     SU_AI_ApiLog:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         apiName:
 *           type: string
 *         apiKey:
 *           type: string
 *           nullable: true
 *         contextType:
 *           type: string
 *           nullable: true
 *         requestBody:
 *           type: object
 *         responseBody:
 *           type: object
 *           nullable: true
 *         output:
 *           type: string
 *           nullable: true
 *           description: Main extracted/classified result saved from AI response
 *         status:
 *           type: string
 *           description: SUCCESS | ERROR
 *         errorMessage:
 *           type: string
 *           nullable: true
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           nullable: true
 *         userId:
 *           type: string
 *           nullable: true
 *         userName:
 *           type: string
 *           nullable: true
 *         userRole:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 */

/**
 * @swagger
 * tags:
 *   name: AI API Log
 *   description: AI API Log search and detail endpoints
 */

/**
 * @swagger
 * /aiApiLog/search-aiApiLog:
 *   post:
 *     summary: Search AI API logs
 *     tags: [AI API Log]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               apiName:
 *                 type: string
 *               clientId:
 *                 type: integer
 *                 description: Reference to Billing Party
 *     responses:
 *       200:
 *         description: List of AI API logs
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/SU_AI_ApiLog'
 */

/**
 * @swagger
 * /aiApiLog/details-aiApiLog/{id}:
 *   post:
 *     summary: Get AI API log details by ID
 *     tags: [AI API Log]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: AI API Log ID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: AI API log detail
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   $ref: '#/components/schemas/SU_AI_ApiLog'
 *       404:
 *         description: Log not found
 */

router.all("*" , authService.validate);

router.post('/search-aiApiLog', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-aiApiLog/:id', requestHandler(async (req, res) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    req.params.id && (req.body.id = req.params.id);
    const log = await fetchById(req, req.params.id);
    if (!log) {
        throw AppError.notFound('Log not found');
    }

    try {
        const logData = log.data && log.data.data ? log.data.data : null;

        if (logData) {
            if (logData.requestBody && logData.requestBody.imagePath) {
                log.data.data.requestBody.imagePath = await resolveSignedUrl(logData.requestBody.imagePath);
            }
        }

        return log; 
    } catch (error) {
        throw AppError.internal('Error processing log attachments', { cause: error });
    }
}));

module.exports = router;


