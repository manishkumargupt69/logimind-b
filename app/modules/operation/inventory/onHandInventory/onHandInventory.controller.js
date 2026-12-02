const router = require('express').Router();
const { requestHandler, ok } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const AppError = require('../../../../shared/errors/AppError');
const onHandInventoryService = require("./onHandInventory.service");
const prisma = require("../../../../shared/prisma/prisma");
const reportExcelService = require('../../../../shared/reporting/reportExcelService');
const {
    fetchAllData,
    fetchById
} = require("../../../../shared/helpers/masterCreator")({ table: 'INV_OnHand_Header' });

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix")
 *
 *   schemas:
 *     OnHandInventory:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         itemId:
 *           type: string
 *         itemCode:
 *           type: string
 *         itemGroupName:
 *           type: string
 *           nullable: true
 *         itemSubGroupName:
 *           type: string
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         locationId:
 *           type: string
 *         stockQty:
 *           type: number
 *           format: float
 *         uomId:
 *           type: string
 *           nullable: true
 *         inventoryStatusId:
 *           type: string
 *         stockStatusId:
 *           type: string
 *       example:
 *         id: "c50aef32-fec5-40e7-a095-581601b8d38a"
 *         itemId: "c50aef32-fec5-40e7-a095-581601b8d38a"
 *         itemCode: "code123"
 *         itemGroupName: "Electronics"
 *         itemSubGroupName: "Mobile Phones"
 *         description: "Latest model"
 *         locationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *         stockQty: 100
 *         uomId: "01a707d9-60fc-4c5b-9d6e-4fbb5c826425"
 *         inventoryStatusId: "02f926ef-a2c7-492b-936d-123eab958225"
 *         stockStatusId: "02f926ef-a2c7-492b-936d-123eab958225"
 *
 * paths:
 *   /onHandInventory/search-OnHandInventory:
 *     post:
 *       summary: Get all OnHandInventory records
 *       tags: [OnHandInventory]
 *       security:
 *         - TokenAuth: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     itemCode: "code123"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     locationId: "587c66d7-a42c-4e3d-9b5d-8bbc03569377"
 *       responses:
 *         200:
 *           description: List of OnHandInventory records
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/OnHandInventory'
 *
 *   /onHandInventory/details-OnHandInventory/{id}:
 *     post:
 *       summary: Get OnHandInventory by ID
 *       tags: [OnHandInventory]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: OnHandInventory ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: OnHandInventory details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/OnHandInventory'
 * /onHandInventory/item-inventory-by-company:
 *   post:
 *     summary: Get all inventory records for a specific item across the company
 *     description: Shows where an item is located across all branches and stores. Used when user clicks on an item to see its distribution.
 *     tags: [OnHandInventory]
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
 *             required:
 *               - itemId
 *             properties:
 *               itemId:
 *                 type: string
 *                 format: uuid
 *                 description: ID of the item to fetch inventory for
 *                 example: "c50aef32-fec5-40e7-a095-581601b8d38a"
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *               sortBy:
 *                 type: string
 *                 enum: [locationName, storeName, inventoryStatus, stockStatus, stockQty, createdAt]
 *                 example: locationName
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: asc
 *     responses:
 *       200:
 *         description: Item inventory details across all locations
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: object
 *                   properties:
 *                     itemInfo:
 *                       type: object
 *                       properties:
 *                         itemId:
 *                           type: string
 *                         itemCode:
 *                           type: string
 *                         itemDescription:
 *                           type: string
 *                         itemGroupName:
 *                           type: string
 *                         itemSubGroupName:
 *                           type: string
 *                     summary:
 *                       type: object
 *                       properties:
 *                         totalRecords:
 *                           type: integer
 *                           description: Total number of records (branch/store combinations)
 *                         totalStockQty:
 *                           type: number
 *                           description: Total quantity across all locations
 *                         totalValue:
 *                           type: number
 *                           description: Total inventory value
 *                         uniqueLocations:
 *                           type: integer
 *                           description: Number of unique locations
 *                         uniqueStores:
 *                           type: integer
 *                           description: Number of unique stores
 *                         byInventoryStatus:
 *                           type: object
 *                           description: Breakdown by inventory status
 *                     records:
 *                       type: array
 *                       description: All inventory records for this item
 *                       items:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: string
 *                           itemId:
 *                             type: string
 *                           itemCode:
 *                             type: string
 *                           itemDescription:
 *                             type: string
 *                           locationId:
 *                             type: string
 *                           locationName:
 *                             type: string
 *                           locationCode:
 *                             type: string
 *                           storeId:
 *                             type: string
 *                           storeName:
 *                             type: string
 *                           storeCode:
 *                             type: string
 *                           inventoryStatus:
 *                             type: string
 *                             example: Available
 *                           stockStatus:
 *                             type: string
 *                             example: Good
 *                           stockQty:
 *                             type: number
 *                           uom:
 *                             type: string
 *                           totalValue:
 *                             type: number
 *                           lotCount:
 *                             type: integer
 *                           lots:
 *                             type: array
 *                             items:
 *                               type: object
 *                     pagination:
 *                       type: object
 *                       properties:
 *                         total:
 *                           type: integer
 *                         page:
 *                           type: integer
 *                         limit:
 *                           type: integer
 *                         totalPages:
 *                           type: integer
 *       400:
 *         description: Missing required fields
 *       500:
 *         description: Server error
 */

