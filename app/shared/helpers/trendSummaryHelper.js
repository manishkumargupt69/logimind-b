const moment = require("moment");
const prisma = require("../prisma/prisma");
const commonErrorHandler = require("../errors/commonErrorHandler");

const TREND_CONTROL_KEYS = [
    'period', 'trendPeriod',
    'view', 'trendView',
    'date', 'trendDate',
    'dateField', 'trendDateField',
    'typeField', 'trendTypeField',
    'typeCodeType', 'trendTypeCodeType',
    'includeTrend', 'includeStatusSummary', 'includeTypeSummary',
    'skip', 'take', 'page', 'limit', 'where'
];

function cleanWhereForTrend(where = {}, dateField = "createdAt", typeField) {
    if (!where || typeof where !== 'object') return {};
    const cleaned = { ...where };
    for (const k of TREND_CONTROL_KEYS) {
        delete cleaned[k];
    }
    delete cleaned[dateField];
    if (typeField) {
        delete cleaned[typeField];
    }

    if (Array.isArray(cleaned.AND)) {
        cleaned.AND = cleaned.AND.filter(
            (cond) => !cond || (
                !Object.prototype.hasOwnProperty.call(cond, dateField) &&
                (!typeField || !Object.prototype.hasOwnProperty.call(cond, typeField))
            )
        );
        if (cleaned.AND.length === 0) delete cleaned.AND;
    }

    return cleaned;
}

