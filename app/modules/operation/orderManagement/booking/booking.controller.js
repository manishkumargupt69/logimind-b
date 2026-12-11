const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const bookingService = require("./booking.service");
const bookingDashboardService = require("./bookingDashboard.service");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const { fetchById, fetchAllData } = require("../../../../shared/helpers/masterCreator")({table: "OM_BR_Header"});
const AppError = require('../../../../shared/errors/AppError');
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const statusSummaryHelper = require("../../../../shared/helpers/statusSummaryHelper");
const prisma = require("../../../../shared/prisma/prisma");
const logger = require('../../../../shared/logging/winstonLogger')('[BookingController]');
const {
  parseBookingBody,
  validateBookingMutationPayload,
  validateConfirmBookingPayload,
  validateContractRatePayload,
} = require("./booking.validator");
const { logContractRate } = require("../../../../shared/reporting/contractFetchRate");
const { printBooking } = require('./booking.print');
const {
  contractRateChartInclude,
  mapContractRateGroupsForBookingCharge,
  resolveContractRatesForBookingContract,
  findMatchingBookingContractRate,
} = require("./bookingContractRate.helper");



const enrichContractRateFiltersWithBookingTotals = async (filters, user, companyId) => {
  const bookingId = filters.bookingId || filters.bookingRequestId || filters.id;

  if (!bookingId) {
    return filters;
  }

  const booking = await prisma.OM_BR_Header.findFirst({
    where: {
      id: bookingId,
      ...(user.role !== "Super Admin" && { clientId: user.clientId, companyId }),
    },
    select: {
      bookingDate: true,
      createdAt: true,
      totalWeight: true,
      totalVolume: true,
      totalPackages: true,
      loadWeight: true,
      loadWeightUom: true,
      shipmentDetails: {
        select: {
          id: true,
          ghuid: true,
          ghuCode: true,
          ghuName: true,
          quantity: true,
          weight: true,
          totalWeight: true,
          totalVolume: true,
          weightUom: true,
          volumeUom: true,
          materialId: true,
          materialGroup: true,
        },
      },
    },
  });

  if (!booking) {
    return filters;
  }

  const bookingDate = filters.date || booking.bookingDate || booking.createdAt || new Date();

  const shipmentTotalWeight = (booking.shipmentDetails || []).reduce((sum, item) => {
    const lineWeight = item.totalWeight ?? (Number(item.weight || 0) * Number(item.quantity || 0));
    return sum + Number(lineWeight || 0);
  }, 0);
  const shipmentTotalVolume = (booking.shipmentDetails || []).reduce(
    (sum, item) => sum + Number(item.totalVolume || 0),
    0
  );

  const totalWeight = Number(booking.totalWeight ?? booking.loadWeight ?? shipmentTotalWeight ?? 0);
  const totalVolume = Number(booking.totalVolume ?? shipmentTotalVolume ?? 0);
  const quantity = Number(booking.totalPackages ?? (booking.shipmentDetails || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0));
  const firstShipment = (booking.shipmentDetails || []).find((item) => item.weightUom || item.volumeUom);

  return {
    ...filters,
    date: bookingDate,
    totalWeight: filters.totalWeight ?? totalWeight,
    weight: filters.weight ?? totalWeight,
    weightUom: filters.weightUom ?? filters.totalWeightUom ?? booking.loadWeightUom ?? firstShipment?.weightUom,
    totalVolume: filters.totalVolume ?? totalVolume,
    volume: filters.volume ?? totalVolume,
    volumeUom: filters.volumeUom ?? filters.totalVolumeUom ?? firstShipment?.volumeUom,
    quantity: filters.quantity ?? quantity,
    qty: filters.qty ?? quantity,
    shipmentDetails: filters.shipmentDetails || (booking.shipmentDetails || []).map((item) => ({
      id: item.id,
      ghuid: item.ghuid,
      ghuCode: item.ghuCode,
      ghuName: item.ghuName,
      quantity: Number(item.quantity || 0),
      weight: Number(item.weight || 0),
      totalWeight: Number(item.totalWeight ?? (Number(item.weight || 0) * Number(item.quantity || 0))),
      totalVolume: Number(item.totalVolume || 0),
      weightUom: item.weightUom || booking.loadWeightUom || firstShipment?.weightUom,
      volumeUom: item.volumeUom || firstShipment?.volumeUom,
      materialId: item.materialId,
      materialGroup: item.materialGroup,
    })),
  };
};

