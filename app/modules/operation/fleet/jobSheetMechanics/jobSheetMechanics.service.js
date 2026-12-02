const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const {
  prepareDocumentRows,
} = require("../../../../shared/files/fileAttachmentService");

const {
  mapAttachmentsWithSignedUrl,
} = require("../../../../shared/files/signedUrlResolver");

const JobSheetMechanics = {};

JobSheetMechanics.searchMechanicJobSheets = async (body) => {
  try {
    const {
      page = 1,
      limit = 50,
      mechanicId,
      search = "",
      filters = {},
      include = {},
    } = body;

    const skip = (page - 1) * limit;

    // base filter: only active/non-removed assignments, only Submitted JobSheets (Draft and Cancelled excluded)
    const whereClause = {
      mechanicId,
      status: { codeValue: { notIn: ["Removed"] } },
      jobSheet: { status: { codeValue: "Submitted" } },
      NOT: {
        preventiveMaintenace: { isRemoved: true },
      },
    };

    // filters.statusId -> single or multi
    if (filters.statusId) {
      whereClause.statusId = Array.isArray(filters.statusId)
        ? { in: filters.statusId.filter(Boolean) }
        : filters.statusId;
    }

    // search -> OR across relevant text fields
    if (search?.trim()) {
      whereClause.AND = [
        {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { mechanicType: { contains: search, mode: "insensitive" } },
            { status: { codeValue: { contains: search, mode: "insensitive" } } },
            { jobSheet: { jobSheetNumber: { contains: search, mode: "insensitive" } } },
            { jobSheet: { vehicleNumber: { contains: search, mode: "insensitive" } } },
          ],
        },
      ];
    }

    // default select fields hamesha zaroori
    const baseSelect = {
      id: true,
      jobSheetId: true,
      mechanicId: true,
      statusId: true,
      startDate: true,
      endDate: true,
      holdDate: true,
      resumeDate: true,
      createdAt: true,
      documents: true,
    };

    const [data, total] = await Promise.all([
      prisma.FLT_Mechanics_Assigned_To_Jobsheet.findMany({
        where: whereClause,
        select: { ...baseSelect, ...include },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.FLT_Mechanics_Assigned_To_Jobsheet.count({ where: whereClause }),
    ]);

    await Promise.all(
      data.map(async (assignment) => {
        if (Array.isArray(assignment.documents) && assignment.documents.length) {
          assignment.documents = await mapAttachmentsWithSignedUrl(assignment.documents);
        }
      }),
    );

    return {
      message: "Mechanic jobSheets fetched successfully",
      data: { data, total, page, limit },
    };
  } catch (err) {
    throw commonErrorHandler(err, "Mechanic", "searchMechanicJobSheets");
  }
};

JobSheetMechanics.searchMechanicWorkItemMaterials = async (assignmentId) => {
  try {
    const assignment =
      await prisma.FLT_Mechanics_Assigned_To_Jobsheet.findUnique({
        where: { id: assignmentId },
        select: {
          id: true,
          jobSheetId: true,
          workItemId: true,
          workItem: { select: { id: true, itemName: true } },
        },
      });

    if (!assignment) throw AppError.notFound("Mechanic assignment not found");
    if (!assignment.workItemId)
      throw AppError.badRequest("No workItem linked to this assignment");

    const materials = await prisma.FLT_Jobsheet_Material_Requirement.findMany({
      where: {
        jobSheetId: assignment.jobSheetId,
        workItemId: assignment.workItemId,
      },
      include: {
        item: true,
        itemGroup: true,
        itemSubGroup: true,
      },
      orderBy: { lineNo: "asc" },
    });

    return {
      message: "Materials fetched successfully",
      data: {
        assignment: {
          id: assignment.id,
          workItemId: assignment.workItemId,
          workItem: assignment.workItem,
        },
        materials,
      },
    };
  } catch (err) {
    throw commonErrorHandler(err, "Mechanic", "getMechanicWorkItemMaterials");
  }
};

const findAssignment = async (tx, assignmentId, mechanicId) => {
  const assignment = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findFirst({
    where: {
      id: assignmentId,
      mechanicId,
    },
    include: {
      status: true,
    },
  });

  if (!assignment) {
    throw AppError.notFound(
      "Assignment not found or does not belong to logged in mechanic",
    );
  }

  return assignment;
};

const attachDocumentsToAssignment = async (
  tx,
  assignmentId,
  documentsMeta = [],
  files = [],
  user = {},
) => {
  if (!documentsMeta.length) return;

  const uploadBody = {
    clientId: user.clientId,
    companyId: user.companyId,
    createdBy: user.name,
    createdByRole: user.role,
    createdById: user.id,
  };

  const docRows = await prepareDocumentRows(
    documentsMeta,
    files,
    uploadBody,
    "MechanicAssignment",
  );

  if (docRows.length) {
    await tx.MST_GBL_Document.createMany({
      data: docRows.map(({ _uniqueId, ...r }) => ({
        ...r,
        mechanicAssignmentId: assignmentId,
      })),
    });
  }
};

// ─── Start ────────────────────────────────────────────────────────────────────
JobSheetMechanics.startWork = async (
  assignmentId,
  body,
  mechanicId,
  documentsMeta,
  files,
  user,
) => {
  try {
    const { startDate, remarks } = body;
    if (!startDate) throw AppError.badRequest("startDate is required");

    return await prisma.$transaction(async (tx) => {
      const assignment = await findAssignment(tx, assignmentId, mechanicId);

      if (assignment.status?.codeValue === "Started") {
        throw AppError.badRequest("Work already started");
      }

      if (assignment.status?.codeValue === "Completed") {
        throw AppError.badRequest("Work already completed");
      }

      // ─── Ensure mechanic doesn't already have another ongoing work ───
      const activeAssignment = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findFirst({
        where: {
          mechanicId,
          id: { not: assignmentId },
          status: {
            codeValue: { in: ["Started", "Resumed"] },
          },
        },
        select: {
          id: true,
          jobSheetId: true,
          status: { select: { codeValue: true } },
        },
      });

      if (activeAssignment) {
        throw AppError.badRequest(
          `You already have an ongoing work (status: ${activeAssignment.status?.codeValue}). Please complete or hold it before starting a new one.`,
        );
      }

      const startedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "JSMechanicsStatus", codeValue: "Started" },
      });

      if (!startedStatus) throw AppError.notFound("Started status not found");

      const [updated] = await Promise.all([
        tx.FLT_Mechanics_Assigned_To_Jobsheet.update({
          where: { id: assignmentId },
          data: {
            startDate: new Date(startDate),
            statusId: startedStatus.id,
          },
        }),

        tx.FLT_Mechanic_Work_Log.create({
          data: {
            assignmentId: assignmentId,
            mechanicId: mechanicId,
            status: "Started",
            punchStartDate: new Date(startDate),
            remarks: remarks ?? null,
          },
        }),
      ]);

      await attachDocumentsToAssignment(
        tx,
        assignmentId,
        documentsMeta,
        files,
        user,
      );

      if (assignment.preventiveMaintenaceId) {
        await tx.FLT_Jobsheet_Preventive_Maintenance.update({
          where: { id: assignment.preventiveMaintenaceId },
          data: { workStatus: "InProgress" },
        });
      } else if (assignment.jobSheetId && assignment.workItemId) {
        await tx.FLT_Jobsheet_Preventive_Maintenance.updateMany({
          where: {
            jobSheetId: assignment.jobSheetId,
            workItemId: assignment.workItemId,
          },
          data: { workStatus: "InProgress" },
        });
      }

      return {
        message: "Work started successfully",
        data: { assignment: updated },
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, "Mechanic", "startWork");
  }
};
// ─── Hold ─────────────────────────────────────────────────────────────────────
JobSheetMechanics.holdWork = async (
  assignmentId,
  body,
  mechanicId,
  documentsMeta,
  files,
  user,
) => {
  try {
    const { remarks } = body;
    const holdDate = new Date();

    return await prisma.$transaction(async (tx) => {
      const assignment = await findAssignment(tx, assignmentId, mechanicId);

      if (!["Started", "Resumed"].includes(assignment.status?.codeValue)) {
        throw AppError.badRequest(
          "Work can only be put on hold when Started or Resumed",
        );
      }

      const onHoldStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "JSMechanicsStatus", codeValue: "OnHold" },
      });

      if (!onHoldStatus) throw AppError.notFound("OnHold status not found");

      // Set punchEndDate for the last open log (Started or Resumed)
      const lastLog = await tx.FLT_Mechanic_Work_Log.findFirst({
        where: {
          assignmentId,
          status: { in: ["Started", "Resumed"] },
          punchEndDate: null,
        },
        orderBy: { createdAt: "desc" },
      });

      await attachDocumentsToAssignment(
        tx,
        assignmentId,
        documentsMeta,
        files,
        user,
      );

      const [updated] = await Promise.all([
        tx.FLT_Mechanics_Assigned_To_Jobsheet.update({
          where: { id: assignmentId },
          data: {
            holdDate: new Date(holdDate),
            statusId: onHoldStatus.id,
          },
          include: { status: true, workLogs: true },
        }),
        // Close the last open log (Started or Resumed)
        ...(lastLog
          ? [
              tx.FLT_Mechanic_Work_Log.update({
                where: { id: lastLog.id },
                data: { punchHoldDate: new Date(holdDate) },
              }),
            ]
          : []),

        // Create a new hold log
        tx.FLT_Mechanic_Work_Log.create({
          data: {
            assignmentId,
            status: "OnHold",
            punchHoldDate: new Date(holdDate),
            remarks: remarks ?? null,
            mechanicId: mechanicId,
          },
        }),
      ]);

      return {
        message: "Work put on hold successfully",
        data: { assignment: updated },
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, "Mechanic", "holdWork");
  }
};

