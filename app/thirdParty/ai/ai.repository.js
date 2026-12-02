const prisma = require("../../shared/prisma/prisma");
const { Prisma } = require("@prisma/client");
const logger = require("../../shared/logging/winstonLogger")('[AIRepository]');

const buildFolderEmbeddingWhereSql = (where = {}) => {
    const clauses = [];

    if (where.clientId !== undefined && where.clientId !== null && typeof where.clientId !== 'object') {
        clauses.push(Prisma.sql`"clientId" = ${where.clientId}`);
    }

    ['folderName', 'bucketName', 'source', 'group', 'employeeCode', 'pHash'].forEach((field) => {
        const value = where[field];
        if (value !== undefined && value !== null && typeof value !== 'object' && String(value).trim() !== '') {
            clauses.push(Prisma.sql`${Prisma.raw(`"${field}"`)} = ${value}`);
        }
    });

    if (where.uploadDate?.gte) {
        clauses.push(Prisma.sql`"uploadDate" >= ${where.uploadDate.gte}`);
    }

    if (where.uploadDate?.lte) {
        clauses.push(Prisma.sql`"uploadDate" <= ${where.uploadDate.lte}`);
    }

    return clauses.length
        ? Prisma.sql`WHERE ${Prisma.join(clauses, Prisma.sql` AND `)}`
        : Prisma.empty;
};

const toCountNumber = (value) => Number(value || 0);

let duplicateSummarySchemaCapabilitiesCache = null;

const getDuplicateSummarySchemaCapabilities = async () => {
    if (duplicateSummarySchemaCapabilitiesCache) {
        return duplicateSummarySchemaCapabilitiesCache;
    }

    const rows = await prisma.$queryRaw`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN ('OPS_Folder_Embedding', 'OPS_User_Folder_Duplicate_Summary')
          AND column_name = 'employeeName'
    `;

    const embeddingHasEmployeeName = rows.some(
        (item) => item.table_name === 'OPS_Folder_Embedding' && item.column_name === 'employeeName'
    );
    const summaryHasEmployeeName = rows.some(
        (item) => item.table_name === 'OPS_User_Folder_Duplicate_Summary' && item.column_name === 'employeeName'
    );

    duplicateSummarySchemaCapabilitiesCache = {
        embeddingHasEmployeeName,
        summaryHasEmployeeName,
    };

    return duplicateSummarySchemaCapabilitiesCache;
};

const DETAIL_SEARCHABLE_FIELDS = new Set([
    'folderName',
    'bucketName',
    'imageName',
    'pHash',
    'source',
    'documentType',
    'documentNumber',
    'employeeCode',
    'employeeName',
    'category',
    'approvedById',
    'approvedBy',
]);

const buildStringSearchCondition = (field, value) => ({
    [field]: { contains: String(value).trim(), mode: 'insensitive' },
});

const buildUserFolderDuplicateDetailSnapshotWhere = (where = {}, search = {}) => {
    const query = {};

    if (where.clientId !== undefined && where.clientId !== null && typeof where.clientId !== 'object') {
        query.clientId = where.clientId;
    }

    ['folderName', 'bucketName', 'source', 'employeeCode', 'pHash'].forEach((field) => {
        const value = where[field];
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            query[field] = value;
            return;
        }

        if (value !== undefined && value !== null && String(value).trim() !== '') {
            query[field] = String(value).trim();
        }
    });

    if (where.group !== undefined && where.group !== null) {
        query.group = where.group;
    }

    if (where.uploadDate?.gte || where.uploadDate?.lte) {
        query.uploadDate = {};
        if (where.uploadDate?.gte) query.uploadDate.gte = where.uploadDate.gte;
        if (where.uploadDate?.lte) query.uploadDate.lte = where.uploadDate.lte;
    }

    const searchEntries = Object.entries(search || {})
        .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '');

    if (searchEntries.length) {
        const orConditions = [];

        searchEntries.forEach(([field, value]) => {
            if (field === 'name') {
                [
                    'imageName',
                    'folderName',
                    'bucketName',
                    'employeeName',
                    'employeeCode',
                    'documentNumber',
                    'pHash',
                ].forEach((nameField) => orConditions.push(buildStringSearchCondition(nameField, value)));
                return;
            }

            if (DETAIL_SEARCHABLE_FIELDS.has(field)) {
                orConditions.push(buildStringSearchCondition(field, value));
            }
        });

        if (orConditions.length) {
            query.OR = orConditions;
        }
    }

    return query;
};

