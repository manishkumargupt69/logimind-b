const prisma = require("../../../../shared/prisma/prisma");
const bidService = {};
const bidRepository = require("./bid.repository");
const AppError = require('../../../../shared/errors/AppError');
const {
    formatSupplier,
    mapBidHeaderInfo,
    mapSupplierForSummary,
    mapListBids,
    mapBidStatusSummary,
    groupRecordsByField,
    buildSequentialRankingUpdates,
    buildDenseRankingUpdates,
    mapBidSummary,
    mapPendingVehicleBids,
    mapBidBase,
    mapRfqBidDetails,
    mapVehicleBidDetails,
    mapHandlerBidDetails,
    mapEquipmentBidDetails,
    mapVehicleBidResponseCreateData,
    mapHandlerBidResponseCreateData,
    mapHandlerInfoCreateData,
    mapEquipmentBidResponseCreateData,
    mapEquipmentInfoCreateData,
    mapGoodsBidResponseCreateData,
} = require("./bid.mapper");

const BID_STATUS  = { NOT_INTERESTED: "Not Interested", INTERESTED: "Interested", RESPONDED: "Responded", SELECTED: "Selected" };
const TRIP_STATUS = { QUOTATION_RECEIVED: "Quotation Received", QUOTATION_CONFIRMED: "Quotation Confirmed" };
const CODE_TYPES  = { BID: "BIDStatus", RFQ: "RFQStatus" };

const RESPONSE_SELECT_FIELDS = {
    id: true, price: true, remarks: true,
    ranking: true, scoreRanking: true,
    responseDate: true, tripHandlerDetailId: true, tripEquipmentDetailId: true
};

const getStatusCode = bidRepository.findStatusCode;
const fetchBidStatuses = bidRepository.fetchBidStatuses;

const validateAndGetSupplier = async (tx, bidSupplierId, type) => {
    const supplier = await bidRepository.findSupplierForValidation(tx, bidSupplierId);
    if (!supplier)                              throw AppError.notFound(`${type} BID Supplier not found`);
    const isBidCancelled = String(supplier.bid?.status?.codeValue || "").toLowerCase() === "cancelled";
    const isSupplierCancelled = String(supplier.status?.codeValue || "").toLowerCase() === "cancelled";
    if (isBidCancelled || isSupplierCancelled) throw AppError.unprocessable(`${type} BID is cancelled and cannot be selected`);
    if (supplier.interested === false)          throw AppError.unprocessable(`${type} supplier is not interested`);
    if (!supplier.bidSupplierResponses?.length) throw AppError.unprocessable(`${type} supplier has not submitted a quote yet`);
    return supplier;
};

const applyRankingUpdates = async (tx, updates) => {
    for (const update of updates) {
        await bidRepository.updateBidResponseRanking(tx, update.id, {
            scoreRanking: update.scoreRanking,
            ranking: update.ranking,
        });
    }
};

const updateBidSupplierStatus = (tx, bidSupplierId, interested, remark, statusId) => {
    const data = {
        interested,
        remark: remark || null,
    };
    if (statusId) {
        data.statusId = statusId;
    }
    return tx.OPS_BID_Supplier.update({
        where: { id: bidSupplierId },
        data,
    });
};

const clearBidSupplierResponses = (tx, bidSupplierId) => {
    return tx.OPS_BID_Supplier_Response.deleteMany({
        where: { bidSupplierId },
    });
};

