const { CronJob } = require('cron');
const { Prisma } = require('@prisma/client');
const prisma = require('../../shared/prisma/prisma');
const logger = require('../../shared/logging/winstonLogger')('[VehicleDailyKmScheduler]');

const TIMEZONE = process.env.VEHICLE_DAILY_KM_TIMEZONE || 'Asia/Kolkata';
const CRON_EXPRESSION = process.env.VEHICLE_DAILY_KM_CRON || '30 10 * * *';
const ACTOR = 'VehicleDailyKmCron';
const ACTOR_ROLE = 'SYSTEM';

let job = null;
let tickRunning = false;

const toNumber = (value) => Number(value || 0);

const DAILY_KM_ID_SQL = Prisma.sql`
    md5(s."vehicleId" || '|' || s."clientId"::text || '|' || s."vehicleNumber" || '|' || s."date"::text)::uuid
`;

const buildPreviousDayFilterSql = () => {
    const dayExpr = Prisma.sql`("trackingTime" AT TIME ZONE ${TIMEZONE})::date`;
    return Prisma.sql`AND ${dayExpr} = ((NOW() AT TIME ZONE ${TIMEZONE})::date - INTERVAL '1 day')::date`;
};

const buildDateFilterSql = (date) => {
    const dateStr = date.toISOString().slice(0, 10);
    const startUtc = new Date(`${dateStr}T00:00:00+05:30`);
    const endUtc = new Date(startUtc.getTime() + 48 * 3600 * 1000);
    return Prisma.sql`AND g."trackingTime" >= ${startUtc} AND g."trackingTime" < ${endUtc} AND ("trackingTime" AT TIME ZONE ${TIMEZONE})::date = ${dateStr}::date`;
};

const buildVehicleLatestUpdateSql = () => Prisma.sql`
    UPDATE "public"."MST_FLT_Vehicle" v
    SET
        "totalKilometer" = latest."cbKilometer",
        "totalKilometerDate" = latest."date",
        "updateBy" = ${ACTOR},
        "updateAt" = NOW()
    FROM (
        SELECT DISTINCT ON ("vehicleId")
            "vehicleId",
            "cbKilometer",
            "date"
        FROM "public"."FLT_Vehicle_Daily_Kilometer"
        ORDER BY "vehicleId", "date" DESC
    ) latest
    WHERE v."id" = latest."vehicleId"
`;

