const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const { renderPrint } = require('../../../../shared/print/templateEngine');

const fmtDate = (val) => {
    if (!val) return null;
    return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const fetchJobSheetForPrint = (id, clientId, isSuperAdmin) =>
    prisma.FLT_JobSheet_Header.findFirst({where: {id,...(!isSuperAdmin ? { clientId } : {}),},include: {
            type: {select: {codeValue: true
                }},

            status: {select: {codeValue: true}},
            store: {select: {storeName: true}},

            driverComplaints: {include: {
                    workGroup: {select: { itemSubGroupName: true }},
                    workItem: {select: {
                            itemName: true,itemCode: true,nameCode: true}
                    }}
            },
            tyreSupervisor: {select: { name: true }},

            preventiveMaintenances: {include: {
                    workGroup: {select: { itemSubGroupName: true }},
                    workItem: {select: {
                            itemName: true,itemCode: true,nameCode: true}
                    },
                    scheduleDetail: {select: {
                            everyRunKm: true,periodDays: true,mandatory: true
                        }},
                     mechanics: {select: { name: true }}
                    }
            },

            materialRequirements: {include: {
                    itemGroup: true,itemSubGroup: true,item: true}
            },

            ormDetails:{include:{orm:{include:{
                            parts:{include:{
                                    itemGroup: true,itemSubGroup: true,item: true}}}}}
            },
            mechanics: {
                include: {
                    workItem: true,
                    mechanic: {
                        select: {
                            workGroupId: true,
                            skillMatrix: {
                                where: { toDate: null },
                                select: {
                                    workSubGroupId: true,          
                                    skillLevel: { select: { codeValue: true } },
                                    workSubGroup: { select: { itemSubGroupName: true } }
                                }
                            }
                        }
                    }
                }
            }
               }
    });

const mapJobSheetToTemplate = (js,driverCounsellings=[]) => ({
    jobSheetNumber: js.jobSheetNumber,
    vehicleNumber: js.vehicleNumber,
    locationName: js.locationName,
    typeName: js.type?.codeValue || null,
    type: js.type,
    status: js.status,
    selectedStore: js.store?.storeName || null,
    lastJobSheetNo: js.lastJobSheetNo,
    addKmRun: js.addKmRun,
    workshopType: js.workshopType,
    driverName: js.driverName,
    driverMobile: js.driverMobile,
    supervisorName: js.supervisorName,
    tyreSupervisorName: js.tyreSupervisor?.name || null,
    bodySupervisorName: js.bodySupervisorName || null,
    modelName: js.modelName,
    totalTyres: js.totalTyres,
    licenseNumber: js.licenseNumber,
    licenseValidTill: fmtDate(js.licenseValidTill),
    prevKmReading: js.prevKmReading,
    kmReading: js.kmReading,
    kmRun: js.kmRun,
    vehicleInDate: fmtDate(js.vehicleInDate),
    vehicleOutDate: fmtDate(js.vehicleOutDate),
    actualCompletionDate: fmtDate(js.actualCompletionDate),
    expectedCompletionDate: fmtDate(js.expectedCompletionDate),
    remarks: js.remarks,
    createdBy: js.createdBy,
    driverComplaints: js.driverComplaints || [],
    preventiveMaintenances: js.preventiveMaintenances || [],
    ormDetails: (js.ormDetails || []).map(detail => ({
        ...detail,
        items: (detail.orm?.parts || []).map(part=> ({
            itemSubGroup: part.itemSubGroup?.itemSubGroupName,
            itemName: part.item?.itemName,
            equipmentQuantity: part.qty,
            oldPartsRequired: part.oldPartsReturnRequired

        }))

    })),
    mechanics: (js.mechanics || []).map(m => ({
        ...m,
        mechanic: m.mechanic ? {
            ...m.mechanic,
            skillMatrix: (m.mechanic.skillMatrix || []).filter(
                sm => sm.workSubGroupId === m.workSubGroupId
            ).map(sm => ({
                ...sm,
                workSubGroup: sm.workSubGroup ? {
                    ...sm.workSubGroup,
                    description: sm.workSubGroup.itemSubGroupName
                } : null
            }))
        } : null
    })),
    materialRequirements: (js.materialRequirements || []).map(mr => ({
    ...mr,
    approxTotalAmount: mr.approxTotalAmount != null 
        ? Number(mr.approxTotalAmount).toFixed(2) 
        : null
})),
    missedPreventiveMaintenances: (js.preventiveMaintenances || []).filter(
        item => item.isPreventive && item.isRemoved
    ),
       driverCounsellings: driverCounsellings.map(dc => ({
        incidentDate: fmtDate(dc.incidentDate),
        docNumber: dc.docNumber,
        counsellingType: dc.docType?.codeValue || null,
        fleetName: dc.fleetName,
        remarks: dc.remarks
    })),
    copies: ['Office Copy', 'Driver Copy'],
});

const printJobSheet = async (req) => {
    const id = req.params.id || req.body.id;
    if (!id) throw AppError.badRequest('JobSheet id is required');

    const isSuperAdmin = req.user.role === 'Super Admin';
    const js = await fetchJobSheetForPrint(id, req.user.clientId, isSuperAdmin);
    if (!js) throw AppError.notFound('JobSheet not found');

    const driverCounsellings = js.vehicleId
    ? await prisma.FLT_Driver_Counselling.findMany({
          where: {
              vehicleId: js.vehicleId,   
              ...(!isSuperAdmin ? { clientId: req.user.clientId } : {})
          },
          include: {
              docType: { select: { codeValue: true } }
          },
          orderBy: { incidentDate: 'desc' }
      })
    : [];



    const data = mapJobSheetToTemplate(js, driverCounsellings);
    console.log('driverId:', js.driverId, '| records found:', driverCounsellings.length);
    return renderPrint('jobsheet', data);
};

module.exports = { printJobSheet };
