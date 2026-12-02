const prisma = require("../../../../shared/prisma/prisma");
const commonUtil = require("../../../../shared/helpers/commonUtil");
const commonUtility = require("../../../../shared/helpers/commonUtility");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const { createLinkedUser, syncLinkedUser } = require("../../../../shared/helpers/autoUserHelper");
const vendorTeamService = {};

const buildMemberName = ({ firstName, lastName }) => [firstName, lastName]
    .filter((item) => item !== undefined && item !== null && String(item).trim() !== "")
    .map((item) => String(item).trim())
    .join(" ");

const buildNameCode = ({ firstName, lastName, teamMember }) => {
    const memberName = buildMemberName({ firstName, lastName });
    const memberCode = String(teamMember || "").trim();

    if (!memberName && !memberCode) return null;
    if (!memberCode) return memberName;
    if (!memberName) return memberCode;

    return `${memberName} (${memberCode})`;
};

const ensureUniqueTeamMember = async (tx, { teamMember, clientId, companyId, excludeId = null }) => {
    const memberCode = String(teamMember || "").trim();
    if (!memberCode) {
        throw AppError.badRequest("teamMember code is required");
    }

    const where = {
        teamMember: memberCode,
        clientId,
        companyId,
    };
    if (excludeId) {
        where.id = { not: excludeId };
    }

    const existing = await tx.MST_ACT_Vendor_Team.findFirst({ where, select: { id: true } });
    if (existing) {
        throw AppError.badRequest(`Team member code '${memberCode}' already exists`);
    }

    return memberCode;
};

async function resolveAutoUserCompanyRole(tx, body) {
    const roleId = body.roleId;
    if (!roleId) {
        throw AppError.badRequest("roleId is required");
    }

    const targetRole = await tx.MST_GBL_Role.findFirst({
        where: { id: String(roleId), deleted: false },
        select: { id: true, roleName: true },
    });

    if (!targetRole) {
        throw AppError.badRequest(`Role '${roleId}' not found`);
    }

    const contextUser = body.contextUser || {};
    const companyId = body.companyId || contextUser.companyId;

    let userCompany = [];
    if (Array.isArray(contextUser.userCompany) && contextUser.userCompany.length > 0) {
        userCompany = contextUser.userCompany.map((comp) => ({
            companyId: comp.companyId,
            userRole: [targetRole.id],
            defaultRoleId: targetRole.id,
            userBranch: comp.userBranch || [],
            defaultBranchId: comp.defaultBranchId || null,
        }));
    } else {
        const defaultBranchId = contextUser.defaultBranchId || contextUser.branchId || null;
        userCompany = [
            {
                companyId: companyId,
                userRole: [targetRole.id],
                defaultRoleId: targetRole.id,
                userBranch: defaultBranchId ? [defaultBranchId] : [],
                defaultBranchId: defaultBranchId,
            },
        ];
    }

    return {
        userCompany,
        defaultCompanyId: contextUser.defaultCompanyId || companyId,
        defaultBranchId: contextUser.defaultBranchId || contextUser.branchId || null,
        defaultRoleId: targetRole.id,
    };
}

vendorTeamService.addVendorTeam = async (body, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {

            const isAutoUser = body.autoUser === true || body.autoUser === "true";
            body.autoUser = isAutoUser;

            const inputCode = body.teamMember || body.teamMemberCode || body.code;
            body.teamMember = await ensureUniqueTeamMember(tx, {
                teamMember: inputCode,
                clientId: body.clientId,
                companyId: body.companyId,
            });

            if (!body.roleId) {
                throw AppError.badRequest("roleId is required for vendor team member");
            }

            body.nameCode = buildNameCode(body);

            // Document upload
            const documentData = await processTeamMemberFiles(body, files, documentsMeta);

            const { contextUser, teamMemberCode, code, ...createPayload } = body;

            const created = await tx.MST_ACT_Vendor_Team.create({
                data: {
                    ...createPayload,
                    ...(documentData || {})
                }
            });

            if (isAutoUser) {
                const fullName = buildMemberName(created) || created.firstName;
                const autoUserConfig = await resolveAutoUserCompanyRole(tx, body);

                await createLinkedUser({
                    tx,
                    entityType: "VENDORTEAM",
                    linkField: "vendorTeamId",
                    entityId: created.id,
                    vendorId: created.vendorId,
                    name: fullName,
                    email: created.email,
                    mobile: created.mobile,
                    clientId: created.clientId,
                    companyId: created.companyId,
                    createdBy: created.createdBy,
                    createdById: created.createdById,
                    userCompany: autoUserConfig.userCompany,
                    defaultCompanyId: autoUserConfig.defaultCompanyId,
                    defaultBranchId: autoUserConfig.defaultBranchId,
                    defaultRoleId: autoUserConfig.defaultRoleId,
                });
            }

            return {
                message: "Vendor team member created successfully",
                data: created
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "VendorTeam", "addVendorTeam");
    }
};