const syncVehicleInfo = async (tx, tripId, bidSupplierId, body) => {
    if (!tripId || (!body.driverName && !body.vehicleNumber)) return;

    await tx.OPS_PE_Trip_Vehicle_Info.deleteMany({
        where: { tripId, bidSupplierId },
    });

    await tx.OPS_PE_Trip_Vehicle_Info.create({
        data: {
            tripId,
            bidSupplierId,
            driverName: body.driverName || null,
            driverContact: body.driverContact || null,
            driverCode: body.driverCode || null,
            vehicleNumber: body.vehicleNumber || null,
        },
    });

    const trip = await tx.OPS_PE_TRIP_HEADER.findUnique({
        where: { id: tripId },
        select: { selectedBidSupplierId: true },
    });

    if (trip?.selectedBidSupplierId === bidSupplierId) {
        await tx.OPS_PE_TRIP_HEADER.update({
            where: { id: tripId },
            data: {
                driverName: body.driverName || null,
                driverContact: body.driverContact || null,
                driverCode: body.driverCode || null,
                vehicleNumber: body.vehicleNumber || null,
            },
        });
    }
};

const isUuidString = (id) => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

const syncHandlerInfo = async (tx, bidSupplierId, responses) => {
    for (const response of responses || []) {
        if (!response.handlerInfo?.length) continue;

        const vendorEmpIds = new Set();
        const empIds = new Set();
        response.handlerInfo.forEach((info) => {
            if (info.vendorEmployeeId) {
                if (isUuidString(info.vendorEmployeeId)) vendorEmpIds.add(info.vendorEmployeeId);
                else info.vendorEmployeeId = null;
            }
            if (info.employeeId) {
                if (isUuidString(info.employeeId)) empIds.add(info.employeeId);
                else info.employeeId = null;
            }
        });

        const validVendorEmpIds = new Set();
        if (vendorEmpIds.size > 0) {
            const found = await tx.MST_ACT_Vendor_Team.findMany({
                where: { id: { in: Array.from(vendorEmpIds) } },
                select: { id: true },
            });
            found.forEach((row) => validVendorEmpIds.add(row.id));
        }

        const validEmpIds = new Set();
        if (empIds.size > 0) {
            const found = await tx.MST_ADM_Employee.findMany({
                where: { id: { in: Array.from(empIds) } },
                select: { id: true },
            });
            found.forEach((row) => validEmpIds.add(row.id));
        }

        response.handlerInfo.forEach((info) => {
            if (info.vendorEmployeeId && !validVendorEmpIds.has(info.vendorEmployeeId)) {
                info.vendorEmployeeId = null;
            }
            if (info.employeeId && !validEmpIds.has(info.employeeId)) {
                info.employeeId = null;
            }
        });

        await tx.OPS_PE_Trip_Handler_Info.deleteMany({
            where: {
                bidSupplierId,
                tripHandlerDetailId: response.tripHandlerDetailId,
            },
        });

        await tx.OPS_PE_Trip_Handler_Info.createMany({
            data: mapHandlerInfoCreateData(bidSupplierId, response),
        });
    }
};

const syncEquipmentInfo = async (tx, bidSupplierId, responses) => {
    for (const response of responses || []) {
        if (!response.equipmentInfo?.length) continue;

        await tx.OPS_PE_Trip_Equipment_Info.deleteMany({
            where: {
                bidSupplierId,
                tripEquipmentDetailId: response.tripEquipmentDetailId,
            },
        });

        await tx.OPS_PE_Trip_Equipment_Info.createMany({
            data: mapEquipmentInfoCreateData(bidSupplierId, response),
        });
    }
};

