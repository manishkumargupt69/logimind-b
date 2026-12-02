const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");

const TABLE = "MST_CFG_Rate_Formula";
const VALID_TYPES = new Set(["BUY", "SELL"]);

const rateFormulaService = {};

const normalizeCompanyId = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    return value;
};

const pickCreateData = (item, auditData) => {
    const formulaText = item.formulaText || buildFormulaText(item.tokens);
    const companyId = normalizeCompanyId(item.companyId !== undefined ? item.companyId : auditData.companyId);

    return {
        documentTypeId: item.documentTypeId,
        type: item.type,
        rateBasis: item.rateBasis,
        tokens: item.tokens,
        formulaText,
        companyId,
        clientId: auditData.clientId,
        createdByRole: auditData.createdByRole,
        createdById: auditData.createdById,
        createdBy: auditData.createdBy,
    };
};

const buildFormulaText = (tokens) => {
    if (!Array.isArray(tokens)) return null;
    return tokens.map((token) => token.display || token.value).filter(Boolean).join(" ");
};

const normalizeCreatePayload = (body) => {
    if (Array.isArray(body)) return body;
    if (Array.isArray(body?.data)) return body.data;
    if (Array.isArray(body?.formulas)) return body.formulas;
    return [body];
};

const validateFormulaItem = (item, index) => {
    const label = `Formula row ${index + 1}`;

    if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw AppError.badRequest(`${label} must be an object`);
    }

    if (!item.documentTypeId) {
        throw AppError.badRequest(`${label}: documentTypeId is required`);
    }

    if (!item.type) {
        throw AppError.badRequest(`${label}: type is required`);
    }

    if (!VALID_TYPES.has(item.type)) {
        throw AppError.badRequest(`${label}: type must be BUY or SELL`);
    }

    if (!item.rateBasis) {
        throw AppError.badRequest(`${label}: rateBasis is required`);
    }

    if (!Array.isArray(item.tokens) || item.tokens.length === 0) {
        throw AppError.badRequest(`${label}: tokens must be a non-empty array`);
    }

    const formulaText = item.formulaText || buildFormulaText(item.tokens);
    if (!formulaText) {
        throw AppError.badRequest(`${label}: formulaText is required when tokens cannot build text`);
    }
};

const validateDocumentTypes = async (tx, documentTypeIds) => {
    const documentTypes = await tx.MST_GBL_GeneralCode.findMany({
        where: {
            id: { in: [...new Set(documentTypeIds)] },
            deleted: false,
        },
        select: { id: true },
    });

    const foundIds = new Set(documentTypes.map((docType) => docType.id));
    const missing = documentTypeIds.filter((id) => !foundIds.has(id));

    if (missing.length > 0) {
        throw AppError.badRequest(`Invalid documentTypeId: ${[...new Set(missing)].join(", ")}`);
    }
};

const assertNoDuplicatePayloadRows = (items, auditData) => {
    const seen = new Set();

    items.forEach((item, index) => {
        const companyId = normalizeCompanyId(item.companyId !== undefined ? item.companyId : auditData.companyId);
        const key = [auditData.clientId, companyId || "", item.documentTypeId, item.rateBasis.trim().toLowerCase(), item.type].join("|");

        if (seen.has(key)) {
            throw AppError.badRequest(`Duplicate formula in request at row ${index + 1}`);
        }

        seen.add(key);
    });
};

const assertNoExistingFormula = async (tx, items, auditData, excludeId) => {
    const OR = items.map((item) => ({
        documentTypeId: item.documentTypeId,
        type: item.type,
        rateBasis: item.rateBasis,
        companyId: normalizeCompanyId(item.companyId !== undefined ? item.companyId : auditData.companyId),
    }));

    const existing = await tx[TABLE].findFirst({
        where: {
            clientId: auditData.clientId,
            deleted: false,
            ...(excludeId ? { id: { not: excludeId } } : {}),
            OR,
        },
        select: {
            documentTypeId: true,
            type: true,
            rateBasis: true,
        },
    });

    if (existing) {
        throw AppError.badRequest("Formula already exists for this document type and rate basis");
    }
};

