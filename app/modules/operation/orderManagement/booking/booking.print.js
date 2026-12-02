const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;
    return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const fetchBookingForPrint = (id, clientId, isSuperAdmin) =>
    prisma.OM_BR_Header.findFirst({
        where: {
            id,
            ...(!isSuperAdmin ? { clientId } : {}),
        },
        include: {
            brStatus: { select: { codeValue: true } },
            bookingBranch: { select: { branchName: true } },
            deliveryBranch: { select: { branchName: true } },
            Charge: {
                include: {
                    chargeType: { select: { itemName: true } },
                },
            },
            shipmentDetails: true,
        },
    });

const mapBookingToTemplate = (b) => ({
    bookingNo:        b.bookingNo,
    brDateTime:       fmtDate(b.brDateTime),
    status:           b.brStatus?.codeValue || null,
    customerName:     b.customerName,
    customerCode:     b.customerCode,
    customerPRRef:    b.customerPRRef,
    bookingBranch:    b.bookingBranch?.branchName || null,
    deliveryBranch:   b.deliveryBranch?.branchName || null,
    consignorName:    b.consignorName,
    consignorAddress: b.consignorAddress,
    consignorMobile:  b.consignorMobile,
    consignorEmail:   b.consignorEmail,
    consigneeName:    b.consigneeName,
    consigneeAddress: b.consigneeAddress,
    consigneeMobile:  b.consigneeMobile,
    consigneeEmail:   b.consigneeEmail,
    pickupDateTime:   fmtDate(b.pickupDateTime),
    rdd:              fmtDate(b.rdd),
    totalPackages:    b.totalPackages,
    totalWeight:      b.totalWeight,
    totalVolume:      b.totalVolume,
    totalDistance:    b.totalDistance,
    freightCharge:    b.freightCharge,
    igstAmount:       b.igstAmount,
    cgstAmount:       b.cgstAmount,
    sgstAmount:       b.sgstAmount,
    taxAmount:        b.taxAmount,
    totalAmount:      b.TotalAmount,
    remarks:          b.remarks,
    createdBy:        b.createdBy,
    charges: (b.Charge || []).map((c) => ({
        chargeName:   c.chargeName || c.chargeType?.itemName || null,
        rateBasisCode: c.rateBasisCode,
        chargeValue:  c.chargeValue,
        taxRate:      c.taxRate,
        taxValue:     c.taxValue,
        totalAmount:  c.totalAmount,
    })),
    shipmentDetails: (b.shipmentDetails || []).map((s) => ({
        ghuName:     s.ghuName,
        ghuCode:     s.ghuCode,
        hsnCode:     s.hsnCode,
        quantity:    s.quantity,
        weight:      s.weight,
        totalWeight: s.totalWeight,
        dimensions:  s.dimensions,
    })),
    copies: ['Office Copy', 'Customer Copy'],
});

const printBooking = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest('Booking id is required');

    const isSuperAdmin = req.user.role === 'Super Admin';
    const booking = await fetchBookingForPrint(id, req.user.clientId, isSuperAdmin);
    if (!booking) throw AppError.notFound('Booking not found');

    const data = mapBookingToTemplate(booking);
    return renderPrint('booking', data);
};

module.exports = { printBooking };