// ─── Resume ───────────────────────────────────────────────────────────────────
JobSheetMechanics.resumeWork = async (
  assignmentId,
  body,
  mechanicId,
  documentsMeta,
  files,
  user,
) => {
  try {
    const { remarks } = body;
    const resumeDate = new Date();

    return await prisma.$transaction(async (tx) => {
      const assignment = await findAssignment(tx, assignmentId, mechanicId);

      if (assignment.status?.codeValue !== "OnHold") {
        throw AppError.badRequest("Work can only be resumed when OnHold");
      }

      // ─── Ensure mechanic doesn't already have another ongoing work ───
      const activeAssignment = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findFirst({
        where: {
          mechanicId,
          id: { not: assignmentId },
          status: {
            codeValue: { in: ["Started", "Resumed"] },
          },
        },
        select: {
          id: true,
          jobSheetId: true,
          status: { select: { codeValue: true } },
        },
      });

      if (activeAssignment) {
        throw AppError.badRequest(
          `You already have an ongoing work (status: ${activeAssignment.status?.codeValue}). Please complete or hold it before resuming another work.`,
        );
      }

      const resumedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: "JSMechanicsStatus", codeValue: "Resumed" },
      });
      if (!resumedStatus) throw AppError.notFound("Resumed status not found");

      await attachDocumentsToAssignment(
        tx,
        assignmentId,
        documentsMeta,
        files,
        user,
      );

      const [updated] = await Promise.all([
        tx.FLT_Mechanics_Assigned_To_Jobsheet.update({
          where: { id: assignmentId },
          data: {
            resumeDate: new Date(resumeDate),
            statusId: resumedStatus.id,
          },
        }),
        tx.FLT_Mechanic_Work_Log.create({
          data: {
            assignmentId,
            status: "Resumed",
            punchResumeDate: new Date(resumeDate),
            remarks: remarks ?? null,
            mechanicId: mechanicId,
          },
        }),
      ]);

      return {
        message: "Work resumed successfully",
        data: { assignment: updated },
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, "Mechanic", "resumeWork");
  }
};

