const moment = require("moment");
const PDFDocument = require('pdfkit-table');
const fs = require('fs');
const mkdirp = require('mkdirp');
const path = require('path');
const prisma = require('../prisma/prisma');
const tableSettingMap = require('./tableSettingMap');
const logger = require('../logging/winstonLogger')('[PdfService]');
const AppError = require('../errors/AppError');
const { formatReportValue } = require('./reportValueFormatter');

const COLUMN_THRESHOLD = 8;

// Helper function to access nested fields and handle arrays
function getNestedValue(obj, field, defaultValue = '') {
    const value = field.split('.').reduce((acc, part) => {
        if (acc && Array.isArray(acc)) {
            const index = parseInt(part, 10);
            return acc[index] ?? defaultValue;
        }
        return acc?.[part] ?? defaultValue;
    }, obj);

    return formatReportValue(value);
}

// IST Date formatting
function formatISTDate(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;

    const options = {
        timeZone: 'Asia/Kolkata',
        hour12: false,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
    };
    const parts = new Intl.DateTimeFormat('en-GB', options).formatToParts(date);
    let y = '', m = '', d = '', hh = '', mm = '', ss = '';
    parts.forEach(p => {
        if (p.type === 'year') y = p.value;
        if (p.type === 'month') m = p.value;
        if (p.type === 'day') d = p.value;
        if (p.type === 'hour') hh = p.value;
        if (p.type === 'minute') mm = p.value;
        if (p.type === 'second') ss = p.value;
    });
    return `${y}-${m}-${d} ${hh}:${mm}:${ss} IST`;
}

// Column widths for date/time and other dynamic columns
function getColumnWidths(headers, tableRows, opts = {}) {
    const minWidth = opts.min || 60;
    const maxWidth = opts.max || 200;
    const charPixel = opts.charPixel || 7;

    return headers.map((header, idx) => {
        const headerName = header.toLowerCase();
        if (
            headerName.includes('createdat') ||
            headerName.includes('updatedat') ||
            headerName.includes('date') ||
            headerName.includes('time')
        ) {
            let maxLen = String(header).length;
            for (const row of tableRows) {
                const cell = row[idx] ?? '';
                maxLen = Math.max(maxLen, String(cell).length);
            }
            return Math.max(160, Math.min(maxLen * charPixel, 240));
        }

        let maxLen = String(header).length;
        for (const row of tableRows) {
            const cell = row[idx] ?? '';
            maxLen = Math.max(maxLen, String(cell).length);
        }
        return Math.max(minWidth, Math.min(maxLen * charPixel, maxWidth));
    });
}

function truncateText(str, maxLength) {
    if (typeof str !== 'string') return str;
    if (str.length <= maxLength) return str;
    return str.slice(0, maxLength - 3) + '...';
}

