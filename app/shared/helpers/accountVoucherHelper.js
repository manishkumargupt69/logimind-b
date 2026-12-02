const prisma = require("../prisma/prisma");
const AppError = require("../errors/AppError");
const commonUtil = require("./commonUtil");

const DEFAULT_VOUCHER_PREFIX = "VCH-";

const voucherInclude = {
    branch: true,
    company: true,
    internalStockTransfer: true,
    lines: {
        include: {
            account: true,
            branch: true,
        }
    }
};

function normalizeEntryType(entryType) {
    const normalized = String(entryType || "").trim().toLowerCase();
    if (normalized === "debit") return "Debit";
    if (normalized === "credit") return "Credit";
    return entryType;
}

function normalizeVoucherLines(lines = []) {
    return lines.map((line, index) => ({
        lineNo: index + 1,
        accountId: line.accountId,
        accountName: line.accountName || null,
        entryType: normalizeEntryType(line.entryType),
        amount: Number(line.amount || 0),
        remarks: line.remarks || null,
        branchId: line.branchId || null,
    }));
}

function validateVoucherLines(lines = []) {
    if (!Array.isArray(lines) || !lines.length) {
        throw AppError.badRequest("Voucher lines are required");
    }

    let totalDebit = 0;
    let totalCredit = 0;

    for (const line of lines) {
        if (!line.accountId) throw AppError.badRequest("Voucher line accountId is required");
        if (!line.entryType || !["Debit", "Credit"].includes(line.entryType)) {
            throw AppError.badRequest("Voucher line entryType must be Debit or Credit");
        }

        const amount = Number(line.amount || 0);
        if (!(amount > 0)) throw AppError.badRequest("Voucher line amount must be greater than zero");

        if (line.entryType === "Debit") totalDebit += amount;
        if (line.entryType === "Credit") totalCredit += amount;
    }

    if (Number(totalDebit.toFixed(2)) !== Number(totalCredit.toFixed(2))) {
        throw AppError.badRequest("Voucher is not balanced. Total debit must equal total credit");
    }

    return { totalDebit, totalCredit };
}

async function populateAccountNames(prismaClient, lines = []) {
    const accountIds = [...new Set(lines.map((line) => line.accountId).filter(Boolean))];
    const accounts = await prismaClient.MST_ACT_AccountMaster.findMany({
        where: { id: { in: accountIds } },
        select: { id: true, accountName: true }
    });

    const accountMap = new Map(accounts.map((item) => [item.id, item.accountName]));
    const missingAccountId = accountIds.find((id) => !accountMap.has(id));
    if (missingAccountId) {
        throw AppError.badRequest(`Invalid account reference: ${missingAccountId}`);
    }

    return lines.map((line) => ({
        ...line,
        accountName: line.accountName || accountMap.get(line.accountId) || null
    }));
}

async function generateVoucherNo({
    tx,
    clientId,
    companyId,
    prefix = DEFAULT_VOUCHER_PREFIX,
    field = "voucherNo",
}) {
    if (!clientId) throw AppError.badRequest("Client ID is required");
    if (!companyId) throw AppError.badRequest("Company ID is required");

    return commonUtil.autoGenerateCode(
        "ACT_TRN_Voucher_Header",
        prefix,
        field,
        clientId,
        companyId,
        tx
    );
}

async function createVoucher({
    tx,
    voucherNo,
    voucherDate = new Date(),
    voucherType,
    referenceType,
    referenceId,
    referenceNumber,
    branchId,
    companyId,
    clientId,
    narration,
    remarks,
    status = "POSTED",
    internalStockTransferId,
    createdByRole,
    createdById,
    createdBy,
    lines = [],
}) {
    const prismaClient = tx || prisma;

    if (!voucherType) throw AppError.badRequest("Voucher type is required");
    if (!branchId) throw AppError.badRequest("Branch ID is required");
    if (!companyId) throw AppError.badRequest("Company ID is required");
    if (!clientId) throw AppError.badRequest("Client ID is required");

    const resolvedVoucherNo = voucherNo || await generateVoucherNo({
        tx: prismaClient,
        clientId,
        companyId,
    });
    const normalizedLines = normalizeVoucherLines(lines);
    const { totalDebit, totalCredit } = validateVoucherLines(normalizedLines);
    const hydratedLines = await populateAccountNames(prismaClient, normalizedLines);

    const voucher = await prismaClient.ACT_TRN_Voucher_Header.create({
        data: {
            voucherNo: resolvedVoucherNo,
            voucherDate: new Date(voucherDate),
            voucherType,
            referenceType: referenceType || null,
            referenceId: referenceId || null,
            referenceNumber: referenceNumber || null,
            branchId,
            companyId,
            clientId,
            narration: narration || null,
            remarks: remarks || null,
            status,
            totalDebit,
            totalCredit,
            internalStockTransferId: internalStockTransferId || null,
            createdByRole,
            createdById,
            createdBy,
            lines: {
                create: hydratedLines.map((line) => ({
                    lineNo: line.lineNo,
                    accountId: line.accountId,
                    accountName: line.accountName,
                    entryType: line.entryType,
                    amount: line.amount,
                    remarks: line.remarks,
                    branchId: line.branchId,
                    companyId,
                    clientId,
                    createdByRole,
                    createdById,
                    createdBy,
                }))
            }
        },
        include: voucherInclude
    });

    return voucher;
}

module.exports = {
    createVoucher,
    generateVoucherNo,
    validateVoucherLines,
    voucherInclude,
};