/**
 * @swagger
 * components:
 *   schemas:
 *     BookingRequest:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: "9cace7ab-d65d-4344-ad8e-6f2d90e605a9"
 *         customerPRRef:
 *           type: string
 *           example: "RFP-001"
 *         brDateTime:
 *           type: string
 *           format: date-time
 *           example: "2025-09-18T17:02:45Z"
 *         customerName:
 *           type: string
 *           example: "APML"
 *         customerCode:
 *           type: string
 *           example: "CUST001"
 *         transportServiceTypeId:
 *           type: string
 *           format: uuid
 *         vehicleTypeId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         vehicleType:
 *           type: string
 *           nullable: true
 *         transportSubServiceId:
 *           type: string
 *           format: uuid
 *         customerId:
 *           type: string
 *           format: uuid
 *         consignorId:
 *           type: string
 *           format: uuid
 *         consigneeId:
 *           type: string
 *           format: uuid
 *         rdd:
 *           type: string
 *           format: date-time
 *         edd:
 *           type: string
 *           format: date-time
 *         riskCoverId:
 *           type: string
 *           format: uuid
 *         riskCoverAmount:
 *           type: number
 *           nullable: true
 *         brStatusId:
 *           type: string
 *           format: uuid
 *         customerContractId:
 *           type: string
 *           format: uuid
 *         freightCharge:
 *           type: number
 *           nullable: true
 *         taxAmount:
 *           type: number
 *           nullable: true
 *         TotalAmount:
 *           type: number
 *           nullable: true
 *         pickupDateTime:
 *           type: string
 *           format: date-time
 *         bookingBranchId:
 *           type: string
 *           format: uuid
 *         deliveryBranchId:
 *           type: string
 *           format: uuid
 *         Charge:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ChargeDetail'
 *         instructions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InstructionDetail'
 *         shipmentDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ShipmentDetail'
 *         invoice:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/InvoiceDetail'
 *         attachments:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/AttachmentDetail'
 *         BookingService:
 *           type: array
 *           items:
 *             type: object
 *             description: Placeholder for booking service data
 *
 *     AttachmentDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         moduleName:
 *           type: string
 *           example: "Booking"
 *         documentType:
 *           type: string
 *           example: "Invoice"
 *         documentNumber:
 *           type: string
 *           example: "8765"
 *         description:
 *           type: string
 *           example: "Supporting invoice"
 *         attachmentUrl:
 *           type: string
 *           example: "Test/1001/Bookings/8765_document_0_20250918_121320"
 *         clientId:
 *           type: integer
 *         createdBy:
 *           type: string
 *           example: "APML"
 *         createdByRole:
 *           type: string
 *           example: "ADMIN"
 *         createdById:
 *           type: string
 *           format: uuid
 *         createdAt:
 *           type: string
 *           format: date-time
 *
 *     ChargeDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         chargeTypeId:
 *           type: string
 *           format: uuid
 *         chargeRate:
 *           type: number
 *         chargeable:
 *           type: boolean
 *         UOMId:
 *           type: string
 *           format: uuid
 *         chargeValue:
 *           type: number
 *         taxRate:
 *           type: integer
 *         taxValue:
 *           type: number
 *         totalAmount:
 *           type: number
 *
 *     InstructionDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         instructionName:
 *           type: string
 *         instructionType:
 *           type: string
 *         description:
 *           type: string
 *
 *     ShipmentDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         ghuid:
 *           type: string
 *           format: uuid
 *         ghuName:
 *           type: string
 *         ghuCode:
 *           type: string
 *         ghuDescription:
 *           type: string
 *         ghuSrNo:
 *           type: string
 *         quantity:
 *           type: integer
 *         weight:
 *           type: number
 *         volume:
 *           type: number
 *         goodsValue:
 *           type: number
 *         hsnCode:
 *           type: string
 *         isHazardous:
 *           type: boolean
 *         materialId:
 *           type: string
 *           format: uuid
 *         serialNo:
 *           type: array
 *           items:
 *             type: string
 *         labelSerialNo:
 *           type: array
 *           items:
 *             type: string
 *
 *     InvoiceDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         invoiceNumber:
 *           type: string
 *         invoiceDate:
 *           type: string
 *           format: date-time
 *         value:
 *           type: number
 *         eWaybill:
 *           type: string
 *         expiryDate:
 *           type: string
 *           format: date-time
 *
 *     BookingRequestCreate:
 *       type: object
 *       required:
 *         - data
 *       properties:
 *         data:
 *           type: string
 *           description: JSON string containing booking request fields. Actual validation rules are enforced by booking validators and services.
 *           example: '{"customerPRRef":"RFP-001","customerName":"APML","brDateTime":"2025-09-18T10:00:00Z"}'
 *         filesMeta:
 *           type: array
 *           description: JSON string array for each uploaded file's metadata
 *           items:
 *             type: string
 *             example: '{"documentNumber":"8765","documentType":"Invoice","description":"Supporting invoice","uniqueId":"8765"}'
 *         files:
 *           type: array
 *           items:
 *             type: string
 *             format: binary
 *
 * tags:
 *   - name: BookingRequest
 *     description: Booking Request APIs
 *
 * /booking/add-booking:
 *   post:
 *     summary: Create a new booking with documents and files
 *     tags: [BookingRequest]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/BookingRequestCreate'
 *     responses:
 *       201:
 *         description: Booking created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BookingRequest'
 *
 * /booking/search-booking:
 *   post:
 *     summary: Search bookings
 *     description: Supports paginated list retrieval. Non-Super Admin users are automatically scoped by client, company, and booking branch context.
 *     tags: [BookingRequest]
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
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 50
 *     responses:
 *       200:
 *         description: List of bookings
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: "success"
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     data:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/BookingRequest'
 *                     totalPages:
 *                       type: integer
 *                     currentPage:
 *                       type: integer
 *
 * /booking/update-booking/{id}:
 *   put:
 *     summary: Update booking by ID
 *     tags: [BookingRequest]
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
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/BookingRequestCreate'
 *     responses:
 *       200:
 *         description: Booking updated successfully
 *       404:
 *         description: Booking not found
 *
 * /booking/details-booking/{id}:
 *   post:
 *     summary: Get booking details by ID
 *     description: This endpoint uses POST in the current API design. Attachment rows are enriched with signed URLs before the response is returned.
 *     tags: [BookingRequest]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Booking Request ID
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               includeRelated:
 *                 type: boolean
 *                 description: Whether to include related entities
 *                 example: true
 *     responses:
 *       200:
 *         description: Booking details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Booking details retrieved successfully
 *                 data:
 *                   $ref: '#/components/schemas/BookingRequest'
 *       404:
 *         description: Booking not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: error
 *                 message:
 *                   type: string
 *                   example: Booking not found
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 *
 * /booking/confirm/{id}:
 *   put:
 *     summary: Confirm booking by ID or multiple bookings
 *     description: "Confirms single booking by path ID or multiple bookings when providing `{ ids: [...] }` in the request body. Writes tracking events, and when applicable generates CN and hub inventory rows."
 *     tags: [BookingRequest]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: false
 *         description: Booking Request ID (optional when providing ids array in body)
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ids:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: uuid
 *     responses:
 *       200:
 *         description: Booking(s) confirmed successfully
 *
 */

