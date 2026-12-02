function ensureDeterministicOrderBy(order, idField = 'id') {
    let list = [];
    if (Array.isArray(order)) {
        list = [...order];
    } else if (order && typeof order === 'object' && Object.keys(order).length > 0) {
        list = [order];
    } else {
        list = [{ createdAt: 'desc' }];
    }

    const hasId = list.some(item => {
        if (!item || typeof item !== 'object') return false;
        return item[idField] !== undefined;
    });

    if (!hasId) {
        list.push({ [idField]: 'asc' });
    }
    return list;
}

const fs = require('fs');
const path = require('path');
const mkdirp = require('mkdirp');
const moment = require('moment');
const { stringify } = require('csv-stringify/sync');
const { stringify: stringifyStream } = require('csv-stringify');
const prisma = require('../prisma/prisma');
const tableSettingMap = require('./tableSettingMap');
const logger = require('../logging/winstonLogger')('[CsvService]');
const AppError = require('../errors/AppError');
const { formatReportValue } = require('./reportValueFormatter');

// Helper function to access nested fields and handle arrays
function formatExtractItem(item) {
    if (item === null || item === undefined) return '';
    if (typeof item !== 'object') return String(item);
    return item.name || item.itemName || item.subServiceName || item.serviceName || item.code || item.title || item.label || item.description || Object.values(item).find(v => typeof v === 'string' && v.trim() && !/^[0-9a-f-]{36}$/i.test(v)) || '';
}

function getNestedValue(obj, field, defaultValue = '') {
    const value = field.split('.').reduce((acc, part) => {
        if (acc && Array.isArray(acc)) {
            // Handle array index like 'users.0.name'
            const index = parseInt(part, 10);
            return acc[index] ?? defaultValue;
        }
        return acc?.[part] ?? defaultValue;
    }, obj);

    if (Array.isArray(value)) {
        if (value.length === 0) return "—";
        const formatted = value.map(formatExtractItem).filter(Boolean).join(", ");
        return formatted || "—";
    }

    if (value && typeof value === 'object' && !(value instanceof Date)) {
        const formatted = formatExtractItem(value);
        return formatted || "—";
    }

    return formatReportValue(value);
}

// Helper function to save the CSV content and return the result via callback
function saveCSVAndReturnCallback(csvContent, clientId, folderType, reportName, callback) {
    const dir = path.join('reports', clientId.toString(), folderType);
    const filename = `${reportName}_${moment().format('YYYYMMDD_HHmmss')}.csv`;
    const absDirPath = path.join(__dirname, '..', '..', '..', 'files', dir);
    mkdirp.sync(absDirPath);

    const filePath = path.join(absDirPath, filename);
    logger.debug(`Writing CSV file to ${filePath}`);

    try {
        fs.writeFileSync(filePath, csvContent, 'utf8');
        const url = `/${path.posix.join('files', 'reports', clientId.toString(), folderType, filename)}`;
        callback({ url, dir, filename });
    } catch (err) {
        logger.error(`CSV write error: ${err.message}`);
        callback({ error: true, message: 'Failed to write CSV file.' });
    }
}

// Main function to export table data to CSV
module.exports.exportTableToCSV = async function (data, clientId, tableName, tableSettingName = null) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!Array.isArray(data) || data.length === 0) {
                return reject(AppError.badRequest('No data provided'));
            }

            const table = tableSettingName || tableSettingMap[tableName] || tableName;
            if (!table) {
                return reject(AppError.notFound(`No table setting mapping found for ${tableName}`));
            }
            // Fetch table setting
            let settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
                where: { tableName: table },
            });

            if (!settingRecord && table !== tableName) {
                settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
                    where: { tableName: tableName },
                });
            }

            // Filter selected fields (we only want the fields that are not hidden and not nested)
            let selectedFields = Array.isArray(settingRecord?.settings)
                ? settingRecord.settings.filter(f => f.hide === false && f.isNested === false)
                : [];

            if (selectedFields.length === 0 && data && data.length > 0) {
                const sampleRow = data[0];
                const keys = Object.keys(sampleRow).filter(k => typeof sampleRow[k] !== 'object' || sampleRow[k] === null);
                selectedFields = keys.map(k => ({ label: k, headerName: k, field: k, hide: false, isNested: false }));
            }

            if (selectedFields.length === 0) {
                return reject(AppError.notFound('No selected fields in table setting'));
            }

            const headers = selectedFields.map(f => f.label || f.headerName);
            const keys = selectedFields.map(f => f.field);

            // If you want to reorder them so that the first column comes first, adjust the order here
            const firstColumnIndex = 0;  // Index of the column you want as the first column (0 is first column)
            const sortedHeaders = [headers[firstColumnIndex], ...headers.slice(0, firstColumnIndex), ...headers.slice(firstColumnIndex + 1)];
            const sortedKeys = [keys[firstColumnIndex], ...keys.slice(0, firstColumnIndex), ...keys.slice(firstColumnIndex + 1)];

            // Map records to the selected fields based on the new order
            const records = data.map(row => sortedKeys.map(k => getNestedValue(row, k)));

            // Prepare the final rows for the CSV
            const finalRows = [sortedHeaders, ...records];  // Directly use sorted headers

            // Convert the rows to CSV format
            const csvContent = stringify(finalRows, { header: false });

            // Save the CSV file and invoke the callback
            saveCSVAndReturnCallback(csvContent, clientId, tableName, tableName, (result) => {
                if (result?.error) {
                    reject(AppError.internal(result.message));
                } else {
                    resolve(result);
                }
            });

        } catch (err) {
            logger.error(`Unexpected CSV error: ${err.message}`);
            reject(AppError.internal('Unexpected CSV export error'));
        }
    });
};

