const router = require("express").Router();
const { requestHandler } = require("../../../shared/http/reqHandler");
const authService = require("../../../auth/auth.service");
const repairOrderService = require("./repairOrder.service");

const {
    fetchAllData,
    deleteData,
    fetchById,
} = require("../../../shared/helpers/masterCreator")({table: "MST_Repair_Order"});

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     RepairOrder:
 *       type: object
 *       properties:
 *         roNumber:
 *           type: string
 *         roDate:
 *           type: string
 *           format: date-time
 *         locationId:
 *           type: string
 *         storeId:
 *           type: string
 *         vendorId:
 *           type: string
 *         vendorName:
 *           type: string
 *         vendorAddress:
 *           type: string
 *         purposeId:
 *           type: string
 *         remarks:
 *           type: string
 *         totalValue:
 *           type: number
 *         isReturnable:
 *           type: boolean
 *         submit:
 *           type: boolean
 *
 *     RepairOrderItem:
 *       type: object
 *       required:
 *         - itemId
 *         - inventoryStatusId
 *         - stockStatusId
 *         - stockQuantity
 *         - uom
 *         - plannedQty
 *       properties:
 *         itemId:
 *           type: string
 *         itemName:
 *           type: string
 *         inventoryStatusId:
 *           type: string
 *         stockStatusId:
 *           type: string
 *         stockQuantity:
 *           type: number
 *         uom:
 *           type: string
 *         plannedQty:
 *           type: number
 *         reason:
 *           type: string
 *         remark:
 *           type: string
 *
 *     RepairOrderCreate:
 *       type: object
 *       required:
 *         - roDate
 *         - locationId
 *         - storeId
 *         - vendorId
 *         - purposeId
 *         - repairOrderItems
 *       properties:
 *         roDate:
 *           type: string
 *           format: date-time
 *         locationId:
 *           type: string
 *         storeId:
 *           type: string
 *         vendorId:
 *           type: string
 *         vendorName:
 *           type: string
 *         vendorAddress:
 *           type: string
 *         purposeId:
 *           type: string
 *         remarks:
 *           type: string
 *         totalValue:
 *           type: number
 *         isReturnable:
 *           type: boolean
 *         submit:
 *           type: boolean
 *         repairOrderItems:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RepairOrderItem'
 *       example:
 *         roDate: "2026-07-15T10:00:00.000Z"
 *         locationId: "b2bfe60d-cc2d-43d0-91d3-2abcfca11111"
 *         storeId: "d6fd72fc-27d2-4f90-a7cb-15dfcf222222"
 *         vendorId: "75f3cbb6-cf5d-4c4d-9fc4-5e66ab333333"
 *         vendorName: "ABC Engineering"
 *         vendorAddress: "Delhi"
 *         purposeId: "7cf8d45a-80aa-4eb7-a8d7-9ab444444444"
 *         remarks: "Repair order for damaged items"
 *         totalValue: 25000
 *         isReturnable: true
 *         submit: false
 *         repairOrderItems:
 *           - itemId: "3f4b84a8-ef5d-49d1-90ab-123456789111"
 *             itemName: "Hydraulic Jack"
 *             inventoryStatusId: "a3f2d10d-1111-4444-8888-123456789999"
 *             stockStatusId: "b2c3d4e5-2222-5555-9999-987654321000"
 *             stockQuantity: 5
 *             uom: "Nos"
 *             plannedQty: 2
 *             reason: "Damaged"
 *             remark: "Send for repair"
 *
 *     RepairOrderUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/RepairOrderCreate'
 */

/**
 * @swagger
 * tags:
 *   name: Repair Order
 *   description: Repair Order Management APIs
 */

/**
 * @swagger
 * /repairOrder/search-repair-order:
 *   post:
 *     summary: Get all Repair Orders
 *     tags: [Repair Order]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Repair Orders fetched successfully
 */

/**
 * @swagger
 * /repairOrder/details-repair-order/{id}:
 *   post:
 *     summary: Get Repair Order by Id
 *     tags: [Repair Order]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Repair Order details
 */

/**
 * @swagger
 * /repairOrder/add-repair-order:
 *   post:
 *     summary: Add Repair Order
 *     tags: [Repair Order]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RepairOrderCreate'
 *     responses:
 *       201:
 *         description: Repair Order created successfully
 */

/**
 * @swagger
 * /repairOrder/update-repair-order/{id}:
 *   put:
 *     summary: Update Repair Order
 *     tags: [Repair Order]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RepairOrderUpdate'
 *     responses:
 *       200:
 *         description: Repair Order updated successfully
 */

/**
 * @swagger
 * /repairOrder/delete-repair-order/{id}:
 *   delete:
 *     summary: Delete Repair Order
 *     tags: [Repair Order]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Repair Order deleted successfully
 */

/**
 * @swagger
 * /repairOrder/dispatch-repair-order/{id}:
 *   put:
 *     summary: Dispatch Repair Order
 *     tags: [Repair Order]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Repair Order ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - dueDate
 *               - items
 *             properties:
 *               dueDate:
 *                 type: string
 *                 format: date
 *                 example: "2026-07-25"
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - repairOrderItemId
 *                     - dispatchQty
 *                   properties:
 *                     repairOrderItemId:
 *                       type: string
 *                       example: "1"
 *                     dispatchQty:
 *                       type: number
 *                       example: 5
 *                     remarks:
 *                       type: string
 *                       example: Dispatch to vendor
 *                     reason:
 *                       type: string
 *                       example: Repair Work
 *                     serialNo:
 *                       type: array
 *                       items:
 *                         type: string
 *                       example:
 *                         - SR001
 *                         - SR002
 *     responses:
 *       200:
 *         description: Repair Order dispatched successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Repair Order dispatched successfully.
 *                 data:
 *                   type: object
 *       400:
 *         description: Bad Request
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: Dispatch Qty cannot be greater than Planned Qty.
 *       404:
 *         description: Repair Order not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: Repair Order not found.
 *       500:
 *         description: Internal Server Error
 */

router.all("*", authService.validate);

router.post("/search-repair-order", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchAllData)(req, res, next);
});

router.post("/details-repair-order/:id", (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }

    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-repair-order",requestHandler(async (req) => {
        const { body } = req;
        body.companyId = req.headers["company"];
        body.clientId = req.user.clientId;
        body.createdBy = req.user.name;
        body.createdById = req.user.id;
        body.createdByRole = req.user.role;

        return repairOrderService.addRepairOrder(body);
    })
);

router.put( "/update-repair-order/:id", requestHandler(async (req) => {
        const { id } = req.params;
        const { body } = req;
        body.clientId = req.user.clientId;
        body.companyId = req.headers["company"];
        body.updateBy = req.user.name;
        body.updateAt = new Date();

        return repairOrderService.updateRepairOrder(body, id);
    })
);

router.delete("/delete-repair-order/:id?",requestHandler(deleteData)
);

router.put("/dispatch-repair-order/:id", requestHandler(async (req) => {
    const { id } = req.params;
    const { body } = req;
    body.dispatchBy = req.user.name;
    body.dispatchById = req.user.id;
    body.dispatchAt = new Date();
    return repairOrderService.dispatchRepairOrder(id, body);
})
);

module.exports = router;