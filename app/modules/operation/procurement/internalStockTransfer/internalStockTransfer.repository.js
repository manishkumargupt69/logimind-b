function findCompany(tx, id) {
    return tx.MST_ADM_Company.findUnique({ where: { id } });
}

function findCustomerByCompanyName(tx, companyOrName, companyId, clientId) {
    const company = typeof companyOrName === "string"
        ? { name: companyOrName }
        : (companyOrName || {});

    const filters = [
        company.name ? { name: { equals: company.name.trim(), mode: "insensitive" } } : null,
        company.code ? { code: { equals: company.code.trim(), mode: "insensitive" } } : null,
        company.nameCode ? { nameCode: { equals: company.nameCode.trim(), mode: "insensitive" } } : null,
    ].filter(Boolean);

    if (!filters.length) return Promise.resolve(null);

    return tx.MST_CC_Customer.findFirst({
        where: {
            companyId,
            clientId,
            deleted: false,
            OR: filters,
        },
    });
}

function findShipPointByBranch(tx, branchId, clientId, companyId) {
    return tx.MST_OPS_ShipPoint.findFirst({
        where: {
            branchId,
            clientId,
            companyId,
            deleted: false,
        },
    });
}

function createGc(tx, data) {
    return tx.OM_CN_Header.create({ data });
}

function updateIstnHeader(tx, id, data) {
    return tx.INV_STN_Header.update({
        where: { id },
        data,
    });
}

function createIstnHeader(tx, data) {
    return tx.INV_STN_Header.create(data);
}

function findIstnHeader(txOrPrisma, id, include) {
    return txOrPrisma.INV_STN_Header.findUnique({
        where: { id },
        ...(include ? { include } : {}),
    });
}

function deleteIstnSerials(tx, transferId) {
    return tx.INV_STN_Serial.deleteMany({
        where: { internalStockTransferId: transferId },
    });
}

function deleteIstnDispatchSerials(tx, transferId) {
    if (!tx.INV_STN_Dispatch_Serial) return Promise.resolve();
    return tx.INV_STN_Dispatch_Serial.deleteMany({
        where: { internalStockTransferId: transferId },
    });
}

function deleteIstnReceiveSerials(tx, transferId) {
    if (!tx.INV_STN_Receive_Serial) return Promise.resolve();
    return tx.INV_STN_Receive_Serial.deleteMany({
        where: { internalStockTransferId: transferId },
    });
}

function updateIstnDetail(tx, id, data) {
    return tx.INV_STN_Detail.update({
        where: { id },
        data,
    });
}

function findGhuById(txOrPrisma, id, include) {
    const includeClause = include?.include ? include.include : include;
    return txOrPrisma.MST_OPS_GHU.findFirst({
        where: { id, deleted: false },
        ...(includeClause ? { include: includeClause } : {}),
    });
}

function createShipmentDetail(tx, data) {
    const { remarks, ...goodsData } = data || {};
    return tx.OM_BR_Goods.create({ data: goodsData });
}

function createGoodsSerial(tx, data) {
    return tx.OM_CN_Goods_Serial.create({ data });
}

function findDefaultGhu(txOrPrisma, clientId, companyId) {
    return txOrPrisma.MST_OPS_GHU.findFirst({
        where: {
            clientId,
            ...(companyId ? { companyId } : {}),
            deleted: false,
        },
        orderBy: { createdAt: "asc" },
    });
}

function countShipmentDetailsByGcId(txOrPrisma, gcId) {
    return txOrPrisma.OM_BR_Goods.count({
        where: { gcId },
    });
}

function updateGcHeader(tx, id, data) {
    return tx.OM_CN_Header.update({
        where: { id },
        data,
    });
}

module.exports = {
    findCompany,
    findCustomerByCompanyName,
    findShipPointByBranch,
    createGc,
    updateIstnHeader,
    createIstnHeader,
    findIstnHeader,
    deleteIstnSerials,
    deleteIstnDispatchSerials,
    deleteIstnReceiveSerials,
    updateIstnDetail,
    findGhuById,
    createShipmentDetail,
    createGoodsSerial,
    findDefaultGhu,
    countShipmentDetailsByGcId,
    updateGcHeader,
};