async function buildTrendSummary({
    model,
    dateField = 'createdAt',
    typeField,
    typeCodeType,
    knownTypes,
    period = 'WEEKLY',
    date,
    view = 'DAY_WISE',
    where = {},
    moduleName = 'Fleet',
}) {
    try {
        if (!model || !prisma[model]) {
            throw new Error(`Prisma model '${model}' not found`);
        }

        const normalizedPeriod = String(period || 'WEEKLY').trim().toUpperCase();
        const normalizedView = String(view || 'DAY_WISE').trim().toUpperCase();
        const targetMoment = date ? moment(date) : moment();

        if (!targetMoment.isValid()) {
            throw new Error(`Invalid date format for trend summary: ${date}`);
        }

        // 1. Resolve master types list if typeField is specified
        let typeList = [];
        let typeById = new Map();

        if (typeField) {
            if (Array.isArray(knownTypes) && knownTypes.length > 0) {
                typeList = knownTypes.map((t) => ({
                    typeId: t.typeId || t.id,
                    typeName: t.typeName || t.codeValue,
                    typeCode: String(t.typeCode || t.typeName || t.codeValue || '').trim().toUpperCase(),
                }));
                typeById = new Map(typeList.map((t) => [t.typeId, { id: t.typeId, codeValue: t.typeName }]));
            } else if (typeCodeType) {
                try {
                    const possibleCodeTypes = [
                        typeCodeType,
                        typeCodeType.toLowerCase(),
                        typeCodeType.toUpperCase(),
                        typeCodeType.replace(/([A-Z])/g, ' $1').trim(),
                    ];
                    const codes = await prisma.MST_GBL_GeneralCode.findMany({
                        where: {
                            codeType: { in: possibleCodeTypes },
                            deleted: false,
                            isActive: true,
                        },
                        select: { id: true, codeValue: true, description: true },
                        orderBy: { codeValue: 'asc' },
                    });
                    typeList = codes.map((c) => ({
                        typeId: c.id,
                        typeName: c.codeValue,
                        typeCode: String(c.codeValue).trim().toUpperCase(),
                    }));
                    typeById = new Map(codes.map((c) => [c.id, c]));
                } catch (err) {
                    // Non-blocking fallback
                }
            }
        }

        // Helpers to create zero-initialized type structures for each bucket
        const createEmptyByType = () =>
            typeList.map((t) => ({
                typeId: t.typeId,
                typeName: t.typeName,
                typeCode: t.typeCode,
                count: 0,
            }));

        const createEmptyTypeCounts = () => {
            const counts = {};
            for (const t of typeList) {
                counts[t.typeName] = 0;
            }
            return counts;
        };

        let startMoment;
        let endMoment;
        let buckets = [];

        if (normalizedPeriod === 'WEEKLY') {
            // ISO week: Monday 00:00:00 to Sunday 23:59:59
            startMoment = targetMoment.clone().startOf('isoWeek');
            endMoment = targetMoment.clone().endOf('isoWeek');

            const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
            for (let i = 0; i < 7; i++) {
                const dayMoment = startMoment.clone().add(i, 'days');
                buckets.push({
                    key: dayMoment.format('YYYY-MM-DD'),
                    day: dayNames[i],
                    date: dayMoment.format('YYYY-MM-DD'),
                    total: 0,
                    ...(typeField ? { byType: createEmptyByType(), typeCounts: createEmptyTypeCounts() } : {}),
                });
            }
        } else if (normalizedPeriod === 'MONTHLY') {
            startMoment = targetMoment.clone().startOf('month');
            endMoment = targetMoment.clone().endOf('month');

            if (normalizedView === 'WEEK_WISE') {
                // Break into 4-5 weekly buckets within the month
                let current = startMoment.clone();
                let weekIdx = 1;
                while (current.isSameOrBefore(endMoment)) {
                    const weekStart = current.clone();
                    const weekEnd = moment.min(current.clone().add(6, 'days').endOf('day'), endMoment.clone());
                    buckets.push({
                        key: `Week ${weekIdx}`,
                        week: `Week ${weekIdx}`,
                        startDate: weekStart.format('YYYY-MM-DD'),
                        endDate: weekEnd.format('YYYY-MM-DD'),
                        startMoment: weekStart,
                        endMoment: weekEnd,
                        total: 0,
                        ...(typeField ? { byType: createEmptyByType(), typeCounts: createEmptyTypeCounts() } : {}),
                    });
                    current = weekEnd.clone().add(1, 'second').startOf('day');
                    weekIdx++;
                }
            } else {
                // Default: DAY_WISE (1 to 28/29/30/31)
                const totalDays = targetMoment.daysInMonth();
                for (let i = 1; i <= totalDays; i++) {
                    const dayMoment = startMoment.clone().date(i);
                    buckets.push({
                        key: dayMoment.format('YYYY-MM-DD'),
                        day: dayMoment.format('dddd'),
                        date: dayMoment.format('YYYY-MM-DD'),
                        dayOfMonth: i,
                        total: 0,
                        ...(typeField ? { byType: createEmptyByType(), typeCounts: createEmptyTypeCounts() } : {}),
                    });
                }
            }
        } else {
            throw new Error(`Unsupported period: ${period}. Supported periods are 'WEEKLY' and 'MONTHLY'.`);
        }

        // Clean where condition and inject date range
        const trendWhere = {
            ...cleanWhereForTrend(where, dateField, typeField),
            [dateField]: {
                gte: startMoment.toDate(),
                lte: endMoment.toDate(),
            },
        };

        // Query records in date range with minimal fields
        const selectFields = {
            id: true,
            [dateField]: true,
        };
        if (typeField) {
            selectFields[typeField] = true;
        }

        const records = await prisma[model].findMany({
            where: trendWhere,
            select: selectFields,
        });

        // Resolve any unseen type IDs that exist in data but were not in active type list
        if (typeField && records.length) {
            const unseenTypeIds = [
                ...new Set(
                    records
                        .map((r) => r[typeField])
                        .filter((id) => id && !typeById.has(id))
                ),
            ];

            if (unseenTypeIds.length) {
                try {
                    const extraCodes = await prisma.MST_GBL_GeneralCode.findMany({
                        where: { id: { in: unseenTypeIds } },
                        select: { id: true, codeValue: true, description: true },
                    });
                    for (const c of extraCodes) {
                        typeById.set(c.id, c);
                        const item = {
                            typeId: c.id,
                            typeName: c.codeValue,
                            typeCode: String(c.codeValue).trim().toUpperCase(),
                        };
                        typeList.push(item);
                        // Backfill into buckets
                        for (const b of buckets) {
                            if (b.typeCounts) b.typeCounts[c.codeValue] = 0;
                            if (b.byType) b.byType.push({ ...item, count: 0 });
                        }
                    }
                } catch (err) {
                    // Non-blocking
                }
            }
        }

        // Fast in-memory aggregation into pre-allocated buckets
        let totalCount = 0;

        const processRecordIntoBucket = (bucket, record) => {
            bucket.total++;
            totalCount++;

            if (typeField && record[typeField]) {
                const typeId = record[typeField];
                const typeInfo = typeById.get(typeId);
                const typeName = typeInfo?.codeValue || typeInfo?.typeName || 'Other';
                const typeCode = String(typeName).trim().toUpperCase();

                if (bucket.typeCounts) {
                    bucket.typeCounts[typeName] = (bucket.typeCounts[typeName] || 0) + 1;
                }

                if (bucket.byType) {
                    let typeItem = bucket.byType.find((t) => t.typeId === typeId);
                    if (!typeItem) {
                        typeItem = { typeId, typeName, typeCode, count: 0 };
                        bucket.byType.push(typeItem);
                    }
                    typeItem.count++;
                }
            }
        };

        if (normalizedPeriod === 'WEEKLY' || (normalizedPeriod === 'MONTHLY' && normalizedView !== 'WEEK_WISE')) {
            const bucketMap = new Map();
            for (const b of buckets) {
                bucketMap.set(b.key, b);
            }

            for (const record of records) {
                const recordVal = record[dateField];
                if (!recordVal) continue;
                const dateKey = moment(recordVal).format('YYYY-MM-DD');
                const bucket = bucketMap.get(dateKey);
                if (bucket) {
                    processRecordIntoBucket(bucket, record);
                }
            }
        } else {
            // MONTHLY WEEK_WISE
            for (const record of records) {
                const recordVal = record[dateField];
                if (!recordVal) continue;
                const recMoment = moment(recordVal);
                for (const bucket of buckets) {
                    if (recMoment.isBetween(bucket.startMoment, bucket.endMoment, undefined, '[]')) {
                        processRecordIntoBucket(bucket, record);
                        break;
                    }
                }
            }

            for (const bucket of buckets) {
                delete bucket.startMoment;
                delete bucket.endMoment;
            }
        }

        // Clean up internal grouping key
        for (const bucket of buckets) {
            delete bucket.key;
        }

        return {
            period: normalizedPeriod,
            view: normalizedPeriod === 'MONTHLY' ? normalizedView : undefined,
            dateField,
            startDate: startMoment.format('YYYY-MM-DD'),
            endDate: endMoment.format('YYYY-MM-DD'),
            total: totalCount,
            ...(typeField ? { types: typeList } : {}),
            trend: buckets,
        };
    } catch (err) {
        throw commonErrorHandler(err, moduleName, 'buildTrendSummary');
    }
}

module.exports = {
    buildTrendSummary,
};
