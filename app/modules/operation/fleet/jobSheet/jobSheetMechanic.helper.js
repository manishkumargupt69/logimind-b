'use strict';

const AppError = require('../../../../shared/errors/AppError');

const ACTIVE_MECHANIC_STATUSES = ['Pending', 'Started', 'OnHold', 'Resumed'];

/**
 * Extract mechanics assigned to work items strictly from preventive items:
 * Each item in preventiveMaintenances / preventiveMaintenanceItems contains a `mechanics` key
 * with an array of mechanic objects:
 * pm.mechanics: [
 *   {
 *     mechanicId: "...",
 *     name: "...",
 *     mechanicType: "...",
 *     ...
 *   }
 * ]
 *
 * Root-level separate mechanics keys are NOT processed.
 *
 * @param {Object} body
 * @returns {Array<Object>} List of raw mechanic descriptors with workItemId, workSubGroupId, preventiveMaintenaceId
 */
function extractMechanicsFromPayload(body = {}) {
    if (!body || typeof body !== 'object') return [];

    const extracted = [];
    const preventiveItems = Array.isArray(body.preventiveMaintenanceItems)
        ? body.preventiveMaintenanceItems
        : (Array.isArray(body.preventiveMaintenances)
            ? body.preventiveMaintenances
            : (Array.isArray(body.preventiveMaintenance) ? body.preventiveMaintenance : []));

    for (const pm of preventiveItems) {
        if (!pm || typeof pm !== 'object') continue;

        const workItemId = pm.workItemId || pm.jobItemId || null;
        const workSubGroupId = pm.workGroupId || pm.jobGroupId || pm.workSubGroupId || null;
        const preventiveId = pm.id || pm.preventiveMaintenaceId || null;

        const mechs = Array.isArray(pm.mechanics)
            ? pm.mechanics
            : (Array.isArray(pm.mechanic) ? pm.mechanic : []);

        for (const m of mechs) {
            if (!m) continue;
            if (typeof m === 'object') {
                const mechId = m.mechanicId || m.id;
                if (mechId) {
                    extracted.push({
                        ...m,
                        mechanicId: mechId,
                        workItemId: m.workItemId || workItemId,
                        workSubGroupId: m.workSubGroupId || workSubGroupId,
                        preventiveMaintenaceId: m.preventiveMaintenaceId || preventiveId,
                    });
                }
            } else if (typeof m === 'string' && m.trim()) {
                extracted.push({
                    mechanicId: m.trim(),
                    workItemId,
                    workSubGroupId,
                    preventiveMaintenaceId: preventiveId,
                });
            }
        }
    }

    return extracted;
}

/**
 * Common helper to assign mechanics to work items on a JobSheet.
 * Can be called during JobSheet Add, JobSheet Edit, or standalone API flows.
 *
 * Logic:
 * - Links each mechanic to its corresponding PM work item on the JobSheet.
 * - Auto-fills name, mechanicType, email, phone from MST_FLT_Mechanic_Master if not provided.
 * - If a mechanic is already actively assigned to that work item, keeps it active (does NOT remove or duplicate).
 * - Creates new Pending assignments & work logs for newly assigned mechanics.
 *
 * @param {Object} tx Prisma transaction client
 * @param {string} jobSheetId
 * @param {Array<Object>} mechanicsList
 * @param {Object} options
 * @returns {Promise<{ assignedCount: number, createdAssignments: Array<Object> }>}
 */
