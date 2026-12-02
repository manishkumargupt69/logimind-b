const ExcelJS = require('exceljs');
const fs = require('fs');
const AppError = require('../errors/AppError');

const readExcelFile = async (filePath) => {
    try {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.readFile(filePath);

        const worksheet = workbook.worksheets[0]; // First sheet
        const headers = [];
        const jsonData = [];

        worksheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1) {
                row.eachCell((cell) => headers.push(cell.value));
            } else {
                const rowData = {};
                row.eachCell((cell, colNumber) => {
                    // rowData[headers[colNumber - 1]] = cell.value;
                        const key = String(headers[colNumber - 1])
                        .toLowerCase()
                        .replace(/\*/g, "")
                        .replace(/\s+/g, '')
                        .trim();
                        rowData[key] = cell.value;
                });
                jsonData.push(rowData);
            }
        });

        fs.unlinkSync(filePath); // Delete file after reading
        return jsonData;
    } catch (error) {
        throw AppError.internal('Error reading Excel file: ' + error.message);
    }
};

module.exports = {
    readExcelFile,
};



