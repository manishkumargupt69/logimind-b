const prisma = require('../../../shared/prisma/prisma');
const AppError = require('../../../shared/errors/AppError');
const { renderPrint } = require('../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;
    return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const fetchGatePassForPrint = (id, clientId, isSuperAdmin) =>
    prisma.MST_Gate_Pass.findFirst({
        where: {
            id,
            // matches the [clientId, 1000] scoping used in gatePass.route.js
            ...(!isSuperAdmin ? { clientId: { in: [clientId, 1000] } } : {}),
        },
        include: {
            location: { select: { id: true, nameCode: true } },
            store: { select: { id: true, storeName: true } },
            vendor: { select: { id: true, nameCode: true, address1: true, address2: true } },
            purpose: { select: { id: true, codeValue: true } },
            status: { select: { id: true, codeValue: true } },
            gatePassItems: {
                select: {
                    id: true,
                    itemName: true,
                    item: { select: { id: true, nameCode: true, uom: true } },
                    uom: true,
                    stockStatus: { select: { id: true, nameCode: true } },
                    stockQuantity: true,
                    dispatchQty: true,
                    remark: true,
                    gatePassSerials: { select: { serialNo: true } },
                },
            },
        },
    });

const mapGatePassToTemplate = (gp) => ({
    gpNumber: gp.gpNumber,
    gpDate: fmtDate(gp.gpDate),
    locationName: gp.location?.nameCode || null,
    storeName: gp.store?.storeName || null,
    vendorName: gp.vendor?.nameCode || gp.vendorName || null,
    vendorAddress: [gp.vendor?.address1, gp.vendor?.address2].filter(Boolean).join(', ') || gp.vendorAddress || null,
    purpose: gp.purpose,
    status: gp.status,
    totalValue: gp.totalValue != null ? Number(gp.totalValue).toFixed(2) : '0.00',
    isReturnable: gp.isReturnable,
    dispatchDate: fmtDate(gp.dispatchDate),
    dispatchBy: gp.dispatchBy,
    gatePassItems: (gp.gatePassItems || []).map(gpi => ({
        itemName: gpi.item?.nameCode || gpi.itemName || null,
        uom: gpi.uom || gpi.item?.uom || null,
        stockStatus: gpi.stockStatus,
        stockQuantity: gpi.stockQuantity,
        dispatchQty: gpi.dispatchQty,
        remark: gpi.remark,
        serials: (gpi.gatePassSerials || []).map(s => s.serialNo),
    })),
    copies: ['Office Copy', 'Store Copy'],
});

const printGatePass = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest('Gate Pass id is required');

    const isSuperAdmin = req.user.role === 'Super Admin';
    const gp = await fetchGatePassForPrint(id, req.user.clientId, isSuperAdmin);
    if (!gp) throw AppError.notFound('Gate Pass not found');

    const data = mapGatePassToTemplate(gp);
    return renderPrint('gatepass', data);
};

module.exports = { printGatePass };
