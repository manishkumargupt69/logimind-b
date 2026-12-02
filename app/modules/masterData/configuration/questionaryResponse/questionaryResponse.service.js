const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 150;
const QUESTIONARY_RESPONSE_STATUS_CODE_TYPE = "QuestionaryStatus";
const DEFAULT_QUESTIONARY_RESPONSE_STATUS = "Pending";
const ALLOWED_NOTIFY_CHANNELS = ["Email", "Sms", "Whatsapp"];

const getResponsePayload = (body) => body.responses ?? body.response ?? body.answers;

const normalizeNotifyVia = (value) => {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    if (typeof value !== "string") {
        throw AppError.badRequest("notifyVia must be one of Email, Sms, Whatsapp");
    }

    const normalized = value.trim();
    if (!ALLOWED_NOTIFY_CHANNELS.includes(normalized)) {
        throw AppError.badRequest("notifyVia must be one of Email, Sms, Whatsapp");
    }

    return normalized;
};

const resolveStatusId = async (tx, body, clientId) => {
    const requestedStatus = typeof body.status === "string" && body.status.trim()
        ? body.status.trim()
        : DEFAULT_QUESTIONARY_RESPONSE_STATUS;

    const status = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: QUESTIONARY_RESPONSE_STATUS_CODE_TYPE,
            codeValue: requestedStatus,
            OR: [{ clientId }, { clientId: 1000 }],
            deleted: false,
            isActive: true,
        },
        select: { id: true, codeValue: true },
    });

    if (!status) {
        throw AppError.notFound(`${requestedStatus} status not found`);
    }

    return status.id;
};

const formatQuestionaryResponse = (response) => {
    if (!response) return response;

    const {
        id,
        questionaryConfigId,
        employeeId,
        customerId,
        vendorId,
        statusId,
        notifyVia,
        subjectKey,
        name,
        email,
        mobile,
        responseLink,
        lastResponseDate,
        documentNumber,
        vehicleId,
        tripId,
        inspectionDate,
        responses,
        remarks,
    } = response;

    return {
        id,
        questionaryConfigId,
        ...(employeeId ? { employeeId } : {}),
        ...(customerId ? { customerId } : {}),
        ...(vendorId ? { vendorId } : {}),
        ...(statusId ? { statusId } : {}),
        ...(notifyVia ? { notifyVia } : {}),
        ...(subjectKey ? { subjectKey } : {}),
        ...(name ? { name } : {}),
        ...(email ? { email } : {}),
        ...(mobile ? { mobile } : {}),
        ...(responseLink ? { responseLink } : {}),
        ...(lastResponseDate ? { lastResponseDate } : {}),
        ...(documentNumber ? { documentNumber } : {}),
        ...(vehicleId ? { vehicleId } : {}),
        ...(tripId ? { tripId } : {}),
        inspectionDate,
        responses,
        ...(remarks ? { remarks } : {}),
    };
};

const assertVehicle = async (tx, vehicleId, clientId) => {
    if (!vehicleId) return;

    const vehicle = await tx.MST_FLT_Vehicle.findFirst({
        where: { id: vehicleId, clientId, deleted: false },
        select: { id: true },
    });

    if (!vehicle) {
        throw AppError.notFound("Vehicle not found");
    }
};

const assertTrip = async (tx, tripId, clientId) => {
    if (!tripId) return;

    const trip = await tx.OPS_PE_TRIP_HEADER.findFirst({
        where: { id: tripId, clientId },
        select: { id: true },
    });

    if (!trip) {
        throw AppError.notFound("Trip not found");
    }
};

async function submitQuestionaryResponse(body, user) {
    const clientId = user?.clientId ?? 1000;

    return prisma.$transaction(async (tx) => {
        const formConfig = await tx.MST_CFG_QuestionaryConfig.findFirst({
            where: {
                id: body.questionaryConfigId,
                clientId,
                deleted: false,
            },
            select: {
                id: true,
                formId: true,
            },
        });

        if (!formConfig) {
            throw AppError.notFound("Questionary config not found");
        }

        const vehicleId = body.vehicleId || null;
        const tripId = body.tripId || null;

        await assertVehicle(tx, vehicleId, clientId);
        await assertTrip(tx, tripId, clientId);
        const statusId = await resolveStatusId(tx, body, clientId);
        const notifyVia = normalizeNotifyVia(body.notifyVia);

        const created = await tx.MST_CFG_QuestionaryResponse.create({
            data: {
                questionaryConfigId: formConfig.id,
                ...(body.employeeId ? { employeeId: body.employeeId } : {}),
                ...(body.customerId ? { customerId: body.customerId } : {}),
                ...(body.vendorId ? { vendorId: body.vendorId } : {}),
                statusId,
                ...(notifyVia ? { notifyVia } : {}),
                ...(body.subjectKey ? { subjectKey: body.subjectKey } : {}),
                ...(body.name ? { name: body.name } : {}),
                ...(body.email ? { email: body.email } : {}),
                ...(body.mobile ? { mobile: body.mobile } : {}),
                ...(body.lastResponseDate ? { lastResponseDate: new Date(body.lastResponseDate) } : {}),
                ...(body.documentNumber || body.documentId
                    ? { documentNumber: body.documentNumber || body.documentId }
                    : {}),
                inspectionDate: body.inspectionDate ? new Date(body.inspectionDate) : new Date(),
                responses: getResponsePayload(body),
                ...(body.remarks ? { remarks: body.remarks } : {}),
                createdByRole: user.role || "System",
                createdById: user.id,
                createdBy: user.name || "System",
                clientId,
                ...(vehicleId ? { vehicleId } : {}),
                ...(tripId ? { tripId } : {}),
            },
            include: {
                questionaryConfig: { select: { id: true, formId: true, heading: true, title: true } },
                vehicle: { select: { id: true, vehicleNumber: true } },
                trip: { select: { id: true, tripNumber: true, vehicleId: true, vehicleNumber: true } },
            },
        });

        return {
            message: "Questionary response saved successfully",
            data: formatQuestionaryResponse(created),
        };
    });
}

module.exports = {
    submitQuestionaryResponse,
};
