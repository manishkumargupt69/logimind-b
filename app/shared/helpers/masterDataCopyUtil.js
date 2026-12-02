const prisma = require('../prisma/prisma');
const AppError = require('../errors/AppError');

const masterDataCopyUtil = {};

masterDataCopyUtil.copyMasterData = async ({modelName, whereClause = {}, include = [], clientData, excludeFields = [], overrideFields = {}, transformRecord = null,parentRecord = null, tx = null}) => {
    try {
        const prismaClient = tx || prisma;

        // Build include object from array
        const includeObj = {};
        include.forEach(relation => {
            includeObj[relation] = true;
        });

        // Fetch source records
        const sourceRecords = await prismaClient[modelName].findMany({
            where: whereClause,
            include: Object.keys(includeObj).length > 0 ? includeObj : undefined
        });

        if (!sourceRecords || sourceRecords.length === 0) {
            // ✅ FIX: [] ki jagah consistent object return karo
            return { records: [], mapping: new Map(), sourceRecords: [] };
        }

        const recordMapping = new Map(); // Map old ID to new record
        const createdRecords = [];

        // Default fields to exclude (these are auto-generated or audit fields)
        const defaultExcludeFields = [
            'id',
            'createdAt',
            'updateAt',
            'updateBy',
            ...excludeFields
        ];

        // Default audit fields to add
        const auditFields = {
            createdByRole: clientData.createdByRole || "Super Admin",
            createdById: clientData.createdById,
            createdBy: clientData.createdBy || "Super Admin",
            createdAt: new Date(),
            updateBy: null,
            updateAt: null
        };

        for (const sourceRecord of sourceRecords) {
            // Create new record data by copying fields
            const newRecordData = {};

            // Copy all fields except excluded ones and relations
            Object.keys(sourceRecord).forEach(key => {
                const value = sourceRecord[key];

                // Skip if field is in exclude list
                if (defaultExcludeFields.includes(key)) return;

                // Skip if value is an object (relation) or array (relation)
                if (typeof value === 'object' && value !== null && !(value instanceof Date)) return;

                newRecordData[key] = value;
            });

            // Add client-specific fields
            newRecordData.clientId = clientData.clientId;
            if (clientData.companyId) {
                newRecordData.companyId = clientData.companyId;
            }

            // Add audit fields
            Object.assign(newRecordData, auditFields);

            // Apply override fields
            Object.assign(newRecordData, overrideFields);

            // Apply custom transformation if provided
            const finalRecordData = transformRecord
                ? transformRecord(newRecordData, sourceRecord , parentRecord )
                : newRecordData;

            // Create the new record
            const createdRecord = await prismaClient[modelName].create({
                data: finalRecordData
            });

            recordMapping.set(sourceRecord.id, createdRecord);
            createdRecords.push(createdRecord);
        }

        return {
            records: createdRecords,
            mapping: recordMapping,
            sourceRecords: sourceRecords
        };

    } catch (error) {
        throw AppError.internal(`Error copying master data for ${modelName}: ${error.message}`);
    }
};

masterDataCopyUtil.copyMasterDataWithChildren = async ({parentModel, childModel, childRelationField, parentConfig, childConfig, getChildWhereClause, tx = null}) => {
    try {
        const prismaClient = tx || prisma;

        // Copy parent records
        const parentResult = await masterDataCopyUtil.copyMasterData({
            ...parentConfig,
            modelName: parentModel,
            tx: prismaClient
        });

        const allChildRecords = [];

        // Copy child records for each parent
        for (const [oldParentId, newParentRecord] of parentResult.mapping.entries()) {
            const childWhereClause = getChildWhereClause
                ? getChildWhereClause(oldParentId, newParentRecord)
                : {[childRelationField]: oldParentId};

            if (!childWhereClause) continue;

            const childResult = await masterDataCopyUtil.copyMasterData({
                ...childConfig,
                modelName: childModel,
                whereClause: childWhereClause,
                overrideFields: {
                    ...childConfig.overrideFields,
                    [childRelationField]: newParentRecord.id
                },
                parentRecord: newParentRecord,
                tx: prismaClient
            });

            if (childResult && childResult.records) {
                allChildRecords.push(...childResult.records);
            }
        }

        return {
            parentRecords: parentResult.records,
            childRecords: allChildRecords,
            parentMapping: parentResult.mapping
        };

    } catch (error) {
        throw AppError.internal(`Error copying master data with children: ${error.message}`);
    }
};

module.exports = masterDataCopyUtil;


