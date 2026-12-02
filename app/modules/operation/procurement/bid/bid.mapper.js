function formatSupplier(supplier) {
    if (!supplier) return null;

    return {
        bidSupplierId: supplier.id,
        interested: Boolean(supplier.interested),
        remark: supplier.remark,
        bidStatus: supplier.status?.codeValue || "Created",
        supplierStatus: supplier.status?.codeValue || "Created",
        status: supplier.status?.codeValue || "Created",
        response: supplier.bidSupplierResponses?.[0] || null,
        price: supplier.bidSupplierResponses?.[0]?.price || null,
    };
}

function mapBidHeaderInfo(bid) {
    return {
        bidId: bid?.id || null,
        bidNumber: bid?.bidNumber || null,
        askingPrice: bid?.askingPrice || null,
        lastResponseDate: bid?.lastResponseDate || null,
    };
}

function mapSupplierForSummary(supplier, detailId = null, detailField = null) {
    const vendorName = supplier.vendor?.name || supplier.vendor?.nameCode || null;
    const contactPersonName = supplier.bidSupplierName || supplier.vendor?.contactPerson || null;

    let response = null;
    if (detailId && detailField) {
        response = supplier.bidSupplierResponses?.find((res) => res[detailField] === detailId) || null;
    } else {
        response = supplier.bidSupplierResponses?.find((res) => !res.tripHandlerDetailId && !res.tripEquipmentDetailId) ||
            supplier.bidSupplierResponses?.[0] || null;
    }

    return {
        bidSupplierId: supplier.id,
        vendorId: supplier.vendorId,
        vendorName: vendorName || supplier.bidSupplierName || null,
        contactPersonName: contactPersonName,
        bidSupplierName: supplier.bidSupplierName || null,
        interested: supplier.interested,
        bidStatus: supplier.status?.codeValue || null,
        remark: supplier.remark || null,
        response,
    };
}

function mapListBids(bids, currentVendorId = null) {
    return bids.map((bid) => {
        const trip = bid.tripHeader || bid.tripHandler?.trip || bid.tripEquipment?.trip || null;

        const tripNumber = trip?.tripNumber || bid.tripNumber || null;
        const mode = trip?.mode || null;
        const totalWeight = trip?.totalWeight ?? 0;
        const volume = trip?.totalVolume ?? 0;
        const distance = trip?.routeKm ?? 0;
        const route = trip
            ? (trip.routeName || [trip.source, trip.via, trip.destination].filter(Boolean).join(" -> "))
            : null;

        const headerObj = {
            tripNumber,
            mode,
            totalWeight,
            volume,
            totalVolume: volume,
            distance,
            routeKm: distance,
            route,
            routeName: trip?.routeName || null,
            source: trip?.source || null,
            via: trip?.via || null,
            destination: trip?.destination || null,
            tripId: trip?.id || null,
        };

        const activeSupplier = (currentVendorId ? (bid.bidSuppliers || []).find((s) => s.vendorId === currentVendorId) : null)
            || (bid.bidSuppliers || []).find((s) => s.interested || (s.status?.codeValue && s.status?.codeValue !== "Created"))
            || bid.bidSuppliers?.[0]
            || null;

        const bidStatus = bid.status?.codeValue || "Created";
        const supplierStatus = activeSupplier?.status?.codeValue || "Created";
        const interested = activeSupplier ? Boolean(activeSupplier.interested) : false;

        const filteredSuppliers = currentVendorId
            ? (bid.bidSuppliers || []).filter((s) => s.vendorId === currentVendorId)
            : (bid.bidSuppliers || []);

        const formattedSuppliers = filteredSuppliers.map((s) => ({
            id: s.id,
            vendorId: s.vendorId,
            statusId: s.statusId,
            interested: Boolean(s.interested),
            status: s.status?.codeValue || "Created",
            supplierStatus: s.status?.codeValue || "Created",
        }));

        const { tripHeader, tripHandler, tripEquipment, bidSuppliers, status, ...cleanBid } = bid;

        return {
            ...cleanBid,
            bidStatus,
            supplierStatus,
            interested,
            bidSuppliers: formattedSuppliers,
            tripNumber,
            mode,
            totalWeight,
            volume,
            distance,
            route,
            header: headerObj,
        };
    });
}

