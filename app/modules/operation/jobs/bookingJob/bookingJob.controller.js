const router = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require('../../../../shared/errors/commonErrorHandler');
const AppError = require('../../../../shared/errors/AppError');

const {
    fetchAllData,
    fetchById,
} = require("../../../../shared/helpers/masterCreator")({ table: "OPS_BR_Job" });

const JOB_STATUS = {
    DUE: 'Due',
    IN_PROGRESS: 'In_Progress',
    COMPLETED: 'Completed',
};

const ACTIVITY_STATUS = {
    PENDING: 'Pending',
    IN_PROGRESS: 'In-Progress',
    COMPLETED: 'Completed',
};

function normalizeLookupValue(value) {
    if (value === undefined || value === null) {
        return null;
    }

    const normalized = String(value).trim().toLowerCase();
    return normalized || null;
}

function buildLookupSet(values = []) {
    return new Set(values.map(normalizeLookupValue).filter(Boolean));
}

function getBookingJobLookup(bookingJob) {
    return {
        service: buildLookupSet([bookingJob.serviceName]),
        subService: buildLookupSet([bookingJob.subServiceName]),
        job: buildLookupSet([bookingJob.jobName]),
    };
}

function getMasterJobLookup(job) {
    return {
        service: buildLookupSet([
            job.id,
            job.serviceId,
            job.service?.id,
            job.service?.serviceNameId,
            job.service?.nameCode,
            job.service?.serviceName?.id,
            job.service?.serviceName?.itemName,
            job.service?.serviceName?.nameCode,
        ]),
        subService: buildLookupSet([
            job.subServiceId,
            job.subService?.id,
            job.subService?.subServiceNameId,
            job.subService?.name,
            job.subService?.subServiceName?.id,
            job.subService?.subServiceName?.itemName,
            job.subService?.subServiceName?.nameCode,
        ]),
        job: buildLookupSet([
            job.id,
            job.jobNameId,
            job.jobName?.id,
            job.jobName?.nameCode,
            job.jobName?.jobName?.id,
            job.jobName?.jobName?.codeValue,
            job.jobName?.jobName?.nameCode,
        ]),
    };
}

function hasIntersection(leftSet, rightSet) {
    if (!leftSet.size || !rightSet.size) {
        return false;
    }

    for (const item of leftSet) {
        if (rightSet.has(item)) {
            return true;
        }
    }

    return false;
}

function isMatchingMasterJob(bookingJob, masterJob) {
    const bookingLookup = getBookingJobLookup(bookingJob);
    const masterLookup = getMasterJobLookup(masterJob);

    const serviceMatched = hasIntersection(bookingLookup.service, masterLookup.service);
    const subServiceMatched = hasIntersection(bookingLookup.subService, masterLookup.subService);
    const jobMatched = hasIntersection(bookingLookup.job, masterLookup.job);

    if (serviceMatched && subServiceMatched && jobMatched) {
        return true;
    }

    return jobMatched && (serviceMatched || subServiceMatched);
}

function mapTaskInstructions(taskInstructions = []) {
    return taskInstructions.map((item) => ({
        id: item.id,
        remarks: item.remarks || null,
        instruction: item.instruction,
    }));
}

function mapTaskActions(taskActions = []) {
    return taskActions.map((item) => ({
        id: item.id,
        actionType: item.actionType,
        actionText: item.actionText,
        mandatory: item.mandatory,
    }));
}

function enrichBookingTasks(bookingTasks = [], masterTasks = []) {
    if (!Array.isArray(bookingTasks) || !bookingTasks.length || !Array.isArray(masterTasks) || !masterTasks.length) {
        return bookingTasks;
    }

    return bookingTasks.map((task) => {
        const matchedTask = masterTasks.find((masterTask) => {
            if (task.sequence !== undefined && task.sequence !== null && masterTask.sequence !== undefined && masterTask.sequence !== null) {
                return Number(task.sequence) === Number(masterTask.sequence);
            }

            return normalizeLookupValue(task.name) === normalizeLookupValue(masterTask.name);
        });

        if (!matchedTask) {
            return task;
        }

        return {
            ...task,
            taskInstructions: mapTaskInstructions(matchedTask.taskInstructions),
            taskActions: mapTaskActions(matchedTask.taskActions),
        };
    });
}

