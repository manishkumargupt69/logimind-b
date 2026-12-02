const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;
    return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const fetchRfqForPrint = (id, clientId, isSuperAdmin) =>
    prisma.PRC_RFQ_Header.findFirst({
        where: {
            id,
            ...(!isSuperAdmin ? { clientId } : {}),
        },
        include: {
            status: { select: { codeValue: true } },
            department: { select: { name: true } },
            itemGroup: { select: { itemGroupName: true } },
            deliveryLocation: { select: { branchName: true, branchAddress1: true } },
            branch: { select: { branchName: true, branchAddress1: true } },
            company: { select: { name: true, panNo: true, CIN: true } },
            rfqItem: {
                include: {
                    item: { select: { itemName: true, itemCode: true } },
                    itemSubGroup: { select: { itemSubGroupName: true } },
                },
                orderBy: { itemCode: 'asc' },
            },
        },
    });

const mapRfqToTemplate = (rfq) => ({
    data: {
        quotationNo: rfq.rfqNumber,
        date: fmtDate(rfq.rfqDate),
        vehicleType: '',
        cft: '',
        payMode: '',
        panNo: rfq.company?.panNo || '',
        gstin: '',
        gstinState: '',
        client: {
            name: rfq.rfqContactName || '',
            company: rfq.department?.name || '',
            gstNo: '',
            gstExempted: '',
            address: rfq.deliveryLocation?.branchAddress1 || '',
            movementDate: rfq.lastResponseDate ? fmtDate(rfq.lastResponseDate) : '',
        },
        serviceType: rfq.itemGroup?.itemGroupName || '',
        from: rfq.branch?.branchName || '',
        to: rfq.deliveryLocation?.branchName || '',
        freight: rfq.totalEstimatedCost || 0,
        sgst: 0,
        cgst: 0,
        igst: 0,
        grandTotal: rfq.totalEstimatedCost || 0,
        advanceAmountCollected: 0,
        advanceReceipts: [],
        paymentTerms: {
            terms: [],
            cancellationCharges: [],
            bankDetails: {
                bankName: '',
                bankBranch: '',
                accountType: '',
                accountNo: '',
                ifscCode: '',
            },
        },
        generalTerms: [],
        clientInstructions: [],
        transitRiskCoverage: {
            description: '',
            points: [],
        },
        quotationExclusions: [],
        restrictedItems: [],
        toBedoneByclient: [],
        documentChecklist: {
            left: [],
            right: [],
        },
        rfqItems: (rfq.rfqItem || []).map((item, idx) => ({
            srNo: idx + 1,
            itemCode: item.itemCode,
            itemName: item.item?.itemName || '',
            description: item.itemDescription || '',
            quantity: item.quantity,
            uom: item.uom,
            specifications: item.specifications || '',
            expectedDeliveryDate: item.expectedDeliveryDate ? fmtDate(item.expectedDeliveryDate) : '',
            remarks: item.remarks || '',
        })),
        status: rfq.status?.codeValue || '',
        contactName: rfq.rfqContactName || '',
        contactEmail: rfq.rfqContactEmail || '',
        contactPhone: rfq.rfqContactPhone || '',
        lastResponseDate: rfq.lastResponseDate ? fmtDate(rfq.lastResponseDate) : '',
        totalEstimatedCost: rfq.totalEstimatedCost || 0,
        createdBy: rfq.createdBy || '',
    },
});

const printRfq = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest('RFQ id is required');

    const isSuperAdmin = req.user.role === 'Super Admin';
    const rfq = await fetchRfqForPrint(id, req.user.clientId, isSuperAdmin);
    if (!rfq) throw AppError.notFound('RFQ not found');

    const data = mapRfqToTemplate(rfq);
    return renderPrint('rfq', data);
};

module.exports = { printRfq };