const recalculateBidSupplierRanking = async (tx, bidId, bidType) => {
    if (!bidType) return;

    if (bidType === "VEHICLE") {
        const responses = await bidRepository.findVehicleRankingResponses(tx, bidId);
        await bidRepository.resetBidSupplierRankings(tx, bidId);
        await applyRankingUpdates(tx, buildSequentialRankingUpdates(responses));
        return;
    }

    if (bidType === "HANDLER") {
        const responses = await bidRepository.findHandlerRankingResponses(tx, bidId);
        const groupedResponses = groupRecordsByField(responses, "tripHandlerDetailId");
        await bidRepository.resetBidSupplierRankings(tx, bidId);
        for (const records of Object.values(groupedResponses)) {
            await applyRankingUpdates(tx, buildSequentialRankingUpdates(records));
        }
        return;
    }

    if (bidType === "EQUIPMENT") {
        const responses = await bidRepository.findEquipmentRankingResponses(tx, bidId);
        const groupedResponses = groupRecordsByField(responses, "tripEquipmentDetailId");
        await bidRepository.resetBidSupplierRankings(tx, bidId);
        for (const records of Object.values(groupedResponses)) {
            await applyRankingUpdates(tx, buildSequentialRankingUpdates(records));
        }
        return;
    }

    if (bidType === "GOODS_AND_SERVICES") {
        const responses = await bidRepository.findGoodsRankingResponses(tx, bidId);
        const groupedResponses = groupRecordsByField(responses, "itemId");
        await bidRepository.resetBidSupplierRankings(tx, bidId);
        for (const records of Object.values(groupedResponses)) {
            await applyRankingUpdates(tx, buildDenseRankingUpdates(records));
        }
    }
};

bidService.listBids = async ({ responded, vendorId }) => {
    const now = new Date();
    
    const hasVendorId =
        vendorId !== undefined &&
        vendorId !== null &&
        String(vendorId).trim() !== "";

    if (responded === true) {
        const cancelledSupplierCondition = hasVendorId
            ? [
                  {
                      bidSuppliers: {
                          some: {
                              vendorId,
                              status: {
                                  codeValue: "Cancelled",
                              },
                          },
                      },
                  },
              ]
            : [];

        const bids = await bidRepository.findAssignedBids(
            vendorId,
            {
                OR: [
                    {
                        lastResponseDate: {
                            lt: now,
                        },
                    },
                    {
                        status: {
                            codeValue: "Cancelled",
                        },
                    },
                    ...cancelledSupplierCondition,
                ],
            },
            false
        );

        const updatedBids = mapListBids(bids, vendorId);

        return {
            message: "Supplier assigned bids",
            data: {
                totalRecords: updatedBids.length,
                data: updatedBids,
            },
        };
    }

    if (responded === false) {
        const bids = await bidRepository.findAssignedBids(
            vendorId,
            {
                lastResponseDate: {
                    gt: now,
                },
            },
            true
        );

        let updatedBids = mapListBids(bids, vendorId);

        updatedBids = updatedBids.filter((bid) => {
            const status = String(
                bid.bidStatus || bid.status || ""
            ).toLowerCase();

            const supplierStatus = String(
                bid.supplierInfo?.status || ""
            ).toLowerCase();

            return (
                status !== "cancelled" &&
                supplierStatus !== "cancelled"
            );
        });

        return {
            message: "Supplier assigned bids",
            data: {
                totalRecords: updatedBids.length,
                data: updatedBids,
            },
        };
    }

    // responded is neither true nor false
    const bids = await bidRepository.findAssignedBids(
        vendorId,
        {},
        false
    );

    const updatedBids = mapListBids(bids, vendorId);

    return {
        message: "Supplier assigned bids",
        data: {
            totalRecords: updatedBids.length,
            data: updatedBids,
        },
    };
};

bidService.getBidDetails = async ({ bidId, vendorId }) => {
    const bid = await bidRepository.findBidDetailsHeader(bidId, vendorId, {
        ...RESPONSE_SELECT_FIELDS,
        itemId: true,
    });

    if (!bid) throw AppError.notFound("Bid not found or not assigned to this vendor");

    const supplier = bid.bidSuppliers?.[0] || null;
    const supplierFmt = formatSupplier(supplier);
    const bidBase = mapBidBase(bid);

    if (bid.bidType === "GOODS_AND_SERVICES") {
        const rfq = await bidRepository.findRfqBidDetails(bidId);
        if (!rfq) throw AppError.notFound("RFQ not found for this bid");

        return {
            message: "RFQ Bid Details",
            data: mapRfqBidDetails(bidBase, rfq, supplier),
        };
    }

    if (bid.bidType === "VEHICLE" || bid.bidType === "HANDLER" || bid.bidType === "EQUIPMENT") {
        const tripData = await bidRepository.findTripBidDetails(bidId, bid.bidType, supplier?.id);
        if (!tripData) throw AppError.notFound("Trip not found for this bid");

        if (bid.bidType === "VEHICLE") {
            return {
                message: "Vehicle Bid Details",
                data: mapVehicleBidDetails(bidBase, tripData, supplierFmt),
            };
        }

        if (bid.bidType === "HANDLER") {
            return {
                message: "Handler Bid Details",
                data: mapHandlerBidDetails(bidBase, tripData, supplier, supplierFmt),
            };
        }

        return {
            message: "Equipment Bid Details",
            data: mapEquipmentBidDetails(bidBase, tripData, supplier, supplierFmt),
        };
    }
};

