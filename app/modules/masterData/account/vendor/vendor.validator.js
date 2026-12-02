const AppError = require('../../../../shared/errors/AppError');

function ensureObject(value, fieldName) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an object`);
    }
}

function ensureNonEmptyString(value, fieldName) {
    if (typeof value !== "string" || !value.trim()) {
        throw AppError.badRequest(`${fieldName} is required`);
    }
}

function ensureArray(value, fieldName) {
    if (value !== undefined && !Array.isArray(value)) {
        throw AppError.badRequest(`${fieldName} must be an array`);
    }
}

function ensureStringArray(value, fieldName) {
    ensureArray(value, fieldName);
    if (!Array.isArray(value)) {
        return;
    }

    value.forEach((item, index) => {
        ensureNonEmptyString(item, `${fieldName}[${index}]`);
    });
}

function ensureAssociatedBranchArray(value, fieldName) {
    ensureArray(value, fieldName);
    if (!Array.isArray(value)) {
        return;
    }

    value.forEach((item, index) => {
        if (typeof item === "string") {
            ensureNonEmptyString(item, `${fieldName}[${index}]`);
            return;
        }

        ensureObject(item, `${fieldName}[${index}]`);

        if (item.branchId !== undefined) {
            ensureNonEmptyString(item.branchId, `${fieldName}[${index}].branchId`);
            return;
        }

        if (item.id !== undefined) {
            ensureNonEmptyString(item.id, `${fieldName}[${index}].id`);
            return;
        }

        throw AppError.badRequest(`${fieldName}[${index}] must contain id or branchId`);
    });
}

function validateBranchItems(branchItems) {
    ensureArray(branchItems, "vendorBranches");
    if (!Array.isArray(branchItems)) {
        return;
    }

    branchItems.forEach((branchItem, index) => {
        ensureObject(branchItem, `vendorBranches[${index}]`);
        if (branchItem.branchName !== undefined) {
            ensureNonEmptyString(branchItem.branchName, `vendorBranches[${index}].branchName`);
        }
    });
}

function validateBankDetails(bankDetails) {
    ensureArray(bankDetails, "bankDetails");
    if (!Array.isArray(bankDetails)) {
        return;
    }

    bankDetails.forEach((bankDetail, index) => {
        ensureObject(bankDetail, `bankDetails[${index}]`);
        if (bankDetail.accountNumber !== undefined) {
            ensureNonEmptyString(bankDetail.accountNumber, `bankDetails[${index}].accountNumber`);
        }
    });
}

function validateAddVendorPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.name, "name");
    ensureNonEmptyString(body.contactPerson, "contactPerson");
    ensureNonEmptyString(body.email, "email");
    ensureNonEmptyString(body.mobile, "mobile");

    ensureAssociatedBranchArray(body.associatedBranch, "associatedBranch");
    ensureAssociatedBranchArray(body.associatedBranches, "associatedBranches");
    validateBranchItems(body.vendorBranches);
    validateBankDetails(body.bankDetails);
}

function validateUpdateVendorPayload(body) {
    ensureObject(body, "request body");
    if (body.name !== undefined) {
        ensureNonEmptyString(body.name, "name");
    }
    if (body.contactPerson !== undefined) {
        ensureNonEmptyString(body.contactPerson, "contactPerson");
    }

    ensureAssociatedBranchArray(body.associatedBranch, "associatedBranch");
    ensureAssociatedBranchArray(body.associatedBranches, "associatedBranches");
    validateBranchItems(body.vendorBranches);
    validateBankDetails(body.bankDetails);
}

function validateVendorActiveStatusPayload(body) {
    ensureObject(body, "request body");

    if (typeof body.isActive !== "boolean") {
        throw AppError.badRequest("isActive must be a boolean");
    }

    if (body.reason !== undefined && body.reason !== null && typeof body.reason !== "string") {
        throw AppError.badRequest("reason must be a string");
    }

    if (body.remark !== undefined && body.remark !== null && typeof body.remark !== "string") {
        throw AppError.badRequest("remark must be a string");
    }
}

module.exports = {
    validateAddVendorPayload,
    validateUpdateVendorPayload,
    validateVendorActiveStatusPayload,
};

