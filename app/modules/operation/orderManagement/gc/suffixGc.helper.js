const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonUtility = require("../../../../shared/helpers/commonUtility");

/**
 * Validates loaded package quantity against a target GC (Main or Suffix GC).
 * If loadedQty < totalPackages, creates a child Suffix GC (e.g. CN1001-S1 or CN1001-S1-S1)
 * with the remaining un-loaded packages and creates a corresponding OPS_BR_Job for independent planning.
 */
async function processPartialLoadSuffixGc(tx, { gcNumber, loadedQty, trip, segment, createdBy, createdById, createdByRole }) {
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
            shipmentDetails: true,
            bookingJobs: true,
            booking: true,
        },
    });

    if (!currentGc) return { isPartial: false, suffixGc: null };

    const totalPackages = currentGc.totalPackages ?? 0;
    const loadedCount = Number(loadedQty);

    if (Number.isNaN(loadedCount) || loadedCount <= 0 || loadedCount >= totalPackages || totalPackages <= 0) {
        return { isPartial: false, suffixGc: null };
    }

    // Partial load scenario
    const remainingPackages = totalPackages - loadedCount;
    const loadRatio = loadedCount / (totalPackages || 1);

    const mainWeight = currentGc.totalWeight ?? currentGc.loadWeight ?? 0;
    const mainVolume = currentGc.totalVolume ?? 0;

    const loadedWeight = Math.round(mainWeight * loadRatio * 1000) / 1000;
    const loadedVolume = Math.round(mainVolume * loadRatio * 1000) / 1000;

    const suffixWeight = Math.round((mainWeight - loadedWeight) * 1000) / 1000;
    const suffixVolume = Math.round((mainVolume - loadedVolume) * 1000) / 1000;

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

    // Create a new OPS_BR_Job for the Suffix GC so it can be planned independently
    const mainJob = (currentGc.bookingJobs || [])[0];
    const newJobData = {
        serviceName: mainJob?.serviceName || "Transportation",
        subServiceName: mainJob?.subServiceName || "PTL Transportation",
        jobName: mainJob?.jobName || `Suffix Job (${suffixGcNumber})`,
        jobLocation: mainJob?.jobLocation || "Pickup",
        jobType: mainJob?.jobType || "TRANSPORT",
        descriptions: `Suffix Job for ${suffixGcNumber}`,
        sequence: (mainJob?.sequence || 1) + 1,
        mandatory: true,
        legBehavior: mainJob?.legBehavior || "Linehaul",
        totalPackages: remainingPackages,
        totalWeight: suffixWeight,
        totalVolume: suffixVolume,
        totalDistance: currentGc.totalDistance || 0,
        distance: 0,
        expectedDeliveryDate: currentGc.edd || null,
        from: mainJob?.from || currentGc.consignorAddress || currentGc.servingBranchId,
        to: mainJob?.to || currentGc.consigneeAddress || currentGc.deliveryBranchId,
        mode: mainJob?.mode || "Road",
        status: "Due",
        bookingRequestId: currentGc.bookingId || null,
        companyId: currentGc.companyId,
        branchId: segment?.branchId || currentGc.bookingBranchId,
        clientId: currentGc.clientId,
        gcId: suffixGc.id,
    };

    const suffixJob = await db.OPS_BR_Job.create({ data: newJobData });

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
        loadedCount,
        remainingPackages,
    };
}

/**
 * Merges any Suffix GCs arriving or present at locationBranchId with their Root Main GC (or primary parent GC)
 * if multiple pieces of the same root GC family meet at that location.
 */
async function mergeSuffixGcsAtLocation(tx, { gcNumbers, locationBranchId, remarks, createdBy, createdById, createdByRole, clientId, companyId }) {
    const db = tx || prisma;
    if (!Array.isArray(gcNumbers) || !gcNumbers.length) return [];

    const mergedResults = [];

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

        // Find Suffix GCs arriving or at this location (excluding primary GC)
        const suffixesToMerge = familyGcs.filter((g) => g.id !== primaryGc.id && g.gcNumber.includes("-S"));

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

            // Mark Suffix GC as Cancelled / Merged
            if (cancelledStatus) {
                await db.OM_CN_Header.update({
                    where: { id: suffixGc.id },
                    data: {
                        gcStatusId: cancelledStatus.id,
                        updateBy: createdBy || "System",
                        updateAt: new Date(),
                        remarks: remarks || `Merged back into main CN ${primaryGc.gcNumber} at location`,
                    },
                });
            }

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