bidService.updateSupplierResponse = async (body, bidId, vendorId) => {
    if (!bidId) throw AppError.badRequest("BID ID is required.");

    return prisma.$transaction(async (tx) => {
        const bidSupplier = await bidRepository.findBidSupplierForResponse(tx, bidId, vendorId);
        if (!bidSupplier) throw AppError.notFound("BID Supplier not found");

        const bid = bidSupplier.bid;
        const isBidCancelled = String(bid?.status?.codeValue || "").toLowerCase() === "cancelled";
        const isSupplierCancelled = String(bidSupplier?.status?.codeValue || "").toLowerCase() === "cancelled";
        if (isBidCancelled || isSupplierCancelled) {
            throw AppError.unprocessable("Cannot update response or mark interest on a cancelled bid.");
        }

        if (body.source || (body.latitude !== null && body.latitude !== undefined) || (body.longitude !== null && body.longitude !== undefined)) {
            const bidUpdateData = {};
            if (body.source) {
                bidUpdateData.source = body.source;
            }
            if (body.latitude !== null && body.latitude !== undefined) {
                bidUpdateData.latitude = body.latitude;
            }
            if (body.longitude !== null && body.longitude !== undefined) {
                bidUpdateData.longitude = body.longitude;
            }
            if (Object.keys(bidUpdateData).length > 0) {
                await tx.OPS_BID_Header.update({
                    where: { id: bid.id },
                    data: bidUpdateData,
                });
            }
        }

        const bidType = bid.bidType;
        const statuses = await fetchBidStatuses(tx);

        const isInterested = body.interested !== false && body.interested !== "false";

        if (!isInterested) {
            await updateBidSupplierStatus(tx, bidSupplier.id, false, body.remark, statuses.notInterested?.id);
            await clearBidSupplierResponses(tx, bidSupplier.id);
            await recalculateBidSupplierRanking(tx, bid.id, bidType);

            return {
                message: "Supplier marked as not interested",
                data: {
                    bidSupplierId: bidSupplier.id,
                    interested: false,
                    status: statuses.notInterested?.codeValue || "Not Interested",
                    statusId: statuses.notInterested?.id || null,
                },
            };
        }

        let response = null;
        await clearBidSupplierResponses(tx, bidSupplier.id);

        const ownership = String(
            bid.tripHeader?.ownershipType ||
            bid.tripHandler?.ownershipType ||
            bid.tripEquipment?.ownershipType ||
            body.ownershipType ||
            ""
        ).toLowerCase();

        const isContracted = ownership === "contracted";
        const isMarket = ownership === "market" || (!isContracted && (Number(bid.askingPrice || 0) > 0 || Number(body.price || 0) > 0));

        if (bidType === "VEHICLE") {
            const hasPrice = Number(body.price) > 0;
            const hasVehicleInfo = Boolean(body.driverName || body.vehicleNumber || body.driverContact || body.driverCode);

            let targetStatus = null;
            if (isContracted) {
                targetStatus = hasVehicleInfo || hasPrice ? (statuses.responded || statuses.informationReceived) : statuses.interested;
            } else if (hasPrice) {
                targetStatus = statuses.quotationReceived || statuses.responded || statuses.interested;
            } else if (hasVehicleInfo) {
                targetStatus = statuses.responded || statuses.informationReceived || statuses.interested;
            } else {
                targetStatus = statuses.interested;
            }

            if (hasPrice || hasVehicleInfo) {
                response = await tx.OPS_BID_Supplier_Response.create({
                    data: mapVehicleBidResponseCreateData(bidSupplier.id, body),
                });
                if (hasPrice) {
                    await recalculateBidSupplierRanking(tx, bid.id, bidType);
                }
            }

            await updateBidSupplierStatus(tx, bidSupplier.id, true, body.remark, targetStatus?.id);
            await syncVehicleInfo(tx, bid.tripHeader?.id, bidSupplier.id, body);

            return {
                message: "Vehicle response recorded successfully",
                data: {
                    bidSupplierId: bidSupplier.id,
                    interested: true,
                    status: targetStatus?.codeValue || "Interested",
                    statusId: targetStatus?.id || null,
                    response,
                },
            };
        }

        if (bidType === "HANDLER") {
            const hasResponse = Boolean(body.response?.length);
            let targetStatus = null;
            if (isContracted) {
                targetStatus = hasResponse ? (statuses.responded || statuses.informationReceived) : statuses.interested;
            } else if (hasResponse) {
                targetStatus = statuses.quotationReceived || statuses.responded || statuses.interested;
            } else {
                targetStatus = statuses.interested;
            }

            if (hasResponse) {
                await tx.OPS_BID_Supplier_Response.createMany({
                    data: mapHandlerBidResponseCreateData(bidSupplier.id, body.response),
                });
                await recalculateBidSupplierRanking(tx, bid.id, bidType);
                await syncHandlerInfo(tx, bidSupplier.id, body.response);
            }

            await updateBidSupplierStatus(tx, bidSupplier.id, true, body.remark, targetStatus?.id);

            return {
                message: "Handler response recorded successfully",
                data: {
                    bidSupplierId: bidSupplier.id,
                    interested: true,
                    status: targetStatus?.codeValue || "Interested",
                    statusId: targetStatus?.id || null,
                    response,
                },
            };
        }

        if (bidType === "EQUIPMENT") {
            const hasResponse = Boolean(body.response?.length);
            let targetStatus = null;
            if (isContracted) {
                targetStatus = hasResponse ? (statuses.responded || statuses.informationReceived) : statuses.interested;
            } else if (hasResponse) {
                targetStatus = statuses.quotationReceived || statuses.responded || statuses.interested;
            } else {
                targetStatus = statuses.interested;
            }

            if (hasResponse) {
                await tx.OPS_BID_Supplier_Response.createMany({
                    data: mapEquipmentBidResponseCreateData(bidSupplier.id, body.response),
                });
                await recalculateBidSupplierRanking(tx, bid.id, bidType);
                await syncEquipmentInfo(tx, bidSupplier.id, body.response);
            }

            await updateBidSupplierStatus(tx, bidSupplier.id, true, body.remark, targetStatus?.id);

            return {
                message: "Equipment response recorded successfully",
                data: {
                    bidSupplierId: bidSupplier.id,
                    interested: true,
                    status: targetStatus?.codeValue || "Interested",
                    statusId: targetStatus?.id || null,
                    response,
                },
            };
        }

        const hasResponse = body.response?.length > 0;
        const targetStatus = hasResponse
            ? (statuses.quotationReceived || statuses.responded)
            : statuses.interested;

        await tx.OPS_BID_Supplier_Response.createMany({
            data: mapGoodsBidResponseCreateData(bidSupplier.id, body.response),
        });

        if (hasResponse) {
            await recalculateBidSupplierRanking(tx, bid.id, bidType);
        }

        await updateBidSupplierStatus(
            tx,
            bidSupplier.id,
            true,
            body.remark,
            targetStatus?.id
        );

        return {
            message: "RFQ response recorded successfully",
            data: {
                bidSupplierId: bidSupplier.id,
                interested: true,
                status: targetStatus?.codeValue || "Interested",
                statusId: targetStatus?.id || null,
                response,
            },
        };
    });
};

