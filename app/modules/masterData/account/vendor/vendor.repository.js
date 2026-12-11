const prisma = require("../../../../shared/prisma/prisma");

function findVendorByName(tx, name, clientId, companyId) {
    return tx.MST_ACT_Vendor.findFirst({
        where: {
            name,
            clientId,
            companyId,
        },
    });
}

function findStatus(tx, codeType, codeValue) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType,
            codeValue: { equals: codeValue, mode: "insensitive" },
            deleted: false,
        },
    });
}

function createVendor(tx, data) {
    return tx.MST_ACT_Vendor.create({
        data,
    });
}

function findVendorById(tx, id) {
    return tx.MST_ACT_Vendor.findUnique({
        where: { id },
        include: {
            associatedBranches: {
                select: {
                    id: true,
                    branchId: true,
                },
            },
        },
    });
}

function updateVendor(tx, id, data) {
    return tx.MST_ACT_Vendor.update({
        where: { id },
        data,
    });
}

function findUserByEmail(tx, email) {
    return tx.MST_ADM_User.findFirst({
        where: { email },
    });
}

function findUserByVendorId(tx, vendorId) {
    return tx.MST_ADM_User.findFirst({
        where: {
            userVendor: {
                some: {
                    vendorId,
                },
            },
        },
    });
}

function updateUser(tx, id, data) {
    return tx.MST_ADM_User.update({
        where: { id },
        data,
    });
}

function findBranchesByIds(tx, ids = []) {
    return tx.MST_ADM_Branch.findMany({
        where: {
            id: { in: ids },
        },
        select: { id: true },
    });
}

function withTransaction(work) {
    return prisma.$transaction(work);
}

function findVendorForActiveStatus(tx, id, clientId, isSuperAdmin = false) {
    return tx.MST_ACT_Vendor.findFirst({
        where: {
            id,
            ...(isSuperAdmin ? {} : { clientId }),
        },
        select: {
            id: true,
            code: true,
            name: true,
            deleted: true,
            deletedBy: true,
            deletedAt: true,
            blockReason: true,
            blockRemark: true,
            unblockBy: true,
            unblockAt: true,
            unblockReason: true,
            unblockRemark: true,
            statusId: true,
            clientId: true,
            companyId: true,
        },
    });
}

function updateVendorActiveStatus(tx, id, data) {
    return tx.MST_ACT_Vendor.update({
        where: { id },
        data,
    });
}

async function createActiveInactiveHistory(tx, data) {
    if (tx.MST_ACT_Vendor_ActiveInactive_History) {
        return tx.MST_ACT_Vendor_ActiveInactive_History.create({ data });
    }
    try {
        await tx.$executeRawUnsafe(`
            INSERT INTO "MST_ACT_Vendor_ActiveInactive_History" 
            ("id", "vendorId", "oldIsActive", "newIsActive", "action", "reason", "remark", "changedById", "changedBy", "changedByRole", "clientId", "companyId", "createdAt")
            VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
        `, data.vendorId, data.oldIsActive, data.newIsActive, data.action, data.reason, data.remark, data.changedById, data.changedBy, data.changedByRole, data.clientId, data.companyId);
    } catch (e) {
        // Safe ignore if table doesn't exist yet prior to migration
    }
}

function findActiveInactiveHistory(tx, vendorId, skip = 0, take = 50) {
    return tx.MST_ACT_Vendor_ActiveInactive_History.findMany({
        where: { vendorId },
        orderBy: { createdAt: "desc" },
        skip,
        take,
    });
}

function countActiveInactiveHistory(tx, vendorId) {
    return tx.MST_ACT_Vendor_ActiveInactive_History.count({ where: { vendorId } });
}

module.exports = {
    findVendorByName,
    findStatus,
    createVendor,
    findVendorById,
    updateVendor,
    findUserByEmail,
    findUserByVendorId,
    updateUser,
    findBranchesByIds,
    withTransaction,
    findVendorForActiveStatus,
    updateVendorActiveStatus,
    createActiveInactiveHistory,
    findActiveInactiveHistory,
    countActiveInactiveHistory,
};
