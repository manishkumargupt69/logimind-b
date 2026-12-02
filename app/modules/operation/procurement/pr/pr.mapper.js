function mapPrDetails(details = []) {
    return {
        create: details.map((item) => ({
            itemId: item.itemId,
            itemSubGroupId: item.itemSubGroupId,
            itemCode: item.itemCode,
            qty: item.qty,
            uom: item.uom,
            specifications: item.specifications,
            preferredVendorId: item.preferredVendorId || null,
            estimatedCost: item.estimatedCost,
            totalEstimatedCost: item.totalEstimatedCost,
            justification: item.justification,
            remarks: item.remarks,
        })),
    };
}

function mapGroupedApprovedPrs(approvedPRs = []) {
    const grouped = {};

    approvedPRs.forEach((pr) => {
        const prNumber = pr.prNumber;
        const prId = pr.id;

        if (Array.isArray(pr.prDetails)) {
            pr.prDetails.forEach((detail) => {
                const itemGroupId = pr.itemGroup?.id || "";
                const itemSubGroupId = detail.itemSubGroup?.id || "";
                const itemId = detail.item?.id || "";
                const departmentId = pr.departmentId || "";
                const requiredBranchId = pr.requiredBranchId || "";
                const key = `${itemGroupId}_${itemSubGroupId}_${itemId} ${departmentId} ${requiredBranchId}`;

                if (!grouped[key]) {
                    grouped[key] = {
                        departmentId: pr.departmentId,
                        requiredBranchId: pr.requiredBranchId,
                        itemGroup: { id: itemGroupId, nameCode: pr.itemGroup?.nameCode },
                        itemSubGroup: { id: itemSubGroupId, nameCode: detail.itemSubGroup?.nameCode },
                        item: { id: itemId, nameCode: detail.item?.nameCode, description: detail.item?.description },
                        itemCode: detail.itemCode,
                        uom: detail.uom,
                        specifications: detail.specifications,
                        preferredVendorId: detail.preferredVendorId,
                        estimatedCost: detail.estimatedCost,
                        justification: detail.justification,
                        remarks: detail.remarks,
                        quantity: 0,
                        prNumbers: [],
                        prIds: [],
                    };
                }

                grouped[key].quantity += Number(detail.qty) || 0;

                if (!grouped[key].prNumbers.includes(prNumber)) {
                    grouped[key].prNumbers.push(prNumber);
                }

                if (!grouped[key].prIds.includes(prId)) {
                    grouped[key].prIds.push(prId);
                }
            });
        }
    });

    return Object.values(grouped);
}

function mapUniqueItemGroups(rows = []) {
    return rows.map((row) => row.itemGroup);
}

module.exports = {
    mapPrDetails,
    mapGroupedApprovedPrs,
    mapUniqueItemGroups,
};