async function saveApiLog(data) {
    try {
        await prisma.$transaction(async (tx) => {
            await tx.SU_AI_ApiLog.create({
                data: {
                    clientId: data.clientId || null,
                    apiName: data.apiName,
                    apiKey: data.apiKey || null,
                    contextType: data.contextType || null,
                    requestBody: data.requestBody,
                    responseBody: data.responseBody || null,
                    AIJobId: data.AIJobId || null,
                    output: data.output || null,
                    status: data.status,
                    errorMessage: data.errorMessage || null,
                    companyId: data.companyId || null,
                    userId: data.userId || null,
                    userName: data.userName || null,
                    userRole: data.userRole || null,
                },
            });
        });
    } catch (error) {
        logger.error(`Failed to save API log: ${error.message}`);
    }
}

async function updateApiLogByAiJobId(data) {
    try {
        return await prisma.SU_AI_ApiLog.updateMany({
            where: {
                AIJobId: data.AIJobId,
                ...(data.clientId !== undefined && data.clientId !== null ? { clientId: data.clientId } : {}),
            },
            data: {
                responseBody: data.responseBody || null,
                output: data.output || null,
                status: data.status,
                errorMessage: data.errorMessage || null,
            },
        });
    } catch (error) {
        logger.error(`Failed to update API log by AIJobId: ${error.message}`);
        throw error;
    }
}

async function findApiLogByAiJobId({ AIJobId, clientId = null }) {
    try {
        return await prisma.SU_AI_ApiLog.findFirst({
            where: {
                AIJobId,
                ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
            },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                clientId: true,
                apiName: true,
                status: true,
                AIJobId: true,
                createdAt: true,
            },
        });
    } catch (error) {
        logger.error(`Failed to fetch API log by AIJobId: ${error.message}`);
        throw error;
    }
}

async function findFolderEmbeddingByHash(clientId, pHash) {
    try {
        return await prisma.OPS_Folder_Embedding.findFirst({
            where: {
                clientId,
                pHash,
            },
            select: {
                id: true,
                clientId: true,
                folderName: true,
                bucketName: true,
                imageName: true,
                pHash: true,
                source: true,
                createdAt: true,
            },
        });
    } catch (error) {
        logger.error(`Failed to fetch folder embedding by hash: ${error.message}`);
        throw error;
    }
}

async function createFolderEmbedding(data) {
    try {
        return await prisma.OPS_Folder_Embedding.create({
            data: {
                clientId: data.clientId,
                folderName: data.folderName,
                bucketName: data.bucketName,
                imageName: data.imageName,
                pHash: data.pHash,
                source: data.source,
            },
            select: {
                id: true,
                clientId: true,
                folderName: true,
                bucketName: true,
                imageName: true,
                pHash: true,
                source: true,
                createdAt: true,
            },
        });
    } catch (error) {
        logger.error(`Failed to create folder embedding: ${error.message}`);
        throw error;
    }
}

async function findFolderEmbeddingsByHashes(clientId, pHashes = []) {
    try {
        if (!Array.isArray(pHashes) || pHashes.length === 0) {
            return [];
        }

        return await prisma.OPS_Folder_Embedding.findMany({
            where: {
                clientId,
                pHash: { in: pHashes },
            },
            select: {
                id: true,
                clientId: true,
                folderName: true,
                bucketName: true,
                imageName: true,
                pHash: true,
                source: true,
                createdAt: true,
            },
        });
    } catch (error) {
        logger.error(`Failed to fetch folder embeddings by hashes: ${error.message}`);
        throw error;
    }
}

async function createManyFolderEmbeddings(data = []) {
    try {
        if (!Array.isArray(data) || data.length === 0) {
            return { count: 0 };
        }

        return await prisma.OPS_Folder_Embedding.createMany({
            data: data.map((item) => ({
                clientId: item.clientId,
                folderName: item.folderName,
                bucketName: item.bucketName,
                imageName: item.imageName,
                pHash: item.pHash,
                source: item.source,
            })),
            skipDuplicates: true,
        });
    } catch (error) {
        logger.error(`Failed to create many folder embeddings: ${error.message}`);
        throw error;
    }
}

