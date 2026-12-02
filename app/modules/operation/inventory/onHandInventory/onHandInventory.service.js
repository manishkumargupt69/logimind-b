const onHandInventoryService = {};
const onHandInventoryRepository = require("./onHandInventory.repository");
const AppError = require('../../../../shared/errors/AppError');
const {
    getOrderBy,
    mapInventoryRecord,
    buildInventorySummary,
    buildInventoryResponse,
} = require("./onHandInventory.mapper");

onHandInventoryService.getItemInventoryByCompany = async (params) => {
    try {
        const {
            itemId,
            companyId,
            locationId,
            clientId,
            page = 1,
            limit = 50,
            sortBy = "createdAt",
            sortOrder = "desc",
            merged = true,
        } = params;

        if (!itemId) throw AppError.badRequest("itemId is required");
        if (!companyId) throw AppError.badRequest("companyId is required");

        const where = {
            itemId,
            companyId,
            ...(clientId && { clientId }),
            ...(locationId && { locationId }),
        };

        const total = await onHandInventoryRepository.countInventory(where);
        const skip = (page - 1) * limit;
        const records = await onHandInventoryRepository.findInventoryRecords(
            where,
            skip,
            limit,
            getOrderBy(sortBy, sortOrder),
        );

        const recordsWithValue = records.map(mapInventoryRecord);
        const summary = buildInventorySummary(recordsWithValue, records);

        return buildInventoryResponse(
            records,
            recordsWithValue,
            summary,
            total,
            page,
            limit,
            merged,
            params.storeId,
        );
    } catch (err) {
        throw AppError.internal(`Failed to fetch item inventory: ${err.message}`);
    }
};

