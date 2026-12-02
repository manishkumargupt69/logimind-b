const eWayBillRepository = require("./ewayBill.repository");
const {
    prepareIncomingEWayBillData,
    buildAuditChangeLog,
    buildNestedPersistenceData,
} = require("./ewayBill.mapper");
const logger = require('../../../shared/logging/winstonLogger')('[EWayBillService]');

const eWayBillService = {};

eWayBillService.addEWayBill = async (prisma, body) => {
    try {
        if (body.event !== "ewaybill_create" && body.event !== "ewaybill_update") {
            return true;
        }

        logger.info(`Processing eWayBill event ${body.event} for ewbNo ${body?.data?.ewbNo || 'unknown'}`);

        const existing = await eWayBillRepository.findExistingEWayBill(prisma, body.data.ewbNo);
        const normalizedData = prepareIncomingEWayBillData(body);
        const changeLog = buildAuditChangeLog(existing, normalizedData);

        await prisma.$transaction(async (tx) => {
            if (existing) {
                await eWayBillRepository.updateEWayBill(
                    tx,
                    existing.id,
                    buildNestedPersistenceData(normalizedData, true),
                );
            } else {
                await eWayBillRepository.createEWayBill(
                    tx,
                    buildNestedPersistenceData(normalizedData, false),
                );
            }

            await eWayBillRepository.createAuditLogs(tx, changeLog);
        });

        return true;
    } catch (err) {
        logger.error(`Failed to process eWayBill ${body?.data?.ewbNo || 'unknown'}: ${err.message}`);
        throw err;
    }
};

eWayBillService.getAllEWayBill = async (prisma, query) => {
    try {
        let { page, limit } = query;
        page = Number(page);
        limit = Number(limit);
        const offset = (page - 1) * limit;

        const eWayBills = await eWayBillRepository.findAllEWayBills(prisma, offset, parseInt(limit, 10));
        const eWayBillCount = await eWayBillRepository.countEWayBills(prisma);

        return {
            EWayBill: eWayBills,
            totalPages: Math.ceil(eWayBillCount / limit),
            currentPage: parseInt(page, 10),
        };
    } catch (err) {
        throw err;
    }
};

module.exports = eWayBillService;
