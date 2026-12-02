const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const rateFormulaService = require("./rateFormula.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData,
} = require("../../../../shared/helpers/masterCreator")({ table: "MST_CFG_Rate_Formula" });

/**
 * @swagger
 * components:
 *   schemas:
 *     RateFormulaToken:
 *       type: object
 *       required:
 *         - type
 *         - value
 *       properties:
 *         type:
 *           type: string
 *           enum: [field, operator, number]
 *           example: field
 *         value:
 *           type: string
 *           example: rate
 *         display:
 *           type: string
 *           example: Rate
 *     RateFormula:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         documentTypeId:
 *           type: string
 *           format: uuid
 *         documentType:
 *           type: object
 *           nullable: true
 *         type:
 *           type: string
 *           enum: [BUY, SELL]
 *           example: BUY
 *         rateBasis:
 *           type: string
 *           example: Per Km
 *         tokens:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RateFormulaToken'
 *         formulaText:
 *           type: string
 *           example: Rate x Quantity
 *         clientId:
 *           type: integer
 *         companyId:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *     RateFormulaCreate:
 *       type: object
 *       required:
 *         - documentTypeId
 *         - type
 *         - rateBasis
 *         - tokens
 *       properties:
 *         documentTypeId:
 *           type: string
 *           format: uuid
 *           description: General Code ID for document type.
 *         type:
 *           type: string
 *           enum: [BUY, SELL]
 *           example: BUY
 *         rateBasis:
 *           type: string
 *           example: Per Km
 *         tokens:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/RateFormulaToken'
 *         formulaText:
 *           type: string
 *           description: Optional. If not sent, it is built from token display/value.
 *           example: Rate x Quantity
 *       example:
 *         documentTypeId: "9feaab9a-ddf3-46f9-babe-9aced3a32296"
 *         type: BUY
 *         rateBasis: "Per Km"
 *         tokens:
 *           - type: field
 *             value: rate
 *             display: Rate
 *           - type: operator
 *             value: "*"
 *             display: "x"
 *           - type: field
 *             value: quantity
 *             display: Quantity
 *         formulaText: "Rate x Quantity"
 *     RateFormulaBulkCreate:
 *       oneOf:
 *         - $ref: '#/components/schemas/RateFormulaCreate'
 *         - type: array
 *           items:
 *             $ref: '#/components/schemas/RateFormulaCreate'
 *         - type: object
 *           properties:
 *             data:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/RateFormulaCreate'
 */

/**
 * @swagger
 * tags:
 *   name: Rate Formula
 *   description: Rate formula configuration APIs
 */

/**
 * @swagger
 * paths:
 *   /rateFormula/search-rateFormula:
 *     post:
 *       summary: Search rate formulas
 *       tags: [Rate Formula]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: false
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
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     documentTypeId: "9feaab9a-ddf3-46f9-babe-9aced3a32296"
 *                     type: BUY
 *                     rateBasis: "Per Km"
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     documentType: true
 *       responses:
 *         200:
 *           description: Rate formula list
 *
 *   /rateFormula/details-rateFormula/{id}:
 *     post:
 *       summary: Get rate formula by ID
 *       tags: [Rate Formula]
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
 *           description: Rate formula details
 *
 *   /rateFormula/add-rateFormula:
 *     post:
 *       summary: Add one or multiple rate formulas
 *       tags: [Rate Formula]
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
 *               $ref: '#/components/schemas/RateFormulaBulkCreate'
 *             examples:
 *               single:
 *                 summary: Single formula
 *                 value:
 *                   documentTypeId: "9feaab9a-ddf3-46f9-babe-9aced3a32296"
 *                   rateBasis: "Per Km"
 *                   tokens:
 *                     - type: field
 *                       value: rate
 *                       display: Rate
 *                     - type: operator
 *                       value: "*"
 *                       display: "x"
 *                     - type: field
 *                       value: quantity
 *                       display: Quantity
 *                   formulaText: "Rate x Quantity"
 *               multiple:
 *                 summary: Multiple formulas
 *                 value:
 *                   - documentTypeId: "9feaab9a-ddf3-46f9-babe-9aced3a32296"
 *                     type: BUY
 *                     rateBasis: "Per Km"
 *                     tokens:
 *                       - type: field
 *                         value: rate
 *                         display: Rate
 *                       - type: operator
 *                         value: "*"
 *                         display: "x"
 *                       - type: field
 *                         value: quantity
 *                         display: Quantity
 *                     formulaText: "Rate x Quantity"
 *                   - documentTypeId: "1a7b79db-989b-4ba6-bc31-b855d9a1ae2a"
 *                     type: SELL
 *                     rateBasis: "Per Ton"
 *                     tokens:
 *                       - type: field
 *                         value: rate
 *                         display: Rate
 *                       - type: operator
 *                         value: "+"
 *                         display: "+"
 *                       - type: field
 *                         value: quantity
 *                         display: Quantity
 *                       - type: operator
 *                         value: "*"
 *                         display: "x"
 *                       - type: field
 *                         value: weight
 *                         display: Weight
 *                     formulaText: "Rate + Quantity x Weight"
 *       responses:
 *         200:
 *           description: Rate formula created
 *
 *   /rateFormula/update-rateFormula/{id}:
 *     put:
 *       summary: Update rate formula by ID
 *       tags: [Rate Formula]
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
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateFormulaCreate'
 *       responses:
 *         200:
 *           description: Rate formula updated
 *
 *   /rateFormula/delete-rateFormula/{id}:
 *     delete:
 *       summary: Soft delete rate formula by ID or bulk IDs
 *       tags: [Rate Formula]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                 ids:
 *                   type: array
 *                   items:
 *                     type: string
 *       responses:
 *         200:
 *           description: Rate formula deleted
 */

router.all("*", authService.validate);

router.post("/search-rateFormula", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-rateFormula/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = [req.user.clientId, 1000];
        req.body.companyId = [req.headers['company'], ""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-rateFormula", requestHandler((req) => {
    const companyId = req.headers['company'] || req.headers['companyid'] || req.user?.companyId;
    return rateFormulaService.addData(req.body, req.user, companyId);
}));

router.put("/update-rateFormula/:id", requestHandler((req) => {
    const companyId = req.headers['company'] || req.headers['companyid'] || req.user?.companyId;
    return rateFormulaService.updateData(req.params.id, req.body, req.user, companyId);
}));

router.delete("/delete-rateFormula/:id?", requestHandler(softDeleteData));

module.exports = router;
