const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const {
    normalizeInventoryToken,
    summarizeHubCnInvActiveState,
} = require("../../hub/hubMovement.helpers");

const normalizeToken = normalizeInventoryToken;

function extractLoadedGhuTokens(ghus) {
    const tokens = new Set();
    if (!Array.isArray(ghus)) return tokens;

    for (const item of ghus) {
        if (!item) continue;
        if (typeof item === "string" || typeof item === "number") {
            const t = normalizeToken(item);
            if (t) tokens.add(t);
            continue;
        }
        if (typeof item === "object") {
            const candidates = [
                item.labelSerialNo,
                item.serialNo,
                item.packageNumber,
                item.ghuNumber,
                item.ghu,
                item.ghuSerialNo,
                item.ghuCode,
                item.ghuId,
                item.ghuid,
                item.id,
            ];
            for (const c of candidates) {
                const t = normalizeToken(c);
                if (t) tokens.add(t);
            }
        }
    }
    return tokens;
}

function partitionShipmentDetailsForPartialLoad(shipmentDetails = [], loadedCount, loadedTokens, shortageTokenSet = new Set(), shortageCountCap = 0) {
    const slotGroups = [];

    for (const detail of shipmentDetails) {
        const labelSerials = Array.isArray(detail.labelSerials) ? detail.labelSerials : [];
        const serials = Array.isArray(detail.serials) ? detail.serials : [];
        const declaredQty = Number(detail.quantity ?? detail.totalPackages ?? 0) || 0;
        const slotCount = Math.max(declaredQty, labelSerials.length, serials.length, 1);

        const rowLevelMatched = loadedTokens.size > 0 && [
            detail.id,
            detail.ghuSrNo,
            detail.ghuCode,
            detail.ghuid,
        ].some((val) => {
            const tok = normalizeToken(val);
            return tok && loadedTokens.has(tok);
        });

        const slots = [];
        for (let i = 0; i < slotCount; i += 1) {
            const ls = labelSerials[i] || null;
            const sr = serials[i] || null;
            const slotTokens = [ls?.serialNo, ls?.id, sr?.serialNo, sr?.id].map(normalizeToken).filter(Boolean);
            const isPriorShortage = shortageTokenSet.size > 0 && slotTokens.some((tok) => shortageTokenSet.has(tok));
            const slotMatch = loadedTokens.size > 0 && slotTokens.some((tok) => loadedTokens.has(tok));
            slots.push({
                ls,
                sr,
                slotMatch,
                rowLevelMatched,
                isPriorShortage,
                isLoaded: false,
            });
        }
        slotGroups.push({ detail, slots });
    }

    const activePool = slotGroups.flatMap((g) => g.slots.filter((s) => !s.isPriorShortage));
    let remainingPriorShortage = Math.max(0, Number(shortageCountCap || 0) - slotGroups.reduce((sum, g) => sum + g.slots.filter((s) => s.isPriorShortage).length, 0));
    while (remainingPriorShortage > 0 && activePool.length > loadedCount) {
        const tail = activePool.pop();
        if (tail) tail.isPriorShortage = true;
        remainingPriorShortage -= 1;
    }

    let assignedLoaded = 0;

    // Pass 1: explicitly matched package/label/item serials up to loadedCount
    for (const slot of activePool) {
        if (assignedLoaded >= loadedCount) break;
        if (slot.slotMatch) {
            slot.isLoaded = true;
            assignedLoaded += 1;
        }
    }

    // Pass 2: whole-GHU matches when slot-level serials were not matched
    for (const slot of activePool) {
        if (assignedLoaded >= loadedCount) break;
        if (!slot.isLoaded && slot.rowLevelMatched) {
            slot.isLoaded = true;
            assignedLoaded += 1;
        }
    }

    // Pass 3: deterministic positional fill up to loadedCount if ghus was omitted or partial
    for (const slot of activePool) {
        if (assignedLoaded >= loadedCount) break;
        if (!slot.isLoaded) {
            slot.isLoaded = true;
            assignedLoaded += 1;
        }
    }

    return slotGroups.map((group) => ({
        detail: group.detail,
        loadedSlots: group.slots.filter((s) => s.isLoaded),
        shortSlots: group.slots.filter((s) => !s.isLoaded && !s.isPriorShortage),
    }));
}