/**
 * @swagger
 * /booking/contract-rate:
 *   post:
 *     summary: Get contract rate based on customer and service details
 *     description: Looks for an active customer-specific contract first, then falls back to an approved active standard contract for the client's scope. Under-review contracts return empty rate arrays with an informational message.
 *     tags: [BookingRequest]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               customerId:
 *                 type: string
 *                 description: UUID of the customer
 *                 example: "05cd9077-bb11-4a20-a978-5ae642d32132"
 *               serviceSubServiceIds:
 *                 type: array
 *                 description: Array of service-subservice objects
 *                 items:
 *                   type: object
 *                   properties:
 *                     serviceId:
 *                       type: string
 *                       description: UUID of the service
 *                       example: "b41315f8-e267-46c9-a025-50e474df0c19"
 *                     subServiceId:
 *                       type: string
 *                       description: UUID of the sub-service
 *                       example: "1c79baaf-7aa0-476e-9461-5e48f57e77b1"
 *               fromGeoName:
 *                 type: string
 *                 example: "Delhi - Delhi - New Delhi - 110001"
 *               toGeoName:
 *                 type: string
 *                 example: "Mumbai - Delhi - New Delhi - 110001"
 *               date:
 *                 type: string
 *                 format: date
 *                 example: "2026-01-29"
 *     responses:
 *       200:
 *         description: Contract rate(s) found, contract under review, or standard-contract fallback result
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Contract rate(s) found
 *                 data:
 *                   type: object
 *                   description: Returned rate groups for contract and non-transport contract matches
 *                   properties:
 *                     contractRates:
 *                       type: array
 *                       items:
 *                         type: object
 *                     contractNTRates:
 *                       type: array
 *                       items:
 *                         type: object
 *       400:
 *         description: Invalid input, missing key, or invalid customer
 *       404:
 *         description: No contract found or no contract rate matched the supplied filters
 */

