const prisma = require("../../../../shared/prisma/prisma");

function findStatusCode(tx, codeValue, codeType) {
    return tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: { in: [codeType, "BIDStatus", "BidStatus", "BIDSTATUS"] },
            codeValue: { equals: codeValue, mode: "insensitive" },
        },
    });
}

async function fetchBidStatuses(tx) {
    const [notInterested, interested, responded, selected, informationReceived, quotationReceived] = await Promise.all([
        findStatusCode(tx, "Not Interested", "BIDStatus"),
        findStatusCode(tx, "Interested", "BIDStatus"),
        findStatusCode(tx, "Responded", "BIDStatus"),
        findStatusCode(tx, "Selected", "BIDStatus"),
        findStatusCode(tx, "Information Received", "BIDStatus"),
        findStatusCode(tx, "Quotation Received", "BIDStatus"),
    ]);

    return { notInterested, interested, responded, selected, informationReceived, quotationReceived };
}

function findSupplierForValidation(tx, bidSupplierId) {
    return tx.OPS_BID_Supplier.findUnique({
        where: { id: bidSupplierId },
        select: {
            vendorId: true,
            bidId: true,
            interested: true,
            status: { select: { id: true, codeValue: true } },
            bid: { select: { id: true, status: { select: { id: true, codeValue: true } } } },
            bidSupplierResponses: { select: { id: true } },
        },
    });
}

function findVehicleRankingResponses(tx, bidId) {
    return tx.OPS_BID_Supplier_Response.findMany({
        where: { bidSupplier: { bidId } },
        orderBy: { price: "asc" },
    });
}

function findHandlerRankingResponses(tx, bidId) {
    return tx.OPS_BID_Supplier_Response.findMany({
        where: {
            bidSupplier: { bidId },
            tripHandlerDetailId: { not: null },
        },
        select: { id: true, price: true, tripHandlerDetailId: true },
    });
}

function findEquipmentRankingResponses(tx, bidId) {
    return tx.OPS_BID_Supplier_Response.findMany({
        where: {
            bidSupplier: { bidId },
            tripEquipmentDetailId: { not: null },
        },
        select: { id: true, price: true, tripEquipmentDetailId: true },
    });
}

function findGoodsRankingResponses(tx, bidId) {
    return tx.OPS_BID_Supplier_Response.findMany({
        where: {
            bidSupplier: { bidId },
            itemId: { not: null },
        },
        select: { id: true, price: true, itemId: true },
    });
}

function resetBidSupplierRankings(tx, bidId) {
    return tx.OPS_BID_Supplier_Response.updateMany({
        where: { bidSupplier: { bidId } },
        data: { scoreRanking: 0, ranking: "" },
    });
}

function updateBidResponseRanking(tx, id, data) {
    return tx.OPS_BID_Supplier_Response.update({
        where: { id },
        data,
    });
}

function findAssignedBids(vendorId, dateFilter, excludeCancelled = false) {
    const hasVendorId =
        vendorId !== undefined &&
        vendorId !== null &&
        String(vendorId).trim() !== "";

    const cancelledValues = ["Cancelled"];

    return prisma.OPS_BID_Header.findMany({
        where: {
            ...(hasVendorId && {
                bidSuppliers: {
                    some: {
                        vendorId: vendorId,
                        ...(excludeCancelled && {
                            status: {
                                codeValue: {
                                    notIn: cancelledValues,
                                },
                            },
                        }),
                    },
                },
            }),

            ...dateFilter,

            ...(excludeCancelled && {
                status: {
                    codeValue: {
                        notIn: cancelledValues,
                    },
                },
            }),
        },

        orderBy: {
            lastResponseDate: "asc",
        },

        select: {
            bidDate: true,
            askingPrice: true,
            tripNumber: true,
            rfqNumber: true,
            id: true,
            bidNumber: true,
            bidType: true,
            createdAt: true,
            lastResponseDate: true,

            status: {
                select: {
                    codeValue: true,
                },
            },

            bidSuppliers: {
                ...(hasVendorId && {
                    where: {
                        vendorId: vendorId,
                    },
                }),

                select: {
                    id: true,
                    vendorId: true,
                    statusId: true,
                    interested: true,
                    status: {
                        select: {
                            codeValue: true,
                        },
                    },
                },
            },

            tripHeader: {
                select: {
                    tripNumber: true,
                    id: true,
                    mode: true,
                    totalWeight: true,
                    totalVolume: true,
                    routeKm: true,
                    routeName: true,
                    source: true,
                    via: true,
                    destination: true,
                },
            },

            tripHandler: {
                select: {
                    trip: {
                        select: {
                            id: true,
                            tripNumber: true,
                            mode: true,
                            totalWeight: true,
                            totalVolume: true,
                            routeKm: true,
                            routeName: true,
                            source: true,
                            via: true,
                            destination: true,
                        },
                    },
                },
            },

            tripEquipment: {
                select: {
                    trip: {
                        select: {
                            id: true,
                            tripNumber: true,
                            mode: true,
                            totalWeight: true,
                            totalVolume: true,
                            routeKm: true,
                            routeName: true,
                            source: true,
                            via: true,
                            destination: true,
                        },
                    },
                },
            },
        },
    });
}

