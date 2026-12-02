const prisma = require("../../../../shared/prisma/prisma");
const commonHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require("../../../../shared/errors/AppError");
const moment = require("moment-timezone");

const parseDateInput = (dateInput) => {
    if (!dateInput) return new Date();
    if (dateInput instanceof Date) return dateInput;

    const str = String(dateInput).trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return moment.tz(str, "YYYY-MM-DD", "Asia/Kolkata").toDate();
    }

    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(str)) {
        return moment.tz(str, ["YYYY-MM-DD HH:mm:ss", "YYYY-MM-DDTHH:mm:ss"], "Asia/Kolkata").toDate();
    }

    const parsed = new Date(str);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const {
    batchInsertSafe,
    processLotWithSerials,
    updateOnHandAggregate,
    createInventoryTransaction,
    fetchRequiredStockStatuses,
    fetchRequiredInventoryStatuses,
} = require("../../../operation/inventory/inventoryCommonHelper");

const {
    recordInventoryIssue,
    recordInventoryReceipt,
} = require("../../../operation/inventory/onHandInventoryDayWiseHelper");

const {
    resolveTyreModelNsd,
    calculateTyreCurrentCost,
    validateNsdNotIncreased,
} = require("./tyreCostHelper");

const tyreService = {};

async function fetchQuickCodes(tx, codeConfigs) {
    const results = await Promise.all(
        codeConfigs.map(({ codeType, codeValue }) =>
            tx.MST_GBL_GeneralCode.findFirst({ where: { codeType, codeValue, deleted: false } })
        )
    );

    const missing = [];
    const codes = {};

    codeConfigs.forEach(({ codeType, codeValue }, index) => {
        const key = `${codeType}_${codeValue}`;
        if (!results[index]) {
            missing.push(`${codeType}:${codeValue}`);
        } else {
            codes[key] = results[index];
        }
    });

    if (missing.length > 0) {
        throw AppError.notFound(`Required Quick codes missing: ${missing.join(", ")}`);
    }

    return codes;
}

const isUuid = (val) => typeof val === "string" && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(val);

function isStepneyWheelPosition(generalCode) {
    if (!generalCode) return false;
    const cv = String(generalCode.codeValue || "").trim().toLowerCase();
    return cv === "stepney 1" || cv === "stepney 2" || cv === "stephny 1" || cv === "stephny 2";
}

async function resolveWheelPositionRecord(tx, rawWheelPos) {
    if (!rawWheelPos) return null;
    return isUuid(rawWheelPos)
        ? await tx.MST_GBL_GeneralCode.findFirst({
            where: { id: rawWheelPos, codeType: "TyreWheelPosition", deleted: false },
            select: { id: true, codeValue: true, description: true },
        })
        : await tx.MST_GBL_GeneralCode.findFirst({
            where: {
                codeType: "TyreWheelPosition",
                deleted: false,
                OR: [
                    { codeValue: { equals: String(rawWheelPos).trim(), mode: "insensitive" } },
                    { description: { equals: String(rawWheelPos).trim(), mode: "insensitive" } },
                ],
            },
            select: { id: true, codeValue: true, description: true },
        });
}

async function resolveInventoryStatusRecord(tx, rawInvStatus) {
    if (!rawInvStatus) return null;
    return isUuid(rawInvStatus)
        ? await tx.MST_GBL_Inventory_Status.findFirst({
            where: { id: rawInvStatus, deleted: false },
        })
        : await tx.MST_GBL_Inventory_Status.findFirst({
            where: {
                deleted: false,
                OR: [
                    { code: { equals: String(rawInvStatus).trim(), mode: "insensitive" } },
                    { status: { equals: String(rawInvStatus).trim(), mode: "insensitive" } },
                ],
            },
        });
}

async function fetchActiveTyreOrThrow(tx, { tyreId, clientId, companyId, include }) {
    const tyre = await tx.MST_FLT_Tyre_Master.findFirst({
        where: { id: tyreId, clientId, companyId, deleted: false },
        include,
    });

    if (!tyre) {
        throw AppError.notFound("Tyre not found");
    }

    return tyre;
}

async function ensureTyreNumberIsUnique(tx, { tyreNumber, clientId, companyId, excludeId }) {
    const where = { tyreNumber, clientId, companyId, deleted: false };
    if (excludeId) {
        where.id = { not: excludeId };
    }

    const duplicate = await tx.MST_FLT_Tyre_Master.findFirst({ where, select: { id: true } });
    if (duplicate) {
        throw AppError.badRequest(`Tyre "${tyreNumber}" already exists`);
    }
}

function extractTyresToProcess(body, actionName) {
    let tyresToProcess = [];
    if (Array.isArray(body.tyres) && body.tyres.length > 0) {
        tyresToProcess = body.tyres.map((item) => ({
            ...item,
            wheelPositionId: item.wheelPositionId || item.wheelPosition,
            inventoryStatusId: item.inventoryStatusId,
        }));
    } else if (body.tyreId) {
        tyresToProcess = [
            {
                tyreId: body.tyreId,
                wheelPositionId: body.wheelPositionId || body.wheelPosition,
                stepney: body.stepney,
                issueNsd: body.issueNsd,
                currentDepth: body.currentDepth,
                inventoryStatusId: body.inventoryStatusId,
            },
        ];
    }

    if (!tyresToProcess.length) {
        throw AppError.badRequest(`At least one tyre is required for ${actionName}`);
    }

    const tyreIds = tyresToProcess.map((t) => t.tyreId).filter(Boolean);
    if (tyreIds.length !== tyresToProcess.length) {
        throw AppError.badRequest("tyreId is required for all tyres in request");
    }
    if (new Set(tyreIds).size !== tyreIds.length) {
        throw AppError.badRequest("Duplicate tyreId found in request payload");
    }

    return tyresToProcess;
}

