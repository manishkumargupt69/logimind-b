const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');
const gsrnReturnService = require('./gsrnReturn.service');
const { validateCreateGsrnReturnPayload } = require('./gsrnReturn.validator');
const { fetchAllData, fetchById, deleteData } = require('../../../../shared/helpers/masterCreator')({
    table: 'PRC_GSRN_Return_Header'
});

/**
 * @swagger
 * tags:
 *   name: GSRN Return
 *   description: Supplier Return Items (Return to Vendor - RTV) management APIs
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     CreateGsrnReturnItem:
 *       type: object
 *       required:
 *         - gsrnId
 *         - gsrnDetailId
 *         - itemId
 *         - itemGroupId
 *         - returnQty
 *       properties:
 *         srNo:
 *           type: integer
 *           example: 1
 *         gsrnId:
 *           type: string
 *           example: "36ee6805-4c91-44aa-9cbf-4ca2fcba03d6"
 *         gsrnNumber:
 *           type: string
 *           example: "GSRN-001"
 *         gsrnDetailId:
 *           type: string
 *           example: "9729a674-ffaa-4581-9b19-ef8fb4cf9b5b"
 *         deliveryChallan:
 *           type: string
 *           example: "DC-9081"
 *         invoice:
 *           type: string
 *           example: "INV-2024-001"
 *         itemGroupId:
 *           type: string
 *           example: "6c66919e-e8c1-4ca9-bc65-d0698dd36a19"
 *         itemSubGroupId:
 *           type: string
 *           example: "40d6c5bb-fe8c-4bc4-b7be-ee61a6b0cfa9"
 *         itemId:
 *           type: string
 *           example: "9efd164d-9db8-4067-8e6f-47d519b52a4e"
 *         itemCode:
 *           type: string
 *           example: "ITEM001"
 *         itemDescription:
 *           type: string
 *           example: "Engine Oil 15W40"
 *         make:
 *           type: string
 *           example: "Castrol"
 *         uom:
 *           type: string
 *           example: "Ltr"
 *         gsrnQty:
 *           type: number
 *           example: 10
 *         returnQty:
 *           type: number
 *           example: 2
 *         rate:
 *           type: number
 *           example: 350.00
 *         amount:
 *           type: number
 *           example: 700.00
 *         remarks:
 *           type: string
 *           example: "Defective packaging"
 *         serialNos:
 *           type: array
 *           items:
 *             type: string
 *           example: ["SN001", "SN002"]
 *     CreateGsrnReturnPayload:
 *       type: object
 *       required:
 *         - vendorId
 *         - branchId
 *         - returnReason
 *         - returnItems
 *       properties:
 *         vendorId:
 *           type: string
 *           example: "ff0a0b22-3e84-4fb2-977a-88cf977039d6"
 *         branchId:
 *           type: string
 *           example: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         typeId:
 *           type: string
 *           description: Document Prefix Type ID (from MST_GBL_GeneralCode where codeType='DocumentType')
 *           example: "01f11c52-6ee1-4775-8120-cb9629b352cb"
 *         returnDate:
 *           type: string
 *           format: date-time
 *           example: "2026-09-07T00:00:00.000Z"
 *         returnReason:
 *           type: string
 *           example: "Quality Rejection / Damaged Material"
 *         description:
 *           type: string
 *           example: "Returning damaged materials back to vendor"
 *         submit:
 *           type: boolean
 *           example: true
 *         returnItems:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/CreateGsrnReturnItem'
 */

router.all('*', authService.validate);

/**
 * @swagger
 * /gsrnReturn/search-gsrn-return:
 *   post:
 *     summary: Search Supplier Return records (RTV)
 *     tags: [GSRN Return]
 *     security:
 *       - TokenAuth: []
 *     responses:
 *       200:
 *         description: Search results returned successfully
 */

/**
 * @swagger
 * /gsrnReturn/add-gsrn-return:
 *   post:
 *     summary: Create & Submit or Save as Draft Supplier Return Items (RTV)
 *     tags: [GSRN Return]
 *     security:
 *       - TokenAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateGsrnReturnPayload'
 *     responses:
 *       200:
 *         description: Supplier return created successfully
 */


/**
 * @swagger
 * /gsrnReturn/details-gsrn-return/{id}:
 *   post:
 *     summary: Fetch Supplier Return details by ID
 *     tags: [GSRN Return]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Supplier return details fetched successfully
 */

/**
 * @swagger
 * /gsrnReturn/update-gsrn-return/{id}:
 *   put:
 *     summary: Update Draft Supplier Return Items or Final Submit (RTV)
 *     tags: [GSRN Return]
 *     security:
 *       - TokenAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateGsrnReturnPayload'
 *     responses:
 *       200:
 *         description: Supplier return updated successfully
 */

const handleCreateGsrnReturn = async (req) => {
    const { body } = req;
    validateCreateGsrnReturnPayload(body);

    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.createdByRole = req.user.role;
    body.createdBy = req.user.name;

    return gsrnReturnService.addGsrnReturn(body, req.user);
};

const handleUpdateGsrnReturn = async (req) => {
    const { id } = req.params;
    const { body } = req;
    validateCreateGsrnReturnPayload(body);

    body.companyId = req.headers['company'];
    body.clientId = req.user.clientId;
    body.updateBy = req.user.name;
    body.updateAt = new Date();

    return gsrnReturnService.updateGsrnReturn(id, body, req.user);
};

router.post('/search-gsrn-return', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers['company'];
    if (req.headers['branch']) {
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/add-gsrn-return', requestHandler(handleCreateGsrnReturn));


router.put('/update-gsrn-return/:id', requestHandler(handleUpdateGsrnReturn));

router.post('/details-gsrn-return/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-gsrn-return/:id?', requestHandler(deleteData));

module.exports = router;
