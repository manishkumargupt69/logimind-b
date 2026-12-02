const crypto = require("crypto");

function generateApiKey(length = 12) {
    return crypto.randomBytes(length).toString("hex");
}

function mapVendorBranches(branches = []) {
    return {
        create: branches.map((branch) => ({
            branchName: branch.branchName,
            address: branch.address,
            gstNo: branch.gstNo,
            gstVerified: branch.gstVerified,
            email: branch.email,
            contactPerson: branch.contactPerson,
            mobile: branch.mobile,
            countryId: branch.countryId,
            stateId: branch.stateId,
        })),
    };
}

function mapBankDetails(bankDetails = []) {
    return {
        create: bankDetails.map((bank) => ({
            bankNameId: bank.bankNameId,
            accountNumber: bank.accountNumber,
            ifscCode: bank.ifscCode,
            branchName: bank.branchName,
        })),
    };
}

function mapVendorTypes(vendorTypes = []) {
    return {
        create: vendorTypes.map((type) => ({ typeId: type })),
    };
}

function mapAssociatedBranches(branchIds = []) {
    return {
        create: branchIds.map((branchId) => ({ branchId })),
    };
}

function mapVendorBranchesForUpdate(branches = []) {
    return {
        deleteMany: {},
        ...mapVendorBranches(branches),
    };
}

function mapBankDetailsForUpdate(bankDetails = []) {
    return {
        deleteMany: {},
        ...mapBankDetails(bankDetails),
    };
}

function mapVendorTypesForUpdate(vendorTypes = []) {
    return {
        deleteMany: {},
        ...mapVendorTypes(vendorTypes),
    };
}

function mapAssociatedBranchesForUpdate(branchIds = []) {
    return {
        deleteMany: {},
        ...mapAssociatedBranches(branchIds),
    };
}

function mapVendorDocuments(documents = [], body = {}) {
    const valid = (documents || []).filter((item) => item && (item.documentType || item.docType || item.attachmentUrl));
    if (valid.length === 0) return undefined;
    return {
        create: valid.map((item) => ({
            moduleName: item.moduleName || "Vendor",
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

function mapVendorDocumentsForUpdate(documents = [], body = {}) {
    const mapped = mapVendorDocuments(documents, body);
    return {
        deleteMany: {},
        ...(mapped || {}),
    };
}

module.exports = {
    generateApiKey,
    mapVendorBranches,
    mapBankDetails,
    mapVendorTypes,
    mapAssociatedBranches,
    mapVendorBranchesForUpdate,
    mapBankDetailsForUpdate,
    mapVendorTypesForUpdate,
    mapAssociatedBranchesForUpdate,
    mapVendorDocuments,
    mapVendorDocumentsForUpdate,
};
