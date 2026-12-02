const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const { fetchAllData, fetchById } = require("../../../../shared/helpers/masterCreator")({
    table: "ACT_TRN_Ledger",
});

/**
 * @swagger
 * tags:
 *   name: AccountLedger
 *   description: Account ledger transaction APIs
 */

/**
 * @swagger
 * /accountLedger/search-account-ledger:
 *   post:
 *     summary: Search account ledger entries
 *     tags: [AccountLedger]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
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
 *                 example: 20
 *               sortBy:
 *                 type: string
 *                 example: txnDate
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 additionalProperties:
 *                   type: string
 *                 example:
 *                   referenceNumber: "GRN-001"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   accountId: "uuid"
 *                   entryType: "Debit"
 *                   txnDate: ["2024-01-01", "2024-12-31"]
 *     responses:
 *       200:
 *         description: List of ledger entries
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /accountLedger/details-account-ledger/{id}:
 *   post:
 *     summary: Get account ledger entry details by ID
 *     tags: [AccountLedger]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Ledger entry UUID
 *     responses:
 *       200:
 *         description: Ledger entry details
 *       404:
 *         description: Not found
 *       401:
 *         description: Unauthorized
 */

router.all("*", authService.validate);

router.post("/search-account-ledger", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-account-ledger/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;