function findBidStatusSummarySuppliers(vendorId) {
    const hasVendorId =
        vendorId !== undefined &&
        vendorId !== null &&
        String(vendorId).trim() !== "";

    return prisma.OPS_BID_Supplier.findMany({
        where: {
            ...(hasVendorId && { vendorId }),
        },
        select: {
            statusId: true,
            bid: {
                select: {
                    bidType: true,
                    lastResponseDate: true,
                },
            },
        },
    });
}

function findStatusesByIds(statusIds) {
    return prisma.MST_GBL_GeneralCode.findMany({
        where: { id: { in: statusIds } },
        select: { id: true, codeValue: true },
    });
}

function findTripBidSummary(tripId, responseSelectFields) {
    return prisma.OPS_PE_TRIP_HEADER.findUnique({
        where: { id: tripId },
        select: {
            vendorId: true,
            vendor: { select: { name: true, code: true } },
            tripNumber: true,
            source: true,
            via: true,
            destination: true,
            mode: true,
            totalWeight: true,
            totalVolume: true,
            routeKm: true,
            routeName: true,
            startDate: true,
            endDate: true,
            legBehavior: true,
            vehicleType: { select: { vehicleType: true, capacity: true, capacityUom: true } },
            status: { select: { codeValue: true } },
            createdBy: true,
            createdAt: true,
            allocatedBy: true,
            allocatedAt: true,
            bid: {
                select: {
                    id: true,
                    bidNumber: true,
                    askingPrice: true,
                    lastResponseDate: true,
                    bidSuppliers: {
                        select: {
                            id: true,
                            vendorId: true,
                            vendor: { select: { id: true, name: true, code: true, nameCode: true, contactPerson: true } },
                            interested: true,
                            remark: true,
                            bidSupplierName: true,
                            status: { select: { codeValue: true } },
                            bidSupplierResponses: { select: responseSelectFields },
                        },
                    },
                },
            },
            selectedBidSupplierId: true,
            driverName: true,
            driverContact: true,
            driverCode: true,
            vehicleNumber: true,
            vehicleInfos: {
                select: {
                    id: true,
                    bidSupplierId: true,
                    driverName: true,
                    driverContact: true,
                    driverCode: true,
                    vehicleNumber: true,
                },
            },
            tripHandlers: {
                select: {
                    id: true,
                    ownershipType: true,
                    vendorId: true,
                    vendor: { select: { name: true, code: true } },
                    details: {
                        select: {
                            id: true,
                            handlerCount: true,
                            location: true,
                            timeFrom: true,
                            timeTo: true,
                            askingPrice: true,
                            selectedBidSupplierId: true,
                            role: { select: { roleName: true, code: true } },
                            handlerInfo: {
                                select: {
                                    id: true,
                                    employeeName: true,
                                    employeeContact: true,
                                    empCode: true,
                                    employeeId: true,
                                    vendorEmployeeId: true,
                                    bidSupplierId: true,
                                },
                            },
                        },
                    },
                    bid: {
                        select: {
                            id: true,
                            bidNumber: true,
                            askingPrice: true,
                            lastResponseDate: true,
                            bidSuppliers: {
                                select: {
                                    id: true,
                                    vendorId: true,
                                    vendor: { select: { id: true, name: true, code: true, nameCode: true, contactPerson: true } },
                                    interested: true,
                                    remark: true,
                                    bidSupplierName: true,
                                    status: { select: { codeValue: true } },
                                    bidSupplierResponses: { select: responseSelectFields },
                                },
                            },
                        },
                    },
                },
            },
            tripEquipments: {
                select: {
                    id: true,
                    ownershipType: true,
                    vendorId: true,
                    vendor: { select: { name: true, code: true } },
                    details: {
                        select: {
                            id: true,
                            quantity: true,
                            location: true,
                            timeFrom: true,
                            timeTo: true,
                            askingPrice: true,
                            selectedBidSupplierId: true,
                            equipment: { select: { id: true, nameCode: true, itemId: true } },
                            equipmentInfo: {
                                select: {
                                    id: true,
                                    operatorName: true,
                                    operatorContact: true,
                                    equipmentSrNo: true,
                                    bidSupplierId: true,
                                },
                            },
                        },
                    },
                    bid: {
                        select: {
                            id: true,
                            bidNumber: true,
                            askingPrice: true,
                            lastResponseDate: true,
                            bidSuppliers: {
                                select: {
                                    id: true,
                                    vendorId: true,
                                    vendor: { select: { id: true, name: true, code: true, nameCode: true, contactPerson: true } },
                                    interested: true,
                                    remark: true,
                                    bidSupplierName: true,
                                    status: { select: { codeValue: true } },
                                    bidSupplierResponses: { select: responseSelectFields },
                                },
                            },
                        },
                    },
                },
            },
        },
    });
}