module.exports.exportTableToPdfAsync = async function (data, clientId, tableName, userName, tableSettingName = null) {
    return new Promise(async (resolve, reject) => {
        try {
            const table = tableSettingName || tableSettingMap[tableName] || tableName;
            if (!table) return reject(AppError.notFound(`No table setting mapping found for ${tableName}`));

            let settingRecord = await prisma.MST_CFG_TableSetting.findFirst({ where: { tableName: table } });
            if (!settingRecord && table !== tableName) {
                settingRecord = await prisma.MST_CFG_TableSetting.findFirst({ where: { tableName: tableName } });
            }

            let selectedFields = (settingRecord?.settings || []).filter(f => f.hide === false && f.isNested === false);
            if (selectedFields.length === 0 && data && data.length > 0) {
                const sampleRow = data[0];
                const keys = Object.keys(sampleRow).filter(k => typeof sampleRow[k] !== 'object' || sampleRow[k] === null);
                selectedFields = keys.map(k => ({ label: k, headerName: k, field: k, hide: false, isNested: false }));
            }

            if (selectedFields.length === 0) return reject(AppError.notFound('No selected fields in table setting'));

            const headers = selectedFields.map(f => f.label || f.headerName);
            const keys = selectedFields.map(f => f.field);

            const dir = path.join('reports', clientId.toString(), tableName);
            const absDirPath = path.join(__dirname, '..', '..', '..', 'files', dir);
            mkdirp.sync(absDirPath);

            // Generate the filename for the PDF with current timestamp
            const timestamp = moment().format('YYYYMMDD_HHmmss');
            const filename = `${tableName}_${timestamp}.pdf`;  // Include timestamp in the filename

            const filePath = path.join(absDirPath, filename);

            // Create PDF document (with password protection)
            const pdfPassword = `1234`;
            const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape', userPassword: pdfPassword });
            const writeStream = fs.createWriteStream(filePath);
            doc.pipe(writeStream);

            doc.fontSize(18).text(`${tableName} Master Report`, { align: 'center', underline: true });
            doc.moveDown(1);

            if (headers.length <= COLUMN_THRESHOLD) {
                // Horizontal Table Mode with scaling to prevent overlap
                const tableRows = data.map(row =>
                    keys.map(field => {
                        let value = getNestedValue(row, field) ?? '';  // Use getNestedValue here
                        if (
                            typeof value === 'string' &&
                            (field.toLowerCase().includes('date') || field.toLowerCase().includes('time'))
                        ) {
                            value = formatISTDate(value);
                        }
                        if (typeof value === 'string') value = truncateText(value, 28);
                        return value;
                    })
                );

                let columnsSize = getColumnWidths(headers, tableRows, { min: 60, max: 240, charPixel: 7 });

                const A4_LANDSCAPE_WIDTH = 842;
                const marginTotal = 40 * 2;
                const usablePageWidth = A4_LANDSCAPE_WIDTH - marginTotal;

                const totalColsWidth = columnsSize.reduce((a, b) => a + b, 0);
                if (totalColsWidth > usablePageWidth) {
                    const scale = usablePageWidth / totalColsWidth;
                    columnsSize = columnsSize.map(w => w * scale);
                }

                await doc.table(
                    { headers, rows: tableRows },
                    {
                        width: usablePageWidth,
                        columnsSize,
                        prepareHeader: () => doc.font('Helvetica-Bold').fontSize(12),
                        prepareRow: () => doc.font('Helvetica').fontSize(10),
                        columnSpacing: 2,
                        padding: 2,
                        border: { size: 0.5, color: '#000000' },
                    }
                );
            } else {
                // Vertical Mode (row-wise)
                const A4_LANDSCAPE_WIDTH = 842;
                const marginTotal = 40 * 2;
                const usableWidth = A4_LANDSCAPE_WIDTH - marginTotal;
                const labelWidth = 160;
                const gap = 12;
                const valueWidth = usableWidth - labelWidth - gap;

                data.forEach((row, idx) => {
                    doc.moveDown(0.5);
                    doc.fontSize(14).font('Helvetica-Bold').text(`Record ${idx + 1}`, { underline: true });
                    doc.moveDown(0.5);

                    headers.forEach((header, j) => {
                        const key = keys[j];
                        let value = getNestedValue(row, key) ?? '';  // Use getNestedValue here
                        if (
                            typeof value === 'string' &&
                            (key.toLowerCase().includes('date') || key.toLowerCase().includes('time'))
                        ) {
                            value = formatISTDate(value);
                        }
                        if (typeof value === 'string') value = truncateText(value, 300);

                        doc.font('Helvetica-Bold').fontSize(10)
                            .text(`${header}:`, { width: labelWidth, continued: false, align: 'left' });

                        doc.font('Helvetica').fontSize(10)
                            .text(value, { width: valueWidth, align: 'left', indent: 0, paragraphGap: 0, lineGap: 1, continued: false, lineBreak: true });

                        doc.moveDown(0.08);
                    });

                    doc.moveDown(0.8);
                });
            }

            doc.end();

            writeStream.on('finish', () => {
                const url = `/files/reports/${clientId}/${tableName}/${filename}`;
                resolve({ url, dir, filename });
            });

        } catch (err) {
            logger.error(`PDF generation failed: ${err.message}`);
            reject(err);
        }
    });
};


