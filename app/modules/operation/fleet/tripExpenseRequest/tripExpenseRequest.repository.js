function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType, codeValue, deleted: false },
        select: { id: true, codeValue: true },
    });
}

function findPrefixType(tx) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "DocumentType", codeValue: "Trip Expense Request" },
    });
}

function createExpense(tx, data) {
    return tx.FLT_Trip_Expense_Request.create({
        data,
        include: {
            status: { select: { id: true, codeValue: true } },
            attachments: true,
        },
    });
}

function findExpenseById(tx, id, scope = {}) {
    return tx.FLT_Trip_Expense_Request.findFirst({
        where: {
            id,
            ...(scope.clientId != null ? { clientId: scope.clientId } : {}),
            ...(scope.companyId ? { companyId: scope.companyId } : {}),
        },
        include: {
            status: { select: { id: true, codeValue: true } },
            attachments: true,
        },
    });
}

function updateExpense(tx, id, data) {
    return tx.FLT_Trip_Expense_Request.update({
        where: { id },
        data,
        include: {
            status: { select: { id: true, codeValue: true } },
            attachments: true,
        },
    });
}

function cancelExpense(tx, id, data) {
    return tx.FLT_Trip_Expense_Request.update({
        where: { id },
        data,
        include: {
            status: { select: { id: true, codeValue: true } },
            attachments: true,
        },
    });
}

function findExpenseByTripAdvanceRequestId(tx, tripAdvanceRequestId) {
    return tx.FLT_Trip_Expense_Request.findFirst({
        where: { tripAdvanceRequestId },
        include: {
            status: { select: { id: true, codeValue: true } },
            attachments: true,
        },
    });
}

module.exports = {
    findStatus,
    findPrefixType,
    createExpense,
    findExpenseById,
    findExpenseByTripAdvanceRequestId,
    updateExpense,
    cancelExpense,
};
