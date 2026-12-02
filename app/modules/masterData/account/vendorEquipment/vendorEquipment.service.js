const vendorEquipmentService = {};
const prisma = require("../../../../shared/prisma/prisma");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');


vendorEquipmentService.addVendorEquipment = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {

            if (!body.quantity || body.quantity <= 0) {
                throw AppError.badRequest("Quantity must be greater than zero");
            }

            if (Array.isArray(body.serials) && body.serials.length > 0) {
                if (body.serials.length !== body.quantity) {
                    throw AppError.badRequest("Number of serials must match the quantity");
                }

                const existingSerials = await tx.MST_ACT_Vendor_Equipment_Serial.findMany({
                    where: { serialNumber: { in: body.serials } },
                });

                if (existingSerials.length > 0) {
                    const existingSerialNumbers = existingSerials.map(existingSerial => existingSerial.serialNumber).join(", ");
                    throw AppError.badRequest(`The following serial numbers already exist: ${existingSerialNumbers}`);
                }

                body.serials = {
                    create: body.serials.map((serialNumber) => ({ serialNumber })),
                };
            }

            const created = await tx.MST_ACT_Vendor_Equipment.create({
                data: body,
            });

            return {
                message: "Vendor equipment added successfully",
                data: created,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'VendorEquipment', 'addVendorEquipment');
    }
};

vendorEquipmentService.updateVendorEquipment = async (body, id) => {
    try {
        return await prisma.$transaction(async (tx) => {

            const existingEquipment = await tx.MST_ACT_Vendor_Equipment.findUnique({
                where: { id },
            });

            if (!existingEquipment) {
                throw AppError.notFound("Vendor equipment not found");
            }

            if (!body.quantity || body.quantity <= 0) {
                throw AppError.badRequest("Quantity must be greater than zero");
            }

            if (Array.isArray(body.serials) && body.serials.length > 0) {
                if (body.serials.length !== body.quantity) {
                    throw AppError.badRequest("Number of serials must match the quantity");
                }

                body.serials = {
                    deleteMany: {},
                    create: body.serials.map((serialNumber) => ({ serialNumber })),
                };
            }

            const updated = await tx.MST_ACT_Vendor_Equipment.update({
                where: { id },
                data: body,
            });

            return {
                message: "Vendor equipment updated successfully",
                data: updated,
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, 'VendorEquipment', 'updateVendorEquipment');
    }
};

module.exports = vendorEquipmentService;

