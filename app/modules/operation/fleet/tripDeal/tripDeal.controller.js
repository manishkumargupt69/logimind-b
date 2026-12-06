const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require("../../../../shared/errors/AppError");
const masterCreator = require("../../../../shared/helpers/masterCreator")({
    table: "FLT_Trip_Deal_Header",
});
const paymentMasterCreator = require("../../../../shared/helpers/masterCreator")({
    table: "FLT_Trip_Deal_Payment",
});
const tripDealService = require("./tripDeal.service");
const {
    validateCreateTripDealPayload,
    validateUpdateTripDealPayload,
    validateAddTripDealPaymentPayload,
} = require("./tripDeal.validator");

/**
 * @swagger
 * tags:
 *   - name: TripDeal
 *     description: Trip Deal CRUD, Draft/Submit, and Approval workflow endpoints
 *
 * components:
 *   schemas:
 *     TripDealChargeInput:
 *       type: object
 *       required:
 *         - itemId
 *         - itemName
 *         - amount
 *       properties:
 *         itemId:
 *           type: string
 *         itemName:
 *           type: string
 *         amount:
 *           type: number
 *         remark:
 *           type: string
 *     TripDealDeductionInput:
 *       type: object
 *       required:
 *         - slaMasterId
 *         - slaMasterName
 *         - amount
 *       properties:
 *         slaMasterId:
 *           type: string
 *         slaMasterName:
 *           type: string
 *         amount:
 *           type: number
 *         remark:
 *           type: string
 *     TripDealBankDetailsInput:
 *       type: object
 *       properties:
 *         bankAccountId:
 *           type: string
 *         beneficiaryName:
 *           type: string
 *         bankAccountNo:
 *           type: string
 *         bankName:
 *           type: string
 *         ifscCode:
 *           type: string
 *     TripDealInput:
 *       type: object
 *       required:
 *         - tripId
 *         - voucherDate
 *         - freight
 *         - totalCharges
 *         - totalDeduction
 *         - totalDealAmount
 *         - tdsPercentage
 *         - tdsAmount
 *         - finalDealAmount
 *       properties:
 *         tripId:
 *           type: string
 *         voucherDate:
 *           type: string
 *           format: date-time
 *         dueDate:
 *           type: string
 *           format: date-time
 *         freight:
 *           type: number
 *         totalCharges:
 *           type: number
 *         totalDeduction:
 *           type: number
 *         totalDealAmount:
 *           type: number
 *         tdsPercentage:
 *           type: number
 *         tdsAmount:
 *           type: number
 *         finalDealAmount:
 *           type: number
 *         remarks:
 *           type: string
 *         submit:
 *           type: boolean
 *         charges:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TripDealChargeInput'
 *         deductions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TripDealDeductionInput'
 *         bankDetails:
 *           $ref: '#/components/schemas/TripDealBankDetailsInput'
 *       example:
 *         tripId: "b2d3ca34-476b-40da-b658-68fc88e9ca1e"
 *         voucherDate: "2026-12-04T00:00:00.000Z"
 *         freight: 1000.00
 *         totalCharges: 150.00
 *         totalDeduction: 100.00
 *         totalDealAmount: 1050.00
 *         tdsPercentage: 5.00
 *         tdsAmount: 52.50
 *         finalDealAmount: 997.50
 *         remarks: "Top level remark"
 *         submit: false
 *         charges:
 *           - itemId: "32be3b92-5059-44c3-a06b-9e729964b3e2"
 *             itemName: "Loading"
 *             amount: 150.00
 *             remark: "OK"
 *         deductions:
 *           - slaMasterId: "029799ad-6b78-4d29-a8c0-83a0a738b1f9"
 *             slaMasterName: "Delay"
 *             amount: 100.00
 *             remark: "OK"
 *         bankDetails:
 *           bankAccountId: "23860c01-e097-492b-a849-87f7178639bc"
 *           beneficiaryName: "Market vendor 1"
 *           bankAccountNo: "87686867676767"
 *           bankName: "STATE BANK OF INDIA"
 *           ifscCode: "SBIN0001234"
 *         dueDate: "2026-12-09T00:00:00.000Z"
 *     TripDealPaymentLineInput:
 *       type: object
 *       required:
 *         - paymentDate
 *         - amount
 *         - paymentMode
 *       properties:
 *         bankAccountId:
 *           type: string
 *         paymentDate:
 *           type: string
 *           format: date
 *         amount:
 *           type: number
 *         paymentMode:
 *           type: string
 *         referenceNumber:
 *           type: string
 *           nullable: true
 *         remark:
 *           type: string
 *     TripDealPaymentInput:
 *       type: object
 *       required:
 *         - dealId
 *         - dealNumber
 *         - paymentDate
 *         - totalPaidAmount
 *         - payments
 *       properties:
 *         dealId:
 *           type: string
 *         dealNumber:
 *           type: string
 *         paymentDate:
 *           type: string
 *           format: date
 *         totalPaidAmount:
 *           type: number
 *         remark:
 *           type: string
 *         payments:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TripDealPaymentLineInput'
 *       example:
 *         dealId: "DEAL_UUID"
 *         dealNumber: "HIRE04122026001"
 *         paymentDate: "2026-12-05"
 *         totalPaidAmount: 1045.00
 *         payments:
 *           - paymentMode: "NET_BANKING"
 *             bankAccountId: "BANK_ACCOUNT_1_UUID"
 *             paymentDate: "2026-12-05"
 *             amount: 600.00
 *             referenceNumber: "UTR123456789"
 *             remark: "Payment through HDFC Bank"
 *           - paymentMode: "UPI"
 *             bankAccountId: "BANK_ACCOUNT_2_UUID"
 *             paymentDate: "2026-12-05"
 *             amount: 300.00
 *             referenceNumber: "UPI_TRANSACTION_ID"
 *             remark: "Payment through UPI"
 *           - paymentMode: "CASH"
 *             bankAccountId: null
 *             paymentDate: "2026-12-05"
 *             amount: 145.00
 *             referenceNumber: null
 *             remark: "Cash payment"
 *         remark: "Payment against trip deal HIRE04122026001"
 */