async function moveOnHandInventory(tx, {
    tyreItemId,
    serial,
    sourceOnHand,
    sourceStatusId,
    sourceStockStatusId,
    target: { locationId, storeId, inventoryStatusId, stockStatusId, companyId, clientId },
    qty = 1,
    date,
    itemGroupId,
    itemSubGroupId,
}) {
    const targetOnHand = await tx.INV_OnHand_Header.upsert({
        where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                itemId: tyreItemId,
                locationId,
                storeId,
                inventoryStatusId,
                stockStatusId,
                companyId,
            },
        },
        update: {
            stockQty: { increment: qty },
        },
        create: {
            itemId: tyreItemId,
            itemGroupId: sourceOnHand?.itemGroupId,
            itemSubGroupId: sourceOnHand?.itemSubGroupId,
            locationId,
            storeId,
            companyId,
            clientId,
            stockQty: qty,
            uom: sourceOnHand?.uom || "NOS",
            inventoryStatusId,
            stockStatusId,
        },
    });

    const lotRecords = await processLotWithSerials(tx, {
        serials: [serial],
        sourceStatusId,
        inventoryStatusId,
        targetStatusId: stockStatusId,
        stockStatusId,
        sourceLocation: {
            locationId: sourceOnHand?.locationId ?? locationId,
            storeId: sourceOnHand?.storeId ?? storeId,
        },
        targetLocation: { locationId, storeId },
        sourceOnHandId: sourceOnHand?.id,
        targetOnHandId: targetOnHand.id,
        itemGroupId: sourceOnHand?.itemGroupId,
        itemSubGroupId: sourceOnHand?.itemSubGroupId,
    });

    if (sourceOnHand) {
        await updateOnHandAggregate(tx, {
            itemId: tyreItemId,
            locationId: sourceOnHand.locationId,
            storeId: sourceOnHand.storeId,
            inventoryStatusId: sourceStatusId,
            stockStatusId: sourceStockStatusId,
            companyId,
            qty,
            operation: "decrement",
        });
    }

    if (date) {
        const groupId = itemGroupId ?? sourceOnHand?.itemGroupId ?? targetOnHand.itemGroupId;
        const subGroupId = itemSubGroupId ?? sourceOnHand?.itemSubGroupId ?? targetOnHand.itemSubGroupId;

        if (sourceOnHand) {
            await recordInventoryIssue(tx, {
                itemId: tyreItemId,
                itemGroupId: groupId,
                itemSubGroupId: subGroupId,
                locationId: sourceOnHand.locationId,
                storeId: sourceOnHand.storeId,
                inventoryStatusId: sourceStatusId,
                stockStatusId: sourceStockStatusId,
                qty,
                date,
                companyId,
                clientId,
            });
        }

        await recordInventoryReceipt(tx, {
            itemId: tyreItemId,
            itemGroupId: groupId,
            itemSubGroupId: subGroupId,
            locationId,
            storeId,
            inventoryStatusId,
            stockStatusId,
            qty,
            date,
            companyId,
            clientId,
        });
    }

    return { targetOnHand, lotRecords };
}

async function syncTyreInventoryStatus(tx, { tyre, inventoryStatusId, updateBy }) {
    const serial = await tx.INV_OnHand_Serial.findFirst({
        where: {
            itemId: tyre.tyreItemId,
            serialNo: tyre.tyreNumber,
        },
        include: {
            onHandInventoryLot: true,
            onHandInventory: true,
        },
    });

    if (!serial) {
        throw AppError.badRequest("OnHand serial not found for tyre.");
    }

    const oldHeader = serial.onHandInventory;
    const oldLot = serial.onHandInventoryLot;

    await updateOnHandAggregate(tx, {
        itemId: tyre.tyreItemId,
        locationId: oldHeader.locationId,
        storeId: oldHeader.storeId,
        inventoryStatusId: oldHeader.inventoryStatusId,
        stockStatusId: oldHeader.stockStatusId,
        companyId: tyre.companyId,
        qty: 1,
        operation: "decrement",
    });

    const newHeader = await tx.INV_OnHand_Header.upsert({
        where: {
            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                itemId: tyre.tyreItemId,
                locationId: oldHeader.locationId,
                storeId: oldHeader.storeId,
                inventoryStatusId,
                stockStatusId: oldHeader.stockStatusId,
                companyId: tyre.companyId,
            },
        },
        update: {
            stockQty: { increment: 1 },
        },
        create: {
            itemId: tyre.tyreItemId,
            itemGroupId: oldHeader.itemGroupId,
            itemSubGroupId: oldHeader.itemSubGroupId,
            locationId: oldHeader.locationId,
            storeId: oldHeader.storeId,
            inventoryStatusId,
            stockStatusId: oldHeader.stockStatusId,
            companyId: tyre.companyId,
            clientId: tyre.clientId,
            stockQty: 1,
        },
    });

    await tx.INV_OnHand_Lot.update({
        where: { id: oldLot.id },
        data: {
            qty: { decrement: 1 },
            totalValue: { decrement: oldLot.rate },
        },
    });

    const newLot = await tx.INV_OnHand_Lot.upsert({
        where: {
            itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                itemId: tyre.tyreItemId,
                locationId: oldHeader.locationId,
                storeId: oldHeader.storeId,
                lotNo: oldLot.lotNo,
                inventoryStatusId,
                stockStatusId: oldHeader.stockStatusId,
            },
        },
        update: {
            qty: { increment: 1 },
            totalValue: { increment: oldLot.rate },
        },
        create: {
            itemId: tyre.tyreItemId,
            itemGroupId: oldLot.itemGroupId,
            itemSubGroupId: oldLot.itemSubGroupId,
            locationId: oldHeader.locationId,
            storeId: oldHeader.storeId,
            lotNo: oldLot.lotNo,
            qty: 1,
            rate: oldLot.rate,
            totalValue: oldLot.rate,
            inventoryStatusId,
            stockStatusId: oldHeader.stockStatusId,
            onHandInventoryId: newHeader.id,
        },
    });

    await tx.INV_OnHand_Serial.update({
        where: { id: serial.id },
        data: {
            inventoryStatusId,
            onHandInventoryId: newHeader.id,
            onHandInventoryLotId: newLot.id,
        },
    });

    await tx.MST_FLT_Tyre_Master.update({
        where: { id: tyre.id },
        data: {
            inventoryStatusId,
            updateBy,
            updateAt: new Date(),
        },
    });
}