function mapBidStatusSummary(suppliers, statusMap) {
    const now = new Date();
    const result = {
        total: suppliers.length,
        pending: 0,
        completed: 0,
        interested: 0,
        responded: 0,
        selected: 0,
        notInterested: 0,
        byType: {
            VEHICLE: { total: 0, pending: 0, completed: 0 },
            HANDLER: { total: 0, pending: 0, completed: 0 },
            EQUIPMENT: { total: 0, pending: 0, completed: 0 },
            GOODS_AND_SERVICES: { total: 0, pending: 0, completed: 0 },
        },
        byStatus: [],
    };

    const statusCountsMap = {};

    for (const supplier of suppliers) {
        const bidType = supplier.bid?.bidType || null;
        const statusName = statusMap[supplier.statusId] || null;
        const isPending = supplier.bid?.lastResponseDate
            ? new Date(supplier.bid.lastResponseDate) > now
            : true;

        if (isPending) result.pending++;
        else result.completed++;

        if (bidType && result.byType[bidType]) {
            result.byType[bidType].total++;
            if (isPending) result.byType[bidType].pending++;
            else result.byType[bidType].completed++;
        }

        if (supplier.statusId) {
            statusCountsMap[supplier.statusId] = (statusCountsMap[supplier.statusId] || 0) + 1;
        }

        if (statusName === "Interested") result.interested++;
        if (statusName === "Responded") result.responded++;
        if (statusName === "Selected") result.selected++;
        if (statusName === "Not Interested") result.notInterested++;
    }

    result.byStatus = Object.entries(statusCountsMap).map(([statusId, count]) => ({
        statusId,
        statusName: statusMap[statusId] || null,
        count,
    }));

    return result;
}

function groupRecordsByField(records, fieldName) {
    return records.reduce((grouped, record) => {
        const key = record[fieldName];
        if (!key) return grouped;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(record);
        return grouped;
    }, {});
}

function buildSequentialRankingUpdates(records) {
    return records
        .filter((record) => record.price !== null)
        .sort((a, b) => a.price - b.price)
        .map((record, index) => ({
            id: record.id,
            scoreRanking: index + 1,
            ranking: `L${index + 1}`,
        }));
}

function buildDenseRankingUpdates(records) {
    const sortedRecords = records
        .filter((record) => record.price !== null)
        .sort((a, b) => a.price - b.price);

    let previousPrice = null;
    let previousRank = 1;

    return sortedRecords.map((record, index) => {
        let rank = index + 1;
        if (record.price === previousPrice) {
            rank = previousRank;
        } else {
            previousPrice = record.price;
            previousRank = rank;
        }

        return {
            id: record.id,
            scoreRanking: rank,
            ranking: `L${rank}`,
        };
    });
}

