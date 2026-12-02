const AppError = require("../../../../shared/errors/AppError");

/**
 * Resolves Model NSD for a tyre.
 * Looks in:
 * 1. tyre.tyreItem.model.nsd (if pre-included)
 * 2. MST_INV_Item.model.nsd (via tyre.tyreItemId)
 * 3. MST_FLT_Product_Model.nsd (via tyre.model modelName match)
 */
async function resolveTyreModelNsd(tx, tyre, context = {}) {
    if (!tyre) return null;

    // 0. Tyre Master stored initialDepth
    if (tyre.initialDepth !== undefined && tyre.initialDepth !== null && Number(tyre.initialDepth) > 0) {
        return Number(tyre.initialDepth);
    }

    // 1. Direct relation tyre.tyreItem.model.nsd
    if (tyre.tyreItem?.model?.nsd !== undefined && tyre.tyreItem?.model?.nsd !== null && Number(tyre.tyreItem.model.nsd) > 0) {
        return Number(tyre.tyreItem.model.nsd);
    }

    // 2. Fetch item model relation via tyreItemId
    if (tyre.tyreItemId) {
        const item = await tx.MST_INV_Item.findFirst({
            where: { id: tyre.tyreItemId },
            include: { model: true },
        });
        if (item?.model?.nsd !== undefined && item?.model?.nsd !== null && Number(item.model.nsd) > 0) {
            return Number(item.model.nsd);
        }
    }

    // 3. Match tyre.model in MST_FLT_Product_Model
    if (tyre.model) {
        const productModel = await tx.MST_FLT_Product_Model.findFirst({
            where: {
                modelName: { equals: String(tyre.model).trim(), mode: "insensitive" },
                deleted: false,
            },
            select: { nsd: true },
        });
        if (productModel?.nsd !== undefined && productModel?.nsd !== null && Number(productModel.nsd) > 0) {
            return Number(productModel.nsd);
        }
    }

    // 4. Try matching model by itemCode or partModel from item
    if (tyre.tyreItemId) {
        const item = await tx.MST_INV_Item.findFirst({
            where: { id: tyre.tyreItemId },
            select: { partModel: true, itemCode: true },
        });
        const candidates = [];
        if (item?.partModel) candidates.push(item.partModel);
        if (item?.itemCode) {
            const parts = item.itemCode.split("-");
            if (parts.length > 0) candidates.push(parts[parts.length - 1]);
        }
        for (const cand of candidates) {
            const pm = await tx.MST_FLT_Product_Model.findFirst({
                where: {
                    modelName: { equals: cand.trim(), mode: "insensitive" },
                    deleted: false,
                },
                select: { nsd: true },
            });
            if (pm?.nsd !== undefined && pm?.nsd !== null && Number(pm.nsd) > 0) {
                return Number(pm.nsd);
            }
        }
    }

    // 5. Context activeHistory issueNsd
    if (context.activeHistory?.issueNsd && Number(context.activeHistory.issueNsd) > 0) {
        return Number(context.activeHistory.issueNsd);
    }

    // 6. Earliest history issueNsd recorded for this tyre
    if (tyre.id) {
        const firstHistory = await tx.MST_FLT_Tyre_History.findFirst({
            where: {
                tyreId: tyre.id,
                issueNsd: { gt: 0 },
            },
            orderBy: { issueDate: "asc" },
            select: { issueNsd: true },
        });
        if (firstHistory?.issueNsd && Number(firstHistory.issueNsd) > 0) {
            return Number(firstHistory.issueNsd);
        }
    }

    // 7. Context previousDepth (if tyre was at baseline depth before reduction)
    if (context.previousDepth && Number(context.previousDepth) > 0) {
        return Number(context.previousDepth);
    }

    // 8. If purchaseCost and currentCost are equal (> 0), currentDepth before reduction is full Model NSD
    const pCost = Number(tyre.purchaseCost || 0);
    const cCost = Number(tyre.currentCost || 0);
    if (pCost > 0 && cCost > 0 && pCost === cCost && tyre.currentDepth && Number(tyre.currentDepth) > 0) {
        return Number(tyre.currentDepth);
    }

    // 9. Back-calculate if partially worn: Model NSD = (Purchase Cost / Current Cost) * Current Depth
    if (pCost > 0 && cCost > 0 && tyre.currentDepth && Number(tyre.currentDepth) > 0) {
        const backCalculated = (pCost / cCost) * Number(tyre.currentDepth);
        if (backCalculated > 0) {
            return Number(backCalculated.toFixed(2));
        }
    }

    return null;
}

/**
 * Calculates tyre currentCost based on formula:
 * ((Purchase cost / Model NSD) * Current NSD)
 */
function calculateTyreCurrentCost({ purchaseCost, modelNsd, currentNsd, fallbackCost }) {
    const pCost = Number(purchaseCost || 0);
    const mNsd = Number(modelNsd || 0);
    const cNsd = Number(currentNsd);

    if (pCost > 0 && mNsd > 0 && !isNaN(cNsd) && cNsd >= 0) {
        return Number(((pCost / mNsd) * cNsd).toFixed(2));
    }

    return fallbackCost !== undefined ? fallbackCost : null;
}

/**
 * Validates that new NSD is not greater than previous NSD.
 * If newNsd > previousNsd, throws 400 Bad Request.
 */
function validateNsdNotIncreased(newNsd, previousNsd, tyreIdentifier = "Tyre") {
    if (newNsd === undefined || newNsd === null || isNaN(Number(newNsd))) {
        return;
    }
    const next = Number(newNsd);
    if (previousNsd !== undefined && previousNsd !== null && !isNaN(Number(previousNsd))) {
        const prev = Number(previousNsd);
        if (prev > 0 && next > prev) {
            throw AppError.badRequest(
                `Current depth/NSD (${next}) cannot be greater than previous depth/NSD (${prev}) for ${tyreIdentifier}`
            );
        }
    }
}

module.exports = {
    resolveTyreModelNsd,
    calculateTyreCurrentCost,
    validateNsdNotIncreased,
};