tyreService.issueToVehicle = async (body) => {
    try {
        const targetVehicleId = body.vehicleId || body.trailerId;
        if (!targetVehicleId) {
            throw AppError.badRequest("vehicleId or trailerId is required");
        }

        return await prisma.$transaction(async (tx) => {
            const {
                locationId,
                issueDate,
                storeId,
                companyId,
                clientId,
                createdById,
                createdByRole,
                createdBy,
            } = body;

            const vehicleId = targetVehicleId;

            if (!issueDate) {
                throw AppError.badRequest("issueDate is required");
            }

            const parsedIssueDate = parseDateInput(issueDate);

            const vehicle = await tx.MST_FLT_Vehicle.findFirst({
                where: {
                    id: vehicleId,
                    ...(clientId ? { clientId } : {}),
                    ...(companyId ? { companyId } : {}),
                },
                select: { id: true, vehicleNumber: true, totalKilometer: true, initialKm: true, purchaseDate: true, trailer: true },
            });

            const isTrailerInput = (body.trailer !== undefined)
                ? Boolean(body.trailer)
                : (body.isTrailer !== undefined)
                    ? Boolean(body.isTrailer)
                    : (String(body.type || "").trim().toLowerCase() === "trailer")
                        ? true
                        : (!body.vehicleId && Boolean(body.trailerId));

            if (!vehicle) {
                throw AppError.notFound(isTrailerInput ? "Trailer not found" : "Vehicle not found");
            }

            const isTrailer = (body.trailer !== undefined)
                ? Boolean(body.trailer)
                : (body.isTrailer !== undefined)
                    ? Boolean(body.isTrailer)
                    : (String(body.type || "").trim().toLowerCase() === "trailer")
                        ? true
                        : (String(body.type || "").trim().toLowerCase() === "vehicle")
                            ? false
                            : (!body.vehicleId && Boolean(body.trailerId))
                                ? true
                                : Boolean(vehicle.trailer);

            const movementCodeValue = isTrailer ? "Issue To Trailer" : "Issued To Vehicle";

            const [codes, stockStatuses] = await Promise.all([
                fetchQuickCodes(tx, [{ codeType: "TyreMovementType", codeValue: movementCodeValue }]),
                fetchRequiredStockStatuses(tx, ["Issued", "Available"]),
            ]);

            const MOVEMENT = codes[`TyreMovementType_${movementCodeValue}`];
            const ISSUED_STOCK_STATUS = stockStatuses["Issued"];
            const AVAILABLE_STOCK_STATUS = stockStatuses["Available"];

            const tyresToProcess = extractTyresToProcess(body, "issue");

            const allRawWheelPos = tyresToProcess.map((t) => t.wheelPositionId).filter(Boolean);
            const uuidWheelPos = allRawWheelPos.filter((p) => isUuid(p));
            const nonUuidWheelPos = allRawWheelPos.filter((p) => !isUuid(p));

            const orConditions = [];
            if (uuidWheelPos.length > 0) {
                orConditions.push({ id: { in: uuidWheelPos } });
            }
            if (nonUuidWheelPos.length > 0) {
                orConditions.push({
                    codeValue: { in: nonUuidWheelPos, mode: "insensitive" },
                });
                orConditions.push({
                    description: { in: nonUuidWheelPos, mode: "insensitive" },
                });
            }

            const wheelPositions = orConditions.length > 0
                ? await tx.MST_GBL_GeneralCode.findMany({
                    where: {
                        codeType: "TyreWheelPosition",
                        deleted: false,
                        OR: orConditions,
                    },
                    select: { id: true, codeValue: true, description: true },
                })
                : [];

            const wheelPosById = new Map();
            const wheelPosByCode = new Map();
            for (const wp of wheelPositions) {
                wheelPosById.set(wp.id, wp);
                if (wp.codeValue) wheelPosByCode.set(wp.codeValue.trim().toLowerCase(), wp);
                if (wp.description) wheelPosByCode.set(wp.description.trim().toLowerCase(), wp);
            }

            for (const item of tyresToProcess) {
                if (item.wheelPositionId) {
                    const found = wheelPosById.get(item.wheelPositionId) || wheelPosByCode.get(String(item.wheelPositionId).trim().toLowerCase());
                    if (found) {
                        item.wheelPositionRecord = found;
                        item.wheelPositionId = found.id;
                    }
                }
            }

            const inputWheelPosIds = tyresToProcess.map((t) => t.wheelPositionId).filter(Boolean);
            if (new Set(inputWheelPosIds).size !== inputWheelPosIds.length) {
                throw AppError.badRequest("Duplicate wheelPositionId found in request payload");
            }

            const issueDateMoment = moment(parsedIssueDate).tz("Asia/Kolkata");
            const dateStr = issueDateMoment.isValid()
                ? issueDateMoment.format("YYYY-MM-DD")
                : moment(parsedIssueDate).format("YYYY-MM-DD");
            const endOfDayUtc = new Date(`${dateStr}T23:59:59.999Z`);

            const dailyKmRecord = await tx.FLT_Vehicle_Daily_Kilometer.findFirst({
                where: {
                    vehicleId,
                    date: { lte: endOfDayUtc },
                },
                orderBy: { date: "desc" },
            });

            let issueDateVehicleKm;
            if (!dailyKmRecord) {
                issueDateVehicleKm = Number(vehicle.initialKm ?? 0);
            } else {
                const recDateStr = dailyKmRecord.date
                    ? moment(dailyKmRecord.date).tz("Asia/Kolkata").format("YYYY-MM-DD")
                    : "";
                if (recDateStr === dateStr) {
                    issueDateVehicleKm = Number(dailyKmRecord.opKilometer ?? dailyKmRecord.cbKilometer ?? 0);
                } else {
                    issueDateVehicleKm = Number(dailyKmRecord.cbKilometer ?? dailyKmRecord.opKilometer ?? 0);
                }
            }

            const rawKm = body.vehicleCurrentKm ?? body.vehicleStartKms ?? body.currentKm;
            const defaultVehicleKm = (rawKm !== undefined && rawKm !== null && rawKm !== "")
                ? Number(rawKm)
                : issueDateVehicleKm;

            if (inputWheelPosIds.length > 0) {
                const occupiedTyres = await tx.MST_FLT_Tyre_Master.findMany({
                    where: {
                        currentVehicleId: vehicleId,
                        wheelPositionId: { in: inputWheelPosIds },
                        deleted: false,
                    },
                    select: { tyreNumber: true, wheelPositionId: true },
                });

                if (occupiedTyres.length > 0) {
                    throw AppError.badRequest(
                        `Wheel Position already occupied ${isTrailer ? "on trailer " : ""}by ${occupiedTyres.map((o) => o.tyreNumber).join(", ")}`
                    );
                }
            }

            const processedTyres = [];
            const blockedStockStatus = ["Issued", "Not Useable", "Scrapped"];

            const tyreIds = tyresToProcess.map((t) => t.tyreId).filter(Boolean);
            const activeTyres = await tx.MST_FLT_Tyre_Master.findMany({
                where: { id: { in: tyreIds }, clientId, companyId, deleted: false },
                include: { stockStatus: true, inventoryStatus: true, currentVehicle: true },
            });
            const tyreMap = new Map(activeTyres.map((t) => [t.id, t]));

            const tyreItemIds = [...new Set(activeTyres.map((t) => t.tyreItemId).filter(Boolean))];
            const tyreNumbers = activeTyres.map((t) => t.tyreNumber);

            const [onHandHeaders, serials, tyreItems, pastHistories] = await Promise.all([
                tx.INV_OnHand_Header.findMany({
                    where: {
                        itemId: { in: tyreItemIds },
                        companyId,
                        locationId,
                        storeId,
                        stockQty: { gt: 0 },
                    },
                }),
                tx.INV_OnHand_Serial.findMany({
                    where: {
                        serialNo: { in: tyreNumbers },
                        itemId: { in: tyreItemIds },
                        locationId,
                    },
                    include: { onHandInventoryLot: true },
                }),
                tx.MST_INV_Item.findMany({
                    where: { id: { in: tyreItemIds } },
                    select: { id: true, itemGroupId: true, itemSubGroupId: true, uom: true },
                }),
                tx.MST_FLT_Tyre_History.findMany({
                    where: { tyreId: { in: tyreIds } },
                    orderBy: { issueDate: "desc" },
                }),
            ]);

            const lastHistoryMap = new Map();
            for (const h of pastHistories) {
                if (!lastHistoryMap.has(h.tyreId)) {
                    lastHistoryMap.set(h.tyreId, h);
                }
            }

            const onHandMap = new Map(
                onHandHeaders.map((h) => [`${h.itemId}_${h.inventoryStatusId}_${h.stockStatusId}`, h])
            );
            const serialMap = new Map(
                serials.map((s) => [`${s.itemId}_${s.serialNo}_${s.inventoryStatusId}_${s.stockStatusId}`, s])
            );
            const itemMap = new Map(tyreItems.map((i) => [i.id, i]));

            for (const item of tyresToProcess) {
                const { tyreId, wheelPositionId, stepney, issueNsd } = item;
                const rawItemKm = item.vehicleCurrentKm ?? item.vehicleStartKms ?? item.currentKm;
                const itemVehicleStartKms = (rawItemKm !== undefined && rawItemKm !== null && rawItemKm !== "")
                    ? Number(rawItemKm)
                    : defaultVehicleKm;

                const tyre = tyreMap.get(tyreId) || await fetchActiveTyreOrThrow(tx, {
                    tyreId,
                    clientId,
                    companyId,
                    include: { stockStatus: true, inventoryStatus: true, currentVehicle: true },
                });

                // 1. Basic Check: Cannot issue a tyre if it is currently fitted on any vehicle or trailer
                if (tyre.currentVehicleId) {
                    const vehicleNum = tyre.currentVehicle?.vehicleNumber || tyre.currentVehicleId;
                    const entityName = tyre.currentVehicle?.trailer ? "trailer" : "vehicle";
                    throw AppError.badRequest(
                        `Tyre '${tyre.tyreNumber}' is currently fitted on ${entityName} '${vehicleNum}'. Please receive it from the ${entityName} before issuing again.`
                    );
                }

                // 2. Basic Check: Cannot issue a tyre if it has an active issue record that hasn't been received
                const tyreLastHistory = lastHistoryMap.get(tyreId);
                if (tyreLastHistory && !tyreLastHistory.receiveDate) {
                    throw AppError.badRequest(
                        `Tyre '${tyre.tyreNumber}' is currently issued and has not been received yet. Please receive it from the vehicle or trailer before issuing again.`
                    );
                }

                // 3. Basic Check: Stock status must be Available
                const statusVal = tyre.stockStatus?.codeValue || tyre.stockStatus?.status || tyre.stockStatus?.code;
                if (statusVal === "Issued") {
                    throw AppError.badRequest(
                        `Tyre '${tyre.tyreNumber}' is already in 'Issued' status. It must be received from the vehicle before issuing again.`
                    );
                }
                if (blockedStockStatus.includes(statusVal)) {
                    throw AppError.badRequest(`Tyre '${tyre.tyreNumber}' cannot be issued because stock status is '${statusVal}'.`);
                }
                if (statusVal && statusVal !== "Available") {
                    throw AppError.badRequest(
                        `Tyre '${tyre.tyreNumber}' cannot be issued because stock status is '${statusVal}' (must be 'Available').`
                    );
                }

                // 4. Basic Check: Inventory status must strictly be 'New' or 'Used'
                const invStatusRecord = tyre.inventoryStatus || (tyre.inventoryStatusId ? await resolveInventoryStatusRecord(tx, tyre.inventoryStatusId) : null);
                const statusStr = String(invStatusRecord?.status || "").trim().toLowerCase();
                const codeStr = String(invStatusRecord?.code || "").trim().toLowerCase();
                const isNew = statusStr === "new" || codeStr === "new";
                const isUsed = statusStr === "used" || codeStr === "used" || codeStr === "usd";

                if (!isNew && !isUsed) {
                    const currentInvStatus = invStatusRecord?.status || invStatusRecord?.code || "Unknown";
                    throw AppError.badRequest(
                        `Tyre '${tyre.tyreNumber}' cannot be issued because its inventory status is '${currentInvStatus}'. Only 'New' and 'Used' tyres can be issued.`
                    );
                }

                if (item.inventoryStatusId) {
                    const inputInvStatus = await resolveInventoryStatusRecord(tx, item.inventoryStatusId);
                    const inputStatusStr = String(inputInvStatus?.status || "").trim().toLowerCase();
                    const inputCodeStr = String(inputInvStatus?.code || "").trim().toLowerCase();
                    const inputIsNew = inputStatusStr === "new" || inputCodeStr === "new";
                    const inputIsUsed = inputStatusStr === "used" || inputCodeStr === "used" || inputCodeStr === "usd";

                    if (!inputIsNew && !inputIsUsed) {
                        throw AppError.badRequest(
                            `Cannot issue tyre with requested inventory status '${inputInvStatus?.status || item.inventoryStatusId}'. Only 'New' and 'Used' tyres can be issued.`
                        );
                    }
                }

                const issueDayStr = moment(parsedIssueDate).tz("Asia/Kolkata").format("YYYY-MM-DD");

                if (tyreLastHistory && tyreLastHistory.receiveDate) {
                    const receiveDayStr = moment(tyreLastHistory.receiveDate).tz("Asia/Kolkata").format("YYYY-MM-DD");
                    if (issueDayStr < receiveDayStr) {
                        throw AppError.badRequest(
                            `Issue date (${issueDayStr}) cannot be earlier than previous receipt date (${receiveDayStr}) for tyre '${tyre.tyreNumber}'.`
                        );
                    }
                }

                if (tyre.purchaseDate) {
                    const purchaseDayStr = moment(tyre.purchaseDate).tz("Asia/Kolkata").format("YYYY-MM-DD");
                    if (issueDayStr < purchaseDayStr) {
                        throw AppError.badRequest(
                            `Issue date (${issueDayStr}) cannot be earlier than purchase date (${purchaseDayStr}) for tyre '${tyre.tyreNumber}'.`
                        );
                    }
                }

                const wheelPos = item.wheelPositionRecord || (wheelPositionId ? (wheelPosById.get(wheelPositionId) || await resolveWheelPositionRecord(tx, wheelPositionId)) : null);
                const isPosStepney = isStepneyWheelPosition(wheelPos);
                const isRequestedStepney = stepney === true || stepney === 'true';
                const isStepney = isRequestedStepney || Boolean(tyre.stepney) || isPosStepney;

                if (tyre.stepney && (stepney === false || stepney === 'false')) {
                    throw AppError.badRequest(
                        `Tyre '${tyre.tyreNumber}' is marked as a Stepney in Tyre Master and can only be issued as a Stepney.`
                    );
                }

                if (tyre.stepney) {
                    if (!wheelPositionId || !wheelPos) {
                        throw AppError.badRequest(
                            `Wheel position is required for Stepney tyre '${tyre.tyreNumber}' and must be Stepney 1 or Stepney 2.`
                        );
                    }

                    if (!isPosStepney) {
                        throw AppError.badRequest(
                            `Tyre '${tyre.tyreNumber}' is marked as Stepney and cannot be issued on '${wheelPos.codeValue}'. It can only be issued on Stepney 1 or Stepney 2.`
                        );
                    }
                } else if (isRequestedStepney) {
                    if (!wheelPositionId || !wheelPos) {
                        throw AppError.badRequest(
                            `Wheel position is required for Stepney tyre '${tyre.tyreNumber}' and must be Stepney 1 or Stepney 2.`
                        );
                    }

                    if (!isPosStepney) {
                        throw AppError.badRequest(
                            `Tyre '${tyre.tyreNumber}' cannot be issued as a Stepney on '${wheelPos.codeValue}'. Wheel position must be Stepney 1 or Stepney 2.`
                        );
                    }
                }

                const tyreItem = itemMap.get(tyre.tyreItemId) || await tx.MST_INV_Item.findFirst({
                    where: { id: tyre.tyreItemId },
                    select: { itemGroupId: true, itemSubGroupId: true, uom: true },
                });
                if (!tyreItem) throw AppError.notFound(`Tyre item not found for tyre '${tyre.tyreNumber}'`);

                const availableOnHand = onHandMap.get(`${tyre.tyreItemId}_${tyre.inventoryStatusId}_${tyre.stockStatusId}`)
                    || await tx.INV_OnHand_Header.findFirst({
                        where: {
                            itemId: tyre.tyreItemId,
                            companyId,
                            locationId,
                            inventoryStatusId: tyre.inventoryStatusId,
                            stockStatusId: tyre.stockStatusId,
                            storeId,
                            stockQty: { gt: 0 },
                        },
                    });

                if (!availableOnHand) {
                    throw AppError.badRequest(`Tyre inventory not available for tyre '${tyre.tyreNumber}'.`);
                }

                const transaction = await createInventoryTransaction(tx, {
                    docType: "TYRE-ISSUE",
                    docNumber: tyre.tyreNumber,
                    trxDate: parsedIssueDate,
                    itemGroupId: availableOnHand.itemGroupId || tyreItem.itemGroupId,
                    locationId,
                    storeId: availableOnHand.storeId,
                    companyId,
                    clientId,
                    user: { id: createdById, role: createdByRole, name: createdBy },
                    documentId: tyreId,
                });

                const serial = serialMap.get(`${tyre.tyreItemId}_${tyre.tyreNumber}_${tyre.inventoryStatusId}_${tyre.stockStatusId}`)
                    || await tx.INV_OnHand_Serial.findFirst({
                        where: {
                            serialNo: tyre.tyreNumber,
                            itemId: tyre.tyreItemId,
                            inventoryStatusId: tyre.inventoryStatusId,
                            stockStatusId: tyre.stockStatusId,
                            locationId,
                            storeId: availableOnHand.storeId,
                        },
                        include: { onHandInventoryLot: true },
                    });

                if (!serial) {
                    throw AppError.badRequest(`Inventory serial not found for tyre ${tyre.tyreNumber}`);
                }

                const { lotRecords } = await moveOnHandInventory(tx, {
                    tyreItemId: tyre.tyreItemId,
                    serial,
                    sourceOnHand: availableOnHand,
                    sourceStatusId: tyre.inventoryStatusId,
                    sourceStockStatusId: tyre.stockStatusId,
                    target: {
                        locationId,
                        storeId: availableOnHand.storeId,
                        inventoryStatusId: tyre.inventoryStatusId,
                        stockStatusId: ISSUED_STOCK_STATUS.id,
                        companyId,
                        clientId,
                    },
                    date: parsedIssueDate,
                });

                await batchInsertSafe(
                    tx,
                    "INV_TRX_Lot",
                    lotRecords.map((lot) => ({
                        transactionId: transaction.id,
                        lotNum: lot.lotNum,
                        qty: lot.qty,
                        rate: lot.rate,
                        itemId: lot.itemId,
                    }))
                );

                await batchInsertSafe(tx, "INV_TRX_Serial", [
                    { transactionId: transaction.id, itemId: tyre.tyreItemId, serialNo: tyre.tyreNumber },
                ]);

                await batchInsertSafe(tx, "INV_TRX_Detail", [
                    {
                        transactionId: transaction.id,
                        itemId: tyre.tyreItemId,
                        itemSubGroupId: availableOnHand.itemSubGroupId || tyreItem.itemSubGroupId,
                        qty: 1,
                        uom: tyreItem.uom,
                        inventoryStatusId: tyre.inventoryStatusId,
                        stockStatusId: tyre.stockStatusId || availableOnHand.stockStatusId,
                    },
                ]);

                await tx.MST_FLT_Tyre_Master.update({
                    where: { id: tyreId },
                    data: {
                        stockStatusId: ISSUED_STOCK_STATUS.id,
                        currentVehicleId: vehicleId,
                        currentLocationId: locationId,
                        currentStoreId: storeId,
                        wheelPositionId: wheelPos ? wheelPos.id : (wheelPositionId || null),
                        stepney: isStepney,
                        currentKms: tyre.totalKms || 0,
                        updateBy: createdBy,
                        updateAt: new Date(),
                    },
                });

                await tx.MST_FLT_Tyre_History.create({
                    data: {
                        tyreId,
                        movementTypeId: MOVEMENT.id,
                        issueDate: parsedIssueDate,
                        vehicleId,
                        issueLocationId: locationId,
                        startKms: tyre.totalKms || 0,
                        vehicleStartKms: itemVehicleStartKms,
                        issueNsd: issueNsd || tyre.currentDepth || null,
                        tyrePositionId: wheelPos ? wheelPos.id : (wheelPositionId || null),
                        stockStatusId: ISSUED_STOCK_STATUS.id,
                        inventoryStatusId: tyre.inventoryStatusId || null,
                    },
                });

                if (itemVehicleStartKms > Number(vehicle.totalKilometer || 0)) {
                    await tx.MST_FLT_Vehicle.update({
                        where: { id: vehicleId },
                        data: { totalKilometer: itemVehicleStartKms },
                    });
                }

                processedTyres.push({ tyreId, tyreNumber: tyre.tyreNumber });
            }

            return {
                message: `${processedTyres.length} tyre(s) issued to ${isTrailer ? "trailer" : "vehicle"} successfully.`,
                data: processedTyres,
            };
        }, { timeout: 30000, maxWait: 10000 });
    } catch (err) {
        throw commonHandler(err, "TyreMaster", "issueToVehicle");
    }
};