async function transferShortGhusToSuffixGc(db, { shipmentDetails = [], suffixGcId, loadedCount, ghus, shortageTokenSet = new Set(), shortageCountCap = 0 }) {
    if (!Array.isArray(shipmentDetails) || shipmentDetails.length === 0) return;

    const loadedTokens = extractLoadedGhuTokens(ghus);
    const partitioned = partitionShipmentDetailsForPartialLoad(shipmentDetails, loadedCount, loadedTokens, shortageTokenSet, shortageCountCap);

    for (const { detail, loadedSlots, shortSlots } of partitioned) {
        if (shortSlots.length === 0) continue;

        if (loadedSlots.length === 0) {
            // Entire GHU line item was left short: unlink from main GC and link to suffix GC
            await db.OM_BR_Goods.update({
                where: { id: detail.id },
                data: { gcId: suffixGcId },
            });
            continue;
        }

        // Split GHU line item proportionally between loaded (main GC) and short (suffix GC)
        const totalSlots = loadedSlots.length + shortSlots.length;
        const keepRatio = loadedSlots.length / (totalSlots || 1);

        const origTotalWeight = Number(detail.totalWeight ?? 0);
        const origTotalVolume = Number(detail.totalVolume ?? 0);
        const origGoodsValue = Number(detail.goodsValue ?? 0);

        const keptWeight = Math.round(origTotalWeight * keepRatio * 1000) / 1000;
        const movedWeight = Math.round((origTotalWeight - keptWeight) * 1000) / 1000;
        const keptVolume = Math.round(origTotalVolume * keepRatio * 1000) / 1000;
        const movedVolume = Math.round((origTotalVolume - keptVolume) * 1000) / 1000;
        const keptValue = Math.round(origGoodsValue * keepRatio * 1000) / 1000;
        const movedValue = Math.round((origGoodsValue - keptValue) * 1000) / 1000;
        const hasTotalPackages = detail.totalPackages !== null && detail.totalPackages !== undefined;

        await db.OM_BR_Goods.update({
            where: { id: detail.id },
            data: {
                quantity: loadedSlots.length,
                totalWeight: keptWeight,
                totalVolume: keptVolume,
                goodsValue: keptValue,
                ...(hasTotalPackages ? { totalPackages: loadedSlots.length } : {}),
            },
        });

        const suffixGoods = await db.OM_BR_Goods.create({
            data: {
                ghuid: detail.ghuid,
                ghuName: detail.ghuName,
                ghuCode: detail.ghuCode,
                ghuDescription: detail.ghuDescription,
                ghuSrNo: detail.ghuSrNo,
                quantity: shortSlots.length,
                weight: detail.weight,
                totalWeight: movedWeight,
                totalVolume: movedVolume,
                totalDistance: detail.totalDistance,
                totalPackages: hasTotalPackages ? shortSlots.length : null,
                weightUom: detail.weightUom,
                volumeUom: detail.volumeUom,
                goodsValue: movedValue,
                hsnCode: detail.hsnCode,
                dimensions: detail.dimensions,
                isHazardous: detail.isHazardous,
                materialId: detail.materialId,
                materialGroup: detail.materialGroup,
                bookingRequestId: detail.bookingRequestId,
                gcId: suffixGcId,
                articleMasterId: detail.articleMasterId,
            },
        });

        const movedLabelSerialIds = shortSlots.map((s) => s.ls?.id).filter(Boolean);
        if (movedLabelSerialIds.length > 0) {
            await db.OM_CN_Goods_Label_Serial.updateMany({
                where: { id: { in: movedLabelSerialIds } },
                data: { shipmentDetailId: suffixGoods.id },
            });
        }

        const movedSerialIds = shortSlots.map((s) => s.sr?.id).filter(Boolean);
        if (movedSerialIds.length > 0) {
            await db.OM_CN_Goods_Serial.updateMany({
                where: { id: { in: movedSerialIds } },
                data: { shipmentDetailId: suffixGoods.id },
            });
        }
    }
}

