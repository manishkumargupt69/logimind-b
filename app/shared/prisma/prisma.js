const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient().$extends({
    query: {
        $allModels: {
            async $allOperations({ model, operation, args, query }) {
                const start = Date.now();
                const result = await query(args);
                const end = Date.now();

                if (end - start > 100) {
                    console.warn(`[PRISMA:SLOW] ${model}.${operation} ${end - start}ms`);
                }

                return result;
            }
        }
    }
});

module.exports = prisma;
