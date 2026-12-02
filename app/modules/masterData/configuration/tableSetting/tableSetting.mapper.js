function collectHeaderNames(settings = []) {
    const headerNameSet = new Set();

    for (const col of settings) {
        if (col.headerName && typeof col.headerName === "string" && col.headerName.trim() !== "") {
            headerNameSet.add(col.headerName.trim());
        }

        if (Array.isArray(col.nestedHeaders)) {
            for (const nested of col.nestedHeaders) {
                if (nested.headerName && typeof nested.headerName === "string" && nested.headerName.trim() !== "") {
                    headerNameSet.add(nested.headerName.trim());
                }
            }
        }
    }

    return Array.from(headerNameSet);
}

const normalizeHeaderName = (value) => (
    typeof value === "string" ? value.trim() : ""
);

function collectChangedHeaderNames(existingSettings = [], settings = []) {
    const headerNameSet = new Set();
    const existingHeaderMap = new Map();

    for (const oldCol of Array.isArray(existingSettings) ? existingSettings : []) {
        existingHeaderMap.set(oldCol.field, normalizeHeaderName(oldCol.headerName));

        if (Array.isArray(oldCol.nestedHeaders)) {
            for (const oldNested of oldCol.nestedHeaders) {
                existingHeaderMap.set(
                    `${oldCol.field}::${oldNested.field}`,
                    normalizeHeaderName(oldNested.headerName)
                );
            }
        }
    }

    for (const col of Array.isArray(settings) ? settings : []) {
        const headerName = normalizeHeaderName(col.headerName);
        if (headerName && existingHeaderMap.get(col.field) !== headerName) {
            headerNameSet.add(headerName);
        }

        if (Array.isArray(col.nestedHeaders)) {
            for (const nested of col.nestedHeaders) {
                const nestedHeaderName = normalizeHeaderName(nested.headerName);
                if (
                    nestedHeaderName
                    && existingHeaderMap.get(`${col.field}::${nested.field}`) !== nestedHeaderName
                ) {
                    headerNameSet.add(nestedHeaderName);
                }
            }
        }
    }

    return Array.from(headerNameSet);
}

function buildTranslationEntityIds(settingId, settings = [], translationMap = {}) {
    const ids = [];

    for (const col of settings) {
        const { field, headerName, nestedHeaders } = col;
        if (headerName && translationMap[headerName]) {
            ids.push(`${settingId}::${field}`);
        }

        if (Array.isArray(nestedHeaders)) {
            for (const nested of nestedHeaders) {
                if (nested.headerName && translationMap[nested.headerName]) {
                    ids.push(`${settingId}::${field}::${nested.field}`);
                }
            }
        }
    }

    return ids;
}

function buildExistingTranslationMap(existingTranslations = []) {
    const existingMap = new Map();
    for (const translation of existingTranslations) {
        existingMap.set(`${translation.entityId}::${translation.languageCode}`, translation.id);
    }
    return existingMap;
}

