const subEventService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

async function prepareSubEventData(tx, req, existing = null) {
    const { prerequisiteIds, ...subEventData } = req.body || {};
    const isEdit = Boolean(existing);
    const subEventId = existing?.id;

    // 1. Sub Event Name Validation
    const subEventNameId = subEventData.subEventNameId || existing?.subEventNameId;
    let subEventName = null;
    if (subEventNameId) {
        subEventName = await tx.MST_GBL_GeneralCode.findUnique({
            where: { id: subEventNameId }
        });
        if (!subEventName) throw AppError.badRequest("Invalid sub event name ID");
    }

    // 2. Parent Event Validation
    const eventId = subEventData.eventId || existing?.eventId;
    if (eventId) {
        const event = await tx.MST_GBL_Event.findUnique({
            where: { id: eventId }
        });
        if (!event) throw AppError.badRequest("Invalid event ID");
    }

    // 3. Client Duplicate Check
    if (req.user?.role !== "Super Admin" && eventId) {
        const duplicateWhere = {
            eventNameId: eventId,
            clientId: 1000,
            ...(isEdit ? { id: { not: subEventId } } : {})
        };
        const duplicate = await tx.MST_GBL_Event.findFirst({ where: duplicateWhere });
        if (duplicate) {
            throw AppError.badRequest("This event already exists in Super Admin data and cannot be duplicated by client.");
        }
    }

    // 4. Prerequisites Validation
    if (prerequisiteIds && prerequisiteIds.length > 0) {
        if (isEdit && prerequisiteIds.includes(subEventId)) {
            throw AppError.badRequest("A sub event cannot be a prerequisite of itself");
        }
        const existingSubEvents = await tx.MST_GBL_Sub_Event.findMany({
            where: { id: { in: prerequisiteIds } }
        });
        if (existingSubEvents.length !== prerequisiteIds.length) {
            throw AppError.badRequest("One or more prerequisite sub event IDs are invalid");
        }
    }

    // 5. Code & NameCode Generation / Update
    let subEventCode = existing?.subEventCode;
    if (!isEdit) {
        subEventCode = await commonUtil.autoGenerateCode(
            'MST_GBL_Sub_Event', 'SVET', 'subEventCode',
            req.user?.clientId ?? 1000,
            subEventData.companyId
        );
    }

    let nameCode = existing?.nameCode;
    if (subEventName && subEventCode) {
        nameCode = `${subEventName.codeValue} (${subEventCode})`;
    }

    let payload;
    if (isEdit) {
        const { subEventNameId: senId, eventId: eId, companyId: cId, updateById, updateByRole, ...restBody } = subEventData;
        payload = {
            ...restBody,
            ...(senId && { subEventName: { connect: { id: senId } } }),
            ...(eId && { event: { connect: { id: eId } } }),
            ...(cId !== undefined && (cId ? { company: { connect: { id: cId } } } : { disconnect: true })),
            updateBy: subEventData.updateBy || req.user?.name || req.user?.userName || "System",
            updateAt: new Date(),
            ...(subEventCode ? { subEventCode } : {}),
            ...(nameCode ? { nameCode } : {}),
        };
    } else {
        payload = {
            ...subEventData,
            createdBy: subEventData.createdBy || req.user?.name || req.user?.userName || "System",
            createdById: subEventData.createdById || req.user?.id || "System",
            createdByRole: subEventData.createdByRole || req.user?.role || "System",
            ...(subEventCode ? { subEventCode } : {}),
            ...(nameCode ? { nameCode } : {}),
        };
    }

    const prerequisiteRelation = prerequisiteIds !== undefined ? {
        ...(isEdit ? { deleteMany: {} } : {}),
        create: prerequisiteIds.map(prerequisiteId => ({ prerequisiteId }))
    } : undefined;

    return {
        payload,
        prerequisiteRelation,
    };
}

subEventService.addSubEvent = async (req) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const { payload, prerequisiteRelation } = await prepareSubEventData(tx, req, null);

            const subEvent = await tx.MST_GBL_Sub_Event.create({
                data: {
                    ...payload,
                    prerequisite: prerequisiteRelation
                },
                include: {
                    subEventName: true,
                    event: true,
                    prerequisite: {
                        include: { prerequisite: true }
                    }
                }
            });

            return { message: "Sub Event created successfully", data: subEvent };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'SubEvent', 'addSubEvent');
    }
};

subEventService.updateSubEvent = async (req) => {
    try {
        const id = req.params.id;

        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_GBL_Sub_Event.findUnique({ where: { id } });
            if (!existing) throw AppError.notFound("Sub event not found");

            if (req.user.role !== "Super Admin" && existing.clientId !== req.user.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            const { payload, prerequisiteRelation } = await prepareSubEventData(tx, req, existing);

            const updated = await tx.MST_GBL_Sub_Event.update({
                where: { id },
                data: {
                    ...payload,
                    prerequisite: prerequisiteRelation
                },
                include: {
                    subEventName: true,
                    event: true,
                    prerequisite: {
                        include: { prerequisite: true }
                    }
                }
            });

            return { message: "Sub Event updated successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'SubEvent', 'updateSubEvent');
    }
};

module.exports = subEventService;
