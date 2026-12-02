const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;

    return new Date(val).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

const fetchOrmForPrint = (id, clientId, isSuperAdmin) =>
    prisma.FLT_ORM_Header.findFirst({
        where: {
            id,
            ...(!isSuperAdmin ? { clientId } : {}),
        },

        include: {

            ormType: {
                select: {
                    codeValue: true,
                },
            },

            ormNature: {
                select: {
                    codeValue: true,
                },
            },

            status: {
                select: {
                    codeValue: true,
                },
            },

            vehicle: {
                select: {
                    vehicleNumber: true,
                },
            },

            maintenanceSupervisor: {
                select: {
                    name: true,
                    
                },
            },

            nearestCity: {
                select: {
                    name: true,
                },
            },

            branch: {
                select: {
                    branchName: true,
                },
            },

            workGroup: {
                select: {
                    itemSubGroupName: true,
                },
            },

            workItem: {
                select: {
                    itemName: true,
                    nameCode: true,
                },
            },

            fleetTraffic: {
                select: {
                    fleetTrafficName: true,
                },
            },

            tripSheet: {
                select: {
                    tripSheetNumber: true,
                },
            },
            driver: {
    select: {
        name: true,
        mobile: true,
    },
},

            trip: {
                include: {
                    status: {
                        select: {
                            codeValue: true,
                        },
                    },
                },
            },

            parts: {
                include: {
                    itemGroup: true,
                    itemSubGroup: true,
                    item: true,
                    ormPartSerials: true,
                },
            },
        },
    });

    const mapOrmToTemplate = (orm) => ({

    ormNumber: orm.ormNumber,

    ormType: orm.ormType?.codeValue,

    ormLocation: orm.ormPlace,

    nearestCity: orm.nearestCity?.name,

    workGroup: orm.workGroup?.itemSubGroupName,

    workItem: orm.workItem?.nameCode,

    ormNature: orm.ormNature?.codeValue,

    ormDate: fmtDate(orm.ormDate),

    requestedAmount: orm.approxAmount,

    approvedAmount: orm.approvedAmount,

    currentGPSLocation: orm.currentGPSLocation,

    nearestBranch:
        orm.branch?.branchName ||
        orm.nearestBranch,

    tripStatus:
        orm.trip?.status?.codeValue ||
        orm.status?.codeValue,

    vehicleNumber:
        orm.vehicle?.vehicleNumber,

    maintenanceSupervisor:
        orm.maintenanceSupervisorName,

    tripSheetNumber:
        orm.tripSheet?.tripSheetNumber ||
        orm.tripsheetNo,

    tripNumber:
        orm.trip?.tripNumber,

    driverName:
        orm.driverName,

    driverMobile:
        orm.driver?.mobile ||
        orm.driverMobile,

    fleetTraffic:
        orm.fleetTraffic?.fleetTrafficName,

    driverComments:
        orm.driverComments,

    fleetSupervisorRemarks:
        orm.fleetSupervisorRemarks,

    maintenanceSupervisorRemarks:
        orm.maintenanceSupervisorRemarks,

    parts: (orm.parts || []).map((part) => ({
        itemGroup:
            part.itemGroup?.itemGroupName,
        itemSubGroup:
            part.itemSubGroup?.itemSubGroupName,
        itemName:
            part.item?.itemName,
        equipmentQuantity:
            part.qty,
        oldPartsRequired:
            part.oldPartsReturnRequired,
        serialNo:
            (part.ormPartSerials || []).map((s) => s.serialNo).filter(Boolean).join(", ") || "-",
    })),

    

});

const printOrm = async (req) => {

    const id = req.params.id || req.body.id;

    const orm = await fetchOrmForPrint(
        id,
        req.user.clientId,
        req.user.role === "Super Admin"
    );

    if (!orm) {
        throw AppError.notFound("ORM not found");
    }

    const data = mapOrmToTemplate(orm);

    return renderPrint("orm", data);
};

module.exports = {
    printOrm,
};