router.all("*", authService.validate);

async function enrichBookingJobsWithCnNumber(bookingRecord) {
  if (!bookingRecord || !Array.isArray(bookingRecord.bookingJobs) || bookingRecord.bookingJobs.length === 0) {
    return;
  }

  const gcNumberMap = new Map();
  if (bookingRecord.gc?.id && bookingRecord.gc?.gcNumber) {
    gcNumberMap.set(bookingRecord.gc.id, bookingRecord.gc.gcNumber);
  }
  if (Array.isArray(bookingRecord.gcs)) {
    for (const g of bookingRecord.gcs) {
      if (g?.id && g?.gcNumber) {
        gcNumberMap.set(g.id, g.gcNumber);
      }
    }
  }

  const missingGcIds = [...new Set(
    bookingRecord.bookingJobs
      .map((job) => job.gcId)
      .filter((gcId) => gcId && !gcNumberMap.has(gcId))
  )];

  if (missingGcIds.length > 0) {
    const gcRows = await prisma.OM_CN_Header.findMany({
      where: { id: { in: missingGcIds } },
      select: { id: true, gcNumber: true },
    });
    for (const row of gcRows) {
      gcNumberMap.set(row.id, row.gcNumber);
    }
  }

  bookingRecord.bookingJobs = bookingRecord.bookingJobs.map((job) => ({
    ...job,
    cnNumber: job.gcId ? (gcNumberMap.get(job.gcId) || null) : null,
  }));
}

router.post("/details-booking/:id", (req, res, next) => {
    if (req.body.print === true) return requestHandler(printBooking)(req, res, next);
    return requestHandler(async (req, res) => {
    const { id } = req.params;

    if (req.user.role !== "Super Admin") {
      req.body.clientId = req.user.clientId;
      req.body.companyId = req.headers["company"];
      //req.body.bookingBranchId = req.headers["branch"];
    }

    if (!req.body.include) {
      req.body.include = {};
    }
    if (!req.body.include.attachments) {
      req.body.include.attachments = true;
    }

    if (req.body.include?.gcs) {
      if (typeof req.body.include.gcs === 'object') {
        req.body.include.gcs.include = {
          ...(req.body.include.gcs.include || {}),
          attachments: true,
        };
      } else {
        req.body.include.gcs = {
          include: {
            attachments: true,
          },
        };
      }
    }

    if (req.body.include?.gc) {
      if (typeof req.body.include.gc === 'object') {
        req.body.include.gc.include = {
          ...(req.body.include.gc.include || {}),
          attachments: true,
        };
      } else {
        req.body.include.gc = {
          include: {
            attachments: true,
          },
        };
      }
    }

    // Ensure bookingJobs nested include sorts by gcId then sequence
    if (req.body.include?.bookingJobs) {
      req.body.include.bookingJobs = {
        ...(typeof req.body.include.bookingJobs === 'object' ? req.body.include.bookingJobs : {}),
        orderBy: [{ gcId: 'asc' }, { sequence: 'asc' }],
      };
    }

    const Booking = await fetchById(req, id);

    if (!Booking) {
      throw AppError.notFound('Booking not found');
    }

    try {
      if (
        Booking.data?.data?.bookingJobs &&
        Array.isArray(Booking.data.data.bookingJobs)
      ) {
        Booking.data.data.bookingJobs.sort((a, b) => {
          const gcA = a.gcId || '';
          const gcB = b.gcId || '';
          if (gcA !== gcB) return gcA.localeCompare(gcB);
          return (a.sequence ?? 0) - (b.sequence ?? 0);
        });
        await enrichBookingJobsWithCnNumber(Booking.data.data);
      }

      if (
        Booking.data?.data?.attachments &&
        Array.isArray(Booking.data.data.attachments)
      ) {
        Booking.data.data.attachments = await mapAttachmentsWithSignedUrl(Booking.data.data.attachments);
      }

      if (Array.isArray(Booking.data?.data?.gcs)) {
        await Promise.all(
          Booking.data.data.gcs.map(async (gcItem) => {
            if (Array.isArray(gcItem?.attachments) && gcItem.attachments.length) {
              gcItem.attachments = await mapAttachmentsWithSignedUrl(gcItem.attachments);
            }
          })
        );
      }

      if (Booking.data?.data?.gc && Array.isArray(Booking.data.data.gc?.attachments) && Booking.data.data.gc.attachments.length) {
        Booking.data.data.gc.attachments = await mapAttachmentsWithSignedUrl(Booking.data.data.gc.attachments);
      }

      return Booking;
    } catch (error) {
      logger.error(`Error processing attachments: ${error.message}`);
      throw AppError.internal('Error processing booking attachments', { cause: error });
    }
  })(req, res, next);
});

