const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;
    return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const fetchPoForPrint = (id, clientId, isSuperAdmin) =>
    prisma.PRC_PO_Header.findFirst({
        where: {
            id,
            ...(!isSuperAdmin ? { clientId } : {}),
        },
        include: {
            vendor: {
                select: {
                    name: true,
                    code: true,
                    panNo: true,
                    address1: true,
                    address2: true,
                    mobile: true,
                    email: true,
                    state: { select: { name: true, stateCode: true } },
                },
            },
            branch: {
                select: { branchName: true, branchAddress1: true, branchAddress2: true },
            },
            company: {
                select: { name: true, CIN: true, panNo: true, address1: true },
            },
            deliveryStore: {
                select: { storeName: true },
            },
            status: { select: { codeValue: true } },
            paymentTerm: { select: { name: true } },
            paymentMode: { select: { codeValue: true } },
            deliveryMode: { select: { codeValue: true } },
            PODetails: {
                include: {
                    item: { select: { itemName: true, itemCode: true } },
                    lineStatus: { select: { codeValue: true } },
                },
                orderBy: { srNumber: 'asc' },
            },
        },
    });

const mapPoToTemplate = (po) => {
    const taxableTotal = (po.PODetails || []).reduce((s, d) => s + (d.amountWithoutTax || 0), 0);

    return {
        documentType: 'PURCHASE ORDER',
        company: {
            name: po.company?.name || '',
            branchAddress: [po.branch?.branchAddress1, po.branch?.branchAddress2].filter(Boolean).join(', '),
        },
        vendorDetail: {
            name: po.vendor?.name || '',
            supplierAddress: po.vendoraddress || [po.vendor?.address1, po.vendor?.address2].filter(Boolean).join(', '),
            gstin: '',
            stateCode: po.vendor?.state?.stateCode || '',
            registeredLocation: po.vendor?.state?.name || '',
            deliveryLocation: po.deliveryStore?.storeName || po.branch?.branchName || '',
            poNumber: po.poNumber,
            poDate: fmtDate(po.poDate),
        },
        billTo: {
            nameReceiver: [po.company?.name, po.branch?.branchName].filter(Boolean).join(' — '),
            gstin: '',
            stateCode: '',
            registeredLocation: po.branch?.branchName || '',
        },
        placeOfSupply: {
            address: po.branch?.branchAddress1 || '',
        },
        items: (po.PODetails || []).map((d) => ({
            srNo: d.srNumber,
            itemName: d.itemName,
            descriptionOfGoods: {
                hsnCode: d.hsnCode,
                product: d.item?.itemName || d.itemName,
                specification: d.make ? [d.make] : [],
            },
            uom: d.Uom,
            qty: d.orderedQuantity,
            rate: d.unitRate,
            discount: 0,
            taxableAmount: d.amountWithoutTax,
            taxes: {
                cgst: { amount: d.cgst, rate: (d.taxRate || 0) / 2 },
                sgst: { amount: d.sgst, rate: (d.taxRate || 0) / 2 },
                igst: { amount: d.igst, rate: d.taxRate || 0 },
            },
            totalAmount: d.totalAmount,
        })),
        totals: {
            totalAmount: taxableTotal,
            freightAndInsurance: 0,
            advanceAmount: po.approvedAmount || 0,
            grandTotal: po.poAmount,
        },
        delivery: {
            deliveryAt: po.deliveryStore?.storeName || po.branch?.branchName || '',
            distributionCenter: false,
        },
        remarks: po.remarks ? [po.remarks] : [],
        specifications: '',
        otherTermsAndConditions: [],
        paymentTerms: {
            mode: po.paymentTerm?.name || po.paymentMode?.codeValue || '',
        },
        termsAndConditions: '',
        signatures: {
            vendor: {
                label: 'VENDOR SIGNATURE',
                fields: ['Name :', 'Designation :', 'Date :'],
            },
            company: {
                label: 'COMPANY SIGNATURE',
                signature: po.company?.name || '',
            },
        },
        acceptance: {
            text: 'I/We hereby accept the above Purchase Order and agree to deliver the goods as per the terms and conditions stated above.',
            entryBy: po.createdBy || '',
            approvedBy: po.updateBy || '',
        },
        internalUseOnly: {
            title: 'FOR INTERNAL USE ONLY',
            records: [],
        },
    };
};

const printPo = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest('PO id is required');

    const isSuperAdmin = req.user.role === 'Super Admin';
    const po = await fetchPoForPrint(id, req.user.clientId, isSuperAdmin);
    if (!po) throw AppError.notFound('Purchase Order not found');

    const data = mapPoToTemplate(po);
    return renderPrint('po', data);
};

module.exports = { printPo };