tyreService.receiptFromVehicle = async (body) => {
    try {
        const targetVehicleId = body.vehicleId || body.trailerId;
        if (!targetVehicleId) {
            throw AppError.badRequest("vehicleId or trailerId is required");
        }

        return await prisma.$transaction(async (tx) => {
            const {
                locationId,
                storeId,
                receiptDate,
                companyId,
                clientId,
                createdById,
                createdByRole,
                createdBy,
            } = body;

            const vehicleId = targetVehicleId;

            if (!receiptDate) {
                throw AppError.badRequest("receiptDate is required");
            }

            const tyresToProcess = extractTyresToProcess(body, "receipt");

            const vehicle = await tx.MST_FLT_Vehicle.findFirst({
                where: {
                    id: vehicleId,
                    ...(clientId ? { clientId } : {}),
                    ...(companyId ? { companyId } : {}),
                },
                select: { id: true, vehicleNumber: true, totalKilometer: true, initialKm: true, trailer: true },
            });

            const isTrailerInput = (body.trailer !== undefined)
                ? Boolean(body.trailer)
                : (body.isTrailer !== undefined)
                    ? Boolean(body.isTrailer)
                    : (String(body.type || "").trim().toLowerCase() === "trailer")
                        ? true
                        : (!body.vehicleId && Boolean(body.trailerId));

            if (!vehicle) {
                throw AppError.notFound(isTrailerInput ? "Trailer not found" : "Vehicle not found");
            }

            const isTrailer = (body.trailer !== undefined)
                ? Boolean(body.trailer)
                : (body.isTrailer !== undefined)
                    ? Boolean(body.isTrailer)
                    : (String(body.type || "").trim().toLowerCase() === "trailer")
                        ? true
                        : (String(body.type || "").trim().toLowerCase() === "vehicle")
                            ? false
                            : (!body.vehicleId && Boolean(body.trailerId))
                                ? true
                                : Boolean(vehicle.trailer);

            const parsedReceiptDate = parseDateInput(receiptDate);

            const receiptDateMoment = moment(parsedReceiptDate).tz("Asia/Kolkata");
            const dateStr = receiptDateMoment.isValid()
                ? receiptDateMoment.format("YYYY-MM-DD")
                : moment(parsedReceiptDate).format("YYYY-MM-DD");
            const endOfDayUtc = new Date(`${dateStr}T23:59:59.999Z`);

            const dailyKmRecord = await tx.FLT_Vehicle_Daily_Kilometer.findFirst({
                where: {
                    vehicleId,
                    date: { lte: endOfDayUtc },
                },
                orderBy: { date: "desc" },
            });

            const receiptDateVehicleKm = dailyKmRecord
                ? Number(dailyKmRecord.cbKilometer ?? dailyKmRecord.opKilometer ?? 0)
                : Number(vehicle.initialKm ?? 0);

            const rawKm = body.vehicleCurrentKm ?? body.vehicleEndKms ?? body.currentKm;
            const defaultVehicleKm = (rawKm !== undefined && rawKm !== null && rawKm !== "")
                ? Number(rawKm)
                : receiptDateVehicleKm;

            const movementCodeValue = isTrailer ? "Issue And Receive From Trailer" : "Issue And Receive From Vehicle";

            const [codes, stockStatuses, invStatuses] = await Promise.all([
                fetchQuickCodes(tx, [{ codeType: "TyreMovementType", codeValue: movementCodeValue }]),
                fetchRequiredStockStatuses(tx, ["Available", "Issued"]),
                fetchRequiredInventoryStatuses(tx, ["Used"]),
            ]);

            const MOVEMENT = codes[`TyreMovementType_${movementCodeValue}`];
            const availableStockStatus = stockStatuses["Available"];
            const defaultUsedInventoryStatus = invStatuses["Used"];

            const distinctInvStatusInputs = [
                ...new Set(
                    tyresToProcess
                        .map((t) => t.inventoryStatusId)
                        .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
                ),
            ];

            const invStatusMap = new Map();
            for (const input of distinctInvStatusInputs) {
                const resolved = await resolveInventoryStatusRecord(tx, input);
                if (!resolved) {
                    throw AppError.notFound(`Inventory status '${input}' not found`);
                }
                invStatusMap.set(String(input).trim().toLowerCase(), resolved);
                if (isUuid(input)) {
                    invStatusMap.set(input, resolved);
                }
            }

            const processedTyres = [];

            const tyreIds = tyresToProcess.map((t) => t.tyreId).filter(Boolean);
            const [activeTyres, activeHistories] = await Promise.all([
                tx.MST_FLT_Tyre_Master.findMany({
                    where: { id: { in: tyreIds }, clientId, companyId, deleted: false },
                    include: {
                        stockStatus: true,
                        inventoryStatus: true,
                        tyreItem: {
                            include: {
                                model: true,
                            },
                        },
                    },
                }),
                tx.MST_FLT_Tyre_History.findMany({
                    where: { tyreId: { in: tyreIds }, vehicleId, receiveDate: null },
                    orderBy: { issueDate: "desc" },
                }),
            ]);
            const tyreMap = new Map(activeTyres.map((t) => [t.id, t]));
            const historyMap = new Map(activeHistories.map((h) => [h.tyreId, h]));

            const tyreItemIds = [...new Set(activeTyres.map((t) => t.tyreItemId).filter(Boolean))];
            const tyreNumbers = activeTyres.map((t) => t.tyreNumber);

            const [tyreItems, serials] = await Promise.all([
                tx.MST_INV_Item.findMany({
                    where: { id: { in: tyreItemIds } },
                    select: { id: true, itemGroupId: true, itemSubGroupId: true, uom: true },
                }),
                tx.INV_OnHand_Serial.findMany({
                    where: { serialNo: { in: tyreNumbers }, itemId: { in: tyreItemIds } },
                    include: { onHandInventoryLot: true },
                }),
            ]);

            const itemMap = new Map(tyreItems.map((i) => [i.id, i]));
            const serialMap = new Map(serials.map((s) => [`${s.itemId}_${s.serialNo}`, s]));

            for (const item of tyresToProcess) {
                const { tyreId, currentDepth, inventoryStatusId } = item;
                const effectiveInventoryStatus = (inventoryStatusId !== undefined && inventoryStatusId !== null && String(inventoryStatusId).trim() !== "")
                    ? (invStatusMap.get(String(inventoryStatusId).trim().toLowerCase()) || invStatusMap.get(inventoryStatusId) || defaultUsedInventoryStatus)
                    : defaultUsedInventoryStatus;

                const rawItemKm = item.vehicleCurrentKm ?? item.vehicleEndKms ?? item.currentKm;
                const itemVehicleEndKms = (rawItemKm !== undefined && rawItemKm !== null && rawItemKm !== "")
                    ? Number(rawItemKm)
                    : defaultVehicleKm;

                const tyre = tyreMap.get(tyreId) || await fetchActiveTyreOrThrow(tx, {
                    tyreId,
                    clientId,
                    companyId,
                    include: {
                        stockStatus: true,
                        inventoryStatus: true,
                        tyreItem: {
                            include: {
                                model: true,
                            },
                        },
                    },
                });

                if (tyre.currentVehicleId !== vehicleId) {
                    throw AppError.badRequest(`Tyre '${tyre.tyreNumber}' is not currently fitted on the selected ${isTrailer ? "trailer" : "vehicle"}`);
                }

                const activeHistory = historyMap.get(tyreId) || await tx.MST_FLT_Tyre_History.findFirst({
                    where: { tyreId, vehicleId, receiveDate: null },
                    orderBy: { issueDate: "desc" },
                });
                if (!activeHistory) {
                    throw AppError.notFound(`No active tyre history found for tyre '${tyre.tyreNumber}' on this ${isTrailer ? "trailer" : "vehicle"}`);
                }

                const receiptDayStr = moment(parsedReceiptDate).tz("Asia/Kolkata").format("YYYY-MM-DD");
                if (activeHistory.issueDate) {
                    const issueDayStr = moment(activeHistory.issueDate).tz("Asia/Kolkata").format("YYYY-MM-DD");
                    if (receiptDayStr < issueDayStr) {
                        throw AppError.badRequest(
                            `Receipt date (${receiptDayStr}) cannot be earlier than issue date (${issueDayStr}) for tyre '${tyre.tyreNumber}'.`
                        );
                    }
                }

                const vehicleStartKms = Number(activeHistory.vehicleStartKms || 0);
                const runKms = itemVehicleEndKms - vehicleStartKms;
                if (runKms < 0) {
                    throw AppError.badRequest(
                        `${isTrailer ? "Trailer" : "Vehicle"} current KM (${itemVehicleEndKms}) cannot be less than issue KM (${vehicleStartKms}) for tyre '${tyre.tyreNumber}'`
                    );
                }

                const rawDepth = (item.currentDepth !== undefined && item.currentDepth !== null && item.currentDepth !== "")
                    ? item.currentDepth
                    : (item.receiptNsd !== undefined && item.receiptNsd !== null && item.receiptNsd !== "")
                        ? item.receiptNsd
                        : (item.currentNSD !== undefined && item.currentNSD !== null && item.currentNSD !== "")
                            ? item.currentNSD
                            : (item.nsd !== undefined && item.nsd !== null && item.nsd !== "")
                                ? item.nsd
                                : item.depth;

                let newDepth = tyre.currentDepth;
                let newCurrentCost = tyre.currentCost;

                if (rawDepth !== undefined && rawDepth !== null && rawDepth !== "") {
                    newDepth = Number(rawDepth);
                    const previousDepth = (tyre.currentDepth !== null && tyre.currentDepth !== undefined)
                        ? Number(tyre.currentDepth)
                        : (activeHistory.receiptNsd ?? activeHistory.issueNsd ?? null);

                    validateNsdNotIncreased(newDepth, previousDepth, `tyre '${tyre.tyreNumber}'`);

                    if (previousDepth !== null && newDepth < Number(previousDepth)) {
                        const modelNsd = await resolveTyreModelNsd(tx, tyre, { activeHistory, previousDepth });
                        const purchaseCost = Number(tyre.purchaseCost || tyre.currentCost || 0);
                        if (purchaseCost > 0 && modelNsd > 0) {
                            newCurrentCost = calculateTyreCurrentCost({
                                purchaseCost,
                                modelNsd,
                                currentNsd: newDepth,
                                fallbackCost: tyre.currentCost,
                            });
                        }
                    }
                }

                const tyreEndKms = (activeHistory.startKms || 0) + runKms;
                await tx.MST_FLT_Tyre_History.update({
                    where: { id: activeHistory.id },
                    data: {
                        movementTypeId: MOVEMENT.id,
                        receiveDate: parsedReceiptDate,
                        receiptLocationId: locationId,
                        endKms: tyreEndKms,
                        runKms: runKms,
                        vehicleEndKms: itemVehicleEndKms,
                        receiptNsd: newDepth,
                        stockStatusId: availableStockStatus.id,
                        inventoryStatusId: effectiveInventoryStatus.id,
                    },
                });

                const updatedTotalKms = (tyre.totalKms || 0) + runKms;

                await tx.MST_FLT_Tyre_Master.update({
                    where: { id: tyreId },
                    data: {
                        inventoryStatusId: effectiveInventoryStatus.id,
                        stockStatusId: availableStockStatus.id,
                        currentVehicleId: null,
                        currentLocationId: locationId,
                        currentStoreId: storeId || null,
                        wheelPositionId: null,
                        stepney: false,
                        currentDepth: newDepth,
                        currentCost: newCurrentCost !== undefined ? newCurrentCost : tyre.currentCost,
                        currentKms: tyreEndKms,
                        totalKms: updatedTotalKms,
                        updateBy: createdBy,
                        updateAt: new Date(),
                    },
                });

                if (itemVehicleEndKms > Number(vehicle.totalKilometer || 0)) {
                    await tx.MST_FLT_Vehicle.update({
                        where: { id: vehicleId },
                        data: { totalKilometer: itemVehicleEndKms },
                    });
                }

                const tyreItem = itemMap.get(tyre.tyreItemId) || await tx.MST_INV_Item.findFirst({
                    where: { id: tyre.tyreItemId },
                    select: { itemGroupId: true, itemSubGroupId: true, uom: true },
                });
                if (!tyreItem) throw AppError.notFound(`Tyre item not found for tyre '${tyre.tyreNumber}'`);

                const transaction = await createInventoryTransaction(tx, {
                    docType: "TYRE-RECEIPT",
                    docNumber: tyre.tyreNumber,
                    trxDate: parsedReceiptDate,
                    itemGroupId: tyreItem.itemGroupId,
                    locationId,
                    storeId,
                    companyId,
                    clientId,
                    user: { id: createdById, role: createdByRole, name: createdBy },
                    documentId: tyreId,
                });

                const existingSerial = serialMap.get(`${tyre.tyreItemId}_${tyre.tyreNumber}`) || await tx.INV_OnHand_Serial.findFirst({
                    where: { serialNo: tyre.tyreNumber, itemId: tyre.tyreItemId },
                    include: { onHandInventoryLot: true },
                });

                if (existingSerial) {
                    const issuedOnHand = await tx.INV_OnHand_Header.findFirst({
                        where: { id: existingSerial.onHandInventoryId },
                    });

                    const { lotRecords } = await moveOnHandInventory(tx, {
                        tyreItemId: tyre.tyreItemId,
                        serial: existingSerial,
                        sourceOnHand: issuedOnHand,
                        sourceStatusId: existingSerial.inventoryStatusId,
                        sourceStockStatusId: existingSerial.stockStatusId,
                        target: {
                            locationId,
                            storeId: existingSerial.storeId || storeId,
                            inventoryStatusId: effectiveInventoryStatus.id,
                            stockStatusId: availableStockStatus.id,
                            companyId,
                            clientId,
                        },
                        date: parsedReceiptDate,
                    });

                    await batchInsertSafe(
                        tx,
                        "INV_TRX_Lot",
                        lotRecords.map((lot) => ({
                            transactionId: transaction.id,
                            lotNum: lot.lotNum,
                            qty: lot.qty,
                            rate: lot.rate,
                            itemId: lot.itemId,
                        }))
                    );
                } else {
                    const newOnHand = await tx.INV_OnHand_Header.upsert({
                        where: {
                            itemId_locationId_storeId_inventoryStatusId_stockStatusId_companyId: {
                                itemId: tyre.tyreItemId,
                                locationId,
                                storeId,
                                inventoryStatusId: effectiveInventoryStatus.id,
                                stockStatusId: availableStockStatus.id,
                                companyId,
                            },
                        },
                        update: { stockQty: { increment: 1 } },
                        create: {
                            itemId: tyre.tyreItemId,
                            itemGroupId: tyreItem.itemGroupId,
                            itemSubGroupId: tyreItem.itemSubGroupId,
                            locationId,
                            storeId,
                            companyId,
                            clientId,
                            stockQty: 1,
                            uom: tyreItem.uom || "NOS",
                            inventoryStatusId: effectiveInventoryStatus.id,
                            stockStatusId: availableStockStatus.id,
                        },
                    });

                    const newLot = await tx.INV_OnHand_Lot.upsert({
                        where: {
                            itemId_locationId_storeId_lotNo_inventoryStatusId_stockStatusId: {
                                itemId: tyre.tyreItemId,
                                locationId,
                                storeId,
                                lotNo: "DEFAULT",
                                inventoryStatusId: effectiveInventoryStatus.id,
                                stockStatusId: availableStockStatus.id,
                            },
                        },
                        update: { qty: { increment: 1 } },
                        create: {
                            onHandInventoryId: newOnHand.id,
                            itemId: tyre.tyreItemId,
                            itemGroupId: tyreItem.itemGroupId,
                            itemSubGroupId: tyreItem.itemSubGroupId,
                            locationId,
                            storeId,
                            lotNo: "DEFAULT",
                            qty: 1,
                            rate: 0,
                            totalValue: 0,
                            inventoryStatusId: effectiveInventoryStatus.id,
                            stockStatusId: availableStockStatus.id,
                        },
                    });

                    await tx.INV_OnHand_Serial.create({
                        data: {
                            serialNo: tyre.tyreNumber,
                            itemId: tyre.tyreItemId,
                            locationId,
                            storeId,
                            inventoryStatusId: effectiveInventoryStatus.id,
                            stockStatusId: availableStockStatus.id,
                            onHandInventoryId: newOnHand.id,
                            onHandInventoryLotId: newLot.id,
                        },
                    });

                    await recordInventoryReceipt(tx, {
                        itemId: tyre.tyreItemId,
                        itemGroupId: tyreItem.itemGroupId,
                        itemSubGroupId: tyreItem.itemSubGroupId,
                        locationId,
                        storeId,
                        inventoryStatusId: effectiveInventoryStatus.id,
                        stockStatusId: availableStockStatus.id,
                        qty: 1,
                        date: parsedReceiptDate,
                        companyId,
                        clientId,
                    });
                }

                await batchInsertSafe(tx, "INV_TRX_Serial", [
                    { transactionId: transaction.id, itemId: tyre.tyreItemId, serialNo: tyre.tyreNumber },
                ]);

                await batchInsertSafe(tx, "INV_TRX_Detail", [
                    {
                        transactionId: transaction.id,
                        itemId: tyre.tyreItemId,
                        itemSubGroupId: tyreItem.itemSubGroupId,
                        qty: 1,
                        uom: tyreItem.uom || "NOS",
                        inventoryStatusId: effectiveInventoryStatus.id,
                        stockStatusId: availableStockStatus.id,
                    },
                ]);

                processedTyres.push({
                    tyreId,
                    tyreNumber: tyre.tyreNumber,
                    inventoryStatusId: effectiveInventoryStatus.id,
                    inventoryStatus: effectiveInventoryStatus.status || effectiveInventoryStatus.code,
                });
            }

            return {
                message: `${processedTyres.length} tyre(s) received from ${isTrailer ? "trailer" : "vehicle"} successfully`,
                data: processedTyres,
            };
        }, { timeout: 30000, maxWait: 10000 });
    } catch (err) {
        throw commonHandler(err, "TyreMaster", "receiptFromVehicle");
    }
};

