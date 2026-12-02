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

const Excel = require("exceljs");
const mkdirp = require("mkdirp");
const path = require("path");
const prisma = require('../prisma/prisma');
const moment = require("moment");
const tableSettingMap = require("./tableSettingMap");
const { formatReportValue } = require("./reportValueFormatter");

function sanitizeSheetName(name) {
    return name
        .replace(/['\[\]\*\?\/\\:]/g, "_")
        .replace(/\s+/g, "_")
        .substring(0, 31);
}

function formatExtractItem(item) {
    if (item === null || item === undefined) return '';
    if (typeof item !== 'object') return String(item);
    if (item instanceof Date) return formatDate(item);
    return item.name || item.itemName || item.subServiceName || item.serviceName || item.code || item.title || item.label || item.description || Object.values(item).find(v => typeof v === 'string' && v.trim() && !/^[0-9a-f-]{36}$/i.test(v)) || '';
}

// Dot-notation extractor
function getNestedValue(obj, field) {
    let value = field.split(".").reduce((acc, part) => acc?.[part], obj);

    if (value instanceof Date) return formatDate(value);

    if (Array.isArray(value)) {
        if (value.length === 0) return "—";
        const formatted = value.map(formatExtractItem).filter(Boolean).join(", ");
        return formatted || "—";
    }

    if (value && typeof value === 'object') {
        const formatted = formatExtractItem(value);
        return formatted || "—";
    }

    value = value ?? "";
    const str = String(value).trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(str) || /^\d{4}-\d{2}-\d{2}T/.test(str)) {
        const d = new Date(str);
        if (!isNaN(d)) return formatDate(d);
    }

    return formatReportValue(str);
}

function formatDate(date) {
    const day = String(date.getDate()).padStart(2, "0");
    const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getMonth()];
    return `${day}-${month}-${date.getFullYear()}`;
}

function calculateColumnWidths(headers, records) {
    return headers.map((header, col) => {
        let max = header.length;
        for (const row of records) {
            const val = row[col] ? String(row[col]) : "";
            if (val.length > max) max = val.length;
        }
        return Math.min(Math.max(max * 1.2, 10), 40);
    });
}

function getUniqueSheetName(workbook, name) {
    let clean = sanitizeSheetName(name);
    const existing = new Set((workbook.worksheets || []).map(w => w.name.toLowerCase()));
    if (!existing.has(clean.toLowerCase())) return clean;

    let counter = 1;
    let candidate = clean;
    while (existing.has(candidate.toLowerCase())) {
        const suffix = `_${counter}`;
        candidate = clean.substring(0, 31 - suffix.length) + suffix;
        counter++;
    }
    return candidate;
}

function createNestedSheet(workbook, name, arrayData, nestedSetting) {
    const sheetName = getUniqueSheetName(workbook, name);
    const ws = workbook.addWorksheet(sheetName);

    // Add 'Back to Main' hyperlink at the top using native HYPERLINK formula
    ws.getCell('A1').value = {
        formula: `HYPERLINK("#'${workbook.worksheets[0].name}'!A1", "Back to Main")`,
        result: 'Back to Main',
    };
    ws.getCell('A1').font = { color: { argb: '0000FF' }, underline: true, bold: true };

    if (!arrayData || !arrayData.length) {
        ws.getCell("A2").value = "No Data";
        return sheetName;
    }

    let headers = [];
    let fields = [];

    if (typeof arrayData[0] !== 'object' || arrayData[0] === null) {
        fields = ['value'];
        headers = ['Value'];
        arrayData = arrayData.map(v => ({ value: v }));
    } else if (nestedSetting?.nestedHeaders?.length) {
        headers = nestedSetting.nestedHeaders.map(h => h.headerName || h.field);
        fields = nestedSetting.nestedHeaders.map(h => h.field);
    } else {
        fields = Object.keys(arrayData[0]).filter(k => typeof arrayData[0][k] !== 'object' || arrayData[0][k] instanceof Date || arrayData[0][k] === null);
        headers = fields.map(k => k.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase()).trim());
    }

    // Header row (row 2)
    headers.forEach((h, i) => {
        const cell = ws.getCell(2, i + 1);
        cell.value = h;
        cell.font = { bold: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "CCCCFF" } };
        cell.border = {
            top: { style: "thin" },
            left: { style: "thin" },
            bottom: { style: "thin" },
            right: { style: "thin" },
        };
    });

    // Data rows (start from row 3)
    arrayData.forEach((item, r) => {
        fields.forEach((f, c) => {
            const cell = ws.getCell(r + 3, c + 1);
            let val = getNestedValue(item, f);
            cell.value = val;
            cell.border = {
                top: { style: "thin" },
                left: { style: "thin" },
                bottom: { style: "thin" },
                right: { style: "thin" },
            };
        });
    });

    // Autofit column widths
    headers.forEach((h, i) => {
        let max = h.length;
        arrayData.forEach(row => {
            const val = String(getNestedValue(row, fields[i]) ?? "");
            if (val.length > max) max = val.length;
        });
        ws.getColumn(i + 1).width = Math.min(Math.max(max * 1.2, 10), 40);
    });

    return sheetName;
}

