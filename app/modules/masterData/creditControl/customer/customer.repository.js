const prisma = require("../../../../shared/prisma/prisma");

function findCustomerByName(txOrPrisma, clientId, name, companyId) {
    return txOrPrisma.MST_CC_Customer.findFirst({
        where: {
            clientId,
            name,
            companyId,
        },
    });
}

function createCustomer(txOrPrisma, data) {
    return txOrPrisma.MST_CC_Customer.create({ data });
}

function findCustomerById(txOrPrisma, id) {
    return txOrPrisma.MST_CC_Customer.findUnique({
        where: { id },
    });
}

function updateCustomer(txOrPrisma, id, data) {
    return txOrPrisma.MST_CC_Customer.update({
        where: { id },
        data,
    });
}

module.exports = {
    findCustomerByName,
    createCustomer,
    findCustomerById,
    updateCustomer,
};