const ALLOWED_TYRE_MASTER_FIELDS = new Set([
    "tyreNumber",
    "tyreItemId",
    "tyreTypeId",
    "make",
    "model",
    "size",
    "stockStatusId",
    "inventoryStatusId",
    "totalKms",
    "currentKms",
    "currentDepth",
    "initialDepth",
    "initialKm",
    "purchaseDate",
    "purchaseBillNo",
    "purchaseCost",
    "currentCost",
    "vendorId",
    "oemVehicleId",
    "currentVehicleId",
    "currentLocationId",
    "currentStoreId",
    "wheelPositionId",
    "stepney",
    "life",
    "remarks",
    "companyId",
    "clientId",
    "createdBy",
    "createdById",
    "createdByRole",
    "createdAt",
    "updateBy",
    "updateAt",
]);

function sanitizeTyreMasterPayload(body = {}, isUpdate = false) {
    const cleaned = {};
    for (const [key, value] of Object.entries(body)) {
        if (!ALLOWED_TYRE_MASTER_FIELDS.has(key)) continue;

        if (isUpdate && ["id", "createdAt", "createdBy", "createdById", "createdByRole", "currentDepth", "initialDepth"].includes(key)) {
            continue;
        }

        if (key === "purchaseDate" && value) {
            const d = new Date(value);
            cleaned[key] = Number.isNaN(d.getTime()) ? null : d;
        } else {
            cleaned[key] = value;
        }
    }
    return cleaned;
}

