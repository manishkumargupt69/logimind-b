const prisma = require("../../../../shared/prisma/prisma");

function findRelatedEntity(tx, table, id, codeField) {
    return tx[table].findUnique({
        where: { id },
        select: { [codeField]: true },
    });
}

function findAdminUser(tx, id) {
    return tx.MST_ADM_User.findUnique({
        where: { id },
        select: { isAdmin: true, isSuperAdmin: true },
    });
}

function createUser(tx, data) {
    return tx.MST_ADM_User.create({ data });
}

function findRoleById(tx, id) {
    return tx.MST_GBL_Role.findUnique({
        where: { id },
        select: { id: true, roleName: true },
    });
}

function findCompanyById(tx, id) {
    return tx.MST_ADM_Company.findUnique({
        where: { id },
        select: { id: true, name: true },
    });
}

function findBranchById(tx, id) {
    return tx.MST_ADM_Branch.findUnique({
        where: { id },
        select: { id: true, branchName: true, branchCode: true },
    });
}

function findVendorTeamById(tx, id) {
    return tx.MST_ACT_Vendor_Team.findUnique({
        where: { id },
        select: { id: true, vendorId: true },
    });
}

function updateUser(tx, id, data) {
    return tx.MST_ADM_User.update({
        where: { id },
        data,
    });
}

function findUserById(tx, id) {
    return tx.MST_ADM_User.findUnique({ where: { id } });
}

function createActiveInactiveHistory(tx, data) {
    return tx.MST_ADM_User_ActiveInactive_History.create({ data });
}

function findActiveInactiveHistory(tx, userId, skip = 0, take = 50) {
    return tx.MST_ADM_User_ActiveInactive_History.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
    });
}

function countActiveInactiveHistory(tx, userId) {
    return tx.MST_ADM_User_ActiveInactive_History.count({ where: { userId } });
}

function withTransaction(work) {
    return prisma.$transaction(work);
}

module.exports = {
    findRelatedEntity,
    findAdminUser,
    createUser,
    findRoleById,
    findCompanyById,
    findBranchById,
    findVendorTeamById,
    updateUser,
    findUserById,
    createActiveInactiveHistory,
    findActiveInactiveHistory,
    countActiveInactiveHistory,
    withTransaction,
};
