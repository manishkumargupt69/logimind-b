const aiDocumentSubTypeService = {};
const prisma = require("../../shared/prisma/prisma");
const commonErrorHandler = require("../../shared/errors/commonErrorHandler");
const AppError = require("../../shared/errors/AppError");

async function prepareAiDocumentSubTypeData(tx, req, existing = null) {
    const isEdit = Boolean(existing);
    const body = req.body || {};

    const documentTypeId = body.documentTypeId || existing?.documentTypeId;
    if (!documentTypeId) {
        throw AppError.badRequest("Document Type ID is required");
    }

    const docType = await tx.AI_Document_Type.findUnique({ where: { id: documentTypeId } });
    if (!docType) {
        throw AppError.badRequest("Invalid Document Type ID");
    }

    const name = body.name !== undefined ? body.name : existing?.name;
    const code = body.code !== undefined ? body.code : existing?.code;

    if (!name || !code) {
        throw AppError.badRequest("Name and Code are required");
    }

    const nameCode = `${name} (${code})`;

    const duplicateWhere = {
        documentTypeId,
        nameCode,
        ...(isEdit ? { id: { not: existing.id } } : {}),
    };
    const duplicate = await tx.AI_Document_Sub_Type.findFirst({ where: duplicateWhere });
    if (duplicate) {
        throw AppError.badRequest(`AI Document Sub Type with nameCode '${nameCode}' already exists for this Document Type.`);
    }

    let payload;
    if (isEdit) {
        const { documentTypeId: dId, ...restBody } = body;
        payload = {
            ...restBody,
            name,
            code,
            nameCode,
            ...(dId && { documentType: { connect: { id: dId } } }),
            updateBy: req.user?.name || req.user?.userName || "System",
            updateAt: new Date(),
        };
    } else {
        payload = {
            ...body,
            documentTypeId,
            name,
            code,
            nameCode,
            clientId: req.user?.clientId ?? body.clientId ?? 1000,
            createdBy: req.user?.name || req.user?.userName || "System",
            createdById: req.user?.id || "System",
            createdByRole: req.user?.role || "System",
        };
    }

    return payload;
}

aiDocumentSubTypeService.addAiDocumentSubType = async (req) => {
    try {
        if (req.user?.role !== "Super Admin") {
            throw AppError.forbidden("Only Super Admin can add Document Sub Type");
        }

        return await prisma.$transaction(async (tx) => {
            const payload = await prepareAiDocumentSubTypeData(tx, req, null);
            const subType = await tx.AI_Document_Sub_Type.create({ data: payload });
            return { message: "AI Document Sub Type created successfully", data: subType };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'AI_Document_Sub_Type', 'addAiDocumentSubType');
    }
};

aiDocumentSubTypeService.updateAiDocumentSubType = async (req) => {
    try {
        if (req.user?.role !== "Super Admin") {
            throw AppError.forbidden("Only Super Admin can update Document Sub Type");
        }

        const id = req.params.id;
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.AI_Document_Sub_Type.findUnique({ where: { id } });
            if (!existing) throw AppError.notFound("Document Sub Type not found");

            const payload = await prepareAiDocumentSubTypeData(tx, req, existing);
            const updated = await tx.AI_Document_Sub_Type.update({
                where: { id },
                data: payload,
            });
            return { message: "AI Document Sub Type updated successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'AI_Document_Sub_Type', 'updateAiDocumentSubType');
    }
};

aiDocumentSubTypeService.deleteAiDocumentSubType = async (req) => {
    try {
        if (req.user?.role !== "Super Admin") {
            throw AppError.forbidden("Only Super Admin can delete Document Sub Type");
        }

        const id = req.params.id || req.body?.id;
        if (!id) throw AppError.badRequest("Document Sub Type ID is required");

        const existing = await prisma.AI_Document_Sub_Type.findUnique({ where: { id } });
        if (!existing) throw AppError.notFound("Document Sub Type not found");

        await prisma.AI_Document_Sub_Type.delete({ where: { id } });
        return { message: "AI Document Sub Type deleted successfully" };
    } catch (err) {
        throw commonErrorHandler(err, 'AI_Document_Sub_Type', 'deleteAiDocumentSubType');
    }
};

module.exports = aiDocumentSubTypeService;