async function syncMechanicsForJobSheet(tx, jobSheetId, mechanicsList = [], options = {}) {
    if (!jobSheetId) return { assignedCount: 0, createdAssignments: [] };

    // 1. Fetch JobSheet PM work items to map workItemId -> pm.id and workGroupId
    const preventives = await tx.FLT_Jobsheet_Preventive_Maintenance.findMany({
        where: { jobSheetId, isRemoved: false },
        select: { id: true, workItemId: true, workGroupId: true, workStatus: true },
    });

    const pmById = new Map();
    const pmByWorkItem = new Map();
    const pmByCompositeKey = new Map();
    for (const pm of preventives) {
        pmById.set(pm.id, pm);
        if (pm.workItemId) pmByWorkItem.set(pm.workItemId, pm);
        if (pm.workGroupId && pm.workItemId) pmByCompositeKey.set(`${pm.workGroupId}|${pm.workItemId}`, pm);
    }

    // 2. Fetch currently active & completed assignments on this jobsheet
    const existingAssignments = await tx.FLT_Mechanics_Assigned_To_Jobsheet.findMany({
        where: {
            jobSheetId,
            status: { codeValue: { in: [...ACTIVE_MECHANIC_STATUSES, 'Completed'] } },
        },
        select: {
            id: true,
            mechanicId: true,
            workItemId: true,
            preventiveMaintenaceId: true,
            workSubGroupId: true,
            name: true,
            status: { select: { codeValue: true } },
        },
    });

    const activeSet = new Set(
        existingAssignments
            .filter((a) => ACTIVE_MECHANIC_STATUSES.includes(a.status?.codeValue))
            .map((a) => `${a.mechanicId}|${a.preventiveMaintenaceId || a.workItemId || ''}`)
    );

    const existingAssignmentIds = new Set(existingAssignments.map((a) => a.id).filter(Boolean));
    const allExistingAssignmentKeys = new Set();
    for (const a of existingAssignments) {
        if (a.preventiveMaintenaceId) allExistingAssignmentKeys.add(`${a.mechanicId}|${a.preventiveMaintenaceId}`);
        if (a.workItemId) allExistingAssignmentKeys.add(`${a.mechanicId}|${a.workItemId}`);
        allExistingAssignmentKeys.add(`${a.mechanicId}|${a.preventiveMaintenaceId || a.workItemId || ''}`);
    }

    const completedWorkItemIds = new Set(
        existingAssignments
            .filter((a) => a.status?.codeValue === 'Completed')
            .map((a) => a.workItemId)
            .filter(Boolean)
    );

    // 3. If isUpdate is true, sync removals for work items whose mechanics array was modified
    if (options.isUpdate && options.rawBody) {
        const body = options.rawBody;
        const preventivePayloadItems = Array.isArray(body.preventiveMaintenanceItems)
            ? body.preventiveMaintenanceItems
            : (Array.isArray(body.preventiveMaintenances)
                ? body.preventiveMaintenances
                : (Array.isArray(body.preventiveMaintenance) ? body.preventiveMaintenance : null));

        if (preventivePayloadItems) {
            for (const pmInput of preventivePayloadItems) {
                if (!pmInput || typeof pmInput !== 'object') continue;
                const hasMechanicsKey = Object.prototype.hasOwnProperty.call(pmInput, 'mechanics') || Object.prototype.hasOwnProperty.call(pmInput, 'mechanic');
                if (!hasMechanicsKey) continue;

                const pmId = pmInput.id || null;
                const pmRecord = (pmId ? pmById.get(pmId) : null)
                    || (pmInput.workItemId ? pmByWorkItem.get(pmInput.workItemId) : null)
                    || (pmInput.jobItemId ? pmByWorkItem.get(pmInput.jobItemId) : null);

                const effectiveWorkItemId = pmInput.workItemId || pmInput.jobItemId || pmRecord?.workItemId || null;
                const effectivePmId = pmRecord?.id || pmId || null;

                if (!effectiveWorkItemId && !effectivePmId) continue;

                const rawMechs = (Array.isArray(pmInput.mechanics) ? pmInput.mechanics : (Array.isArray(pmInput.mechanic) ? pmInput.mechanic : []));
                const incomingMechIds = new Set();
                for (const m of rawMechs) {
                    if (!m) continue;
                    if (typeof m === 'string' && m.trim()) {
                        incomingMechIds.add(m.trim());
                    } else if (typeof m === 'object') {
                        if (m.mechanicId) incomingMechIds.add(String(m.mechanicId).trim());
                        if (m.id) incomingMechIds.add(String(m.id).trim());
                        if (m.mechanic?.id) incomingMechIds.add(String(m.mechanic.id).trim());
                    }
                }

                // Existing active assignments for this work item in DB
                const existingForThisPm = existingAssignments.filter((a) => {
                    if (!ACTIVE_MECHANIC_STATUSES.includes(a.status?.codeValue)) return false;
                    if (effectivePmId && a.preventiveMaintenaceId && a.preventiveMaintenaceId === effectivePmId) {
                        return true;
                    }
                    if (effectiveWorkItemId && a.workItemId && a.workItemId === effectiveWorkItemId) {
                        return true;
                    }
                    return false;
                });

                for (const existingAssignment of existingForThisPm) {
                    const isKept = incomingMechIds.has(existingAssignment.mechanicId) || incomingMechIds.has(existingAssignment.id);
                    if (!isKept) {
                        // This mechanic was deleted from this work item in edit
                        assertCanRemoveMechanic(existingAssignment, pmRecord);

                        // Safe to remove (both are Pending)
                        await tx.FLT_Mechanic_Work_Log.deleteMany({
                            where: { assignmentId: existingAssignment.id },
                        });
                        await tx.FLT_Mechanics_Assigned_To_Jobsheet.delete({
                            where: { id: existingAssignment.id },
                        });

                        activeSet.delete(`${existingAssignment.mechanicId}|${existingAssignment.preventiveMaintenaceId || existingAssignment.workItemId || ''}`);
                    }
                }
            }
        }
    }

    const validMechanics = (mechanicsList || []).filter((m) => m && m.mechanicId);
    if (!validMechanics.length) {
        return { assignedCount: 0, createdAssignments: [] };
    }

    // 4. Fetch Pending status for mechanics
    const pendingStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: { codeType: 'JSMechanicsStatus', codeValue: 'Pending' },
    });
    if (!pendingStatus) {
        throw AppError.notFound('Pending status for mechanic not found in MST_GBL_GeneralCode');
    }

    // 5. Fetch Master data for all mechanics in batch to auto-populate missing fields
    const uniqueMechIds = [...new Set(validMechanics.map((m) => m.mechanicId))];
    const mechanicMasters = uniqueMechIds.length
        ? await tx.MST_FLT_Mechanic_Master.findMany({
            where: { id: { in: uniqueMechIds } },
            include: { mechanicType: { select: { codeValue: true } } },
        })
        : [];
    const masterMap = new Map(mechanicMasters.map((m) => [m.id, m]));

    const createdAssignments = [];
    const seenInBatch = new Set();

    for (const m of validMechanics) {
        const mechId = m.mechanicId;
        const workItemId = m.workItemId || null;
        const targetPmId = m.preventiveMaintenaceId || null;
        const compKey = `${m.workSubGroupId || ''}|${workItemId || ''}`;

        // Determine matching PM record
        const pm = (targetPmId ? pmById.get(targetPmId) : null)
            || (compKey ? pmByCompositeKey.get(compKey) : null)
            || (workItemId ? pmByWorkItem.get(workItemId) : null);

        const workSubGroupId = m.workSubGroupId || pm?.workGroupId || null;
        const preventiveMaintenaceId = pm?.id || targetPmId || null;

        // Check if this assignment already exists in DB (Active or Completed) or already processed in this batch
        const batchKey = `${mechId}|${preventiveMaintenaceId || workItemId || ''}`;
        const keyWithPm = preventiveMaintenaceId ? `${mechId}|${preventiveMaintenaceId}` : null;
        const keyWithWorkItem = workItemId ? `${mechId}|${workItemId}` : null;

        const isAlreadyAssigned = (m.id && existingAssignmentIds.has(m.id))
            || allExistingAssignmentKeys.has(batchKey)
            || (keyWithPm && allExistingAssignmentKeys.has(keyWithPm))
            || (keyWithWorkItem && allExistingAssignmentKeys.has(keyWithWorkItem))
            || activeSet.has(batchKey);

        if (isAlreadyAssigned || seenInBatch.has(batchKey)) {
            continue;
        }
        seenInBatch.add(batchKey);

        // Validation Rule 1: agar wo work complete h to NAYA mechanic assign nhi kr skta
        if (pm?.workStatus === 'Completed' || (workItemId && completedWorkItemIds.has(workItemId))) {
            throw AppError.badRequest(
                `Cannot assign mechanic. Work item is already completed for work item (${workItemId || pm?.id || ''}).`
            );
        }

        const master = masterMap.get(mechId);
        if (!master && !m.name) {
            throw AppError.notFound(`Mechanic with ID '${mechId}' not found in mechanic master`);
        }
        const name = m.name || master?.name;
        if (!name) {
            throw AppError.badRequest(`Name is required for mechanic '${mechId}'`);
        }
        const mechanicType = m.mechanicType || master?.mechanicType?.codeValue;
        if (!mechanicType) {
            throw AppError.badRequest(`Mechanic type is required for mechanic '${mechId}'`);
        }
        const email = m.email || master?.email || null;
        const phone = m.phone || master?.phone || null;

        if (!workSubGroupId) {
            // If workSubGroupId cannot be determined, skip this mechanic
            continue;
        }

        const newAssignment = await tx.FLT_Mechanics_Assigned_To_Jobsheet.create({
            data: {
                jobSheetId,
                workItemId,
                preventiveMaintenaceId,
                workSubGroupId,
                mechanicId: mechId,
                mechanicType,
                name,
                email,
                phone,
                statusId: pendingStatus.id,
            },
        });

        await tx.FLT_Mechanic_Work_Log.create({
            data: {
                assignmentId: newAssignment.id,
                mechanicId: newAssignment.mechanicId,
                status: 'Pending',
                remarks: m.remarks || 'Assigned via JobSheet',
            },
        });

        activeSet.add(batchKey);
        createdAssignments.push(newAssignment);
    }

    return {
        assignedCount: createdAssignments.length,
        createdAssignments,
    };
}