function findPendingVehicleBidSummaries(responseSelectFields) {
    return prisma.OPS_PE_TRIP_HEADER.findMany({
        where: {
            bidId: { not: null },
            bid: {
                lastResponseDate: {
                    gt: new Date(),
                },
            },
        },
        orderBy: { createdAt: "desc" },
        select: {
            id: true,
            source: true,
            destination: true,
            mode: true,
            totalWeight: true,
            totalVolume: true,
            vehicleType: { select: { id: true, vehicleType: true } },
            bid: {
                select: {
                    id: true,
                    askingPrice: true,
                    lastResponseDate: true,
                    bidSuppliers: {
                        select: {
                            id: true,
                            vendorId: true,
                            bidSupplierName: true,
                            bidSupplierPhone: true,
                            bidSupplierEmail: true,
                        },
                    },
                },
            },
        },
    });
}

function findBidDetailsHeader(bidId, vendorId, responseSelectFields) {
    return prisma.OPS_BID_Header.findFirst({
        where: { id: bidId },
        select: {
            id: true,
            bidNumber: true,
            bidType: true,
            askingPrice: true,
            remark: true,
            lastResponseDate: true,
            bidDate: true,
            bidSuppliers: {
                where: { vendorId },
                select: {
                    id: true,
                    vendorId: true,
                    interested: true,
                    remark: true,
                    status: { select: { codeValue: true } },
                    bidSupplierResponses: { select: responseSelectFields },
                },
            },
        },
    });
}

function findRfqBidDetails(bidId) {
    return prisma.PRC_RFQ_Header.findUnique({
        where: { bidId },
        select: {
            rfqNumber: true,
            rfqDate: true,
            lastResponseDate: true,
            rfqContactName: true,
            rfqContactEmail: true,
            rfqContactPhone: true,
            status: { select: { codeValue: true } },
            department: { select: { nameCode: true } },
            deliveryLocation: { select: { nameCode: true } },
            rfqItem: {
                select: {
                    id: true,
                    itemDescription: true,
                    quantity: true,
                    uom: true,
                    specifications: true,
                    expectedDeliveryDate: true,
                    item: { select: { id: true, nameCode: true } },
                },
            },
        },
    });
}

