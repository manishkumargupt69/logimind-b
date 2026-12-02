const AppError = require('../../../../shared/errors/AppError');
const prisma = require('../../../../shared/prisma/prisma');

async function validateEmployeePayload(body, options = {}) {
    const { excludeId = null, mode = 'throw' } = options;
    const errors = [];

    const clientId = body.clientId ?? body.context?.clientId;
    const companyId = body.companyId ?? body.context?.companyId;

    const countryId = body.countryId;
    const phoneNumber = body.phoneNumber?.trim();

    // Field checks
    if (!body.firstName?.trim())    errors.push('firstName is required');
    if (!body.fullName?.trim())     errors.push('fullName is required');
    if (!phoneNumber)               errors.push('phoneNumber is required');
    if (!body.email?.trim())        errors.push('email is required');
    if (!body.employeeCode?.trim()) errors.push('employeeCode is required');
    if (!body.roleId?.trim())       errors.push('roleId is required');

    if (!errors.length) {
        const [dupCode, dupEmail, dupPhone] = await Promise.all([
            prisma.MST_ADM_Employee.findFirst({
                where: {
                    employeeCode: body.employeeCode,
                    clientId,
                    companyId,
                    ...(excludeId ? { id: { not: excludeId } } : {}),
                    isActive: true  
                },
                select: { id: true }
            }),
            prisma.MST_ADM_Employee.findFirst({
                where: {
                    email: body.email,
                    clientId,
                    companyId,
                    ...(excludeId ? { id: { not: excludeId } } : {}),
                    isActive: true  
                },
                select: { id: true }
            }),
            phoneNumber ? prisma.MST_ADM_Employee.findFirst({
                where: {
                    phoneNumber,
                    ...(countryId ? { countryId } : {}),
                    clientId,
                    companyId,
                    ...(excludeId ? { id: { not: excludeId } } : {}),
                    isActive: true
                },
                select: { id: true }
            }) : null
        ]);

        if (dupCode) errors.push(`Employee code '${body.employeeCode}' already exists`);
        if (dupEmail) errors.push(`Email '${body.email}' already exists`);
        if (dupPhone) errors.push(`Phone number '${phoneNumber}' already exists for this country`);
    }

    if (errors.length && mode === 'throw') {
        throw AppError.badRequest(errors[0]);
    }

    return errors;
}

module.exports = { validateEmployeePayload };