bidService.selectSuppliers = async (body, tripId) => {
    if (!tripId) throw AppError.badRequest("Trip ID is required");

    return prisma.$transaction(async (tx) => {
        const confirmedStatus = await getStatusCode(tx, TRIP_STATUS.QUOTATION_CONFIRMED, CODE_TYPES.BID);
        //if (!confirmedStatus) throw new Error('Status "Quotation Confirmed" not found');

        const statuses = await fetchBidStatuses(tx);
        const selectedStatus = statuses.selected;

        let vehicleVendorId = null;

        // ── VEHICLE — single vendor on trip ──────────────────────────────────
        if (body.vehicle?.bidSupplierId) {
            const supplier = await validateAndGetSupplier(tx, body.vehicle.bidSupplierId, "Vehicle");
            vehicleVendorId = supplier.vendorId;

            // selected supplier ki info trip pe copy karo
            const vehicleInfo = await tx.OPS_PE_Trip_Vehicle_Info.findFirst({
                where: {
                    tripId:        tripId,
                    bidSupplierId: body.vehicle.bidSupplierId
                }
            });

            await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: tripId },
                data:  {
                    vendorId:             vehicleVendorId,
                    selectedBidSupplierId: body.vehicle.bidSupplierId,
                    // selected vendor ki info trip pe copy
                    driverName:    vehicleInfo?.driverName    || null,
                    driverContact: vehicleInfo?.driverContact || null,
                    driverCode:    vehicleInfo?.driverCode    || null,
                    vehicleNumber: vehicleInfo?.vehicleNumber || null,
                }
            });

            if (selectedStatus) {
                await tx.OPS_BID_Supplier.update({
                    where: { id: body.vehicle.bidSupplierId },
                    data:  { statusId: selectedStatus.id || null }
                });
            }
        }

        // ── HANDLER — diff vendor per detail ─────────────────────────────────
        if (body.handler?.length) {
            for (const handlerSelection of body.handler) {
                if (!handlerSelection.bidSupplierId) continue;
                const supplier = await validateAndGetSupplier(tx, handlerSelection.bidSupplierId, "Handler");
                const detailIds = handlerSelection.detailIds || [];
                if (!detailIds.length) throw AppError.badRequest("detailIds required for handler selection");

                await tx.OPS_PE_Trip_Handler_Header_Detail.updateMany({
                    where: { id: { in: detailIds } },
                    data:  { selectedBidSupplierId: handlerSelection.bidSupplierId }
                });

                if (selectedStatus) {
                    await tx.OPS_BID_Supplier.update({
                        where: { id: handlerSelection.bidSupplierId },
                        data:  { statusId: selectedStatus.id || null }
                    });
                }
            }
        }

        // ── EQUIPMENT — diff vendor per detail ───────────────────────────────
        if (body.equipment?.length) {
            for (const equipmentSelection of body.equipment) {
                if (!equipmentSelection.bidSupplierId) continue;
                const supplier = await validateAndGetSupplier(tx, equipmentSelection.bidSupplierId, "Equipment");
                const detailIds = equipmentSelection.detailIds || [];
                if (!detailIds.length) throw AppError.badRequest("detailIds required for equipment selection");

                await tx.OPS_PE_Trip_Equipment_Header_Detail.updateMany({
                    where: { id: { in: detailIds } },
                    data:  { selectedBidSupplierId: equipmentSelection.bidSupplierId }
                });

                if (selectedStatus) {
                    await tx.OPS_BID_Supplier.update({
                        where: { id: equipmentSelection.bidSupplierId },
                        data:  { statusId: selectedStatus.id || null }
                    });
                }
            }
        }

        // ── Check if all selections done ──────────────────────────────────────
        const tripData = await tx.OPS_PE_TRIP_HEADER.findUnique({
            where:  { id: tripId },
            select: { vendorId: true, bid: { select: { id: true } } }
        });

        const vehiclePending = !!tripData.bid && !tripData.vendorId;

        const [pendingHandlerDetail, pendingEquipmentDetail] = await Promise.all([
            tx.OPS_PE_Trip_Handler_Header_Detail.findFirst({
                where:  {
                    tripHandler: { tripId },
                    selectedBidSupplierId: null  // vendorId ki jagah
                },
                select: { id: true }
            }),
            tx.OPS_PE_Trip_Equipment_Header_Detail.findFirst({
                where:  {
                    tripEquipment: { tripId },
                    selectedBidSupplierId: null  // vendorId ki jagah
                },
                select: { id: true }
            })
        ]);

        const allSelected = !vehiclePending && !pendingHandlerDetail && !pendingEquipmentDetail;

        if (allSelected && confirmedStatus) {
            await tx.OPS_PE_TRIP_HEADER.update({
                where: { id: tripId },
                data:  { statusId: confirmedStatus.id }
            });
        }

        const updatedTrip = await tx.OPS_PE_TRIP_HEADER.findUnique({
            where:  { id: tripId },
            select: {
                id:     true,
                vendor: { select: { id: true, name: true, code: true } },
                status: { select: { id: true, codeValue: true } }
            }
        });

        return {
            message: allSelected
                ? "All suppliers selected successfully — Trip confirmed"
                : "Supplier selected — waiting for remaining selections",
            data: { tripId: updatedTrip.id, vendor: updatedTrip.vendor, status: updatedTrip.status, allSelected }
        };
    });
};