module.exports.exportTableToExcelAsync = async (data, clientId, tableName, tableSettingName = null) => {
    const table = tableSettingName || tableSettingMap[tableName] || tableName;
    if (!table) {
        throw new Error(`No table setting mapping found for ${tableName}`);
    }
    let settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
        where: { tableName: table },
    });

    if (!settingRecord && table !== tableName) {
        settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
            where: { tableName: tableName },
        });
    }

    let selected = (settingRecord?.settings || []).filter(f => !f.hide);
    if (selected.length === 0 && data && data.length > 0) {
        const sampleRow = data[0];
        const keys = Object.keys(sampleRow).filter(k => typeof sampleRow[k] !== 'object' || sampleRow[k] === null);
        selected = keys.map(k => ({ label: k, field: k }));
    }

    if (selected.length === 0) {
        throw new Error(`No table setting found for ${tableName}`);
    }
    const headers = selected.map(f => f.label || f.headerName);
    const keys = selected.map(f => f.field);

    // Convert to 2D array for width calculation
    const records = data.map(row => keys.map(key => getNestedValue(row, key)));

    const workbook = new Excel.Workbook();
    const ws = workbook.addWorksheet(`${tableName}_Master`);

    // Write main headers
    headers.forEach((h, i) => {
        const cell = ws.getCell(1, i + 1);
        cell.value = h;
        cell.font = { bold: true };
        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "CCCCFF" },
        };
    });

    // Apply column widths
    calculateColumnWidths(headers, records).forEach((w, i) => {
        ws.getColumn(i + 1).width = w;
    });

    // Write rows
    data.forEach((row, i) => {
        keys.forEach((key, col) => {
            const excelCell = ws.getCell(i + 2, col + 1);

            let val = row;
            for (const p of key.split(".")) val = val?.[p];

            const setting = selected[col];
            const isNested = setting?.isNested;
            const isArray = Array.isArray(val);
            const isObject = val && typeof val === "object" && !(val instanceof Date);

            if (isNested || isArray || isObject) {
                const arr = isArray ? val : isObject ? [val] : [];

                if (arr.length === 0) {
                    excelCell.value = "—";
                } else {
                    const sheetName = createNestedSheet(workbook, `${key}_${i + 1}`, arr, setting);
                    excelCell.value = {
                        formula: `HYPERLINK("#'${sheetName}'!A1", "View Details")`,
                        result: 'View Details',
                    };
                    excelCell.font = { color: { argb: "0000FF" }, underline: true };
                }
            } else {
                excelCell.value = getNestedValue(row, key);
            }
        });
    });

    // Save file
    return new Promise((resolve, reject) => {
        const folder = path.join("reports", String(clientId), tableName);
        const filename = `${tableName}_${moment().format("YYYYMMDD_HHmmss")}.xlsx`;
        const absPath = path.join(__dirname, "..", "..", "..", "files", folder);

        mkdirp.sync(absPath);

        const filePath = path.join(absPath, filename);

        workbook.xlsx.writeFile(filePath)
            .then(() => resolve({ url: `/files/${folder}/${filename}`.replace(/\\/g, '/'), filename }))
            .catch(err => reject(err));
    });
};

