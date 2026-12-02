const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');

const tripAdvanceBudgetMatrixService = {};

function validateInput(body) {
  if (
    (!body.vehicleNumber && !body.vehicleTypeId) ||
    (body.vehicleNumber && body.vehicleTypeId)
  ) {
    throw AppError.badRequest(
      "Either vehicleNumber OR vehicleTypeId must be provided (only one)."
    );
  }
}

async function checkOverlap(body, excludeId = null) {

  const newFromDate = new Date(body.effectiveDateFrom);
  const newToDate = body.effectiveDateTo
    ? new Date(body.effectiveDateTo)
    : new Date("9999-12-31T23:59:59Z"); 

  const where = {
    AND: [
        {serviceTypeId: body.serviceTypeId },
        {fromZoneId: body.fromZoneId },
        {toZoneId: body.toZoneId },
        {loadStatus : body.loadStatus},

      // Vehicle OR Vehicle Type 
      body.vehicleNumber
        ? { vehicleNumber: body.vehicleNumber }
        : { vehicleTypeId: body.vehicleTypeId },

      // Date overlap 
      { effectiveDateFrom: { lte: newToDate } },
      {
        OR: [
          { effectiveDateTo: null },
          { effectiveDateTo: { gte: newFromDate } }
        ]
      },

      // Weight overlap 
      { grWtFrom: { lte: (body.grWtTo || 0)}},
      { grWtTo: { gte: (body.grWtFrom || 0)}}
    ]
  };

  if (excludeId) {
    where.AND.push({ id: { not: excludeId } });
  }

  const overlap = await prisma.MST_FLT_Budget_Matrix.findFirst({ where });

  if (overlap) {
    throw AppError.badRequest("Overlapping Trip Advance Budget Matrix record exists.");
  }
}

tripAdvanceBudgetMatrixService.create = async (body) => {
  try {
    return await prisma.$transaction(async (tx) => {
      validateInput(body);
      await checkOverlap(body);
      const result = await tx.MST_FLT_Budget_Matrix.create({ data: body });
      return {
        message: "Trip Advance Budget Matrix created successfully",
        data: result,
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, 'TripAdvanceBudgetMatrix', 'create');
  }
};

tripAdvanceBudgetMatrixService.update = async (id, body) => {
  try {
    return await prisma.$transaction(async (tx) => {
      validateInput(body);
      await checkOverlap(body, id);
      const result = await tx.MST_FLT_Budget_Matrix.update({ where: { id }, data: body });
      return {
        message: "Trip Advance Budget Matrix updated successfully",
        data: result,
      };
    });
  } catch (err) {
    throw commonErrorHandler(err, 'MST_FLT_Budget_Matrix', 'update');
  }
};

module.exports = tripAdvanceBudgetMatrixService;

