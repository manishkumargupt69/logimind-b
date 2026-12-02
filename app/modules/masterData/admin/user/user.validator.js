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

function validateVendorTeamUser(body, { partial = false } = {}) {
    if (body.userType !== "VENDORTEAM") {
        return;
    }

    if (!partial || body.vendorId !== undefined) {
        ensureNonEmptyString(body.vendorId, "vendorId");
    }

    if (!partial || body.vendorTeamId !== undefined) {
        ensureNonEmptyString(body.vendorTeamId, "vendorTeamId");
    }
}

function validateUserCompanyItems(userCompanies) {
    ensureArray(userCompanies, "userCompany");

    if (!Array.isArray(userCompanies) || !userCompanies.length) {
        throw AppError.badRequest("userCompany must be a non-empty array");
    }

    userCompanies.forEach((userCompanyItem, index) => {
        ensureObject(userCompanyItem, `userCompany[${index}]`);
        ensureNonEmptyString(userCompanyItem.companyId, `userCompany[${index}].companyId`);
        ensureArray(userCompanyItem.userBranch, `userCompany[${index}].userBranch`);
        ensureArray(userCompanyItem.userRole, `userCompany[${index}].userRole`);
        if (userCompanyItem.defaultRoleId !== undefined) {
            ensureNonEmptyString(userCompanyItem.defaultRoleId, `userCompany[${index}].defaultRoleId`);
        }
        if (userCompanyItem.defaultBranchId !== undefined) {
            ensureNonEmptyString(userCompanyItem.defaultBranchId, `userCompany[${index}].defaultBranchId`);
        }
    });
}

function validateAddUserPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.name, "name");
    validateUserCompanyItems(body.userCompany);
    ensureArray(body.userVendor, "userVendor");
    ensureArray(body.userCustomer, "userCustomer");
    validateVendorTeamUser(body);
}

function validateUpdateUserPayload(body) {
    ensureObject(body, "request body");

    if (body.name !== undefined) {
        ensureNonEmptyString(body.name, "name");
    }

    if (body.fcmToken !== undefined && body.fcmToken !== null) {
        ensureNonEmptyString(body.fcmToken, "fcmToken");
    }

    if (body.userCompany !== undefined) {
        validateUserCompanyItems(body.userCompany);
    }

    ensureArray(body.userVendor, "userVendor");
    ensureArray(body.userCustomer, "userCustomer");
    validateVendorTeamUser(body, { partial: true });
}

function validateResetMpinPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.oldMpin, "oldMpin");
    ensureNonEmptyString(body.newMpin, "newMpin");
}

function validateSetMpinPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.mobile, "mobile");
    ensureNonEmptyString(body.mpin, "mpin");
}

function validateResetPasswordPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.oldPassword, "oldPassword");
    ensureNonEmptyString(body.newPassword, "newPassword");
}

function validateUserActiveStatusPayload(body) {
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
    validateAddUserPayload,
    validateSetMpinPayload,
    validateUpdateUserPayload,
    validateResetPasswordPayload,
    validateResetMpinPayload,
    validateUserActiveStatusPayload,
};