router.post("/add-booking", uploadDocument.any(), requestHandler(async (req) => {
    const body = parseBookingBody(req.body.data);
    validateBookingMutationPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(
      req.body.filesMeta,
    );
    const files = req.files || [];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    body.companyId = req.headers["company"];
    body.latitude = commonUtility.parseCoordinate(req.headers['latitude'] || body.latitude);
    body.longitude = commonUtility.parseCoordinate(req.headers['longitude'] || body.longitude);
    body.source = body.source || req.user?.loginSource || 'WEB';
    return bookingService.addBooking(body, documents, files);
  }));

const buildBookingSummaryWhere = (req) => {
  const where = {};
  if (req.user.role !== "Super Admin") {
    where.clientId = req.user.clientId;
  } else if (req.body?.clientId !== undefined && req.body?.clientId !== null) {
    where.clientId = Array.isArray(req.body.clientId) ? { in: req.body.clientId } : req.body.clientId;
  }

  const companyId = req.user.role !== "Super Admin" ? req.headers?.company : req.body?.companyId;
  if (companyId !== undefined && companyId !== null) {
    const incoming = Array.isArray(companyId) ? companyId : [companyId];
    const validIds = incoming.map(id => (id ? String(id).trim() : '')).filter(id => id !== '');
    const orConditions = [];
    if (validIds.length > 0) {
      orConditions.push({ companyId: { in: validIds } });
    }
    if (incoming.some(id => !id || String(id).trim() === '')) {
      orConditions.push({ companyId: null });
      orConditions.push({ companyId: '' });
    }
    if (orConditions.length > 0) {
      if (!where.AND) where.AND = [];
      where.AND.push({ OR: orConditions });
    }
  }

  const branchId = req.user.role !== "Super Admin" ? req.headers?.branch : req.body?.bookingBranchId;
  if (branchId) {
    if (!where.AND) where.AND = [];
    where.AND.push({
      OR: [
        { bookingBranchId: branchId },
        { servingBranchId: branchId },
        { deliveryBranchId: branchId },
      ],
    });
  }

  const customerId = req.body?.customerId || req.body?.filters?.customerId || req.user?.customerId;
  if (customerId !== undefined && customerId !== null && customerId !== '') {
    if (typeof customerId === 'object' && !Array.isArray(customerId)) {
      where.customerId = customerId;
    } else {
      where.customerId = Array.isArray(customerId) ? { in: customerId } : customerId;
    }
  }

  return where;
};

const withBookingSearchSummary = async (result, where, req) => {
  if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
    return result;
  }

  if (req?.body?.includeStatusSummary === false) {
    return result;
  }

  const [summary, statusSummary] = where
    ? await Promise.all([
      bookingService.buildBookingSearchSummary(where),
      bookingService.buildBookingStatusSummary(where),
    ])
    : [
      {
        count: result.data.totalRecords,
        total: result.data.totalRecords,
        totalCount: result.data.totalRecords,
      },
      {
        total: result.data.totalRecords,
        byStatus: [],
      },
    ];

  return {
    ...result,
    data: {
      ...(result?.data || {}),
      statusSummary,
      summary: {
        ...(result?.data?.summary || {}),
        ...summary,
      },
    },
  };
};