module.exports.exportReportToExcelAsync = async (data, clientId, reportName, manualColumns) => {
    let headers = [];
    let keys = [];

    if (manualColumns && Array.isArray(manualColumns)) {
        headers = manualColumns.map(c => c.label);
        keys = manualColumns.map(c => c.key);
    } else {
        if (data.length > 0) {
            keys = Object.keys(data[0]);
            headers = keys.map(k => { 
                return k
                    .replace(/([A-Z])/g, ' $1')
                    .replace(/^./, str => str.toUpperCase())
                    .trim();
            });
        }
    }

    const workbook = new Excel.Workbook();
    const ws = workbook.addWorksheet(reportName);

    headers.forEach((h, i) => {
        const cell = ws.getCell(1, i + 1);
        cell.value = h;
        cell.font = { bold: true };
        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "CCCCFF" },
        };
        cell.border = {
            top: { style: "thin" },
            left: { style: "thin" },
            bottom: { style: "thin" },
            right: { style: "thin" },
        };
    });

    data.forEach((row, i) => {
        keys.forEach((key, col) => {
            const cell = ws.getCell(i + 2, col + 1);
            cell.value = getNestedValue(row, key);
            cell.border = {
                top: { style: "thin" },
                left: { style: "thin" },
                bottom: { style: "thin" },
                right: { style: "thin" },
            };
        });
    });

    headers.forEach((h, i) => {
        let max = h.length;
        data.forEach(row => {
            const val = String(getNestedValue(row, keys[i]) ?? "");
            if (val.length > max) max = val.length;
        });
        ws.getColumn(i + 1).width = Math.min(Math.max(max * 1.2, 10), 40);
    });

    return new Promise((resolve, reject) => {
        const folder = path.join("reports", String(clientId), reportName);
        const filename = `${reportName}_${moment().format("YYYYMMDD_HHmmss")}.xlsx`;
        const absPath = path.join(__dirname, "..", "..", "..", "files", folder);

        mkdirp.sync(absPath);

        const filePath = path.join(absPath, filename);

        workbook.xlsx.writeFile(filePath)
            .then(() => {
                let url = `/files/${folder}/${filename}`.replace(/\\/g, '/');
                resolve({ url, filename });
            })
            .catch(err => reject(err));
    });
};

module.exports.exportTableToExcelStreamAsync = async ({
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
}) => {
    const targetTable = tableSettingName || tableSettingMap[tableName] || tableName;
    if (!targetTable) {
        throw new Error(`No table setting mapping found for ${tableName}`);
    }

    let settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
        where: { tableName: targetTable },
    });

    if (!settingRecord && targetTable !== tableName) {
        settingRecord = await prisma.MST_CFG_TableSetting.findFirst({
            where: { tableName: tableName },
        });
    }

    let selected = (settingRecord?.settings || []).filter(f => !f.hide);

    // If no settings found in TableSetting, fetch 1 sample row to deduce columns
    if (selected.length === 0) {
        const sampleRow = await prisma[table].findFirst({
            where,
            select,
            include,
        });
        if (sampleRow) {
            const keys = Object.keys(sampleRow).filter(k => typeof sampleRow[k] !== 'object' || sampleRow[k] === null);
            selected = keys.map(k => ({ label: k, headerName: k, field: k }));
        }
    }

    const folder = path.join("reports", String(clientId), tableName);
    const filename = `${tableName}_${moment().format("YYYYMMDD_HHmmss")}.xlsx`;
    const absPath = path.join(__dirname, "..", "..", "..", "files", folder);
    mkdirp.sync(absPath);
    const filePath = path.join(absPath, filename);

    const workbook = new Excel.stream.xlsx.WorkbookWriter({
        filename: filePath,
        useStyles: true,
        useSharedStrings: false,
    });

    const ws = workbook.addWorksheet(`${tableName}_Master`);

    if (selected.length === 0) {
        ws.getCell('A1').value = "No Data";
        ws.commit();
        await workbook.commit();
        const url = `/files/${folder}/${filename}`.replace(/\\/g, '/');
        return { url, filename, totalRecords: 0 };
    }

    const headers = selected.map(f => f.label || f.headerName || f.field);
    const keys = selected.map(f => f.field);

    ws.columns = headers.map((h, i) => ({
        header: h,
        key: keys[i],
        width: Math.min(Math.max((h || '').length * 1.2, 12), 40),
    }));

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true };
    headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "CCCCFF" },
    };
    headerRow.commit();

    const BATCH_SIZE = 1000;
    let skip = 0;
    const limit = maxLimit || 100000;
    let totalProcessed = 0;
    const seenIds = new Set();
    const deterministicOrderBy = ensureDeterministicOrderBy(orderBy);

    let querySelect = select;
    if (querySelect && typeof querySelect === 'object' && !Array.isArray(querySelect)) {
        querySelect = { ...querySelect, id: true };
    }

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

        // Multilingual support: batch translate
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

        // Write each row and commit to free RAM immediately
        for (const item of batch) {
            if (item && item.id) {
                if (seenIds.has(item.id)) {
                    continue; // Skip duplicate record caused by concurrent shifts
                }
                seenIds.add(item.id);
            }

            const rowObj = {};
            keys.forEach((key) => {
                rowObj[key] = getNestedValue(item, key);
            });
            const row = ws.addRow(rowObj);
            row.commit();
            totalProcessed++;
        }

        skip += batch.length;

        if (batch.length < takeCount) break;
    }

    ws.commit();
    await workbook.commit();

    const url = `/files/${folder}/${filename}`.replace(/\\/g, '/');
    return { url, filename, totalRecords: totalProcessed };
};
