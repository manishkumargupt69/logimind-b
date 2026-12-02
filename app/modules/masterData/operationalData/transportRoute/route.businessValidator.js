'use strict';

function isBlank(value) {
    return value === undefined || value === null || String(value).trim() === '';
}

function validateNumber(value, field, errors) {
    if (!isBlank(value) && !Number.isFinite(Number(value))) {
        errors.push(`${field} must be a valid number`);
    }
}

function validateInteger(value, field, errors) {
    if (!isBlank(value) && !Number.isInteger(Number(value))) {
        errors.push(`${field} must be a valid integer`);
    }
}

// Parsing lattitude and longitude field
function parseCoordinatePair(value) {
    const parts = String(value).split(',').map((s) => s.trim());
    if (parts.length !== 2) return null;

    const latitude = Number(parts[0]);
    const longitude = Number(parts[1]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    return { latitude, longitude };
}

function normalizeGoogleLoc(data, field, errors) {
    if (isBlank(data[field])) return;

    const raw = String(data[field]).trim();

    // Already valid JSON (object or JSON text) — parse it into an object.
    try {
        data[field] = JSON.parse(raw);
        return;
    } catch (e) {
        // not JSON — fall through to comma-separated parsing
    }

    const coords = parseCoordinatePair(raw);
    if (!coords) {
        errors.push(`${field} must be a valid "latitude,longitude" pair or JSON`);
        return;
    }

    data[field] = coords;
}

async function validateRoutesBusinessRows(rows, context, db) {
    if (!rows?.length) return [];

    const results = [];

    for (const row of rows) {
        const data = row.data || {};
        const errors = [];

        if (isBlank(data.geoType) && isBlank(data.geoTypeId)) {
            errors.push('geoType is required');
        }
        if (isBlank(data.fromGeoName)) {
            errors.push('fromGeoName is required');
        }
        if (isBlank(data.toGeoName)) {
            errors.push('toGeoName is required');
        }
        if (isBlank(data.transportMode) && isBlank(data.transportModeId)) {
            errors.push('transportMode is required');
        }
        if (isBlank(data.routeKm)) {
            errors.push('routeKm is required');
        }
        if (isBlank(data.user_days)) {
            errors.push('user_days is required');
        }
        if (isBlank(data.user_hrs)) {
            errors.push('user_hrs is required');
        }

        validateNumber(data.routeKm, 'routeKm', errors);
        validateInteger(data.user_days, 'user_days', errors);
        validateInteger(data.user_hrs, 'user_hrs', errors);

        // Convert comma-separated coordinates into valid JSON
        normalizeGoogleLoc(data, 'fromGoogleLoc', errors);
        normalizeGoogleLoc(data, 'toGoogleLoc', errors);

        if (!isBlank(data.fromGeoName) && !isBlank(data.toGeoName)) {
            const from = String(data.fromGeoName).trim();
            const to = String(data.toGeoName).trim();
            const mode = !isBlank(data.transportMode)
                ? String(data.transportMode).trim()
                : '';
            data.name = `${from} to ${to}${mode ? ` - ${mode}` : ''}`;
        }

        results.push({
            rowIndex: row.rowIndex,
            data,
            errors,
        });
    }

    return results
        .map((row) => ({
            rowIndex: row.rowIndex,
            errors: row.errors,
            proceedData: row.errors.length ? null : row.data,
        }))
        .filter((row) => row.errors.length || row.proceedData);
}

module.exports = {
    validateRoutesBusinessRows,
};