function findTripBidDetails(bidId, bidType, bidSupplierId) {
    return prisma.OPS_PE_TRIP_HEADER.findFirst({
        where: bidType === "VEHICLE"
            ? { bid: { id: bidId } }
            : bidType === "HANDLER"
                ? { tripHandlers: { some: { bid: { id: bidId } } } }
                : { tripEquipments: { some: { bid: { id: bidId } } } },
        select: {
            id: true,
            tripNumber: true,
            source: true,
            via: true,
            destination: true,
            startDate: true,
            tripPlanStartDate: true,
            endDate: true,
            mode: true,
            legBehavior: true,
            driverCode: true,
            driverName: true,
            driverContact: true,
            vehicleNumber: true,
            selectedBidSupplierId: true,
            status: { select: { codeValue: true } },
            vehicleType: { select: { vehicleType: true } },
            tripSheet: {
                select: {
                    tripSheetNumber: true,
                    vehicle: { select: { vehicleNumber: true } },
                    driver: { select: { name: true, code: true } },
                },
            },
            bookingJobs: { select: { totalWeight: true, totalVolume: true } },
            vehicleInfos: {
                where: { bidSupplierId: bidSupplierId || "" },
                select: {
                    driverName: true,
                    driverContact: true,
                    driverCode: true,
                    vehicleNumber: true,
                },
            },
            tripHandlers: {
                where: bidType === "HANDLER" ? { bid: { id: bidId } } : { id: undefined },
                select: {
                    id: true,
                    ownershipType: true,
                    details: {
                        select: {
                            id: true,
                            handlerCount: true,
                            location: true,
                            timeFrom: true,
                            timeTo: true,
                            askingPrice: true,
                            roleId: true,
                            selectedBidSupplierId: true,
                            role: { select: { roleName: true, code: true } },
                            handlerInfo: {
                                where: { bidSupplierId: bidSupplierId || "" },
                                select: {
                                    id: true,
                                    employeeName: true,
                                    employeeContact: true,
                                    empCode: true,
                                    employeeId: true,
                                    vendorEmployeeId: true,
                                },
                            },
                        },
                    },
                },
            },
            tripEquipments: {
                where: bidType === "EQUIPMENT" ? { bid: { id: bidId } } : { id: undefined },
                select: {
                    id: true,
                    ownershipType: true,
                    details: {
                        select: {
                            id: true,
                            quantity: true,
                            location: true,
                            timeFrom: true,
                            timeTo: true,
                            askingPrice: true,
                            selectedBidSupplierId: true,
                            equipment: { select: { id: true, nameCode: true, itemId: true } },
                            equipmentInfo: {
                                where: { bidSupplierId: bidSupplierId || "" },
                                select: {
                                    id: true,
                                    operatorName: true,
                                    operatorContact: true,
                                    equipmentSrNo: true,
                                },
                            },
                        },
                    },
                },
            },
        },
    });
}

function findBidSupplierForResponse(tx, bidId, vendorId) {
    return tx.OPS_BID_Supplier.findFirst({
        where: { bidId, vendorId },
        select: {
            id: true,
            vendorId: true,
            bidId: true,
            interested: true,
            status: { select: { id: true, codeValue: true } },
            bid: {
                select: {
                    id: true,
                    bidType: true,
                    status: { select: { id: true, codeValue: true } },
                    tripHeader: { select: { id: true, ownershipType: true } },
                    tripHandler: {
                        select: {
                            id: true,
                            ownershipType: true,
                            details: { select: { id: true, handlerInfo: { select: { id: true } } } },
                            trip: { select: { id: true } },
                        },
                    },
                    tripEquipment: {
                        select: {
                            id: true,
                            ownershipType: true,
                            details: { select: { id: true, equipmentInfo: { select: { id: true } } } },
                            trip: { select: { id: true } },
                        },
                    },
                    rfqHeader: { select: { id: true, rfqItem: { select: { id: true } } } },
                },
            },
            bidSupplierResponses: { select: { id: true, price: true } },
        },
    });
}

module.exports = {
    findStatusCode,
    fetchBidStatuses,
    findSupplierForValidation,
    findVehicleRankingResponses,
    findHandlerRankingResponses,
    findEquipmentRankingResponses,
    findGoodsRankingResponses,
    resetBidSupplierRankings,
    updateBidResponseRanking,
    findAssignedBids,
    findBidStatusSummarySuppliers,
    findStatusesByIds,
    findTripBidSummary,
    findPendingVehicleBidSummaries,
    findBidDetailsHeader,
    findRfqBidDetails,
    findTripBidDetails,
    findBidSupplierForResponse,
};
