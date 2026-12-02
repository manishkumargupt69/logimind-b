const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData: fetchAllMaterialAgainstJobsheet,
    fetchById: fetchMaterialAgainstJobsheetById,
} = require("../../../../shared/helpers/masterCreator")({
    table: 'FLT_Material_Against_Jobsheet'
});

/**
 * @swagger
 * tags:
 *   name: MaterialAgainstJobsheet
 *   description: Material tracking against job sheet
 *
 * components:
 *   schemas:
 *     MaterialAgainstJobsheet:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         jobSheetId:
 *           type: string
 *           format: uuid
 *         materialRequestId:
 *           type: string
 *           format: uuid
 *         lineNo:
 *           type: integer
 *         storeId:
 *           type: string
 *           format: uuid
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         itemId:
 *           type: string
 *           format: uuid
 *         status:
 *           type: string
 *           example: Pending
 *         requiredQty:
 *           type: number
 *         approvedQty:
 *           type: number
 *         issuedQty:
 *           type: number
 *         balanceQty:
 *           type: number
 *         consumedQty:
 *           type: number
 *         returnedQty:
 *           type: number
 *         toBeReturnedQty:
 *           type: number
 *
 * /materialAgainstJobsheet/search-material-against-jobSheet:
 *   post:
 *     summary: Search materials against job sheet
 *     tags: [MaterialAgainstJobsheet]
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
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               search:
 *                 type: object
 *               filters:
 *                 type: object
 *     responses:
 *       200:
 *         description: Material list loaded successfully
 *
 * /materialAgainstJobsheet/details-material-against-jobSheet/{id}:
 *   post:
 *     summary: Get material-against-jobSheet details by ID
 *     tags: [MaterialAgainstJobsheet]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Material details loaded successfully
 */

router.all('*', authService.validate);

router.post('/search-material-against-jobSheet', (req, res, next) => {
    return requestHandler(fetchAllMaterialAgainstJobsheet)(req, res, next);
});

router.post('/details-material-against-jobSheet/:id', (req, res, next) => {
    return requestHandler(fetchMaterialAgainstJobsheetById)(req, res, next);
});

module.exports = router;
