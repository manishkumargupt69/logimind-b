const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const { shouldAutoCreateUser, createLinkedUser, syncLinkedUser } = require("../../../../shared/helpers/autoUserHelper");

const driverService = {};

function mapDriverDocuments(documents = [], body = {}) {
    const parseDate = (val) => {
        if (!val) return null;
        const d = new Date(val);
        return isNaN(d.getTime()) ? null : d;
    };

    return {
        create: documents.map((item) => ({
            moduleName: item.moduleName || "Driver",
            documentType: item.documentType || item.docType,
            documentNumber: item.documentNumber || item.docNumber,
            description: item.description,
            attachmentUrl: item.attachmentUrl,
            issueDate: parseDate(item.issueDate || item.validFrom),
            expiryDate: parseDate(item.expiryDate || item.validUpto),
            clientId: item.clientId || body.clientId,
            createdByRole: item.createdByRole || body.createdByRole,
            createdById: item.createdById || body.createdById,
            createdBy: item.createdBy || body.createdBy,
        })),
    };
}

async function applyUploadedDocuments(body, documentsMeta, files, context = {}) {
    if (
        !Array.isArray(documentsMeta) || !documentsMeta.length ||
        !Array.isArray(files) || !files.length
    ) {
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
    }, "Driver");

    if (documentData?.attachments) {
        if (Array.isArray(body.documents)) {
            body.documents = [...body.documents, ...(documentData.attachments.create || [])];
        } else {
            body.documents = documentData.attachments;
        }
    }
}

async function getDefaultDriverStatusId() {
    const status = await prisma.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DriverStatus",
            codeValue: "Available",
        },
        select: { id: true },
    });

    if (!status) {
        throw AppError.notFound("Driver status 'Available' not found");
    }

    return status.id;
}

async function shouldAutoCreateDriverUser(clientId, companyId) {
    return shouldAutoCreateUser({
        clientId,
        companyId,
        moduleName: "Master Data",
        subModuleName: "Fleet",
        componentName: "Driver Master",
    });
}

function buildDefaultDriverEmail(code) {
    const driverCode = String(code || "").trim().toLowerCase();
    return driverCode ? `${driverCode}@jivonex.com` : null;
}

async function resolveDriverCode(body) {
    if (body.autoCodeGenerated === false || (body.code && String(body.code).trim() && body.autoCodeGenerated !== true)) {
        if (!body.code || !String(body.code).trim()) {
            throw AppError.badRequest("driverCode is required when autoCodeGenerated is false");
        }
        return String(body.code).trim();
    }

    return commonUtil.autoGenerateCode(
        "MST_FLT_Driver",
        "DRIVER",
        "code",
        body.clientId,
        body.companyId
    );
}

async function applyDefaultDriverLedger(tx, body) {
    const documentType = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DocumentType",
            codeValue: "Driver",
            deleted: false,
        },
        select: { id: true },
    });

    if (!documentType) {
        throw AppError.badRequest("Document type 'Driver' is required to create driver ledger");
    }

    const ledgerConfig = await tx.MST_ACT_Ledger_Configuration.findFirst({
        where: {
            documentTypeId: documentType.id,
            clientId: body.clientId,
            companyId: body.companyId,
            deleted: false,
        },
        select: {
            accountHeadId: true,
            accountGroupId: true,
            accountSubGroupId: true,
        },
    });

    if (!ledgerConfig) {
        throw AppError.notFound(
            "Ledger configuration not found for Driver. Please configure it first."
        );
    }

    const ledger = await tx.MST_ACT_AccountMaster.create({
        data: {
            accountHeadId:     ledgerConfig.accountHeadId,
            accountGroupId:    ledgerConfig.accountGroupId,
            accountSubGroupId: ledgerConfig.accountSubGroupId,
            branchId:          body.branchId,         
            companyId:         body.companyId,
            accountName:       body.name,
            accountLedgerName: body.name,
            tallyAccountName:  body.name,
            clientId:          body.clientId,
            createdByRole:     body.createdByRole,
            createdById:       body.createdById,
            createdBy:         body.createdBy,
        },
    });

    body.accountLedgerId = ledger.id;
}

