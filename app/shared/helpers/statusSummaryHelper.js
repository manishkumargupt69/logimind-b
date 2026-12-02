const prisma = require("../prisma/prisma");
const commonErrorHandler = require("../errors/commonErrorHandler");

function stripStatusFilters(where = {}, statusField, statusRelations = []) {
    if (!where || typeof where !== 'object') return {};
    const statusWhere = { ...where };
    const fieldsToRemove = new Set([statusField, ...(statusRelations || [])]);

    // Also auto-infer relation name if statusField ends with 'Id' (e.g. 'brStatusId' -> 'brStatus')
    if (typeof statusField === 'string' && statusField.endsWith('Id')) {
        fieldsToRemove.add(statusField.slice(0, -2));
    }

    const isStatusKey = (k) => {
        if (!k || typeof k !== 'string') return false;
        if (fieldsToRemove.has(k)) return true;
        for (const f of fieldsToRemove) {
            if (f && (k === f || k.startsWith(`${f}.`))) return true;
        }
        return false;
    };

    const cleanObject = (obj) => {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
        const cleaned = {};
        for (const [k, v] of Object.entries(obj)) {
            if (isStatusKey(k)) continue;
            if (k === 'AND' && Array.isArray(v)) {
                const filteredAnd = v.map(cleanObject).filter(c => c && Object.keys(c).length > 0);
                if (filteredAnd.length > 0) cleaned.AND = filteredAnd;
            } else if (k === 'OR' && Array.isArray(v)) {
                const filteredOr = v.map(cleanObject).filter(c => c && Object.keys(c).length > 0);
                if (filteredOr.length > 0) cleaned.OR = filteredOr;
            } else {
                cleaned[k] = v;
            }
        }
        return cleaned;
    };

    return cleanObject(statusWhere);
}

async function buildStatusSummary({
    model,
    statusField,
    statusRelations = [],
    where = {},
    lookupModel = 'MST_GBL_GeneralCode',
    lookupIdField = 'id',
    lookupNameField = 'codeValue',
    moduleName,
}) {
    try {
        if (!model || !prisma[model]) {
            throw new Error(`Prisma model '${model}' not found`);
        }
        if (!statusField) {
            throw new Error('statusField is required to build status summary');
        }

        const statusWhere = stripStatusFilters(where, statusField, statusRelations);

        const statusGroups = await prisma[model].groupBy({
            by: [statusField],
            where: statusWhere,
            _count: { _all: true },
        });

        if (!statusGroups.length) {
            return { total: 0, byStatus: [] };
        }

        const total = statusGroups.reduce((acc, g) => acc + (g._count?._all || 0), 0);

        const statusIds = statusGroups.map((g) => g[statusField]).filter(Boolean);

        let statusById = new Map();
        if (statusIds.length && prisma[lookupModel]) {
            const statuses = await prisma[lookupModel].findMany({
                where: { [lookupIdField]: { in: statusIds } },
                select: { [lookupIdField]: true, [lookupNameField]: true },
            });
            statusById = new Map(statuses.map((s) => [s[lookupIdField], s]));
        }

        return {
            total,
            byStatus: statusGroups.map((g) => {
                const statusId = g[statusField];
                const statusRecord = statusById.get(statusId);
                const statusName = statusRecord ? statusRecord[lookupNameField] : 'Unknown';
                return {
                    statusId,
                    statusName,
                    statusCode: String(statusName || '').trim().toUpperCase(),
                    count: g._count?._all || 0,
                };
            }),
        };
    } catch (err) {
        throw commonErrorHandler(err, moduleName || model, 'buildStatusSummary');
    }
}

async function attachSearchStatusSummary(result, where, req, summaryConfigOrFn) {
    if (!Object.prototype.hasOwnProperty.call(result?.data || {}, 'totalRecords')) {
        return result;
    }

    if (req?.body?.includeStatusSummary === false) {
        return result;
    }

    let statusSummary;
    if (typeof summaryConfigOrFn === 'function') {
        statusSummary = where
            ? await summaryConfigOrFn(where)
            : {
                total: result.data.totalRecords,
                byStatus: [],
            };
    } else if (summaryConfigOrFn && typeof summaryConfigOrFn === 'object') {
        statusSummary = where
            ? await buildStatusSummary({ ...summaryConfigOrFn, where })
            : {
                total: result.data.totalRecords,
                byStatus: [],
            };
    } else {
        return result;
    }

    const totalCount = statusSummary?.total ?? result.data.totalRecords;
    const summary = {
        count: totalCount,
        total: totalCount,
        totalCount: totalCount,
    };
    if (Array.isArray(statusSummary?.byStatus)) {
        for (const item of statusSummary.byStatus) {
            if (item.statusName) {
                const cleanName = item.statusName.trim();
                const pascalName = cleanName
                    .split(/[\s_-]+/)
                    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
                    .join('');
                if (pascalName) {
                    summary[`total${pascalName}`] = item.count;
                }
            }
        }
    }

    return {
        ...result,
        data: {
            ...(result?.data || {}),
            statusSummary,
            summary: {
                ...(result?.data?.summary || {}),
                ...summary,
            },
        },
    };
}

module.exports = {
    stripStatusFilters,
    buildStatusSummary,
    attachSearchStatusSummary,
};
