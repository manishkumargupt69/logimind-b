const router = require('express').Router();
const authService = require('../../../../auth/auth.service');
const { requestHandler } = require('../../../../shared/http/reqHandler');
const { fetchAllData, fetchById } = require('../../../../shared/helpers/masterCreator')({ table: 'FLT_Trip_Budget_Assignment' });
const tripBudgetAssignmentService = require('./tripBudgetAssignment.service');

/**
 * @swagger
 * components:
 *   schemas:
 *     FLT_Trip_Budget_Assignment:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         tripAdvBudgetReqID:
 *           type: string
 *         tripId:
 *           type: string
 *         tripNo:
 *           type: string
 *         tripNumber:
 *           type: string
 *         vehicleNumber:
 *           type: string
 *         driver:
 *           type: string
 *         budgetedAdvCash:
 *           type: number
 *         budgetedHSD:
 *           type: number
 *         budgetAmount:
 *           type: number
 *         advReqHSD:
 *           type: number
 *         advReqHSDAmount:
 *           type: number
 *         advReqAmount:
 *           type: number
 *         advHSDDisbursed:
 *           type: number
 *         advHSDDisbursedAmount:
 *           type: number
 *         advDisbursedAmount:
 *           type: number
 *         balancedAmount:
 *           type: number
 *         accountedAmount:
 *           type: number
 *         accountedHSD:
 *           type: number
 *         rtNo:
 *           type: string
 *         budgetMatrixId:
 *           type: string
 *         otherBudgetedCash:
 *           type: number
 *         assignedAt:
 *           type: string
 *           format: date-time
 *         effectiveDate:
 *           type: string
 *           format: date-time
 *         sourceType:
 *           type: string
 *         remarks:
 *           type: string
 *         creationDateTime:
 *           type: string
 *           format: date-time
 *         lastUpdatedDateTime:
 *           type: string
 *           format: date-time
 *         lastUpdatedBy:
 *           type: string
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
 *
 * tags:
 *   - name: Trip Budget Assignment
 *     description: Trip budget assignment search and details APIs
 *
 * paths:
 *   /tripBudgetAssignment/search-tripBudgetAssignment:
 *     post:
 *       summary: Search trip budget assignment records
 *       tags: [Trip Budget Assignment]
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
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *       responses:
 *         200:
 *           description: Trip budget assignments fetched successfully
 *
 *   /tripBudgetAssignment/details-tripBudgetAssignment/{id}:
 *     post:
 *       summary: Get trip budget assignment by ID
 *       tags: [Trip Budget Assignment]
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
 *           description: Trip budget assignment details fetched successfully
 *
 *   /tripBudgetAssignment/refresh-budget/{id}:
 *     put:
 *       summary: Refresh budgeted amounts for a trip budget assignment
 *       description: Re-runs the budget matrix lookup for the linked trip and updates the budgeted fields (budgetedAdvCash, budgetedHSD, budgetAmount, fuelRatePerLitre, budgetMatrixId, remarks) on the given row. Advance-request and disbursal totals are not changed.
 *       tags: [Trip Budget Assignment]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Budget assignment ID
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Budget refreshed successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/FLT_Trip_Budget_Assignment'
 *         404:
 *           description: Budget assignment or linked trip not found
 */

router.all('*', authService.validate);

router.post('/search-tripBudgetAssignment', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers.company;
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-tripBudgetAssignment/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers.company;
    }

    return requestHandler(fetchById)(req, res, next);
});

router.put('/refresh-budget/:id', requestHandler(async (req) => {
    return tripBudgetAssignmentService.refreshBudget(req.params.id, req.user);
}));

module.exports = router;
