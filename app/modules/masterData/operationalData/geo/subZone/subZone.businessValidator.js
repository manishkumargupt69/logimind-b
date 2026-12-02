'use strict';

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value)
        ? null
        : String(value).trim().toLowerCase();
}

const validateSubZoneBusinessRows = async (rows, context, prisma) => {

    const results = [];

    const existingSubZones =
        await prisma.MST_OPS_GEO_SubZone.findMany({

            where: {
                deleted: false,
                ...(context.clientId
                    ? { clientId: context.clientId }
                    : {}),
                ...(context.companyId
                    ? { companyId: context.companyId }
                    : {})
            },

            select: {
                id: true,
                name: true,
                code: true
            }
        });

    const existingSubZoneNameMap = new Map();
    const existingSubZoneCodeMap = new Map();

    existingSubZones.forEach((subZone) => {

        const nameKey = normalizeKey(subZone.name);

        if (nameKey)
            existingSubZoneNameMap.set(nameKey, subZone);

        const codeKey = normalizeKey(subZone.code);

        if (codeKey)
            existingSubZoneCodeMap.set(codeKey, subZone);

    });

    const seenRows = new Set();
    const duplicateRows = new Set();

    const cityNames = new Set();
    const stateNames = new Set();
    const countryNames = new Set();

    rows.forEach(({ data }) => {

        const duplicateKey = [

            normalizeKey(data.type),
            normalizeKey(data.name),
            normalizeKey(data.geoType),
            normalizeKey(data.geo)

        ].join('|');

        if (seenRows.has(duplicateKey))
            duplicateRows.add(duplicateKey);
        else
            seenRows.add(duplicateKey);

        const geoType = normalizeKey(data.geoType);

        if (geoType === 'city')
            cityNames.add(data.geo);

        else if (geoType === 'state')
            stateNames.add(data.geo);

        else if (geoType === 'country')
            countryNames.add(data.geo);

    });

    const [cities, states, countries] =
        await Promise.all([

            prisma.MST_ADM_GEO_City.findMany({

                where: {
                    name: { in: [...cityNames] },
                    deleted: false
                },

                select: {
                    id: true,
                    name: true
                }

            }),

            prisma.MST_ADM_GEO_State.findMany({

                where: {
                    name: { in: [...stateNames] },
                    deleted: false
                },

                select: {
                    id: true,
                    name: true
                }

            }),

            prisma.MST_ADM_GEO_Country.findMany({

                where: {
                    name: { in: [...countryNames] },
                    deleted: false
                },

                select: {
                    id: true,
                    name: true
                }

            })

        ]);

    const cityMap =
        new Map(cities.map(c => [normalizeKey(c.name), c]));

    const stateMap =
        new Map(states.map(s => [normalizeKey(s.name), s]));

    const countryMap =
        new Map(countries.map(c => [normalizeKey(c.name), c]));

    for (const row of rows) {

        const errors = [];
        const payload = { ...row.data };

        const existingByName =
            existingSubZoneNameMap.get(
                normalizeKey(payload.name)
            );

        if (existingByName) {

            errors.push(
                `Sub Zone "${payload.name}" already exists in the system`
            );

        }

        const existingByCode =
            existingSubZoneCodeMap.get(
                normalizeKey(payload.code)
            );

        if (existingByCode) {

            errors.push(
                `Sub Zone Code "${payload.code}" already exists in the system`
            );

        }

        const duplicateKey = [

            normalizeKey(payload.type),
            normalizeKey(payload.name),
            normalizeKey(payload.geoType),
            normalizeKey(payload.geo)

        ].join('|');

        if (duplicateRows.has(duplicateKey)) {

            errors.push(
                'Duplicate Sub Zone mapping found in upload file.'
            );

        }

        switch (normalizeKey(payload.geoType)) {

            case 'city': {

                const city =
                    cityMap.get(normalizeKey(payload.geo));

                if (!city)
                    errors.push(
                        `City "${payload.geo}" not found`
                    );
                else
                    payload.cityId = city.id;

                break;
            }

            case 'state': {

                const state =
                    stateMap.get(normalizeKey(payload.geo));

                if (!state)
                    errors.push(
                        `State "${payload.geo}" not found`
                    );
                else
                    payload.stateId = state.id;

                break;
            }

            case 'country': {

                const country =
                    countryMap.get(normalizeKey(payload.geo));

                if (!country)
                    errors.push(
                        `Country "${payload.geo}" not found`
                    );
                else
                    payload.countryId = country.id;

                break;
            }

            default:

                errors.push(
                    `Geo Type "${payload.geoType}" is not supported`
                );

        }

        payload.nameCode =
            `${payload.name} (${payload.code})`;

        results.push({

            rowIndex: row.rowIndex,

            errors,

            proceedData:
                errors.length
                    ? null
                    : payload

        });

    }

    return results;
};

module.exports = {
    validateSubZoneBusinessRows
};