tyreService.addTyreMaster = async (body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            await ensureTyreNumberIsUnique(tx, {
                tyreNumber: body.tyreNumber,
                clientId: body.clientId,
                companyId: body.companyId,
            });

            if (body.wheelPositionId !== undefined || body.wheelPosition !== undefined) {
                const rawWheelPos = body.wheelPositionId !== undefined ? body.wheelPositionId : body.wheelPosition;
                if (rawWheelPos) {
                    const wheelPosRecord = await resolveWheelPositionRecord(tx, rawWheelPos);
                    body.wheelPositionId = wheelPosRecord ? wheelPosRecord.id : rawWheelPos;
                } else {
                    body.wheelPositionId = null;
                }
            }

            const data = sanitizeTyreMasterPayload(body, false);
            if (data.initialDepth === undefined || data.initialDepth === null || data.initialDepth === "") {
                data.initialDepth = data.currentDepth ?? null;
            }
            const tyre = await tx.MST_FLT_Tyre_Master.create({ data });
            return { message: "Tyre master added successfully", data: tyre };
        }, { timeout: 30000, maxWait: 10000 });
    } catch (err) {
        throw commonHandler(err, "TyreMaster", "addTyreMaster");
    }
};

tyreService.updateTyreMaster = async (tyreId, body) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const existing = await fetchActiveTyreOrThrow(tx, {
                tyreId,
                clientId: body.clientId,
                companyId: body.companyId,
            });

            if (body.currentDepth !== undefined && body.currentDepth !== null && body.currentDepth !== "") {
                if (existing.currentDepth !== null && existing.currentDepth !== undefined && Number(body.currentDepth) !== Number(existing.currentDepth)) {
                    throw AppError.badRequest("Tyre depth (NSD) cannot be updated from Tyre Master");
                }
            }

            if (body.tyreNumber && body.tyreNumber !== existing.tyreNumber) {
                await ensureTyreNumberIsUnique(tx, {
                    tyreNumber: body.tyreNumber,
                    clientId: body.clientId,
                    companyId: body.companyId,
                    excludeId: tyreId,
                });
            }

            if (body.wheelPositionId !== undefined || body.wheelPosition !== undefined) {
                const rawWheelPos = body.wheelPositionId !== undefined ? body.wheelPositionId : body.wheelPosition;
                if (rawWheelPos) {
                    const wheelPosRecord = await resolveWheelPositionRecord(tx, rawWheelPos);
                    body.wheelPositionId = wheelPosRecord ? wheelPosRecord.id : rawWheelPos;
                } else {
                    body.wheelPositionId = null;
                }
            }

            const data = {
                ...sanitizeTyreMasterPayload(body, true),
                updateBy: body.updateBy || "System",
                updateAt: new Date(),
            };

            const updated = await tx.MST_FLT_Tyre_Master.update({
                where: { id: tyreId },
                data,
            });

            return { message: "Tyre master updated successfully", data: updated };
        }, { timeout: 30000, maxWait: 10000 });
    } catch (err) {
        throw commonHandler(err, "TyreMaster", "updateTyreMaster");
    }
};

