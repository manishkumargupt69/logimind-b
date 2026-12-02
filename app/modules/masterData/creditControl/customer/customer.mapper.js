const crypto = require("crypto");

function generateApiKey(length = 12) {
    return crypto.randomBytes(length).toString("hex");
}

function mapGstDetail(gstDetail = []) {
    const valid = (gstDetail || []).filter((item) => item && (item.gstNo || item.address1));
    if (valid.length === 0) return undefined;
    return {
        create: valid.map((item) => ({
            address1: item.address1 || "",
            address2: item.address2 || null,
            gstNo: item.gstNo || "",
            stateId: item.stateId || null,
            gstType: item.gstType || null,
            gstStatus: item.gstStatus || null,
            gstRegistrationDate: item.gstRegistrationDate || null,
            gstRate: item.gstRate || null,
        })),
    };
}

function mapContacts(contacts = []) {
    const valid = (contacts || []).filter((contact) => contact && (contact.name || contact.phone || contact.email));
    if (valid.length === 0) return undefined;
    return {
        create: valid.map((contact) => ({
            name: String(contact.name || "Contact").trim(),
            role: String(contact.role || "Contact Person").trim(),
            email: String(contact.email || "").trim(),
            phone: String(contact.phone || "").trim(),
        })),
    };
}

function mapCustomerAddress(addresses = []) {
    const valid = (addresses || []).filter((addr) => addr && addr.address1);
    if (valid.length === 0) return undefined;
    return {
        create: valid.map((address) => ({
            addressTypeId: address.addressTypeId || null,
            address1: address.address1 || "",
            address2: address.address2 || "",
            cityId: address.cityId || null,
            stateId: address.stateId || null,
            postalCodeId: address.postalCodeId || null,
            countryId: address.countryId || null,
        })),
    };
}

function mapGstDetailForUpdate(gstDetail = []) {
    return {
        deleteMany: {},
        ...mapGstDetail(gstDetail),
    };
}

function mapContactsForUpdate(contacts = []) {
    return {
        deleteMany: {},
        ...mapContacts(contacts),
    };
}

function mapCustomerAddressForUpdate(addresses = []) {
    return {
        deleteMany: {},
        ...mapCustomerAddress(addresses),
    };
}

function mapCustomerDocuments(documents = [], body = {}) {
    const valid = (documents || []).filter((item) => item && (item.documentType || item.docType || item.attachmentUrl));
    if (valid.length === 0) return undefined;
    return {
        create: valid.map((item) => ({
            moduleName: item.moduleName || "Customer",
            documentType: item.documentType || item.docType || "General",
            documentNumber: item.documentNumber || item.docNumber || null,
            description: item.description || null,
            attachmentUrl: item.attachmentUrl || "",
            issueDate: item.issueDate || item.validFrom ? new Date(item.issueDate || item.validFrom) : null,
            expiryDate: item.expiryDate || item.validUpto ? new Date(item.expiryDate || item.validUpto) : null,
            clientId: item.clientId || body.clientId,
            createdByRole: item.createdByRole || body.createdByRole,
            createdById: item.createdById || body.createdById,
            createdBy: item.createdBy || body.createdBy,
        })),
    };
}

function mapCustomerDocumentsForUpdate(documents = [], body = {}) {
    const mapped = mapCustomerDocuments(documents, body);
    return {
        deleteMany: {},
        ...(mapped || {}),
    };
}

module.exports = {
    generateApiKey,
    mapGstDetail,
    mapContacts,
    mapCustomerAddress,
    mapGstDetailForUpdate,
    mapContactsForUpdate,
    mapCustomerAddressForUpdate,
    mapCustomerDocuments,
    mapCustomerDocumentsForUpdate,
};
