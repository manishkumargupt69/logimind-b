const aiDocumentTypeService = {};
const prisma = require("../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../shared/errors/commonErrorHandler");
const AppError = require("../../../shared/errors/AppError");

async function prepareAiDocumentTypeData(tx, req, existing = null) {
    const isEdit = Boolean(existing);
    const body = { ...(req.body || {}) };

    const name = body.name !== undefined ? body.name : existing?.name;
    const code = body.code !== undefined ? body.code : existing?.code;
    const rawCategory = body.categoryId !== undefined ? body.categoryId : (body.category !== undefined ? body.category : existing?.categoryId);
    const categoryId = rawCategory ? String(rawCategory).trim() : null;

    if (!name || !code) {
        throw AppError.badRequest("Name and Code are required");
    }

    if (categoryId) {
        const categoryExist = await tx.MST_GBL_GeneralCode.findUnique({
            where: { id: categoryId }
        });
        if (!categoryExist) {
            throw AppError.badRequest(`Category with GeneralCode ID '${categoryId}' not found.`);
        }
    }

    delete body.category;

    const nameCode = `${name} (${code})`;

    const clientId = req.user?.clientId ?? body.clientId ?? 1000;
    const duplicateWhere = {
        clientId,
        nameCode,
        ...(isEdit ? { id: { not: existing.id } } : {}),
    };
    const duplicate = await tx.AI_Document_Type.findFirst({ where: duplicateWhere });
    if (duplicate) {
        throw AppError.badRequest(`AI Document Type with nameCode '${nameCode}' already exists for this client.`);
    }

    let payload;
    if (isEdit) {
        payload = {
            ...body,
            name,
            code,
            nameCode,
            categoryId,
            updateBy: req.user?.name || req.user?.userName || "System",
            updateAt: new Date(),
        };
    } else {
        payload = {
            ...body,
            name,
            code,
            nameCode,
            categoryId,
            clientId,
            createdBy: req.user?.name || req.user?.userName || "System",
            createdById: req.user?.id || "System",
            createdByRole: req.user?.role || "System",
        };
    }

    return payload;
}

aiDocumentTypeService.addAiDocumentType = async (req) => {
    try {
        if (req.user?.role !== "Super Admin") {
            throw AppError.forbidden("Only Super Admin can add Document Type");
        }

        return await prisma.$transaction(async (tx) => {
            const payload = await prepareAiDocumentTypeData(tx, req, null);
            const docType = await tx.AI_Document_Type.create({
                data: payload,
                include: { category: true }
            });
            return { message: "AI Document Type created successfully", data: docType };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'AI_Document_Type', 'addAiDocumentType');
    }
};

aiDocumentTypeService.updateAiDocumentType = async (req) => {
    try {
        if (req.user?.role !== "Super Admin") {
            throw AppError.forbidden("Only Super Admin can update Document Type");
        }

        const id = req.params.id;
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.AI_Document_Type.findUnique({ where: { id } });
            if (!existing) throw AppError.notFound("Document Type not found");

            const payload = await prepareAiDocumentTypeData(tx, req, existing);
            const updated = await tx.AI_Document_Type.update({
                where: { id },
                data: payload,
                include: { category: true }
            });
            return { message: "AI Document Type updated successfully", data: updated };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'AI_Document_Type', 'updateAiDocumentType');
    }
};

aiDocumentTypeService.deleteAiDocumentType = async (req) => {
    try {
        if (req.user?.role !== "Super Admin") {
            throw AppError.forbidden("Only Super Admin can delete Document Type");
        }

        const id = req.params.id || req.body?.id;
        if (!id) throw AppError.badRequest("Document Type ID is required");

        const existing = await prisma.AI_Document_Type.findUnique({ where: { id } });
        if (!existing) throw AppError.notFound("Document Type not found");

        await prisma.AI_Document_Type.delete({ where: { id } });
        return { message: "AI Document Type deleted successfully" };
    } catch (err) {
        throw commonErrorHandler(err, 'AI_Document_Type', 'deleteAiDocumentType');
    }
};

module.exports = aiDocumentTypeService;
