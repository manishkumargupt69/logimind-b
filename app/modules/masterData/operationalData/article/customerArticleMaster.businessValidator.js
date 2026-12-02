'use strict';

const commonUtil = require('../../../../shared/helpers/commonUtil');

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value) ? null : String(value).trim().toUpperCase();
}

function collectKeys(rows, field) {
    return Array.from(
        new Set(
            (rows || [])
                .map((row) => (row?.data ? row.data[field] : row[field]))
                .filter((value) => !isBlank(value))
                .map((value) => String(value).trim())
        )
    );
}

async function buildArticleBusinessCache(rows, context, db) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const dataRows = rows || [];

    const articleNames = collectKeys(dataRows, 'articleName');

    if (!articleNames.length) {
        return { existingArticleMap: new Map() };
    }

    const where = {
        deleted: false,
        ...(clientId === 1000
            ? { clientId }
            : { clientId: { in: [clientId, 1000] } }),
        ...(companyId
            ? { companyId: { in: [companyId, ""] } }
            : {}),
        articleName: { in: articleNames }
    };

    const existingArticles = await db.MST_OPS_Article.findMany({
        where,
        select: { id: true, articleName: true, articleCode: true }
    });

    const existingArticleMap = new Map();
    existingArticles.forEach((article) => {
        const key = normalizeKey(article.articleName);
        if (key) existingArticleMap.set(key, article);
    });

    return { existingArticleMap };
}

function validateArticleBusinessPayload(data, cache) {
    const errors = [];
    const payload = { ...data };
    console.log(payload);
    if (isBlank(payload.articleName)) {
        errors.push('Name is required');
    }

    if (isBlank(payload.articleCategoryId)) {
        errors.push('PayCategory is required or does not exist in the system');
    }

    if (isBlank(payload.articleLocationId)) {
        errors.push('Location is required or does not exist in the system');
    }

    if (isBlank(payload.usedInId)) {
        errors.push('Used In is required or does not exist in the system');
    }

    if (isBlank(payload.weightKg)) {
        errors.push('Weight(Kg) is required');
    }

    if (isBlank(payload.pieces)) {
        errors.push('Pieces is required');
    }

    // if (isBlank(payload.itemName)) {
    //     errors.push('Item Name is required');
    // } else if (isBlank(payload.packingMaterialItemId)) {
    //     errors.push(`Item "${payload.itemName}" does not exist in the system`);
    // }

    // if (isBlank(payload.requiredQty)) {
    //     errors.push('Required Quantity is required');
    // } else if (Number.isNaN(Number(payload.requiredQty)) || Number(payload.requiredQty) < 0) {
    //     errors.push('Required Quantity must be a non-negative number');
    // }

    if (!isBlank(payload.skills)) {
        errors.push(`Skills value "${payload.skills}" was provided but cannot be processed by this upload yet `);
    }

    if (
        !isBlank(payload.dimensionLength) &&
        !isBlank(payload.dimensionWidth) &&
        !isBlank(payload.dimensionHeight)
    ) {
        const length = Number(payload.dimensionLength);
        const width = Number(payload.dimensionWidth);
        const height = Number(payload.dimensionHeight);

        if (!Number.isNaN(length) && !Number.isNaN(width) && !Number.isNaN(height)) {
            payload.volumeCalculated = length * width * height;
        }
    }

    const nameKey = normalizeKey(payload.articleName);
    const existingArticle = cache?.existingArticleMap?.get(nameKey);

    if (existingArticle && isBlank(payload.articleCode)) {
        payload.articleCode = existingArticle.articleCode;
        payload.nameCode = `${payload.articleName}-${existingArticle.articleCode}`;
    }

    return { errors, payload };
}

async function validateCustomerArticleBusinessRows(rows, context, db) {
    if (!rows?.length) return [];

    const cache = await buildArticleBusinessCache(rows, context, db);
    const seenKeys = new Set();
    const duplicatedKeys = new Set();

    rows.forEach((row) => {
        const data = row.data || {};
        const nameKey = normalizeKey(data.articleName);

        if (nameKey) {
            if (seenKeys.has(nameKey)) {
                duplicatedKeys.add(nameKey);
            }
            seenKeys.add(nameKey);
        }
    });

    const validatedRows = rows.map((row) => {
        const data = row.data || {};
        const result = validateArticleBusinessPayload(data, cache);

        const nameKey = normalizeKey(data.articleName);

        if (nameKey && duplicatedKeys.has(nameKey)) {
            result.errors.push(
                `Article "${data.articleName}" is duplicated within this upload file`
            );
        }

        return {
            rowIndex: row.rowIndex,
            errors: result.errors,
            proceedData: result.errors.length ? null : result.payload,
            _articleKey: nameKey
        };
    });
    const rowsNeedingCode = validatedRows.filter(
        (r) => r.proceedData && isBlank(r.proceedData.articleCode)
    );

    if (rowsNeedingCode.length > 0) {
        const firstCode = await commonUtil.autoGenerateCode(
            'MST_OPS_Article', 'ART', 'articleCode', context.clientId, context.companyId, db
        );

        const firstMatch = firstCode.match(/(ART)(\d+)$/);
        const prefix = firstMatch ? firstMatch[1] : 'ART';
        let nextNumber = firstMatch ? parseInt(firstMatch[2], 10) : 1;

        const codeByArticleKey = new Map();

        for (const row of rowsNeedingCode) {
            const key = row._articleKey;
            let code = codeByArticleKey.get(key);

            if (!code) {
                code = prefix + String(nextNumber).padStart(3, '0');
                nextNumber++;
                codeByArticleKey.set(key, code);
            }

            row.proceedData.articleCode = code;
            row.proceedData.nameCode = `${row.proceedData.articleName}-${code}`;
        }
    }

    return validatedRows
        .filter((item) => item.errors.length || item.proceedData)
        .map(({ _articleKey, ...rest }) => rest);
}

module.exports = {
    validateCustomerArticleBusinessRows
};