function mapUserCompany(userCompany = [], roleCollector = null) {
    return {
        create: userCompany.map((company) => {
            if (Array.isArray(company.userRole) && roleCollector) {
                roleCollector.push(...company.userRole);
            }

            return {
                companyId: company.companyId,
                defaultRoleId: company.defaultRoleId || null,
                defaultRoleName: company.defaultRoleName || null,
                defaultBranchId: company.defaultBranchId || null,
                defaultBranchName: company.defaultBranchName || null,
                userBranch: {
                    create: (company.userBranch || []).map((branchId) => ({
                        branchId,
                    })),
                },
                userRole: {
                    create: (company.userRole || []).map((roleId) => ({
                        roleId,
                    })),
                },
            };
        }),
    };
}

function mapUserVendor(userVendor = []) {
    return {
        create: userVendor.map((vendorId) => ({ vendorId })),
    };
}

function mapUserCustomer(userCustomer = []) {
    return {
        create: userCustomer.map((customerId) => ({ customerId })),
    };
}

function mapUserCompanyForUpdate(userCompany = [], roleCollector = null) {
    if (Array.isArray(userCompany) && userCompany.length > 0) {
        return {
            deleteMany: {},
            ...mapUserCompany(userCompany, roleCollector),
        };
    }

    return { deleteMany: {} };
}

function mapUserVendorForUpdate(userVendor = []) {
    if (Array.isArray(userVendor) && userVendor.length > 0) {
        return {
            deleteMany: {},
            ...mapUserVendor(userVendor),
        };
    }

    return { deleteMany: {} };
}

function mapUserCustomerForUpdate(userCustomer = []) {
    if (Array.isArray(userCustomer) && userCustomer.length > 0) {
        return {
            deleteMany: {},
            ...mapUserCustomer(userCustomer),
        };
    }

    return { deleteMany: {} };
}

module.exports = {
    mapUserCompany,
    mapUserVendor,
    mapUserCustomer,
    mapUserCompanyForUpdate,
    mapUserVendorForUpdate,
    mapUserCustomerForUpdate,
};
