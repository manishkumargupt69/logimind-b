const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const repository = require("./packingMaterialIssueagainstjob.repository");

const CREATED_STATUS = "Created";
const APPROVED_STATUS = "Approved";
const CANCELLED_STATUS = "Cancelled";
const STARTED_STATUS = "Started";

const toNumber = (value, defaultValue = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : defaultValue;
};

const requireValue = (value, fieldName) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        throw AppError.badRequest(`${fieldName} is required`);
    }
    return value;
};

const getActor = (req) => ({
    clientId: req.user?.clientId ?? req.body?.clientId,
    companyId: req.headers?.company || req.body?.companyId,
    userName: req.user?.name || req.body?.createdBy || "System",
    userId: req.user?.id || req.body?.createdById || null,
    userRole: req.user?.role || req.body?.createdByRole || null,
});

const normalizePage = (value, fallback) => {
    const parsed = Number(value || fallback);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const normalizeInstructions = (booking, extraInstructions) => {
    const bookingInstructions = (booking.instructions || [])
        .map((item) => item.description || item.instructionName)
        .filter(Boolean);

    return [extraInstructions, ...bookingInstructions]
        .filter(Boolean)
        .map((item) => String(item).trim())
        .filter(Boolean)
        .join("; ") || null;
};

const formatBranchName = (branch) => {
    if (!branch) return null;
    return branch.branchCode ? `${branch.branchName} (${branch.branchCode})` : branch.branchName;
};

const buildFallbackNumber = (prefix, bookingNo, sequence) => (
    `${prefix}-${String(bookingNo || "BR").replace(/\s+/g, "")}-${String(sequence).padStart(3, "0")}`
);

const buildHeaderPayload = ({ booking, bookingJob, actor, body, sequence, reissueOfId = null }) => {
    const issueLocationId = body.issueLocationId || booking.servingBranchId || booking.bookingBranchId || null;
    const issueLocationName = body.issueLocationName
        || formatBranchName(booking.servingBranch)
        || formatBranchName(booking.bookingBranch);

    return {
        jobNumber: body.jobNumber || buildFallbackNumber("JOB", booking.bookingNo, sequence),
        materialIssueNumber: body.materialIssueNumber || buildFallbackNumber("PMI", booking.bookingNo, sequence),
        issueSlipStatus: body.issueSlipStatus || CREATED_STATUS,
        jobStatus: body.jobStatus || STARTED_STATUS,
        bookingRequestId: booking.id,
        bookingNo: booking.bookingNo,
        bookingJobId: body.bookingJobId || bookingJob?.id || null,
        brBranchId: booking.bookingBranchId || null,
        brBranchName: formatBranchName(booking.bookingBranch),
        customerId: booking.customerId || null,
        customerName: booking.customerName || null,
        materialDropLocation: body.materialDropLocation || booking.consignorAddress || null,
        materialDropDate: body.materialDropDate ? new Date(body.materialDropDate) : (bookingJob?.startDate || new Date()),
        instructions: normalizeInstructions(booking, body.instructions || bookingJob?.instructions),
        issueLocationId,
        issueLocationName,
        reissueOfId,
        remarks: body.remarks || null,
        clientId: actor.clientId,
        companyId: actor.companyId,
        createdBy: actor.userName,
        createdById: actor.userId,
        createdByRole: actor.userRole,
    };
};

const buildManualDetailRows = (details = [], issueId) => details.map((item, index) => ({
    packingMaterialIssueId: issueId,
    lineNo: item.lineNo || index + 1,
    itemId: requireValue(item.itemId, `details[${index}].itemId`),
    itemCode: item.itemCode || null,
    itemName: item.itemName || null,
    requiredQty: toNumber(item.requiredQty),
    stockQty: toNumber(item.stockQty),
    allocatedQty: toNumber(item.allocatedQty, toNumber(item.requiredQty)),
    issuedQty: item.issuedQty === undefined || item.issuedQty === null ? null : toNumber(item.issuedQty),
    uom: item.uom || null,
    itemTypeId: item.itemTypeId || null,
    itemType: item.itemType || null,
    displayGhu: item.displayGhu === true,
    itemUsed: item.itemUsed === true,
    remarks: item.remarks || null,
}));

const calculateRequiredMaterialRows = async (tx, { booking, actor, issueLocationId }) => {
    const materialMap = new Map();

    (booking.articles || []).forEach((bookingArticle) => {
        const articleQty = toNumber(bookingArticle.quantity, 1);
        const packingMaterials = bookingArticle.article?.packingMaterials || [];

        packingMaterials.forEach((material) => {
            const item = material.item;
            if (!item) return;

            const requiredQty = toNumber(material.requiredQty) * articleQty;
            const existing = materialMap.get(item.id) || {
                itemId: item.id,
                itemCode: item.itemCode || null,
                itemName: item.itemName || null,
                requiredQty: 0,
                uom: material.requiredUom || item.uom || item.outWardUnit || item.inWardUnit || null,
                itemTypeId: item.itemTypeId || null,
                itemType: item.itemType?.codeValue || item.itemType?.description || null,
                displayGhu: item.ghu === true,
                itemUsed: item.used === true,
                remarks: material.remarks || null,
            };

            existing.requiredQty += requiredQty;
            materialMap.set(item.id, existing);
        });
    });

    const rows = Array.from(materialMap.values());
    if (!rows.length) {
        throw AppError.badRequest("No packing material configured for selected order articles");
    }

    const stockRows = await repository.sumStockByItem(tx, {
        itemIds: rows.map((item) => item.itemId),
        locationId: issueLocationId,
        clientId: actor.clientId,
        companyId: actor.companyId,
    });
    const stockMap = new Map(stockRows.map((item) => [item.itemId, toNumber(item._sum?.stockQty)]));

    return rows.map((item, index) => ({
        lineNo: index + 1,
        ...item,
        stockQty: stockMap.get(item.itemId) || 0,
        allocatedQty: item.requiredQty,
        issuedQty: null,
    }));
};

const buildSearchWhere = (req) => {
    const actor = getActor(req);
    const filters = req.body?.filters || {};
    const where = { deleted: false };

    if (req.user?.role !== "Super Admin") {
        where.clientId = actor.clientId;
        where.companyId = actor.companyId;
    }

    ["bookingRequestId", "bookingNo", "materialIssueNumber", "issueSlipStatus", "jobStatus"].forEach((field) => {
        const value = req.body?.[field] ?? filters[field];
        if (value !== undefined && value !== null && String(value).trim() !== "") {
            where[field] = String(value).trim();
        }
    });

    return where;
};

const generateIssue = async (req) => {
    const actor = getActor(req);
    const body = req.body || {};
    const bookingRequestId = requireValue(body.bookingRequestId || body.orderId, "bookingRequestId");

    return prisma.$transaction(async (tx) => {
        const booking = await repository.findBookingForPackingIssue(tx, bookingRequestId);
        if (!booking) throw AppError.notFound("Booking order");

        const existing = await repository.findIssueByBooking(tx, {
            bookingRequestId,
            clientId: actor.clientId,
            companyId: actor.companyId,
        });
        if (existing && body.force !== true) {
            throw AppError.badRequest("Packing material issue already exists for selected order");
        }

        const bookingJob = await repository.findBookingJob(tx, {
            bookingRequestId,
            bookingJobId: body.bookingJobId,
        });
        const sequence = await repository.countIssuesForBooking(tx, {
            bookingRequestId,
            clientId: actor.clientId,
            companyId: actor.companyId,
        }) + 1;
        const headerPayload = buildHeaderPayload({ booking, bookingJob, actor, body, sequence });
        const detailRows = Array.isArray(body.details) && body.details.length
            ? buildManualDetailRows(body.details, "pending")
            : await calculateRequiredMaterialRows(tx, {
                booking,
                actor,
                issueLocationId: headerPayload.issueLocationId,
            });

        if (body.submit === true) {
            headerPayload.issueSlipStatus = APPROVED_STATUS;
        }

        const created = await repository.createIssue(tx, {
            ...headerPayload,
            details: {
                create: detailRows.map(({ packingMaterialIssueId: _ignored, ...item }) => item),
            },
        });

        return {
            message: body.submit === true
                ? "Packing material issue generated and submitted successfully"
                : "Packing material issue generated successfully",
            data: created,
        };
    });
};

const searchIssues = async (req) => {
    const page = normalizePage(req.body?.page, 1);
    const limit = normalizePage(req.body?.limit, 50);
    const where = buildSearchWhere(req);
    const [data, totalRecords] = await Promise.all([
        repository.searchIssues({
            where,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: { createdAt: "desc" },
        }),
        repository.countIssues(where),
    ]);

    return {
        message: "Packing material issue fetched successfully",
        data: {
            data,
            totalRecords,
            page,
            limit,
        },
    };
};

const getIssueById = async (req) => {
    const issue = await repository.findIssueById(null, req.params.id);
    if (!issue) throw AppError.notFound("Packing material issue");

    return {
        message: "Packing material issue fetched successfully",
        data: issue,
    };
};

const createManualIssue = async (req) => {
    const actor = getActor(req);
    const body = req.body || {};
    const bookingRequestId = requireValue(body.bookingRequestId || body.orderId, "bookingRequestId");

    return prisma.$transaction(async (tx) => {
        const booking = await repository.findBookingForPackingIssue(tx, bookingRequestId);
        if (!booking) throw AppError.notFound("Booking order");

        const bookingJob = await repository.findBookingJob(tx, {
            bookingRequestId,
            bookingJobId: body.bookingJobId,
        });
        const sequence = await repository.countIssuesForBooking(tx, {
            bookingRequestId,
            clientId: actor.clientId,
            companyId: actor.companyId,
        }) + 1;
        const headerPayload = buildHeaderPayload({ booking, bookingJob, actor, body, sequence });
        const details = buildManualDetailRows(body.details || [], "pending");
        if (!details.length) throw AppError.badRequest("details is required");

        if (body.submit === true) {
            headerPayload.issueSlipStatus = APPROVED_STATUS;
        }

        const created = await repository.createIssue(tx, {
            ...headerPayload,
            details: {
                create: details.map(({ packingMaterialIssueId: _ignored, ...item }) => item),
            },
        });

        return {
            message: body.submit === true
                ? "Packing material issue added and submitted successfully"
                : "Packing material issue added successfully",
            data: created,
        };
    });
};

const updateIssue = async (req) => {
    const actor = getActor(req);
    const body = req.body || {};

    return prisma.$transaction(async (tx) => {
        const existing = await repository.findIssueById(tx, req.params.id);
        if (!existing) throw AppError.notFound("Packing material issue");
        if (existing.issueSlipStatus === APPROVED_STATUS) {
            throw AppError.badRequest("Approved packing material issue cannot be edited");
        }

        const updatePayload = {
            ...(body.submit === true ? { issueSlipStatus: APPROVED_STATUS } : body.issueSlipStatus ? { issueSlipStatus: body.issueSlipStatus } : {}),
            ...(body.jobStatus ? { jobStatus: body.jobStatus } : {}),
            ...(body.materialDropLocation !== undefined ? { materialDropLocation: body.materialDropLocation || null } : {}),
            ...(body.materialDropDate !== undefined ? { materialDropDate: body.materialDropDate ? new Date(body.materialDropDate) : null } : {}),
            ...(body.instructions !== undefined ? { instructions: body.instructions || null } : {}),
            ...(body.issueLocationId !== undefined ? { issueLocationId: body.issueLocationId || null } : {}),
            ...(body.issueLocationName !== undefined ? { issueLocationName: body.issueLocationName || null } : {}),
            ...(body.remarks !== undefined ? { remarks: body.remarks || null } : {}),
            updateBy: actor.userName,
            updateAt: new Date(),
        };

        if (Array.isArray(body.details)) {
            await repository.deleteIssueDetails(tx, existing.id);
            const detailRows = buildManualDetailRows(body.details, existing.id);
            if (detailRows.length) {
                await repository.createIssueDetails(tx, detailRows);
            }
        }

        const updated = await repository.updateIssue(tx, existing.id, updatePayload);
        return {
            message: body.submit === true
                ? "Packing material issue updated and submitted successfully"
                : "Packing material issue updated successfully",
            data: updated,
        };
    });
};

const approveIssue = async (req) => {
    const actor = getActor(req);

    return prisma.$transaction(async (tx) => {
        const existing = await repository.findIssueById(tx, req.params.id);
        if (!existing) throw AppError.notFound("Packing material issue");
        if (existing.issueSlipStatus === CANCELLED_STATUS) {
            throw AppError.badRequest("Cancelled packing material issue cannot be approved");
        }

        const updated = await repository.updateIssue(tx, existing.id, {
            issueSlipStatus: APPROVED_STATUS,
            updateBy: actor.userName,
            updateAt: new Date(),
        });

        return {
            message: "Packing material issue approved successfully",
            data: updated,
        };
    });
};

const cancelIssue = async (req) => {
    const actor = getActor(req);

    return prisma.$transaction(async (tx) => {
        const existing = await repository.findIssueById(tx, req.params.id);
        if (!existing) throw AppError.notFound("Packing material issue");
        if (existing.issueSlipStatus === APPROVED_STATUS) {
            throw AppError.badRequest("Approved packing material issue cannot be cancelled");
        }

        const updated = await repository.updateIssue(tx, existing.id, {
            issueSlipStatus: CANCELLED_STATUS,
            jobStatus: CANCELLED_STATUS,
            cancelledBy: actor.userName,
            cancelledAt: new Date(),
            updateBy: actor.userName,
            updateAt: new Date(),
        });

        return {
            message: "Packing material issue cancelled successfully",
            data: updated,
        };
    });
};

const reissue = async (req) => {
    const actor = getActor(req);
    const body = req.body || {};

    return prisma.$transaction(async (tx) => {
        const source = await repository.findIssueById(tx, req.params.id);
        if (!source) throw AppError.notFound("Packing material issue");

        const booking = await repository.findBookingForPackingIssue(tx, source.bookingRequestId);
        if (!booking) throw AppError.notFound("Booking order");

        const sequence = await repository.countIssuesForBooking(tx, {
            bookingRequestId: source.bookingRequestId,
            clientId: actor.clientId,
            companyId: actor.companyId,
        }) + 1;
        const headerPayload = buildHeaderPayload({
            booking,
            bookingJob: null,
            actor,
            body: {
                ...source,
                ...body,
                bookingJobId: null,
                issueSlipStatus: CREATED_STATUS,
                jobStatus: STARTED_STATUS,
                materialIssueNumber: body.materialIssueNumber,
                jobNumber: body.jobNumber,
            },
            sequence,
            reissueOfId: source.id,
        });
        const detailRows = Array.isArray(body.details) && body.details.length
            ? buildManualDetailRows(body.details, "pending")
            : [];

        const created = await repository.createIssue(tx, {
            ...headerPayload,
            details: {
                create: detailRows.map(({ packingMaterialIssueId: _ignored, ...item }) => item),
            },
        });

        return {
            message: "Packing material issue reissued successfully",
            data: created,
        };
    });
};

const softDeleteIssue = async (req) => {
    const actor = getActor(req);
    const issue = await repository.findIssueById(null, req.params.id);
    if (!issue) throw AppError.notFound("Packing material issue");
    if (issue.issueSlipStatus === APPROVED_STATUS) {
        throw AppError.badRequest("Approved packing material issue cannot be deleted");
    }

    const deleted = await repository.updateIssue(null, issue.id, {
        deleted: true,
        deletedBy: actor.userName,
        deletedAt: new Date(),
    });

    return {
        message: "Packing material issue deleted successfully",
        data: deleted,
    };
};

module.exports = {
    generateIssue,
    searchIssues,
    getIssueById,
    createManualIssue,
    updateIssue,
    approveIssue,
    cancelIssue,
    reissue,
    softDeleteIssue,
};