/**
 * High-level wrapper that extracts mechanics from request payload and assigns them
 *
 * @param {Object} tx Prisma transaction
 * @param {string} jobSheetId
 * @param {Object} body Raw request body
 * @param {Object} options
 */
async function assignMechanicsFromPayload(tx, jobSheetId, body, options = {}) {
    const extractedMechanics = extractMechanicsFromPayload(body);
    if (!extractedMechanics.length && !options.isUpdate) {
        return { assignedCount: 0, createdAssignments: [] };
    }
    return syncMechanicsForJobSheet(tx, jobSheetId, extractedMechanics, { ...options, rawBody: body });
}

/**
 * Validation Rule 2: Agar workitem status Pending nhi h mtlb start ho gya kaam to m usko remove nhi kr skta
 *
 * @param {Object} assignment
 * @param {Object} pm
 */
function assertCanRemoveMechanic(assignment, pm) {
    const pmStatus = pm?.workStatus || 'Pending';
    const mechStatus = assignment?.status?.codeValue || assignment?.status || 'Pending';

    if (pmStatus !== 'Pending') {
        throw AppError.badRequest(
            `Cannot remove mechanic. Work has already started on this work item (status: ${pmStatus}). Only Pending assignments can be removed.`
        );
    }

    if (mechStatus !== 'Pending') {
        throw AppError.badRequest(
            `Cannot remove mechanic. Work has already started (mechanic status: ${mechStatus}). Only Pending assignments can be removed.`
        );
    }
}

module.exports = {
    ACTIVE_MECHANIC_STATUSES,
    extractMechanicsFromPayload,
    syncMechanicsForJobSheet,
    assignMechanicsFromPayload,
    assertCanRemoveMechanic,
};