async function attachBookingTaskMeta(rows = []) {
    if (!Array.isArray(rows) || !rows.length) {
        return rows;
    }

    const bookingRequestIds = [...new Set(rows.map((row) => row.bookingRequestId).filter(Boolean))];
    if (!bookingRequestIds.length) {
        return rows;
    }

    const bookingServices = await prisma.OM_BR_Service.findMany({
        where: {
            bookingRequestId: { in: bookingRequestIds },
        },
        select: {
            bookingRequestId: true,
            bookingServiceJob: {
                select: {
                    job: {
                        select: {
                            id: true,
                            serviceId: true,
                            subServiceId: true,
                            jobNameId: true,
                            service: {
                                select: {
                                    id: true,
                                    serviceNameId: true,
                                    nameCode: true,
                                    serviceName: {
                                        select: {
                                            id: true,
                                            itemName: true,
                                            nameCode: true,
                                        },
                                    },
                                },
                            },
                            subService: {
                                select: {
                                    id: true,
                                    subServiceNameId: true,
                                    name: true,
                                    subServiceName: {
                                        select: {
                                            id: true,
                                            itemName: true,
                                            nameCode: true,
                                        },
                                    },
                                },
                            },
                            jobName: {
                                select: {
                                    id: true,
                                    nameCode: true,
                                    jobName: {
                                        select: {
                                            id: true,
                                            codeValue: true,
                                        },
                                    },
                                },
                            },
                            TaskMaster: {
                                where: { deleted: false },
                                select: {
                                    id: true,
                                    name: true,
                                    sequence: true,
                                    taskInstructions: {
                                        select: {
                                            id: true,
                                            remarks: true,
                                            instruction: {
                                                select: {
                                                    id: true,
                                                    name: true,
                                                    code: true,
                                                    nameCode: true,
                                                    description: true,
                                                    instructionType: {
                                                        select: {
                                                            id: true,
                                                            codeValue: true,
                                                        },
                                                    },
                                                },
                                            },
                                        },
                                    },
                                    taskActions: {
                                        select: {
                                            id: true,
                                            actionType: true,
                                            actionText: true,
                                            mandatory: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    });

    const bookingRequestJobMap = new Map();

    bookingServices.forEach((service) => {
        const jobs = (service.bookingServiceJob || [])
            .map((item) => item.job)
            .filter(Boolean);

        if (!jobs.length) {
            return;
        }

        const existingJobs = bookingRequestJobMap.get(service.bookingRequestId) || [];
        bookingRequestJobMap.set(service.bookingRequestId, existingJobs.concat(jobs));
    });

    return rows.map((row) => {
        const candidateJobs = bookingRequestJobMap.get(row.bookingRequestId) || [];
        const matchedJob = candidateJobs.find((job) => isMatchingMasterJob(row, job));

        const cnNumber = row.cnNumber || row.goodsConsignment?.gcNumber || null;
        const cnType = row.cnType || row.goodsConsignment?.gcType?.codeValue || null;
        const cnTypeId = row.cnTypeId || row.goodsConsignment?.gcTypeId || row.goodsConsignment?.gcType?.id || null;

        const enrichedRow = {
            ...row,
            cnNumber,
            cnType,
            cnTypeId,
            gcType: cnType,
            gcTypeId: cnTypeId,
        };

        if (!matchedJob || !Array.isArray(row.bookingTask) || !row.bookingTask.length) {
            return enrichedRow;
        }

        return {
            ...enrichedRow,
            bookingTask: enrichBookingTasks(row.bookingTask, matchedJob.TaskMaster || []),
        };
    });
}

async function markJobInProgress(tx, bookingJobId) {
    await tx.OPS_BR_Job.updateMany({
        where: {
            id: bookingJobId,
            status: { not: JOB_STATUS.COMPLETED },
        },
        data: { status: JOB_STATUS.IN_PROGRESS },
    });
}

async function markNextJobDue(tx, bookingJob) {
    const scopeFilter = bookingJob.gcId
        ? { gcId: bookingJob.gcId }
        : (bookingJob.bookingRequestId ? { bookingRequestId: bookingJob.bookingRequestId, gcId: null } : null);
    if (!scopeFilter) return;

    const nextJob = await tx.OPS_BR_Job.findFirst({
        where: {
            ...scopeFilter,
            sequence: { gt: bookingJob.sequence },
            status: { not: JOB_STATUS.COMPLETED },
        },
        orderBy: { sequence: 'asc' },
        select: { id: true },
    });

    if (nextJob) {
        await tx.OPS_BR_Job.update({
            where: { id: nextJob.id },
            data: { status: JOB_STATUS.DUE },
        });
    }
}

async function getOpenJobCompletionPrerequisites(tx, bookingJobId) {
    const [resources, pendingMaterialCount, pendingEquipmentCount] = await Promise.all([
        tx.OPS_BR_Job_Resource.findMany({
            where: { bookingJobId },
            select: {
                id: true,
                qty: true,
                roleId: true,
                role: {
                    select: {
                        roleName: true,
                        code: true,
                    },
                },
                _count: {
                    select: {
                        assignments: {
                            where: { isActive: true },
                        },
                    },
                },
            },
        }),
        tx.OPS_BR_Job_Material_Issue.count({ where: { bookingJobId } }),
        tx.OPS_BR_Job_Equipment.count({ where: { bookingJobId } }),
    ]);

    const pendingResources = resources.filter((resource) => {
        const requiredQty = Number(resource.qty || 0);
        return requiredQty > 0 && Number(resource._count.assignments || 0) < requiredQty;
    });
    const messages = [];

    if (pendingResources.length > 0) {
        const roles = pendingResources
            .map((resource) => resource.role?.roleName || resource.role?.code || resource.roleId)
            .filter(Boolean);
        messages.push(`Assign required job resources${roles.length ? ` (${roles.join(', ')})` : ''}`);
    }

    if (pendingMaterialCount > 0) {
        messages.push('Issue required job materials');
    }

    if (pendingEquipmentCount > 0) {
        messages.push('Allocate required job equipment');
    }

    return messages;
}

async function completeJobAndUnlockNext(tx, bookingJobId) {
    const bookingJob = await tx.OPS_BR_Job.findUnique({
        where: { id: bookingJobId },
        select: {
            id: true,
            gcId: true,
            bookingRequestId: true,
            sequence: true,
            status: true,
        },
    });

    if (!bookingJob || bookingJob.status === JOB_STATUS.COMPLETED) {
        return bookingJob;
    }

    const openPrerequisites = await getOpenJobCompletionPrerequisites(tx, bookingJob.id);
    if (openPrerequisites.length > 0) {
        throw AppError.unprocessable(`Job cannot be completed. Pending: ${openPrerequisites.join('; ')}`);
    }

    await tx.OPS_BR_Job.update({
        where: { id: bookingJob.id },
        data: { status: JOB_STATUS.COMPLETED },
    });

    await markNextJobDue(tx, bookingJob);
    return { ...bookingJob, status: JOB_STATUS.COMPLETED };
}

async function completeJobIfAllActivitiesDone(tx, bookingJobId) {
    const [activityCount, openActivityCount] = await Promise.all([
        tx.OPS_BR_Job_Activity.count({ where: { bookingJobId } }),
        tx.OPS_BR_Job_Activity.count({
            where: {
                bookingJobId,
                status: { not: ACTIVITY_STATUS.COMPLETED },
            },
        }),
    ]);

    if (activityCount > 0 && openActivityCount === 0) {
        return completeJobAndUnlockNext(tx, bookingJobId);
    }

    return null;
}

async function completeActivityIfAllActionsDone(tx, taskId, completionData) {
    const [actionCount, openActionCount] = await Promise.all([
        tx.OPS_BR_Activity_Action.count({ where: { taskId } }),
        tx.OPS_BR_Activity_Action.count({
            where: {
                taskId,
                completed: false,
            },
        }),
    ]);

    if (actionCount > 0 && openActionCount === 0) {
        return tx.OPS_BR_Job_Activity.update({
            where: { id: taskId },
            data: {
                status: ACTIVITY_STATUS.COMPLETED,
                completedAt: completionData.completedAt,
                inputCompletedAt: completionData.inputCompletedAt,
                performedAt: completionData.completedAt,
                inputPerformedAt: completionData.inputCompletedAt,
                remarks: completionData.remarks,
            },
        });
    }

    return null;
}

/**
 * @swagger
 * tags:
 *   - name: Booking Job
 *     description: Booking Job management APIs
 */

/**
 * @swagger
 * /bookingJob/search-bookingJob:
 *   post:
 *     summary: Search Booking Jobs with filters, pagination, and include relations
 *     description: Each booking job row includes bookingTask items. Matching task master instructions and actions are hydrated under bookingTask.taskInstructions and bookingTask.taskActions.
 *     tags: [Booking Job]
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
 *               sortBy:
 *                 type: string
 *                 example: createdAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *               search:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   jobName: "Pickup Delhi"
 *               filters:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   status: "Pending"
 *                   createdAt: ["2024-01-01", "2025-01-01"]
 *               include:
 *                 type: object
 *                 additionalProperties: true
 *                 example:
 *                   service: true
 *                   subService: true
 *                   bookingTask: true
 *               select:
 *                 type: object
 *                 additionalProperties:
 *                   type: boolean
 *                 example:
 *                   id: true
 *                   jobName: true
 *     responses:
 *       200:
 *         description: List of booking jobs
 *       400:
 *         description: Bad request
 *       401:
 *         description: Unauthorized
 *
 * /bookingJob/inProgress/{id}:
 *   put:
 *     summary: Mark Booking Job as In Progress
 *     tags: [Booking Job]
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *     responses:
 *       200:
 *         description: Booking updated successfully
 *       404:
 *         description: Booking not found
 *
 * /bookingJob/details-bookingJob/{id}:
 *   post:
 *     summary: Get Booking Job by ID
 *     tags: [Booking Job]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Booking job details fetched successfully
 *       401:
 *         description: Unauthorized
 *
 * /bookingJob/assign-resource/{id}:
 *   post:
 *     summary: Assign employees to booking job resources by role
 *     tags: [Booking Job]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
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
 *             type: object
 *             properties:
 *               employeeDetails:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     roleId:
 *                       type: string
 *                     employeeId:
 *                       type: string
 *                   required: [roleId, employeeId]
 *             required: [employeeDetails]
 *           example:
 *             employeeDetails:
 *               - roleId: "8ec40d1d-2dac-41c4-a448-e8fa9644e632"
 *                 employeeId: "d403c39b-3772-41f8-817c-c9b91e9febad"
 *     responses:
 *       200:
 *         description: Resources assigned successfully
 *       400:
 *         description: Invalid input
 *       404:
 *         description: Booking job not found
 *
 * /bookingJob/task-start/{taskId}:
 *   put:
 *     summary: Mark booking task as started
 *     tags: [Booking Job]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: taskId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               dateTime:
 *                 type: string
 *                 format: date-time
 *               remark:
 *                 type: string
 *           example:
 *             dateTime: "2026-06-12T13:14:00.000Z"
 *             remark: "start from bay-2"
 *     responses:
 *       200:
 *         description: Task started successfully
 *
 * /bookingJob/task-end/{taskId}:
 *   put:
 *     summary: Capture booking task end time
 *     tags: [Booking Job]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: taskId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               dateTime:
 *                 type: string
 *                 format: date-time
 *               remark:
 *                 type: string
 *           example:
 *             dateTime: "2026-06-12T14:20:00.000Z"
 *             remark: "task pause/stop"
 *     responses:
 *       200:
 *         description: Task ended successfully
 *
 * /bookingJob/action-complete/{actionId}:
 *   put:
 *     summary: Mark a task action as completed
 *     tags: [Booking Job]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     parameters:
 *       - name: actionId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               dateTime:
 *                 type: string
 *                 format: date-time
 *               remark:
 *                 type: string
 *           example:
 *             dateTime: "2026-06-12T15:30:00.000Z"
 *             remark: "completed successfully"
 *     responses:
 *       200:
 *         description: Action completed successfully
 */

router.all("*", authService.validate);

router.post("/search-bookingJob", requestHandler(async (req) => {
    try {
        if (!req.body.filters) req.body.filters = {};
        if (!req.body.include) req.body.include = {};

        req.body.include.bookingTask = true;

        // include goodsConsignment
        req.body.include.goodsConsignment = {
            include: {
                gcType: { select: { id: true, codeValue: true } },
                gcStatus: { select: { codeValue: true } }
            }
        };

        // include booking + brStatus
        req.body.include.bookingRequest = {
            include: {
                brStatus: { select: { codeValue: true } },
                bookingBranch: { select: { nameCode: true } },
                servingBranch: { select: { nameCode: true } },
                deliveryBranch: { select: { nameCode: true } },
                consignor: { select: { nameCode: true } },
                consignee: { select: { nameCode: true } },
                customerContract: { select: { nameCode: true } },
                customer: { select: { nameCode: true } }
            }
        };

        // booking filter: booking must be Confirmed and CN (GC) generated
        req.body.filters.bookingRequest = {
            ...(req.body.filters.bookingRequest || {}),
            brStatus: { codeValue: "Confirmed" },
            isGCGenerated: true,
        };

        //req.body.filters.status = {in:["Pending"]} ;

        if (req.user.role !== "Super Admin") {
            req.body.clientId = req.user.clientId;
            req.body.companyId = req.headers["company"];
            req.body.brancghId = req.headers["branch"];
        }

        // Use client-supplied sort as primary; always add sequence as secondary sort
        const primarySortBy = req.body.sortBy || 'createdAt';
        const primarySortOrder = req.body.sortOrder || 'desc';
        req.body.sortBy = [primarySortBy, 'sequence'];
        req.body.sortOrder = [primarySortOrder, 'asc'];

        const result = await fetchAllData(req);
        if (Array.isArray(result?.data?.data) && result.data.data.length > 0) {
            result.data.data = await attachBookingTaskMeta(result.data.data);
        }

        return result;
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'GetBookingJob');
    }
}));

router.post('/details-bookingJob/:id', requestHandler(async (req) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers.company;
    }

    if (!req.body.include) req.body.include = {};
    req.body.include.goodsConsignment = {
        include: {
            gcType: { select: { id: true, codeValue: true } },
            gcStatus: { select: { codeValue: true } }
        }
    };

    const result = await fetchById(req);
    if (result?.data?.data) {
        const row = result.data.data;
        const cnNumber = row.cnNumber || row.goodsConsignment?.gcNumber || null;
        const cnType = row.cnType || row.goodsConsignment?.gcType?.codeValue || null;
        const cnTypeId = row.cnTypeId || row.goodsConsignment?.gcTypeId || row.goodsConsignment?.gcType?.id || null;
        row.cnNumber = cnNumber;
        row.cnType = cnType;
        row.cnTypeId = cnTypeId;
        row.gcType = cnType;
        row.gcTypeId = cnTypeId;
    }
    return result;
}));

router.post('/assign-resource/:id', requestHandler(async (req) => {
    try {
        const bookingJobId = req.params.id;
        const { employeeDetails } = req.body || {};

        if (!Array.isArray(employeeDetails) || !employeeDetails.length) {
            throw AppError.badRequest('employeeDetails is required');
        }

        return await prisma.$transaction(async (tx) => {
            const bookingJob = await tx.OPS_BR_Job.findFirst({
                where: {
                    id: bookingJobId,
                    ...(req.user.role !== 'Super Admin'
                        ? { clientId: req.user.clientId, companyId: req.headers.company }
                        : {}),
                },
                include: {
                    jobResources: {
                        select: { id: true, roleId: true },
                    },
                },
            });

            if (!bookingJob) {
                throw AppError.notFound('Booking job not found');
            }

            await tx.OPS_BR_Job_Resource_Assignment.updateMany({
                where: { bookingJobId, isActive: true },
                data: { isActive: false },
            });

            const roleResourceMap = new Map(
                (bookingJob.jobResources || []).map((item) => [item.roleId, item.id])
            );

            const normalizedAssignments = employeeDetails
                .filter((item) => item && item.roleId && item.employeeId)
                .map((item) => ({
                    bookingJobId,
                    bookingJobResourceId: roleResourceMap.get(item.roleId) || null,
                    roleId: item.roleId,
                    employeeId: item.employeeId,
                    assignedById: req.user?.id || null,
                    assignedBy: req.user?.name || null,
                    assignedByRole: req.user?.role || null,
                    isActive: true,
                }));

            if (!normalizedAssignments.length) {
                throw AppError.badRequest('No valid employeeDetails found');
            }

            await tx.OPS_BR_Job_Resource_Assignment.createMany({ data: normalizedAssignments });

            return {
                message: 'Resources assigned successfully',
                data: {
                    bookingJobId,
                    assignedCount: normalizedAssignments.length,
                },
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'AssignResource');
    }
}));

router.put('/task-start/:taskId', requestHandler(async (req) => {
    try {
        const { dateTime, remark } = req.body || {};
        const now = new Date();
        const inputDate = dateTime ? new Date(dateTime) : null;

        if (inputDate && Number.isNaN(inputDate.getTime())) {
            throw AppError.badRequest('dateTime must be a valid datetime');
        }

        const updated = await prisma.$transaction(async (tx) => {
            const task = await tx.OPS_BR_Job_Activity.findUnique({
                where: { id: req.params.taskId },
                select: { id: true, bookingJobId: true },
            });

            if (!task) {
                throw AppError.notFound('Task not found');
            }

            const taskUpdate = await tx.OPS_BR_Job_Activity.update({
                where: { id: req.params.taskId },
                data: {
                    status: ACTIVITY_STATUS.IN_PROGRESS,
                    startedAt: now,
                    inputStartedAt: inputDate,
                    remarks: remark || null,
                },
            });

            await markJobInProgress(tx, task.bookingJobId);
            return taskUpdate;
        });

        return {
            message: 'Task started successfully',
            data: updated,
        };
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'TaskStart');
    }
}));

router.put('/task-end/:taskId', requestHandler(async (req) => {
    try {
        const { dateTime, remark } = req.body || {};
        const now = new Date();
        const inputDate = dateTime ? new Date(dateTime) : null;

        if (inputDate && Number.isNaN(inputDate.getTime())) {
            throw AppError.badRequest('dateTime must be a valid datetime');
        }

        const result = await prisma.$transaction(async (tx) => {
            const task = await tx.OPS_BR_Job_Activity.findUnique({
                where: { id: req.params.taskId },
                select: { id: true, bookingJobId: true },
            });

            if (!task) {
                throw AppError.notFound('Task not found');
            }

            const openActionCount = await tx.OPS_BR_Activity_Action.count({
                where: {
                    taskId: task.id,
                    completed: false,
                },
            });

            if (openActionCount > 0) {
                throw AppError.unprocessable('Complete all task actions before ending this task');
            }

            const updatedTask = await tx.OPS_BR_Job_Activity.update({
                where: { id: req.params.taskId },
                data: {
                    status: ACTIVITY_STATUS.COMPLETED,
                    performedAt: now,
                    inputPerformedAt: inputDate,
                    completedAt: now,
                    inputCompletedAt: inputDate,
                    remarks: remark || null,
                },
            });

            const completedJob = await completeJobIfAllActivitiesDone(tx, task.bookingJobId);

            return {
                task: updatedTask,
                completedJob,
            };
        });

        return {
            message: 'Task ended successfully',
            data: result,
        };
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'TaskEnd');
    }
}));

router.put('/action-complete/:actionId', requestHandler(async (req) => {
    try {
        const { dateTime, remark } = req.body || {};
        const actionId = req.params.actionId;
        const now = new Date();
        const inputDate = dateTime ? new Date(dateTime) : null;

        if (inputDate && Number.isNaN(inputDate.getTime())) {
            throw AppError.badRequest('dateTime must be a valid datetime');
        }

        const result = await prisma.$transaction(async (tx) => {
            const action = await tx.OPS_BR_Activity_Action.findUnique({
                where: { id: actionId },
                select: {
                    id: true,
                    taskId: true,
                    task: {
                        select: {
                            bookingJobId: true,
                        },
                    },
                },
            });

            if (!action) {
                throw AppError.notFound('Action not found');
            }

            let updatedAction;
            try {
                const rows = await tx.$queryRaw`
                    UPDATE "public"."OPS_BR_Activity_Action"
                    SET
                        "completed" = TRUE,
                        "completedAt" = ${now},
                        "inputCompletedAt" = ${inputDate},
                        "remarks" = ${remark || null},
                        "completedById" = ${req.user?.id || null}
                    WHERE "id" = ${actionId}
                    RETURNING *
                `;

                updatedAction = Array.isArray(rows) ? rows[0] : null;
            } catch (rawError) {
                const rawMessage = rawError?.message || '';
                const hasMissingColumn =
                    rawMessage.includes('column') &&
                    (
                        rawMessage.includes('completed') ||
                        rawMessage.includes('completedAt') ||
                        rawMessage.includes('inputCompletedAt') ||
                        rawMessage.includes('remarks') ||
                        rawMessage.includes('completedById')
                    );

                if (hasMissingColumn) {
                    throw AppError.unprocessable('Action completion columns are missing in DB. Please apply latest Prisma schema (db push/migration).');
                }

                throw rawError;
            }

            if (!updatedAction) {
                throw AppError.notFound('Action not found');
            }

            await tx.OPS_BR_Job_Activity.update({
                where: { id: action.taskId },
                data: {
                    status: ACTIVITY_STATUS.IN_PROGRESS,
                    startedAt: now,
                    inputStartedAt: inputDate,
                },
            });

            await markJobInProgress(tx, action.task.bookingJobId);

            const completedTask = await completeActivityIfAllActionsDone(tx, action.taskId, {
                completedAt: now,
                inputCompletedAt: inputDate,
                remarks: remark || null,
            });
            const completedJob = completedTask
                ? await completeJobIfAllActivitiesDone(tx, action.task.bookingJobId)
                : null;

            return {
                action: updatedAction,
                completedTask,
                completedJob,
            };
        });

        return {
            message: 'Action completed successfully',
            data: result,
        };
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'ActionComplete');
    }
}));

router.put("/inProgress/:id", requestHandler(async (req) => {
    try{
        return await prisma.$transaction(async (tx) => {
            const id = req.params.id;
            const booking = await tx.OPS_BR_Job.findUnique({
                where: { id }
            });

            if (!booking) {
                throw AppError.notFound("Booking not found");
            }

            if (booking.status !== "Due") {
                throw AppError.unprocessable("Booking is not in Due state");
            }
            await markJobInProgress(tx, id);
            return { message: "Updated successfully", booking };
        });
    }catch(error){
        throw commonErrorHandler(error, 'BookingJob', 'UpdateBookingJob');
    }
}));

router.put("/complete/:id", requestHandler(async (req) => {
    try{
        const id = req.params.id;
        return await prisma.$transaction(async (tx) => {
            const booking = await tx.OPS_BR_Job.findUnique({
                where: { id }
            });
            if (!booking) {
                throw AppError.notFound("Booking not found");
            }

            if (![JOB_STATUS.DUE, JOB_STATUS.IN_PROGRESS].includes(booking.status)) {
                throw AppError.unprocessable("Job must be in Due or In Progress state to complete");
            }

            await completeJobAndUnlockNext(tx, id);

            return { message: "Job completed successfully", booking };
        });
    }catch(error){
        throw commonErrorHandler(error, 'BookingJob', 'UpdateBookingJob');
    }
}));

/**
 * @swagger
 * /bookingJob/update-sequence:
 *   put:
 *     summary: Update job sequence order
 *     tags: [BookingJob]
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
 *               bookingRequestId:
 *                 type: string
 *                 description: Optional Booking Request ID filter
 *               gcId:
 *                 type: string
 *                 description: Optional Consignment Note (GC) ID filter
 *               sequences:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [id, sequence]
 *                   properties:
 *                     id:
 *                       type: string
 *                       description: Booking Job ID
 *                     sequence:
 *                       type: integer
 *                       description: New sequence number
 *             example:
 *               bookingRequestId: "booking-uuid-1"
 *               gcId: "gc-uuid-1"
 *               sequences:
 *                 - id: "job-uuid-1"
 *                   sequence: 1
 *                 - id: "job-uuid-2"
 *                   sequence: 2
 *     responses:
 *       200:
 *         description: Job sequences updated successfully
 *       400:
 *         description: Bad request
 *       404:
 *         description: Job not found
 */
/**
 * @swagger
 * /bookingJob/delete-job/{id}:
 *   delete:
 *     summary: Delete booking job(s)
 *     tags: [BookingJob]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         description: Optional Booking Job ID to delete
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *               ids:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Job deleted successfully
 *       400:
 *         description: Bad request
 *       404:
 *         description: Job not found
 */
const handleDeleteJob = async (req) => {
    try {
        const urlId = req.params.id || null;
        const body = req.body || {};

        let idsToDelete = [];
        if (urlId) {
            idsToDelete = [urlId];
        } else if (Array.isArray(body.ids)) {
            idsToDelete = body.ids;
        } else if (body.id) {
            idsToDelete = [body.id];
        }

        if (!idsToDelete.length) {
            throw AppError.badRequest("Job ID is required to delete");
        }

        return await prisma.$transaction(async (tx) => {
            const deletedJobs = [];

            for (const jobId of idsToDelete) {
                const targetJob = await tx.OPS_BR_Job.findFirst({
                    where: {
                        id: jobId,
                        ...(req.user.role !== 'Super Admin'
                            ? { clientId: req.user.clientId, companyId: req.headers.company }
                            : {}),
                    },
                });

                if (!targetJob) {
                    throw AppError.notFound(`Booking job with ID ${jobId} not found`);
                }

                const allowedDeleteStatuses = ['Due', 'Not_Due', 'Pending'];
                if (!allowedDeleteStatuses.includes(targetJob.status)) {
                    throw AppError.badRequest(`Only 'Due' or 'Not_Due' jobs can be deleted. Job '${targetJob.jobName || targetJob.id}' has status '${targetJob.status}'`);
                }

                const deletedSequence = targetJob.sequence;
                const bookingRequestId = targetJob.bookingRequestId || null;
                const gcId = targetJob.gcId || null;
                const isDue = targetJob.status === 'Due';

                await tx.OPS_BR_Job.delete({
                    where: { id: targetJob.id },
                });
                deletedJobs.push(targetJob.id);

                if (isDue) {
                    const nextJob = await tx.OPS_BR_Job.findFirst({
                        where: {
                            ...(bookingRequestId ? { bookingRequestId } : {}),
                            ...(gcId !== null ? { gcId } : { gcId: null }),
                            sequence: { gt: deletedSequence },
                            status: { in: ['Not_Due', 'Pending'] },
                        },
                        orderBy: { sequence: 'asc' },
                    });

                    if (nextJob) {
                        await tx.OPS_BR_Job.update({
                            where: { id: nextJob.id },
                            data: { status: 'Due' },
                        });
                    }
                }

                const remainingJobs = await tx.OPS_BR_Job.findMany({
                    where: {
                        ...(bookingRequestId ? { bookingRequestId } : {}),
                        ...(gcId !== null ? { gcId } : { gcId: null }),
                        ...(req.user.role !== 'Super Admin'
                            ? { clientId: req.user.clientId, companyId: req.headers.company }
                            : {}),
                    },
                    orderBy: { sequence: 'asc' },
                });

                for (let i = 0; i < remainingJobs.length; i++) {
                    const newSeq = i + 1;
                    if (remainingJobs[i].sequence !== newSeq) {
                        await tx.OPS_BR_Job.update({
                            where: { id: remainingJobs[i].id },
                            data: { sequence: newSeq },
                        });
                    }
                }
            }

            return {
                message: "Booking job(s) deleted and sequences updated successfully",
                data: { deletedCount: deletedJobs.length, deletedIds: deletedJobs },
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'DeleteJob');
    }
};

async function fetchParentHeaderMetrics(tx, { bookingRequestId, gcId }) {
    if (gcId) {
        return await tx.OM_CN_Header.findUnique({
            where: { id: gcId },
            select: { totalWeight: true, loadWeight: true, totalVolume: true, totalDistance: true, totalPackages: true }
        });
    }
    if (bookingRequestId) {
        return await tx.OM_BR_Header.findUnique({
            where: { id: bookingRequestId },
            select: { totalWeight: true, loadWeight: true, totalVolume: true, totalDistance: true, totalPackages: true }
        });
    }
    return null;
}

async function syncNextJobMetrics(tx, { bookingRequestId, gcId, sequence, item = {}, payload = {} }) {
    const nextTransitVal = item.nextTransitTime ?? item.nextJobTransitTime ?? payload.nextTransitTime ?? payload.nextJobTransitTime;
    const nextDistVal = item.nextDistance ?? item.nextJobDistance ?? payload.nextDistance ?? payload.nextJobDistance;
    const nextFromVal = item.nextFrom ?? payload.nextFrom ?? item.to ?? null;

    if (!bookingRequestId && !gcId) {
        return;
    }

    const nextSeq = Number(sequence) + 1;
    const nextJob = await tx.OPS_BR_Job.findFirst({
        where: {
            ...(bookingRequestId ? { bookingRequestId } : {}),
            ...(gcId ? { gcId } : {}),
            sequence: nextSeq,
        },
        select: { id: true }
    });

    if (nextJob) {
        const updateNextData = {};
        if (nextTransitVal !== undefined && nextTransitVal !== null && nextTransitVal !== '') {
            updateNextData.transitTime = Number(nextTransitVal);
        }
        if (nextDistVal !== undefined && nextDistVal !== null && nextDistVal !== '') {
            const distNum = Number(nextDistVal);
            updateNextData.distance = distNum;
            updateNextData.totalDistance = distNum;
        }
        if (nextFromVal) {
            updateNextData.from = String(nextFromVal);
        }

        if (Object.keys(updateNextData).length > 0) {
            await tx.OPS_BR_Job.update({
                where: { id: nextJob.id },
                data: updateNextData
            });
        }
    }
}

const handleUpdateJobSequence = async (req) => {
    try {
        const payload = req.body || {};
        const urlId = req.params.id || null;
        const itemsToUpdate = Array.isArray(payload)
            ? payload
            : (payload.sequences || payload.jobSequences || payload.jobs || []);

        if (!Array.isArray(itemsToUpdate) || itemsToUpdate.length === 0) {
            throw AppError.badRequest("Sequences array is required. Example: { bookingRequestId: 'id', sequences: [{ sequence: 1, jobName: 'Test' }] }");
        }

        const topBookingRequestId = payload.bookingRequestId || (urlId ? urlId : null);
        const topGcId = payload.gcId || null;
        const companyId = payload.companyId || req.headers.company || req.user.companyId;
        const branchId = payload.branchId || req.headers.branch || req.user.branchId;
        const clientId = req.user.clientId;

        return await prisma.$transaction(async (tx) => {
            const processedJobs = [];
            for (const item of itemsToUpdate) {
                if (!item || item.sequence === undefined || item.sequence === null) {
                    throw AppError.badRequest("Each sequence item must contain at least 'sequence'");
                }

                const filterBookingRequestId = item.bookingRequestId || topBookingRequestId || null;
                const filterGcId = item.gcId || topGcId || null;

                const parentHeader = await fetchParentHeaderMetrics(tx, {
                    bookingRequestId: filterBookingRequestId,
                    gcId: filterGcId
                });

                const calcWeight = (item.totalWeight !== undefined && item.totalWeight !== null && item.totalWeight !== '')
                    ? Number(item.totalWeight)
                    : (parentHeader?.totalWeight || parentHeader?.loadWeight || null);

                const calcVolume = (item.totalVolume !== undefined && item.totalVolume !== null && item.totalVolume !== '')
                    ? Number(item.totalVolume)
                    : (parentHeader?.totalVolume || null);

                const calcDistance = (item.totalDistance !== undefined && item.totalDistance !== null && item.totalDistance !== '')
                    ? Number(item.totalDistance)
                    : (item.distance !== undefined && item.distance !== null && item.distance !== ''
                        ? Number(item.distance)
                        : (parentHeader?.totalDistance || null));

                const calcSingleDistance = (item.distance !== undefined && item.distance !== null && item.distance !== '')
                    ? Number(item.distance)
                    : calcDistance;

                const calcPackages = (item.totalPackages !== undefined && item.totalPackages !== null && item.totalPackages !== '')
                    ? Number(item.totalPackages)
                    : (parentHeader?.totalPackages || null);

                let existingJob = null;
                if (item.id && typeof item.id === 'string') {
                    existingJob = await tx.OPS_BR_Job.findFirst({
                        where: {
                            id: item.id,
                            ...(urlId ? {
                                OR: [
                                    { bookingRequestId: urlId },
                                    { gcId: urlId },
                                    { id: urlId }
                                ]
                            } : {}),
                            ...(filterBookingRequestId ? { bookingRequestId: filterBookingRequestId } : {}),
                            ...(filterGcId ? { gcId: filterGcId } : {}),
                            ...(req.user.role !== 'Super Admin'
                                ? { clientId, companyId }
                                : {}),
                        },
                    });
                }

                if (existingJob) {
                    // Update existing job
                    const updated = await tx.OPS_BR_Job.update({
                        where: { id: existingJob.id },
                        data: {
                            sequence: Number(item.sequence),
                            ...(item.jobName ? { jobName: item.jobName } : {}),
                            ...(item.serviceName ? { serviceName: item.serviceName } : {}),
                            ...(item.subServiceName ? { subServiceName: item.subServiceName } : {}),
                            ...(item.jobType ? { jobType: item.jobType } : {}),
                            ...(item.jobLocation ? { jobLocation: item.jobLocation } : {}),
                            ...(item.jobId ? { jobId: item.jobId } : {}),
                            ...(item.status ? { status: item.status } : {}),
                            ...(item.mandatory !== undefined ? { mandatory: Boolean(item.mandatory) } : {}),
                            ...(item.legBehavior !== undefined ? { legBehavior: item.legBehavior } : {}),
                            ...(item.from !== undefined ? { from: item.from } : {}),
                            ...(item.to !== undefined ? { to: item.to } : {}),
                            ...(item.mode !== undefined ? { mode: item.mode } : {}),
                            ...(item.descriptions !== undefined ? { descriptions: item.descriptions } : {}),
                            ...(item.instructions !== undefined ? { instructions: item.instructions } : {}),
                            ...(item.transitTime !== undefined ? { transitTime: item.transitTime ? Number(item.transitTime) : null } : {}),
                            ...(calcSingleDistance !== null ? { distance: calcSingleDistance } : {}),
                            ...(calcDistance !== null ? { totalDistance: calcDistance } : {}),
                            ...(calcWeight !== null ? { totalWeight: calcWeight } : {}),
                            ...(calcVolume !== null ? { totalVolume: calcVolume } : {}),
                            ...(calcPackages !== null ? { totalPackages: calcPackages } : {}),
                        },
                    });
                    await syncNextJobMetrics(tx, {
                        bookingRequestId: filterBookingRequestId,
                        gcId: filterGcId,
                        sequence: Number(item.sequence),
                        item,
                        payload
                    });
                    processedJobs.push(updated);
                } else {
                    // Save new job
                    const newJob = await tx.OPS_BR_Job.create({
                        data: {
                            sequence: Number(item.sequence),
                            serviceName: item.serviceName || 'General',
                            subServiceName: item.subServiceName || 'General',
                            jobName: item.jobName || item.serviceName || 'Booking Job',
                            jobType: item.jobType || 'TRANSPORT',
                            status: item.status || 'Pending',
                            mandatory: item.mandatory !== undefined ? Boolean(item.mandatory) : true,
                            legBehavior: item.legBehavior || null,
                            from: item.from || null,
                            to: item.to || null,
                            mode: item.mode || null,
                            descriptions: item.descriptions || null,
                            instructions: item.instructions || null,
                            transitTime: item.transitTime !== undefined && item.transitTime !== null ? Number(item.transitTime) : null,
                            distance: calcSingleDistance,
                            totalDistance: calcDistance,
                            totalWeight: calcWeight,
                            totalVolume: calcVolume,
                            totalPackages: calcPackages,
                            bookingRequestId: filterBookingRequestId,
                            gcId: filterGcId,
                            companyId: item.companyId || companyId,
                            branchId: item.branchId || branchId,
                            clientId: clientId,
                        },
                    });
                    await syncNextJobMetrics(tx, {
                        bookingRequestId: filterBookingRequestId,
                        gcId: filterGcId,
                        sequence: Number(item.sequence),
                        item,
                        payload
                    });
                    processedJobs.push(newJob);
                }
            }

            return {
                message: "Job sequences saved successfully",
                data: processedJobs,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'UpdateJobSequence');
    }
};

router.put([
    "/update-sequence",
    "/update-sequence/:id",
    "/update-job-sequence",
    "/update-job-sequence/:id"
], requestHandler(handleUpdateJobSequence));

router.post([
    "/update-sequence",
    "/update-sequence/:id",
    "/update-job-sequence",
    "/update-job-sequence/:id"
], requestHandler(handleUpdateJobSequence));

const handleAddBookingJob = async (req) => {
    try {
        const payload = req.body || {};
        const urlId = req.params.id || null;

        const itemsToAdd = Array.isArray(payload)
            ? payload
            : (Array.isArray(payload.jobs) ? payload.jobs : [payload]);

        if (!itemsToAdd.length || (itemsToAdd.length === 1 && !itemsToAdd[0].jobName && !itemsToAdd[0].serviceName && !itemsToAdd[0].sequence)) {
            throw AppError.badRequest("Job data is required to add booking job");
        }

        const companyId = payload.companyId || req.headers.company || req.user?.companyId;
        const branchId = payload.branchId || req.headers.branch || req.user?.branchId;
        const clientId = req.user?.clientId || 1000;

        return await prisma.$transaction(async (tx) => {
            const addedJobs = [];

            for (const item of itemsToAdd) {
                let targetBookingRequestId = item.bookingRequestId || payload.bookingRequestId || payload.bookingId || null;
                let targetGcId = item.gcId || payload.gcId || null;

                if (urlId) {
                    if (!targetBookingRequestId) {
                        const bookingHeader = await tx.OM_BR_Header.findUnique({
                            where: { id: urlId },
                            select: { id: true }
                        });
                        if (bookingHeader) {
                            targetBookingRequestId = bookingHeader.id;
                        }
                    }
                    if (!targetGcId) {
                        const gcHeader = await tx.OM_CN_Header.findUnique({
                            where: { id: urlId },
                            select: { id: true, bookingId: true }
                        });
                        if (gcHeader) {
                            targetGcId = gcHeader.id;
                            if (!targetBookingRequestId && gcHeader.bookingId) {
                                targetBookingRequestId = gcHeader.bookingId;
                            }
                        }
                    }
                    if (!targetBookingRequestId && !targetGcId) {
                        targetBookingRequestId = urlId;
                    }
                }

                if (targetGcId && !targetBookingRequestId) {
                    const gcHeader = await tx.OM_CN_Header.findUnique({
                        where: { id: targetGcId },
                        select: { id: true, bookingId: true }
                    });
                    if (gcHeader && gcHeader.bookingId) {
                        targetBookingRequestId = gcHeader.bookingId;
                    }
                }

                if (!targetBookingRequestId && !targetGcId) {
                    throw AppError.badRequest("bookingRequestId or gcId is required to add booking job");
                }

                const parentHeader = await fetchParentHeaderMetrics(tx, {
                    bookingRequestId: targetBookingRequestId,
                    gcId: targetGcId
                });

                const calcWeight = (item.totalWeight !== undefined && item.totalWeight !== null && item.totalWeight !== '')
                    ? Number(item.totalWeight)
                    : (parentHeader?.totalWeight || parentHeader?.loadWeight || null);

                const calcVolume = (item.totalVolume !== undefined && item.totalVolume !== null && item.totalVolume !== '')
                    ? Number(item.totalVolume)
                    : (parentHeader?.totalVolume || null);

                const calcDistance = (item.totalDistance !== undefined && item.totalDistance !== null && item.totalDistance !== '')
                    ? Number(item.totalDistance)
                    : (item.distance !== undefined && item.distance !== null && item.distance !== ''
                        ? Number(item.distance)
                        : (parentHeader?.totalDistance || null));

                const calcSingleDistance = (item.distance !== undefined && item.distance !== null && item.distance !== '')
                    ? Number(item.distance)
                    : calcDistance;

                const calcPackages = (item.totalPackages !== undefined && item.totalPackages !== null && item.totalPackages !== '')
                    ? Number(item.totalPackages)
                    : (parentHeader?.totalPackages || null);

                const filterWhere = {
                    ...(targetBookingRequestId ? { bookingRequestId: targetBookingRequestId } : {}),
                    ...(targetGcId ? { gcId: targetGcId } : {}),
                };

                const currentJobs = await tx.OPS_BR_Job.findMany({
                    where: filterWhere,
                    orderBy: { sequence: 'asc' }
                });

                let requestedSeq = item.sequence !== undefined && item.sequence !== null ? Number(item.sequence) : null;
                if (!requestedSeq || isNaN(requestedSeq) || requestedSeq < 1) {
                    requestedSeq = currentJobs.length + 1;
                }

                // Shift existing jobs at or after requestedSeq
                for (const existingJob of currentJobs) {
                    if (existingJob.sequence >= requestedSeq) {
                        await tx.OPS_BR_Job.update({
                            where: { id: existingJob.id },
                            data: { sequence: existingJob.sequence + 1 }
                        });
                    }
                }

                let initialStatus = item.status || 'Pending';
                if (!item.status) {
                    if (currentJobs.length === 0 || requestedSeq === 1) {
                        initialStatus = 'Due';
                    } else {
                        const prevJob = currentJobs.find(j => j.sequence === requestedSeq - 1);
                        if (prevJob && prevJob.status === 'Completed') {
                            initialStatus = 'Due';
                        } else {
                            initialStatus = 'Not_Due';
                        }
                    }
                }

                const newJob = await tx.OPS_BR_Job.create({
                    data: {
                        sequence: requestedSeq,
                        serviceName: item.serviceName || 'General',
                        subServiceName: item.subServiceName || 'General',
                        jobName: item.jobName || item.serviceName || 'Booking Job',
                        jobType: item.jobType || 'TRANSPORT',
                        jobLocation: item.jobLocation || null,
                        jobId: item.jobId || null,
                        status: initialStatus,
                        mandatory: item.mandatory !== undefined ? Boolean(item.mandatory) : true,
                        legBehavior: item.legBehavior || null,
                        from: item.from || null,
                        to: item.to || null,
                        mode: item.mode || null,
                        descriptions: item.descriptions || null,
                        instructions: item.instructions || null,
                        transitTime: item.transitTime !== undefined && item.transitTime !== null ? Number(item.transitTime) : null,
                        distance: calcSingleDistance,
                        totalDistance: calcDistance,
                        totalWeight: calcWeight,
                        totalVolume: calcVolume,
                        totalPackages: calcPackages,
                        bookingRequestId: targetBookingRequestId,
                        gcId: targetGcId,
                        companyId: item.companyId || companyId,
                        branchId: item.branchId || branchId,
                        clientId: clientId,
                    }
                });

                // Re-sequence all jobs to ensure clean 1..N order without gaps
                const allJobs = await tx.OPS_BR_Job.findMany({
                    where: filterWhere,
                    orderBy: { sequence: 'asc' }
                });

                for (let i = 0; i < allJobs.length; i++) {
                    const newSeq = i + 1;
                    if (allJobs[i].sequence !== newSeq) {
                        await tx.OPS_BR_Job.update({
                            where: { id: allJobs[i].id },
                            data: { sequence: newSeq }
                        });
                    }
                }

                const finalJobSeq = allJobs.find(j => j.id === newJob.id)?.sequence || requestedSeq;
                await syncNextJobMetrics(tx, {
                    bookingRequestId: targetBookingRequestId,
                    gcId: targetGcId,
                    sequence: finalJobSeq,
                    item,
                    payload
                });

                addedJobs.push(newJob);
            }

            return {
                message: "Booking job added and sequences updated successfully",
                data: addedJobs.length === 1 ? addedJobs[0] : addedJobs,
            };
        });
    } catch (error) {
        throw commonErrorHandler(error, 'BookingJob', 'AddBookingJob');
    }
};

router.post([
    "/add-bookingJob",
    "/add-bookingJob/:id",
    "/add-booking-job",
    "/add-booking-job/:id",
    "/add-job",
    "/add-job/:id"
], requestHandler(handleAddBookingJob));

router.put([
    "/add-bookingJob",
    "/add-bookingJob/:id",
    "/add-booking-job",
    "/add-booking-job/:id",
    "/add-job",
    "/add-job/:id"
], requestHandler(handleAddBookingJob));

router.delete([
    "/delete-job",
    "/delete-job/:id"
], requestHandler(handleDeleteJob));

router.post([
    "/delete-job",
    "/delete-job/:id"
], requestHandler(handleDeleteJob));

module.exports = router;