function mapBidSummary(trip, mapSupplierForSummaryFn, mapBidHeaderInfoFn) {
    const result = {};

    if(trip) {
        result.trip = {
            tripNumber: trip.tripNumber,
            startDate: trip.startDate || null,
            endDate: trip.endDate || null,
            mode: trip.mode,
            source: trip.source,
            via: trip.via,
            destination: trip.destination,
            routeName: trip.routeName,
            routeKm: trip.routeKm,
            ownershipType: trip.ownershipType,
            vehicleType: trip.vehicleType?.vehicleType || null,
            vehicleCapacity: trip.vehicleType?.capacity || null,
            vehicleCapacityUom: trip.vehicleType?.capacityUom || null,
            totalVolume: trip.totalVolume || null,
            totalWeight: trip.totalWeight || null,
            legBehavior: trip.legBehavior || null,
            status: trip.status?.codeValue || null,
            createdBy: trip.createdBy || null,
            createdAt: trip.createdAt || null,
            allocatedBy: trip.allocatedBy || null,
            allocatedAt: trip.allocatedAt || null,
        };

    }

    if (trip.bid) {
        result.vehicle = {
            bidId: trip.bid.id,
            bidNumber: trip.bid.bidNumber,
            askingPrice: trip.bid.askingPrice,
            lastResponseDate: trip.bid.lastResponseDate,
            selectedVendorId: trip.vendorId || null,
            selectedVendorName: trip.vendor?.name || null,
            selectedVendorCode: trip.vendor?.code || null,
            selectedBidSupplierId: trip.selectedBidSupplierId || null,
            driverName: trip.driverName || null,
            driverContact: trip.driverContact || null,
            driverCode: trip.driverCode || null,
            vehicleNumber: trip.vehicleNumber || null,
            suppliers: trip.bid.bidSuppliers.map((supplier) => ({
                ...mapSupplierForSummaryFn(supplier),
                vehicleInfo: trip.vehicleInfos?.find((info) => info.bidSupplierId === supplier.id) || null,
            })),
        };
    }

    const handlerHeader = trip.tripHandlers?.[0];
    if (handlerHeader) {
        result.handler = {
            headerId: handlerHeader.id,
            ownershipType: handlerHeader.ownershipType,
            vendorId: handlerHeader.vendorId || null,
            vendorName: handlerHeader.vendor?.name || null,
            ...mapBidHeaderInfoFn(handlerHeader.bid),
            details: handlerHeader.details.map((detail) => ({
                detailId: detail.id,
                handlerCount: detail.handlerCount,
                location: detail.location,
                timeFrom: detail.timeFrom,
                timeTo: detail.timeTo,
                askingPrice: detail.askingPrice || null,
                roleName: detail.role?.roleName || null,
                roleCode: detail.role?.code || null,
                selectedVendorId: detail.vendorId || null,
                selectedVendorName: detail.vendor?.name || null,
                selectedBidSupplierId: detail.selectedBidSupplierId || null,
                selectedHandlerInfo: detail.handlerInfo.filter(
                    (info) => info.bidSupplierId === detail.selectedBidSupplierId
                ),
                suppliers: (handlerHeader.bid?.bidSuppliers || []).map((supplier) => ({
                    ...mapSupplierForSummaryFn(supplier, detail.id, "tripHandlerDetailId"),
                    isSelected: supplier.id === detail.selectedBidSupplierId,
                    handlerInfo: detail.handlerInfo.filter((info) => info.bidSupplierId === supplier.id),
                })),
            })),
        };
    }

    const equipmentHeader = trip.tripEquipments?.[0];
    if (equipmentHeader) {
        result.equipment = {
            headerId: equipmentHeader.id,
            ownershipType: equipmentHeader.ownershipType,
            vendorId: equipmentHeader.vendorId || null,
            vendorName: equipmentHeader.vendor?.name || null,
            ...mapBidHeaderInfoFn(equipmentHeader.bid),
            details: equipmentHeader.details.map((detail) => ({
                detailId: detail.id,
                quantity: detail.quantity,
                location: detail.location,
                timeFrom: detail.timeFrom,
                timeTo: detail.timeTo,
                askingPrice: detail.askingPrice || null,
                equipmentId: detail.equipment?.id || null,
                equipmentName: detail.equipment?.nameCode || null,
                equipmentCode: detail.equipment?.itemId || null,
                selectedVendorId: detail.vendorId || null,
                selectedVendorName: detail.vendor?.name || null,
                selectedBidSupplierId: detail.selectedBidSupplierId || null,
                selectedEquipmentInfo: detail.equipmentInfo.filter(
                    (info) => info.bidSupplierId === detail.selectedBidSupplierId
                ),
                suppliers: (equipmentHeader.bid?.bidSuppliers || []).map((supplier) => ({
                    ...mapSupplierForSummaryFn(supplier, detail.id, "tripEquipmentDetailId"),
                    isSelected: supplier.id === detail.selectedBidSupplierId,
                    equipmentInfo: detail.equipmentInfo.filter((info) => info.bidSupplierId === supplier.id),
                })),
            })),
        };
    }

    return result;
}