/**
 * @swagger
 * /onHandInventory/qty-match-report:
 *   post:
 *     summary: Report to match total qty of serial numbers and lot qty
 *     description: Returns a report comparing stockQty, total lot quantity, and serial quantity for each onHandInventory record. Shows if stockQty matches lot and serial totals.
 *     tags: [OnHandInventory]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               filters:
 *                 type: object
 *                 description: Optional filters for inventory records
 *     responses:
 *       200:
 *         description: Report of qty match for each inventory record
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                       itemId:
 *                         type: string
 *                       itemCode:
 *                         type: string
 *                       stockQty:
 *                         type: number
 *                       lotQty:
 *                         type: number
 *                       serialQty:
 *                         type: integer
 *                       matchLot:
 *                         type: boolean
 *                         description: Does stockQty match lotQty?
 *                       matchSerial:
 *                         type: boolean
 *                         description: Does stockQty match serialQty? (if serials exist)
 *       500:
 *         description: Server error
 */
router.all('*', authService.validate);

router.post('/search-OnHandInventory', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.locationId = req.body.filters?.locationId || req.headers['branch'];
    }

    if (req.body?.filters) {
        if (req.body.filters.serialNo) {
            const serialVal = req.body.filters.serialNo;
            delete req.body.filters.serialNo;
            req.body.filters.onHandInventorySerial = {
                some: typeof serialVal === 'object' ? { serialNo: serialVal } : { serialNo: { contains: serialVal } }
            };
        }

        if (req.body.filters.lotNo) {
            const lotVal = req.body.filters.lotNo;
            delete req.body.filters.lotNo;
            req.body.filters.onHandInventoryLot = {
                some: typeof lotVal === 'object' ? { lotNo: lotVal } : { lotNo: { contains: lotVal } }
            };
        }
    }

    if (!req.body.select || Object.keys(req.body.select).length === 0) {
        req.include = { onHandInventoryLot: true, onHandInventorySerial: true };
    } else {
        req.include = undefined;
    }

    return requestHandler(fetchOnHandInventoryWithTotal)(req, res, next);
});

router.post('/details-OnHandInventory/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.locationId = req.headers['branch'];
    }

    if (!req.body.select) {
        req.body.include = {
            ...(req.body.include || {}),
            onHandInventoryLot: true,
            onHandInventorySerial: true
        };
    } else {
        req.body.select = {
            ...req.body.select,
            onHandInventoryLot: true,
            onHandInventorySerial: true
        };
    }

    return requestHandler(fetchOnHandInventoryByIdWithTotal)(req, res, next);
});

const fetchOnHandInventoryByIdWithTotal = async (req) => {
    const result = await fetchById(req);
    if (!result) return result;

    const record = result?.data?.data;

    if (record) {
        record.totalValue = 0;
        if (Array.isArray(record.onHandInventoryLot)) {
            for (const lot of record.onHandInventoryLot) {
                record.totalValue += Number(lot.totalValue || 0);
            }
        }
    }

    return result;
};

const fetchOnHandInventoryWithTotal = async (req) => {
    const result = await fetchAllData(req);

    const calculate = (row) => {
        row.totalValue = 0;

        if (Array.isArray(row.onHandInventoryLot)) {
            for (const lot of row.onHandInventoryLot) {
                row.totalValue += Number(lot.totalValue || 0);
            }
        }
        return row;
    };

    if (Array.isArray(result?.data?.data)) {
        result.data.data = result.data.data.map(calculate);
        return result;
    }

    // fallback: array
    if (Array.isArray(result?.data)) {
        result.data = result.data.map(calculate);
        return result;
    }

    // fallback: plain array
    if (Array.isArray(result)) {
        return result.map(calculate);
    }

    // fallback: single object
    if (result && typeof result === 'object') {
        return calculate(result);
    }

    return result;
};


router.post('/item-inventory-by-company', requestHandler(async (req) => {

        if (req.user.role !== "Super Admin") {
            req.body.clientId = req.user.clientId;
            req.body.companyId = req.headers['company'];
            req.body.locationId = req.headers['branch'];
        }

        // Validate required fields
        if (!req.body.itemId) {
            throw AppError.badRequest('itemId is required');
        }

        if (!req.body.companyId) {
            throw AppError.badRequest('companyId is required');
        }

        const result = await onHandInventoryService.getItemInventoryByCompany(req.body);
        return ok(result);
}));