// ─── End ──────────────────────────────────────────────────────────────────────
JobSheetMechanics.endWork = async (
  assignmentId,
  body,
  mechanicId,
  documentsMeta,
  files,
  user,
) => {
  try {
    const { endDate, remarks } = body;

    if (!endDate) throw AppError.badRequest("endDate is required");

    return await prisma.$transaction(async (tx) => {
      const assignment = await findAssignment(tx, assignmentId, mechanicId);

      if (!assignment.workItemId)
        throw AppError.badRequest(
          "workItemId is required in mechanic assignment",
        );

      if (assignment.status?.codeValue === "Completed")
        throw AppError.badRequest("Work already completed");

      if (assignment.status?.codeValue === "OnHold")
        throw AppError.badRequest(
          "Cannot end work while on hold, resume first",
        );

      const jobSheet = await tx.FLT_JobSheet_Header.findUnique({
        where: { id: assignment.jobSheetId },
        select: {
          vehicleId: true,
          vehicleNumber: true,
          kmReading: true,
          workshopType: true,
          vendorName: true,
        },
      });

      if (!jobSheet) throw AppError.notFound("JobSheet not found");

      const completedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
          codeType: "JSMechanicsStatus",
          codeValue: "Completed",
        },
      });

      if (!completedStatus)
        throw AppError.notFound("Completed status not found");

      const lastLog = await tx.FLT_Mechanic_Work_Log.findFirst({
        where: {
          assignmentId,
          status: {
            in: ["Started", "Resumed"],
          },
          punchEndDate: null,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      await attachDocumentsToAssignment(
        tx,
        assignmentId,
        documentsMeta,
        files,
        user,
      );

      // Assignment + Work Log + Work Item
      await Promise.all([
        tx.FLT_Mechanics_Assigned_To_Jobsheet.update({
          where: {
            id: assignmentId,
          },
          data: {
            endDate: new Date(endDate),
            statusId: completedStatus.id,
          },
        }),

        ...(lastLog
          ? [
              tx.FLT_Mechanic_Work_Log.update({
                where: {
                  id: lastLog.id,
                },
                data: {
                  punchEndDate: new Date(endDate),
                },
              }),
            ]
          : []),

        tx.FLT_Mechanic_Work_Log.create({
          data: {
            assignmentId,
            status: "Completed",
            punchEndDate: new Date(endDate),
            remarks: remarks ?? null,
            mechanicId: mechanicId,
          },
        }),

        tx.FLT_WorkItem_Against_Jobsheet.create({
          data: {
            jobSheetId: assignment.jobSheetId,
            workShopType: jobSheet.workshopType,
            workShopVendor: jobSheet.vendorName || null,
            workItemId: assignment.workItemId,
            kmReading: jobSheet.kmReading ?? null,
            vehicleNumber: jobSheet.vehicleNumber || null,
            vehicleId: jobSheet.vehicleId || null,
            nextServiceKm: null,
            remarks: remarks ?? null,
          },
        }),
      ]);

      const updated = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findUnique({
        where: {
          id: assignmentId,
        },
        include: {
          status: true,
          workLogs: true,
        },
      });

      const pmId = assignment.preventiveMaintenaceId;
      if (pmId) {
        const pendingMechanics = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findMany({
          where: {
            preventiveMaintenaceId: pmId,
            id: { not: assignmentId },
            status: {
              codeValue: { notIn: ["Completed", "Removed"] },
            },
          },
          select: { id: true },
        });

        if (!pendingMechanics.length) {
          await tx.FLT_Jobsheet_Preventive_Maintenance.update({
            where: { id: pmId },
            data: { workStatus: "Completed" },
          });
        }
      } else if (assignment.jobSheetId && assignment.workItemId) {
        const pendingMechanics = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findMany({
          where: {
            jobSheetId: assignment.jobSheetId,
            workItemId: assignment.workItemId,
            id: { not: assignmentId },
            status: {
              codeValue: { notIn: ["Completed", "Removed"] },
            },
          },
          select: { id: true },
        });

        if (!pendingMechanics.length) {
          await tx.FLT_Jobsheet_Preventive_Maintenance.updateMany({
            where: {
              jobSheetId: assignment.jobSheetId,
              workItemId: assignment.workItemId,
            },
            data: { workStatus: "Completed" },
          });
        }
      }

      return {
        message: "Work completed successfully",
        data: {
          assignment: updated,
        },
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, "Mechanic", "endWork");
  }
};

module.exports = JobSheetMechanics;