module.exports.exportTableToCsvStreamAsync = async function ({
    table,
    where,
    orderBy,
    select,
    include,
    clientId = '0',
    tableName,
    tableSettingName = null,
    fieldsToTranslate,
    languageCode,
    maxLimit = 100000,
}) {
    const targetTable = tableSettingName || tableSettingMap[tableName] || tableName;
    if (!targetTable) {
        throw AppError.notFound(`No table setting mapping found for ${tableName}`);
    }

    let settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
        where: { tableName: targetTable },
    });

    if (!settingRecord && targetTable !== tableName) {
        settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
            where: { tableName: tableName },
        });
    }

    let selectedFields = Array.isArray(settingRecord?.settings)
        ? settingRecord.settings.filter(f => f.hide === false && f.isNested === false)
        : [];

    if (selectedFields.length === 0) {
        const sampleRow = await prisma[table].findFirst({
            where,
            select,
            include,
        });
        if (sampleRow) {
            const keys = Object.keys(sampleRow).filter(k => typeof sampleRow[k] !== 'object' || sampleRow[k] === null);
            selectedFields = keys.map(k => ({ label: k, headerName: k, field: k, hide: false, isNested: false }));
        }
    }

    const folder = path.join('reports', String(clientId), tableName);
    const filename = `${tableName}_${moment().format('YYYYMMDD_HHmmss')}.csv`;
    const absPath = path.join(__dirname, '..', '..', '..', 'files', folder);
    mkdirp.sync(absPath);
    const filePath = path.join(absPath, filename);

    if (selectedFields.length === 0) {
        fs.writeFileSync(filePath, 'No Data\n', 'utf8');
        const url = `/files/${folder}/${filename}`.replace(/\\/g, '/');
        return { url, filename, totalRecords: 0 };
    }

    const headers = selectedFields.map(f => f.label || f.headerName || f.field);
    const keys = selectedFields.map(f => f.field);

    const writeStream = fs.createWriteStream(filePath, { encoding: 'utf8' });
    const stringifier = stringifyStream({ header: true, columns: headers });
    stringifier.pipe(writeStream);

    const BATCH_SIZE = 2000;
    let skip = 0;
    const limit = maxLimit || 100000;
    let totalProcessed = 0;
    const seenIds = new Set();
    const deterministicOrderBy = ensureDeterministicOrderBy(orderBy);

    let querySelect = select;
    if (querySelect && typeof querySelect === 'object' && !Array.isArray(querySelect)) {
        querySelect = { ...querySelect, id: true };
    }

    try {
        while (totalProcessed < limit) {
            const takeCount = Math.min(BATCH_SIZE, limit - totalProcessed);
            const batch = await prisma[table].findMany({
                where,
                orderBy: deterministicOrderBy,
                include: querySelect ? undefined : include,
                select: querySelect || undefined,
                skip,
                take: takeCount,
            });

            if (!batch || batch.length === 0) break;

            if (languageCode && languageCode !== 'en' && Array.isArray(fieldsToTranslate) && fieldsToTranslate.length) {
                const batchIds = batch.map(b => b.id).filter(Boolean);
                if (batchIds.length > 0) {
                    const translations = await prisma.MST_GBL_Translation.findMany({
                        where: { entityType: table, entityId: { in: batchIds }, languageCode },
                    });
                    const trMap = Object.fromEntries(translations.map(tr => [`${tr.entityId}.${tr.key}`, tr.value]));
                    batch.forEach(item => {
                        fieldsToTranslate.forEach(field => {
                            const trVal = trMap[`${item.id}.${field}`];
                            if (trVal) item[field] = trVal;
                        });
                    });
                }
            }

            for (const item of batch) {
                if (item && item.id) {
                    if (seenIds.has(item.id)) {
                        continue; // Skip duplicate record caused by concurrent shifts
                    }
                    seenIds.add(item.id);
                }

                const rowObj = {};
                headers.forEach((h, i) => {
                    rowObj[h] = getNestedValue(item, keys[i]);
                });
                stringifier.write(rowObj);
                totalProcessed++;
            }

            skip += batch.length;

            if (batch.length < takeCount) break;
        }

        stringifier.end();

        await new Promise((resolve, reject) => {
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
        });

        const url = `/files/${folder}/${filename}`.replace(/\\/g, '/');
        return { url, filename, totalRecords: totalProcessed };
    } catch (err) {
        writeStream.destroy();
        throw err;
    }
};