const buildPreviousDayUpsertSql = (previousDayFilterSql) => Prisma.sql`
    INSERT INTO "public"."FLT_Vehicle_Daily_Kilometer" (
        "id",
        "vehicleId",
        "vehicleNumber",
        "date",
        "opKilometer",
        "runKilometer",
        "cbKilometer",
        "clientId",
        "companyId",
        "createdBy",
        "createdById",
        "createdByRole"
    )
    WITH filtered AS (
        SELECT
            g."clientId",
            g."vehicleNumber",
            g."odometer",
            g."yesterdayKm",
            g."trackingTime"
        FROM "GPSData"."GPSData" g
        WHERE g."clientId" IN (1001, 1005)
            AND g."vehicleNumber" IS NOT NULL
            AND g."vehicleNumber" <> ''
            AND g."trackingTime" IS NOT NULL
            ${previousDayFilterSql}
    ),
    next_day_yest AS (
        SELECT
            g."clientId",
            g."vehicleNumber",
            (CAST(g."trackingTime" AT TIME ZONE ${TIMEZONE} AS date) - INTERVAL '1 day')::date AS "day",
            MAX(g."yesterdayKm") AS "yestKm"
        FROM "GPSData"."GPSData" g
        WHERE g."clientId" IN (1001, 1005)
            AND g."vehicleNumber" IS NOT NULL
            AND g."vehicleNumber" <> ''
            AND g."yesterdayKm" IS NOT NULL
            AND g."yesterdayKm" > 0
            AND g."yesterdayKm" <= 2000
            AND (g."trackingTime" AT TIME ZONE ${TIMEZONE})::time <= '10:30:00'::time
        GROUP BY 1, 2, 3
    ),
    ranked AS (
        SELECT
            f."clientId",
            f."vehicleNumber",
            (f."trackingTime" AT TIME ZONE ${TIMEZONE})::date AS "day",
            f."odometer",
            f."yesterdayKm",
            ROW_NUMBER() OVER (
                PARTITION BY f."clientId", f."vehicleNumber", (f."trackingTime" AT TIME ZONE ${TIMEZONE})::date
                ORDER BY f."trackingTime" ASC
            ) AS "rnFirst",
            ROW_NUMBER() OVER (
                PARTITION BY f."clientId", f."vehicleNumber", (f."trackingTime" AT TIME ZONE ${TIMEZONE})::date
                ORDER BY f."trackingTime" DESC
            ) AS "rnLast"
        FROM filtered f
    ),
    daily_odo AS (
        SELECT
            r."clientId",
            r."vehicleNumber",
            r."day",
            MAX(CASE WHEN r."rnFirst" = 1 THEN r."odometer" END) AS "firstOdo",
            MAX(CASE WHEN r."rnLast" = 1 THEN r."odometer" END) AS "lastOdo",
            MAX(CASE WHEN r."yesterdayKm" > 0 AND r."yesterdayKm" <= 2000 THEN r."yesterdayKm" END) AS "maxYesterdayKm"
        FROM ranked r
        GROUP BY r."clientId", r."vehicleNumber", r."day"
    ),
    vehicle_base AS (
        SELECT
            v."id" AS "vehicleId",
            v."clientId",
            v."vehicleNumber",
            v."companyId",
            COALESCE(v."initialKm", 0) AS "initialKm"
        FROM "public"."MST_FLT_Vehicle" v
        WHERE v."vehicleNumber" IS NOT NULL
            AND v."vehicleNumber" <> ''
            AND v."clientId" IN (1001, 1005)
    ),
    vehicle_days AS (
        SELECT
            d."clientId",
            d."vehicleNumber",
            MIN(d."day") AS "minDay",
            MAX(d."day") AS "maxDay"
        FROM daily_odo d
        GROUP BY d."clientId", d."vehicleNumber"
    ),
    calendar AS (
        SELECT
            vd."clientId",
            vd."vehicleNumber",
            gs::date AS "day"
        FROM vehicle_days vd
        CROSS JOIN LATERAL generate_series(vd."minDay", vd."maxDay", INTERVAL '1 day') gs
    ),
    daily_complete AS (
        SELECT
            c."clientId",
            c."vehicleNumber",
            c."day",
            d."firstOdo",
            d."lastOdo",
            CASE
                WHEN ny."yestKm" IS NOT NULL THEN ny."yestKm"::double precision
                WHEN d."maxYesterdayKm" IS NOT NULL THEN d."maxYesterdayKm"::double precision
                WHEN d."firstOdo" IS NULL OR d."lastOdo" IS NULL THEN 0::double precision
                WHEN d."lastOdo" < d."firstOdo" THEN 0::double precision
                WHEN d."lastOdo" > 5000000 OR (d."lastOdo" - d."firstOdo") > 1500 THEN 0::double precision
                ELSE (d."lastOdo" - d."firstOdo")::double precision
            END AS "runKilometer"
        FROM calendar c
        LEFT JOIN daily_odo d
            ON d."clientId" = c."clientId"
            AND d."vehicleNumber" = c."vehicleNumber"
            AND d."day" = c."day"
        LEFT JOIN next_day_yest ny
            ON ny."vehicleNumber" = c."vehicleNumber"
            AND ny."day" = c."day"
    ),
    daily_with_vehicle AS (
        SELECT
            vb."vehicleId",
            vb."clientId",
            vb."companyId",
            vb."vehicleNumber",
            dc."day",
            dc."runKilometer",
            vb."initialKm"
        FROM daily_complete dc
        INNER JOIN vehicle_base vb
            ON vb."vehicleNumber" = dc."vehicleNumber"
    ),
    prev_cb AS (
        SELECT DISTINCT ON ("vehicleId")
            "vehicleId",
            "cbKilometer"
        FROM "public"."FLT_Vehicle_Daily_Kilometer"
        ORDER BY "vehicleId", "date" DESC
    ),
    scored AS (
        SELECT DISTINCT ON (dwv."clientId", dwv."vehicleId", dwv."vehicleNumber", dwv."day")
            dwv."vehicleId",
            dwv."vehicleNumber",
            dwv."day"::timestamp AS "date",
            COALESCE(p."cbKilometer", dwv."initialKm") AS "opKilometer",
            dwv."runKilometer",
            COALESCE(p."cbKilometer", dwv."initialKm") + dwv."runKilometer" AS "cbKilometer",
            dwv."clientId",
            dwv."companyId"
        FROM daily_with_vehicle dwv
        LEFT JOIN prev_cb p ON p."vehicleId" = dwv."vehicleId"
        ORDER BY dwv."clientId", dwv."vehicleId", dwv."vehicleNumber", dwv."day"
    )
    SELECT
        ${DAILY_KM_ID_SQL},
        s."vehicleId",
        s."vehicleNumber",
        s."date",
        s."opKilometer",
        s."runKilometer",
        s."cbKilometer",
        s."clientId",
        s."companyId",
        ${ACTOR},
        ${ACTOR},
        ${ACTOR_ROLE}
    FROM scored s
    ON CONFLICT ("clientId", "vehicleId", "vehicleNumber", "date")
    DO UPDATE SET
        "opKilometer" = EXCLUDED."opKilometer",
        "runKilometer" = EXCLUDED."runKilometer",
        "cbKilometer" = EXCLUDED."cbKilometer",
        "companyId" = EXCLUDED."companyId",
        "updateBy" = ${ACTOR},
        "updateAt" = NOW()
`;

