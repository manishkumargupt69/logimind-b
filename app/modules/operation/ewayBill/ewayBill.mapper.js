const dateRegex = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{1,2}):(\d{2}):(\d{2}) ?(AM|PM)?)?$/i;

function parseCustomDateFormat(dateStr) {
    const match = dateStr.match(dateRegex);
    if (!match) {
        return null;
    }

    const [, dd, mm, yyyy, hh = "00", min = "00", ss = "00", ampm] = match;
    let hours = parseInt(hh, 10);

    if (ampm) {
        if (ampm.toUpperCase() === "PM" && hours !== 12) {
            hours += 12;
        }
        if (ampm.toUpperCase() === "AM" && hours === 12) {
            hours = 0;
        }
    }

    const isoDate = new Date(`${yyyy}-${mm}-${dd}T${String(hours).padStart(2, "0")}:${min}:${ss}`);
    return Number.isNaN(isoDate.getTime()) ? null : isoDate.toISOString();
}

function convertAllDatesToISO(obj) {
    function normalize(value) {
        if (Array.isArray(value)) {
            return value.map(normalize);
        }

        if (value && typeof value === "object") {
            const result = {};
            for (const [key, nestedValue] of Object.entries(value)) {
                result[key] = normalize(nestedValue);
            }
            return result;
        }

        if (typeof value === "string") {
            return parseCustomDateFormat(value) || value;
        }

        return value;
    }

    return normalize(obj);
}

function areEqual(a, b) {
    if (a === b) {
        return true;
    }
    if ((a == null && b == null) || (a === "" && b === "")) {
        return true;
    }
    if (typeof a === "bigint" || typeof b === "bigint") {
        return String(a) === String(b);
    }
    if (typeof a === "object" && typeof b === "object") {
        return JSON.stringify(a) === JSON.stringify(b);
    }
    return a === b;
}

function getChanges(oldData, newData, options = {}) {
    const changes = [];
    const uniqueKey = options.uniqueKey || "id";
    const ignoreFields = new Set(options.ignoreFields || []);
    const isIgnored = (field) => ignoreFields.has(field);

    if (Array.isArray(oldData) && Array.isArray(newData)) {
        const oldMap = new Map(oldData.map((item) => [item[uniqueKey], item]));
        const newMap = new Map(newData.map((item) => [item[uniqueKey], item]));

        for (const [key, oldItem] of oldMap.entries()) {
            const newItem = newMap.get(key);

            if (newItem) {
                for (const field of Object.keys(newItem)) {
                    if (!isIgnored(field) && !areEqual(oldItem[field], newItem[field])) {
                        changes.push({ field, id: key, old: oldItem[field], new: newItem[field] });
                    }
                }
                newMap.delete(key);
            } else {
                for (const field of Object.keys(oldItem)) {
                    if (!isIgnored(field)) {
                        changes.push({ field, id: key, old: oldItem[field], new: null });
                    }
                }
            }
        }

        for (const [key, newItem] of newMap.entries()) {
            for (const field of Object.keys(newItem)) {
                if (!isIgnored(field)) {
                    changes.push({ field, id: key, old: null, new: newItem[field] });
                }
            }
        }

        return changes;
    }

    for (const key of Object.keys(newData)) {
        if (!isIgnored(key) && !areEqual(oldData[key], newData[key])) {
            changes.push({ field: key, old: oldData[key], new: newData[key] });
        }
    }

    return changes;
}

function normalizeTaxValues(data) {
    if (data.igstValue) {
        data.cgstValue = 0;
        data.sgstValue = 0;
    } else if (data.cgstValue) {
        data.igstValue = 0;
    } else {
        data.cgstValue = 0;
        data.sgstValue = 0;
        data.igstValue = 0;
    }
}

function prepareIncomingEWayBillData(body) {
    const normalizedBillData = convertAllDatesToISO({ ...body.data });
    normalizeTaxValues(normalizedBillData);
    normalizedBillData.triggeredAt = body.triggeredAt;
    normalizedBillData.eventname = body.eventname;
    normalizedBillData.event = body.event;

    if (Array.isArray(normalizedBillData.itemList) && normalizedBillData.itemList.length > 0) {
        normalizedBillData.itemList = normalizedBillData.itemList.map(({ _id, ...rest }) => rest);
    }

    if (Array.isArray(normalizedBillData.VehiclListDetails) && normalizedBillData.VehiclListDetails.length > 0) {
        normalizedBillData.VehiclListDetails = normalizedBillData.VehiclListDetails
            .map((item) => ({
                ...item,
                fromState: parseInt(item.fromState, 10),
            }))
            .filter((item) => Object.prototype.hasOwnProperty.call(item, "groupNo"));
    }

    return normalizedBillData;
}

function buildChangeLogEntries(changes, meta, moduleName, screenName) {
    return changes.map((change) => ({
        moduleName,
        screenName,
        fieldName: change.field,
        oldValue: JSON.stringify(change.old || change.changes),
        newValue: JSON.stringify(change.new || change.changes),
        changeSource: "Web",
        changedBy: meta.createdBy,
        changedAt: new Date(),
        createdByRole: meta.createdByRole,
        createdById: meta.createdById,
        recordId: meta.recordId || null,
    }));
}

function buildAuditChangeLog(existing, newData) {
    if (!existing) {
        return [];
    }

    const original = {
        ...existing,
        VehiclListDetails: existing.VehiclListDetails.map(({ id, ...rest }) => rest),
        itemList: existing.itemList.map(({ _id, ...rest }) => rest),
    };

    const meta = {
        createdBy: newData.createdBy,
        createdByRole: newData.createdByRole,
        createdById: newData.createdById,
        recordId: existing?.id?.toString() || null,
    };

    const vehicleChanges = getChanges(original.VehiclListDetails, newData.VehiclListDetails || [], {
        uniqueKey: "groupNo",
        ignoreFields: ["id"],
    });
    const itemChanges = getChanges(original.itemList, newData.itemList || [], {
        uniqueKey: "itemNo",
        ignoreFields: ["id"],
    });
    const topLevelChanges = getChanges(original, newData, {
        ignoreFields: ["itemList", "VehiclListDetails"],
    });

    return [
        ...buildChangeLogEntries(topLevelChanges, meta, "EWayBill", "EWayBill"),
        ...buildChangeLogEntries(vehicleChanges, meta, "VehicleDetail", "VehicleDetail"),
        ...buildChangeLogEntries(itemChanges, meta, "Item", "Item"),
    ];
}

function buildNestedPersistenceData(data, isUpdate) {
    const payload = { ...data };
    const itemList = Array.isArray(payload.itemList) ? payload.itemList : [];
    const vehicleDetails = Array.isArray(payload.VehiclListDetails) ? payload.VehiclListDetails : [];

    payload.itemList = isUpdate
        ? { deleteMany: {}, create: itemList.map((item) => ({ ...item })) }
        : { create: itemList.map((item) => ({ ...item })) };

    payload.VehiclListDetails = isUpdate
        ? { deleteMany: {}, create: vehicleDetails.map((item) => ({ ...item })) }
        : { create: vehicleDetails.map((item) => ({ ...item })) };

    return payload;
}

module.exports = {
    prepareIncomingEWayBillData,
    buildAuditChangeLog,
    buildNestedPersistenceData,
};