router.post("/search-booking", requestHandler(async (req) => {
  if (req.user.role !== "Super Admin") {
    req.body.clientId = req.user.clientId;
    req.body.companyId = req.headers["company"];
    const branchId = req.headers["branch"];
    if (branchId) {
      const existingRawAnd = req.body._rawWhere?.AND || [];
      req.body._rawWhere = {
        ...(req.body._rawWhere || {}),
        AND: [
          ...(Array.isArray(existingRawAnd) ? existingRawAnd : [existingRawAnd]),
          {
            OR: [
              { bookingBranchId: branchId },
              { servingBranchId: branchId },
              { deliveryBranchId: branchId },
            ],
          },
        ],
      };
    }
  }

  const customerId = req.body?.customerId || req.body?.filters?.customerId || (req.user?.customerId ? req.user.customerId : undefined);
  if (customerId) {
    if (!req.body.filters) req.body.filters = {};
    if (!req.body.filters.customerId) {
      req.body.filters.customerId = customerId;
    }
    req.body.customerId = customerId;
  }

  // Ensure bookingJobs nested include sorts by gcId then sequence
  if (req.body.include?.bookingJobs) {
    req.body.include.bookingJobs = {
      ...(typeof req.body.include.bookingJobs === 'object' ? req.body.include.bookingJobs : {}),
      orderBy: [{ gcId: 'asc' }, { sequence: 'asc' }],
    };
  }
  const result = await fetchAllData(req);
  const summaryWhere = req._masterCreatorWhere || buildBookingSummaryWhere(req);
  return withBookingSearchSummary(result, summaryWhere, req);
}));

router.put("/update-booking/:id", uploadDocument.any(), requestHandler(async (req) => {
    const { id } = req.params;
    const body = parseBookingBody(req.body.data);
    validateBookingMutationPayload(body);
    const documents = await commonUtility.normalizeFilesMeta(
      req.body.filesMeta,
    );
    const files = req.files || [];
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    body.clientId = req.user.clientId;
    body.companyId = req.headers["company"];
    return bookingService.updateBooking(body, id, documents, files);
  }));

const confirmBookingHandler = requestHandler(async (req) => {
    const { id } = req.params;
    validateConfirmBookingPayload(req.body, id);
    req.body.confirmById = req.user?.id;
    req.body.confirmBy = req.user?.name;
    req.body.confirmAt = new Date();
    return bookingService.confirmBooking(req.body, id);
});

router.route("/confirm/:id?")
    .put(confirmBookingHandler)
    .post(confirmBookingHandler);