const findDeletedFormula = (tx, item, auditData) => {
    return tx[TABLE].findFirst({
        where: {
            clientId: auditData.clientId,
            companyId: normalizeCompanyId(item.companyId !== undefined ? item.companyId : auditData.companyId),
            documentTypeId: item.documentTypeId,
            type: item.type,
            rateBasis: item.rateBasis,
            deleted: true,
        },
        orderBy: { deletedAt: "desc" },
    });
};

const createOrRestoreFormula = async (tx, item, auditData) => {
    const deletedFormula = await findDeletedFormula(tx, item, auditData);
    const data = pickCreateData(item, auditData);

    if (deletedFormula) {
        return tx[TABLE].update({
            where: { id: deletedFormula.id },
            data: {
                ...data,
                deleted: false,
                deletedAt: null,
                deletedBy: null,
                updateBy: null,
                updateAt: null,
            },
            include: { documentType: true },
        });
    }

    return tx[TABLE].create({
        data,
        include: { documentType: true },
    });
};

rateFormulaService.addData = async (body, user, headerCompanyId) => {
    try {
        const items = normalizeCreatePayload(body);

        if (items.length === 0) {
            throw AppError.badRequest("At least one formula is required");
        }

        items.forEach(validateFormulaItem);

        const fallbackCompanyId = normalizeCompanyId(headerCompanyId || user.companyId);

        const auditData = {
            clientId: user.clientId,
            companyId: fallbackCompanyId,
            createdByRole: user.role,
            createdById: user.id,
            createdBy: user.name,
        };

        assertNoDuplicatePayloadRows(items, auditData);

        return prisma.$transaction(async (tx) => {
            await validateDocumentTypes(tx, items.map((item) => item.documentTypeId));
            await assertNoExistingFormula(tx, items, auditData);

            const created = [];
            for (const item of items) {
                created.push(await createOrRestoreFormula(tx, item, auditData));
            }

            return {
                message: items.length > 1 ? "Rate formulas added successfully" : "Rate formula added successfully",
                data: items.length > 1 ? created : created[0],
            };
        });
    } catch (error) {
        commonErrorHandler(error, TABLE, "addData");
    }
};

rateFormulaService.updateData = async (id, body, user, headerCompanyId) => {
    try {
        validateFormulaItem(body, 0);

        return prisma.$transaction(async (tx) => {
            const existing = await tx[TABLE].findFirst({
                where: {
                    id,
                    deleted: false,
                },
            });

            if (!existing) {
                throw AppError.notFound("Rate formula not found");
            }

            if (user.role !== "Super Admin" && existing.clientId !== user.clientId) {
                throw AppError.forbidden("You are not authorized to update this record");
            }

            const fallbackCompanyId = normalizeCompanyId(headerCompanyId || user.companyId);
            const targetCompanyId = body.companyId !== undefined
                ? normalizeCompanyId(body.companyId)
                : (existing.companyId !== undefined && existing.companyId !== null ? existing.companyId : fallbackCompanyId);
            const auditData = {
                clientId: user.clientId,
                companyId: targetCompanyId,
            };
            const duplicateCheckBody = {
                ...body,
                companyId: targetCompanyId,
            };

            await validateDocumentTypes(tx, [body.documentTypeId]);
            await assertNoExistingFormula(tx, [duplicateCheckBody], auditData, id);

            const updated = await tx[TABLE].update({
                where: { id },
                data: {
                    documentTypeId: body.documentTypeId,
                    type: body.type,
                    rateBasis: body.rateBasis,
                    tokens: body.tokens,
                    formulaText: body.formulaText || buildFormulaText(body.tokens),
                    ...(body.companyId !== undefined ? { companyId: targetCompanyId } : {}),
                    updateBy: user.name || user.id,
                    updateAt: new Date(),
                },
                include: { documentType: true },
            });

            return {
                message: "Rate formula updated successfully",
                data: updated,
            };
        });
    } catch (error) {
        commonErrorHandler(error, TABLE, "updateData");
    }
};

module.exports = rateFormulaService;
