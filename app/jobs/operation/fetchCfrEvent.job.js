const got = require('got');
const moment = require('moment-timezone');
const prisma = require('../../shared/prisma/prisma');
const logger = require('../../shared/logging/winstonLogger')('[FetchCfrEvent]');

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const optionalString = (value) => {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text || null;
};

const requiredString = (value) => optionalString(value) || '';

const toDate = (value) => {
    if (!value) return null;
    const text = String(value).trim();
    const dateOnlyMatch = text.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (dateOnlyMatch) {
        const [, day, month, year] = dateOnlyMatch;
        const parsedDateOnly = new Date(`${year}-${month}-${day}T00:00:00+05:30`);
        return Number.isNaN(parsedDateOnly.getTime()) ? null : parsedDateOnly;
    }

    const hasTimezone = /[Zz]$|[+-]\d{2}:?\d{2}$/.test(text);
    const parsed = new Date(hasTimezone ? text : `${text}+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const toBoolean = (value) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        return ['true', '1', 'yes', 'y'].includes(value.trim().toLowerCase());
    }
    return false;
};

const getField = (item, ...keys) => {
    for (const key of keys) {
        if (item?.[key] !== undefined && item?.[key] !== null) return item[key];
    }
    return null;
};

const extractRecords = (apiResponse) => {
    if (Array.isArray(apiResponse)) return apiResponse;
    if (Array.isArray(apiResponse?.Data)) return apiResponse.Data;
    if (Array.isArray(apiResponse?.data)) return apiResponse.data;
    if (Array.isArray(apiResponse?.Result)) return apiResponse.Result;
    if (Array.isArray(apiResponse?.result)) return apiResponse.result;
    if (Array.isArray(apiResponse?.responseData)) return apiResponse.responseData;
    if (Array.isArray(apiResponse?.ResponseData)) return apiResponse.ResponseData;
    return [];
};

const getPreviousDayDateRange = (runtimeContext = {}) => {
    const secretConfig = runtimeContext.activeConfig?.secretConfig || {};
    const timezone = runtimeContext.schedule?.timezone || secretConfig.timezone || DEFAULT_TIMEZONE;
    const previousDay = moment(runtimeContext.now || undefined).tz(timezone).subtract(1, 'day');

    return {
        fromDate: previousDay.clone().startOf('day').format('YYYY-MM-DDTHH:mm:ss.SSS'),
        toDate: previousDay.clone().endOf('day').format('YYYY-MM-DDTHH:mm:ss.SSS'),
    };
};

const buildRequestBody = (runtimeContext = {}) => {
    const secretConfig = runtimeContext.activeConfig?.secretConfig || {};
    const defaultDateRange = getPreviousDayDateRange(runtimeContext);
    const fromDate = runtimeContext.FromDate || runtimeContext.fromDate || secretConfig.FromDate || secretConfig.fromDate || defaultDateRange.fromDate;
    const toDate = runtimeContext.ToDate || runtimeContext.toDate || secretConfig.ToDate || secretConfig.toDate || defaultDateRange.toDate;
    const cfrNo = optionalString(runtimeContext.CFRNo || runtimeContext.cfrNo || secretConfig.CFRNo || secretConfig.cfrNo);

    const requestBody = {
        FromDate: fromDate,
        ToDate: toDate,
    };

    if (cfrNo) requestBody.CFRNo = cfrNo;

    return requestBody;
};

const mapCfrEvent = (item) => {
    const data = {
        cfrno: requiredString(getField(item, 'cfrno', 'CFRNo', 'CFRNO')),
        AgndNo: requiredString(getField(item, 'AgndNo', 'AGNDNO', 'agndNo')),
        FromCity: requiredString(getField(item, 'FromCity', 'FROMCITY', 'fromCity')),
        ToCity: requiredString(getField(item, 'ToCity', 'TOCITY', 'toCity')),
        DOCKNO: requiredString(getField(item, 'DOCKNO', 'DockNo', 'dockNo')),
        DOCKDT: toDate(getField(item, 'DOCKDT', 'DockDt', 'dockDt')),
        PARTY_CODE: requiredString(getField(item, 'PARTY_CODE', 'Party_Code', 'partyCode')),
        EVENT_TYPE: requiredString(getField(item, 'EVENT_TYPE', 'EventType', 'eventType')),
        EVENTDATE: toDate(getField(item, 'EVENTDATE', 'EventDate', 'eventDate')),
        EVENT: requiredString(getField(item, 'EVENT', 'Event', 'event')),
        PackDate: toDate(getField(item, 'PackDate', 'PACKDATE', 'packDate')),
        PartyCode: requiredString(getField(item, 'PartyCode', 'PARTYCODE', 'partyCode')),
        FinishGCGenerationBy: requiredString(getField(item, 'FinishGCGenerationBy', 'FINISHGCGENERATIONBY', 'finishGCGenerationBy')),
        FinishGCGenerationDate: toDate(getField(item, 'FinishGCGenerationDate', 'FINISHGCGENERATIONDATE', 'finishGCGenerationDate')),
        DOCKDT_Entry: toDate(getField(item, 'DOCKDT_Entry', 'DOCKDTENTRY', 'dockDtEntry')),
        party_name: requiredString(getField(item, 'party_name', 'PartyName', 'PARTY_NAME')),
        LastEditBy: requiredString(getField(item, 'LastEditBy', 'LASTEDITBY', 'lastEditBy')),
        EventDOCKDT: toDate(getField(item, 'EventDOCKDT', 'EVENTDOCKDT', 'eventDockDt')),
        ARRIVE_DATE: toDate(getField(item, 'ARRIVE_DATE', 'ArriveDate', 'arriveDate')),
        VehicleNo: optionalString(getField(item, 'VehicleNo', 'VEHICLENO', 'vehicleNo')),
        DOCKET_STATUS: requiredString(getField(item, 'DOCKET_STATUS', 'DocketStatus', 'docketStatus')),
        IssueSlipDelivery: toBoolean(getField(item, 'IssueSlipDelivery', 'ISSUESLIPDELIVERY', 'issueSlipDelivery')),
        PackingDate: toDate(getField(item, 'PackingDate', 'PACKINGDATE', 'packingDate')),
        Supervisor: requiredString(getField(item, 'Supervisor', 'SUPERVISOR', 'supervisor')),
        CSGNName: requiredString(getField(item, 'CSGNName', 'CSGNNAME', 'csgnName')),
        CSGNCD: requiredString(getField(item, 'CSGNCD', 'csgnCd')),
    };

    const requiredDates = ['DOCKDT', 'EVENTDATE', 'PackDate', 'FinishGCGenerationDate', 'DOCKDT_Entry', 'PackingDate'];
    const invalidDate = requiredDates.find((key) => !data[key]);
    if (invalidDate) {
        return { data: null, skipReason: `missing ${invalidDate}` };
    }

    if (!data.cfrno || !data.DOCKNO || !data.EVENT_TYPE) {
        return { data: null, skipReason: 'missing cfrno, DOCKNO, or EVENT_TYPE' };
    }

    return { data, skipReason: null };
};

const saveCfrEvents = async (records, clientId) => {
    const result = { created: 0, updated: 0, skipped: 0 };
    const parsedClientId = Number(clientId);

    if (!Number.isInteger(parsedClientId) || parsedClientId <= 0) {
        logger.warn(`CFR event save skipped: invalid clientId ${clientId || 'missing'}`);
        return { created: 0, updated: 0, skipped: records.length };
    }

    for (const item of records) {
        const { data, skipReason } = mapCfrEvent(item);
        if (!data) {
            result.skipped += 1;
            logger.warn(`CFR event skipped: ${skipReason}`);
            continue;
        }

        const existing = await prisma.oPS_CFR_Event.findFirst({
            where: {
                clientId: parsedClientId,
                cfrno: data.cfrno,
                DOCKNO: data.DOCKNO,
                EVENT_TYPE: data.EVENT_TYPE,
                EVENTDATE: data.EVENTDATE,
            },
            select: { id: true },
        });

        if (existing) {
            await prisma.oPS_CFR_Event.update({
                where: { id: existing.id },
                data: {
                    ...data,
                    clientId: parsedClientId,
                },
            });
            result.updated += 1;
        } else {
            await prisma.oPS_CFR_Event.create({
                data: {
                    ...data,
                    clientId: parsedClientId,
                },
            });
            result.created += 1;
        }
    }

    return result;
};

const fetchAndStoreCfrEvents = async (runtimeContext = {}) => {
    const activeConfig = runtimeContext.activeConfig || null;
    const secretConfig = activeConfig?.secretConfig || {};
    const apiUrl = activeConfig?.baseUrlOverride || secretConfig.url;
    const username = secretConfig.username;
    const password = secretConfig.password;
    const clientId = runtimeContext.assignment?.clientId;
    const requestBody = buildRequestBody(runtimeContext);
    const triggerType = runtimeContext.triggerType || (runtimeContext.schedule ? 'SCHEDULED' : 'CRON');

    logger.info(`CFR event config check for client ${clientId || 'unknown-client'}: configId=${activeConfig?.id || 'missing'}, baseUrl=${apiUrl ? 'present' : 'missing'}, username=${username ? 'present' : 'missing'}, password=${password ? 'present' : 'missing'}`);

    if (!apiUrl || !clientId) {
        logger.warn('CFR event configuration is incomplete. Provide url and clientId in active assignment config');
        return { fetched: 0, created: 0, updated: 0, skipped: 0 };
    }

    logger.info(`CFR event sync started for client ${clientId} via ${triggerType} with payload ${JSON.stringify(requestBody)}`);

    const requestOptions = {
        json: requestBody,
        responseType: 'json',
        timeout: { request: 30000 },
        retry: { limit: 2, methods: ['POST'] },
    };

    if (username) requestOptions.username = username;
    if (password) requestOptions.password = password;

    const response = await got.post(apiUrl, requestOptions);
    const records = extractRecords(response.body);

    if (!records.length) {
        logger.warn('No CFR event data received');
        return { fetched: 0, created: 0, updated: 0, skipped: 0 };
    }

    const result = await saveCfrEvents(records, clientId);
    logger.info(`CFR event sync completed for client ${clientId}. fetched=${records.length} created=${result.created} updated=${result.updated} skipped=${result.skipped}`);

    return {
        fetched: records.length,
        ...result,
    };
};

module.exports.exec = async (runtimeContext = {}) => fetchAndStoreCfrEvents(runtimeContext);

module.exports.start = () => {
    logger.info('CFR event standalone scheduler skipped. Use ops.cfr.event.sync through the dynamic API scheduler for assignment-based execution.');
};

module.exports.stop = () => {
};

module.exports.fetchAndStoreCfrEvents = fetchAndStoreCfrEvents;
module.exports.buildRequestBody = buildRequestBody;