async function bulkUpdateFolderImageMetadata(clientId, folderName, records = []) {
    if (!records.length) return [];

    const CHUNK_SIZE = 500;
    const results = [];

    for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);

        const chunkResults = await prisma.$transaction(
            chunk.map((item) => prisma.OPS_Folder_Embedding.updateMany({
                where: {
                    clientId,
                    folderName,
                    imageName: item.imageName,
                    ...(item.bucketName ? { bucketName: item.bucketName } : {}),
                },
                data: item.data,
            }))
        );

        results.push(...chunkResults);

        // Thoda breathing room do DB ko
        await new Promise(resolve => setTimeout(resolve, 100));
    }

    return results;
}

async function getFolderDuplicateSummary(where) {
    try {
        const whereSql = buildFolderEmbeddingWhereSql(where);
        const rows = await prisma.$queryRaw`
            WITH filtered AS (
                SELECT "folderName", "pHash"
                FROM "public"."OPS_Folder_Embedding"
                ${whereSql}
            ),
            duplicate_hashes AS (
                SELECT "pHash"
                FROM filtered
                WHERE "pHash" <> ''
                GROUP BY "pHash"
                HAVING COUNT(*) > 1
            ),
            total_by_folder AS (
                SELECT "folderName", COUNT(*) AS "totalImages"
                FROM filtered
                GROUP BY "folderName"
            ),
            duplicate_by_folder AS (
                SELECT f."folderName", COUNT(*) AS "duplicateCount"
                FROM filtered f
                INNER JOIN duplicate_hashes d ON d."pHash" = f."pHash"
                GROUP BY f."folderName"
            )
            SELECT
                d."folderName",
                d."duplicateCount",
                COALESCE(t."totalImages", 0) AS "totalImages"
            FROM duplicate_by_folder d
            LEFT JOIN total_by_folder t ON t."folderName" = d."folderName"
            ORDER BY d."duplicateCount" DESC
        `;

        return rows.map((item) => ({
            folderName: item.folderName,
            duplicateCount: toCountNumber(item.duplicateCount),
            totalImages: toCountNumber(item.totalImages),
        }));
    } catch (error) {
        logger.error(`Failed to fetch folder duplicate summary: ${error.message}`);
        throw error;
    }
}

async function getUserFolderDuplicateSummary(where) {
    try {
        const capabilities = await getDuplicateSummarySchemaCapabilities();
        const whereSql = buildFolderEmbeddingWhereSql(where);
        const employeeNameSelectInFiltered = capabilities.embeddingHasEmployeeName
            ? Prisma.sql`"employeeName",`
            : Prisma.sql`NULL::text AS "employeeName",`;
        const employeeNameAggregate = capabilities.embeddingHasEmployeeName
            ? Prisma.sql`MAX(NULLIF(TRIM(COALESCE("employeeName", '')), '')) AS "employeeName",`
            : Prisma.sql`NULL::text AS "employeeName",`;

        const rows = await prisma.$queryRaw`
            WITH filtered AS (
                SELECT "clientId", "employeeCode", ${employeeNameSelectInFiltered} "folderName", "pHash"
                FROM "public"."OPS_Folder_Embedding"
                ${whereSql}
            ),
            hash_sets AS (
                SELECT
                    "clientId",
                    "employeeCode",
                    MAX("employeeName") AS "employeeName",
                    "folderName",
                    "pHash",
                    COUNT(*) AS "hashCount"
                FROM filtered
                WHERE "pHash" <> ''
                GROUP BY "clientId", "employeeCode", "folderName", "pHash"
                HAVING COUNT(*) > 1
            ),
            total_by_user_folder AS (
                SELECT "clientId", "employeeCode", "folderName", COUNT(*) AS "totalImages"
                FROM filtered
                GROUP BY "clientId", "employeeCode", "folderName"
            ),
            duplicate_by_user_folder AS (
                SELECT
                    "clientId",
                    "employeeCode",
                    ${employeeNameAggregate}
                    "folderName",
                    SUM("hashCount") AS "duplicateCount",
                    COUNT(*) AS "countOfSets",
                    MAX("hashCount") AS "maxDuplicate",
                    MIN("hashCount") AS "minDuplicate",
                    ROUND(AVG("hashCount")) AS "avgDuplicate"
                FROM hash_sets
                GROUP BY "clientId", "employeeCode", "folderName"
            )
            SELECT
                d."clientId",
                d."employeeCode",
                d."employeeName",
                d."folderName",
                d."duplicateCount",
                d."countOfSets",
                d."maxDuplicate",
                d."minDuplicate",
                d."avgDuplicate",
                COALESCE(t."totalImages", 0) AS "totalImages"
            FROM duplicate_by_user_folder d
            LEFT JOIN total_by_user_folder t
                ON t."clientId" = d."clientId"
                AND t."folderName" = d."folderName"
                AND (t."employeeCode" = d."employeeCode" OR (t."employeeCode" IS NULL AND d."employeeCode" IS NULL))
            ORDER BY d."duplicateCount" DESC
        `;

        return rows.map((item) => ({
            clientId: Number(item.clientId),
            employeeCode: item.employeeCode,
            employeeName: item.employeeName || null,
            folderName: item.folderName,
            duplicateCount: toCountNumber(item.duplicateCount),
            totalImages: toCountNumber(item.totalImages),
            countOfSets: toCountNumber(item.countOfSets),
            maxDuplicate: toCountNumber(item.maxDuplicate),
            minDuplicate: toCountNumber(item.minDuplicate),
            avgDuplicate: toCountNumber(item.avgDuplicate),
        }));
    } catch (error) {
        logger.error(`Failed to fetch user folder duplicate summary: ${error.message}`);
        throw error;
    }
}

