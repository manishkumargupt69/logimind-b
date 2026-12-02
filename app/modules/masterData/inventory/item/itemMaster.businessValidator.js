"use strict";

function hasValue(value) {
  return value !== undefined && value !== null && value !== "";
}

function normalizeString(value) {
  return hasValue(value) ? String(value).trim().toLowerCase() : null;
}

function normalizeBoolean(value) {
  return value === true ||
    value === 1 ||
    (typeof value === "string" &&
      ["true", "yes", "y", "1"].includes(value.trim().toLowerCase()));
}

function validateNonNegative(errors, field, value, label) {
  const number = Number(value);
  if (hasValue(value) && !Number.isNaN(number) && number < 0) {
    errors.push(`${label} cannot be negative`);
  }
}

// itemId follows the PREFIX+sequence pattern seen in real DB rows (e.g. "ITEM868", "ITEM679")
function extractItemIdSequence(itemId) {
  if (!itemId) return 0;
  const match = String(itemId).match(/(\d+)\s*$/);
  return match ? parseInt(match[1], 10) : 0;
}

function buildItemId(sequence) {
  return `ITEM${sequence}`;
}

async function validateItemMasterBusinessRows(rows, context, prisma) {
  const results = [];

  if (!Array.isArray(rows) || !rows.length) return results;

  const companyId = context?.companyId;
  const clientId = context?.clientId;

  const clientWhere = clientId === 1000
    ? { clientId }
    : { clientId: { in: [clientId, 1000] } };

  const goodsOption = await prisma.MST_GBL_GeneralCode.findFirst({
    where: {
      deleted: false,
      codeType: "GoodsService",
      codeValue: { equals: "Goods", mode: "insensitive" },
    },
    select: { id: true },
  });
  const goodsOptionId = goodsOption?.id ?? null;

  // Pre-load all valid UOM options from UOM Master (MST_GBL_UOM)
  const uomRecords = await prisma.MST_GBL_UOM.findMany({
    where: {
      deleted: false,
      ...clientWhere,
    },
    select: {
      options: true,
      clientId: true,
    },
  });

  const validUomSet = new Set();
  const canonicalUomMap = new Map();

  for (const record of uomRecords) {
    const rawOptions = record.options;
    if (!rawOptions) continue;

    let optionList = [];
    if (Array.isArray(rawOptions)) {
      optionList = rawOptions;
    } else if (Array.isArray(rawOptions.labels)) {
      optionList = rawOptions.labels;
    }

    for (const opt of optionList) {
      if (!opt) continue;
      if (typeof opt === "string" && opt.trim()) {
        const trimmed = opt.trim();
        const lower = trimmed.toLowerCase();
        validUomSet.add(lower);
        if (!canonicalUomMap.has(lower) || record.clientId === clientId) {
          canonicalUomMap.set(lower, trimmed);
        }
      } else if (typeof opt === "object") {
        const val = opt.value || opt.option || opt.label || opt.name;
        if (typeof val === "string" && val.trim()) {
          const trimmed = val.trim();
          const lower = trimmed.toLowerCase();
          validUomSet.add(lower);
          if (!canonicalUomMap.has(lower) || record.clientId === clientId) {
            canonicalUomMap.set(lower, trimmed);
          }
        }
        const alias = opt.aliasName || opt.alias || opt.valueAlias;
        if (typeof alias === "string" && alias.trim()) {
          const trimmed = alias.trim();
          const lower = trimmed.toLowerCase();
          validUomSet.add(lower);
          if (!canonicalUomMap.has(lower) || record.clientId === clientId) {
            canonicalUomMap.set(lower, trimmed);
          }
        }
      }
    }
  }

  const rawItemCodes = [...new Set(rows.map(r => r.data?.itemCode ? String(r.data.itemCode).trim() : null).filter(Boolean))];

  const existingItemMap = new Map();
  const CHUNK_SIZE = 2000;

  for (let i = 0; i < rawItemCodes.length; i += CHUNK_SIZE) {
    const chunk = rawItemCodes.slice(i, i + CHUNK_SIZE);
    const lowerChunk = chunk.map(c => c.toLowerCase());
    const upperChunk = chunk.map(c => c.toUpperCase());
    const chunkCodesToQuery = [...new Set([...chunk, ...lowerChunk, ...upperChunk])];

    const existingItems = await prisma.MST_INV_Item.findMany({
      where: {
        deleted: false,
        ...(companyId ? { companyId } : {}),
        ...clientWhere,
        itemCode: { in: chunkCodesToQuery },
      },
      select: {
        id: true,
        itemCode: true,
        itemId: true,
        itemName: true,
        clientId: true,
      },
    });

    for (const item of existingItems) {
      const codeKey = normalizeString(item.itemCode);
      if (!existingItemMap.has(codeKey) || (clientId && item.clientId === clientId)) {
        existingItemMap.set(codeKey, item);
      }
    }
  }

  // Seed next itemId sequence for this client
  let nextItemIdSequence = 1;
  try {
    const maxSeqResult = await prisma.$queryRaw`
      SELECT COALESCE(MAX(CAST(SUBSTRING("itemId" FROM '[0-9]+$') AS INTEGER)), 0) AS "maxSeq"
      FROM "MST_INV_Item"
      WHERE "clientId" = ${clientId} AND "itemId" ~ '^ITEM[0-9]+$'
    `;
    if (maxSeqResult && maxSeqResult[0] && maxSeqResult[0].maxSeq != null) {
      nextItemIdSequence = Number(maxSeqResult[0].maxSeq) + 1;
    }
  } catch (_rawErr) {
    const lastItem = await prisma.MST_INV_Item.findFirst({
      where: {
        clientId,
        itemId: { startsWith: 'ITEM' }
      },
      orderBy: { createdAt: 'desc' },
      select: { itemId: true }
    });
    nextItemIdSequence = extractItemIdSequence(lastItem?.itemId) + 1;
  }

  const nonNegativeFields = [
    ["expectedLife", "Expected life"],
    ["MRP", "MRP"],
    ["openingRate", "Opening rate"],
    ["deadStockDays", "Dead stock days"],
    ["minStockLevel", "Minimum stock level"],
    ["maxStockLevel", "Maximum stock level"],
    ["reorderLevel", "Reorder level"],
    ["reorderQty", "Reorder quantity"],
    ["leadTime", "Lead time"],
    ["safetyStock", "Safety stock"],
    ["purchasePrice", "Purchase price"],
    ["vendorLeadTime", "Vendor lead time"],
    ["moq", "Minimum order quantity"],
    ["warrantyPeriod", "Warranty period"],
  ];

  const seenItemCodes = new Set();

  for (const [index, row] of rows.entries()) {
    const rowNumber = row.rowIndex ?? index + 1;
    const data = row.data ?? {};
    const errors = [];

    const itemCodeKey = normalizeString(data.itemCode);
    const existingItem = itemCodeKey ? existingItemMap.get(itemCodeKey) : null;

    if (itemCodeKey) {
      if (seenItemCodes.has(itemCodeKey)) {
        errors.push(`Duplicate item code '${data.itemCode}' found in uploaded file`);
      } else {
        seenItemCodes.add(itemCodeKey);
      }

      if (existingItem && clientId && clientId !== 1000 && existingItem.clientId === 1000) {
        errors.push(`Item '${data.itemCode}' belongs to global master and cannot be modified`);
      }
    }

    // Validate UOM against UOM Master (MST_GBL_UOM) - Mandatory
    if (!hasValue(data.uom)) {
      errors.push("UOM is required");
    } else {
      const normalizedUom = String(data.uom).trim().toLowerCase();
      if (!validUomSet.has(normalizedUom)) {
        errors.push(`UOM '${data.uom}' is invalid. It does not exist in UOM Master`);
      } else if (canonicalUomMap.has(normalizedUom)) {
        data.uom = canonicalUomMap.get(normalizedUom);
      }
    }

    nonNegativeFields.forEach(([field, label]) =>
      validateNonNegative(errors, field, data[field], label)
    );

    const discount = Number(data.discount);
    if (hasValue(data.discount) && !Number.isNaN(discount) && (discount < 0 || discount > 100)) {
      errors.push("Discount must be between 0 and 100");
    }

    const min = Number(data.minStockLevel);
    const max = Number(data.maxStockLevel);

    if (hasValue(data.minStockLevel) && hasValue(data.maxStockLevel) &&
        !Number.isNaN(min) && !Number.isNaN(max) && min > max) {
      errors.push("Minimum stock level cannot exceed maximum stock level");
    }

    const reorder = Number(data.reorderLevel);

    if (hasValue(data.reorderLevel) && hasValue(data.maxStockLevel) &&
        !Number.isNaN(reorder) && !Number.isNaN(max) && reorder > max) {
      errors.push("Reorder level cannot exceed maximum stock level");
    }

    if (normalizeBoolean(data.isFixedAsset)) {
      if (!hasValue(data.assetCodePrefix)) {
        errors.push("Asset code prefix is required for fixed assets");
      }
      if (!hasValue(data.assetTypeId)) {
        errors.push("Asset type is required for fixed assets");
      }
      if (!hasValue(data.depreciationMethodId)) {
        errors.push("Depreciation method is required for fixed assets");
      }
    }

    if (normalizeBoolean(data.invTracking) && !hasValue(data.invTrackingMethodId)) {
      errors.push("Tracking method is required when inventory tracking is enabled");
    }

    const isGoods = goodsOptionId !== null && data.goodsServiceId === goodsOptionId;

    if (isGoods) {
      if (!hasValue(data.makeId)) {
        errors.push("OEM is required when Item Nature is Goods");
      }
      if (!hasValue(data.weightuom)) {
        errors.push("Weight UOM is required when Item Nature is Goods");
      }
      if (!hasValue(data.volumeUom)) {
        errors.push("Volume UOM is required when Item Nature is Goods");
      }
    }

    let proceedData = null;

    if (!errors.length) {
      if (existingItem && (!clientId || clientId === existingItem.clientId || clientId === 1000)) {
        const itemId = existingItem.itemId;
        proceedData = {
          ...data,
          id: existingItem.id,
          itemId,
          nameCode: `${data.itemName || existingItem.itemName} (${itemId})`
        };
      } else {
        const itemId = buildItemId(nextItemIdSequence);
        nextItemIdSequence += 1;

        proceedData = {
          ...data,
          itemId,
          nameCode: `${data.itemName} (${itemId})`
        };
      }
    }

    results.push({
      rowIndex: rowNumber,
      errors,
      proceedData
    });
  }

  return results;
}

module.exports = {
  validateItemMasterBusinessRows,
};