const router = require('express').Router();
const excelService = require('../../shared/reporting/excelService');
const {requestHandler} = require("../../shared/http/reqHandler");
const { getLabel, resolveLang, Label } = require('../../../labels/label');
const {uploadExcel} = require('../../shared/files/multerUploader');
const prisma = require('../../shared/prisma/prisma');
const AppError = require('../../shared/errors/AppError');

// POST /api/upload
router.post('/upload', uploadExcel('file'), requestHandler(async (req) => {
        const { file } = req;
        const lang = req.cookies?.lang || 'en';
        const processType = req.body.processType;

        if (!file) {
            throw AppError.badRequest(getLabel(lang, Label.FILE_NOT_FOUND));
        }

        const stagingRows = [];

        const spreadsheetRows = await excelService.readExcelFile(file.path);

        for (const row of spreadsheetRows) {
            stagingRows.push({ processType, rawData: row });
        }
        if (stagingRows.length === 0) {
            throw AppError.notFound(getLabel(lang, Label.DATA_NOT_FOUND));
        }
        await prisma['Temp'].createMany({data:stagingRows})
    })
);

module.exports = router;