async function replaceUserFolderDuplicateSummarySnapshot(rows = [], snapshotDate = new Date()) {
    try {
        const capabilities = await getDuplicateSummarySchemaCapabilities();
        const normalizedRows = (Array.isArray(rows) ? rows : [])
            .filter((item) => item && item.clientId !== undefined && item.clientId !== null && item.folderName)
            .map((item) => ({
                clientId: Number(item.clientId),
                companyId: item.companyId || null,
                employeeCode: item.employeeCode || null,
                ...(capabilities.summaryHasEmployeeName ? { employeeName: item.employeeName || null } : {}),
                folderName: String(item.folderName),
                duplicateCount: toCountNumber(item.duplicateCount),
                totalImages: toCountNumber(item.totalImages),
                countOfSets: toCountNumber(item.countOfSets),
                maxDuplicate: toCountNumber(item.maxDuplicate),
                minDuplicate: toCountNumber(item.minDuplicate),
                avgDuplicate: toCountNumber(item.avgDuplicate),
                snapshotDate,
            }));

        await prisma.OPS_User_Folder_Duplicate_Summary.deleteMany({});

        if (!normalizedRows.length) {
            return { insertedCount: 0 };
        }

        const chunkSize = 1000;
        let insertedCount = 0;

        for (let i = 0; i < normalizedRows.length; i += chunkSize) {
            const chunk = normalizedRows.slice(i, i + chunkSize);
            const result = await prisma.OPS_User_Folder_Duplicate_Summary.createMany({ data: chunk });
            insertedCount += result.count || 0;
        }

        return { insertedCount };
    } catch (error) {
        logger.error(`Failed to replace user folder duplicate summary snapshot: ${error.message}`);
        throw error;
    }
}

async function getUserFolderDuplicateSummarySnapshot(where) {
    try {
        const capabilities = await getDuplicateSummarySchemaCapabilities();
        const clauses = [];

        if (where.clientId !== undefined && where.clientId !== null && typeof where.clientId !== 'object') {
            clauses.push(Prisma.sql`"clientId" = ${where.clientId}`);
        }

        if (where.employeeCode !== undefined && where.employeeCode !== null && String(where.employeeCode).trim() !== '') {
            clauses.push(Prisma.sql`"employeeCode" = ${String(where.employeeCode).trim()}`);
        }

        if (where.folderName !== undefined && where.folderName !== null && String(where.folderName).trim() !== '') {
            clauses.push(Prisma.sql`"folderName" = ${String(where.folderName).trim()}`);
        }

        const whereSql = clauses.length
            ? Prisma.sql`WHERE ${Prisma.join(clauses, Prisma.sql` AND `)}`
            : Prisma.empty;

        const employeeNameSelectFromSummary = capabilities.summaryHasEmployeeName
            ? Prisma.sql`"employeeName",`
            : Prisma.sql`NULL::text AS "employeeName",`;

        const rows = await prisma.$queryRaw`
            SELECT
                "employeeCode",
                ${employeeNameSelectFromSummary}
                "folderName",
                "duplicateCount",
                "totalImages",
                "countOfSets",
                "maxDuplicate",
                "minDuplicate",
                "avgDuplicate"
            FROM "public"."OPS_User_Folder_Duplicate_Summary"
            ${whereSql}
            ORDER BY "duplicateCount" DESC, "folderName" ASC, "employeeCode" ASC
        `;

        return rows.map((item) => ({
            employeeCode: item.employeeCode || null,
            employeeName: item.employeeName || null,
            folderName: item.folderName,
            duplicateCount: toCountNumber(item.duplicateCount),
            totalImages: toCountNumber(item.totalImages),
            countOfSets: toCountNumber(item.countOfSets),
            maxDuplicate: toCountNumber(item.maxDuplicate),
            minDuplicate: toCountNumber(item.minDuplicate),
            avgDuplicate: toCountNumber(item.avgDuplicate),
        }));
    } catch (error) {
        logger.error(`Failed to fetch user folder duplicate summary snapshot: ${error.message}`);
        throw error;
    }
}