router.post("/contract-rate", requestHandler(async (req) => {
    let filters = { ...req.body };
    let responsePayload = null;
    let contextType = "customer";

    try {
      validateContractRatePayload(filters);
      filters = await enrichContractRateFiltersWithBookingTotals(filters, req.user, req.headers["company"]);

      const customer = await prisma.MST_CC_Customer.findFirst({
        where: { id: filters.customerId },
        select: { id: true, code: true, clientId: true },
      });

      if (!customer) throw AppError.badRequest("Invalid customerId");

      const { clientId } = customer;
      const companyId = req.headers["company"];
      const contractType = "SELL";

      const contracts = await prisma.CNB_Contract_Header.findMany({
        where: {
          isActive: true,
          standardContract: false,
          type: contractType,
          companyId,
          customerId: customer.id,
          contractStartDate: { lte: new Date(filters.date) },
          contractEndDate: { gte: new Date(filters.date) },
        },
        orderBy: { createdAt: "desc" },
        include: {
          status: {
            select: { codeValue: true },
          },
          rateCharts: contractRateChartInclude,
          ntRateCharts: contractRateChartInclude,
        },
      });

      const matchedContractRate = await findMatchingBookingContractRate(contracts, filters, clientId, companyId);
      const contract = matchedContractRate?.contract || contracts[0];

      if (contract) {
        // Under review
        if (contract.status.codeValue !== "Approved") {
          responsePayload = {
            message: "Contract is under review",
            contextType,
            data: {
              contractRates: [],
              contractNTRates: [],
            },
          };

          await logContractRate({
            apiName: "CONTRACT_RATE",
            apiKey: null,
            contextType,
            requestBody: req.body,
            responseBody: responsePayload,
            status: "SUCCESS",
          });

          return responsePayload;
        }

        // Approved → resolve rates per service-subservice
        const { contractRates: allContractRates, contractNTRates: allContractNTRates } =
          await resolveContractRatesForBookingContract(contract, filters, clientId, companyId);


        if (!allContractRates.length && !allContractNTRates.length) {
          throw AppError.notFound("No contract rate found for given filters");
        }

        const mappedRates = mapContractRateGroupsForBookingCharge(allContractRates, allContractNTRates);

        responsePayload = {
          message: "Contract rate(s) found",
          contextType,
          data: {
            contractRates: mappedRates.contractRates,
            contractNTRates: mappedRates.contractNTRates,
          },
        };

        await logContractRate({
          apiName: "CONTRACT_RATE",
          apiKey: null,
          contextType,
          requestBody: req.body,
          responseBody: responsePayload,
          status: "SUCCESS",
        });

        return responsePayload;
      } else {
        // ---------------- FALLBACK STANDARD CONTRACT ----------------
        const fallbackContract = await prisma.CNB_Contract_Header.findFirst({
          where: {
            isActive: true,
            standardContract: true,
            type: contractType,
            companyId,
            contractStartDate: { lte: new Date(filters.date) },
            contractEndDate: { gte: new Date(filters.date) },
            clientId: clientId,
          },
          include: {
            status: {
              select: { codeValue: true },
            },
            rateCharts: contractRateChartInclude,
            ntRateCharts: contractRateChartInclude,
          },
        });

        if (fallbackContract) {
          // Check if standard contract is approved
          if (fallbackContract.status.codeValue !== "Approved") {
            responsePayload = {
              message: "Standard Contract is under review",
              contextType,
              data: {
                contractRates: [],
                contractNTRates: [],
              },
            };

            await logContractRate({
              apiName: "CONTRACT_RATE",
              apiKey: null,
              contextType,
              requestBody: req.body,
              responseBody: responsePayload,
              status: "SUCCESS",
            });

            return responsePayload;
          }

          const { contractRates: allContractRates, contractNTRates: allContractNTRates } =
            await resolveContractRatesForBookingContract(fallbackContract, filters, clientId, companyId);


          if (allContractRates.length || allContractNTRates.length) {
            const mappedRates = mapContractRateGroupsForBookingCharge(allContractRates, allContractNTRates);

            responsePayload = {
              message: "Contract rate(s) found",
              contextType,
              data: {
                contractRates: mappedRates.contractRates,
                contractNTRates: mappedRates.contractNTRates,
              },
            };

            await logContractRate({
              apiName: "CONTRACT_RATE",
              apiKey: null,
              contextType,
              requestBody: req.body,
              responseBody: responsePayload,
              status: "SUCCESS",
            });

            return responsePayload;
          }
        }

        // ---------------- NO CONTRACT ----------------
        responsePayload = {
            message: "No contract found",
            contextType,
            data: {
                contractRates: [],
                contractNTRates: [],
            },
        };
        
        await logContractRate({
            apiName: "CONTRACT_RATE",
            apiKey: null,
            contextType,
            requestBody: req.body,
            responseBody: responsePayload,
            status: "SUCCESS",
        });
        
        return responsePayload;
      }
    } catch (error) {
      await logContractRate({
        apiName: "CONTRACT_RATE",
        apiKey: null,
        contextType,
        requestBody: req.body,
        responseBody: null,
        status: "ERROR",
        errorMessage: error.message,
      });

      throw error;
    }
  }));

/**
 * @swagger
 * /booking/dashboard:
 *   post:
 *     summary: Fetch Orders / Booking Dashboard
 *     tags: [Bookings]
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
 *               customerId:
 *                 type: string
 *               period:
 *                 type: string
 *                 enum: [today, yesterday, this_week, this_month, this_quarter, this_year, all, custom]
 *                 default: all
 *               fromDate:
 *                 type: string
 *                 format: date
 *               toDate:
 *                 type: string
 *                 format: date
 *               branchId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Orders dashboard fetched successfully
 */
router.post("/dashboard", requestHandler(async (req) => {
    const companyId = req.headers["company"] || req.body?.companyId || null;
    const clientId = req.user?.clientId
        ? Number(req.user.clientId)
        : (req.body?.clientId ? Number(req.body.clientId) : null);
    const branchId = req.body?.branchId || req.headers["branch"] || null;
    const customerId = req.body?.customerId || req.user?.customerId || null;

    const data = await bookingDashboardService.getOrdersDashboard(req.body || {}, {
        clientId,
        companyId,
        branchId,
        customerId,
    });

    return {
        status: "success",
        message: "Orders dashboard fetched successfully",
        data,
    };
}));

module.exports = router;