onHandInventoryService.getInventoryStockSummary = async (params) => {
    const {
        companyId: rawCompanyId,
        clientId,
        page = 1,
        limit = 10,
        search,
        itemCode,
        itemName,
        itemGroupId,
        itemSubGroupId,
        branchId,
        branchIds,
        locationId,
        stockStatusId,
        inventoryStatusId,
        sortBy,
        sortOrder = 'asc',
    } = params;

    if (!rawCompanyId) {
        throw AppError.badRequest('company header is required');
    }

    const company = await onHandInventoryRepository.findCompanyByIdOrCode(rawCompanyId);
    if (!company) {
        throw AppError.notFound('Company not found');
    }

    const canonicalCompanyId = company.id;

    // Determine branch filter if any
    const branchFilter = branchIds || branchId || locationId;

    // Fetch branches for this company
    const branches = await onHandInventoryRepository.findBranchesByCompanyId(
        canonicalCompanyId,
        clientId,
        branchFilter
    );

    const branchList = branches.map((b) => ({
        branchId: b.id,
        branchName: b.branchName,
        branchCode: b.branchCode,
    }));

    // Build base where for company
    const baseWhere = {
        companyId: canonicalCompanyId,
        ...(clientId ? { clientId } : {}),
    };

    // Build filter where for items search
    const filterWhere = { ...baseWhere };

    if (branchFilter) {
        if (Array.isArray(branchFilter) && branchFilter.length > 0) {
            filterWhere.locationId = { in: branchFilter };
        } else if (typeof branchFilter === 'string' && branchFilter.trim()) {
            filterWhere.locationId = branchFilter.trim();
        }
    }

    if (itemGroupId) {
        filterWhere.itemGroupId = itemGroupId;
    }

    if (itemSubGroupId) {
        filterWhere.itemSubGroupId = itemSubGroupId;
    }

    if (stockStatusId) {
        filterWhere.stockStatusId = stockStatusId;
    }

    if (inventoryStatusId) {
        filterWhere.inventoryStatusId = inventoryStatusId;
    }

    // Handle search query
    const searchQuery = typeof search === 'string' ? search.trim() : null;
    const searchObject = typeof search === 'object' && search !== null ? search : {};

    const effectiveItemCode = itemCode || searchObject.itemCode;
    const effectiveItemName = itemName || searchObject.itemName;

    if (searchQuery) {
        filterWhere.item = {
            OR: [
                { itemCode: { contains: searchQuery, mode: 'insensitive' } },
                { itemName: { contains: searchQuery, mode: 'insensitive' } },
                { itemId: { contains: searchQuery, mode: 'insensitive' } },
            ],
        };
    } else {
        const itemConditions = {};
        if (effectiveItemCode && typeof effectiveItemCode === 'string' && effectiveItemCode.trim()) {
            itemConditions.itemCode = { contains: effectiveItemCode.trim(), mode: 'insensitive' };
        }
        if (effectiveItemName && typeof effectiveItemName === 'string' && effectiveItemName.trim()) {
            itemConditions.itemName = { contains: effectiveItemName.trim(), mode: 'insensitive' };
        }
        if (Object.keys(itemConditions).length > 0) {
            filterWhere.item = itemConditions;
        }
    }

    // 1. Calculate overall company inventory summary (across baseWhere)
    const companySummaryRecords = await onHandInventoryRepository.findCompanyInventorySummary(baseWhere);
    const uniqueItemIdsSet = new Set();
    let totalStockQty = 0;
    let totalStockValue = 0;

    for (const rec of companySummaryRecords) {
        if (rec.itemId) {
            uniqueItemIdsSet.add(rec.itemId);
        }
        const qty = Number(rec.stockQty || 0);
        totalStockQty += qty;

        let lotValue = 0;
        if (Array.isArray(rec.onHandInventoryLot) && rec.onHandInventoryLot.length > 0) {
            lotValue = rec.onHandInventoryLot.reduce(
                (sum, lot) => sum + Number(lot.totalValue || (Number(lot.qty || 0) * Number(lot.rate || 0)) || 0),
                0
            );
        }
        const unitRate = Number(rec.item?.purchasePrice || rec.item?.openingRate || rec.item?.MRP || 0);
        const recordValue = lotValue > 0 ? lotValue : (qty * unitRate);
        totalStockValue += recordValue;
    }

    // 2. Fetch distinct items matching filterWhere for pagination
    const distinctItems = await onHandInventoryRepository.findDistinctInventoryItems(filterWhere);
    const totalRecords = distinctItems.length;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const limitNumber = Math.max(1, parseInt(limit, 10) || 10);
    const totalPages = Math.ceil(totalRecords / limitNumber) || 1;
    const currentPage = Math.min(pageNumber, totalPages);

    const startIndex = (currentPage - 1) * limitNumber;
    const pageItemIds = distinctItems
        .slice(startIndex, startIndex + limitNumber)
        .map((d) => d.itemId);

    // 3. Fetch records for this page of items
    const itemSummary = [];
    if (pageItemIds.length > 0) {
        const pageRecordsWhere = {
            companyId: canonicalCompanyId,
            itemId: { in: pageItemIds },
            ...(clientId ? { clientId } : {}),
        };

        if (branchFilter) {
            if (Array.isArray(branchFilter) && branchFilter.length > 0) {
                pageRecordsWhere.locationId = { in: branchFilter };
            } else if (typeof branchFilter === 'string' && branchFilter.trim()) {
                pageRecordsWhere.locationId = branchFilter.trim();
            }
        }

        const pageRecords = await onHandInventoryRepository.findInventoryRecordsByItemIds(pageRecordsWhere);

        const itemsMap = new Map();
        for (const itemId of pageItemIds) {
            const branchesObj = {};
            for (const b of branchList) {
                branchesObj[b.branchId] = {
                    stockQty: 0,
                    stockValue: 0,
                };
            }
            itemsMap.set(itemId, {
                itemId,
                itemCode: '',
                itemName: '',
                itemGroupName: '',
                itemSubGroupName: '',
                uom: '',
                totalStockQty: 0,
                totalStockValue: 0,
                branches: branchesObj,
            });
        }

        for (const rec of pageRecords) {
            const itemObj = itemsMap.get(rec.itemId);
            if (!itemObj) continue;

            if (rec.item) {
                if (itemObj.itemId === rec.itemId && rec.item.itemId) {
                    itemObj.itemId = rec.item.itemId;
                }
                if (!itemObj.itemCode) itemObj.itemCode = rec.item.itemCode || '';
                if (!itemObj.itemName) itemObj.itemName = rec.item.itemName || rec.item.nameCode || '';
                if (!itemObj.uom) itemObj.uom = rec.uom || rec.item.uom || '';
            }
            if (rec.itemGroup && !itemObj.itemGroupName) {
                itemObj.itemGroupName = rec.itemGroup.itemGroupName || '';
            }
            if (rec.itemSubGroup && !itemObj.itemSubGroupName) {
                itemObj.itemSubGroupName = rec.itemSubGroup.itemSubGroupName || '';
            }

            const bId = rec.locationId;
            if (!itemObj.branches[bId]) {
                itemObj.branches[bId] = { stockQty: 0, stockValue: 0 };
            }

            const qty = Number(rec.stockQty || 0);
            let lotVal = 0;
            if (Array.isArray(rec.onHandInventoryLot) && rec.onHandInventoryLot.length > 0) {
                lotVal = rec.onHandInventoryLot.reduce(
                    (sum, lot) => sum + Number(lot.totalValue || (Number(lot.qty || 0) * Number(lot.rate || 0)) || 0),
                    0
                );
            }
            const unitRate = Number(rec.item?.purchasePrice || rec.item?.openingRate || rec.item?.MRP || 0);
            const val = lotVal > 0 ? lotVal : (qty * unitRate);

            itemObj.branches[bId].stockQty += qty;
            itemObj.branches[bId].stockValue += val;
        }

        for (const itemObj of itemsMap.values()) {
            let itemQty = 0;
            let itemVal = 0;
            for (const bId of Object.keys(itemObj.branches)) {
                itemObj.branches[bId].stockQty = Math.round(itemObj.branches[bId].stockQty * 100) / 100;
                itemObj.branches[bId].stockValue = Math.round(itemObj.branches[bId].stockValue * 100) / 100;

                itemQty += itemObj.branches[bId].stockQty;
                itemVal += itemObj.branches[bId].stockValue;
            }
            itemObj.totalStockQty = Math.round(itemQty * 100) / 100;
            itemObj.totalStockValue = Math.round(itemVal * 100) / 100;
            itemSummary.push(itemObj);
        }

        // Sorting if requested
        if (sortBy) {
            const isDesc = String(sortOrder).toLowerCase() === 'desc';
            itemSummary.sort((a, b) => {
                let valA = a[sortBy];
                let valB = b[sortBy];

                if (typeof valA === 'string') {
                    return isDesc ? valB.localeCompare(valA) : valA.localeCompare(valB);
                }
                valA = Number(valA || 0);
                valB = Number(valB || 0);
                return isDesc ? valB - valA : valA - valB;
            });
        }
    }

    return {
        company: {
            companyId: company.code || company.id,
            companyName: company.name,
        },
        currentPage,
        totalPages,
        totalRecords,
        branches: branchList,
        summary: {
            totalItems: uniqueItemIdsSet.size,
            totalBranches: branchList.length,
            totalStockQty: Math.round(totalStockQty * 100) / 100,
            totalStockValue: Math.round(totalStockValue * 100) / 100,
        },
        itemSummary,
    };
};

module.exports = onHandInventoryService;