async function cloneJobsForSuffixGc(db, { currentGc, suffixGc, suffixGcNumber, trip, segment, remainingPackages, suffixWeight, suffixVolume }) {
    let sourceJobs = Array.isArray(currentGc.bookingJobs) ? [...currentGc.bookingJobs] : [];
    if (!sourceJobs.length && currentGc.bookingId) {
        sourceJobs = await db.OPS_BR_Job.findMany({
            where: { bookingRequestId: currentGc.bookingId, gcId: null },
            orderBy: { sequence: "asc" },
        });
    }
    sourceJobs.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

    let startIndex = -1;
    if (trip?.id) {
        startIndex = sourceJobs.findIndex((j) => j.tripId === trip.id && j.status !== "Completed");
    }
    if (startIndex < 0) {
        startIndex = sourceJobs.findIndex((j) => j.status !== "Completed");
    }
    if (startIndex < 0 && sourceJobs.length > 0) {
        startIndex = sourceJobs.length - 1;
    }

    const jobsToClone = startIndex >= 0
        ? sourceJobs.slice(startIndex).filter((j, idx) => idx === 0 || j.status !== "Completed")
        : [];

    if (jobsToClone.length === 0) {
        const created = await db.OPS_BR_Job.create({
            data: {
                serviceName: "Transportation",
                subServiceName: "PTL Transportation",
                jobName: `Suffix Job (${suffixGcNumber})`,
                jobLocation: "Pickup",
                jobType: "TRANSPORT",
                descriptions: `Suffix Job for ${suffixGcNumber}`,
                sequence: 1,
                mandatory: true,
                legBehavior: "Linehaul",
                totalPackages: remainingPackages,
                totalWeight: suffixWeight,
                totalVolume: suffixVolume,
                totalDistance: currentGc.totalDistance || 0,
                distance: currentGc.totalDistance || 0,
                transitTime: null,
                expectedDeliveryDate: currentGc.edd || null,
                from: currentGc.consignorAddress || currentGc.servingBranchId,
                to: currentGc.consigneeAddress || currentGc.deliveryBranchId,
                mode: "Road",
                status: "Due",
                bookingRequestId: currentGc.bookingId || null,
                companyId: currentGc.companyId,
                branchId: segment?.branchId || currentGc.bookingBranchId,
                clientId: currentGc.clientId,
                gcId: suffixGc.id,
            },
        });
        return [created];
    }

    const createdJobs = [];
    for (let idx = 0; idx < jobsToClone.length; idx += 1) {
        const srcJob = jobsToClone[idx];
        const created = await db.OPS_BR_Job.create({
            data: {
                serviceName: srcJob.serviceName || "Transportation",
                subServiceName: srcJob.subServiceName || "PTL Transportation",
                jobId: srcJob.jobId || null,
                jobName: srcJob.jobName || `Suffix Job (${suffixGcNumber})`,
                jobLocation: srcJob.jobLocation || "Pickup",
                jobType: srcJob.jobType || "TRANSPORT",
                descriptions: srcJob.descriptions || `Suffix Job for ${suffixGcNumber}`,
                instructions: srcJob.instructions || null,
                sequence: idx + 1,
                mandatory: srcJob.mandatory !== undefined ? srcJob.mandatory : true,
                legBehavior: srcJob.legBehavior || "Linehaul",
                totalPackages: remainingPackages,
                totalWeight: suffixWeight,
                totalVolume: suffixVolume,
                totalDistance: srcJob.totalDistance ?? currentGc.totalDistance ?? 0,
                distance: srcJob.distance ?? currentGc.totalDistance ?? 0,
                transitTime: srcJob.transitTime ?? null,
                expectedDeliveryDate: srcJob.expectedDeliveryDate || currentGc.edd || null,
                from: srcJob.from || currentGc.consignorAddress || currentGc.servingBranchId,
                to: srcJob.to || currentGc.consigneeAddress || currentGc.deliveryBranchId,
                mode: srcJob.mode || "Road",
                status: idx === 0 ? "Due" : "Not_Due",
                bookingRequestId: currentGc.bookingId || srcJob.bookingRequestId || null,
                companyId: srcJob.companyId || currentGc.companyId,
                branchId: idx === 0
                    ? (segment?.branchId || srcJob.branchId || currentGc.bookingBranchId)
                    : (srcJob.branchId || currentGc.bookingBranchId),
                clientId: srcJob.clientId || currentGc.clientId,
                gcId: suffixGc.id,
                tripId: null,
            },
        });
        createdJobs.push(created);
    }

    return createdJobs;
}

/**
 * Validates loaded package quantity against a target GC (Main or Suffix GC).
 * If loadedQty < totalPackages, creates a child Suffix GC (e.g. CN1001-S1 or CN1001-S1-S1)
 * with the remaining un-loaded packages/GHUs and creates corresponding OPS_BR_Job rows for independent planning.
 */
