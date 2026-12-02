const scheduleService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonHandler = require('../../../../shared/errors/commonErrorHandler');
const commonUtil = require("../../../../shared/helpers/commonUtil");
const AppError = require('../../../../shared/errors/AppError');

scheduleService.addSchedule = async (body) => {
  try {
    return await prisma.$transaction(async (tx) => { 
      body.scheduleNumber = await commonUtil.autoGenerateCode(
        "MST_OPS_Schedule",
        "SCH",
        "scheduleNumber",
        body.clientId,
        body.companyId
      );

      if (body.fromShipPointId === body.toShipPointId) {
        throw AppError.badRequest("From and To Ship Point cannot be the same");
      }
      if (body.capacity <= 0) {
        throw AppError.badRequest("Capacity must be greater than zero");
      }

      const hasAtLeastOneDay = [
        body.monday,
        body.tuesday,
        body.wednesday,
        body.thursday,
        body.friday,
        body.saturday,
        body.sunday,
      ].some(Boolean);

      if (!hasAtLeastOneDay) {
        throw AppError.badRequest("At least one weekday must be selected");
      }

      const dayConditions = {
        OR: [
          { monday: body.monday },
          { tuesday: body.tuesday },
          { wednesday: body.wednesday },
          { thursday: body.thursday },
          { friday: body.friday },
          { saturday: body.saturday },
          { sunday: body.sunday },
        ].filter(d => Object.values(d)[0] === true)
      };

      // Overlapping check
      const overlappingSchedule = await tx.MST_OPS_Schedule.findFirst({
        where: {
          transportModeId: body.transportModeId,
          carrierId: body.carrierId,
          fromShipPointId: body.fromShipPointId,
          toShipPointId: body.toShipPointId,
          ...dayConditions
        }
      });

      if (overlappingSchedule) {
        throw AppError.badRequest("A schedule already exists in this time range for the selected route and transport mode.");
      }

      const newSchedule = await tx.MST_OPS_Schedule.create({
        data: body,
      });
      return {
        message: "Schedule created successfully",
        data: newSchedule,
      };
    });
  } catch (err) {
    throw commonHandler(err,'ScheduleMaster','addSchedule');
  }
};
  

scheduleService.updateSchedule = async (id, body) => {
  try {
    return await prisma.$transaction(async (tx) => { 
      const existingSchedule = await tx.MST_OPS_Schedule.findFirst({
        where: { id },
      });
      if (!existingSchedule) {
        throw AppError.notFound("Schedule data does not exist");
      }
      const dayConditions = {
        OR: [
          { monday: body.monday },
          { tuesday: body.tuesday },
          { wednesday: body.wednesday },
          { thursday: body.thursday },
          { friday: body.friday },
          { saturday: body.saturday },
          { sunday: body.sunday },
        ].filter(d => Object.values(d)[0] === true)
      };

      // Overlapping check
      const overlappingSchedule = await tx.MST_OPS_Schedule.findFirst({
        where: {
          transportModeId: body.transportModeId,
          carrierId: body.carrierId,
          fromShipPointId: body.fromShipPointId,
          toShipPointId: body.toShipPointId,
          id: { not: id },
          ...dayConditions
        }
      });

      if (overlappingSchedule) {
        throw AppError.badRequest("A schedule already exists in this time range for the selected route and transport mode.");
      }
      const updatedSchedule = await tx.MST_OPS_Schedule.update({
        where: { id },
        data: body,
      });
      return {
        message: "Schedule updated successfully",
        data: updatedSchedule,
      };
    });
    }  catch (err) {
    throw commonHandler(err,'ScheduleMaster','updateSchedule');
  } 
}


module.exports = scheduleService;

