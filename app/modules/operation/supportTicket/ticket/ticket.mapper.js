const buildTicketCreateData = (body, documentData) => {
    const {
        branchId,
        appEnvironmentId,
        applicationId,
        problemTypeId,
        processId,
        subProcessId,
        departmentId,
        priorityId,
        severityId,
        statusId,
        assignedToId,
        reportedById,
        ticketOwnerId,
        resolvedById,
        companyId,
        attachments,
        ...rest
    } = body;

    return {
        ...rest,
        ...(appEnvironmentId ? { appEnvironment: { connect: { id: appEnvironmentId } } } : {}),
        ...(applicationId ? { application: { connect: { id: applicationId } } } : {}),
        ...(problemTypeId ? { problemType: { connect: { id: problemTypeId } } } : {}),
        ...(processId ? { process: { connect: { id: processId } } } : {}),
        ...(subProcessId ? { subProcess: { connect: { id: subProcessId } } } : {}),
        ...(departmentId ? { department: { connect: { id: departmentId } } } : {}),
        ...(priorityId ? { priority: { connect: { id: priorityId } } } : {}),
        ...(severityId ? { severity: { connect: { id: severityId } } } : {}),
        ...(statusId ? { status: { connect: { id: statusId } } } : {}),
        ...(assignedToId ? { assignedTo: { connect: { id: assignedToId } } } : {}),
        ...(reportedById ? { reportedBy: { connect: { id: reportedById } } } : {}),
        ...(ticketOwnerId ? { ticketOwner: { connect: { id: ticketOwnerId } } } : {}),
        ...(resolvedById ? { resolvedBy: { connect: { id: resolvedById } } } : {}),
        ...(companyId ? { company: { connect: { id: companyId } } } : {}),
        ...(documentData?.attachments ? { attachments: documentData.attachments } : {}),
    };
};

const buildTicketUpdateData = (body, documentData) => {
    const {
        branchId,
        createdBy,
        createdByRole,
        createdById,
        appEnvironmentId,
        applicationId,
        problemTypeId,
        processId,
        subProcessId,
        departmentId,
        priorityId,
        severityId,
        statusId,
        assignedToId,
        reportedById,
        resolvedById,
        ticketOwnerId,
        companyId,
        attachments,
        updateByName,
        remarks,
        ...rest
    } = body;

    return {
        ...rest,
        ...(appEnvironmentId !== undefined ? { appEnvironment: appEnvironmentId ? { connect: { id: appEnvironmentId } } : { disconnect: true } } : {}),
        ...(applicationId !== undefined ? { application: applicationId ? { connect: { id: applicationId } } : { disconnect: true } } : {}),
        ...(problemTypeId !== undefined ? { problemType: { connect: { id: problemTypeId } } } : {}),
        ...(processId !== undefined ? { process: { connect: { id: processId } } } : {}),
        ...(subProcessId !== undefined ? { subProcess: subProcessId ? { connect: { id: subProcessId } } : { disconnect: true } } : {}),
        ...(departmentId !== undefined ? { department: departmentId ? { connect: { id: departmentId } } : { disconnect: true } } : {}),
        ...(priorityId !== undefined ? { priority: { connect: { id: priorityId } } } : {}),
        ...(severityId !== undefined ? { severity: { connect: { id: severityId } } } : {}),
        ...(statusId !== undefined && statusId ? { status: { connect: { id: statusId } } } : {}),
        ...(assignedToId !== undefined ? { assignedTo: assignedToId ? { connect: { id: assignedToId } } : { disconnect: true } } : {}),
        ...(reportedById !== undefined ? { reportedBy: { connect: { id: reportedById } } } : {}),
        ...(resolvedById !== undefined ? { resolvedBy: resolvedById ? { connect: { id: resolvedById } } : { disconnect: true } } : {}),
        ...(ticketOwnerId !== undefined ? { ticketOwner: ticketOwnerId ? { connect: { id: ticketOwnerId } } : { disconnect: true } } : {}),
        ...(companyId !== undefined ? { company: { connect: { id: companyId } } } : {}),
        ...(documentData?.attachments ? { attachments: documentData.attachments } : {}),
    };
};

module.exports = {
    buildTicketCreateData,
    buildTicketUpdateData,
};