async function processPartialLoadSuffixGc(tx, { gcNumber, loadedQty, ghus, trip, segment, createdBy, createdById, createdByRole }) {
    const db = tx || prisma;

    if (!gcNumber || loadedQty === undefined || loadedQty === null) {
        return { isPartial: false, suffixGc: null };
    }

    const currentGc = await db.OM_CN_Header.findFirst({
        where: {
            gcNumber: String(gcNumber).trim(),
            ...(trip?.clientId ? { clientId: trip.clientId } : {}),
        },
        include: {
            shipmentDetails: {
                orderBy: { id: "asc" },
                include: {
                    labelSerials: { orderBy: { createdAt: "asc" } },
                    serials: { orderBy: { createdAt: "asc" } },
                },
            },
            bookingJobs: {
                orderBy: { sequence: "asc" },
            },
            booking: true,
        },
    });

    if (!currentGc) return { isPartial: false, suffixGc: null };

    const loadBranchId = segment?.branchId || trip?.branchId || null;
    let hubState = null;
    if (loadBranchId && db.HUB_INV_CN_Header?.findFirst) {
        const receivedHubInv = await db.HUB_INV_CN_Header.findFirst({
            where: {
                gcId: currentGc.id,
                branchId: loadBranchId,
                status: "received",
                ...(currentGc.clientId ? { clientId: currentGc.clientId } : {}),
            },
            orderBy: { createdAt: "desc" },
            include: { transactions: true },
        });
        if (receivedHubInv) {
            hubState = summarizeHubCnInvActiveState(receivedHubInv);
        }
    }

    const cnTotalPackages = currentGc.totalPackages ?? 0;
    const totalPackages = hubState ? hubState.activePackageCount : cnTotalPackages;
    const loadedCount = Number(loadedQty);

    if (Number.isNaN(loadedCount) || loadedCount <= 0 || loadedCount >= totalPackages || totalPackages <= 0) {
        return { isPartial: false, suffixGc: null };
    }

    // Partial load scenario
    const remainingPackages = totalPackages - loadedCount;
    const loadRatio = loadedCount / (cnTotalPackages || totalPackages || 1);
    const suffixRatio = remainingPackages / (cnTotalPackages || totalPackages || 1);

    const mainWeight = currentGc.totalWeight ?? currentGc.loadWeight ?? 0;
    const mainVolume = currentGc.totalVolume ?? 0;

    const loadedWeight = Math.round(mainWeight * loadRatio * 1000) / 1000;
    const loadedVolume = Math.round(mainVolume * loadRatio * 1000) / 1000;

    const suffixWeight = Math.round(mainWeight * suffixRatio * 1000) / 1000;
    const suffixVolume = Math.round(mainVolume * suffixRatio * 1000) / 1000;

    // Generate Suffix GC Number e.g. CN1001-S1, CN1001-S1-S1, etc.
    const currentGcNumber = currentGc.gcNumber;
    const existingSuffixesCount = await db.OM_CN_Header.count({
        where: {
            gcNumber: { startsWith: `${currentGcNumber}-S` },
            clientId: currentGc.clientId,
            ...(currentGc.companyId ? { companyId: currentGc.companyId } : {}),
        },
    });
    const suffixGcNumber = `${currentGcNumber}-S${existingSuffixesCount + 1}`;

    // Update parent GC packages & metrics for loaded portion
    await db.OM_CN_Header.update({
        where: { id: currentGc.id },
        data: {
            totalPackages: loadedCount,
            totalWeight: loadedWeight,
            loadWeight: loadedWeight,
            totalVolume: loadedVolume,
            updateBy: createdBy || "System",
            updateAt: new Date(),
            remarks: currentGc.remarks
                ? `${currentGc.remarks} | Split on load (${loadedCount}/${totalPackages} loaded on Trip ${trip?.tripNumber || ''})`
                : `Split on load (${loadedCount}/${totalPackages} loaded on Trip ${trip?.tripNumber || ''})`,
        },
    });

    // Create Suffix GC record
    const { id: _id, createdAt: _ca, updateAt: _ua, ...copyData } = currentGc;
    delete copyData.shipmentDetails;
    delete copyData.bookingJobs;
    delete copyData.booking;

    const suffixGc = await db.OM_CN_Header.create({
        data: {
            ...copyData,
            gcNumber: suffixGcNumber,
            parentGcId: currentGc.id,
            gcDate: new Date(),
            servingBranchId: segment?.branchId || currentGc.servingBranchId,
            totalPackages: remainingPackages,
            totalWeight: suffixWeight,
            loadWeight: suffixWeight,
            totalVolume: suffixVolume,
            remarks: `Suffix CN created for remaining ${remainingPackages} packages of ${currentGcNumber}`,
            createdBy: createdBy || "System",
            createdById: createdById || "System",
            createdByRole: createdByRole || "System",
            createdAt: new Date(),
        },
    });

    // Move short/unloaded GHUs (OM_BR_Goods + serials) onto Suffix GC and remove from main GC
    await transferShortGhusToSuffixGc(db, {
        shipmentDetails: currentGc.shipmentDetails,
        suffixGcId: suffixGc.id,
        loadedCount,
        ghus,
        shortageTokenSet: hubState?.shortageTokenSet || new Set(),
        shortageCountCap: hubState?.shortageCount || 0,
    });

    // Create independent OPS_BR_Job sequence (linked strictly via gcId) for Suffix GC
    const suffixJobs = await cloneJobsForSuffixGc(db, {
        currentGc,
        suffixGc,
        suffixGcNumber,
        trip,
        segment,
        remainingPackages,
        suffixWeight,
        suffixVolume,
    });
    const suffixJob = suffixJobs[0] || null;

    // Track CN Tracking for Suffix GC
    await commonUtility.CNTracking({
        cnNumber: suffixGcNumber,
        status: "Suffix Created (Partial Load)",
        fromBranchId: segment?.branchId || currentGc.servingBranchId,
        toBranchId: currentGc.deliveryBranchId,
        createdBy: createdBy || "System",
        createdById: createdById || "System",
        createdByRole: createdByRole || "System",
        gcId: suffixGc.id,
        bookingId: currentGc.bookingId,
        tripId: trip?.id || null,
        clientId: currentGc.clientId,
        companyId: currentGc.companyId,
        tx,
    });

    return {
        isPartial: true,
        parentGc: currentGc,
        suffixGc,
        suffixJob,
        suffixJobs,
        loadedCount,
        remainingPackages,
    };
}

