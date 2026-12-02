const prisma = require("../../../../shared/prisma/prisma");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");

const driverCounsellingService = {};

async function applyUploadedDocuments(body, documentsMeta = [], files = [], context = {}) {
    if (!Array.isArray(documentsMeta) || !documentsMeta.length || !Array.isArray(files) || !files.length) {
        return;
    }

    const renamedFiles = files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) throw AppError.badRequest(`Missing uniqueId for file at index ${index}`);
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });

    const documentData = await commonUtility.uploadDocuments(documentsMeta, renamedFiles, {
        ...body,
        ...context,
    }, "DriverCounselling");

    if (documentData?.attachments) {
        body.documents = documentData.attachments;
    }
}

driverCounsellingService.create = async (body, documentsMeta = [], files = []) => {
    try {
        await applyUploadedDocuments(body, documentsMeta, files);

        const result = await prisma.FLT_Driver_Counselling.create({
            data: body,
        });

        return {
            message: "Driver counselling created successfully",
            data: result,
        };
    } catch (err) {
        throw commonErrorHandler(err, "DriverCounselling", "create");
    }
};

driverCounsellingService.update = async (id, body, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await tx.FLT_Driver_Counselling.findUnique({ where: { id } });
            if (!existing) throw AppError.notFound("Driver counselling not found");

            await applyUploadedDocuments(body, documentsMeta, files, {
                clientId: existing.clientId,
                createdBy: existing.createdBy,
                createdByRole: existing.createdByRole,
                createdById: existing.createdById,
            });

            if (body.documents?.create?.length) {
                body.documents = {
                    deleteMany: {},
                    create: body.documents.create,
                };
            }

            const result = await tx.FLT_Driver_Counselling.update({
                where: { id },
                data: {
                    ...body,
                    updateAt: new Date(),
                },
            });

            return {
                message: "Driver counselling updated successfully",
                data: result,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "DriverCounselling", "update");
    }
};

module.exports = driverCounsellingService;