async function getFolderDuplicateSummarySnapshot(where) {
    try {
        const query = {};

        if (where.clientId !== undefined && where.clientId !== null && typeof where.clientId !== 'object') {
            query.clientId = where.clientId;
        }

        if (where.employeeCode !== undefined && where.employeeCode !== null && String(where.employeeCode).trim() !== '') {
            query.employeeCode = String(where.employeeCode).trim();
        }

        if (where.folderName !== undefined && where.folderName !== null && String(where.folderName).trim() !== '') {
            query.folderName = String(where.folderName).trim();
        }

        const rows = await prisma.OPS_User_Folder_Duplicate_Summary.findMany({
            where: query,
            select: {
                folderName: true,
                duplicateCount: true,
                totalImages: true,
            },
        });

        const folderMap = new Map();

        rows.forEach((item) => {
            const folderName = item.folderName;
            if (!folderMap.has(folderName)) {
                folderMap.set(folderName, {
                    folderName,
                    duplicateCount: 0,
                    totalImages: 0,
                });
            }

            const entry = folderMap.get(folderName);
            entry.duplicateCount += toCountNumber(item.duplicateCount);
            entry.totalImages += toCountNumber(item.totalImages);
        });

        return Array.from(folderMap.values()).sort((left, right) => right.duplicateCount - left.duplicateCount);
    } catch (error) {
        logger.error(`Failed to fetch folder duplicate summary snapshot: ${error.message}`);
        throw error;
    }
}

async function findFolderEmbeddings(where, skip = 0, take = 25, options = {}) {
    try {
        const orderBy = Array.isArray(options.orderBy) && options.orderBy.length
            ? options.orderBy
            : [
                { folderName: 'asc' },
                { employeeCode: 'asc' },
                { pHash: 'asc' },
                { uploadDate: 'asc' },
                { createdAt: 'asc' },
            ];

        return await prisma.OPS_Folder_Embedding.findMany({
            where: buildUserFolderDuplicateDetailSnapshotWhere(where, options.search),
            orderBy,
            skip,
            take,
            select: {
                id: true,
                clientId: true,
                folderName: true,
                bucketName: true,
                imageName: true,
                pHash: true,
                source: true,
                createdAt: true,
                uploadDate: true,
                documentType: true,
                documentNumber: true,
                employeeCode: true,
                employeeName: true,
                category: true,
                approvedById: true,
                approvedBy: true,
                approvedAt: true,
                latitude: true,
                longitude: true,
                group: true,
                groupCount: true,
            },
        });
    } catch (error) {
        logger.error(`Failed to fetch folder embeddings: ${error.message}`);
        throw error;
    }
}

async function countFolderEmbeddings(where, options = {}) {
    try {
        return await prisma.OPS_Folder_Embedding.count({
            where: buildUserFolderDuplicateDetailSnapshotWhere(where, options.search),
        });
    } catch (error) {
        logger.error(`Failed to count folder embeddings: ${error.message}`);
        throw error;
    }
}

async function findUsersForFolderEmbeddingDisplay({ clientId, userIds = [] }) {
    try {
        const normalizedUserIds = Array.from(new Set(userIds.filter(Boolean)));
        if (!normalizedUserIds.length) return [];

        return await prisma.MST_ADM_User.findMany({
            where: {
                ...(clientId !== undefined && clientId !== null ? { clientId } : {}),
                OR: [
                    { userId: { in: normalizedUserIds } },
                    { code: { in: normalizedUserIds } },
                    {
                        employee: {
                            is: {
                                employeeCode: { in: normalizedUserIds },
                            },
                        },
                    },
                ],
            },
            select: {
                id: true,
                name: true,
                userId: true,
                code: true,
                employee: {
                    select: {
                        employeeCode: true,
                        fullName: true,
                    },
                },
            },
        });
    } catch (error) {
        logger.error(`Failed to fetch users for folder embedding display: ${error.message}`);
        throw error;
    }
}

