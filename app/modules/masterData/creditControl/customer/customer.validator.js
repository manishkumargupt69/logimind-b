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

function validateContactItems(contactItems) {
    ensureArray(contactItems, "contacts");
    if (!Array.isArray(contactItems)) {
        return;
    }

    contactItems.forEach((contactItem, index) => {
        ensureObject(contactItem, `contacts[${index}]`);
        if (contactItem.name !== undefined) {
            ensureNonEmptyString(contactItem.name, `contacts[${index}].name`);
        }
    });
}

function validateAddCustomerPayload(body) {
    ensureObject(body, "request body");
    ensureNonEmptyString(body.name, "name");
    ensureNonEmptyString(body.address1, "address1");
    ensureNonEmptyString(body.website, "website");

    validateContactItems(body.contacts);
}

function validateUpdateCustomerPayload(body) {
    ensureObject(body, "request body");
    if (body.name !== undefined) {
        ensureNonEmptyString(body.name, "name");
    }
    if (body.address1 !== undefined) {
        ensureNonEmptyString(body.address1, "address1");
    }
    if (body.website !== undefined) {
        ensureNonEmptyString(body.website, "website");
    }

    validateContactItems(body.contacts);
}

module.exports = {
    validateAddCustomerPayload,
    validateUpdateCustomerPayload,
};

