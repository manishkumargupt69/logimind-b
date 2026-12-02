const storeService = {};
const prisma = require("../../../../shared/prisma/prisma");

storeService.getAllStore = async (query) => {
    try {
        let { page = 1, limit = 10, include: queryInclude = {} } = query;
        page = Number(page);
        limit = Number(limit);
        const offset = (page - 1) * limit;

        const totalStores = await prisma.MST_INV_Store.count();

        const include = {};

        if (queryInclude.location) {
            include.location = {
                select: { id: true, branchName: true, branchCode: true },
            };
        }

        if (queryInclude.contactPerson) {
            include.contactPerson = {
                select: { 
                    id: true, 
                    name: true, 
                    employeeCode: true 
                },
            };
        }

        if (queryInclude.status) {
            include.status = {
                select: { id: true, codeValue: true },
            };
        }

        const stores = await prisma.MST_INV_Store.findMany({
            skip: offset,
            take: limit,
            include,
        });

        return {
            message: "All Store",
            data: {
                data: stores,
                totalPages: Math.ceil(totalStores / limit),
                currentPage: page,
            },
        };
    } catch (err) {
        throw err;
    }
};

module.exports = storeService;