async function findActiveAssignmentByApiAccess({ clientId, handlerKey = null, routePaths = [] }) {
    try {
        const normalizedRoutePaths = Array.from(new Set(
            (Array.isArray(routePaths) ? routePaths : [])
                .map((item) => String(item || '').trim())
                .filter(Boolean)
        ));

        const apiFilters = [{ isActive: true }];
        const orFilters = [];

        if (handlerKey) {
            orFilters.push({ handlerKey });
        }

        if (normalizedRoutePaths.length) {
            orFilters.push({ path: { in: normalizedRoutePaths } });
            orFilters.push({ fullUrl: { in: normalizedRoutePaths } });
        }

        if (orFilters.length) {
            apiFilters.push({ OR: orFilters });
        }

        return await prisma.TRN_Client_API_Assignment.findFirst({
            where: {
                clientId,
                status: 'ACTIVE',
                api: {
                    AND: apiFilters,
                },
            },
            include: {
                api: {
                    select: {
                        id: true,
                        apiCode: true,
                        apiName: true,
                        path: true,
                        fullUrl: true,
                        handlerKey: true,
                        apiType: true,
                        providerType: true,
                    },
                },
            },
        });
    } catch (error) {
        logger.error(`Failed to fetch active AI API assignment: ${error.message}`);
        throw error;
    }
}

async function updateVoiceCallLogFeedback({ callNumber, clientId, feedback }) {
    try {
        return await prisma.VoiceData_CallLog.updateMany({
            where: { callNumber, clientId },
            data: { feedback },
        });
    } catch (error) {
        logger.error(`Failed to update voice call log feedback: ${error.message}`);
        throw error;
    }
}

async function findVoiceCallLogByCallNumber({ callNumber, callVlogNumber, clientId }) {
    const orConditions = [];
    if (callNumber) orConditions.push({ callNumber });
    if (callVlogNumber) orConditions.push({ callVlogNumber });

    if (!orConditions.length) return null;

    return prisma.VoiceData_CallLog.findFirst({
        where: {
            clientId,
            OR: orConditions,
        },
        include: {
            agentAudits: {
                orderBy: { createdAt: 'desc' },
                take: 1,
            },
        },
    });
}

async function updateVoiceDataCallLogWithAudit(id, normalizedRecord, existingAuditId, weekStartDate, weekEndDate) {
    return prisma.$transaction(async (tx) => {
        const updatedCall = await tx.VoiceData_CallLog.update({
            where: { id },
            data: normalizedRecord,
        });

        let audit;
        if (existingAuditId) {
            audit = await tx.AI_Agent_Audit.update({
                where: { id: existingAuditId },
                data: {
                    agentLoginId: normalizedRecord.callAgentLoginId || null,
                    agentName: normalizedRecord.callAgentName || null,
                    rating: normalizedRecord.rating || null,
                },
            });
        } else {
            audit = await tx.AI_Agent_Audit.create({
                data: {
                    agentId: id,
                    agentLoginId: normalizedRecord.callAgentLoginId || null,
                    agentName: normalizedRecord.callAgentName || null,
                    rating: normalizedRecord.rating || null,
                    weekStartDate,
                    weekEndDate,
                },
            });
        }

        return {
            ...updatedCall,
            agentAudits: [audit],
        };
    });
}

async function createVoiceDataCallLogWithAudit(normalizedRecord, weekStartDate, weekEndDate) {
    return prisma.VoiceData_CallLog.create({
        data: {
            ...normalizedRecord,
            agentAudits: {
                create: {
                    agentLoginId: normalizedRecord.callAgentLoginId || null,
                    agentName: normalizedRecord.callAgentName || null,
                    rating: normalizedRecord.rating || null,
                    weekStartDate,
                    weekEndDate,
                },
            },
        },
        include: { agentAudits: true },
    });
};

async function getAuditRatingsForAgentLastWeek({ agentLoginId, fromDate, toDate }) {
    return prisma.AI_Agent_Audit.findMany({
        where: {
            agentLoginId,
            createdAt: { gte: fromDate},
            rating: { not: null },
        },
        select: { rating: true },
    });
};

