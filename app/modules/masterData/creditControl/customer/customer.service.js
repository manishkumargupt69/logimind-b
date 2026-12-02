const customerService = {};
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const customerRepository = require("./customer.repository");
const prisma = require("../../../../shared/prisma/prisma");
const { shouldAutoCreateUser, createLinkedUser, syncLinkedUser } = require("../../../../shared/helpers/autoUserHelper");
const {
    generateApiKey,
    mapGstDetail,
    mapContacts,
    mapCustomerAddress,
    mapGstDetailForUpdate,
    mapContactsForUpdate,
    mapCustomerAddressForUpdate,
    mapCustomerDocuments,
    mapCustomerDocumentsForUpdate,
} = require("./customer.mapper");

async function shouldAutoCreateCustomerUser(clientId, companyId) {
    return shouldAutoCreateUser({
        clientId,
        companyId,
        moduleName: "Master Data",
        subModuleName: "Credit Control",
        componentName: "Customer Master",
    });
}

async function applyUploadedDocuments(body, documentsMeta = [], files = [], context = {}) {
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
    }, "Customer");

    if (documentData?.attachments) {
        body.documents = documentData.attachments;
    }
}

customerService.addCustomer = async (body, documentsMeta = [], files = []) => {
    try {
        await applyUploadedDocuments(body, documentsMeta, files);

        return await prisma.$transaction(async (tx) => {
            const customerData = await customerRepository.findCustomerByName(tx, body.clientId, body.name, body.companyId);
            if (customerData) {
                throw AppError.badRequest("Customer already exists");
            }

            const autoCreateUser = await shouldAutoCreateCustomerUser(body.clientId, body.companyId);

            body.customerApiKey = generateApiKey(12);

            const hasManualCode = Boolean(body.code && String(body.code).trim());
            const isAutoCodeFalse = body.autoCodeGenerated === false || (hasManualCode && body.autoCodeGenerated === undefined);

            if (isAutoCodeFalse) {
                if (!body.code || !String(body.code).trim()) {
                    throw AppError.badRequest("customerCode is required when autoCodeGenerated is false");
                }
                body.code = String(body.code).trim();
                body.autoCodeGenerated = false;

                const existingByCode = await tx.MST_CC_Customer.findFirst({
                    where: {
                        clientId: body.clientId,
                        code: body.code,
                        deleted: false,
                    },
                    select: { id: true, code: true },
                });
                if (existingByCode) {
                    throw AppError.badRequest(`Customer with code '${body.code}' already exists`);
                }
            } else {
                body.code = await commonUtil.autoGenerateCode("MST_CC_Customer", "CUST", "code", body.clientId, body.companyId);
                body.autoCodeGenerated = true;
            }
            body.nameCode = `${body.name} (${body.code})`;

            if (Array.isArray(body.gstDetail)) {
                const mapped = mapGstDetail(body.gstDetail);
                if (mapped) body.gstDetail = mapped;
                else delete body.gstDetail;
            }

            if (Array.isArray(body.contacts)) {
                const mapped = mapContacts(body.contacts);
                if (mapped) body.contacts = mapped;
                else delete body.contacts;
            }

            if (Array.isArray(body.customerAddress)) {
                const mapped = mapCustomerAddress(body.customerAddress);
                if (mapped) body.customerAddress = mapped;
                else delete body.customerAddress;
            }

            if (Array.isArray(body.documents)) {
                const mapped = mapCustomerDocuments(body.documents, body);
                if (mapped) body.documents = mapped;
                else delete body.documents;
            }

            const created = await customerRepository.createCustomer(tx, body);

            if (autoCreateUser) {
                await createLinkedUser({
                    tx,
                    entityType: "CUSTOMER",
                    linkField: "customerId",
                    entityId: created.id,
                    name: created.name,
                    email: created.email,
                    mobile: created.mobile,
                    clientId: created.clientId,
                    companyId: created.companyId,
                    createdBy: created.createdBy,
                    createdById: created.createdById,
                });
            }

            return {
                message: "Customer added successfully",
                data: created,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "Customer", "addCustomer");
    }
};

customerService.updateCustomer = async (body, id, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const customerData = await customerRepository.findCustomerById(tx, id);
            if (!customerData) {
                throw AppError.notFound("Customer not found");
            }

            await applyUploadedDocuments(body, documentsMeta, files, {
                clientId: customerData.clientId,
                createdBy: customerData.createdBy,
                createdByRole: customerData.createdByRole,
                createdById: customerData.createdById,
            });

            if (Array.isArray(body.gstDetail)) {
                body.gstDetail = mapGstDetailForUpdate(body.gstDetail);
            }

            if (Array.isArray(body.contacts)) {
                body.contacts = mapContactsForUpdate(body.contacts);
            }

            if (Array.isArray(body.customerAddress)) {
                body.customerAddress = mapCustomerAddressForUpdate(body.customerAddress);
            }

            if (Array.isArray(body.documents) && body.documents.length > 0) {
                body.documents = mapCustomerDocumentsForUpdate(body.documents, {
                    ...customerData,
                    ...body,
                    createdByRole: customerData.createdByRole,
                    createdById: customerData.createdById,
                    createdBy: customerData.createdBy,
                });
            }

            const updatedCustomer = await customerRepository.updateCustomer(tx, id, body);

            await syncLinkedUser({
                tx,
                linkField: "customerId",
                entityId: updatedCustomer.id,
                name: updatedCustomer.name,
                email: updatedCustomer.email,
                mobile: updatedCustomer.mobile,
                clientId: updatedCustomer.clientId,
                companyId: updatedCustomer.companyId,
                cityId: updatedCustomer.cityId,
                stateId: updatedCustomer.stateId,
                postalCodeId: updatedCustomer.postalCodeId,
            });

            return updatedCustomer;
        });
    } catch (err) {
        throw commonErrorHandler(err, "Customer", "updateCustomer");
    }
};

module.exports = customerService;