vendorTeamService.updateVendorTeam = async (body, id, documentsMeta = [], files = []) => {
    try {
        return await prisma.$transaction(async (tx) => {

            const existing = await tx.MST_ACT_Vendor_Team.findUnique({ where: { id } });
            if (!existing) throw AppError.notFound("Vendor team member not found");
            if (body.clientId !== existing.clientId) {
                throw AppError.forbidden("You are not authorized to update this record. Contact admin.");
            }

            const isAutoUser = body.autoUser !== undefined
                ? (body.autoUser === true || body.autoUser === "true")
                : existing.autoUser;
            body.autoUser = isAutoUser;

            body.createdById = existing.createdById;
            body.createdByRole = existing.createdByRole;
            body.createdBy = existing.createdBy;

            const inputCode = body.teamMember || body.teamMemberCode || body.code || existing.teamMember;
            body.teamMember = await ensureUniqueTeamMember(tx, {
                teamMember: inputCode,
                clientId: body.clientId,
                companyId: body.companyId,
                excludeId: id,
            });

            body.roleId = body.roleId || existing.roleId;

            body.nameCode = buildNameCode({
                firstName: body.firstName || existing.firstName,
                lastName: body.lastName || existing.lastName,
                teamMember: body.teamMember,
            });

            const documentData = await processTeamMemberFiles(body, files, documentsMeta);

            const { contextUser, teamMemberCode, code, ...updatePayload } = body;

            const updated = await tx.MST_ACT_Vendor_Team.update({
                where: { id },
                data: {
                    ...updatePayload,
                    ...(documentData || {})
                }
            });

            if (isAutoUser) {
                const fullName = buildMemberName(updated) || updated.firstName;
                const existingUser = await tx.MST_ADM_User.findFirst({
                    where: { vendorTeamId: id },
                    select: { id: true },
                });
                const autoUserConfig = await resolveAutoUserCompanyRole(tx, body);

                if (existingUser) {
                    await syncLinkedUser({
                        tx,
                        linkField: "vendorTeamId",
                        entityId: id,
                        name: fullName,
                        email: updated.email,
                        mobile: updated.mobile,
                        clientId: updated.clientId,
                        companyId: updated.companyId,
                        userCompany: autoUserConfig.userCompany,
                        defaultRoleId: autoUserConfig.defaultRoleId,
                    });
                } else {
                    const autoUserConfig = await resolveAutoUserCompanyRole(tx, body);
                    await createLinkedUser({
                        tx,
                        entityType: "VENDORTEAM",
                        linkField: "vendorTeamId",
                        entityId: id,
                        vendorId: updated.vendorId,
                        name: fullName,
                        email: updated.email,
                        mobile: updated.mobile,
                        clientId: updated.clientId,
                        companyId: updated.companyId,
                        createdBy: body.updateBy || existing.createdBy,
                        createdById: body.updateById || existing.createdById,
                        userCompany: autoUserConfig.userCompany,
                        defaultCompanyId: autoUserConfig.defaultCompanyId,
                        defaultBranchId: autoUserConfig.defaultBranchId,
                        defaultRoleId: autoUserConfig.defaultRoleId,
                    });
                }
            }

            return {
                message: "Vendor team member updated successfully",
                data: updated
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "VendorTeam", "updateVendorTeam");
    }
};

async function processTeamMemberFiles(memberData, files, documentsMeta) {
    if (!files.length || !documentsMeta.length) return null;

    const renamedFiles = files.map((file, index) => {
        const meta = documentsMeta[index];
        if (!meta?.uniqueId) throw AppError.badRequest(`Missing uniqueId for file at index ${index}`);
        return { ...file, originalname: `${meta.uniqueId}_${file.originalname}` };
    });

    const documentData = await commonUtility.uploadDocuments(
        documentsMeta,
        renamedFiles,
        memberData,
        "VendorTeam"
    );

    return documentData?.attachments ? { attachments: documentData.attachments } : null;
}

module.exports = vendorTeamService;
