'use strict'

const AppError = require('../../../../shared/errors/AppError');
const config = require('../../../../shared/config/config');
const got = require('got');

async function getCoordinates(prisma, address, clientId) {
    if (!address) return { latitude: null, longitude: null };

    try {
        const assignment = await prisma.TRN_Client_API_Assignment.findFirst({
            where: {
                clientId,
                status: 'ACTIVE',
                api: {
                    isActive: true,
                    method: 'POST',
                    category: { category: { in: ['Location', 'Distance'], mode: 'insensitive' } },
                    OR: [{ path: '/public/getLocation' }, { fullUrl: { endsWith: '/public/getLocation' } }],
                },
            },
            include: {
                api: { select: { ownerType: true } },
                configs: { where: { isActive: true }, orderBy: { createdAt: 'desc' }, take: 1 },
            },
        });

        let url, apiKey;

        if (assignment?.api?.ownerType === 'CLIENT') {
            const secretConfig = assignment.configs?.[0]?.secretConfig || {};
            url = assignment.configs?.[0]?.baseUrlOverride || secretConfig.url;
            apiKey = secretConfig.apiKey || secretConfig.key;
        } else {
            url = config.googleLocationUrl;
            apiKey = config.googleLocationKey;
        }

        if (!url || !apiKey) {
            throw AppError.badRequest('Location API config is incomplete');
        }

        const { body } = await got.get(url, {
            searchParams: { address, key: apiKey },
            responseType: 'json'
        });

        if (body.status !== 'OK' || !body.results?.length) {
            throw AppError.badRequest(`Failed to fetch location: ${body.status}`);
        }

        const { lat, lng } = body.results[0].geometry.location;
        return { latitude: lat, longitude: lng };
    } catch (err) {
        return { latitude: null, longitude: null, error: err.message };
    }
}

// Main Validator function
async function validateBranchMasterBusinessRows(rows, context = {}, prisma) {
    if (!rows?.length) return [];

    const seenCodes = new Set(); // tracks branchCode duplicates within the uploaded file

    return Promise.all(rows.map(async (row) => {
        const data = row.data || {};
        const errors = [];
        const payload = { ...data };

        // 1. Unique branchCode --> within file + against DB
        const code = String(data.branchCode || '').trim().toLowerCase();
        if (code) {
            if (seenCodes.has(code)) {
                errors.push(`Branch code "${data.branchCode}" is duplicated in this file`);
            } else {
                seenCodes.add(code);

                const existing = await prisma.MST_ADM_Branch.findFirst({
                    where: {
                        branchCode: { equals: data.branchCode, mode: 'insensitive' },
                        companyId: context.companyId,
                        deleted: false
                    }
                });
                if (existing) {
                    errors.push(`Branch code "${data.branchCode}" already exists`);
                }
            }
        }

        // 2. Offered services --> comma separated value, each looked up against Item master.
        // Note: resolved IDs are validated here but not yet persisted anywhere downstream.
        const serviceNames = String(data.offeredService || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

        payload.offeredServiceIds = [];
        for (const name of serviceNames) {
            const item = await prisma.MST_INV_Item.findFirst({
                where: { nameCode: { equals: name, mode: 'insensitive' }, deleted: false }
            });
            if (!item) {
                errors.push(`Offered service "${name}" not found`);
            } else {
                payload.offeredServiceIds.push(item.id);
            }
        }

        // 3. Latitude/Longitude from address1 via Location API
        if (data.branchAddress1) {
            const geo = await getCoordinates(prisma, data.branchAddress1, context.clientId);
            // if (geo.error) {
            //     errors.push(`Could not geocode address: ${geo.error}`);
            // }
            payload.latitude = geo.latitude;
            payload.longitude = geo.longitude;
        }

        // 4. Display name for downstream lookups (e.g. branchManager LOV in other masters)
        if (data.branchName && data.branchCode) {
            payload.nameCode = `${data.branchName} (${data.branchCode})`;
        }
console.log(payload);
        return {
            rowIndex: row.rowIndex,
            errors,
            proceedData: errors.length ? null : payload
        };
    }));
}

module.exports = { validateBranchMasterBusinessRows };