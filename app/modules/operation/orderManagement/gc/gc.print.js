const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fetchGcForPrint = (id, clientId, isSuperAdmin) =>
    prisma.OM_CN_Header.findFirst({
        where: {
            id,
            ...(!isSuperAdmin ? { clientId } : {}),
        },
        include: {
            gcType:         { select: { codeValue: true, } },
            bookingBranch:  {
                select: {
                    branchName: true,
                    branchCode: true,
                    branchActualCode: true,
                    branchAddress1: true,
                    contactPhone: true,
                },
            },
            deliveryBranch: {
                select: {
                    branchName: true,
                    branchCode: true,
                    branchActualCode: true,
                    branchAddress1: true,
                    contactPhone: true,
                },
            },
            servingBranch:  {
                select: {
                    branchName: true,
                    branchCode: true,
                    branchActualCode: true,
                },
            },
            consignor: {
                include: {
                    city: { select: { name: true } },
                    state: { select: { name: true } },
                    customer: {
                        include: {
                            gstDetail: { select: { gstNo: true }, take: 1 },
                        },
                    },
                },
            },
            consignee: {
                include: {
                    city: { select: { name: true } },
                    state: { select: { name: true } },
                    customer: {
                        include: {
                            gstDetail: { select: { gstNo: true }, take: 1 },
                        },
                    },
                },
            },
            customer: {
                include: {
                    gstDetail: { select: { gstNo: true }, take: 1 },
                },
            },
            billingParty:   true,
            riskCover:      { select: { codeValue: true } },
            invoice:        true,
            shipmentDetails: true,
            articles:       true,
            booking: {
                select: {
                    customerPRRef: true,
                    bookingNo: true,
                },
            },
            bookingJobs: {
                select: {
                    trip: {
                        select: {
                            vehicleNumber: true,
                            vehicle: { select: { vehicleNumber: true } },
                        },
                    },
                },
                take: 2,
            },
            HUB_INV_CN_Loading_Detail: {
                include: {
                    hub_Loading: {
                        select: { vehicleNumber: true },
                    },
                },
                take: 1,
            },
            Charge: {
                include: {
                    chargeType: { select: { itemName: true, itemCode: true } },
                },
            },
            company: {
                select: {
                    name: true,
                    legalName: true,
                    address1: true,
                    address2: true,
                    phone: true,
                    panNo: true,
                    email: true,
                    city: { select: { name: true } },
                    state: { select: { name: true } },
                    postalCode: { select: { code: true } },
                    gstDetail: { select: { gstNo: true }, take: 1 },
                },
            },
        },
    });

const fmt = (n) => (n !== null && n !== undefined && n !== '' ? Number(n).toFixed(2) : '');
const fmtInt = (n) => (n !== null && n !== undefined && n !== '' ? String(Math.round(Number(n))) : '');

const fmtDate = (d) => {
    if (!d) return '';
    const date = new Date(d);
    if (isNaN(date.getTime())) return '';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = String(date.getFullYear()).slice(-2);
    return `${day}/${month}/${year}`;
};

const splitRsPaise = (val) => {
    if (val === null || val === undefined || val === '' || Number(val) === 0) {
        return { rs: '', p: '' };
    }
    const fixed = Number(val).toFixed(2);
    const [rs, p] = fixed.split('.');
    return { rs, p };
};

const COPY_DEFINITIONS = [
    { title: 'CONSIGNEE COPY', color: 'White' },
    { title: 'CONSIGNOR COPY', color: 'Pink' },
    { title: 'H.O. COPY', color: 'Yellow' },
    { title: 'LORRY DESTINATION COPY', color: 'Green' },
    { title: 'FILE COPY', color: 'Blue' },
];

