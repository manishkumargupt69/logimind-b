const eventService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

async function validateQuestionnaire(tx, questionnaireId) {
    if (!questionnaireId) return;

    const questionnaire = await tx.MST_CFG_QuestionaryConfig.findFirst({
        where: {
            id: questionnaireId,
            deleted: false,
        },
        select: { id: true },
    });

    if (!questionnaire) {
        throw AppError.badRequest("Invalid questionnaire ID");
    }
}

async function prepareEventData(tx, req, existing = null) {
    const { prerequisiteIds, ...eventData } = req.body || {};
    const isEdit = Boolean(existing);
    const eventId = existing?.id;

    // 1. Document Type Validation
    const documentTypeId = eventData.documentTypeId || existing?.documentTypeId;
    if (documentTypeId) {
        const documentType = await tx.MST_GBL_GeneralCode.findUnique({
            where: { id: documentTypeId }
        });
        if (!documentType) throw AppError.badRequest("Invalid document type ID");
    }

    // 2. Event Name Validation
    const eventNameId = eventData.eventNameId || existing?.eventNameId;
    let eventName = null;
    if (eventNameId) {
        eventName = await tx.MST_GBL_GeneralCode.findUnique({
            where: { id: eventNameId }
        });
        if (!eventName) throw AppError.badRequest("Invalid event name ID");
    }

    // 3. Questionnaire Validation
    const questionnaireId = eventData.questionnaireId !== undefined ? eventData.questionnaireId : existing?.questionnaireId;
    await validateQuestionnaire(tx, questionnaireId);

    // 4. Duplicate Check for non-Super Admin
    if (req.user?.role !== "Super Admin" && eventNameId) {
        const duplicateWhere = {
            eventNameId,
            clientId: 1000,
            ...(isEdit ? { id: { not: eventId } } : {})
        };
        const duplicate = await tx.MST_GBL_Event.findFirst({ where: duplicateWhere });
        if (duplicate) {
            throw AppError.badRequest("This event already exists in Super Admin data and cannot be duplicated by client.");
        }
    }

    // 5. Prerequisites Validation
    if (prerequisiteIds && prerequisiteIds.length > 0) {
        if (isEdit && prerequisiteIds.includes(eventId)) {
            throw AppError.badRequest("An event cannot be a prerequisite of itself");
        }
        const existingEvents = await tx.MST_GBL_Event.findMany({
            where: { id: { in: prerequisiteIds } }
        });
        if (existingEvents.length !== prerequisiteIds.length) {
            throw AppError.badRequest("One or more prerequisite event IDs are invalid");
        }
    }

    // 6. Code & NameCode Generation / Update
    let eventCode = existing?.eventCode;
    if (!isEdit) {
        eventCode = await commonUtil.autoGenerateCode(
            'MST_GBL_Event', 'EVENT', 'eventCode',
            req.user?.clientId ?? 1000,
            eventData.companyId
        );
    }

    let nameCode = existing?.nameCode;
    if (eventName && eventCode) {
        nameCode = `${eventName.codeValue} (${eventCode})`;
    }

    let payload;
    if (isEdit) {
        const { documentTypeId: dtId, eventNameId: enId, questionnaireId: qId, companyId: cId, updateById, updateByRole, ...restBody } = eventData;
        payload = {
            ...restBody,
            ...(enId && { eventName: { connect: { id: enId } } }),
            ...(dtId && { documentType: { connect: { id: dtId } } }),
            ...(qId !== undefined && (qId ? { questionnaire: { connect: { id: qId } } } : { disconnect: true })),
            ...(cId !== undefined && (cId ? { company: { connect: { id: cId } } } : { disconnect: true })),
            updateBy: eventData.updateBy || req.user?.name || req.user?.userName || "System",
            updateAt: new Date(),
            ...(eventCode ? { eventCode } : {}),
            ...(nameCode ? { nameCode } : {}),
        };
    } else {
        payload = {
            ...eventData,
            createdBy: eventData.createdBy || req.user?.name || req.user?.userName || "System",
            createdById: eventData.createdById || req.user?.id || "System",
            createdByRole: eventData.createdByRole || req.user?.role || "System",
            ...(eventCode ? { eventCode } : {}),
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

eventService.addEvent = async (req) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const { payload, prerequisiteRelation } = await prepareEventData(tx, req, null);

            const event = await tx.MST_GBL_Event.create({
                data: {
                    ...payload,
                    prerequisite: prerequisiteRelation
                },
                include: {
                    documentType: true,
                    eventName: true,
                    questionnaire: true,
                    prerequisite: {
                        include: { prerequisite: true }
                    }
                }
            });

            return { message: "Event created successfully", data: event };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'Event', 'addEvent');
    }
};

eventService.updateEvent = async (req) => {
    try {
        const id = req.params.id;

        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_GBL_Event.findUnique({ where: { id } });
            if (!existing) throw AppError.notFound("Event not found");

            if (req.user.role !== "Super Admin" && existing.clientId !== req.user.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            const { payload, prerequisiteRelation } = await prepareEventData(tx, req, existing);

            const updated = await tx.MST_GBL_Event.update({
                where: { id },
                data: {
                    ...payload,
                    prerequisite: prerequisiteRelation
                },
                include: {
                    documentType: true,
                    eventName: true,
                    questionnaire: true,
                    prerequisite: {
                        include: { prerequisite: true }
                    }
                }
            });

            return { message: "Event updated successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'Event', 'updateEvent');
    }
};

module.exports = eventService;