function mapBidBase(bid) {
    return {
        bidId: bid.id,
        bidNumber: bid.bidNumber,
        bidType: bid.bidType,
        askingPrice: bid.askingPrice,
        remark: bid.remark,
        lastResponseDate: bid.lastResponseDate,
    };
}

function mapRfqBidDetails(bidBase, rfq, supplier) {
    return {
        ...bidBase,
        rfqNumber: rfq.rfqNumber,
        rfqDate: rfq.rfqDate,
        rfqStatus: rfq.status?.codeValue,
        department: rfq.department?.nameCode,
        deliveryLocation: rfq.deliveryLocation?.nameCode,
        contactName: rfq.rfqContactName,
        contactEmail: rfq.rfqContactEmail,
        contactPhone: rfq.rfqContactPhone,
        bidStatus: supplier?.status?.codeValue || "Created",
        interested: supplier?.interested || false,
        bidSupplierId: supplier?.id || null,
        remark: supplier?.remark || null,
        price: supplier?.bidSupplierResponses?.[0]?.price || null,
        items: rfq.rfqItem.map((item) => ({
            rfqItemId: item.id,
            itemId: item.item?.id || null,
            itemName: item.item?.nameCode || null,
            itemDescription: item.itemDescription,
            quantity: item.quantity,
            uom: item.uom,
            specifications: item.specifications,
            expectedDeliveryDate: item.expectedDeliveryDate,
            response: supplier?.bidSupplierResponses?.find((response) => response.itemId === item.item?.id) || null,
        })),
    };
}

function mapTripInfo(tripData) {
    return {
        tripNumber: tripData.tripNumber,
        source: tripData.source,
        destination: tripData.destination,
        startDate: tripData.startDate,
        tripPlanStartDate: tripData.tripPlanStartDate,
        endDate: tripData.endDate,
        tripStatus: tripData.status?.codeValue,
        driverName: tripData.driverName || null,
        driverContact: tripData.driverContact || null,
        driverCode: tripData.driverCode || null,
        vehicleNumber: tripData.vehicleNumber || null,
    };
}

function mapVehicleBidDetails(bidBase, tripData, supplierFmt) {
    const myVehicleInfo = tripData.vehicleInfos?.[0] || null;

    return {
        ...bidBase,
        ...mapTripInfo(tripData),
        via: tripData.via,
        mode: tripData.mode,
        legBehavior: tripData.legBehavior,
        vehicleType: tripData.vehicleType?.vehicleType,
        totalWeight: tripData.bookingJobs?.reduce((sum, job) => sum + (job.totalWeight || 0), 0) || 0,
        totalVolume: tripData.bookingJobs?.reduce((sum, job) => sum + (job.totalVolume || 0), 0) || 0,
        supplier: {
            ...supplierFmt,
            myVehicleInfo: {
                driverName: myVehicleInfo?.driverName || null,
                driverContact: myVehicleInfo?.driverContact || null,
                driverCode: myVehicleInfo?.driverCode || null,
                vehicleNumber: myVehicleInfo?.vehicleNumber || null,
            },
        },
    };
}

function mapHandlerBidDetails(bidBase, tripData, supplier, supplierFmt) {
    const handlerHeader = tripData.tripHandlers?.[0];

    return {
        ...bidBase,
        ...mapTripInfo(tripData),
        supplier: supplierFmt,
        details: handlerHeader?.details.map((detail) => ({
            detailId: detail.id,
            handlerCount: detail.handlerCount,
            location: detail.location,
            timeFrom: detail.timeFrom,
            timeTo: detail.timeTo,
            askingPrice: detail.askingPrice || null,
            roleId: detail.roleId || null,
            roleName: detail.role?.roleName || null,
            roleCode: detail.role?.code || null,
            isSelected: detail.selectedBidSupplierId === supplier?.id,
            handlerInfo: detail.handlerInfo || [],
            response: supplier?.bidSupplierResponses?.find((response) => response.tripHandlerDetailId === detail.id) || null,
        })) || [],
    };
}