const mapGcToTemplate = (gc, requestedCopy = null) => {
    // ── Vehicle / Truck No ───────────────────────────────────────────────────
    const truckNo =
        gc.HUB_INV_CN_Loading_Detail?.[0]?.hub_Loading?.vehicleNumber ||
        gc.bookingJobs?.[0]?.trip?.vehicle?.vehicleNumber ||
        gc.bookingJobs?.[0]?.trip?.vehicleNumber ||
        '';

    // ── Branch Code / CN Number ──────────────────────────────────────────────
    const branchCode =
        gc.bookingBranch?.branchCode ||
        gc.bookingBranch?.branchActualCode ||
        '';
    const gcNo = gc.gcNumber || '';
    const gcDate = fmtDate(gc.gcDate || gc.createdAt);

    // ── Parties ─────────────────────────────────────────────────────────────
    const consignorName = gc.consignorName || gc.consignor?.name || '';
    const consignorAddress = gc.consignorAddress || gc.consignor?.address1 || '';
    const consignorGstin =
        gc.consignor?.customer?.gstDetail?.[0]?.gstNo ||
        gc.customer?.gstDetail?.[0]?.gstNo ||
        '';

    const consigneeName = gc.consigneeName || gc.consignee?.name || '';
    const consigneeAddress = gc.consigneeAddress || gc.consignee?.address1 || '';
    const consigneeGstin =
        gc.consignee?.customer?.gstDetail?.[0]?.gstNo ||
        '';

    // ── Route / Destination ──────────────────────────────────────────────────
    const fromCity =
        gc.servingBranch?.branchName ||
        gc.bookingBranch?.branchName ||
        gc.consignor?.city?.name ||
        '';
    const fromState = gc.consignor?.state?.name || '';
    const fromDisplay = fromCity && fromState ? `${fromCity}- ${fromState}` : (fromCity || fromState || '');

    const toCity =
        gc.deliveryBranch?.branchName ||
        gc.consignee?.city?.name ||
        '';
    const toState = gc.consignee?.state?.name || '';
    const toDisplay = toCity && toState ? `${toCity} ${toState}` : (toCity || toState || '');

    // ── Packages & Weight ────────────────────────────────────────────────────
    const totalPackages =
        gc.totalPackages ||
        (gc.shipmentDetails || []).reduce((s, g) => s + (g.quantity || g.totalPackages || 0), 0) ||
        '';

    const weightActual = gc.loadWeight
        ? `${gc.loadWeight} ${gc.loadWeightUom || 'MT'}`
        : gc.totalWeight
            ? `${gc.totalWeight} Kg`
            : '';
    const weightActualNum = gc.totalWeight
        ? fmtInt(gc.totalWeight)
        : (gc.loadWeight ? fmtInt(gc.loadWeight * 1000) : '');

    // ── Invoices & Goods Description ─────────────────────────────────────────
    const shipNo = gc.booking?.customerPRRef || '';
    const doNo = gc.customerPRRef || gc.booking?.customerPRRef || '';

    const invoices = (gc.invoice || []).map((inv) => ({
        invoiceNumber: inv.invoiceNumber || '',
        invoiceDate: fmtDate(inv.invoiceDate),
        value: fmt(inv.value),
        eWaybill: inv.eWaybill || '',
        expiryDate: fmtDate(inv.expiryDate),
        shipNo,
        doNo,
    }));

    const totalGoodsValue =
        (gc.invoice || []).reduce((s, i) => s + (Number(i.value) || 0), 0) ||
        (gc.shipmentDetails || []).reduce((s, g) => s + (Number(g.goodsValue) || 0), 0) ||
        gc.riskCoverAmount ||
        0;

    const goodsDescription = (gc.shipmentDetails || [])
        .map((s) => s.ghuName || s.ghuDescription)
        .filter(Boolean)
        .join(', ');

    // ── Risk Cover ───────────────────────────────────────────────────────────
    const riskCode = (gc.riskCover?.codeValue || gc.riskCover?.codeDescription || '').toUpperCase();
    const riskCover = riskCode.includes('CARRIER') ? 'CARRIER RISK' : 'OWNER RISK';

    // ── Charges & Payment ────────────────────────────────────────────────────
    const charges = gc.Charge || [];
    const paymentType = (gc.gcType?.codeValue || '').toUpperCase();
    const isPaid = paymentType.includes('PAID');
    const isToPay = !isPaid;

    const findCharge = (keyword) =>
        charges.find((c) => {
            const name = (c.chargeName || c.chargeType?.itemName || '').toLowerCase();
            return name.includes(keyword);
        });

    const loadingCharge = findCharge('load') || findCharge('hamali');
    const riskCharge    = findCharge('risk') || findCharge('insur');
    const gstCharge     = findCharge('gst')  || findCharge('tax');
    const surcharge     = findCharge('sur')  || findCharge('stat') || findCharge('s. ch');
    const grCharge      = findCharge('gr')   || findCharge('g. r.') || findCharge('docket') || findCharge('bilty');

    const totalAmount = charges.reduce((s, c) => s + (Number(c.totalAmount) || Number(c.chargeValue) || 0), 0);
    const totalTax    = charges.reduce((s, c) => s + (Number(c.taxValue) || 0), 0);

    const makeChargeRow = (label, chargeObj, fallbackVal) => {
        const val = chargeObj ? (chargeObj.totalAmount || chargeObj.chargeValue) : fallbackVal;
        const rate = chargeObj?.chargeRate ? fmt(chargeObj.chargeRate) : '';
        const paid = isPaid && val ? fmt(val) : '';
        const toPay = isToPay && val ? splitRsPaise(val) : { rs: '', p: '' };
        return {
            label,
            rate,
            paid,
            toPayRs: toPay.rs,
            toPayP:  toPay.p,
        };
    };

    const chargeRows = [
        makeChargeRow('Loading',  loadingCharge),
        makeChargeRow('Risk Ch.', riskCharge),
        makeChargeRow('GST %',    gstCharge, totalTax > 0 ? totalTax : null),
        makeChargeRow('S. Ch.',   surcharge),
        makeChargeRow('G. R.',    grCharge),
    ];

    const totalRow = {
        label:   'Total',
        rate:    '',
        paid:    isPaid && totalAmount ? fmt(totalAmount) : '',
        toPayRs: isToPay && totalAmount ? splitRsPaise(totalAmount).rs : '',
        toPayP:  isToPay && totalAmount ? splitRsPaise(totalAmount).p : '',
    };

    // ── Remarks / Billing Text ───────────────────────────────────────────────
    const billingBranch = gc.deliveryBranch?.branchName || gc.bookingBranch?.branchName || '';
    const toBilledText = gc.remarks || (billingBranch ? `To be Billed AT ${billingBranch}` : '');

    // ── Company Head Office Address ──────────────────────────────────────────
    const hoParts = [
        gc.company?.address1,
        gc.company?.address2,
        gc.company?.city?.name,
        gc.company?.state?.name,
        gc.company?.postalCode?.code ? `- ${gc.company.postalCode.code}` : '',
    ].filter(Boolean);
    const hoAddress = hoParts.length > 0 ? hoParts.join(', ') : (gc.company?.address1 || '');

    const companyData = {
        name:                 gc.company?.name || 'Company Name',
        headerImage:          gc.company?.headerImage || gc.company?.logo || null,
        pan:                  gc.company?.panNo || '',
        gstin:                gc.company?.gstDetail?.[0]?.gstNo || '',
        phone:                gc.company?.phone || '',
        address:              hoAddress,
        jurisdiction:         gc.company?.city?.name || 'Gurgaon',
    };

    // ── Common Bill Payload ──────────────────────────────────────────────────
    const baseBill = {
        truckNo,
        gcDate,
        branchCode,
        gcNo,
        officeName:       gc.bookingBranch?.branchName || '',
        consignor: {
            name:    consignorName,
            address: consignorAddress,
            gstin:   consignorGstin,
            phone:   gc.consignorMobile || '',
        },
        consignee: {
            name:    consigneeName,
            address: consigneeAddress,
            gstin:   consigneeGstin,
            phone:   gc.consigneeMobile || '',
        },
        fromCity:         fromDisplay,
        toCity:           toDisplay,
        totalPackages,
        invoices,
        goodsDescription,
        weightActual,
        weightActualNum,
        valueGoods:       fmt(totalGoodsValue),
        riskCover,
        toBilledText,
        chargeRows,
        totalRow,
        gstLiable: {
            consignor: false,
            consignee: false,
            gta:       true,
        },
        company:          companyData,
    };

    // Filter copies if specific copy requested
    let targetCopies = COPY_DEFINITIONS;
    if (requestedCopy) {
        const found = COPY_DEFINITIONS.filter(
            (c) => c.title.toLowerCase().includes(requestedCopy.toLowerCase()) ||
                   c.color.toLowerCase() === requestedCopy.toLowerCase()
        );
        if (found.length > 0) targetCopies = found;
    }

    const copies = targetCopies.map((copyDef) => ({
        ...baseBill,
        copyTitle: copyDef.title,
        copyColor: copyDef.color,
    }));

    return {
        copies,
        bills: copies,
        company: companyData,
    };
};

const printGc = async (req) => {
    const { id } = req.params;
    const isSuperAdmin = req.user.role === 'Super Admin';

    const gc = await fetchGcForPrint(id, req.user.clientId, isSuperAdmin);
    if (!gc) throw AppError.notFound('CN not found');

    const requestedCopy = req.query?.copy || req.body?.copy || null;
    return renderPrint('gc', mapGcToTemplate(gc, requestedCopy));
};

module.exports = { printGc, fetchGcForPrint, mapGcToTemplate };