function buildTranslationPayloads({ tableName, settingId, settings = [], translationMap = {}, existingMap, userInfo }) {
    const toUpdate = [];
    const toCreate = [];

    for (const col of settings) {
        const { field, headerName, nestedHeaders } = col;

        if (headerName && translationMap[headerName]) {
            for (const [langCode, translatedText] of Object.entries(translationMap[headerName])) {
                if (!langCode || !translatedText || translatedText.trim() === "") {
                    continue;
                }

                const entityId = `${settingId}::${field}`;
                const key = `TABLE_SETTING.${tableName}.${field}.headerName`;
                const existingId = existingMap.get(`${entityId}::${langCode}`);

                if (existingId) {
                    toUpdate.push({ id: existingId, key, value: translatedText.trim() });
                } else {
                    toCreate.push({
                        key,
                        entityType: "TABLE_SETTING",
                        entityId,
                        languageCode: langCode,
                        value: translatedText.trim(),
                        clientId: userInfo.clientId,
                        createdBy: userInfo.name,
                        createdById: userInfo.id,
                        createdByRole: userInfo.role,
                    });
                }
            }
        }

        if (Array.isArray(nestedHeaders)) {
            for (const nested of nestedHeaders) {
                const nestedHeaderName = nested.headerName;
                if (!nestedHeaderName || !translationMap[nestedHeaderName]) {
                    continue;
                }

                for (const [langCode, translatedText] of Object.entries(translationMap[nestedHeaderName])) {
                    if (!langCode || !translatedText || translatedText.trim() === "") {
                        continue;
                    }

                    const entityId = `${settingId}::${field}::${nested.field}`;
                    const key = `TABLE_SETTING.${tableName}.${field}.${nested.field}.headerName`;
                    const existingId = existingMap.get(`${entityId}::${langCode}`);

                    if (existingId) {
                        toUpdate.push({ id: existingId, key, value: translatedText.trim() });
                    } else {
                        toCreate.push({
                            key,
                            entityType: "TABLE_SETTING",
                            entityId,
                            languageCode: langCode,
                            value: translatedText.trim(),
                            clientId: userInfo.clientId,
                            createdBy: userInfo.name,
                            createdById: userInfo.id,
                            createdByRole: userInfo.role,
                        });
                    }
                }
            }
        }
    }

    return { toCreate, toUpdate };
}

function buildTranslationLookupMap(translations = []) {
    const translationMap = {};
    for (const translation of translations) {
        const parts = translation.entityId.split("::");
        if (parts.length === 2) {
            translationMap[parts[1]] = translation.value;
        } else if (parts.length === 3) {
            translationMap[`${parts[1]}::${parts[2]}`] = translation.value;
        }
    }
    return translationMap;
}

function applyTranslationsToSettings(settings = [], translationMap = {}) {
    return settings.map((col) => {
        const translatedNestedHeaders = Array.isArray(col.nestedHeaders)
            ? col.nestedHeaders.map((nested) => {
                const translated = translationMap[`${col.field}::${nested.field}`];
                return translated ? { ...nested, headerName: translated } : nested;
            })
            : col.nestedHeaders;

        return {
            ...col,
            ...(translationMap[col.field] ? { headerName: translationMap[col.field] } : {}),
            nestedHeaders: translatedNestedHeaders,
        };
    });
}

function restoreOriginalEnglishHeaders(existingSettings = [], settings = []) {
    const originalHeaderMap = new Map();

    for (const oldCol of existingSettings) {
        if (oldCol.headerName) {
            originalHeaderMap.set(oldCol.field, oldCol.headerName);
        }

        if (Array.isArray(oldCol.nestedHeaders)) {
            for (const oldNested of oldCol.nestedHeaders) {
                if (oldNested.headerName) {
                    originalHeaderMap.set(`${oldCol.field}::${oldNested.field}`, oldNested.headerName);
                }
            }
        }
    }

    return settings.map((col) => {
        const originalHeader = originalHeaderMap.get(col.field);
        const nestedHeaders = Array.isArray(col.nestedHeaders)
            ? col.nestedHeaders.map((nested) => {
                const originalNestedHeader = originalHeaderMap.get(`${col.field}::${nested.field}`);
                return originalNestedHeader ? { ...nested, headerName: originalNestedHeader } : nested;
            })
            : col.nestedHeaders;

        return originalHeader
            ? { ...col, headerName: originalHeader, nestedHeaders }
            : { ...col, nestedHeaders };
    });
}

function getRemovedFields(oldSettings, newSettings) {
    const oldFields = Array.isArray(oldSettings) ? oldSettings : [];
    const newFields = Array.isArray(newSettings) ? newSettings : [];
    const newFieldMap = new Map(newFields.map((field) => [field.field, field]));

    return oldFields
        .filter((oldField) => {
            const newField = newFieldMap.get(oldField.field);
            return !newField || newField.selected === false;
        })
        .map((field) => field.field);
}

module.exports = {
    collectHeaderNames,
    collectChangedHeaderNames,
    buildTranslationEntityIds,
    buildExistingTranslationMap,
    buildTranslationPayloads,
    buildTranslationLookupMap,
    applyTranslationsToSettings,
    restoreOriginalEnglishHeaders,
    getRemovedFields,
};