async function hasReceivedHubInvAtLocation(db, gcId, locationBranchId) {
    if (!gcId || !locationBranchId || !db.HUB_INV_CN_Header?.findFirst) return false;
    const inv = await db.HUB_INV_CN_Header.findFirst({
        where: {
            gcId,
            branchId: locationBranchId,
            status: "received",
        },
        orderBy: { createdAt: "desc" },
        include: { transactions: true },
    });
    const state = summarizeHubCnInvActiveState(inv);
    return Boolean(state && state.activePackageCount > 0);
}

/**
 * Merges any Suffix GCs arriving or present at locationBranchId with their Root Main GC (or primary parent GC)
 * ONLY when both pieces are actually present (received/unloaded) at that same locationBranchId.
 */
async function mergeSuffixGcsAtLocation(tx, { gcNumbers, locationBranchId, remarks, createdBy, createdById, createdByRole, clientId, companyId }) {
    const db = tx || prisma;
    if (!Array.isArray(gcNumbers) || !gcNumbers.length || !locationBranchId) return [];

    const mergedResults = [];
    const arrivedGcNumberSet = new Set(gcNumbers.map((g) => String(g || "").trim()).filter(Boolean));

    // Find "Cancelled" status for merged Suffix GCs
    const cancelledStatus = await db.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "CNStatus",
            codeValue: { equals: "Cancelled", mode: "insensitive" },
        },
        select: { id: true },
    });

    for (const rawGcNumber of gcNumbers) {
        const gcNumber = String(rawGcNumber || "").trim();
        if (!gcNumber) continue;

        // Determine Root Base GC Number (e.g. "CN1001-S1-S1" -> "CN1001")
        const rootBaseGcNumber = gcNumber.split("-S")[0];

        // Find all active (non-cancelled) GCs belonging to this root family
        const familyGcs = await db.OM_CN_Header.findMany({
            where: {
                OR: [
                    { gcNumber: rootBaseGcNumber },
                    { gcNumber: { startsWith: `${rootBaseGcNumber}-S` } },
                ],
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
                ...(cancelledStatus ? { gcStatusId: { not: cancelledStatus.id } } : {}),
            },
            orderBy: [{ createdAt: "asc" }],
        });

        if (familyGcs.length <= 1) continue; // Only 1 active piece, nothing to merge yet

        // Root Main GC (or earliest created GC)
        const primaryGc = familyGcs.find((g) => g.gcNumber === rootBaseGcNumber) || familyGcs[0];

        const primaryAtLocation = arrivedGcNumberSet.has(primaryGc.gcNumber)
            || await hasReceivedHubInvAtLocation(db, primaryGc.id, locationBranchId);
        if (!primaryAtLocation) continue;

        // Find Suffix GCs actually present/unloaded at locationBranchId (excluding primary GC and already-merged suffixes)
        const candidateSuffixes = familyGcs.filter(
            (g) => g.id !== primaryGc.id
                && g.gcNumber.includes("-S")
                && Number(g.totalPackages || 0) > 0
                && !String(g.remarks || "").startsWith("Merged back into main CN")
        );
        const suffixesToMerge = [];
        for (const candidate of candidateSuffixes) {
            const suffixAtLocation = arrivedGcNumberSet.has(candidate.gcNumber)
                || await hasReceivedHubInvAtLocation(db, candidate.id, locationBranchId);
            if (suffixAtLocation) {
                suffixesToMerge.push(candidate);
            }
        }

        if (!suffixesToMerge.length) continue;

        for (const suffixGc of suffixesToMerge) {
            const addPkgs = Number(suffixGc.totalPackages || 0);
            const addWeight = Number(suffixGc.totalWeight ?? suffixGc.loadWeight ?? 0);
            const addVolume = Number(suffixGc.totalVolume || 0);

            const mergedPackages = Number(primaryGc.totalPackages || 0) + addPkgs;
            const mergedWeight = Math.round((Number(primaryGc.totalWeight ?? primaryGc.loadWeight ?? 0) + addWeight) * 1000) / 1000;
            const mergedVolume = Math.round((Number(primaryGc.totalVolume || 0) + addVolume) * 1000) / 1000;

            // Update Primary GC with merged totals
            await db.OM_CN_Header.update({
                where: { id: primaryGc.id },
                data: {
                    totalPackages: mergedPackages,
                    totalWeight: mergedWeight,
                    loadWeight: mergedWeight,
                    totalVolume: mergedVolume,
                    updateBy: createdBy || "System",
                    updateAt: new Date(),
                    remarks: primaryGc.remarks
                        ? `${primaryGc.remarks} | Merged suffix ${suffixGc.gcNumber}`
                        : `Merged suffix ${suffixGc.gcNumber}`,
                },
            });

            // Update Primary GC in-memory object for next iteration
            primaryGc.totalPackages = mergedPackages;
            primaryGc.totalWeight = mergedWeight;
            primaryGc.loadWeight = mergedWeight;
            primaryGc.totalVolume = mergedVolume;

            // Zero out merged Suffix GC totals and mark Cancelled / Merged (even when Cancelled CNStatus code doesn't exist)
            await db.OM_CN_Header.update({
                where: { id: suffixGc.id },
                data: {
                    ...(cancelledStatus ? { gcStatusId: cancelledStatus.id } : {}),
                    totalPackages: 0,
                    totalWeight: 0,
                    loadWeight: 0,
                    totalVolume: 0,
                    updateBy: createdBy || "System",
                    updateAt: new Date(),
                    remarks: `Merged back into main CN ${primaryGc.gcNumber} at location${remarks ? ` (${remarks})` : ""}`,
                },
            });

            // Move short GHUs back onto Primary GC before marking Suffix GC Cancelled
            await db.OM_BR_Goods.updateMany({
                where: { gcId: suffixGc.id },
                data: { gcId: primaryGc.id },
            });

            // Mark linked Suffix Job as Completed
            await db.OPS_BR_Job.updateMany({
                where: { gcId: suffixGc.id },
                data: { status: "Completed", remark: `Merged into main CN ${primaryGc.gcNumber}` },
            });

            // Log CN Tracking for Suffix Merge
            await commonUtility.CNTracking({
                cnNumber: suffixGc.gcNumber,
                status: "Suffix Merged",
                fromBranchId: locationBranchId || suffixGc.servingBranchId,
                toBranchId: primaryGc.deliveryBranchId,
                createdBy: createdBy || "System",
                createdById: createdById || "System",
                createdByRole: createdByRole || "System",
                gcId: suffixGc.id,
                bookingId: suffixGc.bookingId,
                clientId: suffixGc.clientId,
                companyId: suffixGc.companyId,
                remarks: `Merged ${suffixGc.gcNumber} (${addPkgs} pkgs) into ${primaryGc.gcNumber}`,
                tx,
            });

            mergedResults.push({
                merged: true,
                mainGcNumber: primaryGc.gcNumber,
                suffixGcNumber: suffixGc.gcNumber,
                totalPackages: mergedPackages,
            });
        }
    }

    return mergedResults;
}

module.exports = {
    processPartialLoadSuffixGc,
    mergeSuffixGcsAtLocation,
};