function mapEquipmentBidDetails(bidBase, tripData, supplier, supplierFmt) {
    const equipmentHeader = tripData.tripEquipments?.[0];

    return {
        ...bidBase,
        ...mapTripInfo(tripData),
        supplier: supplierFmt,
        details: equipmentHeader?.details.map((detail) => ({
            detailId: detail.id,
            quantity: detail.quantity,
            location: detail.location,
            timeFrom: detail.timeFrom,
            timeTo: detail.timeTo,
            askingPrice: detail.askingPrice || null,
            equipmentId: detail.equipment?.id || null,
            equipmentName: detail.equipment?.nameCode || null,
            equipmentCode: detail.equipment?.itemId || null,
            isSelected: detail.selectedBidSupplierId === supplier?.id,
            equipmentInfo: detail.equipmentInfo || [],
            response: supplier?.bidSupplierResponses?.find((response) => response.tripEquipmentDetailId === detail.id) || null,
        })) || [],
    };
}

function mapVehicleBidResponseCreateData(bidSupplierId, body) {
    return {
        bidSupplierId,
        price: body.price,
        remarks: body.remarks || null,
        summary: body.summary || null,
        transcription: body.transcription || null,
        sentiment: body.sentiment || null,
        userId: body.userId || null,
        userName: body.userName || null,
        ranking: "",
        scoreRanking: 0,
        responseDate: new Date(),
    };
}

function mapHandlerBidResponseCreateData(bidSupplierId, responses) {
    return responses.map((response) => ({
        bidSupplierId,
        tripHandlerDetailId: response.tripHandlerDetailId,
        price: response.price,
        remarks: response.remarks || null,
        summary: response.summary || null,
        transcription: response.transcription || null,
        sentiment: response.sentiment || null,
        userId: response.userId || null,
        userName: response.userName || null,
        ranking: "",
        scoreRanking: 0,
        responseDate: new Date(),
    }));
}

function mapHandlerInfoCreateData(bidSupplierId, response) {
    return (response.handlerInfo || []).map((handler) => ({
        tripHandlerDetailId: response.tripHandlerDetailId,
        bidSupplierId,
        employeeName: handler.employeeName,
        employeeContact: handler.employeeContact,
        empCode: handler.empCode,
        employeeId: handler.employeeId || null,
        vendorEmployeeId: handler.vendorEmployeeId || null,
    }));
}

function mapEquipmentBidResponseCreateData(bidSupplierId, responses) {
    return responses.map((response) => ({
        bidSupplierId,
        tripEquipmentDetailId: response.tripEquipmentDetailId,
        price: response.price,
        remarks: response.remarks || null,
        summary: response.summary || null,
        transcription: response.transcription || null,
        sentiment: response.sentiment || null,
        userId: response.userId || null,
        userName: response.userName || null,
        ranking: "",
        scoreRanking: 0,
        responseDate: new Date(),
    }));
}

function mapEquipmentInfoCreateData(bidSupplierId, response) {
    return (response.equipmentInfo || []).map((equipment) => ({
        tripEquipmentDetailId: response.tripEquipmentDetailId,
        bidSupplierId,
        operatorName: equipment.operatorName,
        operatorContact: equipment.operatorContact,
        equipmentSrNo: equipment.equipmentSrNo,
    }));
}

function mapGoodsBidResponseCreateData(bidSupplierId, responses) {
    return (responses || []).map((item) => ({
        bidSupplierId,
        price: item?.price ?? 0,
        remarks: item?.remarks ?? null,
        summary: item?.summary ?? null,
        transcription: item?.transcription ?? null,
        sentiment: item?.sentiment ?? null,
        userId: item?.userId ?? null,
        userName: item?.userName ?? null,
        ranking: "",
        scoreRanking: 0,
        responseDate: new Date(),
        itemId: item?.itemId ?? null,
    }));
}

module.exports = {
    formatSupplier,
    mapBidHeaderInfo,
    mapSupplierForSummary,
    mapListBids,
    mapBidStatusSummary,
    groupRecordsByField,
    buildSequentialRankingUpdates,
    buildDenseRankingUpdates,
    mapBidSummary,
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
};