async function updateAuditAvgRating({ auditId, avgRating }) {
    return prisma.AI_Agent_Audit.update({
        where: { id: auditId },
        data: { avgRating },
    });
};

const searchAgentAudit = async (where, skip, take, sortBy = 'createdAt', sortOrder = 'desc') => {
    // 1. Get the latest audit ID and fields for each unique agentLoginId
    const latestAudits = await prisma.AI_Agent_Audit.findMany({
        where,
        distinct: ['agentLoginId'],
        orderBy: [
            { agentLoginId: 'asc' },
            { createdAt: 'desc' },
        ],
        select: {
            id: true,
            createdAt: true,
            agentName: true,
            agentLoginId: true,
            rating: true,
            avgRating: true,
            weekStartDate: true,
            weekEndDate: true,
        },
    });

    const totalRecords = latestAudits.length;
    if (totalRecords === 0) {
        return { records: [], totalRecords: 0 };
    }

    const dir = String(sortOrder).toLowerCase() === 'asc' ? 1 : -1;
    latestAudits.sort((a, b) => {
        let valA = a[sortBy];
        let valB = b[sortBy];

        if (sortBy === 'createdAt' || sortBy === 'weekStartDate' || sortBy === 'weekEndDate') {
            const timeA = valA ? new Date(valA).getTime() : 0;
            const timeB = valB ? new Date(valB).getTime() : 0;
            return (timeA - timeB) * dir;
        }

        if (sortBy === 'avgRating' || sortBy === 'rating') {
            const numA = valA != null && !isNaN(Number(valA)) ? Number(valA) : -Infinity;
            const numB = valB != null && !isNaN(Number(valB)) ? Number(valB) : -Infinity;
            return (numA - numB) * dir;
        }

        if (valA == null && valB == null) return 0;
        if (valA == null) return 1;
        if (valB == null) return -1;

        if (typeof valA === 'string' && typeof valB === 'string') {
            return valA.localeCompare(valB) * dir;
        }

        return (valA < valB ? -1 : 1) * dir;
    });

    // Slice for pagination
    const pageIds = latestAudits.slice(skip, skip + take).map((a) => a.id);
    if (pageIds.length === 0) {
        return { records: [], totalRecords };
    }

    const records = await prisma.AI_Agent_Audit.findMany({
        where: {
            id: { in: pageIds },
        },
        include: {
            agent: {
                select: {
                    callNumber: true,
                    callVlogNumber: true,
                    clientId: true,
                    callAgentName: true,
                },
            },
        },
    });

    // Preserve the sorted order and flatten agent relation fields
    const recordMap = new Map(records.map((r) => [r.id, r]));
    const sortedRecords = pageIds.map((id) => {
        const item = recordMap.get(id);
        if (!item) return null;
        return {
            ...item,
            callNumber: item.agent?.callNumber || null,
            callVlogNumber: item.agent?.callVlogNumber || null,
            callAgentName: item.agent?.callAgentName || item.agentName || null,
        };
    }).filter(Boolean);

    return { records: sortedRecords, totalRecords };
};

const countAgentAudit = async (where) => {
    const distinctAudits = await prisma.AI_Agent_Audit.findMany({
        where,
        distinct: ['agentLoginId'],
        select: { id: true },
    });
    return distinctAudits.length;
};


module.exports = {
    saveApiLog,
    updateApiLogByAiJobId,
    findApiLogByAiJobId,
    findFolderEmbeddingByHash,
    createFolderEmbedding,
    findFolderEmbeddingsByHashes,
    createManyFolderEmbeddings,
    bulkUpdateFolderImageMetadata,
    getFolderDuplicateSummary,
    getUserFolderDuplicateSummary,
    getUserFolderDuplicateSummarySnapshot,
    getFolderDuplicateSummarySnapshot,
    replaceUserFolderDuplicateSummarySnapshot,
    findFolderEmbeddings,
    countFolderEmbeddings,
    findUsersForFolderEmbeddingDisplay,
    findActiveAssignmentByApiAccess,
    updateVoiceCallLogFeedback,
    findVoiceCallLogByCallNumber,
    updateVoiceDataCallLogWithAudit,
    createVoiceDataCallLogWithAudit,
    getAuditRatingsForAgentLastWeek,
    updateAuditAvgRating,
    searchAgentAudit,
    countAgentAudit,
};
