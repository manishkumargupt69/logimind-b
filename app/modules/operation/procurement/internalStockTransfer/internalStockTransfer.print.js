const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;
    return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const RULE_55_NOTE =
    'This delivery challan is issued under Rule 55 of the CGST Rules, 2017. ' +
    'The goods covered under this challan are being sent on the basis of internal stock transfer ' +
    'and are not for sale.';

const fetchStnForPrint = (id, clientId, isSuperAdmin) =>
    prisma.INV_STN_Header.findFirst({
        where: {
            id,
            ...(!isSuperAdmin ? { clientId } : {}),
        },
        include: {
            fromLocation: { select: { branchName: true, branchAddress1: true, branchAddress2: true } },
            toLocation: { select: { branchName: true, branchAddress1: true, branchAddress2: true } },
            fromStore: { select: { storeName: true } },
            toStore: { select: { storeName: true } },
            status: { select: { codeValue: true } },
            company: { select: { name: true, CIN: true, panNo: true } },
            gc: { select: { id: true, gcNumber: true, gcDate: true } },
            lines: {
                include: {
                    item: { select: { itemName: true, itemCode: true } },
                    itemSubGroup: { select: { itemSubGroupName: true, itemSubGroupCode: true } },
                    stockStatus: { select: { status: true, code: true } },
                },
                orderBy: { itemId: 'asc' },
            },
        },
    });

const mapStnToTemplate = (stn) => {
    const fromAddr = [stn.fromLocation?.branchAddress1, stn.fromLocation?.branchAddress2]
        .filter(Boolean).join(', ');
    const toAddr = [stn.toLocation?.branchAddress1, stn.toLocation?.branchAddress2]
        .filter(Boolean).join(', ');

    const invoice = {
        rule_reference: 'Rule 55(1) of the CGST Rules, 2017',
        supplier_details: {
            name: stn.fromLocation?.branchName || '',
            address: fromAddr,
            state_code: '',
            state: '',
            gstin: '',
            type: 'Internal Transfer',
        },
        customer_receiver_bill_to_details: {
            name: stn.toLocation?.branchName || '',
            address: toAddr,
            state_code: '',
            state: '',
            gstin: '',
            gc_no: stn.gc?.gcNumber || '',
            gc_date: stn.gc?.gcDate ? fmtDate(stn.gc.gcDate) : '',
        },
        document_details: {
            delivery_challan_no: stn.stnNo,
            delivery_challan_date: fmtDate(stn.stockTransferDate),
            place_of_supply: stn.toLocation?.branchName || '',
            rcm_flag: 'No',
            road_act_no: '',
        },
        consignee_ship_to_details: {
            name: stn.toLocation?.branchName || '',
            address: toAddr,
            grn_location: stn.toStore?.storeName || stn.toLocation?.branchName || '',
            state_code: '',
            state: '',
            gstin: '',
        },
        bill_details: (stn.lines || []).map((line, idx) => ({
            s_no: idx + 1,
            description_of_goods: line.item?.itemName || '',
            hsn_code: '',
            material_type: line.itemSubGroup?.itemSubGroupName || '',
            uom: line.uom || '',
            qty: line.requestedQty,
            rate_rs: 0,
            taxable_amt: 0,
            cgst_rate: 0,
            cgst_amount: 0,
            sgst_rate: 0,
            sgst_amount: 0,
            total_rs: 0,
        })),
        summary: {
            grand_total: 0,
            amount_in_words: '',
        },
        legal_text: {
            cin: stn.company?.CIN || '',
            rule_55_note: RULE_55_NOTE,
        },
        sign_off: {
            for: stn.company?.name || '',
            entry_by: stn.createdBy || '',
            authorised_signatory: 'Authorised Signatory',
        },
        internal_use_only: {
            grn_rows: [],
        },
    };

    return { invoices: [invoice] };
};

const printStn = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest('STN id is required');

    const isSuperAdmin = req.user.role === 'Super Admin';
    const stn = await fetchStnForPrint(id, req.user.clientId, isSuperAdmin);
    if (!stn) throw AppError.notFound('Internal Stock Transfer not found');

    const data = mapStnToTemplate(stn);
    return renderPrint('stn', data);
};

module.exports = { printStn };
