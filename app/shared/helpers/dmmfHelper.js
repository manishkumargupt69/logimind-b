const { Prisma } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const AppError = require('../errors/AppError');

// cachedModelMap: Map<modelName, model> — built once, reused on all requests
let cachedModelMap = null;
let cachedEnumMap = null;
let loadingPromise = null; // prevents concurrent duplicate getDMMF calls

async function getFullSchema() {
    const schemaDir = path.join(__dirname, '../../../prisma/schema');
    const mainSchemaPath = path.join(schemaDir, 'schema.prisma');
    const mainSchema = fs.readFileSync(mainSchemaPath, 'utf8');

    const modelFiles = fs.readdirSync(schemaDir)
        .filter(f => f.endsWith('.prisma') && f !== 'schema.prisma');

    const modelSchemas = modelFiles
        .map(f => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
        .join('\n');

    return mainSchema + '\n' + modelSchemas;
}

async function loadDatamodel() {
    if (cachedModelMap && cachedEnumMap) return { modelMap: cachedModelMap, enumMap: cachedEnumMap };

    // If already loading, wait for the same promise — don't trigger a second getDMMF
    if (!loadingPromise) {
        loadingPromise = (async () => {
            const models = Prisma?.dmmf?.datamodel?.models;
            const enums = Prisma?.dmmf?.datamodel?.enums;

            if (Array.isArray(models) && models.length) {
                cachedModelMap = new Map(models.map(m => [m.name, m]));
                cachedEnumMap = new Map(Array.isArray(enums) ? enums.map(e => [e.name, e]) : []);
                loadingPromise = null;
                return;
            }

            const { getDMMF } = require('@prisma/internals');
            const datamodel = await getFullSchema();
            const dmmf = await getDMMF({ datamodel });
            cachedModelMap = new Map(dmmf.datamodel.models.map(m => [m.name, m]));
            cachedEnumMap = new Map(Array.isArray(dmmf.datamodel.enums) ? dmmf.datamodel.enums.map(e => [e.name, e]) : []);
            loadingPromise = null;
        })();
    }

    await loadingPromise;
    return { modelMap: cachedModelMap, enumMap: cachedEnumMap };
}

async function loadModels() {
    const { modelMap } = await loadDatamodel();
    return modelMap;
}

async function getEnumValues(enumName) {
    const { enumMap } = await loadDatamodel();
    const enumDef = enumMap.get(enumName);
    if (!enumDef || !Array.isArray(enumDef.values)) return [];
    return enumDef.values.map(v => (typeof v === 'string' ? v : v.name));
}

async function getModelFieldsWithTypes(modelName) {
    const modelMap = await loadModels();

    const model = modelMap.get(modelName);
    if (!model) throw AppError.notFound(`Model ${modelName} not found`);

    const fieldTypes = {};
    model.fields.forEach((field) => {
        if (!field.relationName) {
            fieldTypes[field.name] = {
                type: field.type,
                isRequired: field.isRequired,
                isList: field.isList,
                kind: field.kind,
            };
        }
    });

    return fieldTypes;
}

async function getModelFieldNames(modelName) {
    const modelMap = await loadModels();

    const model = modelMap.get(modelName);
    if (!model) throw AppError.notFound(`Model ${modelName} not found`);

    return model.fields.map(field => field.name);
}

async function getRelationType(modelName, relationField) {
    const modelMap = await loadModels();

    const model = modelMap.get(modelName);
    if (!model) return false;

    const field = model.fields.find(f => f.name === relationField);
    if (!field) return false;

    return field.isList === true;
}

async function getRelatedModelName(modelName, relationField) {
    const modelMap = await loadModels();

    const model = modelMap.get(modelName);
    if (!model) return null;

    const field = model.fields.find(f => f.name === relationField);
    if (!field || !field.relationName) return null;

    return field.type;
}

module.exports = { loadModels, getModelFieldsWithTypes, getModelFieldNames, getRelationType, getRelatedModelName, getEnumValues };