bidService.getBidSummary = async (tripId) => {
    const trip = await bidRepository.findTripBidSummary(tripId, RESPONSE_SELECT_FIELDS);
    if (!trip) throw AppError.notFound("Trip not found");

    return {
        message: "Bid summary",
        data: mapBidSummary(trip, mapSupplierForSummary, mapBidHeaderInfo),
    };
};

// NAYA — sirf trip loop, supplier loop hatao
bidService.getPendingTripBids = async () => {
    const trips = await bidRepository.findPendingVehicleBidSummaries(RESPONSE_SELECT_FIELDS);

    const formatted = trips.map((trip) => ({
        source: trip.source,
        destination: trip.destination,
        vehicleType: trip.vehicleType?.vehicleType || null,
        totalWeight: Number(trip.totalWeight || 0),
        totalVolume: Number(trip.totalVolume || 0),
        askingPrice: trip.bid?.askingPrice ?? null,
        mode: trip.mode || null,
        lastResponseDate: trip.bid?.lastResponseDate || null,
        bidId: trip.bid?.id || null,
        vendors: (trip.bid?.bidSuppliers || []).map((supplier) => ({
            vendorId: supplier.vendorId,
            vendorName: supplier.bidSupplierName || null,
            vendorContact: supplier.bidSupplierPhone || null,
            vendorEmail: supplier.bidSupplierEmail || null,
        })),
    }));

    return {
        message: "Pending vehicle bids retrieved successfully",
        data: {
            totalRecords: formatted.length,
            data: formatted,
        },
    };
};
bidService.getBidStatusSummary = async (vendorId) => {
    const suppliers = await bidRepository.findBidStatusSummarySuppliers(vendorId);
    const statusIds = [...new Set(suppliers.map((supplier) => supplier.statusId).filter(Boolean))];
    const statuses = statusIds.length ? await bidRepository.findStatusesByIds(statusIds) : [];
    const statusMap = Object.fromEntries(statuses.map((status) => [status.id, status.codeValue]));

    return {
        message: "Bid status summary retrieved successfully",
        data: mapBidStatusSummary(suppliers, statusMap),
    };
};

module.exports = bidService;