tyreService.updateInventoryStatus = async (tyreId, body) => {
    try {
        const { clientId, companyId, updateBy, inventoryStatusId } = body;

        return await prisma.$transaction(async (tx) => {
            const tyre = await fetchActiveTyreOrThrow(tx, {
                tyreId,
                clientId,
                companyId,
                include: { stockStatus: true, inventoryStatus: true },
            });

            if (tyre.inventoryStatusId === inventoryStatusId) {
                throw AppError.badRequest("Tyre already has the selected inventory status.");
            }

            if (tyre.stockStatus?.nameCode === "Issued") {
                throw AppError.badRequest("Tyre is already issued and cannot have its inventory status updated.");
            }

            await syncTyreInventoryStatus(tx, { tyre, inventoryStatusId, updateBy });

            await tx.MST_FLT_Tyre_Status_History.create({
                data: {
                    tyreId: tyre.id,
                    fromStatusId: tyre.inventoryStatusId,
                    toStatusId: inventoryStatusId,
                    changeDate: new Date(),
                    changedBy: updateBy,
                    remarks: body.remarks || null,
                },
            });

            return { message: "Tyre inventory status updated successfully." };
        });
    } catch (err) {
        throw commonHandler(err, "Tyre", "updateInventoryStatus");
    }
};

module.exports = tyreService;