const rebuildVehicleLatestFromDailyKm = async () => {
    const updatedVehicles = await prisma.$executeRaw(buildVehicleLatestUpdateSql());

    return toNumber(updatedVehicles);
};

const upsertPreviousDayVehicleDailyKilometerFromGps = async () => {
    const previousDayFilterSql = buildPreviousDayFilterSql();

    const upsertedRows = await prisma.$executeRaw(buildPreviousDayUpsertSql(previousDayFilterSql));

    const updatedVehicles = await rebuildVehicleLatestFromDailyKm();

    return {
        mode: 'previous-day',
        upsertedRows: toNumber(upsertedRows),
        updatedVehicles: toNumber(updatedVehicles),
        timezone: TIMEZONE,
    };
};

const runPreviousDay = async () => {
    const result = await upsertPreviousDayVehicleDailyKilometerFromGps();
    logger.info(`Vehicle daily kilometer previous-day refresh completed. rows=${result.upsertedRows} vehiclesUpdated=${result.updatedVehicles}`);
    return result;
};

const upsertForDate = async (date) => {
    const filterSql = buildDateFilterSql(date);
    const upsertedRows = await prisma.$executeRaw(buildPreviousDayUpsertSql(filterSql));
    return toNumber(upsertedRows);
};

const runDateRange = async (months = 6, fromDateStr = null) => {
    const now = new Date();
    const end = new Date(now);
    end.setDate(end.getDate() - 1); // yesterday

    let start;
    if (fromDateStr) {
        start = new Date(fromDateStr);
    } else {
        start = new Date(now);
        start.setMonth(start.getMonth() - months);
        start.setDate(start.getDate() + 1); // inclusive start
    }

    const total = { days: 0, rows: 0 };
    const cur = new Date(start);

    logger.info(`Vehicle daily kilometer backfill starting: ${start.toISOString().slice(0, 10)} → ${end.toISOString().slice(0, 10)}`);

    while (cur <= end) {
        const dateStr = cur.toISOString().slice(0, 10);
        const rows = await upsertForDate(new Date(cur));
        logger.info(`  [${dateStr}] upsertedRows=${rows}`);
        total.days += 1;
        total.rows += rows;
        cur.setDate(cur.getDate() + 1);
    }

    const updatedVehicles = await rebuildVehicleLatestFromDailyKm();
    logger.info(`Vehicle daily kilometer backfill done. days=${total.days} totalRows=${total.rows} vehiclesUpdated=${updatedVehicles}`);

    return { days: total.days, totalRows: total.rows, updatedVehicles: toNumber(updatedVehicles) };
};

module.exports.start = () => {
    if (job) return;

    logger.info(`Initializing vehicle daily kilometer scheduler with cron ${CRON_EXPRESSION}`);

    job = new CronJob(
        CRON_EXPRESSION,
        async () => {
            if (tickRunning) {
                logger.warn('Vehicle daily kilometer tick skipped because previous tick is still running');
                return;
            }

            tickRunning = true;
            try {
                await runPreviousDay();
            } catch (error) {
                logger.error(`Vehicle daily kilometer scheduler failed: ${error.message}`);
            } finally {
                tickRunning = false;
            }
        },
        null,
        false,
        TIMEZONE
    );

    job.start();
    logger.info(`Vehicle daily kilometer scheduler started with cron ${CRON_EXPRESSION}`);
};

module.exports.stop = () => {
    if (!job) return;
    job.stop();
    job = null;
    tickRunning = false;
    logger.info('Vehicle daily kilometer scheduler stopped');
};

module.exports.runPreviousDay = runPreviousDay;
module.exports.runDateRange = runDateRange;
