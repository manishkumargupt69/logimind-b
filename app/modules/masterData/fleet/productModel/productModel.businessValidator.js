'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

async function validateProductModelBusinessRows(rows, context, prisma) {

    const results = [];

    for (const row of rows) {

        const errors = [];
        const payload = { ...row.data };
        //mandatory fields as per the ui ui and prisma model shows
        if (isBlank(payload.makeId)) {
            errors.push("OEM is required.");
        }
        if (isBlank(payload.productId)) {
            errors.push("Product Name is required.");
        }
        if (isBlank(payload.modelName)) {
            errors.push("Model Name is required.");
        }
        const hasWithoutStephne = !isBlank(payload.noOfTyresWithoutStephne);
        const hasStephne = !isBlank(payload.noOfStephne);

        if (hasWithoutStephne || hasStephne) {

            const withoutStephne = hasWithoutStephne ? Number(payload.noOfTyresWithoutStephne) : 0;
            const stephne = hasStephne ? Number(payload.noOfStephne) : 0;

            if (hasWithoutStephne && Number.isNaN(withoutStephne)) {
                errors.push("No Of Tyres Without Stephne must be numeric.");
            }

            if (hasStephne && Number.isNaN(stephne)) {
                errors.push("Stephne No must be numeric.");
            }

            if (!Number.isNaN(withoutStephne) && !Number.isNaN(stephne)) {
                payload.totalTyres = withoutStephne + stephne;
            }
        }

        results.push({
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : payload
        });
    }

    return results;
}

module.exports = {
    validateProductModelBusinessRows
};