function resolveCompanyId(req) {
    const companyId = req.headers["company"] || req.user?.companyId;
    if (!companyId) {
        throw AppError.badRequest("Company context is required");
    }
    return companyId;
}

function resolveBranchId(req) {
    const branchId = req.headers["branch"] || req.user?.branchId;
    if (!branchId) {
        throw AppError.badRequest("Branch context is required");
    }
    return branchId;
}

function applyTenantFilters(req) {
    if (req.user?.role === "Super Admin") return;
    req.body = req.body || {};
    req.body.filters = req.body.filters || {};
    req.body.filters.clientId = req.user.clientId;
    req.body.filters.companyId = resolveCompanyId(req);
    const branchId = req.headers["branch"] || req.user?.branchId;
    if (branchId && !req.body.filters.branchId) {
        req.body.filters.branchId = branchId;
    }
}

/**
 * @swagger
 * /tripDeal/add-tripDeal:
 *   post:
 *     summary: Create a new trip deal (Save as Draft or Submit for Approval)
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TripDealInput'
 *     responses:
 *       200:
 *         description: Trip deal created successfully
 */
router.post(
    "/add-tripDeal",
    authService.validate,
    requestHandler(async (req) => {
        validateCreateTripDealPayload(req.body);
        const lang = req.headers["accept-language"] || "en";
        const body = {
            ...req.body,
            clientId: req.user.clientId,
            companyId: resolveCompanyId(req),
            branchId: resolveBranchId(req),
            createdBy: req.user.name,
            createdById: req.user.id,
            createdByRole: req.user.role,
        };
        return tripDealService.addTripDeal(body, lang);
    })
);

/**
 * @swagger
 * /tripDeal/search-tripDeal:
 *   post:
 *     summary: Search trip deals with filters, sorting, and pagination
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               filters:
 *                 type: object
 *               page:
 *                 type: integer
 *               limit:
 *                 type: integer
 *               sortBy:
 *                 type: string
 *               sortOrder:
 *                 type: string
 *               include:
 *                 type: object
 *           example:
 *             filters: {}
 *             page: 1
 *             limit: 10
 *             sortBy: "createdAt"
 *             sortOrder: "desc"
 *             include:
 *               trip: true
 *               status: true
 *               charges: true
 *               deductions: true
 *     responses:
 *       200:
 *         description: List of trip deals
 */