driverService.addDriver = async (body, documentsMeta = [], files = []) => {
    try {
        const statusId = await getDefaultDriverStatusId();
        const code = await resolveDriverCode(body);
        const autoCreateUser = await shouldAutoCreateDriverUser(body.clientId, body.companyId);

        // Upload files & populate body.documents (before transaction)
        await applyUploadedDocuments(body, documentsMeta, files);

        // Map documents array → Prisma nested create (if present)
        if (Array.isArray(body.documents) && body.documents.length > 0) {
            body.documents = mapDriverDocuments(body.documents, body);
        }

        const driverData = {
            ...body,
            statusId,
            code,
            nameCode: `${body.name} (${code})`,
        }; 

        const branchId = driverData.branchId;

        return await prisma.$transaction(async (tx) => {

            await applyDefaultDriverLedger(tx, driverData, branchId);
                   
            delete driverData.branchId;
            const createdDriver = await tx.MST_FLT_Driver.create({
                data: driverData,
            });

            if (autoCreateUser) {
                await createLinkedUser({
                    tx,
                    entityType: "DRIVER",
                    linkField: "driverId",
                    entityId: createdDriver.id,
                    name: createdDriver.name,
                    email: createdDriver.email || buildDefaultDriverEmail(createdDriver.code),
                    mobile: createdDriver.mobile,
                    clientId: createdDriver.clientId,
                    companyId: createdDriver.companyId,
                    createdBy: createdDriver.createdBy,
                    createdById: createdDriver.createdById,
                });
            }

            return {
                message: "Driver added successfully",
                data: createdDriver,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Driver", "addDriver");
    }
};

driverService.updateDriver = async (body, id, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existingDriver = await tx.MST_FLT_Driver.findUnique({
                where: { id },
            });

            if (!existingDriver) {
                throw AppError.notFound("Driver not found");
            }

            // Upload files with existing driver's audit context
            await applyUploadedDocuments(body, documentsMeta, files, {
                clientId: existingDriver.clientId,
                createdBy: existingDriver.createdBy,
                createdByRole: existingDriver.createdByRole,
                createdById: existingDriver.createdById,
            });



            // Map documents → Prisma deleteMany + create
            if (Array.isArray(body.documents) && body.documents.length > 0) {
                body.documents = {
                    deleteMany: {},
                    ...mapDriverDocuments(body.documents, {
                        ...existingDriver,
                        ...body,
                        createdByRole: existingDriver.createdByRole,
                        createdById: existingDriver.createdById,
                        createdBy: existingDriver.createdBy,
                    }),
                };
            }

            const updateData = {
                ...body,
                nameCode: `${body.name || existingDriver.name} (${existingDriver.code})`,
                updateAt: new Date(),
                updateBy: body.updateBy || body.createdBy || "System",
            };

            delete updateData.code;
            delete updateData.autoCodeGenerated;
            delete updateData.clientId;
            delete updateData.companyId;
            delete updateData.createdBy;
            delete updateData.createdById;
            delete updateData.createdByRole;
            delete updateData.updatedById;
            delete updateData.contextUser;
            delete updateData.branchId;

            const updatedDriver = await tx.MST_FLT_Driver.update({
                where: { id },
                data: updateData,
            });

            await syncLinkedUser({
                tx,
                linkField: "driverId",
                entityId: updatedDriver.id,
                name: updatedDriver.name,
                email: updatedDriver.email || buildDefaultDriverEmail(updatedDriver.code),
                mobile: updatedDriver.mobile,
                clientId: updatedDriver.clientId,
                companyId: updatedDriver.companyId,
                cityId: updatedDriver.permCityId,
                stateId: updatedDriver.permStateId,
                postalCodeId: updatedDriver.permPincodeId,
            });

            return {
                message: "Driver updated successfully",
                data: updatedDriver,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Driver", "updateDriver");
    }
};

module.exports = driverService;