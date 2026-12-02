const prisma = require("../prisma/prisma");

async function postToLedger(tx, params) {
    const prismaClient = tx || prisma;
    const {
        lines = [],
        txnDate,
        referenceType,
        referenceId,
        referenceNumber,
        narration,
        companyId,
        clientId,
        branchId,
        createdBy,
        createdByRole,
        createdById,
    } = params;

    // Sequential — each account's running balance depends on the previous entry
    for (const line of lines) {
        const lastEntry = await prismaClient.ACT_TRN_Ledger.findFirst({
            where: { accountId: line.accountId, companyId, clientId },
            orderBy: { createdAt: "desc" },
            select: { runningBalance: true },
        });

        const prevBalance = lastEntry ? lastEntry.runningBalance : 0;
        const runningBalance =
            line.entryType === "Debit"
                ? prevBalance + line.amount
                : prevBalance - line.amount;

        await prismaClient.ACT_TRN_Ledger.create({
            data: {
                accountId: line.accountId,
                entryType: line.entryType,
                amount: line.amount,
                runningBalance,
                txnDate: new Date(txnDate),
                referenceType: referenceType || null,
                referenceId: referenceId || null,
                referenceNumber: referenceNumber || null,
                narration: line.narration || narration || null,
                companyId,
                clientId,
                branchId: line.branchId || branchId || null,
                createdBy,
                createdByRole: createdByRole || null,
                createdById: createdById || null,
            },
        });
    }
}

module.exports = { postToLedger };