router.post(
    "/search-tripDeal",
    authService.validate,
    requestHandler(async (req) => {
        applyTenantFilters(req);
        return masterCreator.fetchAllData(req);
    })
);

/**
 * @swagger
 * /tripDeal/details-tripDeal/{id}:
 *   post:
 *     summary: Get trip deal details by ID
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               include:
 *                 type: object
 *           example:
 *             include:
 *               trip: true
 *               bankAccount: true
 *               status: true
 *               charges: true
 *               deductions: true
 *               approvals: true
 *     responses:
 *       200:
 *         description: Trip deal details
 */
router.post(
    "/details-tripDeal/:id",
    authService.validate,
    requestHandler(async (req) => {
        applyTenantFilters(req);
        return masterCreator.fetchById(req);
    })
);

/**
 * @swagger
 * /tripDeal/update-tripDeal/{id}:
 *   put:
 *     summary: Update a trip deal (Save Draft or Submit for Approval)
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TripDealInput'
 *     responses:
 *       200:
 *         description: Trip deal updated successfully
 */
router.put(
    "/update-tripDeal/:id",
    authService.validate,
    requestHandler(async (req) => {
        validateUpdateTripDealPayload(req.body);
        const lang = req.headers["accept-language"] || "en";
        const body = {
            ...req.body,
            clientId: req.user.clientId,
            companyId: resolveCompanyId(req),
            branchId: resolveBranchId(req),
            updateBy: req.user.name,
            updatedById: req.user.id,
            updatedByRole: req.user.role,
        };
        return tripDealService.updateTripDeal(req.params.id, body, lang);
    })
);

/**
 * @swagger
 * /tripDeal/delete-tripDeal/{id}:
 *   delete:
 *     summary: Soft-delete one or more trip deals
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: false
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ids:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Trip deal deleted successfully
 */
router.delete(
    "/delete-tripDeal/:id?",
    authService.validate,
    requestHandler(masterCreator.deleteData)
);

/**
 * @swagger
 * /tripDeal/add-payment:
 *   post:
 *     summary: Record a payment against an approved trip deal
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TripDealPaymentInput'
 *     responses:
 *       200:
 *         description: Trip deal payment recorded successfully
 */
router.post(
    "/add-payment",
    authService.validate,
    requestHandler(async (req) => {
        validateAddTripDealPaymentPayload(req.body);
        const lang = req.headers["accept-language"] || "en";
        const body = {
            ...req.body,
            clientId: req.user.clientId,
            companyId: resolveCompanyId(req),
            branchId: resolveBranchId(req),
            createdBy: req.user.name,
            createdById: req.user.id,
            createdByRole: req.user.role,
        };
        return tripDealService.addTripDealPayment(body, lang);
    })
);

/**
 * @swagger
 * /tripDeal/search-payment:
 *   post:
 *     summary: Search trip deal payments with filters, sorting, and pagination
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               filters:
 *                 type: object
 *               page:
 *                 type: integer
 *               limit:
 *                 type: integer
 *               sortBy:
 *                 type: string
 *               sortOrder:
 *                 type: string
 *               include:
 *                 type: object
 *           example:
 *             filters: {}
 *             page: 1
 *             limit: 10
 *             sortBy: "createdAt"
 *             sortOrder: "desc"
 *             include:
 *               deal: true
 *               payments: true
 *     responses:
 *       200:
 *         description: List of trip deal payments
 */
router.post(
    "/search-payment",
    authService.validate,
    requestHandler(async (req) => {
        applyTenantFilters(req);
        return paymentMasterCreator.fetchAllData(req);
    })
);

/**
 * @swagger
 * /tripDeal/details-payment/{id}:
 *   post:
 *     summary: Get trip deal payment details by ID
 *     tags: [TripDeal]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         BranchHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               include:
 *                 type: object
 *           example:
 *             include:
 *               deal: true
 *               payments: true
 *     responses:
 *       200:
 *         description: Trip deal payment details
 */
router.post(
    "/details-payment/:id",
    authService.validate,
    requestHandler(async (req) => {
        applyTenantFilters(req);
        return paymentMasterCreator.fetchById(req);
    })
);

module.exports = router;

