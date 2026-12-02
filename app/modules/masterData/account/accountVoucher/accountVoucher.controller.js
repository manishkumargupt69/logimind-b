const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const { voucherInclude } = require("../../../../shared/helpers/accountVoucherHelper");

const { fetchById, fetchAllData } = require("../../../../shared/helpers/masterCreator")({
    table: "ACT_TRN_Voucher_Header"
});

/**
 * @swagger
 * components:
 *   schemas:
 *     AccountVoucherLine:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         lineNo:
 *           type: integer
 *           example: 1
 *         accountId:
 *           type: string
 *           format: uuid
 *         accountName:
 *           type: string
 *           nullable: true
 *           example: "Stock In Transit"
 *         entryType:
 *           type: string
 *           enum: [Debit, Credit]
 *         amount:
 *           type: number
 *           format: float
 *           example: 12500
 *         remarks:
 *           type: string
 *           nullable: true
 *         branchId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         account:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             accountName:
 *               type: string
 *         branch:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             branchName:
 *               type: string
 *     AccountVoucher:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         voucherNo:
 *           type: string
 *           example: "VCH-001"
 *         voucherDate:
 *           type: string
 *           format: date-time
 *         voucherType:
 *           type: string
 *           example: "ISTN-DISPATCH"
 *         referenceType:
 *           type: string
 *           nullable: true
 *           example: "ISTN"
 *         referenceId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         referenceNumber:
 *           type: string
 *           nullable: true
 *           example: "ISTN-0001"
 *         branchId:
 *           type: string
 *           format: uuid
 *         companyId:
 *           type: string
 *           format: uuid
 *         clientId:
 *           type: integer
 *         narration:
 *           type: string
 *           nullable: true
 *         remarks:
 *           type: string
 *           nullable: true
 *         status:
 *           type: string
 *           example: "POSTED"
 *         totalDebit:
 *           type: number
 *           format: float
 *           example: 12500
 *         totalCredit:
 *           type: number
 *           format: float
 *           example: 12500
 *         internalStockTransferId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         branch:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             branchName:
 *               type: string
 *         company:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             name:
 *               type: string
 *         internalStockTransfer:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             stnNo:
 *               type: string
 *         lines:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/AccountVoucherLine'
 *
 * tags:
 *   - name: AccountVoucher
 *     description: Account voucher listing and detail APIs
 *
 * /accountVoucher/search-account-voucher:
 *   post:
 *     summary: Search account vouchers
 *     tags: [AccountVoucher]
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
 *               sortBy:
 *                 type: string
 *                 example: "voucherDate"
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: "desc"
 *               search:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   voucherNo: "VCH-001"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   voucherType: "ISTN-DISPATCH"
 *                   status: "POSTED"
 *     responses:
 *       200:
 *         description: Account voucher list fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 data:
 *                   type: object
 *                   properties:
 *                     data:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/AccountVoucher'
 *
 * /accountVoucher/details-account-voucher/{id}:
 *   post:
 *     summary: Get account voucher details by ID
 *     tags: [AccountVoucher]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Account voucher ID
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Account voucher details fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 data:
 *                   type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/AccountVoucher'
 */

router.all("*", authService.validate);

router.post("/search-account-voucher", (req, res, next) => {
    req.body.include = voucherInclude;
    req.body.sortBy = req.body.sortBy || "voucherDate";
    req.body.sortOrder = req.body.sortOrder || "desc";

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-account-voucher/:id", (req, res, next) => {
    req.body.include = voucherInclude;

    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;
