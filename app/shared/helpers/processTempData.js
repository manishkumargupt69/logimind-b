const prisma = require('../prisma/prisma');
const logger = require('../logging/winstonLogger')('[ProcessTempData]');
const AppError = require('../errors/AppError');

// 1. Model Resolver with unique keys
const processTypeMap = {
  onhandinventory: {
    model: prisma.OnHandInventory,
    uniqueKeys: ['itemId', 'locationId'], 
  },
};

function getModelAndUniqueKeys(type) {
  const key = type.trim().toLowerCase();
  const entry = processTypeMap[key];

  if (!entry || !entry.model || typeof entry.model.create !== 'function') {
    throw AppError.notFound(`Model not found for processType: ${type}`);
  }

  return entry;
}

// 2. Raw Data Normalizer
function normalizeKey(key) {
  return key
    .trim()
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase()) // e.g. "Item Code" → "itemCode"
    .replace(/[^a-zA-Z0-9]/g, '') // remove special characters
    .replace(/^([A-Z])/, m => m.toLowerCase()); // lowercase first letter
}

function normalizeRawData(rawData) {
  const result = {};
  for (const key in rawData) {
    const normalizedKey = normalizeKey(key);
    result[normalizedKey] = rawData[key];
  }
  return result;
}

// 3. Main Cron Function
async function processTempData() {
  logger.info('Cron Job Started: Processing TEMP data');

  const rows = await prisma.Temp.findMany({
    where: {
      status: { in: ['PENDING', 'success'] },
    },
  });

  for (const row of rows) {
    try {
      const { id, processType, rawData } = row;
      const { model, uniqueKeys } = getModelAndUniqueKeys(processType);
      const data = normalizeRawData(rawData);

      // Build unique 'where' filter for compound key
      let uniqueWhere = {};
      if (processType.toLowerCase() === 'onhandinventory') {
        uniqueWhere = {
          itemId_locationId: {
            itemId: data.itemId,
            locationId: data.locationId
          }
        };
        } else {
        // For other models,
        for (const key of uniqueKeys) {
          if (!(key in data)) {
            throw AppError.badRequest(`Unique key '${key}' is missing in data for Temp ID ${id}`);
          }
          uniqueWhere[key] = data[key];
        }
      }

      // Check if record already exists
      const existingRecord = await model.findUnique({
        where: uniqueWhere,
      });

      if (existingRecord) {
        await model.update({
          where: uniqueWhere,
          data,
        });
        logger.info(`Updated Temp ID ${id}`);
      } else {
        await model.create({
          data,
        });
        logger.info(`Created Temp ID ${id}`);
      }

      await prisma.Temp.update({
        where: { id },
        data: { status: 'migrated', errorMessage: null, updateAt: new Date() },
      });
    } catch (error) {
      logger.error(`Failed to migrate Temp ID ${row.id}: ${error.message}`);

      await prisma.Temp.update({
        where: { id: row.id },
        data: {
          status: 'error',
          errorMessage: error.message,
          updateAt: new Date(),
        },
      });
    }
  }

  logger.info('Cron Job Completed: All rows processed');
}

// 4. Call the function periodically
const cron = require('node-cron');

// Run every day at 5:00 PM
cron.schedule('0 17 * * *', processTempData);