router.post('/qty-match-report', requestHandler(async (req) => {
    let clientId = req.user.clientId;
    let companyId = req.headers['company'];
    let locationId = req.headers['branch'];

    if (req.user.role === "Super Admin") {
      clientId = req.body.clientId;
      companyId = req.body.companyId;
      locationId = req.body.locationId;
    }

    const inventoryData = await prisma.INV_OnHand_Header.findMany({
      where: {
        clientId,
        companyId,
        ...(locationId ? { locationId } : {}),
      },
      include: {
        onHandInventoryLot: true,
        onHandInventorySerial: true,
        item: true,
        location: true,
        store: true,
        inventoryStatus: true,
        stockStatus: true
      }
    });

    const report = [];

    for (const row of inventoryData) {
      let lotQty = 0;
      if (Array.isArray(row.onHandInventoryLot)) {
        for (const lot of row.onHandInventoryLot) {
          lotQty += Number(lot.qty || 0);
        }
      }

      let serialQty = 0;
      if (Array.isArray(row.onHandInventorySerial)) {
        serialQty = row.onHandInventorySerial.length;
      }

      const stockQty = Number(row.stockQty || 0);
      const matchLot = stockQty === lotQty;
      const matchSerial = serialQty === 0 || stockQty === serialQty;
      const isSerial = row.item?.serialNumber || false;
      report.push({
        itemName: row.item?.nameCode,
        locationName: row.location?.branchName, 
        storeName: row.store?.storeName,
        inventoryStatus: row.inventoryStatus?.code,
        stockStatus: row.stockStatus?.status || row.stockStatus?.code,
        isSerial: isSerial ? 'Yes' : 'No',
        uom: row.uom,
        stockQty: stockQty,
        lotQty: lotQty,
        serialQty: serialQty,
        matchLot: matchLot ? 'Yes' : 'No',
        matchSerial: matchSerial ? 'Yes' : 'No'
      });
    }

    // Excel download
    if (req.body.download === true) {    
      
      const result = await reportExcelService.exportReportToExcelAsync(
        report,
        clientId,
        'QtyMatchReport',

      );
      
      return ok({
        fileUrl: result.url,
        filename: result.filename
      }, 'Excel file generated successfully');
    }

    // JSON response
    return ok({ data: report });
}));

/**
 * @swagger
 * /onHandInventory/inventory-stock-summary:
 *   post:
 *     summary: Get inventory stock summary across branches for a company
 *     description: Returns aggregated inventory stock quantities and values per item per branch for the company specified in the header.
 *     tags: [OnHandInventory]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 10
 *               search:
 *                 type: string
 *                 example: "TRIM"
 *               itemCode:
 *                 type: string
 *               itemName:
 *                 type: string
 *               itemGroupId:
 *                 type: string
 *               itemSubGroupId:
 *                 type: string
 *               branchId:
 *                 type: string
 *               branchIds:
 *                 type: array
 *                 items:
 *                   type: string
 *               sortBy:
 *                 type: string
 *                 enum: [itemName, itemCode, totalStockQty, totalStockValue]
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *     responses:
 *       200:
 *         description: Inventory stock summary fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Inventory stock summary fetched successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     company:
 *                       type: object
 *                       properties:
 *                         companyId:
 *                           type: string
 *                         companyName:
 *                           type: string
 *                     currentPage:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 *                     totalRecords:
 *                       type: integer
 *                     branches:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           branchId:
 *                             type: string
 *                           branchName:
 *                             type: string
 *                           branchCode:
 *                             type: string
 *                     summary:
 *                       type: object
 *                       properties:
 *                         totalItems:
 *                           type: integer
 *                         totalBranches:
 *                           type: integer
 *                         totalStockQty:
 *                           type: number
 *                         totalStockValue:
 *                           type: number
 *                     itemSummary:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           itemId:
 *                             type: string
 *                           itemCode:
 *                             type: string
 *                           itemName:
 *                             type: string
 *                           itemGroupName:
 *                             type: string
 *                           itemSubGroupName:
 *                             type: string
 *                           uom:
 *                             type: string
 *                           totalStockQty:
 *                             type: number
 *                           totalStockValue:
 *                             type: number
 *                           branches:
 *                             type: object
 */
router.post('/inventory-stock-summary', async (req, res, next) => {
    try {
        let clientId = req.user?.clientId;
        let companyId = req.headers['company'] || req.headers['Company'];

        if (req.user?.role === "Super Admin") {
            clientId = req.body?.clientId || req.user?.clientId;
            companyId = companyId || req.body?.companyId;
        }

        if (!companyId) {
            throw AppError.badRequest('company header is required');
        }

        const result = await onHandInventoryService.getInventoryStockSummary({
            ...(req.body || {}),
            companyId,
            clientId,
        });

        return res.status(200).json({
            success: true,
            status: 'success',
            message: 'Inventory stock summary fetched successfully',
            data: result,
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;

