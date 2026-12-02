const ExcelJS = require('exceljs');
const fs = require('fs');
const csv = require('csv-parser');

function normalizeHeader(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace(/\*/g, '')
        .trim();
}

function extractCellValue(cellVal) {
    if (cellVal && typeof cellVal === 'object') {
        if (cellVal.result !== undefined) return cellVal.result;
        if (cellVal.text !== undefined) return cellVal.text;
        if (cellVal.richText !== undefined && Array.isArray(cellVal.richText)) {
            return cellVal.richText.map((t) => t.text).join('');
        }
    }
    return cellVal;
}

function parseCSV(filePath) {
    return new Promise((resolve, reject) => {
        const rows = [];
        fs.createReadStream(filePath)
            .pipe(csv())
            .on('data', (row) => {
                const converted = {};
                Object.keys(row).forEach((key) => {
                    const cellValue = row[key];
                    if (cellValue === '' || cellValue === null || cellValue === undefined) {
                        converted[key] = null;
                    } else if (!isNaN(cellValue) && cellValue.trim() !== '') {
                        converted[key] = Number(cellValue);
                    } else {
                        converted[key] = cellValue.trim();
                    }
                });
                rows.push(converted);
            })
            .on('end', () => resolve(rows))
            .on('error', reject);
    });
}

async function readConfiguredSpreadsheet({ filePath, fileType, columns, normalizeCellValue }) {
    const isCSV = fileType === '.csv';
    let headers = [];
    const dataRows = [];

    if (isCSV) {
        const rawRows = await parseCSV(filePath);
        if (!rawRows.length) {
            return { headers, dataRows };
        }

        headers = Object.keys(rawRows[0]).map(normalizeHeader);
        rawRows.forEach((row, index) => {
            const rowData = {};
            columns.forEach((col) => {
                const matchedKey = Object.keys(row).find((key) => {
                    const normKey = normalizeHeader(key);
                    return normKey === normalizeHeader(col.header) || normKey === normalizeHeader(col.key);
                });
                const value = matchedKey ? row[matchedKey] : null;
                rowData[col.key] = normalizeCellValue(value, col.type);
            });
            dataRows.push({ rowIndex: index + 2, rowData });
        });

        return { headers, dataRows };
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.worksheets[0];

    if (!worksheet || worksheet.rowCount <= 1) {
        return { headers, dataRows };
    }

    const headerColumnByName = new Map();
    headers = [];

    const headerRow = worksheet.getRow(1);
    headerRow.eachCell((cell, colNumber) => {
        const cellVal = extractCellValue(cell.value);
        const normalized = normalizeHeader(cellVal);
        if (!normalized) return;
        headers.push(normalized);
        headerColumnByName.set(normalized, colNumber);
    });

    for (let r = 2; r <= worksheet.rowCount; r += 1) {
        const row = worksheet.getRow(r);
        const rowData = {};
        let hasAnyValue = false;

        columns.forEach((col) => {
            const columnNumber = headerColumnByName.get(normalizeHeader(col.header)) ||
                                 headerColumnByName.get(normalizeHeader(col.key));
            const rawVal = columnNumber ? extractCellValue(row.getCell(columnNumber).value) : null;
            const normalized = normalizeCellValue(rawVal, col.type);
            if (normalized !== null && normalized !== undefined && String(normalized).trim() !== '') {
                hasAnyValue = true;
            }
            rowData[col.key] = normalized;
        });

        if (hasAnyValue) {
            dataRows.push({ rowIndex: r, rowData });
        }
    }

    return { headers, dataRows };
}

async function readConfiguredMultiSheetSpreadsheet({ filePath, sheetsConfig, normalizeCellValue }) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    const result = {
        sheets: {},
        missingSheets: []
    };

    for (const [sheetKey, sheetDef] of Object.entries(sheetsConfig)) {
        const targetSheetName = sheetDef.sheetName || sheetKey;
        const normTarget = targetSheetName.trim().toLowerCase();
        const worksheet = workbook.worksheets.find(
            (ws) => String(ws.name || '').trim().toLowerCase() === normTarget
        );

        if (!worksheet) {
            result.missingSheets.push(targetSheetName);
            result.sheets[sheetKey] = { sheetName: targetSheetName, headers: [], dataRows: [] };
            continue;
        }

        const headers = [];
        const headerColumnByName = new Map();
        const dataRows = [];
        const columns = sheetDef.columns || [];

        if (worksheet.rowCount >= 1) {
            const headerRow = worksheet.getRow(1);
            headerRow.eachCell((cell, colNumber) => {
                const cellVal = extractCellValue(cell.value);
                const normalized = normalizeHeader(cellVal);
                if (!normalized) return;
                headers.push(normalized);
                headerColumnByName.set(normalized, colNumber);
            });

            for (let r = 2; r <= worksheet.rowCount; r += 1) {
                const row = worksheet.getRow(r);
                let hasValue = false;
                const rowData = {};

                columns.forEach((col) => {
                    const columnNumber = headerColumnByName.get(normalizeHeader(col.header)) ||
                                         headerColumnByName.get(normalizeHeader(col.key));
                    const cellVal = columnNumber ? extractCellValue(row.getCell(columnNumber).value) : null;
                    if (cellVal !== null && cellVal !== undefined && String(cellVal).trim() !== '') {
                        hasValue = true;
                    }
                    rowData[col.key] = typeof normalizeCellValue === 'function'
                        ? normalizeCellValue(cellVal, col.type)
                        : cellVal;
                });

                if (hasValue) {
                    dataRows.push({ rowIndex: r, rowData });
                }
            }
        }

        result.sheets[sheetKey] = {
            sheetName: targetSheetName,
            headers,
            dataRows
        };
    }

    return result;
}

module.exports = {
    readConfiguredSpreadsheet,
    readConfiguredMultiSheetSpreadsheet,
    normalizeHeader,
};
